-- Proposta para o cliente (16/10/2026). Pedido da dona: trazer do gerador de
-- cardápios o layout da proposta (os 4 modelos, a escolha dos pratos, os
-- adicionais e o resumo) para o orçamento da Precificação ("faz tudo").
--
-- Três tabelas e um bucket:
--   * prec_proposta: o visual da proposta de UM orçamento (modelo, cores,
--     fotos, textos, páginas desligadas, os títulos do cardápio com horário e
--     descrição, os selos dos pratos, os dados do evento que o orçamento não
--     tem e os adicionais escolhidos, copiados do banco). Os pratos, os
--     convidados e o preço vêm do próprio orçamento.
--   * prec_adicional: o banco de adicionais do buffet (estações, carrinhos,
--     ilhas), com a conta de cada um (dados no formato do gerador).
--   * prec_perfil_buffet: o que vai em toda proposta do buffet (nome, Instagram,
--     telefone, logo e os textos de sempre: história, sobre nós, condições).
--   * bucket "propostas" (privado): as fotos e o logo, em <empresa_id>/...
--
-- Acesso igual ao do orçamento (prec_orcamento): o buffet lê o dele e grava
-- com permissão de editar; o admin da Regra 3, de qualquer buffet.
set local lock_timeout = '5s';

do $pre$
begin
  if to_regprocedure('private.empresa_produtos()') is null or to_regprocedure('private.pode_editar_crm()') is null
     or to_regclass('public.prec_orcamento') is null then
    raise exception 'Aplique antes: 20261013150000_produtos_e_precos e 20261014220000_precificacao';
  end if;
end
$pre$;

-- ── A proposta de um orçamento ───────────────────────────────────────────────
create table if not exists public.prec_proposta (
  orcamento_id          uuid primary key references public.prec_orcamento(id) on delete cascade,
  modelo_id             text,
  paginas_desligadas    text[] not null default '{}',
  momentos              jsonb not null default '[]'::jsonb,
  textos                jsonb not null default '{}'::jsonb,
  fotos                 jsonb not null default '{}'::jsonb,
  cores                 jsonb not null default '{}'::jsonb,
  adicionais            jsonb not null default '{}'::jsonb,
  selos                 jsonb not null default '{}'::jsonb,
  evento                jsonb not null default '{}'::jsonb,
  adicionais_escolhidos jsonb not null default '[]'::jsonb,
  atualizado_em         timestamptz not null default now(),
  constraint prec_proposta_formas check (
    jsonb_typeof(momentos) = 'array' and jsonb_typeof(adicionais_escolhidos) = 'array'
    and jsonb_typeof(textos) = 'object' and jsonb_typeof(fotos) = 'object' and jsonb_typeof(cores) = 'object'
    and jsonb_typeof(adicionais) = 'object' and jsonb_typeof(selos) = 'object' and jsonb_typeof(evento) = 'object')
);

comment on table public.prec_proposta is
  'Visual da proposta para o cliente de um orçamento (modelo, cores, fotos, textos, títulos do cardápio, selos, evento, adicionais escolhidos). Pratos, convidados e preço vêm do orçamento.';

alter table public.prec_proposta enable row level security;
revoke all on public.prec_proposta from anon;
grant select, insert, update, delete on public.prec_proposta to authenticated;

drop policy if exists prec_proposta_leitura on public.prec_proposta;
create policy prec_proposta_leitura on public.prec_proposta for select to authenticated
  using (exists (select 1 from public.prec_orcamento o
                  where o.id = prec_proposta.orcamento_id and o.empresa_id = private.empresa_produtos()));

drop policy if exists prec_proposta_escrita on public.prec_proposta;
create policy prec_proposta_escrita on public.prec_proposta for all to authenticated
  using (private.pode_editar_crm() and exists (select 1 from public.prec_orcamento o
          where o.id = prec_proposta.orcamento_id and o.empresa_id = private.empresa_produtos()))
  with check (private.pode_editar_crm() and exists (select 1 from public.prec_orcamento o
          where o.id = prec_proposta.orcamento_id and o.empresa_id = private.empresa_produtos()));

drop policy if exists prec_proposta_admin on public.prec_proposta;
create policy prec_proposta_admin on public.prec_proposta for all to authenticated
  using (private.e_admin()) with check (private.e_admin());

-- ── O banco de adicionais do buffet ─────────────────────────────────────────
create table if not exists public.prec_adicional (
  id            uuid primary key default gen_random_uuid(),
  empresa_id    uuid not null references public.empresa(id) on delete cascade,
  dados         jsonb not null,
  ordem         integer not null default 0,
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  constraint prec_adicional_dados check (
    jsonb_typeof(dados) = 'object' and char_length(btrim(coalesce(dados ->> 'nome', ''))) between 1 and 120)
);

create index if not exists idx_prec_adicional_empresa on public.prec_adicional (empresa_id, ordem);

comment on table public.prec_adicional is
  'Banco de adicionais do buffet para a proposta (estações, carrinhos, ilhas): nome, grupo, descrição, o que inclui e a conta (itens, equipe, outros valores) ou o valor por convidado.';

alter table public.prec_adicional enable row level security;
revoke all on public.prec_adicional from anon;
grant select, insert, update, delete on public.prec_adicional to authenticated;

drop policy if exists prec_adicional_leitura on public.prec_adicional;
create policy prec_adicional_leitura on public.prec_adicional for select to authenticated
  using (empresa_id = private.empresa_produtos());

drop policy if exists prec_adicional_escrita on public.prec_adicional;
create policy prec_adicional_escrita on public.prec_adicional for all to authenticated
  using (empresa_id = private.empresa_produtos() and private.pode_editar_crm())
  with check (empresa_id = private.empresa_produtos() and private.pode_editar_crm());

drop policy if exists prec_adicional_admin on public.prec_adicional;
create policy prec_adicional_admin on public.prec_adicional for all to authenticated
  using (private.e_admin()) with check (private.e_admin());

-- ── O perfil do buffet nas propostas ─────────────────────────────────────────
create table if not exists public.prec_perfil_buffet (
  empresa_id    uuid primary key references public.empresa(id) on delete cascade,
  nome          text not null default '',
  instagram     text not null default '',
  telefone      text not null default '',
  -- Caminho no bucket "propostas" (<empresa_id>/logo-...); nulo = sem logo.
  logo          text,
  -- Os textos de sempre (história, sobre nós, condições, forma de pagamento, validade).
  textos        jsonb not null default '{}'::jsonb,
  atualizado_em timestamptz not null default now(),
  constraint prec_perfil_buffet_textos check (jsonb_typeof(textos) = 'object'),
  constraint prec_perfil_buffet_tamanhos check (
    char_length(nome) <= 120 and char_length(instagram) <= 80 and char_length(telefone) <= 40)
);

comment on table public.prec_perfil_buffet is
  'O que entra em toda proposta do buffet: nome, Instagram, telefone, logo e os textos de sempre.';

alter table public.prec_perfil_buffet enable row level security;
revoke all on public.prec_perfil_buffet from anon;
grant select, insert, update, delete on public.prec_perfil_buffet to authenticated;

drop policy if exists prec_perfil_buffet_leitura on public.prec_perfil_buffet;
create policy prec_perfil_buffet_leitura on public.prec_perfil_buffet for select to authenticated
  using (empresa_id = private.empresa_produtos());

drop policy if exists prec_perfil_buffet_escrita on public.prec_perfil_buffet;
create policy prec_perfil_buffet_escrita on public.prec_perfil_buffet for all to authenticated
  using (empresa_id = private.empresa_produtos() and private.pode_editar_crm())
  with check (empresa_id = private.empresa_produtos() and private.pode_editar_crm());

drop policy if exists prec_perfil_buffet_admin on public.prec_perfil_buffet;
create policy prec_perfil_buffet_admin on public.prec_perfil_buffet for all to authenticated
  using (private.e_admin()) with check (private.e_admin());

-- ── As fotos e o logo (bucket privado, uma pasta por buffet) ─────────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('propostas', 'propostas', false, 8388608, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists propostas_leitura on storage.objects;
create policy propostas_leitura on storage.objects for select to authenticated
  using (bucket_id = 'propostas'
         and ((storage.foldername(name))[1] = private.empresa_produtos()::text or private.e_admin()));

drop policy if exists propostas_insert on storage.objects;
create policy propostas_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'propostas'
         and (((storage.foldername(name))[1] = private.empresa_produtos()::text and private.pode_editar_crm()) or private.e_admin()));

drop policy if exists propostas_update on storage.objects;
create policy propostas_update on storage.objects for update to authenticated
  using (bucket_id = 'propostas'
         and (((storage.foldername(name))[1] = private.empresa_produtos()::text and private.pode_editar_crm()) or private.e_admin()));

drop policy if exists propostas_delete on storage.objects;
create policy propostas_delete on storage.objects for delete to authenticated
  using (bucket_id = 'propostas'
         and (((storage.foldername(name))[1] = private.empresa_produtos()::text and private.pode_editar_crm()) or private.e_admin()));

notify pgrst, 'reload schema';
