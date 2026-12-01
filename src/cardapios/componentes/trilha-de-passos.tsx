import { Check } from 'lucide-react';
import { Fragment, useEffect, useRef } from 'react';
import { cn } from '@/lib/utils';

export interface PassoDaTrilha {
  numero: number;
  nome: string;
}

/**
 * Trilha de passos (os 6 do cardápio, os 3 da proposta de um cliente): um círculo por passo, ligado ao seguinte por
 * uma linha. Os feitos têm o visto; o atual, o destaque; os próximos ficam discretos. Todos são clicáveis. No celular
 * a trilha rola para o lado e o passo atual fica à vista.
 */
export function TrilhaDePassos(props: { rotulo: string; passos: readonly PassoDaTrilha[]; atual: number; aoEscolher: (numero: number) => void }) {
  const { rotulo, passos, atual, aoEscolher } = props;
  const botaoAtual = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    botaoAtual.current?.scrollIntoView?.({ block: 'nearest', inline: 'center' });
  }, [atual]);

  return (
    <nav aria-label={rotulo} className="relative -mx-1 flex items-center overflow-x-auto px-1 py-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {passos.map(({ numero, nome }, posicao) => {
        const situacao = numero < atual ? 'feita' : numero === atual ? 'atual' : 'proxima';
        return (
          <Fragment key={numero}>
            {posicao > 0 && <span aria-hidden className={cn('mx-1 h-px min-w-[14px] flex-1 bg-border transition-colors sm:mx-2', situacao !== 'proxima' && 'bg-primary/50')} />}
            <button
              ref={situacao === 'atual' ? botaoAtual : undefined}
              type="button"
              aria-current={situacao === 'atual' ? 'step' : undefined}
              onClick={() => aoEscolher(numero)}
              className={cn(
                'group flex shrink-0 items-center gap-2 rounded-full py-1 pl-1 pr-3 text-[13px] text-fraca transition-colors hover:text-foreground',
                situacao === 'feita' && 'text-muted-foreground',
                situacao === 'atual' && 'font-semibold text-foreground',
              )}
            >
              {/* O número vem do CSS (data-numero): o texto do botão continua "1. Criar" */}
              <span
                aria-hidden
                data-numero={numero}
                className={cn(
                  'grid h-7 w-7 place-items-center rounded-full border text-xs font-semibold transition-colors',
                  situacao === 'feita' && 'border-primary bg-primary text-primary-foreground',
                  situacao === 'atual' && 'border-primary bg-card text-primary-forte shadow-[0_0_0_4px_hsl(var(--destaque-suave))] before:content-[attr(data-numero)]',
                  situacao === 'proxima' && 'border-input bg-card text-fraca before:content-[attr(data-numero)] group-hover:border-primary/60',
                )}
              >
                {situacao === 'feita' && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
              </span>
              <span>
                <span className="sr-only">{numero}. </span>
                {nome}
              </span>
            </button>
          </Fragment>
        );
      })}
    </nav>
  );
}
