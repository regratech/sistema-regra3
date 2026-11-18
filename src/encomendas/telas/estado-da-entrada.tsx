// Os estados da entrada nas Encomendas (carregando, sem vínculo, bloqueado, falha),
// iguais para a tela Início e para qualquer outra rota da aba.
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ErroDasEncomendas, MENSAGEM_PADRAO } from '@/encomendas/dados/api';

export function CarregandoAEntrada() {
  return (
    <div className="max-w-7xl px-4 py-4 md:px-8 md:py-6">
      <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" aria-label="Carregando" />
    </div>
  );
}

export function ErroDaEntrada({ erro, aoTentarDeNovo }: { erro: unknown; aoTentarDeNovo: () => void }) {
  // sem loja ligada, tentar de novo não resolve: quem liga é a Regra 3 (pedido da dona, 17/11/2026)
  const semVinculo = erro instanceof ErroDasEncomendas && erro.motivo === 'sem-vinculo';
  return (
    <div className="max-w-7xl px-4 py-4 md:px-8 md:py-6 animate-fade-in">
      <section className="glass-strong rounded-2xl p-6 md:p-8 shadow-sm space-y-4">
        <p className="text-sm text-foreground">{(erro as Error | null)?.message || MENSAGEM_PADRAO}</p>
        {!semVinculo && <Button variant="outline" onClick={aoTentarDeNovo}>Tentar de novo</Button>}
      </section>
    </div>
  );
}
