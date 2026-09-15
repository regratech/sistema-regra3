-- Regras de escrita do dono aplicadas ao TEXTO QUE MORA NO BANCO.
--
-- As quatro regras: (1) nada de travessao, a pontuacao certa entra no lugar;
-- (2) sem pontuacao em excesso; (3) inicial maiuscula so na primeira palavra,
-- salvo nome proprio e sigla; (4) acento nunca falta, nem em maiuscula.
--
-- O que entra aqui: o texto do SISTEMA que o usuario le e que vem de tabela
-- (catalogo de campanhas, pacotes de acoes, categorias, modelos de e-mail,
-- base do assistente, catalogo de custos) e as mensagens de erro que funcoes
-- do banco devolvem para a tela.
--
-- O que NAO entra: dado criado por cliente, valores que o codigo compara
-- (status, chaves, slugs, tags de busca), nomes de datas comemorativas e as
-- mensagens tecnicas em ingles das RPCs de propagacao. A lista comentada do
-- que ficou de fora esta no fim do arquivo.
--
-- ORDEM: primeiro as copias de seguranca, depois os UPDATEs, por ultimo os
-- CREATE OR REPLACE das funcoes. Nenhum DELETE + INSERT: recriar o catalogo
-- apagaria as colunas por campanha (acao_colunas.suggested_event_id, cascade)
-- e desligaria as copias dos clientes (events.suggested_event_id, set null).

-- ═══════════════════════════════════════════════════════════════════════════
-- 1. COPIAS DE SEGURANCA (schema arquivo_20260911, o mesmo de 11/09/2026)
-- ═══════════════════════════════════════════════════════════════════════════
-- Voltar atras e um `update ... from` a partir destas tabelas. Quando o texto
-- novo estiver validado, apague SO estas copias, uma a uma
-- (`drop table arquivo_20260911.<nome>__antes_regras_escrita`). Nada de
-- `drop schema arquivo_20260911 cascade`: o schema ja guarda 57 tabelas do
-- backup de 11/09/2026 (inclusive auth__users) e o cascade levaria tudo junto.
create schema if not exists arquivo_20260911;

create table arquivo_20260911.calendario__event_categories__antes_regras_escrita as
  select * from calendario.event_categories;

create table arquivo_20260911.calendario__event_subcategories__antes_regras_escrita as
  select * from calendario.event_subcategories;

-- O bloco da secao 3 tambem ESCREVE em `suggested_events` e `events`: a
-- subcategoria mora nelas como texto solto, sem FK. Hoje nenhuma linha das duas
-- aponta para as tres subcategorias renomeadas (conferido em 11/09/2026), entao
-- estas duas copias nascem vazias. Elas ficam porque o bloco da secao 3 continua
-- correto se alguem criar conteudo antes de aplicar a migration, e nesse caso o
-- rollback precisa ter de onde voltar.
create table arquivo_20260911.calendario__suggested_events__antes_regras_escrita as
  select * from calendario.suggested_events
   where (event_category, event_subcategory) in (
           ('internas',       'Abertura de Loja'),
           ('internas',       'Lançamento de Produto'),
           ('relacionamento', 'Eventos do Setor'));

create table arquivo_20260911.calendario__events__antes_regras_escrita as
  select * from calendario.events
   where (event_category, event_subcategory) in (
           ('internas',       'Abertura de Loja'),
           ('internas',       'Lançamento de Produto'),
           ('relacionamento', 'Eventos do Setor'));

create table arquivo_20260911.calendario__action_templates__antes_regras_escrita as
  select * from calendario.action_templates;

create table arquivo_20260911.calendario__suggested_event_actions__antes_regras_escrita as
  select * from calendario.suggested_event_actions;

create table arquivo_20260911.calendario__email_modelos__antes_regras_escrita as
  select * from calendario.email_modelos;

create table arquivo_20260911.calendario__kb_artigo__antes_regras_escrita as
  select * from calendario.kb_artigo;

create table arquivo_20260911.calendario__access_groups__antes_regras_escrita as
  select * from calendario.access_groups;

create table arquivo_20260911.public__fin_categoria_custo__antes_regras_escrita as
  select * from public.fin_categoria_custo;

-- De `actions` guardamos so as linhas que este arquivo toca (as copias do
-- catalogo nos calendarios dos clientes). O resto da tabela nao e alterado.
create table arquivo_20260911.calendario__actions__antes_regras_escrita as
  select a.*
    from calendario.actions a
   where coalesce(a.is_user_created, false) = false
     and (a.what_to_do in (
            'Cardápio Pronto',
            'Contratar fotógrafo (Se necessário)',
            'Sessão de Fotos',
            'Pedidos Encerrados!')
          or a.what_to_do like 'Abertura da Loja no final de semana%');

-- As funcoes, como texto, para poder recriar exatamente o que existia.
create table arquivo_20260911.funcoes__antes_regras_escrita as
  select p.oid::regprocedure::text as funcao, pg_get_functiondef(p.oid) as definicao
    from pg_proc p
   where p.oid in (
           'calendario.acao_trava_do_admin()'::regprocedure,
           'calendario.renomear_subcategoria(text,text,text)'::regprocedure,
           'calendario.guru_ofertas_do_grupo_definir(uuid,jsonb)'::regprocedure,
           'public.fin_seed_empresa(uuid)'::regprocedure);

-- ═══════════════════════════════════════════════════════════════════════════
-- 2. CATEGORIAS DE EVENTO (calendario.event_categories)
-- ═══════════════════════════════════════════════════════════════════════════
-- `key` e a chave de tudo (events.event_category, action_templates, FKs). Só
-- `label` e `short_label` aparecem na tela: filtro de campanhas, etiqueta em
-- Próximas ações e a pílula da tela de gerenciar. Nada compara esses rótulos.
update calendario.event_categories
   set label = 'Ações de relacionamento'
 where key = 'relacionamento' and label = 'Ações de Relacionamento';

update calendario.event_categories
   set label = 'Ações datas comemorativas', short_label = 'Ações datas comemorativas'
 where key = 'comemorativas' and label = 'Ações Datas Comemorativas';

update calendario.event_categories
   set label = 'Ações internas', short_label = 'Ações internas'
 where key = 'internas' and label = 'Ações Internas';

-- ═══════════════════════════════════════════════════════════════════════════
-- 3. SUBCATEGORIAS (calendario.event_subcategories)
-- ═══════════════════════════════════════════════════════════════════════════
-- O nome da subcategoria e TEXTO copiado em quatro lugares, sem FK em tres
-- deles: action_templates.event_subcategory, suggested_events.event_subcategory
-- e events.event_subcategory. Renomear so a linha da lista orfana o pacote de
-- acoes em silencio. A RPC calendario.renomear_subcategoria faz certo, mas
-- exige has_role(admin) e aqui nao ha sessao: o bloco abaixo REPRODUZ o que ela
-- faz, com as mesmas duas recusas (nome ja usado na lista, nome ja usado por
-- registro orfao). acao_colunas.pacote_(categoria,subcategoria) tem FK com
-- ON UPDATE CASCADE, entao acompanha sozinho.
--
-- Hoje as tres subcategorias renomeadas nao tem NENHUM template, sugerido,
-- evento ou coluna apontando para elas (conferido em 11/09/2026): o UPDATE e
-- so na lista. Os `update` dependentes ficam mesmo assim, porque a migration
-- precisa continuar correta se alguem criar conteudo antes de aplica-la.
do $$
declare
  r        record;
  _sub_id  uuid;
  _orfaos  integer;
begin
  for r in
    select * from (values
      ('internas',       'Abertura de Loja',      'Abertura de loja'),
      ('internas',       'Lançamento de Produto', 'Lançamento de produto'),
      ('relacionamento', 'Eventos do Setor',      'Eventos do setor')
    ) as x(cat, velho, novo)
  loop
    select id into _sub_id
      from calendario.event_subcategories
     where category_key = r.cat and name = r.velho
     for update;

    if _sub_id is null then
      raise notice 'Subcategoria %/% nao existe mais: nada a renomear.', r.cat, r.velho;
      continue;
    end if;

    if exists (
      select 1 from calendario.event_subcategories
       where category_key = r.cat and name = r.novo
    ) then
      raise exception 'Ja existe a subcategoria "%" em %: renomear fundiria dois pacotes.', r.novo, r.cat;
    end if;

    select count(*) into _orfaos from (
      select 1 from calendario.action_templates
        where event_category = r.cat and event_subcategory = r.novo
      union all
      select 1 from calendario.suggested_events
        where event_category = r.cat and event_subcategory = r.novo
      union all
      select 1 from calendario.events
        where event_category = r.cat and event_subcategory = r.novo
    ) x;
    if _orfaos > 0 then
      raise exception 'O nome "%" ja esta em uso por % registro(s) orfao(s) em %.', r.novo, _orfaos, r.cat;
    end if;

    update calendario.action_templates
       set event_subcategory = r.novo
     where event_category = r.cat and event_subcategory = r.velho;

    update calendario.suggested_events
       set event_subcategory = r.novo
     where event_category = r.cat and event_subcategory = r.velho;

    update calendario.events
       set event_subcategory = r.novo, updated_at = now()
     where event_category = r.cat and event_subcategory = r.velho;

    update calendario.event_subcategories
       set name = r.novo
     where id = _sub_id;
  end loop;
end $$;

-- ═══════════════════════════════════════════════════════════════════════════
-- 4. PACOTE DE ACOES DA CATEGORIA (calendario.action_templates)
-- ═══════════════════════════════════════════════════════════════════════════
-- `category_key` (o nome da etapa) fica como esta: e ele que agrupa o checklist
-- e que a trava do admin compara. Só o texto da ação muda, e a mesma mudança
-- desce para as cópias dos clientes na secao 6.
update calendario.action_templates t
   set what_to_do = de.novo
  from (values
    ('Criação de cardápio exclusivo', 'Cardápio Pronto',                     'Cardápio pronto'),
    ('Produção de fotos',             'Contratar fotógrafo (Se necessário)', 'Contratar fotógrafo (se necessário)'),
    ('Produção de fotos',             'Sessão de Fotos',                     'Sessão de fotos'),
    ('E-mail MKT',                    'Pedidos Encerrados!',                 'Pedidos encerrados!'),
    ('Ações com cardápio já existente', 'ação degustação',                   'Ação degustação')
  ) as de(etapa, velho, novo)
 where t.category_key = de.etapa
   and t.what_to_do   = de.velho;

-- A abertura de loja pode ter sufixo (o nome da data), igual ao catalogo: casa
-- por prefixo, como nas secoes 5 e 6, para nenhum template escapar.
update calendario.action_templates
   set what_to_do = replace(what_to_do,
                            'Abertura da Loja no final de semana',
                            'Abertura da loja no final de semana')
 where category_key = 'Sugestão de serviços'
   and what_to_do like 'Abertura da Loja no final de semana%';

-- ═══════════════════════════════════════════════════════════════════════════
-- 5. CATALOGO DE CAMPANHAS (calendario.suggested_event_actions)
-- ═══════════════════════════════════════════════════════════════════════════
-- Os nomes das campanhas (suggested_events.name) NAO mudam: Páscoa, Dia das
-- Mães, Black Friday e companhia sao nomes proprios, e o nome + data e a chave
-- que as RPCs propagate_* usam para achar as copias.
update calendario.suggested_event_actions a
   set what_to_do = de.novo
  from (values
    ('Criação de cardápio exclusivo', 'Cardápio Pronto',                     'Cardápio pronto'),
    ('Produção de fotos',             'Contratar fotógrafo (Se necessário)', 'Contratar fotógrafo (se necessário)'),
    ('Produção de fotos',             'Sessão de Fotos',                     'Sessão de fotos'),
    ('E-mail MKT',                    'Pedidos Encerrados!',                 'Pedidos encerrados!')
  ) as de(etapa, velho, novo)
 where a.category_key = de.etapa
   and a.what_to_do   = de.velho;

-- "Abertura da Loja no final de semana da Páscoa" e as outras sete: so a
-- palavra "Loja" perde a maiuscula, o nome da data continua como esta.
update calendario.suggested_event_actions
   set what_to_do = replace(what_to_do,
                            'Abertura da Loja no final de semana',
                            'Abertura da loja no final de semana')
 where category_key = 'Sugestão de serviços'
   and what_to_do like 'Abertura da Loja no final de semana%';

-- ═══════════════════════════════════════════════════════════════════════════
-- 6. AS COPIAS NOS CALENDARIOS DOS CLIENTES (calendario.actions)
-- ═══════════════════════════════════════════════════════════════════════════
-- A ligacao entre o catalogo e a copia do cliente e POR TEXTO, nao por FK:
--   . propagate_action_update casa (nome do evento, data, etapa, what_to_do);
--   . propagate_trava_acao casa (categoria, subcategoria, etapa, what_to_do).
-- Se o catalogo mudasse sozinho, a proxima edicao do admin nao alcancaria mais
-- as copias antigas e a trava pararia de descer. Por isso as copias IDENTICAS
-- ao catalogo vao junto, e so elas:
--   . coalesce(is_user_created, false) = false, o que o buffet escreveu e dele;
--   . a acao esta num evento vindo do catalogo (suggested_event_id) ou no
--     pacote da categoria de onde o template veio (comemorativas/Principais).
-- Gatilhos que disparam: acao_trava_do_admin (auth.uid() e nulo na migration,
-- entao ele deixa passar) e set_updated_at (updated_at vira agora). A tabela
-- esta na publicacao do Realtime: quem estiver com a tela aberta ve o texto
-- trocar sozinho, sem recarregar.
update calendario.actions a
   set what_to_do = de.novo
  from calendario.events e,
       (values
         ('Criação de cardápio exclusivo', 'Cardápio Pronto',                     'Cardápio pronto'),
         ('Produção de fotos',             'Contratar fotógrafo (Se necessário)', 'Contratar fotógrafo (se necessário)'),
         ('Produção de fotos',             'Sessão de Fotos',                     'Sessão de fotos'),
         ('E-mail MKT',                    'Pedidos Encerrados!',                 'Pedidos encerrados!')
       ) as de(etapa, velho, novo)
 where e.id = a.event_id
   and a.category_key = de.etapa
   and a.what_to_do   = de.velho
   and coalesce(a.is_user_created, false) = false
   and (e.suggested_event_id is not null
        or (e.event_category = 'comemorativas' and e.event_subcategory = 'Principais'));

update calendario.actions a
   set what_to_do = replace(a.what_to_do,
                            'Abertura da Loja no final de semana',
                            'Abertura da loja no final de semana')
  from calendario.events e
 where e.id = a.event_id
   and a.category_key = 'Sugestão de serviços'
   and a.what_to_do like 'Abertura da Loja no final de semana%'
   and coalesce(a.is_user_created, false) = false
   and (e.suggested_event_id is not null
        or (e.event_category = 'comemorativas' and e.event_subcategory = 'Principais'));

-- ═══════════════════════════════════════════════════════════════════════════
-- 7. MODELOS DE E-MAIL (calendario.email_modelos)
-- ═══════════════════════════════════════════════════════════════════════════
-- `chave` e o identificador (o front e a Edge Function enviar-email buscam por
-- ela): nao se toca. Mudam o assunto, a descricao da tela e o texto visivel do
-- HTML.
--
-- CUIDADO QUE MANDOU ESCREVER ASSIM: a tela compara o `html` gravado com o
-- arquivo de fabrica (src/lib/emails.ts, `foiEditado`) para dizer se alguem
-- mexeu no modelo. Os arquivos supabase/emails/*.html ja receberam exatamente
-- as quatro trocas do UPDATE abaixo, e os textos batem byte a byte depois dele
-- (conferido por md5 em ensaio). Se o arquivo mudar de novo, este UPDATE tem de
-- mudar junto, senao o modelo passa a aparecer como "editado".
update calendario.email_modelos
   set assunto = 'Bem-vindo(a) ao Sistema Regra 3: crie sua senha'
 where chave = 'convite'
   and assunto = 'Bem-vindo(a) ao Sistema Regra 3 — crie sua senha';

update calendario.email_modelos
   set assunto = 'Redefinir sua senha · Sistema Regra 3'
 where chave = 'recuperar'
   and assunto = 'Redefinir sua senha — Sistema Regra 3';

update calendario.email_modelos
   set descricao = 'Sai quando quem já tinha conta compra outra coisa e ganha acesso novo. Não manda link de senha.'
 where chave = 'ampliado'
   and descricao = 'Sai quando quem JÁ tinha conta compra outra coisa e ganha acesso novo. Não manda link de senha.';

update calendario.email_modelos
   set descricao = 'O "esqueci minha senha". Hoje quem manda é o Supabase Auth: editar aqui não muda o que sai; é preciso colar no painel.'
 where chave = 'recuperar'
   and descricao = 'O "esqueci minha senha". Hoje quem manda é o Supabase Auth — editar aqui não muda o que sai; é preciso colar no painel.';

-- O texto alternativo da logo aparece quando o e-mail bloqueia imagem e o
-- travessao do rodape da recuperacao vira ponto final. A linha "Assunto:" do
-- comentario do topo entra JUNTO, mesmo sendo comentario: a tela compara o
-- `html` gravado com o arquivo de fabrica byte a byte (src/lib/emails.ts,
-- `foiEditado`) e, sem esta troca, os tres modelos passariam a aparecer como
-- "editado pelo admin". Depois deste UPDATE os md5 batem com
-- supabase/emails/convite-boas-vindas.html e recuperar-senha.html.
update calendario.email_modelos
   set html = replace(replace(replace(replace(html,
         'alt="Regra 3 — Soluções para Buffet"',
         'alt="Regra 3 · Soluções para buffet"'),
         'é só ignorar este e-mail — sua senha continua a mesma.',
         'é só ignorar este e-mail. Sua senha continua a mesma.'),
         'Sistema Regra 3 — crie sua senha',
         'Sistema Regra 3: crie sua senha'),
         'Redefinir sua senha — Sistema Regra 3',
         'Redefinir sua senha · Sistema Regra 3')
 where chave in ('convite', 'recuperar', 'ampliado')
   and (html like '%alt="Regra 3 — Soluções para Buffet"%'
     or html like '%é só ignorar este e-mail — sua senha continua a mesma.%'
     or html like '%Sistema Regra 3 — crie sua senha%'
     or html like '%Redefinir sua senha — Sistema Regra 3%');

-- ═══════════════════════════════════════════════════════════════════════════
-- 8. BASE DO ASSISTENTE (calendario.kb_artigo)
-- ═══════════════════════════════════════════════════════════════════════════
-- E o texto que a Edge Function `assistente` le e devolve ao usuario, quase
-- sempre com as mesmas palavras. `tags` fica como esta: e chave de busca, sem
-- acento de proposito. Os nomes de tela acompanham o que o menu mostra hoje
-- ("Ver campanhas", "Próximas ações", "Meus dados").
update calendario.kb_artigo k
   set conteudo = novo.texto
  from (
    select id,
           replace(replace(replace(replace(replace(replace(replace(replace(conteudo,
             'só pode ser usado uma vez — se expirar, basta pedir outro.',
             'só pode ser usado uma vez. Se expirar, basta pedir outro.'),
             'Em "Ver Campanhas" existe',
             'Em "Ver campanhas" existe'),
             'uma lista de ações — as tarefas',
             'uma lista de ações: as tarefas'),
             'A tela "Próximas Ações" reúne',
             'A tela "Próximas ações" reúne'),
             'fica registrada no histórico — dá para saber',
             'fica registrada no histórico: dá para saber'),
             'as relações de mão dupla — quem indica',
             'as relações de mão dupla: quem indica'),
             'o mesmo calendário do dono — a equipe trabalha junto',
             'o mesmo calendário do dono: a equipe trabalha junto'),
             'Em "Meus Dados" o usuário',
             'Em "Meus dados" o usuário') as texto
      from calendario.kb_artigo
  ) novo
 where novo.id = k.id
   and novo.texto is distinct from k.conteudo;

-- ═══════════════════════════════════════════════════════════════════════════
-- 9. GRUPOS DE ACESSO (calendario.access_groups)
-- ═══════════════════════════════════════════════════════════════════════════
-- `slug` e a chave (a Edge Function criar-usuario e o Guru trabalham por id e
-- por slug): so o nome que aparece na tela muda.
update calendario.access_groups
   set name = 'Calendário teste'
 where slug = 'calendario-teste' and name = 'Calendário Teste';

-- ═══════════════════════════════════════════════════════════════════════════
-- 10. CATALOGO DE CUSTOS DO FINANCEIRO (public.fin_categoria_custo)
-- ═══════════════════════════════════════════════════════════════════════════
-- Estas linhas nascem do seed `fin_seed_empresa` (sistema = true), uma copia
-- por buffet, e o texto aparece na tela de custos fixos e na dica do "i". O
-- buffet PODE editar a descricao, entao a troca e cirurgica: cada `replace`
-- mexe so no trecho do seed que ainda aparece no texto, e o resto do que o
-- buffet escreveu fica intacto. O vinculo dos custos e por id (fin_custo_fixo.categoria_id), nunca por
-- nome; o unico risco do rename e o unique (empresa_id, nome), coberto pelo
-- `not exists`. O seed em si e corrigido na secao 11.
update public.fin_categoria_custo c
   set nome = 'Recursos humanos'
 where c.sistema
   and c.nome = 'Recursos Humanos'
   and not exists (
     select 1 from public.fin_categoria_custo o
      where o.empresa_id = c.empresa_id and o.nome = 'Recursos humanos');

update public.fin_categoria_custo c
   set descricao = novo.texto
  from (
    select id,
           replace(replace(replace(replace(replace(descricao,
             'para a porta abrir — com evento ou sem nenhum.',
             'para a porta abrir, com evento ou sem nenhum.'),
             'O que a equipe FIXA custa por mês',
             'O que a equipe fixa custa por mês'),
             'não entra aqui — ele varia com a festa',
             'não entra aqui: ele varia com a festa'),
             'independentemente de haver evento — por isso são despesa fixa',
             'independentemente de haver evento. Por isso são despesa fixa'),
             'Costuma vir parcelado — e pesa na despesa fixa',
             'Costuma vir parcelado e pesa na despesa fixa') as texto
      from public.fin_categoria_custo
     where sistema
  ) novo
 where novo.id = c.id
   and novo.texto is distinct from c.descricao;

-- Os ITENS de custo semeados (public.fin_item_custo) tambem nascem do mesmo
-- seed e aparecem na tela. A versao nova da funcao (secao 11.4) escreve nove
-- deles em frase normal ("Telefone e Internet" vira "Telefone e internet"), e
-- aqui as linhas que ja existem acompanham. Hoje a tabela esta vazia; o UPDATE
-- fica porque o proximo buffet cadastrado antes desta migration teria as
-- linhas antigas. So muda maiuscula, nunca a palavra: o vinculo do lancamento
-- e por id (fin_custo_fixo.item_id), nunca por nome.
update public.fin_item_custo i
   set nome = novo.nome
  from (values
    ('Telefone e internet'),
    ('Energia elétrica'),
    ('Aluguel e condomínio'),
    ('Tarifas bancárias'),
    ('Aluguel e tarifas da operadora de cartão'),
    ('Salário de funcionários'),
    ('FGTS multa (reserva mensal)'),
    ('Plano de saúde'),
    ('Empresa de marketing')
  ) as novo(nome)
 where i.sistema
   and lower(i.nome) = lower(novo.nome)
   and i.nome is distinct from novo.nome;

-- ═══════════════════════════════════════════════════════════════════════════
-- 11. FUNCOES QUE ESCREVEM TEXTO PARA O USUARIO
-- ═══════════════════════════════════════════════════════════════════════════
-- Cada definicao abaixo saiu de pg_get_functiondef da producao: muda SO o
-- literal da mensagem. SECURITY DEFINER, search_path, corpo, parametros e
-- default continuam identicos, e CREATE OR REPLACE preserva dono e grants.

-- 11.1 A trava do metodo. As nove mensagens estao no banco SEM ACENTO (a
-- migration 20260910160000 as escreveu acentuadas; o que foi aplicado perdeu os
-- acentos no caminho). Sao as mensagens que o buffet ve quando tenta editar,
-- mover, ocultar ou excluir uma acao do metodo.
CREATE OR REPLACE FUNCTION calendario.acao_trava_do_admin()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'calendario', 'public'
AS $function$
declare
  _travada     boolean;
  _obrigatoria boolean;
begin
  if auth.uid() is null then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  if calendario.has_role(auth.uid(), 'admin'::calendario.app_role) then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  if coalesce(old.is_user_created, false) then
    return case when tg_op = 'DELETE' then old else new end;
  end if;

  if tg_op = 'DELETE' then
    if tg_table_name = 'actions' then
      if not exists (select 1 from calendario.events e where e.id = old.event_id) then
        return old;
      end if;
    else
      if not exists (select 1 from calendario.operacoes o where o.id = old.operacao_id) then
        return old;
      end if;
    end if;
    raise exception 'Esta ação é do método: só o administrador pode excluir.';
  end if;

  _travada     := coalesce(old.editable, true) = false;
  _obrigatoria := _travada or coalesce(old.hideable, true) = false;

  new.editable        := old.editable;
  new.hideable        := old.hideable;
  new.is_user_created := old.is_user_created;

  if new.user_id is distinct from old.user_id then
    raise exception 'Ação do método: não é possível trocar o dono.';
  end if;
  if tg_table_name = 'actions' then
    if new.event_id is distinct from old.event_id then
      raise exception 'Ação do método: não é possível movê-la para outro evento.';
    end if;
    if new.category_key is distinct from old.category_key then
      raise exception 'Ação do método: a etapa é definida pelo administrador.';
    end if;
  else
    if new.operacao_id is distinct from old.operacao_id then
      raise exception 'Ação do método: não é possível movê-la para outra operação.';
    end if;
    if new.bloco is distinct from old.bloco then
      raise exception 'Ação do método: o bloco é definido pelo administrador.';
    end if;
  end if;

  if _travada and new.what_to_do is distinct from old.what_to_do then
    raise exception 'Ação travada pelo administrador: o texto não pode ser alterado.';
  end if;
  if _travada and new.days_to_delivery is distinct from old.days_to_delivery then
    raise exception 'Ação travada pelo administrador: o prazo do método não pode ser alterado.';
  end if;
  if _obrigatoria and new.hidden is distinct from old.hidden then
    raise exception 'Ação obrigatória do método: não pode ser ocultada.';
  end if;

  return new;
end;
$function$;

-- 11.2 Renomear subcategoria: as quatro mensagens em portugues voltam a ter
-- acento. A primeira ('Only admins can rename subcategories') fica como esta,
-- junto com as outras mensagens tecnicas em ingles das RPCs de propagacao.
CREATE OR REPLACE FUNCTION calendario.renomear_subcategoria(_category_key text, _old_name text, _new_name text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'calendario', 'public'
AS $function$
declare
  _sub_id    uuid;
  _velho     text := btrim(_old_name);
  _novo      text := btrim(_new_name);
  _templates int;
  _sugeridos int;
  _eventos   int;
  _orfaos    int;
begin
  if not calendario.has_role(auth.uid(), 'admin'::calendario.app_role) then
    raise exception 'Only admins can rename subcategories';
  end if;

  if _novo = '' then
    raise exception 'O nome da subcategoria não pode ficar vazio';
  end if;
  if length(_novo) > 200 then
    raise exception 'Nome de subcategoria muito longo';
  end if;
  if _velho = _novo then
    return jsonb_build_object('templates', 0, 'sugeridos', 0, 'eventos', 0);
  end if;

  select id into _sub_id
    from calendario.event_subcategories
   where category_key = _category_key and name = _velho
   for update;
  if _sub_id is null then
    raise exception 'A subcategoria "%" não existe nesta categoria', _velho;
  end if;

  if exists (
    select 1 from calendario.event_subcategories
     where category_key = _category_key and name = _novo
  ) then
    raise exception 'Já existe uma subcategoria "%" nesta categoria', _novo;
  end if;

  select count(*) into _orfaos from (
    select 1 from calendario.action_templates
      where event_category = _category_key and event_subcategory = _novo
    union all
    select 1 from calendario.suggested_events
      where event_category = _category_key and event_subcategory = _novo
    union all
    select 1 from calendario.events
      where event_category = _category_key and event_subcategory = _novo
  ) x;
  if _orfaos > 0 then
    raise exception
      'O nome "%" ainda está em uso por % registro(s) de uma subcategoria excluída. Renomear para cá misturaria os dois pacotes.',
      _novo, _orfaos;
  end if;

  update calendario.action_templates
     set event_subcategory = _novo
   where event_category = _category_key and event_subcategory = _velho;
  get diagnostics _templates = row_count;

  update calendario.suggested_events
     set event_subcategory = _novo
   where event_category = _category_key and event_subcategory = _velho;
  get diagnostics _sugeridos = row_count;

  update calendario.events
     set event_subcategory = _novo, updated_at = now()
   where event_category = _category_key and event_subcategory = _velho;
  get diagnostics _eventos = row_count;

  update calendario.event_subcategories
     set name = _novo
   where id = _sub_id;

  return jsonb_build_object(
    'templates', _templates,
    'sugeridos', _sugeridos,
    'eventos',   _eventos
  );
end;
$function$;

-- 11.3 Mapeamento de ofertas do Guru: a mensagem comecava com minuscula.
CREATE OR REPLACE FUNCTION calendario.guru_ofertas_do_grupo_definir(p_group_id uuid, p_ofertas jsonb DEFAULT '[]'::jsonb)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'calendario', 'public'
AS $function$
declare
  v_total integer;
begin
  if not (auth.uid() is null or calendario.has_role(auth.uid(), 'admin')) then
    raise exception 'Apenas administradores podem mapear ofertas';
  end if;

  insert into calendario.guru_ofertas (oferta_id, produto_id, nome, group_id, visto_em, atualizado_em)
  select x->>'id', x->>'produto_id', x->>'nome', p_group_id, now(), now()
    from jsonb_array_elements(coalesce(p_ofertas, '[]'::jsonb)) x
   where coalesce(x->>'id', '') <> ''
  on conflict (oferta_id) do update
     set group_id = excluded.group_id,
         nome = coalesce(excluded.nome, calendario.guru_ofertas.nome),
         produto_id = coalesce(excluded.produto_id, calendario.guru_ofertas.produto_id),
         atualizado_em = now();

  update calendario.guru_ofertas
     set group_id = null, atualizado_em = now()
   where group_id = p_group_id
     and oferta_id not in (
       select x->>'id' from jsonb_array_elements(coalesce(p_ofertas, '[]'::jsonb)) x
        where coalesce(x->>'id', '') <> ''
     );

  select count(*) into v_total from calendario.guru_ofertas where group_id = p_group_id;
  return v_total;
end;
$function$;

-- 11.4 O seed do catalogo de custos: e ele que escreve o texto que a secao 10
-- acabou de corrigir nas linhas existentes. Sem esta troca, o proximo buffet
-- cadastrado nasceria com o texto velho (e com "Recursos Humanos" em maiuscula,
-- divergindo de quem ja existe).
--
-- Aqui muda mais do que a descricao das categorias: nove ITENS semeados perdem
-- a maiuscula do meio (Telefone e Internet, Energia Elétrica, Aluguel e
-- Condomínio, Tarifas Bancárias, Operadora de Cartão, Salário de Funcionários,
-- FGTS Multa, Plano de Saúde, Empresa de Marketing). A secao 10 corrige os que
-- ja existem, para os dois lados ficarem iguais.
CREATE OR REPLACE FUNCTION public.fin_seed_empresa(p_empresa_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
      (10, 'Administrativos',
       'A estrutura funcionando: aluguel e condomínio, contas de consumo (água, luz, telefone, internet), IPTU, transporte, tarifas bancárias e da maquininha, financiamentos. É o que se paga para a porta abrir, com evento ou sem nenhum.',
       array[
        'Telefone e internet', 'Celular', 'Energia elétrica', 'Aluguel e condomínio',
        'Água', 'IPTU', 'Gasolina', 'Estacionamento',
        'Transporte particular (táxi, Uber, 99)', 'Tarifas bancárias',
        'Aluguel e tarifas da operadora de cartão', 'DOC/TED',
        'Outros custos com despesas financeiras', 'Financiamento', 'Empréstimo',
        'Investimento'
      ]),
      (20, 'Recursos humanos',
       'O que a equipe fixa custa por mês: salários, pró-labore dos sócios, FGTS e a multa provisionada, a reserva de férias e 13º, VT, VR e plano de saúde. Freelancer de evento não entra aqui: ele varia com a festa, então é custo do evento e não da estrutura.',
       array[
        'Salário de funcionários', 'Férias e 13º (reserva mensal)',
        'FGTS (reserva mensal)', 'FGTS multa (reserva mensal)', 'VT e VR',
        'INSS parte empresa', 'Pró-labore (retirada dos sócios)', 'Plano de saúde'
      ]),
      (30, 'Contratação de terceiros',
       'Serviço recorrente de quem não é da casa: contabilidade, TI, advogado, agência de marketing. São contratos que chegam todo mês independentemente de haver evento. Por isso são despesa fixa, e não custo do evento.',
       array[
        'Contabilidade', 'TI', 'Advogado', 'Empresa de marketing'
      ]),
      (40, 'Desenvolvimento interno',
       'O que o buffet investe em conhecimento: cursos, treinamento de equipe, consultoria, especializações. Costuma vir parcelado e pesa na despesa fixa enquanto as parcelas durarem, saindo sozinho depois da última.',
       array[
        'Cursos', 'Treinamento de equipe', 'Consultoria'
      ])
    ) as g(ordem, nome, descricao, itens)
  loop
    insert into public.fin_categoria_custo (empresa_id, nome, descricao, ordem, sistema)
    values (p_empresa_id, v_g.nome, v_g.descricao, v_g.ordem, true)
    returning id into v_cat;

    v_ord := 0;
    foreach v_i in array v_g.itens loop
      v_ord := v_ord + 10;
      insert into public.fin_item_custo (empresa_id, categoria_id, nome, ordem, sistema)
      values (p_empresa_id, v_cat, v_i, v_ord, true);
    end loop;
  end loop;
end;
$function$;

-- ═══════════════════════════════════════════════════════════════════════════
-- 12. O QUE FICOU DE FORA, E POR QUE
-- ═══════════════════════════════════════════════════════════════════════════
-- . suggested_events.name (Páscoa, Dia das Mães, Dia do Cliente / Semana do
--   Consumidor / Mês do Consumidor, Black Friday, Natal, Festa Junina, Dia do
--   Fico, Dia dos Pais): nomes proprios de datas comemorativas, e a chave
--   (nome + data) que as RPCs propagate_* usam para achar as copias.
-- . action_templates.category_key / operacao_templates.bloco (Posts, E-mail
--   MKT, Produção de fotos, Comercial, Pré-produção...): e o cabecalho que
--   agrupa o checklist E o campo que a trava do admin e o escopo das colunas
--   personalizadas comparam. Ja estao dentro da regra; nenhum precisava mudar.
-- . operacao_templates 'teste' (social / Comercial): parece dado de teste e
--   entra no checklist de toda operacao social nova. Apagar ou reescrever e
--   decisao do dono, nao da regra de escrita.
-- . calendario.solutions ('tes' / 'teste'): conteudo publicado pelo admin na
--   tela Soluções Regra 3, com cara de teste. Mesma razao.
-- . guru_status.descricao ("Renovação falhou — entra em carência" e outras):
--   a tabela e lida so pela Edge Function guru-processador, e so a coluna
--   `acao`. Nenhuma tela mostra a descricao.
-- . dim_categoria_cardapio, dim_tipo_evento, dim_plano_contas, unidade,
--   cargos: catalogos que nenhuma tela atual le (cardapio, plano de contas) ou
--   que ja estao dentro da regra.
-- . status/valores comparados pelo codigo ('Pendente', 'Alto', 'Médio',
--   features dos grupos, slugs, chaves de coluna, tags do kb_artigo): sao
--   identificadores, nao texto.
-- . Mensagens em ingles das RPCs de propagacao ('Only admins can propagate
--   changes', 'Input too long', 'Event not found'...): nao violam nenhuma das
--   quatro regras, e o front as engole em console.warn (tryRpc). Traduzir e
--   outra decisao.
-- . public.handle_new_user ('Usuario % criado sem "empresa_id"...'): o GoTrue
--   troca essa mensagem por "Database error creating new user" antes de chegar
--   na tela; e texto de log.
-- . calendario.guru_sincronizar_grupos ('guru_sincronizar_grupos: apenas
--   admin'): comeca com o nome da funcao, que e identificador.
--
-- ═══════════════════════════════════════════════════════════════════════════
-- 13. CONFERENCIA DEPOIS DE APLICAR (rodar a mao, nada aqui executa)
-- ═══════════════════════════════════════════════════════════════════════════
-- select count(*) from calendario.actions where what_to_do like '%Loja%';        -- 0
-- select count(*) from calendario.actions a join calendario.events e on e.id = a.event_id
--   where a.what_to_do in ('Cardápio pronto','Sessão de fotos','Pedidos encerrados!',
--                          'Contratar fotógrafo (se necessário)');               -- 84
-- select md5(html) from calendario.email_modelos where chave = 'convite';
--   -- 06f006c924deef09f258b8c9ef301503, igual ao supabase/emails/convite-boas-vindas.html
-- select md5(html) from calendario.email_modelos where chave = 'recuperar';
--   -- ceec8f192d3e3f03692d8ce876895f99, igual ao supabase/emails/recuperar-senha.html
-- select prosrc ~ 'Ação do método' from pg_proc where proname = 'acao_trava_do_admin';  -- true
