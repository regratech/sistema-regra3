import { Star } from 'lucide-react';
import { NOTA_MAXIMA } from '@/encomendas/dominio/avaliacoes';
import { cn } from '@/lib/utils';

const NOTAS = Array.from({ length: NOTA_MAXIMA }, (_, i) => i + 1);

/** "4 de 5 estrelas": como a nota é lida em voz alta. */
const notaEmTexto = (nota: number) => `${nota} de ${NOTA_MAXIMA} ${nota === 1 ? 'estrela' : 'estrelas'}`;

/** As cinco estrelas de uma nota (só para ver; o texto vai no `aria-label`). */
export function Estrelas({ nota, className }: { nota: number; className?: string }) {
  return (
    <span role="img" aria-label={notaEmTexto(nota)} className={cn('inline-flex items-center gap-0.5', className)}>
      {NOTAS.map((n) => (
        <Star key={n} aria-hidden className={cn('h-4 w-4', n <= nota + 0.25 ? 'fill-current text-warning' : 'text-muted-foreground/50')} />
      ))}
    </span>
  );
}

/** A resposta pública da loja, embaixo da avaliação. */
export function RespostaDaLoja({ texto }: { texto: string }) {
  return (
    <div className="mt-1 rounded-md bg-muted px-3 py-2 text-sm">
      <p className="mb-0.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Resposta da loja</p>
      <p className="whitespace-pre-line break-words">{texto}</p>
    </div>
  );
}
