-- Ofertas antes da venda: "nova" e "recente" passam a valer só pela data de
-- CRIAÇÃO na plataforma (decisão do dono de 06/10/2026).
--
-- POR QUÊ: na primeira busca de verdade no Guru (06/10/2026, 14:06 de
-- Brasília) as 71 ofertas ativas sem venda vieram TODAS com updated_at em
-- outubro de 2026, criadas entre 2023 e setembro de 2026: o Guru mexeu em
-- todas de uma vez. Com a alteração contando, as 71 entravam na aba e
-- ganhavam o selo "Nova"; pela criação são 8 na aba (60 dias) e 1 com o selo
-- (30 dias). A mesma lição do is_active dos produtos: marca da plataforma que
-- muda em massa não serve para dizer o que é novo.
--
-- O QUE MUDA: só o corpo de guru_oferta_recente e guru_oferta_nova. A
-- assinatura (p_criada, p_alterada) fica, para o catálogo, a busca e o
-- remover continuarem chamando igual; p_alterada passa a ser ignorado. Oferta
-- antiga relançada no Guru aparece depois da primeira venda ou quando ganha
-- grupo pela tela. A tela usa a mesma conta (dataDaOferta em
-- src/lib/ofertas.ts).
--
-- Desfazer: ROLLBACK-20261006170000_ofertas_novas_pela_criacao.sql.
set local lock_timeout = '5s';

create or replace function calendario.guru_oferta_recente(p_criada timestamptz, p_alterada timestamptz)
returns boolean
language sql
stable
set search_path = calendario, public
as $$
  select coalesce(p_criada >= now() - interval '60 days', false);
$$;

comment on function calendario.guru_oferta_recente(timestamptz, timestamptz) is
  'Interna. A oferta foi criada na plataforma nos últimos 60 dias (a data de alteração não conta desde 06/10/2026). Corte da oferta da busca no Guru sem venda no catálogo.';

create or replace function calendario.guru_oferta_nova(p_criada timestamptz, p_alterada timestamptz)
returns boolean
language sql
stable
set search_path = calendario, public
as $$
  select coalesce((p_criada at time zone 'America/Sao_Paulo')::date
                  >= (now() at time zone 'America/Sao_Paulo')::date - 30, false);
$$;

comment on function calendario.guru_oferta_nova(timestamptz, timestamptz) is
  'Interna. A oferta foi criada na plataforma nos últimos 30 dias, em dia de Brasília (a data de alteração não conta desde 06/10/2026): o selo Nova da tela e as ofertas novas que a busca no Guru anuncia.';

comment on function calendario.guru_ofertas_do_catalogo() is
  'Tela (admin). As ofertas que já venderam (da venda mais recente para a mais antiga) e as cadastradas ainda sem linha em guru_vendas: com venda como item, direito ou pendência aberta, com grupo ou vencimento, ou ativas (as da busca no Guru só se criadas lá nos últimos 60 dias). Com plataforma, vendas pagas, primeira e última venda paga, grupo, vencimento, fonte, valor e link do checkout.';
