import { useId, type ComponentProps, type ReactNode } from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { ItemDaComanda, SituacaoDaEtapa } from '@/encomendas/dominio/comandas';
import { rotuloDoValor } from '@/encomendas/dominio/titulo';
import { cn } from '@/lib/utils';
import type { SituacaoDaComanda } from './cozinha-regras';

// Os componentes comuns das telas da Cozinha; os textos e as regras estão em cozinha-regras.ts.

const TOM: Record<SituacaoDaComanda | SituacaoDaEtapa | ItemDaComanda['situacao'], string> = {
  'A Fazer': 'bg-accent text-accent-foreground',
  Aguardando: 'bg-muted text-muted-foreground',
  'Em Andamento': 'bg-foreground/10 text-foreground',
  Pronta: 'bg-success/10 text-success',
  Pronto: 'bg-success/10 text-success',
  'Pronto no Estoque': 'bg-success/10 text-success',
  'Não Precisa': 'bg-muted text-muted-foreground',
  'Pedido Cancelado': 'bg-destructive/10 text-destructive',
};

/** A situação da comanda, de um produto ou de uma etapa, com a cor dela. */
export function Selo({ texto }: { texto: keyof typeof TOM }) {
  return (
    <span className={cn('inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[12px] font-semibold', TOM[texto])}>
      <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden />
      {rotuloDoValor(texto)}
    </span>
  );
}

/** O aviso amarelo ("Não há saldo suficiente no estoque."): atenção, sem ser erro. */
export function AvisoDeAtencao({ children }: { children: ReactNode }) {
  return <div className="grid gap-0.5 rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-sm">{children}</div>;
}

/** Um campo de formulário com o nome em cima (o `Campo` da origem sobre o Label e o Input do Regra+). */
export function Campo({ rotulo, className, ...entrada }: { rotulo: string } & ComponentProps<typeof Input>) {
  const id = useId();
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{rotulo}</Label>
      <Input id={id} className={className} {...entrada} />
    </div>
  );
}
