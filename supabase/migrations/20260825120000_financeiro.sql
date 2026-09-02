-- ════════════════════════════════════════════════════════════════════════════
-- FINANCEIRO — Módulo 7 (custos fixos, faturamento e o painel do método)
-- ════════════════════════════════════════════════════════════════════════════
-- Traz para o sistema a planilha "Ferramenta de reajuste de preço" do método
-- Regra 3, que hoje o aluno preenche à mão:
--
--   aba "Custo fixo"     → fin_categoria_custo + fin_item_custo + fin_custo_fixo
--   aba "Faturamento"    → fin_receita + fin_parcela
--   bloco MFL da direita → fin_config (parâmetros) + cálculo na tela
--
-- Decisões:
--
-- 1. Tudo no schema `public` (o CRM/ERP), isolado por `empresa_id`. O dinheiro
--    é da EMPRESA, não de um login: dono e equipe olham o mesmo caixa, e a
--    ficha do cliente (dim_cliente) já mora aqui.
--
-- 2. O faturamento é FRAGMENTADO por natureza — buffet vende parcelado e o
--    dinheiro entra em datas que ninguém sabe no fechamento. Por isso o valor
--    não vive na receita: `fin_receita` é o documento (o que foi vendido) e
--    `fin_parcela` é o dinheiro (quanto, quando entra, se entrou). Fluxo de
--    caixa e DRE saem da mesma tabela, olhados por datas diferentes
--    (`vencimento` = previsto, `recebido_em` = realizado).
--
-- 3. A operação (calendario.operacoes) ENTRA no faturamento, mas não manda
--    nele. `operacao_id` é o vínculo e `valor_operacao` é a fotografia do valor
--    fechado; mexer no faturamento nunca reescreve a operação. É isso que
--    permite faturar 10% a menos por um desconto de última hora sem apagar o
--    que foi vendido.
--
-- 4. Catálogo em duas camadas: `fin_item_custo` são as SUGESTÕES (a lista da
--    planilha, mais o que o buffet criar) e `fin_custo_fixo` são os custos
--    LANÇADOS. O dropdown de busca lê o catálogo; o valor mora no lançamento.

-- ════════════════════════════════════════════════════════════════════════════
-- 1. Ponte usuário → empresa, agora também para o Financeiro
-- ════════════════════════════════════════════════════════════════════════════
-- `public.minha_empresa()` provisiona a empresa no primeiro acesso, mas está
-- amarrada à funcionalidade `crm`. Um buffet pode ter Financeiro sem CRM, então
-- o miolo vira uma função sem porteiro e cada módulo põe o seu.
create or replace function public.provisionar_empresa()
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_uid     uuid := auth.uid();
  v_dono    uuid;
  v_empresa uuid;
  v_nome    text;
  v_perfil  text;
begin
  if v_uid is null then
    return null;
  end if;

  -- Membro trabalha na empresa do dono; quem não é membro é dono de si mesmo.
  v_dono := coalesce(calendario.meu_dono_id(), v_uid);

  select id into v_empresa
  from public.empresa
  where dono_user_id = v_dono;

  if v_empresa is null then
    select coalesce(nullif(p.name, ''), p.email, 'Meu Buffet')
      into v_nome
    from calendario.profiles p
    where p.user_id = v_dono;

    insert into public.empresa (nome, dono_user_id)
    values (coalesce(v_nome, 'Meu Buffet'), v_dono)
    returning id into v_empresa;

    perform public.seed_empresa(v_empresa);
  end if;

  -- Papel no calendário → perfil no CRM/ERP. Dono do próprio calendário é 'dono'.
  v_perfil := case
                when v_uid = v_dono then 'dono'
                else case calendario.meu_papel()
                       when 'admin_equipe' then 'gerente'
                       when 'editor'       then 'comercial'
                       else 'operacional'
                     end
              end;

  select coalesce(nullif(p.name, ''), p.email, 'Usuário')
    into v_nome
  from calendario.profiles p
  where p.user_id = v_uid;

  insert into public.usuario (empresa_id, auth_user_id, nome, perfil)
  values (v_empresa, v_uid, coalesce(calendario.meu_nome(), v_nome, 'Usuário'), v_perfil)
  on conflict (auth_user_id) where auth_user_id is not null
  do update set empresa_id = excluded.empresa_id,
                perfil     = excluded.perfil
  where public.usuario.empresa_id is distinct from excluded.empresa_id
     or public.usuario.perfil     is distinct from excluded.perfil;

  return v_empresa;
end;
$$;

-- Só como implementação das portas abaixo — nunca chamada direto pela API,
-- senão qualquer logado provisionaria empresa sem passar por funcionalidade.
revoke execute on function public.provisionar_empresa() from public, anon, authenticated;

-- Porta do CRM: comportamento idêntico ao de antes.
create or replace function public.minha_empresa()
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if not calendario.tem_funcionalidade('crm') then
    return null;
  end if;
  return public.provisionar_empresa();
end;
$$;
grant execute on function public.minha_empresa() to authenticated;

-- Espelho de private.current_empresa_id() para o Financeiro: mesma ideia, outra
-- funcionalidade. Devolver NULL derruba leitura e escrita do módulo inteiro
-- para quem não tem a tela liberada no grupo de acesso.
create or replace function private.empresa_financeiro()
returns uuid
language sql
stable
security definer
set search_path to 'public'
as $$
  select u.empresa_id
    from public.usuario u
   where u.auth_user_id = auth.uid()
     and calendario.tem_funcionalidade('financeiro')
$$;

-- ════════════════════════════════════════════════════════════════════════════
-- 2. Custos fixos
-- ════════════════════════════════════════════════════════════════════════════

-- Os quatro grupos da planilha do método. `sistema` marca os que vieram de lá:
-- o buffet pode renomear e desativar, mas eles nascem prontos.
create table if not exists public.fin_categoria_custo (
  id         uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresa(id) on delete cascade,
  nome       text not null,
  ordem      integer not null default 0,
  sistema    boolean not null default false,
  ativo      boolean not null default true,
  criado_em  timestamptz not null default now(),
  unique (empresa_id, nome)
);
create index if not exists idx_fin_cat_empresa on public.fin_categoria_custo (empresa_id, ordem);

-- Catálogo de sub-custos: as sugestões do dropdown de busca.
create table if not exists public.fin_item_custo (
  id           uuid primary key default gen_random_uuid(),
  empresa_id   uuid not null references public.empresa(id) on delete cascade,
  categoria_id uuid not null references public.fin_categoria_custo(id) on delete cascade,
  nome         text not null,
  ordem        integer not null default 0,
  sistema      boolean not null default false,
  ativo        boolean not null default true,
  criado_em    timestamptz not null default now(),
  unique (categoria_id, nome)
);
create index if not exists idx_fin_item_categoria on public.fin_item_custo (categoria_id, ordem);

-- O custo lançado.
--
-- `periodicidade` é de quanto em quanto tempo a conta chega. O mensal e o anual
-- são COLUNAS GERADAS para o painel somar no banco, sem repetir a conta em cada
-- tela: IPTU anual de R$ 1.200 pesa R$ 100 por mês, e é assim que ele tem de
-- entrar no ponto de equilíbrio.
create table if not exists public.fin_custo_fixo (
  id            uuid primary key default gen_random_uuid(),
  empresa_id    uuid not null references public.empresa(id) on delete cascade,
  categoria_id  uuid not null references public.fin_categoria_custo(id) on delete restrict,
  item_id       uuid references public.fin_item_custo(id) on delete set null,
  nome          text not null,
  valor         numeric(14,2) not null default 0,
  periodicidade text not null default 'mensal',
  observacoes   text,
  ativo         boolean not null default true,
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  valor_mensal  numeric(14,2) generated always as (
    round(valor / (case periodicidade
      when 'mensal' then 1 when 'bimestral' then 2 when 'trimestral' then 3
      when 'quadrimestral' then 4 when 'semestral' then 6 else 12 end)::numeric, 2)
  ) stored,
  valor_anual   numeric(14,2) generated always as (
    round(valor * (case periodicidade
      when 'mensal' then 12 when 'bimestral' then 6 when 'trimestral' then 4
      when 'quadrimestral' then 3 when 'semestral' then 2 else 1 end)::numeric, 2)
  ) stored,
  constraint fin_custo_periodicidade_check check (periodicidade in (
    'mensal', 'bimestral', 'trimestral', 'quadrimestral', 'semestral', 'anual'
  )),
  constraint fin_custo_valor_check check (valor >= 0)
);
create index if not exists idx_fin_custo_empresa on public.fin_custo_fixo (empresa_id, categoria_id);

-- ════════════════════════════════════════════════════════════════════════════
-- 3. Faturamento
-- ════════════════════════════════════════════════════════════════════════════

-- O documento. `origem = 'operacao'` é o que veio do módulo Operações;
-- 'manual' é o que o gestor lançou na mão (evento antigo, venda avulsa,
-- aluguel de espaço).
create table if not exists public.fin_receita (
  id             uuid primary key default gen_random_uuid(),
  empresa_id     uuid not null references public.empresa(id) on delete cascade,
  descricao      text not null,
  origem         text not null default 'manual',
  cliente_id     uuid references public.dim_cliente(id) on delete set null,
  operacao_id    uuid references calendario.operacoes(id) on delete set null,
  -- Fotografia do que a operação dizia no momento de faturar. Fica aqui para a
  -- tela mostrar "vendido X, faturado Y" mesmo depois de a operação sumir.
  valor_operacao numeric(14,2),
  data_evento    date,
  observacoes    text,
  criado_em      timestamptz not null default now(),
  atualizado_em  timestamptz not null default now(),
  constraint fin_receita_origem_check check (origem in ('manual', 'operacao'))
);

-- Uma operação vira UM faturamento: é o que mantém honesta a bandeja de
-- "eventos a faturar" (o que não está aqui, ainda não foi faturado).
create unique index if not exists idx_fin_receita_operacao
  on public.fin_receita (operacao_id) where operacao_id is not null;
create index if not exists idx_fin_receita_empresa on public.fin_receita (empresa_id, data_evento);
create index if not exists idx_fin_receita_cliente on public.fin_receita (cliente_id);

-- O dinheiro.
create table if not exists public.fin_parcela (
  id            uuid primary key default gen_random_uuid(),
  empresa_id    uuid not null references public.empresa(id) on delete cascade,
  receita_id    uuid not null references public.fin_receita(id) on delete cascade,
  num           integer not null default 1,
  descricao     text,
  valor         numeric(14,2) not null default 0,
  vencimento    date not null,
  recebido_em   date,
  forma         text,
  observacoes   text,
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  constraint fin_parcela_forma_check check (forma is null or forma in (
    'pix', 'dinheiro', 'cartao_credito', 'cartao_debito',
    'boleto', 'transferencia', 'cheque', 'outro'
  ))
);
create index if not exists idx_fin_parcela_receita    on public.fin_parcela (receita_id, num);
create index if not exists idx_fin_parcela_vencimento on public.fin_parcela (empresa_id, vencimento);
create index if not exists idx_fin_parcela_recebido   on public.fin_parcela (empresa_id, recebido_em)
  where recebido_em is not null;

-- ════════════════════════════════════════════════════════════════════════════
-- 4. Parâmetros do painel (o bloco MFL da planilha)
-- ════════════════════════════════════════════════════════════════════════════
-- Uma linha por empresa. Os padrões são os do método: 22 dias produtivos, 8
-- horas por dia, margem de contribuição de 50% e alíquota de 6% (Simples).
create table if not exists public.fin_config (
  empresa_id              uuid primary key references public.empresa(id) on delete cascade,
  margem_contribuicao_pct numeric(5,2)  not null default 50,
  dias_produtivos         integer       not null default 22,
  horas_produtivas        integer       not null default 8,
  aliquota_imposto_pct    numeric(5,2)  not null default 6,
  meta_lucro_mensal       numeric(14,2) not null default 0,
  -- null = o painel calcula pelo faturamento real (ticket médio por evento).
  valor_medio_evento      numeric(14,2),
  atualizado_em           timestamptz not null default now(),
  constraint fin_config_mc_check    check (margem_contribuicao_pct > 0 and margem_contribuicao_pct <= 100),
  constraint fin_config_dias_check  check (dias_produtivos  between 1 and 31),
  constraint fin_config_horas_check check (horas_produtivas between 1 and 24),
  constraint fin_config_imp_check   check (aliquota_imposto_pct >= 0 and aliquota_imposto_pct < 100)
);

-- ── Triggers de atualização ────────────────────────────────────────────────
drop trigger if exists trg_fin_custo_touch on public.fin_custo_fixo;
create trigger trg_fin_custo_touch before update on public.fin_custo_fixo
  for each row execute function public.crm_touch();

drop trigger if exists trg_fin_receita_touch on public.fin_receita;
create trigger trg_fin_receita_touch before update on public.fin_receita
  for each row execute function public.crm_touch();

drop trigger if exists trg_fin_parcela_touch on public.fin_parcela;
create trigger trg_fin_parcela_touch before update on public.fin_parcela
  for each row execute function public.crm_touch();

drop trigger if exists trg_fin_config_touch on public.fin_config;
create trigger trg_fin_config_touch before update on public.fin_config
  for each row execute function public.crm_touch();

-- ════════════════════════════════════════════════════════════════════════════
-- 5. Guardas de isolamento
-- ════════════════════════════════════════════════════════════════════════════
-- Mesma armadilha das operações, invertida: aqui a linha isola por empresa_id e
-- aponta para `calendario.operacoes`, que isola por user_id. A chave estrangeira
-- garante que a operação EXISTE, não que ela seja deste buffet — sem esta
-- checagem bastaria mandar um uuid alheio para pendurar o faturamento no evento
-- de outra empresa.
create or replace function public.fin_receita_confere_vinculos()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_dono uuid;
begin
  if new.cliente_id is not null and not exists (
    select 1 from public.dim_cliente c
    where c.id = new.cliente_id and c.empresa_id = new.empresa_id
  ) then
    raise exception 'Cliente % não pertence a este buffet', new.cliente_id
      using errcode = '42501';
  end if;

  if new.operacao_id is not null then
    select e.dono_user_id into v_dono
    from public.empresa e
    where e.id = new.empresa_id;

    if not exists (
      select 1 from calendario.operacoes o
      where o.id = new.operacao_id and o.user_id = v_dono
    ) then
      raise exception 'Evento % não pertence a este buffet', new.operacao_id
        using errcode = '42501';
    end if;
  end if;

  return new;
end;
$$;
revoke execute on function public.fin_receita_confere_vinculos() from public, anon, authenticated;

drop trigger if exists trg_fin_receita_vinculos on public.fin_receita;
create trigger trg_fin_receita_vinculos
  before insert or update of cliente_id, operacao_id, empresa_id on public.fin_receita
  for each row execute function public.fin_receita_confere_vinculos();

-- A parcela tem de ser da mesma empresa da receita: sem isto, um insert com
-- `empresa_id` da própria empresa e `receita_id` alheio passaria pelo RLS.
create or replace function public.fin_parcela_confere_receita()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if not exists (
    select 1 from public.fin_receita r
    where r.id = new.receita_id and r.empresa_id = new.empresa_id
  ) then
    raise exception 'Parcela não pertence ao faturamento informado'
      using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke execute on function public.fin_parcela_confere_receita() from public, anon, authenticated;

drop trigger if exists trg_fin_parcela_receita on public.fin_parcela;
create trigger trg_fin_parcela_receita
  before insert or update of receita_id, empresa_id on public.fin_parcela
  for each row execute function public.fin_parcela_confere_receita();

-- Mesma guarda para o custo: categoria e item precisam ser da própria empresa.
create or replace function public.fin_custo_confere_catalogo()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if not exists (
    select 1 from public.fin_categoria_custo c
    where c.id = new.categoria_id and c.empresa_id = new.empresa_id
  ) then
    raise exception 'Categoria não pertence a este buffet' using errcode = '42501';
  end if;
  if new.item_id is not null and not exists (
    select 1 from public.fin_item_custo i
    where i.id = new.item_id and i.empresa_id = new.empresa_id
  ) then
    raise exception 'Item de custo não pertence a este buffet' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke execute on function public.fin_custo_confere_catalogo() from public, anon, authenticated;

drop trigger if exists trg_fin_custo_catalogo on public.fin_custo_fixo;
create trigger trg_fin_custo_catalogo
  before insert or update of categoria_id, item_id, empresa_id on public.fin_custo_fixo
  for each row execute function public.fin_custo_confere_catalogo();

-- ════════════════════════════════════════════════════════════════════════════
-- 6. Seed: a planilha do método vira o catálogo do buffet
-- ════════════════════════════════════════════════════════════════════════════
-- Idempotente: roda a cada abertura da tela e só faz alguma coisa na primeira.
-- Não recria o que o buffet apagou (a checagem é "já existe categoria?"), para
-- não ressuscitar item excluído de propósito a cada login.
create or replace function public.fin_seed_empresa(p_empresa_id uuid)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_cat uuid;
  v_g   record;
  v_i   text;
  v_ord integer;
begin
  insert into public.fin_config (empresa_id) values (p_empresa_id)
  on conflict (empresa_id) do nothing;

  if exists (select 1 from public.fin_categoria_custo where empresa_id = p_empresa_id) then
    return;
  end if;

  for v_g in
    select * from (values
      (10, 'Administrativos', array[
        'Telefone e Internet', 'Celular', 'Energia Elétrica', 'Aluguel e Condomínio',
        'Água', 'IPTU', 'Gasolina', 'Estacionamento',
        'Transporte particular (táxi, Uber, 99)', 'Tarifas Bancárias',
        'Aluguel e tarifas da Operadora de Cartão', 'DOC/TED',
        'Outros custos com despesas financeiras', 'Financiamento', 'Empréstimo',
        'Investimento'
      ]),
      (20, 'Recursos Humanos', array[
        'Salário de Funcionários', 'Férias e 13º (reserva mensal)',
        'FGTS (reserva mensal)', 'FGTS Multa (reserva mensal)', 'VT e VR',
        'INSS parte empresa', 'Pró-labore (retirada dos sócios)', 'Plano de Saúde'
      ]),
      (30, 'Contratação de terceiros', array[
        'Contabilidade', 'TI', 'Advogado', 'Empresa de Marketing'
      ]),
      (40, 'Desenvolvimento interno', array[
        'Cursos', 'Treinamento de equipe', 'Consultoria'
      ])
    ) as g(ordem, nome, itens)
  loop
    insert into public.fin_categoria_custo (empresa_id, nome, ordem, sistema)
    values (p_empresa_id, v_g.nome, v_g.ordem, true)
    returning id into v_cat;

    v_ord := 0;
    foreach v_i in array v_g.itens loop
      v_ord := v_ord + 10;
      insert into public.fin_item_custo (empresa_id, categoria_id, nome, ordem, sistema)
      values (p_empresa_id, v_cat, v_i, v_ord, true);
    end loop;
  end loop;
end;
$$;
revoke execute on function public.fin_seed_empresa(uuid) from public, anon, authenticated;

-- Porta do Financeiro: provisiona a empresa e semeia o catálogo do método.
create or replace function public.minha_empresa_financeiro()
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $$
declare v_empresa uuid;
begin
  if not calendario.tem_funcionalidade('financeiro') then
    return null;
  end if;
  v_empresa := public.provisionar_empresa();
  if v_empresa is not null then
    perform public.fin_seed_empresa(v_empresa);
  end if;
  return v_empresa;
end;
$$;
grant execute on function public.minha_empresa_financeiro() to authenticated;

-- ════════════════════════════════════════════════════════════════════════════
-- 7. RLS
-- ════════════════════════════════════════════════════════════════════════════
-- Mesmo desenho do CRM, trocando a porta: quem lê é quem tem a funcionalidade
-- `financeiro` no grupo de acesso, e quem escreve precisa também de perfil de
-- edição. `private.pode_editar_crm()` é reaproveitada de propósito — ela
-- responde "este perfil escreve no ERP?", e o Financeiro é o mesmo ERP.
do $do$
declare t text;
begin
  foreach t in array array[
    'fin_categoria_custo', 'fin_item_custo', 'fin_custo_fixo',
    'fin_receita', 'fin_parcela', 'fin_config'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists fin_leitura on public.%I', t);
    execute format('drop policy if exists fin_escrita on public.%I', t);
    execute format('drop policy if exists fin_admin   on public.%I', t);
    execute format(
      'create policy fin_leitura on public.%I for select to authenticated
         using (empresa_id = private.empresa_financeiro())', t);
    execute format(
      'create policy fin_escrita on public.%I for all to authenticated
         using (empresa_id = private.empresa_financeiro() and private.pode_editar_crm())
         with check (empresa_id = private.empresa_financeiro() and private.pode_editar_crm())', t);
    -- Admin do Regra 3 acompanha (e corrige) o financeiro dos alunos, como já
    -- faz no CRM.
    execute format(
      'create policy fin_admin on public.%I for all to authenticated
         using (private.e_admin()) with check (private.e_admin())', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('revoke all on public.%I from anon', t);
  end loop;
end;
$do$;

-- ── Grupos de acesso: a tela nova nasce liberada no "Todos" ────────────────
update calendario.access_groups
set features = (
  select array_agg(distinct f)
  from unnest(features || array['financeiro']) f
)
where slug = 'todos';

comment on table public.fin_custo_fixo is
  'Custos fixos do buffet (aba "Custo fixo" da planilha do método). valor_mensal/valor_anual são gerados a partir de valor + periodicidade.';
comment on table public.fin_receita is
  'Faturamento: o documento (o que foi vendido). O dinheiro está em fin_parcela.';
comment on table public.fin_parcela is
  'Parcelas do faturamento. vencimento = previsto; recebido_em = realizado (caixa).';
comment on table public.fin_config is
  'Parâmetros do painel financeiro (bloco MFL da planilha): margem de contribuição, dias/horas produtivos, alíquota e meta de lucro.';
