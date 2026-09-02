-- Vínculo entre Operações (schema calendario) e o CRM (schema public).
--
-- Até aqui os dois módulos viviam separados: a operação guardava o cliente como
-- texto livre (`cliente_nome`) e mantinha um cadastro próprio só de nomes
-- (`operacao_clientes`). Mas o cliente do buffet é um só, e a ficha completa
-- dele (telefone, documento, endereço, restrições, consentimento) mora em
-- public.dim_cliente.
--
-- Duas colunas novas, ambas OPCIONAIS — nada quebra em produção no meio do
-- caminho:
--   cliente_id → quem é o cliente (ficha única do CRM)
--   lead_id    → de qual negociação do funil esta operação nasceu
--
-- `cliente_nome` e a tabela `operacao_clientes` continuam existindo por
-- enquanto: são o que as telas ainda leem. Saem só depois que o formulário
-- novo estiver no ar.

alter table calendario.operacoes
  add column if not exists cliente_id uuid references public.dim_cliente(id) on delete set null,
  add column if not exists lead_id    uuid references public.fato_lead(id)   on delete set null;

create index if not exists operacoes_cliente_id_idx on calendario.operacoes(cliente_id);
create index if not exists operacoes_lead_id_idx    on calendario.operacoes(lead_id);

comment on column calendario.operacoes.cliente_id is
  'Cliente no CRM (public.dim_cliente). Substitui o texto livre cliente_nome.';
comment on column calendario.operacoes.lead_id is
  'Negociação do funil (public.fato_lead) que originou esta operação.';

-- ---------------------------------------------------------------------------
-- Guarda de isolamento entre os dois modelos de tenancy.
--
-- `operacoes` isola por user_id (o dono do buffet); o CRM isola por empresa_id.
-- A chave estrangeira garante que o cliente EXISTE — não que ele seja DESTE
-- buffet. Sem esta checagem, bastaria mandar um uuid alheio no update para
-- pendurar a operação no cliente de outro buffet.
--
-- SECURITY DEFINER porque a validação precisa enxergar a linha alvo
-- independentemente do RLS de quem está gravando; do contrário um membro sem
-- leitura no CRM veria "não pertence" para um cliente que é, sim, do buffet.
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
  if new.cliente_id is null and new.lead_id is null then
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

  return new;
end;
$$;

-- A função só deve rodar como gatilho, nunca via API REST (mesmo padrão do
-- hardening.sql). Revogar EXECUTE não afeta o trigger, que roda como dono.
revoke execute on function calendario.operacao_confere_empresa() from public, anon, authenticated;

drop trigger if exists operacoes_confere_empresa on calendario.operacoes;
create trigger operacoes_confere_empresa
  before insert or update of cliente_id, lead_id, user_id on calendario.operacoes
  for each row execute function calendario.operacao_confere_empresa();
