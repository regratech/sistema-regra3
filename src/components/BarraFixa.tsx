import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/**
 * Faixa que gruda no topo ao rolar: título da tela, filtros e ações.
 *
 * `top-14` porque as duas barras do app são fixas e têm essa altura — o TopBar
 * no desktop e a barra da marca no celular. As margens negativas fazem o fundo
 * sangrar até a borda da tela, já que a página tem padding lateral.
 *
 * Cuidado: `position: sticky` para de funcionar se qualquer ancestral tiver
 * `transform`. Por isso a tela que usa esta faixa não pode ter `animate-fade-in`
 * no wrapper de fora — a animação precisa ficar no conteúdo, abaixo dela.
 */
export default function BarraFixa({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'sticky top-14 z-20 -mx-4 mb-6 border-b border-border bg-background/95 lg:top-11',
        'px-4 pb-3 pt-4 backdrop-blur md:-mx-8 md:px-8 md:pt-6',
        className
      )}
    >
      {children}
    </div>
  );
}
