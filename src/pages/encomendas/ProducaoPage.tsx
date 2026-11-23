import { OrdemDeProducao } from '@/encomendas/telas/producao/ordem-de-producao';

/** `/encomendas/producao`: a ordem de produção da loja (o título da tela vem do cabeçalho do Regra+). */
export default function ProducaoPage() {
  return (
    <div className="max-w-7xl px-4 py-4 md:px-8 md:py-6 animate-fade-in">
      <OrdemDeProducao />
    </div>
  );
}
