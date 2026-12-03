import { Relatorio } from '@/encomendas/telas/relatorio/relatorio';

/** `/encomendas/relatorio`: as vendas da loja num período (o título da tela vem do cabeçalho do Regra+). */
export default function RelatorioPage() {
  return (
    <div className="max-w-7xl px-4 py-4 md:px-8 md:py-6 animate-fade-in">
      <Relatorio />
    </div>
  );
}
