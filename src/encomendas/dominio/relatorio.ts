import { dataLocal } from './agenda';
import { arredondar } from './dinheiro';
import { FORMAS_DE_PAGAMENTO, nomeDaForma, type FormaDePagamentoId } from './pagamentos';
import { SITUACOES_DO_PAGAMENTO, type Pedido, type SituacaoDoPagamento } from './pedidos';

export interface VendaDoProduto {
  produtoId: string;
  nome: string;
  unidades: number;
  pessoas: number;
  /** Só quando o produto teve itens por peso (26/11/2026): o peso vendido, em gramas (esses itens não somam em `unidades`). */
  gramas?: number;
  valor: number;
}

export interface RelatorioDeVendas {
  pedidos: number;
  totalVendido: number;
  totalConfirmado: number;
  ticketMedio: number;
  /** Do que mais vendeu (valor) para o que menos. */
  porProduto: VendaDoProduto[];
  /** As quatro situações, na ordem delas. */
  porSituacao: { situacao: SituacaoDoPagamento; pedidos: number; valor: number }[];
  /** Por forma de pagamento: as formas ligadas sempre (PIX e "A combinar"), as outras só se tiverem pedido. */
  porForma: { forma: FormaDePagamentoId; nome: string; pedidos: number; valor: number }[];
}

/** O nome do grupo no relatório: o mesmo nome da forma em todo o app ("A combinar (WhatsApp)", "PIX"). */
export const nomeDoGrupoDaForma = (forma: FormaDePagamentoId) => nomeDaForma(forma);

/** Vendas dos pedidos fora da lixeira, não cancelados e que não são de teste, criados entre `de` e `ate` ('AAAA-MM-DD', inclusive), pelo dia local da criação. */
export function relatorio(pedidos: readonly Pedido[], de: string, ate: string): RelatorioDeVendas {
  const doPeriodo = pedidos.filter((p) => {
    // os pedidos de teste (12/11/2026) ficam fora dos totais
    if (p.excluidoEm || p.cancelamento || p.teste) return false;
    const dia = dataLocal(new Date(p.criadoEm));
    return dia >= de && dia <= ate;
  });
  const totalVendido = arredondar(doPeriodo.reduce((s, p) => s + p.total, 0));
  const totalConfirmado = arredondar(doPeriodo.filter((p) => p.situacaoDoPagamento === 'Confirmado').reduce((s, p) => s + p.total, 0));

  const porProduto = new Map<string, VendaDoProduto>();
  for (const i of doPeriodo.flatMap((p) => p.itens)) {
    const v = porProduto.get(i.produtoId) ?? { produtoId: i.produtoId, nome: i.nome, unidades: 0, pessoas: 0, valor: 0 };
    if (i.modo === 'pessoas') v.pessoas += i.quantidade;
    else if (i.pesoEscolhido) v.gramas = (v.gramas ?? 0) + i.quantidade * i.pesoEscolhido;
    else v.unidades += i.quantidade;
    v.valor = arredondar(v.valor + i.valor);
    porProduto.set(i.produtoId, v);
  }

  return {
    pedidos: doPeriodo.length,
    totalVendido,
    totalConfirmado,
    ticketMedio: doPeriodo.length ? arredondar(totalVendido / doPeriodo.length) : 0,
    porProduto: [...porProduto.values()].sort((a, b) => b.valor - a.valor || a.nome.localeCompare(b.nome, 'pt-BR')),
    porSituacao: SITUACOES_DO_PAGAMENTO.map((situacao) => {
      const daSituacao = doPeriodo.filter((p) => p.situacaoDoPagamento === situacao);
      return { situacao, pedidos: daSituacao.length, valor: arredondar(daSituacao.reduce((s, p) => s + p.total, 0)) };
    }),
    porForma: FORMAS_DE_PAGAMENTO.filter((f) => f.ativa || doPeriodo.some((p) => p.formaDePagamento === f.id)).map((f) => {
      const daForma = doPeriodo.filter((p) => p.formaDePagamento === f.id);
      return { forma: f.id, nome: nomeDoGrupoDaForma(f.id), pedidos: daForma.length, valor: arredondar(daForma.reduce((s, p) => s + p.total, 0)) };
    }),
  };
}

/** O primeiro e o último dia do mês de `agora` ('AAAA-MM-DD'). */
export function mesDe(agora: Date): { de: string; ate: string } {
  return { de: dataLocal(new Date(agora.getFullYear(), agora.getMonth(), 1)), ate: dataLocal(new Date(agora.getFullYear(), agora.getMonth() + 1, 0)) };
}
