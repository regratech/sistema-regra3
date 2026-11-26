import { Check, ShoppingCart } from 'lucide-react';
import type { ReactNode } from 'react';
import type { EstadoDoIngrediente } from '@/encomendas/dominio/compras';
import { emFrase } from '@/encomendas/dominio/titulo';
import { cn } from '@/lib/utils';

// Os componentes que a Ordem de produção usa nas duas visões; as regras e os textos estão em ordem-regras.ts.

const SELO: Record<EstadoDoIngrediente, string> = {
  Disponível: 'bg-muted text-muted-foreground',
  Falta: 'bg-destructive/10 text-destructive',
  'Na lista de compras': 'bg-accent text-accent-foreground',
  Comprado: 'bg-success/10 text-success',
};

export function SeloDoIngrediente({ estado }: { estado: EstadoDoIngrediente }) {
  return (
    <span className={cn('mt-1 inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold', SELO[estado])}>
      {estado === 'Na lista de compras' && <ShoppingCart className="h-3 w-3" aria-hidden />}
      {estado === 'Comprado' && <Check className="h-3 w-3" aria-hidden />}
      {emFrase(estado)}
    </span>
  );
}

/** O aviso sem destaque de erro ("Sem receita: fica fora da lista de compras."). */
export function AvisoDeProducao({ children }: { children: ReactNode }) {
  return <p className="mb-2 rounded-lg border border-border bg-muted px-3 py-2 text-sm text-muted-foreground">{children}</p>;
}
