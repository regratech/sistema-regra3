import { ListaDeCompras } from '@/encomendas/telas/compras/lista-de-compras';

/** `/encomendas/compras`: a lista de compras da loja (o título da tela vem do cabeçalho do Regra+). */
export default function ComprasPage() {
  return (
    <div className="max-w-7xl px-4 py-4 md:px-8 md:py-6 animate-fade-in">
      <ListaDeCompras />
    </div>
  );
}
