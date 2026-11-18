/**
 * Como o pedido é recebido (entrega ou retirada) e as datas que pedidos antigos ainda guardam.
 * A Agenda saiu (pedido de 07/10/2026): o cliente não escolhe mais data nem horário, e não há prazo nem limite.
 * Pedidos antigos com data/horário continuam mostrando o que guardaram. O endereço de retirada fica em Configurações.
 */

export type TipoDeEntrega = 'entrega' | 'retirada';
export const NOME_DO_TIPO: Record<TipoDeEntrega, string> = { entrega: 'Entrega', retirada: 'Retirada' };

/** Como o cliente recebe a encomenda (pedidos antigos não têm). */
export interface EntregaDoPedido {
  tipo: TipoDeEntrega;
  /** Só em pedidos antigos, da época da Agenda. */
  data?: string;
  /** Só em pedidos antigos, da época da Agenda. */
  horario?: string;
  /** Na retirada: cópia do endereço de retirada da hora do pedido (pedidos antigos não têm). */
  enderecoRetirada?: string;
}

const doisDigitos = (n: number) => String(n).padStart(2, '0');

/** A data local de `agora`, 'AAAA-MM-DD'. */
export function dataLocal(agora: Date): string {
  return `${agora.getFullYear()}-${doisDigitos(agora.getMonth() + 1)}-${doisDigitos(agora.getDate())}`;
}

const DIAS_DA_SEMANA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

/** 'AAAA-MM-DD' → "qui, 24/12". */
export function formatarDataCurta(data: string): string {
  const [ano, mes, dia] = data.split('-').map(Number);
  const d = new Date(ano, mes - 1, dia);
  return `${DIAS_DA_SEMANA[d.getDay()]}, ${doisDigitos(dia)}/${doisDigitos(mes)}`;
}

/** "Entrega · qui, 24/12 · 10:00–12:00": a data e o horário só aparecem se o pedido (antigo) os tiver. */
export function rotuloDaEntrega(e: EntregaDoPedido): string {
  return [NOME_DO_TIPO[e.tipo], e.data && formatarDataCurta(e.data), e.horario].filter(Boolean).join(' · ');
}
