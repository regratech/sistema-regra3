import { formatarReais, lerNumero, numeroBR } from '@/encomendas/dominio/dinheiro';
import type { SituacaoDoEstoque, SituacaoDoPreco } from '@/encomendas/dominio/insumos';
import { emFrase } from '@/encomendas/dominio/titulo';
import { quantidadeComUnidade } from '../estoque/estoque-regras';

// As regras e os textos da tela de Insumos que não são componentes: os de adm/insumos.tsx, adm/formulario-insumo.tsx e
// adm/janela-do-insumo.tsx da origem.

/** Quantos itens a lista desenha de cada vez: com quase dois mil insumos, a tela nunca monta todos. */
export const ITENS_POR_PAGINA = 50;
/** O aviso fixo da tela: o sistema só traz uma base de preços. */
export const AVISO_DOS_PRECOS = 'Os preços são uma base. Ajuste o valor de cada insumo conforme a sua região.';
/** O aviso de quando a referência passou de 30 dias (texto da dona). */
export const AVISO_DA_REFERENCIA_ANTIGA = 'Referência com mais de 30 dias. Confira os valores da sua região.';
/** O OK do aviso esconde o cartão até fechar a aba do navegador. */
export const CHAVE_DO_AVISO_FECHADO = 'encomendas:aviso-dos-precos-fechado';

export const SITUACOES: readonly SituacaoDoEstoque[] = ['Normal', 'Baixo', 'Zerado'];
export const PRECOS: readonly SituacaoDoPreco[] = ['sem', 'base', 'ajustado'];

/** O preço da pesquisa de mercado é uma estimativa: a tela o chama de "Preço de Referência", nunca de preço garantido. */
export const ROTULO_DO_PRECO: Record<SituacaoDoPreco, string> = { sem: 'Sem preço', base: 'Preço de referência', ajustado: 'Preço ajustado' };

/** O nome da categoria como a tela mostra: "HORTIFRUTI" → "Hortifruti"; sem nome → "Sem Categoria". */
export const rotuloDaCategoria = (nome: string | undefined) => ((nome ?? '').trim() ? emFrase((nome ?? '').trim().toLocaleLowerCase('pt-BR')) : 'Sem categoria');

/** O preço num campo: "6,98"; valores muito pequenos (preço por grama) aparecem com as casas que têm. */
export const textoDoPreco = (valor: number): string => (valor > 0 && valor < 0.1 ? numeroBR(valor, 5, 2) : numeroBR(valor, 2, 2));
export const reais = (valor: number): string => (valor > 0 && valor < 0.1 ? `R$ ${numeroBR(valor, 5, 2)}` : formatarReais(valor));

/** "2026-10-13" → "13/10/2026"; outro formato aparece como veio. */
export const dataBR = (data: string) => {
  const partes = /^(\d{4})-(\d{2})-(\d{2})/.exec(data);
  return partes ? `${partes[3]}/${partes[2]}/${partes[1]}` : data;
};

/** O preço digitado: aceita "6,98", "6.98", "R$ 6,98" e "1.234,56"; `null` quando não é um número. */
export const lerPreco = (texto: string): number | null =>
  lerNumero(
    texto
      .replace(/^\s*R\$\s*/i, '')
      .replace(/\.(?=\d{3}(\D|$))/g, '')
      .trim(),
  );

/** Campo opcional: vazio não é guardado; texto que não é número vira `NaN` (as regras recusam). */
export const opcional = (texto: string) => (texto.trim() === '' ? undefined : (lerNumero(texto) ?? Number.NaN));

/** A frase que confirma o aviso: "Você será avisada quando restarem 2 kg." */
export const fraseDoAviso = (quantidade: number, unidade: string) => `Você será avisada quando restarem ${quantidadeComUnidade(quantidade, unidade)}.`;

/** O saldo como a contagem mostra: "—" quando o insumo nunca foi informado (sem movimentação e com saldo 0). */
export const saldoDaContagem = (i: { saldo: number; unidade: string; ultimaMovimentacaoEm?: string }) =>
  i.ultimaMovimentacaoEm === undefined && i.saldo === 0 ? '—' : quantidadeComUnidade(i.saldo, i.unidade);
