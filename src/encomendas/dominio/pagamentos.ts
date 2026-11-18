import { formatarReais } from './dinheiro';

export type FormaDePagamentoId = 'pix' | 'a-combinar' | 'cartao-credito' | 'cartao-debito' | 'transferencia';

export interface FormaDePagamento {
  id: FormaDePagamentoId;
  nome: string;
  ativa: boolean;
}

// REGRA PENDENTE: quais formas de pagamento ligar além do PIX e com qual gateway.
export const FORMAS_DE_PAGAMENTO: readonly FormaDePagamento[] = [
  { id: 'pix', nome: 'PIX', ativa: true },
  // "Outras formas de pagamento" no Finalizar (só com o WhatsApp em Configurações): combina-se na conversa; nunca marca como pago.
  { id: 'a-combinar', nome: 'A combinar (WhatsApp)', ativa: true },
  { id: 'cartao-credito', nome: 'Cartão de crédito', ativa: false },
  { id: 'cartao-debito', nome: 'Cartão de débito', ativa: false },
  { id: 'transferencia', nome: 'Transferência', ativa: false },
];

export function nomeDaForma(id: FormaDePagamentoId): string {
  return FORMAS_DE_PAGAMENTO.find((f) => f.id === id)?.nome ?? id;
}

export function mensagemOutraForma(numeroPedido: string, total: number): string {
  const pedido = numeroPedido ? ` ${numeroPedido}` : '';
  return `Olá. Gostaria de finalizar minha encomenda${pedido}, no valor de ${formatarReais(total)}, com outra forma de pagamento.`;
}

export function linkDoWhatsApp(numero: string, mensagem: string): string | null {
  const d = numero.replace(/\D/g, '');
  let completo: string | null = null;
  if (d.length === 10 || d.length === 11) completo = `55${d}`;
  else if ((d.length === 12 || d.length === 13) && d.startsWith('55')) completo = d;
  if (!completo) return null;
  return `https://wa.me/${completo}?text=${encodeURIComponent(mensagem)}`;
}
