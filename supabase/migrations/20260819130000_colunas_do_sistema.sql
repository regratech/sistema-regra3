-- As colunas NATIVAS da tabela de ações entram no mesmo catálogo das
-- personalizadas, para poderem ser reordenadas junto.
--
-- Até aqui "O que fazer / Responsável / Dias / Data / Status" eram <td> fixos
-- no JSX, e só as colunas criadas pelo admin tinham ordem. Resultado: a coluna
-- nova sempre caía no fim, e não dava para colocá-la, digamos, logo depois de
-- "O que fazer".
--
-- Agora elas viram linhas de `acao_colunas` marcadas com `sistema = true`:
-- participam da ordenação, mas não podem ser excluídas nem ter o tipo trocado
-- (o `chave` diz qual controle a tela deve renderizar naquela célula).
--
-- `etapas` fica vazio de propósito: coluna do sistema aparece em TODA etapa —
-- quem filtra por etapa é só a personalizada.

alter table calendario.acao_colunas
  add column if not exists sistema boolean not null default false,
  add column if not exists chave   text unique;

comment on column calendario.acao_colunas.sistema is
  'Coluna nativa da tabela: reordenável, mas não editável nem excluível.';
comment on column calendario.acao_colunas.chave is
  'Identificador do controle nativo (what_to_do, responsavel, dias, data, status). Nulo nas colunas criadas pelo admin.';

-- O tipo não descreve coluna nativa (cada uma tem seu controle próprio), então
-- 'sistema' entra como valor aceito.
alter table calendario.acao_colunas drop constraint if exists acao_colunas_tipo_check;
alter table calendario.acao_colunas add constraint acao_colunas_tipo_check
  check (tipo in ('texto', 'numero', 'data', 'sim_nao', 'dropdown', 'sistema'));

-- Semente das nativas, na ordem em que já apareciam. Espaço de 10 entre elas
-- para caber coluna nova no meio sem reescrever a tabela toda.
insert into calendario.acao_colunas (label, tipo, escopo, etapas, sistema, chave, sort_order)
values
  ('O que fazer',     'sistema', 'ambos', '{}', true, 'what_to_do',  10),
  ('Responsável',     'sistema', 'ambos', '{}', true, 'responsavel', 20),
  ('Dias p/ entrega', 'sistema', 'ambos', '{}', true, 'dias',        30),
  ('Data de entrega', 'sistema', 'ambos', '{}', true, 'data',        40),
  ('Status',          'sistema', 'ambos', '{}', true, 'status',      50)
on conflict (chave) do nothing;

-- As personalizadas que já existem vão para depois das nativas.
update calendario.acao_colunas
   set sort_order = sort_order + 100
 where sistema = false and sort_order < 100;
