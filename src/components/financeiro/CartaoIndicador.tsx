// Cartão de um número do painel: rótulo, valor grande, um detalhe e o "i".
//
// O texto que explica o indicador NÃO fica embaixo dele (padrão do sistema):
// num painel com doze números, doze parágrafos de apoio empurram o conteúdo
// para fora da tela. Ele vira o "i" ao lado do rótulo.
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';
import InfoDica from '@/components/InfoDica';

export type TomIndicador =
  | 'neutro' | 'bom' | 'atencao' | 'ruim' | 'destaque'
  | 'pago' | 'pendente';

/*
  `pago` e `pendente` existem porque `bom` e `atencao` NÃO são verde e amarelo.

  Os tons do sistema saem da paleta da marca: o `success` é dourado e o
  `warning` é terracota — duas cores quentes que funcionam sozinhas, mas que
  lado a lado numa fileira de cartões de dinheiro não dizem qual é a boa
  notícia. Onde o assunto é "entrou / falta entrar / venceu", vale o semáforo
  que todo mundo já lê sem aprender: verde, âmbar, vermelho.

  Os dois convivem de propósito. `bom` continua dourado onde significa
  "concluído" (a cor de conclusão do app); estes dois são a linguagem do
  dinheiro, e só aparecem onde a leitura é essa.
*/
const TONS: Record<TomIndicador, { valor: string; icone: string }> = {
  neutro:   { valor: 'text-foreground',        icone: 'bg-muted text-muted-foreground' },
  bom:      { valor: 'text-success',           icone: 'bg-success/10 text-success' },
  atencao:  { valor: 'text-warning',           icone: 'bg-warning/10 text-warning' },
  ruim:     { valor: 'text-destructive',       icone: 'bg-destructive/10 text-destructive' },
  destaque: { valor: 'text-primary',           icone: 'bg-primary/10 text-primary' },
  pago: {
    valor: 'text-emerald-600 dark:text-emerald-400',
    icone: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
  },
  pendente: {
    valor: 'text-amber-600 dark:text-amber-400',
    icone: 'bg-amber-500/10 text-amber-700 dark:text-amber-400',
  },
};

export default function CartaoIndicador({
  rotulo, valor, detalhe, dica, icone: Icone, tom = 'neutro', className, rodape,
}: {
  rotulo: string;
  valor: string;
  /** Segunda linha pequena: a base do cálculo, o período, a referência. */
  detalhe?: string;
  dica?: ReactNode;
  icone?: React.ComponentType<{ className?: string }>;
  tom?: TomIndicador;
  className?: string;
  /** Barra de progresso, comparação, o que vier depois do número. */
  rodape?: ReactNode;
}) {
  const t = TONS[tom];
  return (
    <div className={cn('glass flex flex-col rounded-xl p-3 sm:p-3.5', className)}>
      <div className="flex items-start gap-2">
        {Icone && (
          <span className={cn('flex h-7 w-7 shrink-0 items-center justify-center rounded-lg', t.icone)}>
            <Icone className="h-4 w-4" />
          </span>
        )}
        <span className="flex min-w-0 flex-1 items-center gap-1 text-[11.5px] font-semibold uppercase tracking-wide text-muted-foreground">
          <span className="min-w-0 truncate" title={rotulo}>{rotulo}</span>
          {dica && <InfoDica rotulo={`Sobre: ${rotulo}`}>{dica}</InfoDica>}
        </span>
      </div>

      <p className={cn('mt-1.5 text-[20px] font-bold leading-tight tracking-tight sm:text-[22px]', t.valor)}>
        {valor}
      </p>
      {detalhe && <p className="mt-0.5 text-[11.5px] text-muted-foreground">{detalhe}</p>}
      {rodape && <div className="mt-2">{rodape}</div>}
    </div>
  );
}
