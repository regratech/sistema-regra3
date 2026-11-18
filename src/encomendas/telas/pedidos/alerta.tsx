import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/** O aviso de erro dentro da tela ou da janela (o que não deu certo, sem fechar nada). */
export function Alerta({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div role="alert" className={cn('mb-4 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive', className)}>
      {children}
    </div>
  );
}
