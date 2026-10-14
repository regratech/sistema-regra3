-- Central de conversas: quantas mensagens cada conversa tem sem ler
-- (14/10/2026).
--
-- A caixa de entrada nova (desenho do Chatwoot) mostra o número de mensagens
-- não lidas no círculo de cada conversa. Até aqui a tela só sabia se a
-- conversa estava lida ou não (ultima_do_cliente_recebida_em comparada com
-- whatsapp_leitura.lida_ate). Pedido da dona: o número.
--
-- O que esta migração faz:
--   0. confere o que ela pressupõe (a 20260930200000 aplicada);
--   1. um índice parcial para contar as mensagens do cliente pela chegada;
--   2. a RPC de leitura whatsapp_contar_nao_lidas(p_conversas uuid[]).
--
-- A conta é a mesma do ponto de não lida: mensagem do CLIENTE (fora as que
-- vieram da sincronização do histórico, do_historico) que CHEGOU ao Regra+
-- (recebida_em, o relógio do banco) depois do lida_ate de quem chama. Sem
-- leitura, contam todas as do cliente. A mensagem que o cliente apagou depois
-- continua contando (ela chegou e a pessoa não viu), como no ponto.
--
-- Só lê. Nada aqui grava, e o admin da Regra 3 não tem caminho especial: o
-- buffet é sempre o de quem chama (private.empresa_conversas), nunca um
-- parâmetro. A tela trata a função que ainda não existe como "sem número" (o
-- círculo fica sem o número, como antes).
set local lock_timeout = '5s';

-- ═══════════════════════════════════════════════════════════════════════════
-- 0. O QUE ESTA MIGRAÇÃO PRESSUPÕE
-- ═══════════════════════════════════════════════════════════════════════════
do $pre$
declare
  _falta text[] := array[]::text[];
begin
  if to_regclass('public.whatsapp_conversa') is null
     or to_regclass('public.whatsapp_mensagem') is null
     or to_regclass('public.whatsapp_leitura') is null then
    _falta := _falta || '20260930200000_central_conversas_espelho (as tabelas da central)'::text;
  end if;
  if to_regprocedure('private.empresa_conversas()') is null then
    _falta := _falta || '20260930200000_central_conversas_espelho (private.empresa_conversas)'::text;
  end if;
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'whatsapp_mensagem' and column_name = 'do_historico') then
    _falta := _falta || '20260930200000_central_conversas_espelho (whatsapp_mensagem.do_historico)'::text;
  end if;
  if cardinality(_falta) > 0 then
    raise exception 'Aplique antes: %', array_to_string(_falta, '; ');
  end if;
end
$pre$;

-- ═══════════════════════════════════════════════════════════════════════════
-- 1. O ÍNDICE DA CONTA
-- ═══════════════════════════════════════════════════════════════════════════
-- O índice da conversa aberta (idx_whatsapp_mensagem_conversa) é por
-- enviada_em, a hora do WhatsApp; a conta é pela chegada. Parcial: só as
-- mensagens que contam (do cliente, fora do histórico), então ele fica
-- pequeno e a conta vira uma varredura curta de (conversa, chegada).
create index if not exists idx_whatsapp_mensagem_cliente_chegada
  on public.whatsapp_mensagem (conversa_id, recebida_em)
  where autor = 'cliente' and not do_historico;

-- ═══════════════════════════════════════════════════════════════════════════
-- 2. A RPC DA TELA
-- ═══════════════════════════════════════════════════════════════════════════
-- Recebe os ids de uma página da lista (a tela pede uma vez por página) e
-- devolve uma linha por conversa do buffet de quem chama: os ids de outro
-- buffet, ou que não existem, ficam de fora sem erro. No máximo 200 ids por
-- chamada (o resto é ignorado) e a conta para em 100 por conversa (a tela
-- mostra "99+"): o custo fica limitado mesmo numa conversa enorme nunca lida.
-- Quem não vê as conversas recebe zero linhas.
create or replace function public.whatsapp_contar_nao_lidas(p_conversas uuid[])
returns table (conversa_id uuid, qtd integer)
language sql
stable
security definer
set search_path to 'public'
as $fn$
  with buffet as (
    select private.empresa_conversas() as empresa_id
  ),
  pedidas as (
    select distinct u.id
      from unnest((coalesce(p_conversas, array[]::uuid[]))[1:200]) as u(id)
  )
  select c.id,
         (select count(*)::integer
            from (select 1
                    from public.whatsapp_mensagem m
                   where m.conversa_id = c.id
                     and m.autor = 'cliente'
                     and not m.do_historico
                     and m.recebida_em > coalesce(l.lida_ate, '-infinity'::timestamptz)
                   limit 100) x)
    from pedidas p
    join public.whatsapp_conversa c on c.id = p.id
    join buffet b on b.empresa_id = c.empresa_id
    left join public.whatsapp_leitura l on l.conversa_id = c.id and l.usuario_id = auth.uid();
$fn$;

comment on function public.whatsapp_contar_nao_lidas(uuid[]) is
  'Mensagens do cliente que chegaram depois da leitura de quem chama, por conversa do buffet dele (até 200 ids, conta até 100). Só lê.';

revoke execute on function public.whatsapp_contar_nao_lidas(uuid[]) from public, anon;
grant execute on function public.whatsapp_contar_nao_lidas(uuid[]) to authenticated;

-- ═══════════════════════════════════════════════════════════════════════════
-- 3. A TRAVA FINAL
-- ═══════════════════════════════════════════════════════════════════════════
do $trava$
begin
  if has_function_privilege('anon', 'public.whatsapp_contar_nao_lidas(uuid[])', 'execute') then
    raise exception 'anon não deveria executar whatsapp_contar_nao_lidas';
  end if;
  if not has_function_privilege('authenticated', 'public.whatsapp_contar_nao_lidas(uuid[])', 'execute') then
    raise exception 'authenticated precisa executar whatsapp_contar_nao_lidas';
  end if;
end
$trava$;

notify pgrst, 'reload schema';
