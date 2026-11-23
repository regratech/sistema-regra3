import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import { Alerta } from '../pedidos/alerta';

// As peças das janelas das telas de produção: as mesmas de adm/estoque-comum.tsx da origem, sobre o Dialog do Regra+.

/** O número de um campo de formulário como texto ("12,5"); vazio quando não há. */
export const textoDoNumero = (n: number | undefined) => (n === undefined ? '' : String(n).replace('.', ','));

/** Janela dos formulários: uma rolagem só (a da janela), com o título sempre à vista. `classe`: classes a mais da janela. */
export function Janela({ titulo, aoFechar, larga, classe, children }: { titulo: string; aoFechar(): void; larga?: boolean; classe?: string; children: ReactNode }) {
  return (
    <Dialog open onOpenChange={(aberta) => !aberta && aoFechar()}>
      <DialogContent aria-describedby={undefined} className={cn('max-h-[calc(100dvh-2rem)] gap-0 overflow-y-auto p-0', larga && 'max-w-2xl', classe)}>
        <DialogHeader className="sticky top-0 z-10 border-b border-border/60 bg-card px-6 py-4 pr-12">
          <DialogTitle className="break-words">{titulo}</DialogTitle>
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  );
}

/** O rodapé fixo das janelas: Cancelar e a ação principal. */
export function RodapeDaJanela({ aoCancelar, acao, ocupado }: { aoCancelar(): void; acao: string; ocupado?: boolean }) {
  return (
    <div className="sticky bottom-0 z-10 -mx-6 flex flex-col-reverse gap-2 border-t border-border/60 bg-card px-6 py-3 sm:flex-row sm:justify-end">
      <Button type="button" variant="ghost" onClick={aoCancelar}>
        Cancelar
      </Button>
      <Button type="submit" disabled={ocupado}>
        {acao}
      </Button>
    </div>
  );
}

/** As mensagens das regras, uma por linha. */
export function ListaDeErros({ erros }: { erros: string[] }) {
  if (!erros.length) return null;
  return (
    <Alerta className="mb-0">
      <ul className="grid gap-0.5">
        {erros.map((e) => (
          <li key={e}>{e}</li>
        ))}
      </ul>
    </Alerta>
  );
}

/** O aviso de sucesso do topo da página ("Insumo Salvo."). */
export function AvisoDeSucesso({ children }: { children: ReactNode }) {
  return (
    <p role="status" className="mb-3 rounded-md border border-success/20 bg-success/10 px-4 py-2.5 text-sm font-medium text-success">
      {children}
    </p>
  );
}
