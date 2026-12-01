import type { ReactNode } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';

/**
 * A janela dos formulários de Insumos (Novo insumo, Inventário): uma rolagem só (a da janela), com o título sempre à
 * vista. O DialogContent do Regra+ tem `p-4 sm:p-6`: aqui o espaço é zerado nos dois tamanhos (`sm:p-0`) e as margens do
 * cabeçalho também, para o título e o rodapé fixo (o `RodapeDaJanela` tem `-mx-6` dentro do formulário de `px-6`) irem de
 * borda a borda e nada rolar para o lado.
 */
export function JanelaDeFormulario({ titulo, aoFechar, larga, children }: { titulo: string; aoFechar(): void; larga?: boolean; children: ReactNode }) {
  return (
    <Dialog open onOpenChange={(aberta) => !aberta && aoFechar()}>
      <DialogContent aria-describedby={undefined} className={cn('max-h-[calc(100dvh-1.5rem)] gap-0 overflow-y-auto overflow-x-hidden p-0 sm:max-h-[calc(100dvh-3rem)] sm:p-0', larga && 'max-w-2xl')}>
        <DialogHeader className="sticky top-0 z-10 mx-0 mt-0 border-b border-border/60 bg-card px-6 py-4 pr-12 sm:top-0 sm:mx-0 sm:mt-0">
          <DialogTitle className="break-words">{titulo}</DialogTitle>
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  );
}
