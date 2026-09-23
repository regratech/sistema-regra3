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
// Valor: 'HH:MM' (o mesmo formato que o Postgres grava em `time`), ou '' quando
// vazio. A hora que vem do banco chega como 'HH:MM:SS' e é aparada na entrada.
import { cn } from '@/lib/utils';
import { horaCurta, mascaraHora } from '@/lib/hora';

const CLS =
  'glass-input w-full rounded-lg px-3 py-2 text-[13.5px] text-foreground ' +
  'placeholder:text-muted-foreground/60 focus:outline-none focus:ring-2 focus:ring-primary/30';

export default function CampoHora({
  value, onChange, placeholder = 'Ex.: 19:30', className, id, disabled,
}: {
  /** 'HH:MM' (ou 'HH:MM:SS', que é aparado). */
  value: string | null | undefined;
  /** Devolve 'HH:MM' quando a hora está completa, ou '' quando o campo está vazio. */
  onChange: (valor: string) => void;
  placeholder?: string;
  className?: string;
  id?: string;
  disabled?: boolean;
}) {
  return (
    <input
      id={id}
      type="text"
      inputMode="numeric"
      autoComplete="off"
      disabled={disabled}
      maxLength={5}
      placeholder={placeholder}
      value={horaCurta(value)}
      // O campo é controlado, então a digitação pela metade ("19:") também
      // sobe: é ela que aparece na tela. Quem grava usa `horaCompleta` e
      // guarda nulo enquanto a hora não fechar.
      onChange={(e) => onChange(mascaraHora(e.target.value))}
      className={cn(CLS, className)}
    />
  );
}
