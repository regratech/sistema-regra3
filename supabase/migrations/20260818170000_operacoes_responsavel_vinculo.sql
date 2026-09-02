-- Responsável de operação deixa de ser texto e passa a ser vínculo.
--
-- Motivo maior que a arrumação de modelo: o front decide PERMISSÃO comparando
-- string de nome —
--
--     podeEditarTudo || (isEditor && (a.responsible ?? '') === (meuNome ?? ''))
--
-- Dois "Ana Silva" na equipe, ou um membro renomeado, e o editor perde acesso
-- ao que é dele (ou ganha ao que não é). Comparação de id não tem esse problema.
--
-- E o texto também não sabia de qual buffet a pessoa era: a operação
-- "Aniversário 15 anos Beatriz", do buffet Admin Regra 3, tinha como responsável
-- "Camila Rocha", que é da Casa de Arte. Com chave estrangeira + a guarda
-- abaixo, isso deixa de ser possível.
--
-- `responsible` continua na tabela por enquanto: as telas ainda leem dele. Sai
-- na migration seguinte, depois que o front passar a ler pelo vínculo.

alter table calendario.operacoes
  add column if not exists responsavel_usuario_id uuid
    references public.usuario(id) on delete set null;

alter table calendario.operacao_acoes
  add column if not exists responsavel_usuario_id uuid
    references public.usuario(id) on delete set null;

create index if not exists operacoes_responsavel_idx      on calendario.operacoes(responsavel_usuario_id);
create index if not exists operacao_acoes_responsavel_idx on calendario.operacao_acoes(responsavel_usuario_id);

comment on column calendario.operacoes.responsavel_usuario_id is
  'Pessoa do buffet (public.usuario) responsável pela operação. ON DELETE SET NULL para não apagar a operação quando alguém sai da equipe.';

-- ---------------------------------------------------------------------------
-- Backfill: casa o nome gravado com a pessoa DO MESMO buffet. Quem não casar
-- fica nulo de propósito — era justamente o caso de responsável de outro
-- buffet, que nunca deveria ter sido aceito.
-- ---------------------------------------------------------------------------
update calendario.operacoes o
   set responsavel_usuario_id = u.id
  from public.empresa e, public.usuario u
 where e.dono_user_id = o.user_id
   and u.empresa_id = e.id
   and u.nome = o.responsible
   and coalesce(o.responsible, '') <> ''
   and o.responsavel_usuario_id is null;

update calendario.operacao_acoes a
   set responsavel_usuario_id = u.id
  from public.empresa e, public.usuario u
 where e.dono_user_id = a.user_id
   and u.empresa_id = e.id
   and u.nome = a.responsible
   and coalesce(a.responsible, '') <> ''
   and a.responsavel_usuario_id is null;

-- ---------------------------------------------------------------------------
-- Guardas de isolamento. A chave estrangeira garante que a pessoa EXISTE, não
-- que ela seja deste buffet.
-- ---------------------------------------------------------------------------
create or replace function calendario.operacao_confere_empresa()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_empresa uuid;
begin
  if new.cliente_id is null and new.lead_id is null and new.responsavel_usuario_id is null then
    return new;
  end if;

  select e.id into v_empresa
  from public.empresa e
  where e.dono_user_id = new.user_id;

  if new.cliente_id is not null and not exists (
    select 1 from public.dim_cliente c
    where c.id = new.cliente_id and c.empresa_id = v_empresa
  ) then
    raise exception 'Cliente % não pertence ao buffet desta operação', new.cliente_id
      using errcode = '42501';
  end if;

  if new.lead_id is not null and not exists (
    select 1 from public.fato_lead l
    where l.id = new.lead_id and l.empresa_id = v_empresa
  ) then
    raise exception 'Negociação % não pertence ao buffet desta operação', new.lead_id
      using errcode = '42501';
  end if;

  if new.responsavel_usuario_id is not null and not exists (
    select 1 from public.usuario u
    where u.id = new.responsavel_usuario_id and u.empresa_id = v_empresa
  ) then
    raise exception 'Responsável % não é da equipe deste buffet', new.responsavel_usuario_id
      using errcode = '42501';
  end if;

  return new;
end;
$$;

revoke execute on function calendario.operacao_confere_empresa() from public, anon, authenticated;

drop trigger if exists operacoes_confere_empresa on calendario.operacoes;
create trigger operacoes_confere_empresa
  before insert or update of cliente_id, lead_id, responsavel_usuario_id, user_id
  on calendario.operacoes
  for each row execute function calendario.operacao_confere_empresa();

-- Mesma guarda para a ação da operação.
create or replace function calendario.acao_confere_responsavel()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_empresa uuid;
begin
  if new.responsavel_usuario_id is null then
    return new;
  end if;

  select e.id into v_empresa
  from public.empresa e
  where e.dono_user_id = new.user_id;

  if not exists (
    select 1 from public.usuario u
    where u.id = new.responsavel_usuario_id and u.empresa_id = v_empresa
  ) then
    raise exception 'Responsável % não é da equipe deste buffet', new.responsavel_usuario_id
      using errcode = '42501';
  end if;

  return new;
end;
$$;

revoke execute on function calendario.acao_confere_responsavel() from public, anon, authenticated;

drop trigger if exists acao_confere_responsavel on calendario.operacao_acoes;
create trigger acao_confere_responsavel
  before insert or update of responsavel_usuario_id, user_id
  on calendario.operacao_acoes
  for each row execute function calendario.acao_confere_responsavel();
