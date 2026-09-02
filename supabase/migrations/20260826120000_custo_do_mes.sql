-- ════════════════════════════════════════════════════════════════════════════
-- Custo fixo: o MÊS LANÇADO
-- ════════════════════════════════════════════════════════════════════════════
-- A tabela public.fin_custo_mes já existe (20260825150000) com RLS, trigger de
-- guarda, unique (custo_id, mes) e o check do dia 1 — e nunca recebeu uma linha,
-- porque nenhuma linha de TypeScript chegou a tocá-la. Aqui ela deixa de ser um
-- modelo de EXCEÇÃO ("o mês em que a luz veio diferente") e passa a ser o mês
-- LANÇADO: as contas que este mês tem, puxadas do mês anterior.
--
-- Nenhuma tabela nova, portanto nenhuma policy/grant/trigger novos — tudo é
-- herdado. Nenhuma coluna GENERATED é tocada, portanto não há reescrita de
-- tabela e a interface CustoFixo do TypeScript não perde campo.
--
-- O CONTRATO (tudo o mais deriva daqui):
--
--   nenhuma linha no mês      → o mês nunca foi aberto. Vale o que vale hoje:
--                               o valor de referência de fin_custo_fixo.
--   linha com valor           → alguém digitou olhando a conta. É a verdade.
--   linha com valor NULL      → a conta é deste mês, o valor ainda não chegou.
--                               No cálculo CAI NA REFERÊNCIA, nunca em zero —
--                               mês pela metade não pode derrubar o ponto de
--                               equilíbrio e fazer o buffet fechar o mês
--                               achando que lucrou.
--   linha com incluido=false  → o gestor TIROU esta conta deste mês. Vale 0.
--   sem linha, mês aberto     → conta cadastrada depois de o mês ser aberto.
--                               Cai na referência (some da tela, não do total).
--
-- Parcelado NUNCA ganha linha aqui: quem manda na janela continua sendo
-- `parcelas` + `primeira_parcela`. Uma segunda fonte de verdade sobre em que
-- meses a parcela cai seria a maneira mais rápida de quebrar o que funciona.

-- ── 1) O valor do mês passa a aceitar NULL ────────────────────────────────
-- "Esta conta é de fevereiro, mas a fatura ainda não chegou" é um estado real e
-- não pode colapsar no mesmo zero de "a água veio R$ 0,00 este mês".
alter table public.fin_custo_mes alter column valor drop not null;

alter table public.fin_custo_mes drop constraint if exists fin_custo_mes_valor_check;
alter table public.fin_custo_mes add constraint fin_custo_mes_valor_check
  check (valor is null or valor >= 0);

-- ── 2) Tirar uma conta do mês sem apagar o cadastro ───────────────────────
-- É soft delete de propósito, por dois motivos:
--   a) o cadastro (e janeiro, e o histórico) não é tocado — em março a conta
--      volta a ser puxada normalmente;
--   b) "mês aberto" é inferido da EXISTÊNCIA de linha no mês. Se remover fosse
--      DELETE, tirar a última conta de fevereiro apagaria as linhas, o mês
--      "desabriria" sozinho e todos os custos voltariam pelo valor de
--      referência — uma mudança grande e invisível no ponto de equilíbrio.
alter table public.fin_custo_mes
  add column if not exists incluido boolean not null default true;

-- ── 3) A nota do mês ──────────────────────────────────────────────────────
-- "A luz veio alta por causa do evento do dia 14." Sem isto só cabe o número, e
-- no mês seguinte ninguém lembra por que aquele mês destoou.
alter table public.fin_custo_mes
  add column if not exists observacoes text;

-- ── 4) A conta sabe se o valor muda todo mês ──────────────────────────────
-- É o que faz "puxar" ser um clique só: água, luz e gás nascem EM BRANCO
-- (esperando a fatura) e aluguel, contador e internet nascem COM o valor do mês
-- anterior. Sem esta coluna o gestor teria de escolher entre apagar vinte
-- valores ou digitar vinte e seis.
alter table public.fin_custo_fixo
  add column if not exists varia boolean not null default false;

-- ── 5) Palpite inicial, para a primeira tela já nascer certa ──────────────
-- Só um chute pelo nome, e o gestor troca com um clique na linha. Restrito a
-- 'mensal': as outras frequências não entram na folha (ver comment abaixo).
update public.fin_custo_fixo set varia = true
 where periodicidade = 'mensal'
   and (   nome ilike '%água%'      or nome ilike '%agua%'
        or nome ilike '%luz%'       or nome ilike '%energia%'
        or nome ilike '%gás%'       or nome ilike '%gas%'
        or nome ilike '%combustív%' or nome ilike '%gasolina%'
        or nome ilike '%telefon%'   or nome ilike '%celular%'
        or nome ilike '%internet%'  or nome ilike '%cartão%'  or nome ilike '%cartao%');

-- ── 6) Dizer no banco o que cada coisa passou a significar ────────────────
comment on table public.fin_custo_mes is
  'O MÊS LANÇADO. Linha = a conta pertence a este mês. valor NULL = está na '
  'folha e o valor ainda não chegou (no cálculo cai na referência, NUNCA em '
  'zero). incluido=false = o gestor tirou esta conta deste mês (vale 0). '
  'Nenhuma linha no mês = mês nunca aberto: vale o valor de referência de '
  'fin_custo_fixo, que é o comportamento anterior a esta migration. '
  'Parcelado não entra aqui: a janela continua vindo de parcelas + '
  'primeira_parcela. Bimestral/semestral/anual também não: continuam '
  'amortizados (IPTU de R$ 1.200 = R$ 100/mês), que é como o método calcula.';

comment on column public.fin_custo_mes.valor is
  'O que veio de fato neste mês. NULL = ainda não informado — resolve pela '
  'referência de fin_custo_fixo.valor, nunca por zero.';

comment on column public.fin_custo_mes.incluido is
  'false = esta conta foi tirada deste mês. O cadastro e os outros meses ficam '
  'intactos. Soft delete de propósito: é a existência de linha que marca o mês '
  'como aberto.';

comment on column public.fin_custo_mes.observacoes is
  'A nota daquele mês ("veio alta por causa do evento do dia 14").';

comment on column public.fin_custo_fixo.valor is
  'Valor de REFERÊNCIA: o ponto de partida ao puxar um mês e o que vale em todo '
  'mês que nunca foi lançado. O que foi pago em cada mês fica em fin_custo_mes.';

comment on column public.fin_custo_fixo.varia is
  'O valor muda todo mês (água, luz, gás, combustível). Ao puxar o mês anterior '
  'a linha nasce EM BRANCO, esperando a fatura; as demais nascem com o valor do '
  'mês anterior.';

-- ── NÃO ENTRA NESTA MIGRATION, de propósito ───────────────────────────────
-- Existe um buraco pré-existente: não há check exigindo primeira_parcela quando
-- periodicidade='parcelado', e um parcelado sem data é tratado como perpétuo
-- pelo cliente. Esta mudança NÃO o amplia (parcelado não ganha linha na folha),
-- e acrescentar o check aqui faria a migration falhar em qualquer banco que já
-- tenha esse dado. Fica para uma migration própria, precedida de uma varredura:
--   select id, nome from public.fin_custo_fixo
--    where periodicidade = 'parcelado' and primeira_parcela is null;
