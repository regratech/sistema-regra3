// Campo de HORA do sistema (19:30), no mesmo visual dos outros campos.
//
// Não é o `input type="time"` do navegador pelo mesmo motivo do Selecao e do
// CampoData: o controle nativo é desenhado pelo sistema operacional, com fonte
// e cores que não são as do app, e no Windows abre um relógio cinza no meio de
// uma tela clara.
//
// Digita-se só número: os dois primeiros dígitos são a hora, os dois seguintes
// o minuto, e os dois pontos entram sozinhos. Hora fora da faixa (25:70) não é
// aceita enquanto se digita, então não existe valor inválido guardado.
//
// E dá para ESCOLHER (pedido do dono, 28/09/2026: "um jeito mais fácil de
// colocar horário"): clicar no campo abre os horários de meia em meia hora,
// já rolados até o que está escrito (ou até a sugestão). Digitar continua
// valendo, e o que se digita filtra a lista.
//
// Valor: 'HH:MM' (o mesmo formato que o Postgres grava em `time`), ou '' quando
// vazio. A hora que vem do banco chega como 'HH:MM:SS' e é aparada na entrada.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Clock } from 'lucide-react';
import { cn } from '@/lib/utils';
import { horaCurta, mascaraHora } from '@/lib/hora';
import { Popover, PopoverAnchor, PopoverContent } from '@/components/ui/popover';

const CLS =
  'glass-input w-full rounded-lg px-3 py-2 text-[13.5px] text-foreground ' +
  'placeholder:text-muted-foreground/60 focus:outline-none focus:ring-2 focus:ring-primary/30';

/** O dia inteiro de meia em meia hora: 00:00, 00:30 … 23:30. */
const HORARIOS = Array.from({ length: 48 }, (_, i) =>
  `${String(Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`);

export default function CampoHora({
  value, onChange, placeholder = 'Ex.: 19:30', className, id, disabled, sugestao = '19:00', 'aria-label': rotulo,
}: {
  /** 'HH:MM' (ou 'HH:MM:SS', que é aparado). */
  value: string | null | undefined;
  /** Devolve 'HH:MM' quando a hora está completa, ou '' quando o campo está vazio. */
  onChange: (valor: string) => void;
  placeholder?: string;
  className?: string;
  id?: string;
  disabled?: boolean;
  /** Até onde a lista abre rolada quando o campo está vazio. */
  sugestao?: string;
  /** O nome do campo para o leitor de tela (quando o rótulo em volta tem mais que o nome). */
  'aria-label'?: string;
}) {
  const [aberto, setAberto] = useState(false);
  const ancora = useRef<HTMLDivElement>(null);
  const lista = useRef<HTMLDivElement>(null);
  const texto = horaCurta(value);

  // Hora pela metade ("1" ou "19:") filtra; completa ou vazia mostra o dia todo.
  const visiveis = useMemo(() => {
    if (!texto || texto.length === 5) return HORARIOS;
    const comeco = HORARIOS.filter((h) => h.startsWith(texto));
    return comeco.length ? comeco : HORARIOS;
  }, [texto]);

  // Ao abrir, a lista já aparece no horário escrito (ou na sugestão).
  useEffect(() => {
    if (!aberto) return;
    const alvo = texto.length === 5 ? texto : sugestao;
    const quadro = window.requestAnimationFrame(() => {
      const el = lista.current?.querySelector<HTMLElement>(`[data-hora="${alvo.slice(0, 3)}${Number(alvo.slice(3)) >= 30 ? '30' : '00'}"]`);
      el?.scrollIntoView?.({ block: 'center' });
    });
    return () => window.cancelAnimationFrame(quadro);
  }, [aberto, texto, sugestao]);

  const escolher = (h: string) => {
    onChange(h);
    setAberto(false);
  };

  return (
    <Popover open={aberto && !disabled} onOpenChange={setAberto}>
      <PopoverAnchor asChild>
        <div ref={ancora} className={cn('relative', className)}>
          <input
            id={id}
            aria-label={rotulo}
            type="text"
            inputMode="numeric"
            autoComplete="off"
            disabled={disabled}
            maxLength={5}
            placeholder={placeholder}
            value={texto}
            // O campo é controlado, então a digitação pela metade ("19:") também
            // sobe: é ela que aparece na tela. Quem grava usa `horaCompleta` e
            // guarda nulo enquanto a hora não fechar.
            onChange={(e) => onChange(mascaraHora(e.target.value))}
            onFocus={() => setAberto(true)}
            onClick={() => setAberto(true)}
            onKeyDown={(e) => { if (e.key === 'Escape' || e.key === 'Enter' || e.key === 'Tab') setAberto(false); }}
            className={cn(CLS, 'pr-9 tabular-nums')}
          />
          <button
            type="button"
            tabIndex={-1}
            disabled={disabled}
            aria-label="Escolher o horário na lista"
            onClick={() => setAberto((a) => !a)}
            className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-50"
          >
            <Clock className="h-4 w-4" />
          </button>
        </div>
      </PopoverAnchor>
      <PopoverContent
        align="start"
        className="w-[var(--radix-popover-trigger-width)] min-w-[232px] p-1.5"
        // O cursor fica no campo: dá para escolher na lista ou seguir digitando.
        onOpenAutoFocus={(e) => e.preventDefault()}
        onInteractOutside={(e) => {
          if (ancora.current?.contains(e.target as Node)) e.preventDefault();
        }}
      >
        <div ref={lista} role="listbox" aria-label="Horários" className="grid max-h-56 grid-cols-4 gap-1 overflow-y-auto">
          {visiveis.map((h) => (
            <button
              key={h}
              type="button"
              role="option"
              aria-selected={h === texto}
              data-hora={h}
              // Sem isto o campo perdia o foco antes do clique chegar ao botão.
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => escolher(h)}
              className={cn(
                'rounded-md px-1 py-1.5 text-[13px] tabular-nums text-foreground transition-colors hover:bg-muted',
                h === texto && 'bg-primary/15 font-semibold text-primary hover:bg-primary/20',
              )}
            >
              {h}
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}
