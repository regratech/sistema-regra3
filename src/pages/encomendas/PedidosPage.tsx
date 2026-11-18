import { ListaDePedidos } from '@/encomendas/telas/pedidos/lista-de-pedidos';

/** `/encomendas/pedidos`: a lista de pedidos da loja (o título da tela vem do cabeçalho do Regra+). */
export default function PedidosPage() {
  return (
    <div className="max-w-7xl px-4 py-4 md:px-8 md:py-6 animate-fade-in">
      <ListaDePedidos />
    </div>
  );
}
