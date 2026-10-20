// Campo de número da Precificação: guarda o texto enquanto a pessoa digita
// ("1," ainda não é número) e aceita vírgula ou ponto.
import { useEffect, useRef, useState, type InputHTMLAttributes } from 'react';
import { Texto } from '@/components/crm/Campos';
import { cn } from '@/lib/utils';

/** Aceita "1,25" e "1.25": o teclado do celular brasileiro manda a vírgula. */
const lerNumero = (texto: string): number => Number(texto.trim().replace(',', '.'));
const mostrar = (n: number | null | undefined) =>
  (n == null || Number.isNaN(n) ? '' : String(n).replace('.', ','));

/**
 * Campo de número que guarda o texto enquanto a pessoa digita ("1," ainda
 * não é número) e só manda o número quando ele fecha a conta.
 */
export default function CampoNumero({
  valor, onMudar, vazioVale = null, className, sufixo, ...resto
}: {
  valor: number | null;
  onMudar: (v: number | null) => void;
  vazioVale?: number | null;
  className?: string;
  sufixo?: string;
} & Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>) {
  const [texto, setTexto] = useState(mostrar(valor));
  const ultimo = useRef(valor);
  useEffect(() => {
    if (valor !== ultimo.current) { setTexto(mostrar(valor)); ultimo.current = valor; }
  }, [valor]);
  return (
    <div className="relative">
      <Texto
        inputMode="decimal"
        value={texto}
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => {
          const t = e.target.value;
          setTexto(t);
          const n = t.trim() === '' ? vazioVale : lerNumero(t);
          if (n === null || !Number.isNaN(n)) { ultimo.current = n; onMudar(n); }
        }}
        className={cn('text-right tabular-nums', className)}
        // O espaço do sufixo cresce com ele: "conv." não pode cair em cima do número.
        style={sufixo ? { paddingRight: `${0.9 + sufixo.length * 0.45}rem` } : undefined}
        {...resto}
      />
      {sufixo && (
        <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[12px] text-muted-foreground">{sufixo}</span>
      )}
    </div>
  );
}

