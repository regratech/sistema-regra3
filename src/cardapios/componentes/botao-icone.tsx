import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export interface BotaoIconeProps {
  /** Nome da ação (leitores de tela e dica ao passar o mouse). */
  rotulo: string;
  onClick: () => void;
  children: ReactNode;
  desabilitado?: boolean;
  /** Ocupa o lugar sem aparecer (mantém as colunas alinhadas). */
  oculto?: boolean;
  expandido?: boolean;
  className?: string;
}

/** Botão só com ícone (subir, trocar, excluir...). */
export function BotaoIcone({ rotulo, onClick, children, desabilitado, oculto, expandido, className }: BotaoIconeProps) {
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label={rotulo}
      title={rotulo}
      aria-expanded={expandido}
      aria-hidden={oculto || undefined}
      tabIndex={oculto ? -1 : undefined}
      disabled={desabilitado}
      onClick={onClick}
      className={cn('text-fraca', oculto && 'invisible', className)}
    >
      {children}
    </Button>
  );
}
