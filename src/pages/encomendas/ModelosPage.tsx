import { ModelosFestaSalva } from '@/encomendas/telas/modelos/modelos-festa-salva';

/** `/encomendas/modelos`: os produtos e as receitas do Festa salva para copiar (o título da tela vem do cabeçalho do Regra+). */
export default function ModelosPage() {
  return (
    <div className="max-w-7xl px-4 py-4 md:px-8 md:py-6 animate-fade-in">
      <ModelosFestaSalva />
    </div>
  );
}
