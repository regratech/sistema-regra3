import { ListaDeEmbalagens } from '@/encomendas/telas/embalagens/lista-de-embalagens';

/** `/encomendas/embalagens`: as embalagens da loja (o título da tela vem do cabeçalho do Regra+). */
export default function EmbalagensPage() {
  return (
    <div className="max-w-7xl px-4 py-4 md:px-8 md:py-6 animate-fade-in">
      <ListaDeEmbalagens />
    </div>
  );
}
