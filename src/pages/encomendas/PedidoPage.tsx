import { DetalheDoPedido } from '@/encomendas/telas/pedido/detalhe-do-pedido';

/** `/encomendas/pedidos/:id`: o pedido da loja (o título da tela vem do cabeçalho do Regra+). */
export default function PedidoPage() {
  return (
    <div className="max-w-7xl px-4 py-4 md:px-8 md:py-6 animate-fade-in">
      <DetalheDoPedido />
    </div>
  );
}
