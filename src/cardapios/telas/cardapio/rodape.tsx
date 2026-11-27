import { ArrowLeft, ArrowRight, Check } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { Etapa } from '@/cardapios/nucleo/comandos/tipos';
import { ULTIMA_ETAPA } from './etapas';

/** Voltar e Continuar dos 7 passos do cardápio; no último, Voltar e Concluir (`aoConcluir`). */
export function Rodape({ etapa, aoIr, aoConcluir }: { etapa: Etapa; aoIr: (etapa: Etapa) => void; aoConcluir?: () => void }) {
  return <RodapeDePassos passo={etapa} total={ULTIMA_ETAPA} aoIr={(passo) => aoIr(passo as Etapa)} aoConcluir={aoConcluir} />;
}

/**
 * Voltar e Continuar no fim do conteúdo do passo, no meio da tela, sem barra fixa (pedidos de 29/09/2026), para uma sequência de
 * `total` passos. Sem o preço (pedido de 28/09/2026): ele fica na Planilha e na lista de cardápios.
 */
export function RodapeDePassos({
  passo,
  total,
  aoIr,
  aoConcluir,
}: {
  passo: number;
  total: number;
  aoIr: (passo: number) => void;
  /** No último passo, o botão "Concluir" ao lado do "Voltar" (pedido de 30/09/2026): a mesma ação do botão do alto. */
  aoConcluir?: () => void;
}) {
  const etapa = passo;

  return (
    <footer className="mt-10 flex items-center justify-center gap-3 border-t border-border/70 pt-6">
      {etapa > 1 && (
        <Button variant="ghost" onClick={() => aoIr(etapa - 1)} className="text-muted-foreground">
          <ArrowLeft aria-hidden /> Voltar
        </Button>
      )}
      {etapa < total && (
        <Button onClick={() => aoIr(etapa + 1)}>
          Continuar <ArrowRight aria-hidden />
        </Button>
      )}
      {etapa === total && aoConcluir && (
        <Button onClick={aoConcluir}>
          <Check aria-hidden /> Concluir
        </Button>
      )}
    </footer>
  );
}
