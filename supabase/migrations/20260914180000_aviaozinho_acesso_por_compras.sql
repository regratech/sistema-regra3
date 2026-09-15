-- Aviãozinho da lista de clientes: a conta nasce com o acesso que as compras dão
-- e cada pessoa recebe o e-mail que serve para ela.
--
-- DECISÃO DO DONO (14/09/2026). Em Configurações, Clientes, o aviãozinho de uma
-- linha passa a "mandar o link para a pessoa criar a conta" quando ela ainda não
-- tem conta. Combinado com ele: a conta criada assim recebe os MESMOS acessos que
-- a liberação automática de uma compra daria (os grupos dos produtos que a pessoa
-- comprou e pagou, pela regra do guru-processador). Se nenhum produto tiver grupo,
-- a conta nasce sem acesso nenhum, e a janela de confirmação avisa ANTES de enviar.
--
-- O e-mail por caso (quem decide é a Edge Function enviar-email, modo automatico):
--   . sem conta ............. modelo "convite", link de convite (cria a conta)
--   . conta sem senha ....... modelo "convite", link de recuperação ?tipo=convite
--   . conta com senha ....... modelo "ampliado", botão "Entrar no sistema" (login)
--
-- O QUE ESTE ARQUIVO CRIA
--   1. calendario.guru_acessos_por_compras(email, user_id)   interna: o cálculo
--   2. calendario.guru_resumo_por_compras(email, user_id)    interna: o resumo em jsonb
--   3. calendario.guru_previa_acesso(email)                  tela (admin): a prévia
--   4. calendario.guru_liberar_por_compras(user_id, email)   servidor: grava os direitos
--   5. o HTML próprio do modelo "ampliado" em calendario.email_modelos
--
-- ORDEM DE APLICAÇÃO: 20260911200000_regras_de_escrita_textos, depois
-- 20260914170000_emails_linha_de_suporte, depois esta. A seção 5 compara o html
-- do "ampliado" com o do "convite" NO MOMENTO em que roda. As duas migrações
-- anteriores fazem as mesmas trocas nos dois modelos, então enquanto o
-- "ampliado" for cópia do "convite" ele continua cópia depois delas, e a
-- comparação dá o mesmo resultado em qualquer ordem. E o HTML novo não tem
-- nenhum dos trechos que elas procuram (travessão, âncora sem a linha de
-- suporte), então elas não mexem nele se rodarem depois. Ensaiado em
-- begin/rollback em 14/09/2026 nas ordens 200-170-180, 180-200-170 e
-- 170-180-200: nas três o "ampliado" termina com o md5 do arquivo
-- (b8625f3b...), o convite com ac4396f4... e o recuperar com ad03e6d4...
--
-- NADA AQUI MANDA E-MAIL NEM CRIA CONTA. As funções só leem compras e gravam
-- direito de acesso; quem cria a conta e envia é a Edge Function.

-- ═══════════════════════════════════════════════════════════════════════════
-- 1. O CÁLCULO: que acesso as compras de um e-mail dão
-- ═══════════════════════════════════════════════════════════════════════════
-- Uma linha por VENDA paga. A regra é a do `resolverAcesso` do guru-processador,
-- escrita em SQL para a prévia da tela e a liberação darem exatamente a mesma
-- resposta:
--   . a oferta manda, o produto é a rede: grupo = grupo da oferta, senão o do
--     produto; duração = a da oferta, senão a do produto;
--   . produto desligado (ativo = false) não libera nada, com ou sem grupo;
--   . `exige_oferta_mapeada` só libera se a própria oferta tiver grupo.
--
-- De QUEM são as compras: de todo comprador cujo `email_norm` é o e-mail
-- (lower + trim, igual ao `emailNorm` do processador). Pode haver mais de um
-- comprador por e-mail (Guru e Kirvano, ou o contato 'email:' antes da fusão),
-- e o direito é da pessoa, não da linha de comprador.
--
-- Venda com LÁPIDE não conta. `guru_vendas.pagou` é um retrato da última
-- importação; a lápide em `guru_objeto` é o estado mais novo que a plataforma
-- mandou por webhook. A venda fica de fora quando o objeto dela:
--   . é terminal, ou tem status com acao 'revogar' no catálogo (reembolso,
--     chargeback, cancelamento, vencimento): a venda morreu, mesmo que a linha
--     da venda ainda diga "pagou";
--   . tem status com acao 'revisar' (contestação, assinatura atrasada ou
--     bloqueada). O processador também não libera nesse estado: abre pendência,
--     e o "approved" que chegar depois de uma contestação tem rank menor e é
--     ignorado por `guru_avancar_objeto`. Liberar aqui daria pelo aviãozinho o
--     que a compra automática não daria.
-- O catálogo é consultado em vez de uma lista fixa para que um status novo
-- classificado como 'revogar' ou 'revisar' valha aqui sem mexer neste arquivo.
--
-- OS OBJETOS DE UMA VENDA são a própria transação e, se ela for de assinatura,
-- a assinatura. O webhook do Guru grava o evento de transação com os dois ids
-- (`guru_eventos.transacao_id` e `assinatura_id`), e o cancelamento de uma
-- assinatura chega com o id da ASSINATURA: sem este caminho, a lápide dela e o
-- direito revogado por ela (origem_id = id da assinatura) não seriam vistos, e
-- a venda voltaria a liberar. Limite que sobra: venda de assinatura só
-- importada, sem nenhum evento de transação guardado, não tem como achar a
-- assinatura. Hoje não existe nenhum evento de assinatura (conferido em
-- 14/09/2026).
--
-- O PRAZO conta da confirmação da compra (senão da criação, senão da
-- importação, que nunca é nula): é o momento em que o direito nasceu de verdade.
-- O processador usa "agora" porque ele roda minutos depois da confirmação; aqui a
-- compra pode ter meses, e contar de hoje daria prazo que a pessoa não comprou.
-- Sem duração, sem fim. Se já venceu, não libera.
--
-- Com `p_user_id`, o direito que JÁ FOI REVOGADO para aquela conta, naquele
-- produto e num dos objetos da venda, também não libera: foi decisão de alguém
-- (reembolso, admin), e o aviãozinho não tem autoridade para desfazer.
--
-- `libera` diz se a linha vira direito; `motivo` diz por que não, quando não:
--   produto_fora_do_catalogo, produto_desligado, sem_grupo, oferta_nao_mapeada
--   (os quatro são "o produto não tem grupo definido" para quem lê a tela),
--   vencido, direito_revogado.
--
-- SECURITY INVOKER e sem execute para ninguém: devolve compras de uma pessoa
-- pelo e-mail, então só as funções abaixo (que rodam como dono e têm trava
-- própria) podem chamar. Se algum dia alguém conceder execute por engano, o RLS
-- das tabelas guru_* continua valendo para quem chamou.
create or replace function calendario.guru_acessos_por_compras(
  p_email   text,
  p_user_id uuid default null
)
returns table (
  transacao_id text,
  origem       text,
  produto_id   text,
  produto_nome text,
  oferta_id    text,
  status       text,
  group_id     uuid,
  inicio       timestamptz,
  fim          timestamptz,
  libera       boolean,
  motivo       text
)
language sql
stable
security invoker
set search_path to 'calendario', 'public'
as $$
  with pagas as (
    select v.transacao_id,
           v.origem,
           v.produto_id,
           coalesce(nullif(btrim(p.nome), ''), nullif(btrim(v.produto_nome), ''), v.produto_id) as produto_nome,
           v.oferta_id,
           v.status,
           p.produto_id is not null                              as no_catalogo,
           coalesce(p.ativo, false)                              as ativo,
           coalesce(p.exige_oferta_mapeada, false)               as exige_oferta,
           o.group_id                                            as grupo_da_oferta,
           coalesce(o.group_id, p.group_id)                      as grupo,
           coalesce(o.duracao_dias, p.duracao_dias)              as dias,
           coalesce(v.confirmada_em, v.criada_em, v.importado_em) as inicio,
           exists (
             select 1
               from calendario.guru_direitos d
              where p_user_id is not null
                and d.user_id    = p_user_id
                and d.produto_id = v.produto_id
                and d.origem_id  = any (obj.ids)
                and d.status     = 'revogado'
           ) as direito_revogado
      from calendario.guru_compradores c
      join calendario.guru_vendas v        on v.comprador_id = c.comprador_id
      left join calendario.guru_produtos p on p.produto_id   = v.produto_id
      left join calendario.guru_ofertas o  on o.oferta_id    = v.oferta_id
      -- Os objetos da venda: a transação e a assinatura dela, se houver.
      cross join lateral (
        select array_agg(distinct x.id) as ids
          from (
            select v.transacao_id as id
            union all
            select e.assinatura_id
              from calendario.guru_eventos e
             where e.transacao_id = v.transacao_id
               and e.assinatura_id is not null
          ) x
      ) obj
     where btrim(coalesce(p_email, '')) <> ''
       and c.email_norm = lower(btrim(p_email))
       and v.pagou
       and not exists (
         select 1
           from calendario.guru_objeto ob
           left join calendario.guru_status s on s.status = ob.status_guru
          where ob.objeto_id = any (obj.ids)
            and (ob.terminal or s.acao in ('revogar', 'revisar'))
       )
  ),
  com_prazo as (
    select x.*,
           case when x.dias is null then null
                else x.inicio + make_interval(days => x.dias) end as fim
      from pagas x
  ),
  com_motivo as (
    select y.*,
           case
             when not y.no_catalogo                           then 'produto_fora_do_catalogo'
             when not y.ativo                                 then 'produto_desligado'
             when y.grupo is null                             then 'sem_grupo'
             when y.exige_oferta and y.grupo_da_oferta is null then 'oferta_nao_mapeada'
             when y.fim is not null and y.fim <= now()        then 'vencido'
             when y.direito_revogado                          then 'direito_revogado'
           end as motivo
      from com_prazo y
  )
  select z.transacao_id, z.origem, z.produto_id, z.produto_nome, z.oferta_id, z.status,
         z.grupo, z.inicio, z.fim, z.motivo is null, z.motivo
    from com_motivo z
   order by z.inicio;
$$;

comment on function calendario.guru_acessos_por_compras(text, uuid) is
  'Interna. Acesso que as compras pagas de um e-mail dão, pela regra do guru-processador (resolverAcesso). Uma linha por venda; libera = vira direito.';

revoke all on function calendario.guru_acessos_por_compras(text, uuid) from public, anon, authenticated, service_role;

-- ═══════════════════════════════════════════════════════════════════════════
-- 2. O RESUMO: grupos e produtos sem grupo, em jsonb
-- ═══════════════════════════════════════════════════════════════════════════
-- Separado para a prévia e a liberação dizerem a MESMA coisa com as mesmas
-- palavras: se cada uma montasse a lista do seu jeito, a janela de confirmação
-- poderia prometer um grupo que a liberação não grava.
--
-- Um produto que libera por uma venda NÃO entra nas listas de problema por
-- causa de outra venda dele (oferta antiga sem grupo, compra de dois anos atrás
-- já vencida): a pessoa tem o acesso, e o aviso seria ruído.
create or replace function calendario.guru_resumo_por_compras(
  p_email   text,
  p_user_id uuid default null
)
returns jsonb
language sql
stable
security invoker
set search_path to 'calendario', 'public'
as $$
  with a as (
    select * from calendario.guru_acessos_por_compras(p_email, p_user_id)
  ),
  liberados as (
    select distinct a.produto_id from a where a.libera
  )
  select jsonb_build_object(
    -- Só grupo que existe: um mapeamento apontando para grupo apagado não é
    -- acesso nenhum, e a sincronização também não o gravaria.
    'grupos', coalesce((
      select jsonb_agg(jsonb_build_object('id', g.id, 'nome', g.name)
                       order by g.sort_order, g.name)
        from calendario.access_groups g
       where g.id in (select a.group_id from a where a.libera)
    ), '[]'::jsonb),
    'produtos_sem_grupo', coalesce((
      select jsonb_agg(distinct a.produto_nome order by a.produto_nome)
        from a
       where a.motivo in ('produto_fora_do_catalogo', 'produto_desligado', 'sem_grupo', 'oferta_nao_mapeada')
         and not exists (select 1 from liberados l where l.produto_id = a.produto_id)
    ), '[]'::jsonb),
    'produtos_vencidos', coalesce((
      select jsonb_agg(distinct a.produto_nome order by a.produto_nome)
        from a
       where a.motivo = 'vencido'
         and not exists (select 1 from liberados l where l.produto_id = a.produto_id)
    ), '[]'::jsonb),
    'produtos_revogados', coalesce((
      select jsonb_agg(distinct a.produto_nome order by a.produto_nome)
        from a
       where a.motivo = 'direito_revogado'
         and not exists (select 1 from liberados l where l.produto_id = a.produto_id)
    ), '[]'::jsonb)
  );
$$;

comment on function calendario.guru_resumo_por_compras(text, uuid) is
  'Interna. Resumo de guru_acessos_por_compras: grupos distintos e produtos pagos que não liberam (sem grupo, vencidos, revogados).';

revoke all on function calendario.guru_resumo_por_compras(text, uuid) from public, anon, authenticated, service_role;

-- ═══════════════════════════════════════════════════════════════════════════
-- 3. A PRÉVIA: o que a janela de confirmação mostra antes de enviar
-- ═══════════════════════════════════════════════════════════════════════════
-- Só leitura. Diz ao admin, para aquele e-mail: se há conta, se há senha, se é
-- membro de equipe, que grupos as compras dão, que produtos pagos não dão grupo
-- nenhum, e qual modelo vai sair. É o que permite o aviso "ela vai entrar sem
-- acesso a nenhuma tela" aparecer ANTES do clique, e não depois.
--
-- "Tem senha" segue a Edge Function ao pé da letra: a conta sem a marca
-- `precisa_definir_senha = true` (booleano JSON) conta como com senha. É a marca
-- que `criar-usuario`, o guru-processador e o convite gravam, e que a tela
-- /redefinir-senha apaga quando a senha é salva. Contas antigas e as criadas com
-- senha não têm a marca. Comparar com o valor JSON 'true', e não com
-- `->>...::boolean`, evita que um texto torto no metadata derrube a prévia.
--
-- A identidade vem de auth.users pela mesma função do processador e da Edge
-- Function (`guru_user_por_email`), nunca de profiles, que o cliente edita.
--
-- SECURITY DEFINER porque lê auth.users e as tabelas guru_*; a trava de admin é
-- a PRIMEIRA instrução, antes de qualquer leitura. Execute só para
-- authenticated: anon nem chega ao corpo, e o authenticated que não é admin
-- esbarra na trava. service_role fica de fora porque não tem auth.uid() e a
-- trava o recusaria de qualquer jeito.
create or replace function calendario.guru_previa_acesso(p_email text)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'calendario', 'public'
as $$
declare
  v_email     text;
  v_user_id   uuid;
  v_sem_senha boolean;
  v_membro    boolean;
  v_resumo    jsonb;
begin
  if not calendario.has_role(auth.uid(), 'admin'::calendario.app_role) then
    raise exception 'Apenas administradores podem ver a prévia de acesso'
      using errcode = '42501';
  end if;

  v_email := lower(btrim(coalesce(p_email, '')));
  if v_email = '' or strpos(v_email, '@') = 0 then
    raise exception 'E-mail inválido' using errcode = '22023';
  end if;

  v_user_id := calendario.guru_user_por_email(v_email);

  v_sem_senha := false;
  v_membro    := false;
  if v_user_id is not null then
    select coalesce(u.raw_user_meta_data -> 'precisa_definir_senha' = 'true'::jsonb, false)
      into v_sem_senha
      from auth.users u
     where u.id = v_user_id;

    -- Membro de equipe tem o acesso que o dono da equipe tem. A liberação não
    -- grava direito para ele (seção 4), e a tela precisa dizer isso antes.
    v_membro := exists (
      select 1 from calendario.members m where m.member_user_id = v_user_id
    );
  end if;

  v_resumo := calendario.guru_resumo_por_compras(v_email, v_user_id);

  return jsonb_build_object(
    'email',               v_email,
    'tem_conta',           v_user_id is not null,
    'tem_senha',           v_user_id is not null and not v_sem_senha,
    'eh_membro_de_equipe', v_membro,
    -- A mesma decisão da Edge Function no modo automatico.
    'modelo',              case when v_user_id is null or v_sem_senha then 'convite' else 'ampliado' end
  ) || v_resumo;
end;
$$;

comment on function calendario.guru_previa_acesso(text) is
  'Tela (admin). Prévia do aviãozinho da lista de clientes: conta, senha, membro de equipe, grupos que as compras dão e modelo de e-mail.';

revoke all on function calendario.guru_previa_acesso(text) from public, anon, service_role;
grant execute on function calendario.guru_previa_acesso(text) to authenticated;

-- ═══════════════════════════════════════════════════════════════════════════
-- 4. A LIBERAÇÃO: grava os direitos que as compras dão
-- ═══════════════════════════════════════════════════════════════════════════
-- Quem chama é a Edge Function enviar-email, com a service_role, depois de criar
-- ou achar a conta e ANTES de mandar o e-mail (a pessoa clica no link e já
-- encontra o acesso). É idempotente: chamar de novo não duplica nada, e é por
-- isso que a Edge Function chama também para conta que já existe.
--
-- O e-mail precisa ser o da conta. Sem esta checagem, um erro no chamador (ou
-- um id trocado) daria as compras de uma pessoa para a conta de outra.
--
-- MEMBRO DE EQUIPE não ganha direito: o acesso dele vem do dono da equipe, e
-- `guru_sincronizar_grupos` já se recusa a mexer nele. Gravar daria falsa
-- sensação de acesso (mesma decisão do processador, que abre pendência). A
-- ligação do comprador com a conta acontece mesmo assim, como no processador:
-- ela diz de quem é a compra, não o que a pessoa acessa.
--
-- O DIREITO. Um por venda, com a mesma chave do processador (user_id,
-- produto_id, origem_id = transacao_id) e ON CONFLICT DO NOTHING. Nunca DO
-- UPDATE, de propósito:
--   . direito revogado continua revogado (a revogação foi decisão de alguém);
--   . direito que o processador já gravou fica como está, com o prazo e o
--     `verificado_em` dele, que vieram da conferência na API.
-- `origem` é a plataforma da venda ('guru' ou 'kirvano'), como o processador
-- grava. O vínculo em user_access_groups continua nascendo 'guru' dentro de
-- `guru_sincronizar_grupos`, que é quem sabe transformar direito em grupo.
--
-- Execute só para service_role. A checagem de auth.uid() no corpo é a segunda
-- tranca, para o dia em que alguém conceder execute sem ler o corpo: sessão de
-- usuário tem auth.uid(); servidor e migração não têm.
create or replace function calendario.guru_liberar_por_compras(p_user_id uuid, p_email text)
returns jsonb
language plpgsql
security definer
set search_path to 'calendario', 'public'
as $$
declare
  v_email       text;
  v_email_conta text;
  v_candidatos  integer := 0;
  v_inseridos   integer := 0;
  v_ligados     integer := 0;
  v_sync        jsonb;
  v_resumo      jsonb;
begin
  if auth.uid() is not null then
    raise exception 'Só o servidor pode liberar acesso pelas compras'
      using errcode = '42501';
  end if;

  if p_user_id is null then
    raise exception 'Conta não informada' using errcode = '22023';
  end if;

  v_email := lower(btrim(coalesce(p_email, '')));
  if v_email = '' or strpos(v_email, '@') = 0 then
    raise exception 'E-mail inválido' using errcode = '22023';
  end if;

  select lower(btrim(u.email)) into v_email_conta
    from auth.users u
   where u.id = p_user_id;
  if not found then
    raise exception 'Conta não encontrada' using errcode = 'P0002';
  end if;
  if v_email_conta is distinct from v_email then
    raise exception 'O e-mail informado não é o da conta' using errcode = '22023';
  end if;

  -- A coluna "Conta" da lista de clientes passa a dizer a verdade. Só onde está
  -- vazia: comprador já ligado a outra conta é caso para gente olhar, não para
  -- sobrescrever calado.
  update calendario.guru_compradores c
     set user_id = p_user_id, atualizado_em = now()
   where c.email_norm = v_email
     and c.user_id is null;
  get diagnostics v_ligados = row_count;

  if exists (select 1 from calendario.members m where m.member_user_id = p_user_id) then
    return jsonb_build_object(
      'liberado',             false,
      'motivo',               'e_membro_de_equipe',
      'direitos_candidatos',  0,
      'direitos_inseridos',   0,
      'direitos_ja_existiam', 0,
      'compradores_ligados',  v_ligados,
      'grupos',               '[]'::jsonb
    );
  end if;

  with candidatos as (
    select a.*
      from calendario.guru_acessos_por_compras(v_email, p_user_id) a
     where a.libera
  ),
  postos as (
    insert into calendario.guru_direitos
      (user_id, produto_id, oferta_id, origem, origem_id, status, origem_status,
       inicio, fim, atualizado_em)
    select p_user_id, c.produto_id, c.oferta_id, c.origem, c.transacao_id, 'ativo', c.status,
           c.inicio, c.fim, now()
      from candidatos c
    on conflict (user_id, produto_id, origem_id) do nothing
    returning 1
  )
  select (select count(*) from candidatos), (select count(*) from postos)
    into v_candidatos, v_inseridos;

  -- Direito vira grupo aqui, com a mesma reconciliação que o processador usa
  -- (inclusive a remoção do vínculo 'guru' que não tem mais direito por trás).
  v_sync := calendario.guru_sincronizar_grupos(p_user_id);

  v_resumo := calendario.guru_resumo_por_compras(v_email, p_user_id);

  return jsonb_build_object(
    -- "Liberado" é "as compras dão pelo menos um grupo a esta conta". Sem grupo a
    -- conta existe mas não abre tela nenhuma, e quem enviou precisa saber.
    'liberado',             jsonb_array_length(v_resumo -> 'grupos') > 0,
    'motivo',               case when jsonb_array_length(v_resumo -> 'grupos') > 0 then null
                                 else 'sem_grupo' end,
    'direitos_candidatos',  v_candidatos,
    'direitos_inseridos',   v_inseridos,
    'direitos_ja_existiam', v_candidatos - v_inseridos,
    'compradores_ligados',  v_ligados,
    'sincronizacao',        v_sync
  ) || v_resumo;
end;
$$;

comment on function calendario.guru_liberar_por_compras(uuid, text) is
  'Servidor (enviar-email). Grava em guru_direitos o acesso que as compras pagas do e-mail dão, sem reativar revogado nem tocar no que o processador gravou, e sincroniza os grupos.';

revoke all on function calendario.guru_liberar_por_compras(uuid, text) from public, anon, authenticated;
grant execute on function calendario.guru_liberar_por_compras(uuid, text) to service_role;

-- ═══════════════════════════════════════════════════════════════════════════
-- 5. O MODELO "ampliado" GANHA O HTML PRÓPRIO
-- ═══════════════════════════════════════════════════════════════════════════
-- Até aqui o "ampliado" era cópia do convite ("Criar minha senha"), o que mente
-- para quem já tem senha, justamente quem passa a receber este modelo. O HTML
-- abaixo é, byte a byte, o arquivo supabase/emails/acesso-ampliado.html com
-- quebra de linha LF, que é o que a tela compara (src/lib/emails.ts,
-- `foiEditado`). Com isso o modelo aparece como "de fábrica", não como editado.
--
-- SÓ TROCA SE AINDA FOR CÓPIA DO CONVITE. Vale cópia de dois jeitos:
--   . igual ao html da linha "convite" no momento em que roda;
--   . igual a uma das versões DE FÁBRICA do convite, pelo md5: a de antes das
--     migrações pendentes (448185c9), só com a 20260911200000 (06f006c9), só
--     com a 20260914170000 (8d3947bb) e com as duas (ac4396f4). Sem esta
--     segunda forma, um admin que editasse o convite antes desta migração
--     deixaria o "ampliado" com "Criar minha senha" para sempre, e ele sai
--     justamente para quem já tem senha.
-- Se o admin já escreveu um "ampliado" dele, ninguém sobrescreve. `html` vazio
-- fica de fora: vale o de fábrica, que a tela já tira do arquivo novo, e o
-- primeiro salvamento é do admin.
--
-- O assunto só muda se estiver vazio ou for o do convite (cópia, também). Hoje
-- ele já é 'Seu acesso no Sistema Regra 3 aumentou' (SELECT de 14/09/2026).
--
-- `replace(..., E'\r', '')`: este arquivo pode ser salvo com CRLF no Windows, e
-- o texto entre $html$ levaria o \r junto. O HTML não tem \r de propósito.
update calendario.email_modelos m
   set html = replace($html$<!--
  ============================================================
  Regra 3: e-mail de acesso ampliado (quem já tem senha)

  ONDE USAR: só no envio do próprio sistema (Edge Function
             enviar-email). Não tem equivalente no painel do
             Supabase Auth, então não há nada para colar lá.

  Assunto:  Seu acesso no Sistema Regra 3 aumentou

  Sai para quem já tem conta e senha e ganhou acesso novo, pelo
  envio da lista de clientes em Configurações → Clientes.

  {{ .ConfirmationURL }} aqui é o endereço da tela de login, e não
  um link de uso único: a pessoa entra com a senha que já tem.

  A logo é carregada de https://gfdabsaqhsupikvpcbge.supabase.co/storage/v1/object/public/marca/logo-regra3.png
  (arquivo public/logo-regra3.png do projeto). Ela é branca, por
  isso fica sobre a faixa escura do topo.
  ============================================================
-->
<table width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f5f1ea;padding:32px 16px;margin:0;">
  <tr>
    <td align="center">
      <table width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;background:#ffffff;border-radius:16px;overflow:hidden;box-shadow:0 1px 3px rgba(0,0,0,0.08);font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;">

        <!-- Faixa da marca -->
        <tr>
          <td align="center" style="background:#23262b;padding:28px 24px;">
            <img src="https://gfdabsaqhsupikvpcbge.supabase.co/storage/v1/object/public/marca/logo-regra3.png"
                 alt="Regra 3 · Soluções para buffet"
                 width="190"
                 style="display:block;width:190px;max-width:70%;height:auto;border:0;">
          </td>
        </tr>

        <!-- Conteúdo -->
        <tr>
          <td style="padding:32px 32px 8px;">
            <h1 style="margin:0 0 14px;font-size:21px;line-height:1.3;color:#1f2937;font-weight:700;">
              Seu acesso aumentou
            </h1>
            <p style="margin:0 0 18px;font-size:15px;line-height:1.65;color:#374151;">
              Boa notícia: o seu acesso ao <strong>Sistema Regra 3</strong> foi ampliado.
              O que foi liberado já está disponível na sua conta, com o mesmo e-mail
              e a mesma senha de sempre.
            </p>
          </td>
        </tr>

        <!-- Botão -->
        <tr>
          <td align="center" style="padding:6px 32px 28px;">
            <table cellpadding="0" cellspacing="0" border="0">
              <tr>
                <td align="center" style="background:#d38f24;border-radius:10px;">
                  <a href="{{ .ConfirmationURL }}"
                     style="display:inline-block;padding:14px 30px;font-size:15px;font-weight:700;color:#ffffff;text-decoration:none;">
                    Entrar no sistema
                  </a>
                </td>
              </tr>
            </table>
          </td>
        </tr>

        <!-- Como entrar -->
        <tr>
          <td style="padding:0 32px 24px;">
            <table width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#faf7f2;border-radius:12px;">
              <tr>
                <td style="padding:18px 20px;font-size:14px;line-height:1.65;color:#4b5563;">
                  <strong style="color:#1f2937;">Para aproveitar o que foi liberado:</strong><br>
                  • entre com o seu e-mail e a senha que você já usa;<br>
                  • o que é novo aparece no menu lateral do sistema;<br>
                  • se não lembrar a senha, use "Esqueci minha senha" na tela de entrada.
                </td>
              </tr>
            </table>
          </td>
        </tr>

        <!-- Rodapé -->
        <tr>
          <td style="padding:0 32px 28px;">
            <p style="margin:0;font-size:12px;line-height:1.6;color:#9ca3af;">
              Se o botão não funcionar, copie e cole este endereço no navegador:<br>
              <span style="word-break:break-all;">{{ .ConfirmationURL }}</span>
            </p>
          </td>
        </tr>

        <!-- Ajuda -->
        <tr>
          <td style="padding:0 32px 28px;">
            <table width="100%" cellpadding="0" cellspacing="0" border="0">
              <tr>
                <td style="border-top:1px solid #eee7dc;padding-top:18px;font-size:13px;line-height:1.6;color:#6b7280;">
                  Precisa de ajuda? Fale com a nossa equipe pelo e-mail <a href="mailto:suporte@regra3.com.br" style="color:#b7791f;font-weight:600;text-decoration:none;">suporte@regra3.com.br</a>.
                </td>
              </tr>
            </table>
          </td>
        </tr>
      </table>

      <p style="margin:20px 0 0;font-size:12px;color:#9ca3af;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;">
        Regra 3 · Soluções para buffet · mensagem automática, não responda
      </p>
    </td>
  </tr>
</table>
$html$, E'\r', ''),
       assunto = case
                   when btrim(m.assunto) = ''
                     or m.assunto = (select c.assunto from calendario.email_modelos c where c.chave = 'convite')
                   then 'Seu acesso no Sistema Regra 3 aumentou'
                   else m.assunto
                 end
 where m.chave = 'ampliado'
   and m.html <> ''
   and (m.html = (select c.html from calendario.email_modelos c where c.chave = 'convite')
        or md5(m.html) in ('448185c9184c26c64c3fe95edc7f1871',
                           '06f006c924deef09f258b8c9ef301503',
                           '8d3947bb1194454fbc6b6068139ee36c',
                           'ac4396f4884644cdec9f258b3835bf9a'));

-- Não trava a migração se o modelo foi editado (é escolha do admin), mas deixa
-- o recado no log de quem aplicou.
do $$
declare
  v_md5 text;
begin
  select md5(html) into v_md5 from calendario.email_modelos where chave = 'ampliado';
  if v_md5 is distinct from 'b8625f3b6f08e58a8c124805b04597ff' then
    raise notice 'O modelo "ampliado" não recebeu o HTML novo (md5 %): ele foi editado ou está vazio. Confira em Configurações, E-mails.', coalesce(v_md5, 'sem linha');
  end if;
end $$;

-- CONFERÊNCIA DEPOIS DE APLICAR (rodar à mão, nada aqui executa)
-- select chave, md5(html) from calendario.email_modelos order by chave;
--   ampliado   b8625f3b6f08e58a8c124805b04597ff  (= acesso-ampliado.html)
--   convite    ac4396f4884644cdec9f258b3835bf9a  (= convite-boas-vindas.html, com as duas anteriores)
--   recuperar  ad03e6d4140ff781e1da58e184b54507  (= recuperar-senha.html, com as duas anteriores)
-- (md5 dos arquivos com quebra de linha LF, como o git guarda)
-- select p.oid::regprocedure, p.prosecdef, p.proacl from pg_proc p
--  where p.proname in ('guru_acessos_por_compras', 'guru_resumo_por_compras',
--                      'guru_previa_acesso', 'guru_liberar_por_compras');
--   as duas internas sem grant para anon, authenticated nem service_role;
--   a prévia só com authenticated; a liberação só com service_role.
