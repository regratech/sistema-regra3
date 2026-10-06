-- Desfaz 20261006170000_ofertas_novas_pela_criacao.sql: "nova" e "recente"
-- voltam a valer pela data mais recente entre a criação e a alteração na
-- plataforma (os corpos da migração 20261005200000). Com o Guru tendo mexido
-- em todas as ofertas em outubro de 2026, isso põe de volta na aba as 71
-- ofertas ativas sem venda, todas com o selo Nova.
set local lock_timeout = '5s';

create or replace function calendario.guru_oferta_recente(p_criada timestamptz, p_alterada timestamptz)
returns boolean
language sql
stable
set search_path = calendario, public
as $$
  select coalesce(greatest(p_criada, p_alterada) >= now() - interval '60 days', false);
$$;

comment on function calendario.guru_oferta_recente(timestamptz, timestamptz) is
  'Interna. A oferta foi criada ou alterada na plataforma nos últimos 60 dias. Corte da oferta da busca no Guru sem venda (catálogo e ofertas novas da busca).';

create or replace function calendario.guru_oferta_nova(p_criada timestamptz, p_alterada timestamptz)
returns boolean
language sql
stable
set search_path = calendario, public
as $$
  select coalesce((greatest(p_criada, p_alterada) at time zone 'America/Sao_Paulo')::date
                  >= (now() at time zone 'America/Sao_Paulo')::date - 30, false);
$$;

comment on function calendario.guru_oferta_nova(timestamptz, timestamptz) is
  'Interna. A oferta foi criada ou alterada na plataforma nos últimos 30 dias, em dia de Brasília: o selo Nova da tela e as ofertas novas que a busca no Guru anuncia.';

comment on function calendario.guru_ofertas_do_catalogo() is
  'Tela (admin). As ofertas que já venderam (da venda mais recente para a mais antiga) e as cadastradas ainda sem linha em guru_vendas: com venda como item, direito ou pendência aberta, com grupo ou vencimento, ou ativas (as da busca no Guru só se criadas ou alteradas lá nos últimos 60 dias). Com plataforma, vendas pagas, primeira e última venda paga, grupo, vencimento, fonte, valor e link do checkout.';
