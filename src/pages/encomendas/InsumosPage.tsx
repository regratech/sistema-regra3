import { ListaDeInsumos } from '@/encomendas/telas/insumos/lista-de-insumos';

/** `/encomendas/insumos`: os insumos da loja (o título da tela vem do cabeçalho do Regra+). */
export default function InsumosPage() {
  return (
    <div className="max-w-7xl px-4 py-4 md:px-8 md:py-6 animate-fade-in">
      <ListaDeInsumos />
    </div>
  );
}
