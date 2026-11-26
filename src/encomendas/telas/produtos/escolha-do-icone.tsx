import { CircleDashed } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ICONES_DAS_CATEGORIAS, type IdDoIcone } from '@/encomendas/dominio/icones-das-categorias';
import { cn } from '@/lib/utils';
import { IconeDaCategoria } from './icone-da-categoria';

/**
 * O botão do ícone, na linha de cada categoria da janela "Categorias da vitrine" (11/11/2026): mostra o ícone escolhido
 * (sem ícone, um círculo tracejado) e abre a escolha logo abaixo da linha.
 */
export function BotaoDoIcone({ nome, icone, aberto, aoClicar }: { nome: string; icone?: IdDoIcone; aberto: boolean; aoClicar(): void }) {
  return (
    <Button variant="ghost" size="icon" title="Ícone da categoria" aria-label={`Ícone da categoria ${nome}`} aria-expanded={aberto} onClick={aoClicar} className="shrink-0">
      {icone ? <IconeDaCategoria id={icone} className="h-[18px] w-[18px]" /> : <CircleDashed aria-hidden className="text-muted-foreground" />}
    </Button>
  );
}

/** A escolha do ícone: os 16 ícones de comida em grade e "Sem ícone". O escolhido fica marcado. */
export function EscolhaDoIcone(props: { nome: string; icone?: IdDoIcone; ocupado: boolean; aoEscolher(icone: IdDoIcone | null): void }) {
  const { nome, icone, ocupado, aoEscolher } = props;
  return (
    <div role="group" aria-label={`Ícone da categoria ${nome}`} className="space-y-3 border-t border-border/60 px-4 py-3">
      <div className="grid grid-cols-8 gap-1.5 max-[420px]:grid-cols-6">
        {ICONES_DAS_CATEGORIAS.map((i) => {
          const escolhido = icone === i.id;
          return (
            <button
              key={i.id}
              type="button"
              title={i.nome}
              aria-label={i.nome}
              aria-pressed={escolhido}
              disabled={ocupado}
              onClick={() => aoEscolher(i.id)}
              className={cn(
                'grid aspect-square place-items-center rounded-md border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50',
                escolhido ? 'border-primary bg-accent text-accent-foreground' : 'border-border bg-card text-foreground hover:border-primary/50 hover:bg-accent/50',
              )}
            >
              <IconeDaCategoria id={i.id} className="h-5 w-5" />
            </button>
          );
        })}
      </div>
      <div className="flex justify-end">
        <Button type="button" variant="ghost" size="sm" disabled={ocupado || !icone} onClick={() => aoEscolher(null)}>
          Sem ícone
        </Button>
      </div>
    </div>
  );
}
