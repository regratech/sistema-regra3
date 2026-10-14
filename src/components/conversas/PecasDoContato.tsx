// Peças pequenas do painel e do cartão do contato: a seção que abre e fecha,
// a linha "rótulo | valor", o botão de copiar e os selos curtos. Só desenham:
// tudo chega por props.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Check, ChevronDown, Copy, History, UserCheck } from 'lucide-react';
import { cn } from '@/lib/utils';
import { ROTULO_DO_ESTADO, type EstadoConversa } from '@/lib/conversas';

const FOCO = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/40';

/** Seção do painel com o título que abre e fecha (como no Chatwoot). */
export function Secao({
  titulo, contagem, inicial = true, children,
}: {
  titulo: string;
  contagem?: number;
  inicial?: boolean;
  children: ReactNode;
}) {
  const [aberta, setAberta] = useState(inicial);
  return (
    <section className="border-t border-border first:border-t-0">
      <h3>
        <button
          type="button"
          onClick={() => setAberta((a) => !a)}
          aria-expanded={aberta}
          className={cn(
            'flex w-full items-center justify-between gap-2 bg-muted/50 px-3 py-1.5 text-left text-[12px] font-semibold text-muted-foreground transition-colors hover:bg-muted',
            FOCO,
          )}
        >
          <span className="flex items-center gap-1.5">
            {titulo}
            {contagem !== undefined && (
              <span className="rounded-full bg-muted px-1.5 text-[10.5px] tabular-nums leading-4 text-muted-foreground">
                {contagem}
              </span>
            )}
          </span>
          <ChevronDown className={cn('h-3.5 w-3.5 shrink-0 transition-transform', aberta && 'rotate-180')} aria-hidden="true" />
        </button>
      </h3>
      {aberta && <div className="px-3 pb-2.5 pt-2">{children}</div>}
    </section>
  );
}

/** A grade "rótulo | valor" das seções e do cartão. */
export const GRADE = 'grid grid-cols-[7.25rem_minmax(0,1fr)] gap-x-2 gap-y-1 text-[12.5px]';

export function Dado({ rotulo, children, className }: { rotulo: string; children: ReactNode; className?: string }) {
  return (
    <>
      <dt className="py-0.5 text-muted-foreground">{rotulo}</dt>
      <dd className={cn('flex min-w-0 items-center gap-1 py-0.5 text-foreground', className)}>{children}</dd>
    </>
  );
}

/**
 * Copia o texto. Sem permissão da área de transferência (http, navegador
 * antigo), o botão só avisa no próprio título: o texto continua à mostra para
 * copiar na mão.
 */
export function Copiar({ texto, rotulo = 'Copiar telefone' }: { texto: string; rotulo?: string }) {
  const [estado, setEstado] = useState<'parado' | 'copiado' | 'falhou'>('parado');
  const volta = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => () => clearTimeout(volta.current), []);
  if (!texto) return null;
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(texto);
      setEstado('copiado');
    } catch {
      setEstado('falhou');
    }
    clearTimeout(volta.current);
    volta.current = setTimeout(() => setEstado('parado'), 1800);
  };
  const titulo = estado === 'copiado' ? 'Copiado' : estado === 'falhou' ? 'Não foi possível copiar' : rotulo;
  return (
    <button
      type="button"
      onClick={() => void copiar()}
      aria-label={titulo}
      title={titulo}
      className={cn(
        'inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground',
        FOCO,
      )}
    >
      {estado === 'copiado' ? <Check className="h-3.5 w-3.5 text-success" /> : <Copy className="h-3.5 w-3.5" />}
    </button>
  );
}

/** "Cliente": o contato já é cliente do buffet (a conversa está ligada a um cadastro). */
export function SeloCliente({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center gap-1 rounded-full bg-petrol/10 px-1.5 py-px text-[10.5px] font-semibold text-petrol',
        className,
      )}
    >
      <UserCheck className="h-3 w-3" aria-hidden="true" />
      Cliente
    </span>
  );
}

/** O número do buffet que já foi trocado. */
export function SeloNumeroAnterior({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center gap-1 rounded-full bg-warning/10 px-1.5 py-px text-[10.5px] font-semibold text-warning',
        className,
      )}
    >
      <History className="h-3 w-3" aria-hidden="true" />
      Número anterior
    </span>
  );
}

const COR_DO_ESTADO: Record<EstadoConversa, string> = {
  robo: 'bg-primary/10 text-primary',
  aguardando_equipe: 'bg-warning/10 text-warning',
  equipe: 'bg-muted text-muted-foreground',
};

/** Quem está com a conversa. Só aparece com o robô ligado: sem ele toda conversa é da equipe. */
export function SeloDoEstado({ estado, className }: { estado: EstadoConversa; className?: string }) {
  return (
    <span className={cn('inline-flex shrink-0 items-center rounded-full px-1.5 py-px text-[10.5px] font-semibold', COR_DO_ESTADO[estado], className)}>
      {ROTULO_DO_ESTADO[estado]}
    </span>
  );
}
