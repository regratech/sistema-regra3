// O "trazer o ticket real": uma seta apontando para o campo e o valor SOLTO,
// fora de borda — clicar na seta preenche o campo com o ticket médio REAL do
// período faturado. O quadradinho é o mesmo dos atalhos do recebimento
// (BaixaDialog), para a seta significar a mesma coisa no módulo inteiro.
import { ArrowLeft } from 'lucide-react';
import { brl } from '@/lib/financeiro';

export default function TrazerTicketReal({
  valor, onTrazer,
}: {
  /** O ticket médio real do período; null/zero esconde o atalho inteiro. */
  valor: number | null;
  onTrazer: (v: number) => void;
}) {
  if (valor == null || valor <= 0) return null;
  return (
    <span className="flex shrink-0 items-center gap-1.5">
      <button
        type="button"
        onClick={() => onTrazer(valor)}
        title={`Trazer o ticket médio real do período faturado — ${brl(valor)}`}
        aria-label="Trazer o ticket médio real para o campo"
        className="inline-flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-md border border-border text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
      </button>
      <span className="text-[12.5px] font-medium tabular-nums text-muted-foreground">
        {brl(valor)}
      </span>
    </span>
  );
}
