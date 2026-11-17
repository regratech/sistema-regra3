import { ExternalLink, Loader2, ShoppingBag } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ErroDasEncomendas, MENSAGEM_PADRAO, useEntradaNasEncomendas } from '@/encomendas/dados/api';

const ENDERECO_DO_ADM = 'https://menu.festasalva.com.br/adm';

export default function EncomendasPage() {
  const { data, error, isLoading, refetch } = useEntradaNasEncomendas();

  if (isLoading) {
    return (
      <div className="max-w-7xl px-4 py-4 md:px-8 md:py-6">
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" aria-label="Carregando" />
      </div>
    );
  }

  if (error || !data) {
    // sem loja ligada, tentar de novo não resolve: quem liga é a Regra 3 (pedido da dona, 17/11/2026)
    const semVinculo = error instanceof ErroDasEncomendas && error.motivo === 'sem-vinculo';
    return (
      <div className="max-w-7xl px-4 py-4 md:px-8 md:py-6 animate-fade-in">
        <section className="glass-strong rounded-2xl p-6 md:p-8 shadow-sm space-y-4">
          <p className="text-sm text-foreground">{(error as Error | null)?.message || MENSAGEM_PADRAO}</p>
          {!semVinculo && <Button variant="outline" onClick={() => refetch()}>Tentar de novo</Button>}
        </section>
      </div>
    );
  }

  return (
    <div className="max-w-7xl px-4 py-4 md:px-8 md:py-6 animate-fade-in">
      <section className="glass-strong rounded-2xl p-6 md:p-8 shadow-sm space-y-4">
        <h2 className="flex items-center gap-2 text-lg font-semibold text-foreground">
          <ShoppingBag className="h-5 w-5" /> {data.loja.nome}
        </h2>
        <p className="text-sm text-muted-foreground">Vitrine: {data.loja.endereco}</p>
        <p className="text-sm text-foreground">
          As telas das Encomendas vão chegar aqui aos poucos. Enquanto isso, continue usando o endereço de sempre.
        </p>
        <Button asChild>
          <a href={ENDERECO_DO_ADM} target="_blank" rel="noopener noreferrer" className="gap-1.5">
            Abrir as Encomendas <ExternalLink className="h-4 w-4" />
          </a>
        </Button>
      </section>
    </div>
  );
}
