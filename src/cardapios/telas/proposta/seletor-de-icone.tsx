import { ChevronDown } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils';
import { BIBLIOTECA_DE_ICONES, type IconeDaBiblioteca } from '@/cardapios/modelos/comum/icones';

/**
 * Botão pequeno com o ícone escolhido; clicar abre a biblioteca de ícones, por assunto (pedido de 29/09/2026). O
 * escolhido fica marcado e com o nome em cima. Fecha ao escolher, com Esc ou ao clicar fora.
 */
export function SeletorDeIcone({ rotulo, escolhido, aoEscolher, acima }: { rotulo: string; escolhido: IconeDaBiblioteca; aoEscolher: (id: string) => void; /** A biblioteca abre para cima (no fim da lista). */ acima?: boolean }) {
  const [aberto, setAberto] = useState(false);
  const caixa = useRef<HTMLDivElement>(null);
  const botao = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!aberto) return;
    const fora = (evento: MouseEvent) => {
      if (!caixa.current?.contains(evento.target as Node)) setAberto(false);
    };
    document.addEventListener('mousedown', fora);
    return () => document.removeEventListener('mousedown', fora);
  }, [aberto]);

  return (
    <div
      ref={caixa}
      className="relative shrink-0"
      onKeyDown={(evento) => {
        if (evento.key !== 'Escape' || !aberto) return;
        evento.stopPropagation();
        setAberto(false);
        botao.current?.focus();
      }}
    >
      <button
        ref={botao}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={aberto}
        aria-label={`${rotulo}: ${escolhido.nome}`}
        title={`Ícone: ${escolhido.nome}. Clique para trocar`}
        onClick={() => setAberto(!aberto)}
        className={cn(
          'flex h-9 items-center gap-0.5 rounded-md border bg-card pl-2 pr-1 text-primary-forte transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
          aberto ? 'border-primary' : 'border-input hover:border-primary/60',
        )}
      >
        <escolhido.Icone className="h-5 w-5" strokeWidth={1.5} aria-hidden />
        <ChevronDown className="h-3.5 w-3.5 text-fraca" aria-hidden />
      </button>
      {aberto && (
        <div role="dialog" aria-label={rotulo} className={cn('absolute z-30 w-[292px] max-w-[80vw] rounded-lg border bg-card shadow-elevado', acima ? 'bottom-full right-0 mb-1' : 'left-0 top-full mt-1')}>
          <p className="flex items-center gap-2 border-b border-border/70 px-3 py-2 text-[13px]">
            <escolhido.Icone className="h-4 w-4 text-primary-forte" strokeWidth={1.5} aria-hidden />
            <span className="text-fraca">Escolhido:</span> <b className="font-semibold">{escolhido.nome}</b>
          </p>
          <div role="radiogroup" aria-label={rotulo} className="max-h-64 overflow-y-auto px-3 pb-3 pt-1">
            {BIBLIOTECA_DE_ICONES.map(({ grupo, icones }) => (
              <div key={grupo}>
                <p className="sobretitulo pb-1 pt-2">{grupo}</p>
                <div className="grid grid-cols-7 gap-1">
                  {icones.map(({ id, nome, Icone }) => (
                    <button
                      key={id}
                      type="button"
                      role="radio"
                      aria-checked={escolhido.id === id}
                      aria-label={nome}
                      title={nome}
                      onClick={() => {
                        aoEscolher(id);
                        setAberto(false);
                        botao.current?.focus();
                      }}
                      className={cn(
                        'grid h-9 w-9 place-items-center rounded-md border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                        escolhido.id === id ? 'border-primary bg-accent text-primary-forte' : 'border-transparent text-muted-foreground hover:border-input hover:text-foreground',
                      )}
                    >
                      <Icone className="h-5 w-5" strokeWidth={1.5} aria-hidden />
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
