import type { LucideIcon } from 'lucide-react';
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { cn } from '@/lib/utils';
import { ligarAbas } from './proposta';

/** Uma aba do editor da proposta: o nome, uma linha dizendo o que é e o conteúdo. */
export interface AbaDaProposta {
  id: string;
  nome: string;
  texto: string;
  icone: LucideIcon;
  conteudo: ReactNode;
}

/**
 * Editor da proposta em abas (pedido de 28/09/2026): as abas em cima, só o conteúdo da aba escolhida à esquerda e a
 * prévia, grande, à direita. As outras abas ficam montadas e escondidas, para o clique na prévia achar o campo e abrir
 * a aba dele (`ligarAbas`). Setas, Home e End andam pelas abas.
 */
export function Abas({ abas, inicial, aoLado }: { abas: readonly AbaDaProposta[]; inicial?: string; aoLado: ReactNode }) {
  const [escolhida, setEscolhida] = useState(inicial ?? abas[0].id);
  const botoes = useRef(new Map<string, HTMLButtonElement>());
  useEffect(() => ligarAbas((id) => flushSync(() => setEscolhida(id))), []);
  const atual = abas.find((aba) => aba.id === escolhida) ?? abas[0];

  const teclas = (evento: KeyboardEvent<HTMLDivElement>) => {
    const posicao = abas.indexOf(atual);
    const destino =
      evento.key === 'ArrowRight'
        ? (posicao + 1) % abas.length
        : evento.key === 'ArrowLeft'
          ? (posicao - 1 + abas.length) % abas.length
          : evento.key === 'Home'
            ? 0
            : evento.key === 'End'
              ? abas.length - 1
              : -1;
    if (destino < 0) return;
    evento.preventDefault();
    setEscolhida(abas[destino].id);
    botoes.current.get(abas[destino].id)?.focus();
  };

  return (
    <div className="grid items-start gap-x-5 gap-y-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <div className="min-w-0 lg:col-span-2">
        <div role="tablist" aria-label="Partes da proposta" className="flex gap-1 overflow-x-auto overflow-y-hidden border-b border-border/80" onKeyDown={teclas}>
          {abas.map((aba) => {
            const ligada = aba.id === atual.id;
            return (
              <button
                key={aba.id}
                ref={(botao) => {
                  if (botao) botoes.current.set(aba.id, botao);
                  else botoes.current.delete(aba.id);
                }}
                type="button"
                role="tab"
                id={`aba-${aba.id}`}
                aria-selected={ligada}
                aria-controls={`painel-${aba.id}`}
                tabIndex={ligada ? 0 : -1}
                onClick={() => setEscolhida(aba.id)}
                className={cn(
                  'flex shrink-0 items-center gap-2 whitespace-nowrap rounded-t-md border-b-[3px] px-4 py-2.5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
                  ligada ? 'border-primary bg-accent/60 text-primary-forte' : 'border-transparent text-muted-foreground hover:bg-muted hover:text-foreground',
                )}
              >
                <aba.icone className="h-4 w-4" aria-hidden />
                {aba.nome}
              </button>
            );
          })}
        </div>
        <p className="mt-4 text-[15px] font-semibold text-foreground">{atual.texto}</p>
      </div>
      <div className="min-w-0">
        {abas.map((aba) => (
          <div
            key={aba.id}
            role="tabpanel"
            id={`painel-${aba.id}`}
            aria-labelledby={`aba-${aba.id}`}
            data-aba={aba.id}
            hidden={aba.id !== atual.id}
            className={cn('flex-col gap-3', aba.id === atual.id ? 'flex' : 'hidden')}
          >
            {aba.conteudo}
          </div>
        ))}
      </div>
      {/* Presa logo abaixo do topo do app, acima da barra de baixo; a página cabe inteira (a prévia tem a lupa). */}
      <div className="min-w-0 rounded-lg border border-border/80 bg-muted p-4 lg:sticky lg:top-20">
        {aoLado}
      </div>
    </div>
  );
}
