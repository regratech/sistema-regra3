/**
 * O Inventário na tela (pedido da dona de 03/11/2026): a contagem do estoque digitada na lista de insumos. Cada insumo
 * contado vira um "ajuste" que leva o saldo à quantidade contada (o saldo nunca é gravado direto: só por movimentação),
 * como a aba Estoque da planilha (`importacao-estoque.ts`), com o motivo "Inventário" e o nome de quem entrou. O id do
 * inventário é sorteado pela tela ao abrir: salvar de novo (clique duplo, rede lenta) dá as mesmas chaves e não lança
 * outra vez.
 */
import type { NovaMovimentacao } from '@/encomendas/dominio/estoque';
import type { Unidade } from '@/encomendas/dominio/insumos';

export const MOTIVO_DO_INVENTARIO = 'Inventário';
/** A origem das movimentações lançadas pelo Inventário. */
export const ORIGEM_DO_INVENTARIO = 'inventario';

/** Um insumo contado: a quantidade (zero ou mais) na unidade digitada. */
export interface LinhaDoInventario {
  insumoId: string;
  contado: number;
  unidade: Unidade;
}

/** A chave do lançamento de um insumo: o mesmo inventário e o mesmo insumo dão sempre a mesma chave. */
export const chaveDaLinhaDoInventario = (inventarioId: string, insumoId: string) => `inventario:${inventarioId}:${insumoId}`;

/** O lançamento de uma linha: um ajuste até o contado (quem lança calcula a diferença pelo saldo de agora). */
export const movimentacaoDoInventario = (inventarioId: string, l: LinhaDoInventario, responsavel: string): NovaMovimentacao => ({
  alvo: 'insumo',
  alvoId: l.insumoId,
  tipo: 'ajuste',
  quantidade: l.contado,
  unidade: l.unidade,
  saldoContado: l.contado,
  motivo: MOTIVO_DO_INVENTARIO,
  origem: ORIGEM_DO_INVENTARIO,
  chaveDaOperacao: chaveDaLinhaDoInventario(inventarioId, l.insumoId),
  responsavel,
});
