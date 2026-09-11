-- ════════════════════════════════════════════════════════════════════════════
-- GURU — pegar o lote da fila sem duas execuções brigarem pelo mesmo evento
-- ════════════════════════════════════════════════════════════════════════════
-- A processadora pode rodar duas vezes ao mesmo tempo: o empurrão do webhook e
-- a rotina periódica se cruzam a cada venda. Sem `for update skip locked`, as
-- duas leriam os mesmos eventos pendentes e provisionariam em dobro — duas
-- contas, dois convites, e o segundo convite invalidando o link do primeiro.
--
-- Isso não dá para fazer pela API REST: precisa ser uma função.
-- ════════════════════════════════════════════════════════════════════════════

create or replace function calendario.guru_pegar_lote(p_limite integer default 20)
returns setof calendario.guru_eventos
language sql
volatile
security definer
set search_path to 'calendario', 'public'
as $fn$
  update calendario.guru_eventos e
     set situacao   = 'processando',
         tentativas = e.tentativas + 1
   where e.id in (
     select id from calendario.guru_eventos
      where situacao = 'pendente'
         -- Reprocessamento agendado: só depois da hora marcada pelo backoff.
         or (situacao = 'erro' and erro_tipo = 'transitorio'
             and coalesce(proxima_em, recebido_em) <= now())
      order by coalesce(proxima_em, recebido_em)
      limit greatest(1, least(coalesce(p_limite, 20), 100))
      for update skip locked
   )
  returning e.*;
$fn$;

comment on function calendario.guru_pegar_lote(integer) is
  'Marca até N eventos como "processando" e devolve. `skip locked` faz duas execuções simultâneas pegarem lotes DIFERENTES em vez de brigarem pelo mesmo evento. Erro permanente nunca volta sozinho: só por reprocessamento manual na tela.';

revoke execute on function calendario.guru_pegar_lote(integer) from public, anon;
grant  execute on function calendario.guru_pegar_lote(integer) to service_role;

-- Evento que travou em "processando" (a função morreu no meio, o deploy
-- reiniciou, o timeout estourou) precisa voltar para a fila, senão a venda fica
-- parada para sempre sem ninguém perceber — e "parado em silêncio" é
-- exatamente a falha que esta arquitetura existe para evitar.
create or replace function calendario.guru_destravar(p_minutos integer default 15)
returns integer
language sql
volatile
security definer
set search_path to 'calendario', 'public'
as $fn$
  with soltos as (
    update calendario.guru_eventos
       set situacao = 'pendente', proxima_em = now()
     where situacao = 'processando'
       and coalesce(processado_em, recebido_em) < now() - make_interval(mins => greatest(1, p_minutos))
    returning 1)
  select count(*)::int from soltos;
$fn$;

revoke execute on function calendario.guru_destravar(integer) from public, anon;
grant  execute on function calendario.guru_destravar(integer) to service_role;
