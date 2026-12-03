import type { LucideIcon } from 'lucide-react';
import { useRef, useSyncExternalStore, type KeyboardEvent } from 'react';
import { cn } from '@/lib/utils';

/** A partir daqui a lista das páginas vira a coluna da esquerda (xl: com o menu do ADM aberto, sobra largura para os campos). */
const TELA_LARGA = '(min-width: 1280px)';

/** A tela é larga (≥ xl)? Acompanha a mudança de tamanho; sem `matchMedia` (testes), vale a tela larga. */
function useTelaLarga() {
  return useSyncExternalStore(
    (avisar) => {
      if (typeof window.matchMedia !== 'function') return () => {};
      const consulta = window.matchMedia(TELA_LARGA);
      consulta.addEventListener?.('change', avisar);
      return () => consulta.removeEventListener?.('change', avisar);
    },
    () => typeof window.matchMedia !== 'function' || window.matchMedia(TELA_LARGA).matches,
    () => true,
  );
}

/**
 * As páginas das Configurações (pedido da dona de 16/10/2026): a lista fica na vertical, à esquerda, presa logo abaixo da
 * barra do topo ao rolar (a do Regra+ tem 2.75rem; a coluna de ~14rem, a partir de xl; 10/11/2026: no lg, com o menu do ADM aberto, a coluna
 * apertava os campos); abaixo disso, a mesma lista vira um bloco compacto em cima, em duas ou três colunas,
 * sem rolar a página para o lado. `deitadas`: as abas lado a lado em qualquer largura, sem a coluna do lg. A página escolhida fica no endereço (`?aba=frete`). As setas do teclado, Home e End
 * andam entre as páginas e já abrem a página escolhida.
 */
export function AbasDasSecoes({
  partes,
  ativa,
  aoEscolher,
  rotulo = 'Páginas das configurações',
  deitadas = false,
}: {
  partes: { id: string; titulo: string; icone: LucideIcon }[];
  ativa: string;
  aoEscolher(id: string): void;
  rotulo?: string;
  deitadas?: boolean;
}) {
  const larga = useTelaLarga();
  const lista = useRef<HTMLDivElement>(null);

  function teclar(e: KeyboardEvent<HTMLButtonElement>, indice: number) {
    const ultimo = partes.length - 1;
    let destino: number | null = null;
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') destino = indice === ultimo ? 0 : indice + 1;
    else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') destino = indice === 0 ? ultimo : indice - 1;
    else if (e.key === 'Home') destino = 0;
    else if (e.key === 'End') destino = ultimo;
    if (destino === null) return;
    e.preventDefault();
    aoEscolher(partes[destino].id);
    lista.current?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[destino]?.focus();
  }

  return (
    <div
      ref={lista}
      role="tablist"
      aria-label={rotulo}
      aria-orientation={larga && !deitadas ? 'vertical' : 'horizontal'}
      className={cn('min-w-0', deitadas ? 'flex flex-wrap gap-1.5' : 'grid grid-cols-2 gap-1.5 sm:grid-cols-3 xl:sticky xl:top-[calc(2.75rem+1.5rem)] xl:grid-cols-1 xl:gap-1')}
    >
      {partes.map(({ id, titulo, icone: Icone }, indice) => {
        const escolhida = id === ativa;
        return (
          <button
            key={id}
            type="button"
            role="tab"
            id={`aba-${id}`}
            aria-selected={escolhida}
            aria-controls={`painel-${id}`}
            tabIndex={escolhida ? 0 : -1}
            onClick={() => aoEscolher(id)}
            onKeyDown={(e) => teclar(e, indice)}
            className={cn(
              'flex min-h-11 min-w-0 items-center gap-2 rounded-md border px-3 py-2 text-left text-[13px] font-medium leading-tight transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              !deitadas && 'xl:min-h-10 xl:text-sm',
              escolhida
                ? cn('border-primary bg-accent text-accent-foreground', !deitadas && 'xl:border-transparent xl:shadow-[inset_3px_0_0_hsl(var(--primary))]')
                : cn('border-border bg-card text-foreground hover:border-primary/40 hover:bg-accent/50', !deitadas && 'xl:border-transparent xl:bg-transparent xl:text-muted-foreground xl:hover:text-foreground'),
            )}
          >
            <Icone className="h-4 w-4 shrink-0" aria-hidden />
            <span className="min-w-0 break-words">{titulo}</span>
          </button>
        );
      })}
    </div>
  );
}
