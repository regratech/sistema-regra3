// Campo de texto livre com uma lista de sugestões do app.
//
// Substitui o `<datalist>`: aquela lista quem desenha é o navegador, com a
// fonte e as cores do sistema operacional — no Windows abre um painel preto no
// meio de uma tela clara. Aqui a lista tem a mesma cara dos outros menus.
//
// Continua sendo campo livre: a sugestão poupa digitação, não restringe. O
// valor é confirmado quando o campo perde o foco (ou no Enter), que é como o
// renomear de etapa já funcionava.
import * as React from 'react';
import { cn } from '@/lib/utils';
import { Popover, PopoverAnchor, PopoverContent } from '@/components/ui/popover';

const chave = (s: string) => s.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '');

export default function InputSugestoes({
  valor, sugestoes, onConfirmar, className, title, maxLength, placeholder,
}: {
  /** Valor atual vindo de fora. Ele reabastece o campo quando muda no servidor. */
  valor: string;
  sugestoes: string[];
  /** Chamado ao sair do campo, no Enter ou ao escolher uma sugestão. */
  onConfirmar: (valor: string) => void;
  className?: string;
  title?: string;
  maxLength?: number;
  placeholder?: string;
}) {
  const [texto, setTexto] = React.useState(valor);
  const [aberto, setAberto] = React.useState(false);
  const caixa = React.useRef<HTMLDivElement>(null);

  // O nome pode mudar por fora (renomeação gravada, recarga da lista).
  React.useEffect(() => { setTexto(valor); }, [valor]);

  const filtradas = React.useMemo(() => {
    const t = texto.trim();
    const lista = sugestoes.filter((s) => s !== valor);
    return t ? lista.filter((s) => chave(s).includes(chave(t))) : lista;
  }, [sugestoes, texto, valor]);

  const confirmar = (v: string) => {
    setTexto(v);
    setAberto(false);
    onConfirmar(v);
  };

  return (
    <Popover open={aberto && filtradas.length > 0} onOpenChange={setAberto}>
      <PopoverAnchor asChild>
        <div ref={caixa} className="min-w-0 flex-1">
          <input
            value={texto}
            title={title}
            maxLength={maxLength}
            placeholder={placeholder}
            onChange={(e) => { setTexto(e.target.value); setAberto(true); }}
            onFocus={() => setAberto(true)}
            onBlur={() => { setAberto(false); onConfirmar(texto); }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') { e.preventDefault(); (e.target as HTMLInputElement).blur(); }
              if (e.key === 'Escape' && aberto) { e.preventDefault(); setAberto(false); }
            }}
            className={cn('w-full', className)}
          />
        </div>
      </PopoverAnchor>

      <PopoverContent
        align="start"
        className="pointer-events-auto w-[var(--radix-popover-trigger-width)] min-w-[200px] p-1.5"
        onOpenAutoFocus={(e) => e.preventDefault()}
        onInteractOutside={(e) => {
          if (caixa.current?.contains(e.target as Node)) e.preventDefault();
        }}
      >
        <div className="scroll-fino max-h-[220px] overflow-y-auto">
          {filtradas.map((s) => (
            <button
              key={s}
              type="button"
              // Sem isto o clique tira o foco do campo antes do onClick: o onBlur
              // confirmaria o texto digitado e a sugestão nunca seria aplicada.
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => confirmar(s)}
              className="flex w-full items-center rounded-md px-2.5 py-2 text-left text-[13.5px] text-foreground transition-colors hover:bg-muted"
            >
              <span className="truncate">{s}</span>
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}
