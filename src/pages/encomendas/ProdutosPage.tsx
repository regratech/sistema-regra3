import { ListaDeProdutos } from '@/encomendas/telas/produtos/lista-de-produtos';

/** `/encomendas/produtos`: os produtos da loja (o título da tela vem do cabeçalho do Regra+). */
export default function ProdutosPage() {
  return (
    <div className="max-w-7xl px-4 py-4 md:px-8 md:py-6 animate-fade-in">
      <ListaDeProdutos />
    </div>
  );
}
