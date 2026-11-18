import { ListaDeAvaliacoes } from '@/encomendas/telas/avaliacoes/lista-de-avaliacoes';

/** `/encomendas/avaliacoes`: as avaliações da loja (o título da tela vem do cabeçalho do Regra+). */
export default function AvaliacoesPage() {
  return (
    <div className="max-w-7xl px-4 py-4 md:px-8 md:py-6 animate-fade-in">
      <ListaDeAvaliacoes />
    </div>
  );
}
