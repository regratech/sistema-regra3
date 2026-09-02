// O "trazer o ticket real": uma seta apontando para o campo e o valor SOLTO,
// fora de borda — clicar na seta preenche o campo com o ticket médio REAL do
// período faturado. O quadradinho é o mesmo dos atalhos do recebimento
// (BaixaDialog), para a seta significar a mesma coisa no módulo inteiro.
//
// DOIS ESTADOS, para o olho saber sem clicar: com o campo em OUTRO valor, a
// seta convida (cinza, clicável); com o campo JÁ NO valor real, vira um check
// verde e desarma — trazer o que já está lá não é uma ação.
import { ArrowLeft, Check } from 'lucide-react';
import { cn } from '@/lib/utils';
import { brl } from '@/lib/financeiro';

export default function TrazerTicketReal({
  valor, valorAtual, onTrazer, vazioUsaOReal = false,
}: {
  /** O ticket médio real do período; null/zero esconde o atalho inteiro. */
  valor: number | null;
  /** O que está no campo agora — é a comparação que escolhe o estado. */
  valorAtual: number;
  onTrazer: (v: number) => void;
  /**
   * Nos Parâmetros, campo VAZIO significa "seguindo o real" — então vazio
   * também é estado aplicado (check verde). No Simulador vazio é só vazio.
   */
  vazioUsaOReal?: boolean;
}) {
  if (valor == null || valor <= 0) return null;
  const aplicado = (vazioUsaOReal && valorAtual <= 0) || Math.abs(valorAtual - valor) < 0.005;

  return (
    <span className="flex shrink-0 items-center gap-1.5">
      <button
        type="button"
        onClick={() => onTrazer(valor)}
        disabled={aplicado}
        title={aplicado
          ? 'O campo já está com o ticket médio real do período'
          : `Trazer o ticket médio real do período faturado — ${brl(valor)}`}
        aria-label={aplicado
          ? 'O campo já está com o ticket médio real'
          : 'Trazer o ticket médio real para o campo'}
        className={cn(
          'inline-flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-md border transition-colors',
          aplicado
            ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
            : 'border-border text-muted-foreground hover:bg-muted hover:text-foreground',
        )}
      >
        {aplicado ? <Check className="h-3.5 w-3.5" /> : <ArrowLeft className="h-3.5 w-3.5" />}
      </button>
      <span
        className={cn(
          'text-[12.5px] font-medium tabular-nums',
          aplicado ? 'text-emerald-600 dark:text-emerald-400' : 'text-muted-foreground',
        )}
      >
        {brl(valor)}
      </span>
    </span>
  );
}
