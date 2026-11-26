import type { GrupoResumo, Percentuais } from '../modelo';
import { somar } from '../numeros';
import type { ResultadoOutroCusto } from './custos';

export type ChaveResumo = 'alimentosBebidas' | 'equipe' | 'loucasQuebras' | 'frete' | 'decoracao' | 'outros';

/** Nomes das linhas do Resumo (seção 8, passo 4). */
export const ROTULOS_DO_RESUMO: Record<ChaveResumo, string> = {
  alimentosBebidas: 'Alimentos e bebidas',
  equipe: 'Equipe',
  loucasQuebras: 'Louças, materiais e quebras',
  frete: 'Frete',
  decoracao: 'Decoração',
  outros: 'Outros',
};

/** Linha do Resumo em que entra cada grupo dos outros custos. */
export const LINHA_DO_GRUPO: Record<GrupoResumo, ChaveResumo> = {
  cmv: 'alimentosBebidas',
  loucasQuebras: 'loucasQuebras',
  frete: 'frete',
  decoracao: 'decoracao',
  outros: 'outros',
};

export interface LinhaResumo {
  chave: ChaveResumo;
  rotulo: string;
  valor: number;
  porConvidado: number;
  /** Percentual sobre o preço com margem, como na planilha. */
  percentual: number;
}

export interface ResultadoResumo {
  linhas: LinhaResumo[];
  /** Alimentos e bebidas + gelo + descartáveis. */
  cmv: number;
  equipe: number;
  loucasQuebras: number;
  frete: number;
  decoracao: number;
  outros: number;
  /** Custo total. */
  subtotal: number;
  margemPct: number;
  comissaoPct: number;
  impostoPct: number;
  comMargem: number;
  lucro: number;
  /** Preço exibido, sem encargos fiscais. */
  preco: number;
  /** Encargos fiscais, somados à parte. */
  encargos: number;
  precoComEncargos: number;
  porConvidado: number;
  abaixoDoCusto: boolean;
}

export interface EntradaResumo {
  /** Custo das partes que não são adicionais. */
  custoSecoes: number;
  equipe: number;
  outros: readonly ResultadoOutroCusto[];
  percentuais: Percentuais;
  convidados: number;
}

/** Resumo e preço (seção 6.4 do design). */
export function calcularResumo(entrada: EntradaResumo): ResultadoResumo {
  const doGrupo = (grupo: GrupoResumo) => somar(entrada.outros.filter((o) => o.grupoResumo === grupo).map((o) => o.total));
  const cmv = entrada.custoSecoes + doGrupo('cmv');
  const loucasQuebras = doGrupo('loucasQuebras');
  const frete = doGrupo('frete');
  const decoracao = doGrupo('decoracao');
  const outros = doGrupo('outros');
  const equipe = entrada.equipe;
  const subtotal = cmv + loucasQuebras + equipe + frete + decoracao + outros;

  const { margemPct, comissaoPct, impostoPct } = entrada.percentuais;
  const comMargem = subtotal / (1 - margemPct / 100);
  const preco = comMargem / (1 - comissaoPct / 100);
  const encargos = preco * (impostoPct / 100);
  const porConvidado = (valor: number) => (entrada.convidados > 0 ? valor / entrada.convidados : 0);
  const linha = (chave: ChaveResumo, valor: number): LinhaResumo => ({
    chave,
    rotulo: ROTULOS_DO_RESUMO[chave],
    valor,
    porConvidado: porConvidado(valor),
    percentual: comMargem !== 0 ? (valor * 100) / comMargem : 0,
  });

  return {
    linhas: [
      linha('alimentosBebidas', cmv),
      linha('equipe', equipe),
      linha('loucasQuebras', loucasQuebras),
      linha('frete', frete),
      linha('decoracao', decoracao),
      linha('outros', outros),
    ],
    cmv,
    equipe,
    loucasQuebras,
    frete,
    decoracao,
    outros,
    subtotal,
    margemPct,
    comissaoPct,
    impostoPct,
    comMargem,
    lucro: comMargem - subtotal,
    preco,
    encargos,
    precoComEncargos: preco + encargos,
    porConvidado: porConvidado(preco),
    abaixoDoCusto: margemPct < 0,
  };
}

/** Margem (%) que leva ao preço digitado (sem encargos). null sem custo ou com preço não positivo. */
export function margemParaPreco(subtotal: number, preco: number, comissaoPct: number): number | null {
  if (subtotal <= 0 || preco <= 0) return null;
  return (1 - subtotal / (preco * (1 - comissaoPct / 100))) * 100;
}

export interface ResultadoAdicional {
  secaoId: string;
  titulo: string;
  custo: number;
  preco: number;
  porConvidado: number;
  encargos: number;
}

/** Parte marcada como adicional: só o custo dos próprios itens, com margem e comissão. */
export function calcularAdicional(
  secao: { id: string; titulo: string; custo: number },
  percentuais: Percentuais,
  convidados: number,
): ResultadoAdicional {
  const preco = secao.custo / (1 - percentuais.margemPct / 100) / (1 - percentuais.comissaoPct / 100);
  return {
    secaoId: secao.id,
    titulo: secao.titulo,
    custo: secao.custo,
    preco,
    porConvidado: convidados > 0 ? preco / convidados : 0,
    encargos: preco * (percentuais.impostoPct / 100),
  };
}
