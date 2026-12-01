import { CookingPot, Loader2 } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { usePreparos } from '@/encomendas/dados/consultas-da-producao';
import { emFrase } from '@/encomendas/dominio/titulo';
import { cn } from '@/lib/utils';
import { ESCALAS } from './receitas-regras';

const SOBRETITULO = 'text-[11px] font-semibold uppercase tracking-wide text-muted-foreground';

/**
 * "Ver preparo pronto" (proposta 13c, 10/11/2026): a receita que guarda um preparo pronto no Estoque leva a ele (com
 * vários, um por preparo, com o nome).
 */
export function VerPreparoPronto({ receitaId }: { receitaId: string }) {
  const preparos = usePreparos();
  const daReceita = (preparos.data ?? []).filter((p) => p.receitaId === receitaId);
  return daReceita.map((p) => (
    <Button key={p.id} asChild variant="outline" size="sm">
      <Link to={`/encomendas/preparos?preparo=${encodeURIComponent(p.id)}`}>
        <CookingPot aria-hidden />
        {daReceita.length === 1 ? 'Ver preparo pronto' : `Ver preparo pronto: ${emFrase(p.nome)}`}
      </Link>
    </Button>
  ));
}

/** A escala da receita (½×, 1×, 2×, 3×): só a vista; multiplica quantidades e custos, nunca os preços. */
export function SeletorDeEscala({ escala, aoMudar }: { escala: number; aoMudar: (escala: number) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <span className={SOBRETITULO} id="rotulo-escala">
        Escala
      </span>
      <div role="group" aria-labelledby="rotulo-escala" className="inline-flex rounded-full border border-border bg-card p-0.5 shadow-sm">
        {ESCALAS.map((e) => (
          <button
            key={e.valor}
            type="button"
            aria-pressed={escala === e.valor}
            onClick={() => aoMudar(e.valor)}
            className={cn(
              'min-w-[2.75rem] rounded-full px-3 py-1 text-[13px] tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              escala === e.valor ? 'bg-accent font-semibold text-accent-foreground' : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {e.rotulo}
          </button>
        ))}
      </div>
      <p className="text-[12.5px] text-muted-foreground">Multiplica quantidades e custos para produzir mais. Não muda preços.</p>
    </div>
  );
}

/** Um número em destaque no topo da receita (rótulo pequeno em cima, valor embaixo). */
export function Numero({ rotulo, destaque, className, children }: { rotulo: string; destaque?: boolean; className?: string; children: ReactNode }) {
  return (
    <div className={cn('min-w-0 px-4 py-4 text-center sm:py-5', className)}>
      <p className={SOBRETITULO}>{rotulo}</p>
      <p className={cn('mt-1.5 whitespace-nowrap font-semibold leading-none tabular-nums', destaque ? 'text-[26px] text-foreground sm:text-[28px]' : 'text-[18px] sm:text-[22px]')}>
        {children}
      </p>
    </div>
  );
}

/** O giro de "carregando" da página da receita. */
export function Carregando() {
  return <Loader2 className="mt-8 h-5 w-5 animate-spin text-muted-foreground" aria-label="Carregando" />;
}
