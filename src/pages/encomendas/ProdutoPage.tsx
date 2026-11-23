import { ProdutoAdm } from '@/encomendas/telas/produtos/produto-adm';

/** `/encomendas/produtos/:id`: o produto da loja, em tabela (o título da tela vem do cabeçalho do Regra+). */
export default function ProdutoPage() {
  return (
    <div className="max-w-7xl px-4 py-4 md:px-8 md:py-6 animate-fade-in">
      <ProdutoAdm />
    </div>
  );
}
