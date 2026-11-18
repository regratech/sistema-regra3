import { QuadroDeEntregas } from '@/encomendas/telas/entregas/quadro-de-entregas';

/** `/encomendas/entregas`: o quadro de entregas da loja (o título da tela vem do cabeçalho do Regra+). */
export default function EntregasPage() {
  return (
    <div className="max-w-7xl px-4 py-4 md:px-8 md:py-6 animate-fade-in">
      <QuadroDeEntregas />
    </div>
  );
}
