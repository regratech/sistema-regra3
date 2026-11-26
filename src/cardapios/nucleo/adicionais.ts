/**
 * Banco de adicionais (pedido de 02/10/2026): os serviços que o buffet pode oferecer ao cliente além do cardápio, na
 * aba Adicionais da proposta. Ficam guardados uma vez em dados/adicionais.json; a proposta guarda a cópia dos que
 * escolheu (editar ou excluir um adicional do banco depois não muda as propostas). Sem arquivo, o banco começa com os
 * das planilhas da Regra 3 (Carrinhos Gourmet, Estações Gastronômicas e Ilhas).
 *
 * Um adicional pode trazer a conta inteira da planilha (os itens com o custo de cada um, a equipe, os outros valores
 * e os percentuais): aí o valor por convidado sai da conta, igual à planilha (`contaDoAdicional`), para o número de
 * convidados da proposta. Ou pode ter só o valor fechado por convidado (`porConvidado`), quando a planilha ainda não
 * foi carregada ou o adicional foi criado à mão. As Encomendas de Natal ficaram de fora, a pedido da dona.
 */
import { z } from 'zod';
import { fraseBrasileira } from './textos';
import { ADICIONAIS_DAS_PLANILHAS_LIDAS } from './adicionais-das-planilhas';

/** Os grupos das planilhas da Regra 3 (a dona organiza os adicionais por eles). */
export const GRUPOS_DE_ADICIONAIS = ['Estações Gastronômicas', 'Carrinhos Gourmet', 'Ilhas'] as const;

/**
 * O adicional com os textos no padrão brasileiro (pedido da dona de 26/10/2026): o nome, as categorias e os itens, a
 * equipe, os outros valores e as linhas do que inclui, com a primeira letra maiúscula e as outras minúsculas. A
 * descrição é texto livre e fica como está. Vale para o banco lido, para as cópias da proposta e para o que o editor guarda.
 */
export function comEscritaBrasileira(adicional: ServicoAdicional): ServicoAdicional {
  return {
    ...adicional,
    nome: fraseBrasileira(adicional.nome),
    inclui: adicional.inclui.map(fraseBrasileira),
    itens: adicional.itens.map((item) => ({ ...item, categoria: fraseBrasileira(item.categoria), nome: fraseBrasileira(item.nome) })),
    equipe: adicional.equipe.map((pessoa) => ({ ...pessoa, nome: fraseBrasileira(pessoa.nome) })),
    outros: adicional.outros.map((outro) => ({ ...outro, nome: fraseBrasileira(outro.nome) })),
  };
}

/** Como o grupo aparece na tela (pedido da dona de 05/10/2026): "Ilhas", o nome guardado no banco, é "Ilhas Gastronômicas". */
const ROTULOS_DOS_GRUPOS: Readonly<Record<string, string>> = { Ilhas: 'Ilhas Gastronômicas' };
export const rotuloDoGrupo = (grupo: string): string => ROTULOS_DOS_GRUPOS[grupo] ?? grupo;

/** Um item da planilha do adicional: o que entra, quanto por pessoa e quanto custa (para os `pax` da planilha). */
export const itemDoAdicionalSchema = z.object({
  categoria: z.string().default(''),
  nome: z.string().min(1),
  und: z.string().default('G'),
  /** Quanto por convidado (na unidade), como na planilha. */
  porPax: z.number().nonnegative(),
  pesoUnitario: z.number().nonnegative().default(0),
  /** Preço da embalagem (média), como na planilha. */
  precoUnitario: z.number().nonnegative().default(0),
  /** "Estimativa total" da planilha: o custo do item para os `pax` da planilha. */
  custo: z.number().nonnegative(),
});
export type ItemDoAdicional = z.infer<typeof itemDoAdicionalSchema>;

export const equipeDoAdicionalSchema = z.object({
  nome: z.string().min(1),
  quantidade: z.number().nonnegative(),
  diarias: z.number().nonnegative().default(1),
  valorDiaria: z.number().nonnegative(),
});

export const outroValorDoAdicionalSchema = z.object({
  nome: z.string().min(1),
  quantidade: z.number().nonnegative(),
  unitario: z.number().nonnegative(),
  /** true = o unitário é por convidado (louças, quebras, gelo, descartáveis, decoração); false = por evento (frete, extras). */
  porConvidado: z.boolean(),
  grupoResumo: z.enum(['cmv', 'loucas', 'frete', 'decoracao']).default('cmv'),
});

export const servicoAdicionalSchema = z.object({
  id: z.string().min(1),
  nome: z.string().min(1),
  /** O grupo do adicional ("Estações Gastronômicas", "Carrinhos Gourmet", "Ilhas"…); '' = sem grupo. */
  grupo: z.string().default(''),
  descricao: z.string().default(''),
  /** O que o serviço inclui, uma linha por item: usado quando o adicional não tem a conta da planilha (`itens`). */
  inclui: z.array(z.string()).default([]),
  /** Os convidados da planilha (a base dos custos dos itens). */
  pax: z.number().positive().default(100),
  itens: z.array(itemDoAdicionalSchema).default([]),
  equipe: z.array(equipeDoAdicionalSchema).default([]),
  outros: z.array(outroValorDoAdicionalSchema).default([]),
  margemPct: z.number().default(0),
  comissaoPct: z.number().default(0),
  impostoPct: z.number().default(0),
  /** Valor fechado por convidado (R$): vale quando o adicional não tem a conta da planilha. */
  porConvidado: z.number().nonnegative().optional(),
});
export type ServicoAdicional = z.infer<typeof servicoAdicionalSchema>;

export const bibliotecaDeAdicionaisSchema = z.object({
  adicionais: z.array(servicoAdicionalSchema),
});
export type BibliotecaDeAdicionais = z.infer<typeof bibliotecaDeAdicionaisSchema>;

/** O adicional tem a conta da planilha (itens, equipe ou outros valores) ou só o valor fechado. */
export const temConta = (adicional: ServicoAdicional): boolean => adicional.itens.length > 0 || adicional.equipe.length > 0 || adicional.outros.length > 0;

export interface ContaDoAdicional {
  /** Para quantos convidados a conta foi feita (os da proposta ou, sem eles, os `pax` da planilha). */
  convidados: number;
  alimentos: number;
  equipe: number;
  /** Outros valores por convidado (louças, quebras, gelo, descartáveis, decoração) e por evento (frete, extras). */
  outros: number;
  subtotal: number;
  comMargem: number;
  comComissao: number;
  total: number;
  porConvidado: number;
}

/**
 * A conta do adicional, como a planilha faz: os alimentos crescem com os convidados (o custo da planilha é para os
 * `pax` dela), a equipe é por evento, os outros valores são por convidado ou por evento; depois a margem, a comissão
 * e o imposto, cada um dividindo (preço = custo ÷ (1 − %)), e o total dividido pelos convidados. Sem a conta
 * (adicional de valor fechado), o valor por convidado é o guardado.
 */
export function contaDoAdicional(adicional: ServicoAdicional, convidadosDaProposta: number): ContaDoAdicional {
  const convidados = convidadosDaProposta > 0 ? convidadosDaProposta : adicional.pax;
  if (!temConta(adicional)) {
    const porConvidado = adicional.porConvidado ?? 0;
    const total = porConvidado * convidados;
    return { convidados, alimentos: 0, equipe: 0, outros: 0, subtotal: total, comMargem: total, comComissao: total, total, porConvidado };
  }
  const alimentos = adicional.itens.reduce((soma, item) => soma + item.custo, 0) * (convidados / adicional.pax);
  const equipe = adicional.equipe.reduce((soma, linha) => soma + linha.quantidade * linha.diarias * linha.valorDiaria, 0);
  const outros = adicional.outros.reduce((soma, linha) => soma + linha.quantidade * linha.unitario * (linha.porConvidado ? convidados : 1), 0);
  const subtotal = alimentos + equipe + outros;
  const dividir = (valor: number, pct: number) => (pct >= 100 ? valor : valor / (1 - pct / 100));
  const comMargem = dividir(subtotal, adicional.margemPct);
  const comComissao = dividir(comMargem, adicional.comissaoPct);
  const total = dividir(comComissao, adicional.impostoPct);
  return { convidados, alimentos, equipe, outros, subtotal, comMargem, comComissao, total, porConvidado: total / convidados };
}

/** O valor por convidado do adicional para a proposta (sem convidados, o da planilha). */
export const valorPorConvidado = (adicional: ServicoAdicional, convidados: number): number => contaDoAdicional(adicional, convidados).porConvidado;

/**
 * Os adicionais das planilhas da Regra 3, todos com a conta da planilha: Estações e Carrinhos (dos CSVs) e Ilhas (dos
 * PDFs, lidos em 06/10/2026), nessa ordem de grupo.
 */
export const ADICIONAIS_DAS_PLANILHAS: readonly ServicoAdicional[] = [
  ...ADICIONAIS_DAS_PLANILHAS_LIDAS.filter((adicional) => adicional.grupo === 'Estações Gastronômicas'),
  ...ADICIONAIS_DAS_PLANILHAS_LIDAS.filter((adicional) => adicional.grupo === 'Carrinhos Gourmet'),
  ...ADICIONAIS_DAS_PLANILHAS_LIDAS.filter((adicional) => adicional.grupo === 'Ilhas'),
].map(comEscritaBrasileira);

/** O banco de quem ainda não mexeu nele: os das planilhas. */
export const BIBLIOTECA_DE_ADICIONAIS_INICIAL: BibliotecaDeAdicionais = { adicionais: [...ADICIONAIS_DAS_PLANILHAS] };
