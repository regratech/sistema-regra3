-- "Outro" deixa de ser um beco sem saída.
--
-- Toda lista fechada do CRM termina em "Outro" — e até agora "Outro" era tudo
-- o que ficava gravado. Na hora de responder "de onde vieram os clientes?" ou
-- "por que perdemos?", a fatia "Outro" era um buraco: sabia-se que existia,
-- não o que tinha dentro.
--
-- Cada lista ganha uma coluna irmã `<campo>_outro`, preenchida só quando a
-- escolha é "Outro". A lista fechada continua alimentando o BI (é ela que
-- agrupa); o texto livre fica ao lado, para ler o que virou "Outro" e, quando
-- um valor se repetir muito, promovê-lo a opção da lista.
--
-- Colunas novas, opcionais e nulas: nada do que existe muda de valor, e o app
-- antigo continua funcionando sem enxergá-las.

-- Origem do cliente (ORIGENS → 'outro')
alter table public.dim_cliente
  add column if not exists origem_outro text;

-- Papel do contato na ficha do cliente (PAPEIS_CONTATO → 'Outro')
alter table public.cliente_contato
  add column if not exists papel_outro text;

-- Motivo da perda do negócio (MOTIVOS_PERDA → 'Outro')
-- É o campo em que o texto livre mais vale: "Outro" no relatório de perda não
-- diz nada, e é justamente o relatório que deveria mudar o próximo orçamento.
alter table public.fato_lead
  add column if not exists motivo_perda_outro text;

-- Tipo de evento do negócio. Aqui "Outro" não é lista fechada e sim uma linha
-- de dim_tipo_evento; a coluna guarda o que o evento era de fato.
alter table public.fato_lead
  add column if not exists tipo_evento_outro text;

-- Categoria do fornecedor/parceiro (CATEGORIAS_FORNECEDOR.parceiro → 'Outro')
alter table public.dim_fornecedor
  add column if not exists categoria_outro text;

-- Tipo do documento anexado (DOC_COMUNS → 'outro')
alter table public.crm_documento
  add column if not exists tipo_outro text;

comment on column public.dim_cliente.origem_outro is
  'Texto livre quando origem = ''outro''. A lista fechada agrupa no BI; isto diz o que é.';
comment on column public.cliente_contato.papel_outro is
  'Texto livre quando papel = ''Outro''.';
comment on column public.fato_lead.motivo_perda_outro is
  'Texto livre quando motivo_perda = ''Outro''.';
comment on column public.fato_lead.tipo_evento_outro is
  'Texto livre quando o tipo de evento escolhido se chama "Outro".';
comment on column public.dim_fornecedor.categoria_outro is
  'Texto livre quando categoria = ''Outro''.';
comment on column public.crm_documento.tipo_outro is
  'Texto livre quando tipo = ''outro''.';
