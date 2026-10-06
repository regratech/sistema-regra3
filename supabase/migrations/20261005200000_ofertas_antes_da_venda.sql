-- Ofertas antes da primeira venda: a aba Ofertas passa a mostrar também as
-- ofertas cadastradas que ainda não venderam.
--
-- PEDIDO DO DONO (05/10/2026): as ofertas novas do Guru e do Kirvano aparecem
-- em Configurações, Grupos de acesso, Ofertas ANTES da primeira venda, para ele
-- escolher o grupo de acesso e o vencimento antes de abrir as vendas. Até aqui
-- o catálogo agrupava só guru_vendas: oferta nova só aparecia depois do
-- primeiro evento de venda.
--
-- DE ONDE VÊM AS OFERTAS SEM VENDA
--   . Guru: a Edge Function guru-ofertas lê a API (os produtos e as ofertas de
--     cada produto) de 10 em 10 minutos pelo pg_cron
--     (supabase/agendador/guru-ofertas.sql) e pelo botão "Atualizar ofertas", e
--     grava tudo de uma vez pela RPC guru_ofertas_sincronizar.
--   . Kirvano: não tem API nem webhook de oferta. O dono cola o link do
--     checkout e a tela grava pela RPC guru_oferta_kirvano_adicionar.
--
-- O QUE ESTE ARQUIVO MUDA
--   1. guru_ofertas ganha fonte, ativa, criada_na_plataforma,
--      alterada_na_plataforma, valor e checkout_url.
--   2. guru_ofertas_sincronizacao: o estado da busca no Guru e a trava (uma
--      linha só).
--   3. As regras que o catálogo, a busca e o remover dividem:
--      guru_instante_da_api, guru_oferta_recente, guru_ofertas_com_venda e
--      guru_oferta_nova.
--   4. guru_ofertas_segredo_confere, guru_ofertas_sinc_comecar,
--      guru_ofertas_sinc_terminar e guru_ofertas_sincronizar: só a função
--      guru-ofertas (service_role) chama.
--   5. guru_ofertas_do_catalogo: as vendas mais as cadastradas sem venda.
--   6. guru_oferta_kirvano_adicionar e guru_oferta_kirvano_remover (tela).
--   7. guru_ofertas_do_grupo_definir: oferta sem nome não derruba mais o
--      Salvar do diálogo do grupo.
--
-- POR QUE É SEGURO PARA O ACESSO DE QUEM JÁ COMPROU
--   Linha de guru_ofertas sem grupo é inerte: guru_acessos_por_compras,
--   guru_sincronizar_grupos, guru_grupo_seguro, guru_recalcular_oferta,
--   guru_previa_acesso_interna e guru_resumo_por_compras exigem o.group_id ou
--   fazem left join (conferido em 05/10/2026). A busca no Guru nunca toca em
--   group_id, data_vencimento, duracao_dias, prioridade, produto_id de linha
--   existente, fonte, criado_em, atualizado_em nem visto_em. atualizado_em
--   continua querendo dizer "última mudança feita por gente" e visto_em
--   continua sendo do processador.
--
-- CORREÇÕES DA CRÍTICA DE 05/10/2026 (aplicadas aqui)
--   . Oferta sem nome (o order bump kirvano:50db6f54 de hoje, ou a do Kirvano
--     adicionada sem nome) fazia o Salvar do diálogo do grupo falhar com 23502:
--     o diálogo manda nome nulo e guru_ofertas_do_grupo_definir inseria nulo
--     numa coluna not null (o Postgres confere a linha proposta antes do
--     on conflict). Seção 7.
--   . "Tem venda" não é só guru_vendas: o order bump do Kirvano vende como ITEM
--     da transação de outra oferta e não ganha linha própria em guru_vendas.
--     Tem venda quem está em guru_vendas, é oferta de um evento (a principal ou
--     um item, a mesma leitura de guru_reenfileirar_por_oferta), tem direito em
--     guru_direitos ou está numa pendência aberta (sugestao.ofertas). Vale no
--     catálogo, na busca, no remover e no ROLLBACK. Seção 3.
--   . Oferta antiga do Guru que nunca vendeu não inunda a aba nem o diálogo do
--     grupo: a que veio da busca e não tem venda só aparece se foi criada ou
--     alterada no Guru nos últimos 60 dias, ou se já tem grupo ou vencimento.
--     Seção 3.
--
-- CORREÇÕES DA REVISÃO FINAL DE 05/10/2026 (aplicadas aqui)
--   . Uma leitura "completa" que voltava com zero ofertas desativava todas as
--     ofertas do Guru dos produtos lidos. Agora a desativação só alcança o
--     produto que veio com pelo menos uma oferta nesta leitura e só quando
--     alguma oferta lida casou com venda. Seção 4.4.
--   . Leitura completa = a função mandou a lista dos produtos completos (ela
--     só manda numa varredura completa). O produto que o Guru recusa fica fora
--     da lista e não deixa mais a leitura "incompleta" para sempre. Seção 4.4.
--   . As "ofertas novas" que a busca anuncia são as que a tela marca com o
--     selo Nova: sem venda e criadas ou alteradas no Guru nos últimos 30 dias,
--     em dia de Brasília (guru_oferta_nova). Inclui a oferta que já existia e
--     passou a ser nova agora (relançada ou reativada). Seções 3.4 e 4.4.
--   . O segredo do agendador só vale cru (o hash dele não abre mais a porta).
--
-- ORDEM DA PUBLICAÇÃO: esta migração, o Vault, a função guru-ofertas (com
-- verify_jwt desligado), o ensaio e a primeira busca à mão, o agendador e o
-- site (cabeçalho de supabase/agendador/guru-ofertas.sql). O banco novo com o
-- site antigo funciona: o catálogo só ganhou colunas no fim.
--
-- Desfazer: ROLLBACK-20261005200000_ofertas_antes_da_venda.sql.
set local lock_timeout = '5s';

-- ═══════════════════════════════════════════════════════════════════════════
-- 1. AS COLUNAS NOVAS DA OFERTA
-- ═══════════════════════════════════════════════════════════════════════════
-- As 14 linhas de hoje não recebem UPDATE: os defaults preenchem fonte 'venda'
-- (todas nasceram de venda: processador ou tela de Ofertas) e ativa true, e o
-- resto fica nulo até a primeira busca no Guru. Coluna com default constante é
-- só metadado no Postgres 17 (17.6, conferido): a tabela não é reescrita.
-- O processador (garantirProduto) continua fazendo upsert só de oferta_id,
-- produto_id e visto_em: linha nova nasce 'venda' e ativa pelos defaults e
-- linha existente não perde nada.
alter table calendario.guru_ofertas
  add column if not exists fonte text not null default 'venda',
  add column if not exists ativa boolean not null default true,
  add column if not exists criada_na_plataforma timestamptz,
  add column if not exists alterada_na_plataforma timestamptz,
  add column if not exists valor numeric(12,2),
  add column if not exists checkout_url text;

alter table calendario.guru_ofertas
  drop constraint if exists guru_ofertas_fonte_check,
  drop constraint if exists guru_ofertas_valor_check,
  drop constraint if exists guru_ofertas_checkout_url_check,
  add constraint guru_ofertas_fonte_check check (fonte in ('venda', 'api', 'manual')),
  add constraint guru_ofertas_valor_check check (valor is null or valor >= 0),
  add constraint guru_ofertas_checkout_url_check check (checkout_url is null or checkout_url ~ '^https://');

comment on column calendario.guru_ofertas.fonte is
  'De onde a linha nasceu, que nunca muda: venda (processador, tela de Ofertas, diálogo do grupo), api (busca no Guru pela guru-ofertas) ou manual (link do checkout do Kirvano).';
comment on column calendario.guru_ofertas.ativa is
  'A oferta está ativa na plataforma (is_active da API do Guru). Kirvano fica sempre true. Oferta sem venda e desativada só aparece na aba Ofertas com grupo ou vencimento.';
comment on column calendario.guru_ofertas.criada_na_plataforma is
  'created_at da oferta na API do Guru. Kirvano: nulo.';
comment on column calendario.guru_ofertas.alterada_na_plataforma is
  'updated_at da oferta na API do Guru. Oferta antiga mexida no Guru volta a aparecer sem venda (corte de 60 dias). Kirvano: nulo.';
comment on column calendario.guru_ofertas.valor is
  'Preço em reais, quando a plataforma informa (Guru só em BRL; Kirvano pelo checkout).';
comment on column calendario.guru_ofertas.checkout_url is
  'Link do checkout (sempre https).';

-- ═══════════════════════════════════════════════════════════════════════════
-- 2. O ESTADO DA BUSCA NO GURU (UMA LINHA SÓ)
-- ═══════════════════════════════════════════════════════════════════════════
-- A trava existe porque o agendador e o botão fariam pedidos idênticos ao
-- mesmo tempo, que o Guru recusa com 429 "Identical concurrent request
-- avoided". Ela vence sozinha em 3 minutos: a função morta no meio não prende
-- a busca para sempre. Só quem tem o token solta a trava.
create table if not exists calendario.guru_ofertas_sincronizacao (
  id              boolean primary key default true check (id),
  rodando_desde   timestamptz,
  rodando_por     text check (rodando_por in ('agendador', 'admin')),
  rodando_token   uuid,
  ultima_em       timestamptz,
  ultima_completa boolean,
  ultima_origem   text check (ultima_origem in ('agendador', 'admin')),
  ultimo_resumo   jsonb,
  ultimo_erro     text,
  ultimo_erro_em  timestamptz,
  atualizado_em   timestamptz not null default now()
);
insert into calendario.guru_ofertas_sincronizacao (id) values (true) on conflict (id) do nothing;

comment on table calendario.guru_ofertas_sincronizacao is
  'Uma linha só: a trava e o resultado da última busca de ofertas no Guru (Edge Function guru-ofertas). O admin lê; só a função grava, pelas RPCs guru_ofertas_sinc_*.';

alter table calendario.guru_ofertas_sincronizacao enable row level security;
drop policy if exists guru_ofertas_sincronizacao_admin_le on calendario.guru_ofertas_sincronizacao;
create policy guru_ofertas_sincronizacao_admin_le on calendario.guru_ofertas_sincronizacao
  for select to authenticated
  using ((select calendario.has_role(auth.uid(), 'admin'::calendario.app_role)));
-- O schema calendario não tem privilégio padrão: sem estes grants a tela não lê
-- e a função não grava.
revoke all on calendario.guru_ofertas_sincronizacao from public, anon, authenticated;
grant select on calendario.guru_ofertas_sincronizacao to authenticated;
grant select, insert, update on calendario.guru_ofertas_sincronizacao to service_role;

-- ═══════════════════════════════════════════════════════════════════════════
-- 3. AS REGRAS DIVIDIDAS
-- ═══════════════════════════════════════════════════════════════════════════

-- 3.1 Data que veio da API, sem nunca derrubar a busca inteira.
-- A guru-ofertas manda ISO 8601, mas um texto estranho num único campo não
-- pode abortar a gravação de 500 ofertas. Aceita também epoch em segundos ou
-- milissegundos (o formato cru do Guru). pg_input_is_valid (Postgres 16 ou
-- mais) confere sem exceção: um bloco exception por chamada abriria uma
-- subtransação por oferta. Fora de 2000 até amanhã vira nulo ('infinity', por
-- exemplo, deixaria a oferta "recente" para sempre).
create or replace function calendario.guru_instante_da_api(p_valor text)
returns timestamptz
language plpgsql
stable
set search_path = calendario, public
as $$
declare
  v text := btrim(coalesce(p_valor, ''));
  t timestamptz;
begin
  if v ~ '^[0-9]{9,10}(\.[0-9]+)?$' then
    t := to_timestamp(v::double precision);
  elsif v ~ '^[0-9]{12,13}$' then
    t := to_timestamp(v::double precision / 1000);
  elsif v ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}' and pg_input_is_valid(v, 'timestamptz') then
    t := v::timestamptz;
  end if;
  if t is null or t < timestamptz '2000-01-01 00:00:00+00' or t > now() + interval '1 day' then
    return null;
  end if;
  return t;
end;
$$;

comment on function calendario.guru_instante_da_api(text) is
  'Interna. Data da API do Guru (ISO 8601 ou epoch em segundos ou milissegundos) para timestamptz; inválida ou fora de 2000 até amanhã vira nulo, sem exceção.';
revoke all on function calendario.guru_instante_da_api(text) from public, anon, authenticated;
grant execute on function calendario.guru_instante_da_api(text) to service_role;

-- 3.2 O corte das ofertas antigas (crítica de 05/10/2026).
-- Entre os produtos do Guru há testes, cópias e lotes de 2024 e 2025, e
-- is_active vale 0 nos 138 produtos (marca que não dá para confiar). Sem um
-- corte, a primeira busca despejaria na aba e no diálogo do grupo toda oferta
-- ativa que nunca vendeu, de qualquer idade. 60 dias: o dobro do selo "Nova"
-- da tela (30), para caber a oferta criada com antecedência para um
-- lançamento. A data de alteração também conta: a oferta antiga que o dono
-- mexe no Guru para relançar volta a aparecer. Sem nenhuma das duas datas não
-- é recente (a data em que a linha entrou aqui não serve: na primeira busca
-- todas entram juntas).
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
revoke all on function calendario.guru_oferta_recente(timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function calendario.guru_oferta_recente(timestamptz, timestamptz) to service_role;

-- 3.3 As ofertas que têm venda, de qualquer jeito (crítica de 05/10/2026).
-- guru_vendas tem uma linha por transação, com a oferta PRINCIPAL. O order bump
-- do Kirvano só aparece em guru_eventos.payload.items[].offer: o
-- kirvano:50db6f54 tem 2 compradores pagos parados (eventos ac56687a e
-- a5efbf12) e nenhuma linha em guru_vendas. Contar só guru_vendas o mostraria
-- como "sem vendas", com o selo Nova, e deixaria o remover apagá-lo.
-- Tem venda a oferta que:
--   . está em guru_vendas;
--   . é a oferta de um evento: a coluna oferta_id, product.offer.id ou um item
--     (offer em texto ou objeto), a mesma leitura de guru_reenfileirar_por_oferta;
--   . tem linha em guru_direitos;
--   . está numa pendência aberta (sugestao.ofertas), que é a venda parada
--     esperando o grupo.
-- vendas_como_item: quantas transações levaram a oferta como item sem ser a
-- principal (o order bump). Os itens do Guru nunca trazem outra oferta
-- (conferido: 20 itens, 0 diferentes); os do Kirvano sim.
create or replace function calendario.guru_ofertas_com_venda()
returns table (oferta_id text, vendas_como_item bigint)
language sql
stable
set search_path = calendario, public
as $$
  with itens as (
    select x.oferta_id,
           coalesce(e.transacao_id, e.id::text) as transacao,
           x.oferta_id is distinct from e.oferta_id
             and x.oferta_id is distinct from (e.payload #>> '{product,offer,id}') as como_item
      from calendario.guru_eventos e
      cross join lateral (
        select case jsonb_typeof(i -> 'offer')
                 when 'string' then i ->> 'offer'
                 when 'object' then i -> 'offer' ->> 'id'
               end as oferta_id
          from jsonb_array_elements(
                 case when jsonb_typeof(e.payload -> 'items') = 'array'
                      then e.payload -> 'items' else '[]'::jsonb end) i
      ) x
  ),
  provas as (
    select v.oferta_id, null::text as transacao_item
      from calendario.guru_vendas v
    union all
    select e.oferta_id, null
      from calendario.guru_eventos e
    union all
    select e.payload #>> '{product,offer,id}', null
      from calendario.guru_eventos e
    union all
    select i.oferta_id, case when i.como_item then i.transacao end
      from itens i
    union all
    select d.oferta_id, null
      from calendario.guru_direitos d
    union all
    select s.oferta_id, null
      from calendario.guru_pendencias p
      cross join lateral jsonb_array_elements_text(
             case when jsonb_typeof(p.sugestao -> 'ofertas') = 'array'
                  then p.sugestao -> 'ofertas' else '[]'::jsonb end) s(oferta_id)
     where p.situacao = 'aberta'
  )
  select p.oferta_id, count(distinct p.transacao_item) as vendas_como_item
    from provas p
   where coalesce(btrim(p.oferta_id), '') <> ''
   group by p.oferta_id;
$$;

comment on function calendario.guru_ofertas_com_venda() is
  'Interna. As ofertas com alguma venda: guru_vendas, oferta de um evento (coluna, product.offer.id ou items[].offer), guru_direitos ou pendência aberta (sugestao.ofertas). vendas_como_item = transações em que ela foi item sem ser a principal (order bump).';
revoke all on function calendario.guru_ofertas_com_venda() from public, anon, authenticated;
grant execute on function calendario.guru_ofertas_com_venda() to service_role;

-- 3.4 O selo "Nova" da tela (revisão final de 05/10/2026).
-- A mesma conta de ehOfertaNova (src/lib/ofertas.ts): criada ou alterada no
-- Guru nos últimos 30 dias, contados em dia de Brasília; data no futuro
-- também conta. É o critério das "ofertas novas" que a busca anuncia: o aviso
-- do botão só nomeia o que a tela marca com o selo e põe no topo. Antes o
-- aviso contava pelo corte de 60 dias e nomeava ofertas que a tela deixava no
-- meio da lista, sem selo.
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
revoke all on function calendario.guru_oferta_nova(timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function calendario.guru_oferta_nova(timestamptz, timestamptz) to service_role;

-- ═══════════════════════════════════════════════════════════════════════════
-- 4. AS RPCs DA FUNÇÃO guru-ofertas (SÓ service_role)
-- ═══════════════════════════════════════════════════════════════════════════

-- 4.1 O segredo do agendador mora só no Vault.
-- Nesta entrega não dá para criar segredo de ambiente na Edge Function, então
-- a função manda o cabeçalho x-ofertas-secret para cá e o banco compara com o
-- Vault. Comparação pelos SHA-256, não pelo texto. Só o segredo cru vale: a
-- função manda o segredo cru, e aceitar também o hash dele só dobraria o que
-- abre a porta (revisão final de 05/10/2026).
create or replace function calendario.guru_ofertas_segredo_confere(p_segredo text)
returns text
language plpgsql
stable
security definer
set search_path = calendario, public
as $$
declare
  v_esperado text;
begin
  select s.decrypted_secret into v_esperado
    from vault.decrypted_secrets s
   where s.name = 'guru_ofertas_secret'
   limit 1;
  if coalesce(v_esperado, '') = '' then
    return 'sem_segredo';
  end if;
  if coalesce(p_segredo, '') <> ''
     and sha256(convert_to(p_segredo, 'UTF8')) = sha256(convert_to(v_esperado, 'UTF8')) then
    return 'ok';
  end if;
  return 'diferente';
end;
$$;

comment on function calendario.guru_ofertas_segredo_confere(text) is
  'Servidor (guru-ofertas). Confere o cabeçalho x-ofertas-secret do agendador contra o Vault (guru_ofertas_secret): ok, diferente ou sem_segredo.';
revoke all on function calendario.guru_ofertas_segredo_confere(text) from public, anon, authenticated;
grant execute on function calendario.guru_ofertas_segredo_confere(text) to service_role;

-- 4.2 A trava: pega se livre ou vencida (3 minutos). null = ocupado.
create or replace function calendario.guru_ofertas_sinc_comecar(p_origem text)
returns uuid
language plpgsql
volatile
security definer
set search_path = calendario, public
as $$
declare
  v_token uuid := gen_random_uuid();
begin
  if p_origem is null or p_origem not in ('agendador', 'admin') then
    raise exception 'Origem inválida.' using errcode = '22023';
  end if;
  insert into calendario.guru_ofertas_sincronizacao (id) values (true) on conflict (id) do nothing;
  update calendario.guru_ofertas_sincronizacao
     set rodando_desde = now(), rodando_por = p_origem, rodando_token = v_token, atualizado_em = now()
   where id
     and (rodando_desde is null or rodando_desde < now() - interval '3 minutes');
  if not found then
    return null;
  end if;
  return v_token;
end;
$$;

comment on function calendario.guru_ofertas_sinc_comecar(text) is
  'Servidor (guru-ofertas). Pega a trava da busca no Guru (livre ou parada há mais de 3 minutos) e devolve o token; null = outra busca em curso.';
revoke all on function calendario.guru_ofertas_sinc_comecar(text) from public, anon, authenticated;
grant execute on function calendario.guru_ofertas_sinc_comecar(text) to service_role;

-- 4.3 O fim: grava o resultado (ou o erro) e solta a trava só com o token certo.
-- Token nulo (falha antes de pegar a trava, como o token do Guru faltando)
-- registra o erro sem soltar a trava de ninguém.
create or replace function calendario.guru_ofertas_sinc_terminar(
  p_token uuid, p_origem text, p_completa boolean, p_resumo jsonb, p_erro text)
returns void
language plpgsql
volatile
security definer
set search_path = calendario, public
as $$
begin
  update calendario.guru_ofertas_sincronizacao s
     set ultima_em       = case when p_erro is null then now() else s.ultima_em end,
         ultima_completa = case when p_erro is null then coalesce(p_completa, false) else s.ultima_completa end,
         ultima_origem   = case when p_erro is null then p_origem else s.ultima_origem end,
         ultimo_resumo   = case when p_erro is null then p_resumo else s.ultimo_resumo end,
         ultimo_erro     = case when p_erro is null then s.ultimo_erro else left(p_erro, 500) end,
         ultimo_erro_em  = case when p_erro is null then s.ultimo_erro_em else now() end,
         rodando_desde   = case when s.rodando_token = p_token then null else s.rodando_desde end,
         rodando_por     = case when s.rodando_token = p_token then null else s.rodando_por end,
         rodando_token   = case when s.rodando_token = p_token then null else s.rodando_token end,
         atualizado_em   = now()
   where s.id;
end;
$$;

comment on function calendario.guru_ofertas_sinc_terminar(uuid, text, boolean, jsonb, text) is
  'Servidor (guru-ofertas). Grava o fim da busca no Guru (resumo ou erro) e solta a trava se o token for o dela.';
revoke all on function calendario.guru_ofertas_sinc_terminar(uuid, text, boolean, jsonb, text) from public, anon, authenticated;
grant execute on function calendario.guru_ofertas_sinc_terminar(uuid, text, boolean, jsonb, text) to service_role;

-- 4.4 A gravação em lote do que a API do Guru devolveu.
-- Entrada:
--   p_produtos: [{ produto_id, nome }], todos os produtos listados;
--   p_ofertas:  [{ oferta_id, produto_id, nome, ativa, criada_em, alterada_em,
--                  valor, checkout_url }];
--   p_produtos_completos: produtos com TODAS as páginas de ofertas lidas.
-- Regras:
--   . Só id do Guru: uuid, guardado em minúsculas (os 357 oferta_id do Guru em
--     guru_vendas estão em minúsculas). kirvano:, vazio ou id que não é uuid
--     fica de fora, na oferta e no produto dela, e é contado em
--     ofertas_ignoradas e produtos_ignorados: a busca no Guru nunca grava
--     Kirvano.
--   . Produto novo entra com o nome da API; produto existente só troca o nome
--     por um nome não vazio e diferente. Produto citado só em oferta entra com
--     nome vazio, por causa da chave estrangeira.
--   . Oferta nova entra com fonte 'api'. Oferta existente: nome só troca por um
--     não vazio; ativa e valor sempre do Guru; datas e link com coalesce. Linha
--     igual não é regravada (nada de escrita a cada 10 minutos à toa). Nunca
--     toca em group_id, data_vencimento, duracao_dias, prioridade, produto_id,
--     fonte, criado_em, atualizado_em nem visto_em.
--   . Leitura completa = p_produtos_completos veio preenchido. A guru-ofertas
--     só manda essa lista quando nenhum produto ficou de fora por falha
--     passageira (numa leitura cortada ela manda a lista vazia); o produto que
--     o Guru recusa (403, 404) ou que trouxe id fora do formato fica fora da
--     lista. Antes a regra exigia todos os produtos de p_produtos na lista, e
--     um único produto sempre recusado deixava a leitura incompleta para
--     sempre (revisão final de 05/10/2026).
--   . Desativa a oferta do Guru que sumiu da listagem SÓ com leitura
--     completa, SÓ nos produtos completos que vieram com pelo menos uma
--     oferta nesta leitura e SÓ quando alguma oferta lida casou com venda.
--     Uma leitura que voltou vazia (o Guru devolvendo página em branco)
--     desativava todas as ofertas dos produtos lidos (revisão final).
--   . Leitura completa com 20 ofertas ou mais e nenhuma casando com
--     guru_vendas: ids que não batem, nada é gravado (a alternativa seria
--     criar centenas de ofertas que nunca casam com venda).
--   . ofertas_novas: as que passam a ter o selo Nova da tela com esta
--     gravação: ativas, sem venda nenhuma (seção 3.3), criadas ou alteradas
--     nos últimos 30 dias (seção 3.4) e que antes não eram novas (inseridas
--     agora, ou que já existiam e foram relançadas ou reativadas).
create or replace function calendario.guru_ofertas_sincronizar(
  p_produtos jsonb default '[]'::jsonb,
  p_ofertas jsonb default '[]'::jsonb,
  p_produtos_completos text[] default '{}'::text[])
returns jsonb
language plpgsql
volatile
security definer
set search_path = calendario, public
as $$
declare
  c_uuid constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
  v_produtos  jsonb := case when jsonb_typeof(p_produtos) = 'array' then p_produtos else '[]'::jsonb end;
  v_ofertas   jsonb := case when jsonb_typeof(p_ofertas)  = 'array' then p_ofertas  else '[]'::jsonb end;
  v_prod      jsonb;
  v_ofer      jsonb;
  v_ids       text[];
  v_completos text[];
  v_completa  boolean;
  v_casam     integer;
  v_produtos_novos     integer := 0;
  v_produtos_ignorados integer := 0;
  v_ofertas_ignoradas  integer := 0;
  v_inseridas   integer := 0;
  v_atualizadas integer := 0;
  v_qtd_novas   integer := 0;
  v_novas       jsonb := '[]'::jsonb;
  v_desativadas integer := 0;
begin
  -- Os produtos, limpos: um por id, o de nome preenchido na frente.
  with entrada as (
    select lower(btrim(x ->> 'produto_id')) as produto_id,
           left(coalesce(btrim(x ->> 'nome'), ''), 500) as nome
      from jsonb_array_elements(v_produtos) x
  )
  select coalesce((select jsonb_agg(jsonb_build_object('produto_id', d.produto_id, 'nome', d.nome))
                     from (select distinct on (e.produto_id) e.produto_id, e.nome
                             from entrada e
                            where e.produto_id ~ c_uuid
                            order by e.produto_id, (e.nome = '')) d), '[]'::jsonb),
         (select count(*) from entrada e where coalesce(e.produto_id, '') !~ c_uuid)
    into v_prod, v_produtos_ignorados;

  -- As ofertas, limpas: uma por id, oferta e produto do Guru.
  with entrada as (
    select lower(btrim(x ->> 'oferta_id'))  as oferta_id,
           lower(btrim(x ->> 'produto_id')) as produto_id,
           left(coalesce(btrim(x ->> 'nome'), ''), 500) as nome,
           case lower(coalesce(x ->> 'ativa', ''))
             when 'false' then false when '0' then false when 'f' then false
             else true
           end as ativa,
           calendario.guru_instante_da_api(x ->> 'criada_em') as criada,
           -- A guru-ofertas manda alterada_em; os outros dois nomes ficam
           -- aceitos para a função e o banco não precisarem andar juntos.
           calendario.guru_instante_da_api(coalesce(x ->> 'alterada_em', x ->> 'atualizada_em', x ->> 'updated_at')) as alterada,
           -- Até 9 dígitos inteiros: numeric(12,2) estoura com 10 depois do
           -- arredondamento, e um estouro derrubaria a gravação inteira.
           case when (x ->> 'valor') ~ '^[0-9]{1,9}(\.[0-9]+)?$'
                then round((x ->> 'valor')::numeric, 2) end as valor,
           case when (x ->> 'checkout_url') ~ '^https://' and length(x ->> 'checkout_url') <= 500
                then x ->> 'checkout_url' end as checkout_url
      from jsonb_array_elements(v_ofertas) x
  )
  select coalesce((select jsonb_agg(to_jsonb(d))
                     from (select distinct on (e.oferta_id) e.*
                             from entrada e
                            where e.oferta_id ~ c_uuid
                              and e.produto_id ~ c_uuid
                            order by e.oferta_id) d), '[]'::jsonb),
         (select count(*) from entrada e
           where not (coalesce(e.oferta_id, '') ~ c_uuid and coalesce(e.produto_id, '') ~ c_uuid))
    into v_ofer, v_ofertas_ignoradas;

  select coalesce(array_agg(e.oferta_id), '{}')
    into v_ids
    from jsonb_to_recordset(v_ofer) e(oferta_id text);

  select coalesce(array_agg(distinct lower(btrim(c))), '{}')
    into v_completos
    from unnest(coalesce(p_produtos_completos, '{}'::text[])) c
   where lower(btrim(c)) ~ c_uuid;

  v_completa := cardinality(v_completos) > 0;

  select count(*) into v_casam
    from calendario.guru_vendas v
   where v.oferta_id = any (v_ids);
  if v_completa and cardinality(v_ids) >= 20 and v_casam = 0 then
    raise exception 'Nenhuma oferta lida no Guru casou com as vendas: nada foi gravado.' using errcode = '22023';
  end if;

  with gravados as (
    insert into calendario.guru_produtos as p (produto_id, nome)
    select e.produto_id, e.nome
      from jsonb_to_recordset(v_prod) e(produto_id text, nome text)
    on conflict (produto_id) do update
       set nome = excluded.nome, atualizado_em = now()
     where excluded.nome <> '' and p.nome is distinct from excluded.nome
    returning (xmax = 0) as inserido
  )
  select count(*) filter (where inserido) into v_produtos_novos from gravados;

  insert into calendario.guru_produtos (produto_id, nome)
  select distinct e.produto_id, ''
    from jsonb_to_recordset(v_ofer) e(produto_id text)
  on conflict (produto_id) do nothing;

  with com_venda as materialized (
    select c.oferta_id from calendario.guru_ofertas_com_venda() c
  ), antes as materialized (
    -- A linha como estava ANTES desta gravação: todos os pedaços de um comando
    -- leem a mesma foto do banco. Serve para anunciar também a oferta que já
    -- existia e só agora ganha o selo Nova (relançada ou reativada no Guru).
    select o.oferta_id, o.ativa, o.criada_na_plataforma, o.alterada_na_plataforma
      from calendario.guru_ofertas o
     where o.oferta_id = any (v_ids)
  ), entrada as (
    select *
      from jsonb_to_recordset(v_ofer) e(oferta_id text, produto_id text, nome text, ativa boolean,
                                        criada timestamptz, alterada timestamptz,
                                        valor numeric, checkout_url text)
  ), gravadas as (
    insert into calendario.guru_ofertas as o
      (oferta_id, produto_id, nome, fonte, ativa, criada_na_plataforma, alterada_na_plataforma, valor, checkout_url)
    select e.oferta_id, e.produto_id, e.nome, 'api', e.ativa, e.criada, e.alterada, e.valor, e.checkout_url
      from entrada e
    on conflict (oferta_id) do update
       set nome                   = case when excluded.nome <> '' then excluded.nome else o.nome end,
           ativa                  = excluded.ativa,
           criada_na_plataforma   = coalesce(excluded.criada_na_plataforma, o.criada_na_plataforma),
           alterada_na_plataforma = coalesce(excluded.alterada_na_plataforma, o.alterada_na_plataforma),
           valor                  = excluded.valor,
           checkout_url           = coalesce(excluded.checkout_url, o.checkout_url)
     where (case when excluded.nome <> '' then excluded.nome else o.nome end,
            excluded.ativa,
            coalesce(excluded.criada_na_plataforma, o.criada_na_plataforma),
            coalesce(excluded.alterada_na_plataforma, o.alterada_na_plataforma),
            excluded.valor,
            coalesce(excluded.checkout_url, o.checkout_url))
           is distinct from
           (o.nome, o.ativa, o.criada_na_plataforma, o.alterada_na_plataforma, o.valor, o.checkout_url)
    returning o.oferta_id, o.produto_id, o.nome, o.ativa, o.criada_na_plataforma,
              o.alterada_na_plataforma, (xmax = 0) as inserida
  ), novas as (
    select g.*
      from gravadas g
     where g.ativa
       and calendario.guru_oferta_nova(g.criada_na_plataforma, g.alterada_na_plataforma)
       and not exists (select 1 from com_venda c where c.oferta_id = g.oferta_id)
       and (g.inserida
            or not exists (select 1 from antes a
                            where a.oferta_id = g.oferta_id
                              and a.ativa
                              and calendario.guru_oferta_nova(a.criada_na_plataforma, a.alterada_na_plataforma)))
  )
  select (select count(*) from gravadas where inserida),
         (select count(*) from gravadas where not inserida),
         (select count(*) from novas),
         coalesce((select jsonb_agg(jsonb_build_object(
                     'oferta_id', n.oferta_id,
                     'nome', n.nome,
                     'produto_nome', (select p.nome from calendario.guru_produtos p where p.produto_id = n.produto_id))
                     order by greatest(n.criada_na_plataforma, n.alterada_na_plataforma) desc nulls last)
                     from (select * from novas
                            order by greatest(criada_na_plataforma, alterada_na_plataforma) desc nulls last
                            limit 20) n), '[]'::jsonb)
    into v_inseridas, v_atualizadas, v_qtd_novas, v_novas;

  -- Só com leitura completa, só nos produtos que vieram com oferta nesta
  -- leitura e só com a prova de que os ids batem (v_casam): ver as regras no
  -- comentário de cima.
  if v_completa and v_casam > 0 then
    update calendario.guru_ofertas o
       set ativa = false
     where o.ativa
       and o.oferta_id ~ c_uuid
       and o.produto_id = any (v_completos)
       and o.produto_id in (select e.produto_id from jsonb_to_recordset(v_ofer) e(produto_id text))
       and not (o.oferta_id = any (v_ids));
    get diagnostics v_desativadas = row_count;
  end if;

  return jsonb_build_object(
    'produtos_novos',      v_produtos_novos,
    'ofertas_inseridas',   v_inseridas,
    'ofertas_atualizadas', v_atualizadas,
    'ofertas_novas',       v_qtd_novas,
    'novas',               v_novas,
    'ofertas_desativadas', v_desativadas,
    'ofertas_ignoradas',   v_ofertas_ignoradas,
    'produtos_ignorados',  v_produtos_ignorados,
    'leitura_completa',    v_completa);
end;
$$;

comment on function calendario.guru_ofertas_sincronizar(jsonb, jsonb, text[]) is
  'Servidor (guru-ofertas). Grava em lote os produtos e as ofertas lidos na API do Guru, sem tocar em grupo, vencimento, dias, prioridade, produto de oferta existente, fonte nem datas da linha. Desativa a oferta que sumiu só com leitura completa. Devolve as contagens e as ofertas novas (até 20).';
revoke all on function calendario.guru_ofertas_sincronizar(jsonb, jsonb, text[]) from public, anon, authenticated;
grant execute on function calendario.guru_ofertas_sincronizar(jsonb, jsonb, text[]) to service_role;

-- ═══════════════════════════════════════════════════════════════════════════
-- 5. O CATÁLOGO DA TELA
-- ═══════════════════════════════════════════════════════════════════════════
-- O tipo de retorno muda (colunas novas no fim), então drop e create, como a
-- 20260915210000 fez. As 12 primeiras colunas são as de antes, na mesma ordem:
-- o site antigo continua funcionando com o banco novo.
--
-- Ramo das vendas: igual ao de antes (guru_vendas agrupada), mais as colunas
-- da linha de guru_ofertas. vendas e vendas_pagas continuam sendo só as linhas
-- de guru_vendas; a venda como item (order bump) vem à parte, em
-- vendas_como_item.
--
-- Ramo das cadastradas: as linhas de guru_ofertas sem nenhuma linha em
-- guru_vendas. sem_vendas = nenhuma venda de nenhum jeito (seção 3.3). Aparece
-- se:
--   . tem venda de outro jeito (o order bump do Kirvano, um direito ou uma
--     pendência aberta): tem comprador esperando o grupo dela;
--   . já tem grupo ou vencimento: o dono nunca perde de vista o que configurou;
--   . está ativa e, se veio da busca no Guru, foi criada ou alterada no Guru
--     nos últimos 60 dias (seção 3.2).
-- nome pode vir nulo neste ramo (o order bump de hoje vem): a tela usa
-- nome, depois produto_nome, depois oferta_id.
--
-- Ordem: última venda, depois a data de criação ou de alteração no Guru (a
-- mais recente, a mesma da tela) ou de entrada aqui (Kirvano). A tela
-- reordena; esta ordem serve ao diálogo do grupo, que lista na ordem recebida.
drop function if exists calendario.guru_ofertas_do_catalogo();
create function calendario.guru_ofertas_do_catalogo()
returns table(
  oferta_id text, nome text, produto_id text, produto_nome text,
  vendas bigint, ultima_venda timestamptz, group_id uuid, vendas_pagas bigint,
  origem text, primeira_venda_paga timestamptz, ultima_venda_paga timestamptz, data_vencimento date,
  fonte text, sem_vendas boolean, ativa boolean, criada_na_plataforma timestamptz,
  adicionada_em timestamptz, valor numeric, checkout_url text,
  vendas_como_item bigint, alterada_na_plataforma timestamptz)
language sql
stable
security definer
set search_path = calendario, public
as $$
  with das_vendas as (
    select v.oferta_id,
           -- O nome mais recente vence: oferta renomeada na plataforma não fica
           -- com o rótulo antigo aqui.
           (array_agg(v.oferta_nome  order by v.criada_em desc nulls last))[1] as nome,
           (array_agg(v.produto_id   order by v.criada_em desc nulls last))[1] as produto_id,
           (array_agg(v.produto_nome order by v.criada_em desc nulls last))[1] as produto_nome,
           (array_agg(v.origem       order by v.criada_em desc nulls last))[1] as origem,
           count(*) as vendas,
           max(v.criada_em) as ultima_venda,
           count(*) filter (where v.pagou) as vendas_pagas,
           min(coalesce(v.confirmada_em, v.criada_em)) filter (where v.pagou) as primeira_venda_paga,
           max(coalesce(v.confirmada_em, v.criada_em)) filter (where v.pagou) as ultima_venda_paga
      from calendario.guru_vendas v
     where v.oferta_id is not null
       and calendario.has_role(auth.uid(), 'admin')
     group by v.oferta_id
  ),
  com_venda as materialized (
    select c.oferta_id, c.vendas_como_item
      from calendario.guru_ofertas_com_venda() c
     where calendario.has_role(auth.uid(), 'admin')
  ),
  tudo as (
    select d.oferta_id,
           coalesce(nullif(btrim(d.nome), ''), nullif(btrim(o.nome), '')) as nome,
           d.produto_id, d.produto_nome,
           d.vendas, d.ultima_venda, o.group_id, d.vendas_pagas,
           d.origem, d.primeira_venda_paga, d.ultima_venda_paga, o.data_vencimento,
           coalesce(o.fonte, 'venda') as fonte,
           false as sem_vendas,
           coalesce(o.ativa, true) as ativa,
           o.criada_na_plataforma,
           o.criado_em as adicionada_em,
           o.valor, o.checkout_url,
           coalesce(c.vendas_como_item, 0)::bigint as vendas_como_item,
           o.alterada_na_plataforma
      from das_vendas d
      left join calendario.guru_ofertas o on o.oferta_id = d.oferta_id
      left join com_venda c on c.oferta_id = d.oferta_id
    union all
    select o.oferta_id,
           nullif(btrim(o.nome), ''),
           o.produto_id, nullif(btrim(p.nome), ''),
           0::bigint, null::timestamptz, o.group_id, 0::bigint,
           case when o.oferta_id like 'kirvano:%' then 'kirvano' else 'guru' end,
           null::timestamptz, null::timestamptz, o.data_vencimento,
           o.fonte, c.oferta_id is null, o.ativa, o.criada_na_plataforma, o.criado_em,
           o.valor, o.checkout_url,
           coalesce(c.vendas_como_item, 0)::bigint,
           o.alterada_na_plataforma
      from calendario.guru_ofertas o
      left join calendario.guru_produtos p on p.produto_id = o.produto_id
      left join com_venda c on c.oferta_id = o.oferta_id
     where calendario.has_role(auth.uid(), 'admin')
       and not exists (select 1 from calendario.guru_vendas v where v.oferta_id = o.oferta_id)
       and (c.oferta_id is not null
            or o.group_id is not null
            or o.data_vencimento is not null
            or (o.ativa
                and (o.fonte <> 'api'
                     or calendario.guru_oferta_recente(o.criada_na_plataforma, o.alterada_na_plataforma))))
  )
  select t.* from tudo t
   order by t.ultima_venda desc nulls last,
            coalesce(greatest(t.criada_na_plataforma, t.alterada_na_plataforma), t.adicionada_em) desc nulls last,
            t.nome;
$$;

comment on function calendario.guru_ofertas_do_catalogo() is
  'Tela (admin). As ofertas que já venderam (da venda mais recente para a mais antiga) e as cadastradas ainda sem linha em guru_vendas: com venda como item, direito ou pendência aberta, com grupo ou vencimento, ou ativas (as da busca no Guru só se criadas ou alteradas lá nos últimos 60 dias). Com plataforma, vendas pagas, primeira e última venda paga, grupo, vencimento, fonte, valor e link do checkout.';
revoke execute on function calendario.guru_ofertas_do_catalogo() from public, anon;
grant  execute on function calendario.guru_ofertas_do_catalogo() to authenticated, service_role;

-- ═══════════════════════════════════════════════════════════════════════════
-- 6. O KIRVANO PELO LINK DO CHECKOUT (TELA)
-- ═══════════════════════════════════════════════════════════════════════════

-- 6.1 Adicionar.
-- O oferta_id sai sempre exato do link (o uuid do checkout é o offer_id que o
-- kirvano-webhook grava com o prefixo). O produto precisa ser do Kirvano: um
-- que o sistema já conhece, ou kirvano:<uuid> com nome (o produto lido do
-- checkout). Inventar id (um apelido do nome, por exemplo) criaria produto que
-- nunca casa com a venda; a chave estrangeira produto_id not null pede um
-- produto, então sem produto não grava. Se o dono escolher o produto errado, o
-- processador corrige sozinho na primeira venda (garantirProduto grava o
-- produto da venda).
-- Oferta que já existe: nome só troca se veio preenchido, valor e link com
-- coalesce, volta a ficar ativa. NUNCA muda produto_id, fonte, group_id nem
-- data_vencimento.
create or replace function calendario.guru_oferta_kirvano_adicionar(
  p_oferta text,
  p_produto_id text,
  p_produto_nome text default null,
  p_nome text default null,
  p_valor numeric default null)
returns jsonb
language plpgsql
volatile
security definer
set search_path = calendario, public
as $$
declare
  v_uuid         text;
  v_oferta_id    text;
  v_produto_id   text := btrim(coalesce(p_produto_id, ''));
  v_produto_nome text := left(btrim(coalesce(p_produto_nome, '')), 500);
  v_nome         text := left(btrim(coalesce(p_nome, '')), 500);
  v_existia      boolean;
  v_tem_vendas   boolean;
  v_linha        calendario.guru_ofertas%rowtype;
begin
  if not calendario.has_role(auth.uid(), 'admin'::calendario.app_role) then
    raise exception 'Apenas administradores podem adicionar ofertas.' using errcode = '42501';
  end if;

  v_uuid := lower(substring(coalesce(p_oferta, '')
             from '[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}'));
  if v_uuid is null then
    raise exception 'O link não traz o código da oferta do Kirvano.' using errcode = '22023';
  end if;
  v_oferta_id := 'kirvano:' || v_uuid;

  -- O produto do kirvano-webhook é sempre kirvano:<uuid em minúsculas>.
  if v_produto_id ~* '^kirvano:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    v_produto_id := lower(v_produto_id);
  end if;
  if v_produto_id !~ '^kirvano:.+'
     or (not exists (select 1 from calendario.guru_produtos gp where gp.produto_id = v_produto_id)
         and (v_produto_id !~ '^kirvano:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
              or v_produto_nome = '')) then
    raise exception 'Escolha o produto do Kirvano desta oferta.' using errcode = '22023';
  end if;
  if p_valor is not null and (p_valor < 0 or round(p_valor, 2) >= 10000000000) then
    raise exception 'Valor inválido.' using errcode = '22023';
  end if;

  insert into calendario.guru_produtos as gp (produto_id, nome)
  values (v_produto_id, v_produto_nome)
  on conflict (produto_id) do update
     set nome = excluded.nome, atualizado_em = now()
   where gp.nome = '' and excluded.nome <> '';

  v_existia    := exists (select 1 from calendario.guru_ofertas o where o.oferta_id = v_oferta_id);
  v_tem_vendas := exists (select 1 from calendario.guru_ofertas_com_venda() c where c.oferta_id = v_oferta_id);

  insert into calendario.guru_ofertas as o
    (oferta_id, produto_id, nome, fonte, ativa, valor, checkout_url)
  values
    (v_oferta_id, v_produto_id, v_nome, 'manual', true, round(p_valor, 2), 'https://pay.kirvano.com/' || v_uuid)
  on conflict (oferta_id) do update
     set nome         = case when excluded.nome <> '' then excluded.nome else o.nome end,
         valor        = coalesce(excluded.valor, o.valor),
         checkout_url = coalesce(o.checkout_url, excluded.checkout_url),
         ativa        = true;

  select * into v_linha from calendario.guru_ofertas o where o.oferta_id = v_oferta_id;

  return jsonb_build_object(
    'oferta_id',    v_oferta_id,
    'produto_id',   v_linha.produto_id,
    'nome',         v_linha.nome,
    'produto_nome', (select gp.nome from calendario.guru_produtos gp where gp.produto_id = v_linha.produto_id),
    'ja_existia',   v_existia,
    'tem_vendas',   v_tem_vendas);
end;
$$;

comment on function calendario.guru_oferta_kirvano_adicionar(text, text, text, text, numeric) is
  'Tela (admin). Põe na aba Ofertas a oferta do Kirvano pelo link do checkout (ou o uuid), antes da primeira venda. Exige produto do Kirvano conhecido ou kirvano:<uuid> com nome. Nunca muda produto, fonte, grupo nem vencimento de oferta existente.';
revoke all on function calendario.guru_oferta_kirvano_adicionar(text, text, text, text, numeric) from public, anon;
grant execute on function calendario.guru_oferta_kirvano_adicionar(text, text, text, text, numeric) to authenticated;

-- 6.2 Remover: só a oferta adicionada pelo link e ainda sem venda de nenhum
-- jeito (seção 3.3). O order bump vendido como item não sai: apagar a linha
-- tiraria da lista a oferta que a pendência manda configurar. Se alguém
-- comprar depois, o processador recria a linha (fonte 'venda').
create or replace function calendario.guru_oferta_kirvano_remover(p_oferta_id text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = calendario, public
as $$
declare
  v_linha calendario.guru_ofertas%rowtype;
begin
  if not calendario.has_role(auth.uid(), 'admin'::calendario.app_role) then
    raise exception 'Apenas administradores podem remover ofertas.' using errcode = '42501';
  end if;
  select * into v_linha from calendario.guru_ofertas o where o.oferta_id = p_oferta_id for update;
  if not found then
    raise exception 'Oferta não encontrada.' using errcode = 'P0002';
  end if;
  if v_linha.fonte <> 'manual'
     or exists (select 1 from calendario.guru_ofertas_com_venda() c where c.oferta_id = p_oferta_id) then
    raise exception 'Só dá para remover a oferta do Kirvano adicionada pelo link e ainda sem vendas.' using errcode = '22023';
  end if;
  delete from calendario.guru_ofertas o where o.oferta_id = p_oferta_id;
  return jsonb_build_object('oferta_id', p_oferta_id, 'removida', true);
end;
$$;

comment on function calendario.guru_oferta_kirvano_remover(text) is
  'Tela (admin). Tira da aba Ofertas a oferta do Kirvano adicionada pelo link e ainda sem venda nenhuma (nem como item, direito ou pendência aberta).';
revoke all on function calendario.guru_oferta_kirvano_remover(text) from public, anon;
grant execute on function calendario.guru_oferta_kirvano_remover(text) to authenticated;

-- ═══════════════════════════════════════════════════════════════════════════
-- 7. O DIÁLOGO DO GRUPO COM OFERTA SEM NOME
-- ═══════════════════════════════════════════════════════════════════════════
-- A mesma função de antes (definição viva de 05/10/2026), com duas linhas
-- diferentes, no passo 1. O diálogo do grupo manda {id, produto_id, nome} com
-- o nome do catálogo, que vem nulo para oferta sem nome (o order bump de hoje e
-- toda oferta do Kirvano adicionada sem nome). O insert gravava esse nulo numa
-- coluna not null, e o Postgres confere a linha proposta ANTES do on conflict:
-- 23502 mesmo com a linha já existindo, e o Salvar do grupo falhava na parte
-- das ofertas (ensaiado pela crítica de 05/10/2026). Agora o nome vazio entra
-- como '' e, na linha que já existe, não apaga o nome gravado.
create or replace function calendario.guru_ofertas_do_grupo_definir(p_group_id uuid, p_ofertas jsonb default '[]'::jsonb)
returns integer
language plpgsql
security definer
set search_path to 'calendario', 'public'
as $function$
declare
  v_total    integer;
  v_oferta   text;
  v_mudadas  text[];
  v_entraram text[];
  v_liberam  text[];
begin
  if not (auth.uid() is null or calendario.has_role(auth.uid(), 'admin')) then
    raise exception 'Apenas administradores podem mapear ofertas';
  end if;

  -- As escolhidas que ENTRAM neste grupo (vindas de outro, de nenhum, ou
  -- novas). Lido antes de gravar, pelo mesmo critério de `v_mudadas`. Sem
  -- grupo (p_group_id nulo) nenhuma entra: a lista só tira o grupo.
  select coalesce(array_agg(distinct x->>'id'), '{}')
    into v_entraram
    from jsonb_array_elements(coalesce(p_ofertas, '[]'::jsonb)) x
    left join calendario.guru_ofertas o on o.oferta_id = x->>'id'
   where p_group_id is not null
     and coalesce(x->>'id', '') <> ''
     and o.group_id is distinct from p_group_id;

  -- As que mudam de grupo: entram neste (vindas de outro ou de nenhum) ou saem.
  select coalesce(array_agg(distinct m.oferta_id), '{}')
    into v_mudadas
    from (
      select e.id as oferta_id
        from (select x->>'id' as id
                from jsonb_array_elements(coalesce(p_ofertas, '[]'::jsonb)) x
               where coalesce(x->>'id', '') <> '') e
        left join calendario.guru_ofertas o on o.oferta_id = e.id
       where o.group_id is distinct from p_group_id
      union all
      select o.oferta_id
        from calendario.guru_ofertas o
       where o.group_id = p_group_id
         and o.oferta_id not in (
           select x->>'id' from jsonb_array_elements(coalesce(p_ofertas, '[]'::jsonb)) x
            where coalesce(x->>'id', '') <> '')
    ) m;

  -- 0. Decisão do dono de 16/09/2026: produto fora do catálogo não trava a
  --    escolha. A oferta aponta para guru_produtos, então o produto que falta
  --    nasce aqui com o id da lista e o nome da venda mais recente dele. O que
  --    já existe não é alterado.
  insert into calendario.guru_produtos (produto_id, nome)
  select e.produto_id,
         coalesce((select btrim(v.produto_nome)
                     from calendario.guru_vendas v
                    where v.produto_id = e.produto_id
                    order by v.criada_em desc nulls last
                    limit 1), '')
    from (select distinct x->>'produto_id' as produto_id
            from jsonb_array_elements(coalesce(p_ofertas, '[]'::jsonb)) x
           where coalesce(x->>'id', '') <> ''
             and coalesce(x->>'produto_id', '') <> '') e
  on conflict (produto_id) do nothing;

  -- 1. As escolhidas entram (ou passam a apontar para este grupo). A oferta
  --    nasce aqui com o produto e o nome que as vendas conhecem. Nome nulo ou
  --    vazio entra como '' e não apaga o nome que a linha já tem (migração
  --    20261005200000).
  insert into calendario.guru_ofertas (oferta_id, produto_id, nome, group_id, visto_em, atualizado_em)
  select x->>'id', x->>'produto_id', coalesce(nullif(btrim(x->>'nome'), ''), ''), p_group_id, now(), now()
    from jsonb_array_elements(coalesce(p_ofertas, '[]'::jsonb)) x
   where coalesce(x->>'id', '') <> ''
  on conflict (oferta_id) do update
     set group_id = excluded.group_id,
         nome = coalesce(nullif(btrim(excluded.nome), ''), calendario.guru_ofertas.nome),
         produto_id = coalesce(excluded.produto_id, calendario.guru_ofertas.produto_id),
         atualizado_em = now();

  -- 2. As que saíram da lista perdem o vínculo, mas a linha fica: ela guarda
  --    vencimento e produto que não têm por que sumir.
  update calendario.guru_ofertas
     set group_id = null, atualizado_em = now()
   where group_id = p_group_id
     and oferta_id not in (
       select x->>'id' from jsonb_array_elements(coalesce(p_ofertas, '[]'::jsonb)) x
        where coalesce(x->>'id', '') <> ''
     );

  -- 3. Quem comprou as ofertas que mudaram passa a valer agora.
  foreach v_oferta in array v_mudadas loop
    perform calendario.guru_recalcular_oferta(v_oferta);
  end loop;

  -- 4. Quem pagou e parou em pendência não tem direito para recalcular: a venda
  --    das ofertas que entraram volta para a fila e o processador decide com as
  --    ofertas como ficaram. Só as que podem liberar agora, lidas depois de
  --    gravar: com este grupo e sem vencimento ou com vencimento no futuro. A
  --    oferta nova nasce sem vencimento.
  select coalesce(array_agg(o.oferta_id), '{}')
    into v_liberam
    from calendario.guru_ofertas o
   where o.oferta_id = any (v_entraram)
     and o.group_id = p_group_id
     and (o.data_vencimento is null
          or calendario.guru_fim_do_vencimento(o.data_vencimento) > now());

  if cardinality(v_liberam) > 0 then
    perform calendario.guru_reenfileirar_por_oferta(v_liberam);
  end if;

  select count(*) into v_total from calendario.guru_ofertas where group_id = p_group_id;
  return v_total;
end;
$function$;

notify pgrst, 'reload schema';
