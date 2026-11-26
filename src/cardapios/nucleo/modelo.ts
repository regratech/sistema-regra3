import { z } from 'zod';
import { servicoAdicionalSchema } from './adicionais';

const id = z.string().min(1);
const texto = z.string().min(1);
/** Percentual de 0 a 100 (100 não é permitido: o preço seria infinito). */
const percentual = z.number().min(0).lt(100);
/** A margem pode ficar negativa quando o preço final digitado fica abaixo do custo. */
const margem = z.number().lt(100);

// ---------------------------------------------------------------- Catálogo

export const medidaSchema = z.enum(['G', 'ML', 'UND']);
export type Medida = z.infer<typeof medidaSchema>;

export const origemSchema = z.object({
  arquivo: texto,
  aba: z.string().optional(),
  linha: z.number().int().positive().optional(),
  pagina: z.number().int().positive().optional(),
  nota: z.string().optional(),
});
export type Origem = z.infer<typeof origemSchema>;

export const fonteGrupoSchema = z.discriminatedUnion('tipo', [
  z.object({ tipo: z.literal('bloco'), blocoId: id, subgrupoId: id.optional() }),
  z.object({ tipo: z.literal('produtos'), produtosIds: z.array(id).min(1) }),
]);
export type FonteGrupo = z.infer<typeof fonteGrupoSchema>;

export const grupoTipoSchema = z.object({
  id,
  /** Texto exato do Módulo 4, ex.: "2 entradas". */
  rotulo: texto,
  /** null quando o Módulo 4 não traz número (ex.: "Água", "+ toppings (...)"). */
  quantidade: z.number().int().positive().nullable(),
  fontes: z.array(fonteGrupoSchema),
  /** Itens citados no Módulo 4 sem produto na base (ex.: ["leite", "chá"]). */
  faltantes: z.array(z.string()),
  /** Grupo que existe por causa de outro (ex.: "molho da massa" deriva de "massa"). */
  derivadoDe: id.optional(),
});
export type GrupoTipo = z.infer<typeof grupoTipoSchema>;

export const tipoCardapioSchema = z.object({
  id,
  servicoId: id,
  /** "Tipo 1", "Prato volante 1", "Padoca"... */
  nome: texto,
  /** Subtítulo do Módulo 4, quando existe (ex.: "6 variedades"). */
  resumo: z.string().optional(),
  grupos: z.array(grupoTipoSchema).min(1),
  origem: origemSchema,
});
export type TipoCardapio = z.infer<typeof tipoCardapioSchema>;

export const servicoSchema = z.object({
  id,
  nome: texto,
  /** MVP: só almoço/jantar e coffee break têm produtos. */
  disponivel: z.boolean(),
  tiposIds: z.array(id),
  blocosComplementares: z.array(id),
  /** Notas do Módulo 4, com o texto original. */
  observacoes: z.array(z.string()),
  origem: origemSchema,
});
export type Servico = z.infer<typeof servicoSchema>;

export const ligacaoSchema = z.object({
  servicoId: id,
  grupoId: id,
  rotulo: texto,
  fontes: z.array(fonteGrupoSchema),
  faltantes: z.array(z.string()),
  derivadoDe: id.optional(),
  /** Quantidade do grupo derivado (ex.: 1 molho por massa). */
  quantidadeFixa: z.number().int().positive().optional(),
  origem: origemSchema,
});
export type Ligacao = z.infer<typeof ligacaoSchema>;

const escolher = z.number().int().positive().nullable();
const alvoGramasPorPessoa = z.number().positive().nullable();

export const subgrupoSchema = z.object({
  id,
  nome: texto,
  tituloOriginal: texto,
  escolher,
  alvoGramasPorPessoa,
});
export type Subgrupo = z.infer<typeof subgrupoSchema>;

export const blocoSchema = z.object({
  id,
  nome: texto,
  tituloOriginal: texto,
  planilha: z.enum(['almoco-jantar', 'coffee-break']),
  escolher,
  alvoGramasPorPessoa,
  tipoCusto: z.enum(['alimentos', 'bebidas']),
  contaNoPeso: z.boolean(),
  subgrupos: z.array(subgrupoSchema),
  ordem: z.number().int().nonnegative(),
  origem: origemSchema,
});
export type Bloco = z.infer<typeof blocoSchema>;

export const quantidadeProdutoSchema = z.discriminatedUnion('tipo', [
  z.object({ tipo: z.literal('porConvidados') }),
  z.object({ tipo: z.literal('fixa'), valor: z.number().positive() }),
  z.object({ tipo: z.literal('manual') }),
]);

export const produtoSchema = z.object({
  id,
  /** Nome exato da planilha (só os espaços são normalizados). */
  nome: texto,
  blocoId: id,
  subgrupoId: id.nullable(),
  medida: medidaSchema,
  /** Coluna D ("Por pax") do exemplo. */
  porPaxBase: z.number().nonnegative(),
  /** D > 0 ? D : 1 */
  porPaxAoSelecionar: z.number().positive(),
  pesoUnitario: z.number().positive(),
  fc: z.number().positive(),
  embalagem: z.number().positive(),
  /** UND com embalagem 1 compra por unidade; os demais, por peso/volume. */
  compraPor: z.enum(['unidade', 'medida']),
  /** Custo por embalagem (coluna K); null = sem preço na base. */
  precoUnitario: z.number().nonnegative().nullable(),
  quantidade: quantidadeProdutoSchema,
  selecionadoNoExemplo: z.boolean(),
  origem: origemSchema,
});
export type Produto = z.infer<typeof produtoSchema>;

export const grupoResumoRegraSchema = z.enum(['cmv', 'loucasQuebras', 'frete', 'decoracao']);
export const grupoResumoSchema = z.enum(['cmv', 'loucasQuebras', 'frete', 'decoracao', 'outros']);
export type GrupoResumo = z.infer<typeof grupoResumoSchema>;

export const regraEquipeSchema = z.object({
  id,
  nome: texto,
  quantidade: z.discriminatedUnion('tipo', [
    z.object({ tipo: z.literal('fixa'), valor: z.number().nonnegative() }),
    z.object({ tipo: z.literal('porConvidados'), convidadosPorPessoa: z.number().positive() }),
  ]),
  diarias: z.number().nonnegative(),
  valorDiaria: z.number().nonnegative(),
  origem: origemSchema,
});
export type RegraEquipe = z.infer<typeof regraEquipeSchema>;

export const regraOutroValorSchema = z.object({
  id,
  nome: texto,
  calculo: z.enum(['fixo', 'porConvidado']),
  quantidade: z.number().nonnegative(),
  valor: z.number().nonnegative(),
  grupoResumo: grupoResumoRegraSchema,
  origem: origemSchema,
});
export type RegraOutroValor = z.infer<typeof regraOutroValorSchema>;

export const regrasCustoSchema = z.object({
  id: z.literal('padrao-r3'),
  equipe: z.array(regraEquipeSchema),
  outrosValores: z.array(regraOutroValorSchema),
  margemPct: margem,
  comissaoPct: percentual,
  impostoPct: percentual,
  origem: origemSchema,
});
export type RegrasCusto = z.infer<typeof regrasCustoSchema>;

/** Nome de prato ou bebida do Guia MIL Ideias, sem dados de custo (seção 5.7). */
export const ideiaSchema = z.object({
  id,
  /** Texto exato do Guia. */
  nome: texto,
  secao: texto,
  categoria: texto,
  lista: texto,
  /** Observação de rodapé ligada ao item. */
  nota: z.string().optional(),
  /** Valor inicial da ficha digitada: 'ML' para bebidas, 'G' para o resto. */
  medida: medidaSchema,
  origem: origemSchema,
});
export type Ideia = z.infer<typeof ideiaSchema>;

/** Categorias do Guia sugeridas para um bloco (ou subgrupo) ou para um grupo de Tipo. */
export const ligacaoGuiaSchema = z.object({
  alvo: z.discriminatedUnion('tipo', [
    z.object({ tipo: z.literal('bloco'), blocoId: id, subgrupoId: id.optional() }),
    z.object({ tipo: z.literal('grupo'), servicoId: id, grupoId: id }),
  ]),
  /** Prefixos "SEÇÃO", "SEÇÃO > Categoria" ou "SEÇÃO > Categoria > Lista". */
  caminhos: z.array(texto).min(1),
  origem: origemSchema,
});
export type LigacaoGuia = z.infer<typeof ligacaoGuiaSchema>;

export const catalogoSchema = z.object({
  servicos: z.array(servicoSchema),
  tipos: z.array(tipoCardapioSchema),
  ligacoes: z.array(ligacaoSchema),
  blocos: z.array(blocoSchema),
  produtos: z.array(produtoSchema),
  regras: regrasCustoSchema,
  ideias: z.array(ideiaSchema),
  ligacoesGuia: z.array(ligacaoGuiaSchema),
});
export type Catalogo = z.infer<typeof catalogoSchema>;

// ---------------------------------------------------------------- Cardápio

export const ajustesItemSchema = z
  .object({
    nome: z.string(),
    descricao: z.string(),
    unidade: z.string(),
    porPax: z.number().nonnegative(),
    pesoUnitario: z.number().positive(),
    fc: z.number().positive(),
    embalagem: z.number().positive(),
    precoUnitario: z.number().nonnegative(),
    /** Quantidade de compra digitada (vira manual). */
    quantidade: z.number().nonnegative(),
    /** Medida da ficha digitada (só para item do Guia ou da equipe sem produto). */
    medida: medidaSchema,
  })
  .partial()
  .strict();
export type AjustesItem = z.infer<typeof ajustesItemSchema>;

/**
 * Item cadastrado pela equipe no Banco de itens (design de 21/09/2026, Parte 2): o nome, a categoria (bloco da base)
 * e, desde 28/09/2026, a ficha dele (medida, peso da porção e preço por kg, litro ou unidade), que é opcional: sem
 * ela, o peso e o preço são digitados no cardápio.
 */
export const itemProprioSchema = z.object({
  id,
  nome: texto,
  blocoId: id,
  medida: medidaSchema.optional(),
  /** Peso da porção (g ou mL por pessoa); com a medida UND, o peso de cada unidade. */
  pesoUnitario: z.number().positive().optional(),
  /** Preço por kg ou litro; com a medida UND, por unidade. */
  precoUnitario: z.number().nonnegative().optional(),
});
export type ItemProprio = z.infer<typeof itemProprioSchema>;

export const itemCardapioSchema = z
  .object({
    id,
    /** Produto da planilha que dá o custo; null = ficha digitada (item do Guia ou da equipe sem produto). */
    produtoId: id.nullable(),
    /** Item escolhido do Guia MIL Ideias: nome e descrição vêm dele. */
    ideiaId: id.optional(),
    /** Cópia do item da equipe (Banco de itens): nome, categoria e ficha vêm dela; mudar o banco depois não muda o cardápio. */
    itemProprio: itemProprioSchema.optional(),
    /**
     * Subgrupo escolhido pela equipe para um item do Guia ou da equipe, quando nenhuma ligação do Guia indica o
     * subgrupo (ex.: espetinho quente em Canapés). Só vale se for subgrupo do bloco em que o item conta.
     */
    subgrupoId: id.optional(),
    ajustes: ajustesItemSchema,
  })
  .refine((item) => item.produtoId !== null || item.ideiaId !== undefined || item.itemProprio !== undefined, {
    message: 'Item sem produto precisa de uma ideia do Guia ou de um item da equipe',
    path: ['ideiaId'],
  });
export type ItemCardapio = z.infer<typeof itemCardapioSchema>;

export const secaoCardapioSchema = z.object({
  id,
  origem: z.discriminatedUnion('tipo', [
    z.object({ tipo: z.literal('grupo'), grupoId: id }),
    z.object({ tipo: z.literal('bloco'), blocoId: id }),
  ]),
  titulo: z.string(),
  /** true = sai do preço principal e vira item da página "Adicionais". */
  adicional: z.boolean(),
  /**
   * Quantos itens a parte tem, definido pela equipe na Estrutura (design de 28/09/2026): vale no lugar da regra da
   * base. Sem o campo, vale a regra do formato ou da base.
   */
  escolher: z.number().int().positive().optional(),
  itens: z.array(itemCardapioSchema),
});
export type SecaoCardapio = z.infer<typeof secaoCardapioSchema>;

export const linhaEquipeSchema = z.object({
  id,
  nome: z.string(),
  /** null = quantidade automática pela regra (garçom: 1 a cada 20 convidados). */
  quantidade: z.number().nonnegative().nullable(),
  regraId: id.optional(),
  diarias: z.number().nonnegative(),
  valorDiaria: z.number().nonnegative(),
});
export type LinhaEquipe = z.infer<typeof linhaEquipeSchema>;

export const outroCustoSchema = z.object({
  id,
  nome: z.string(),
  valor: z.number().nonnegative(),
  porConvidado: z.boolean(),
  grupoResumo: grupoResumoSchema,
});
export type OutroCusto = z.infer<typeof outroCustoSchema>;

export const percentuaisSchema = z.object({
  margemPct: margem,
  comissaoPct: percentual,
  impostoPct: percentual,
});
export type Percentuais = z.infer<typeof percentuaisSchema>;

export const eventoSchema = z
  .object({
    cliente: z.string(),
    telefone: z.string(),
    email: z.string(),
    tipoEvento: z.string(),
    data: z.string(),
    /** Horário de início ("HH:MM"). */
    horario: z.string(),
    /** Horário final ("HH:MM"; pedido da dona de 06/10/2026). */
    horarioFim: z.string(),
    local: z.string(),
    tipoRecepcao: z.string(),
    cerimonial: z.string(),
    cidade: z.string(),
  })
  .partial();
export type Evento = z.infer<typeof eventoSchema>;

export const seloSchema = z.enum(['veggie', 'semGluten', 'zeroLactose', 'favorito']);
export type Selo = z.infer<typeof seloSchema>;

/** Campos que chegaram depois ganham valor padrão: cardápios salvos antes deles continuam abrindo. */
export const momentoSchema = z.object({
  id,
  titulo: z.string(),
  horario: z.string(),
  /** Frase de destaque (seção 9.1), ex.: "O MOMENTO MAIS ESPERADO DA FESTA!". */
  chamada: z.string().default(''),
  descricao: z.string(),
  /** Observação no fim da lista (seção 9.1), ex.: "Bebidas alcoólicas são fornecidas pelo cliente.". */
  observacao: z.string().default(''),
  secoesIds: z.array(id),
  fotos: z.array(z.string()),
  /** Legenda de cada foto, na mesma posição ('' = sem legenda). */
  legendas: z.array(z.string()).default([]),
  /** true = o título fica numa página só dele na proposta (design de 28/09/2026). */
  paginaPropria: z.boolean().default(false),
});
export type Momento = z.infer<typeof momentoSchema>;

export const propostaSchema = z.object({
  templateId: id.nullable(),
  paginasDesligadas: z.array(z.string()),
  momentos: z.array(momentoSchema),
  textos: z.record(z.string(), z.string()),
  fotos: z.record(z.string(), z.string()),
  cores: z.record(z.string(), z.string()),
  adicionais: z.record(z.string(), z.object({ descricao: z.string(), foto: z.string().optional() })),
  selos: z.record(z.string(), z.array(seloSchema)),
});
export type Proposta = z.infer<typeof propostaSchema>;

/**
 * Parte de um formato próprio. Desde 28/09/2026 a parte é um título principal do cardápio ("Jantar Franco-Americano"):
 * só o nome, sem blocos; as categorias e as quantidades entram na Estrutura. Os formatos de antes guardam a
 * quantidade de itens (null = sem número) e os blocos da base de onde vêm, e continuam valendo.
 */
export const parteDoFormatoSchema = z.object({
  id,
  nome: texto,
  quantidade: z.number().int().positive().nullable(),
  blocosIds: z.array(id),
});
export type ParteDoFormato = z.infer<typeof parteDoFormatoSchema>;

/** Formato criado pela equipe no passo 2 (design dos formatos próprios): funciona como um tipo do Módulo 4. */
export const formatoProprioSchema = z.object({
  id,
  servicoId: id,
  nome: texto,
  partes: z.array(parteDoFormatoSchema).min(1),
});
export type FormatoProprio = z.infer<typeof formatoProprioSchema>;

/**
 * Serviço do modelo usado no cardápio (fluxo de 30/09/2026): um título principal do cardápio (o momento com o mesmo
 * id), com a cópia do formato escolhido para ele. Os grupos são as partes do formato, com o id do serviço na frente
 * (o mesmo formato pode servir a dois serviços).
 */
export const servicoDoCardapioSchema = z.object({
  id,
  nome: texto,
  /**
   * Família de formato (pedido de 01/10/2026): o serviço da base cujos formatos servem a este serviço. null = sem
   * família (ainda sem formatos); o cardápio gravado antes do campo fica sem família.
   */
  familia: id.nullable().default(null),
  /** Formato escolhido (da equipe ou da Regra 3); null = ainda sem formato. */
  formatoId: id.nullable(),
  formatoNome: z.string(),
  grupos: z.array(grupoTipoSchema),
});
export type ServicoDoCardapio = z.infer<typeof servicoDoCardapioSchema>;

export const cardapioSchema = z.object({
  id,
  nome: z.string(),
  criadoEm: z.string(),
  atualizadoEm: z.string(),
  /**
   * Passo em que o cardápio está. No fluxo 3 (02/10/2026): 1 Modelo, 2 Serviços, 3 Formato, 4 Itens, 5 Planilha,
   * 6 Finalizar. Fluxo 2 (30/09/2026): o mesmo, com Estrutura no 5 (Planilha 6, Finalizar 7). Fluxo 1 (os cardápios
   * gravados antes): 1 Criar, 2 Formato, 3 Estrutura, 4 Planilha, 5 Layout, 6 Finalizar. Ao abrir, o passo é trazido
   * para o fluxo 3 (`atualizarFluxo`).
   */
  etapa: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5), z.literal(6), z.literal(7)]),
  fluxo: z.union([z.literal(1), z.literal(2), z.literal(3)]).default(1),
  status: z.enum(['rascunho', 'pronto']),
  /**
   * 'base' = cardápio pronto, montado uma vez (na tela, "cardápio pronto"); 'cliente' = proposta de um cliente,
   * cópia de um pronto (design de 28/09/2026). Cardápio gravado antes, sem o campo, é 'base'.
   */
  uso: z.enum(['base', 'cliente']).default('base'),
  /** Na proposta de cliente, o cardápio pronto de onde ela veio e o nome dele na hora da cópia. */
  baseId: id.nullable().default(null),
  baseNome: z.string().default(''),
  /** null = criado do zero. */
  servicoId: id.nullable(),
  tipoId: id.nullable(),
  /** Cópia do formato próprio escolhido (então `tipoId` é o id dele); null nos tipos da Regra 3 e nos cardápios antigos. */
  formatoProprio: formatoProprioSchema.nullable().default(null),
  /** Serviços do modelo usados neste cardápio, na ordem do modelo (cardápio gravado antes: nenhum). */
  servicos: z.array(servicoDoCardapioSchema).default([]),
  /**
   * Adicionais do banco escolhidos para esta proposta (aba Adicionais, pedido de 02/10/2026): a cópia de cada um; o
   * valor por convidado deles entra no total da proposta.
   */
  adicionaisEscolhidos: z.array(servicoAdicionalSchema).default([]),
  convidados: z.number().int().min(1).nullable(),
  evento: eventoSchema,
  secoes: z.array(secaoCardapioSchema),
  equipe: z.array(linhaEquipeSchema),
  outrosCustos: z.array(outroCustoSchema),
  percentuais: percentuaisSchema,
  proposta: propostaSchema,
  ultimoCalculo: z
    .object({
      convidados: z.number(),
      subtotal: z.number(),
      total: z.number(),
      porConvidado: z.number(),
      calculadoEm: z.string(),
    })
    .optional(),
});
export type Cardapio = z.infer<typeof cardapioSchema>;
