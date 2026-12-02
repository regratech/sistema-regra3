import { ListaDePreparos } from '@/encomendas/telas/preparos/lista-de-preparos';

/** `/encomendas/preparos`: os preparos prontos da loja (o título da tela vem do cabeçalho do Regra+). */
export default function PreparosPage() {
  return (
    <div className="max-w-7xl px-4 py-4 md:px-8 md:py-6 animate-fade-in">
      <ListaDePreparos />
    </div>
  );
}
