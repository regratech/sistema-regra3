// O chip de status do número, no topo da lista: a equipe sabe na hora se as
// conversas estão chegando ("Conectado") ou se o espelho parou.
import { cn } from '@/lib/utils';
import {
  checklistPendente, reconectando, rotuloDoStatus, statusNaTela, type NumeroWhatsApp, type StatusNumero,
} from '@/lib/conversas';

// Cores pelo significado da paleta: conectado é o "feito" (success), esperando
// o QR é atenção (warning), parado é erro (destructive).
const COR: Record<StatusNumero, string> = {
  conectado: 'border-success/40 bg-success/10 text-success',
  aguardando_qr: 'border-warning/40 bg-warning/10 text-warning',
  desconectado: 'border-destructive/40 bg-destructive/5 text-destructive',
  numero_diferente: 'border-destructive/40 bg-destructive/5 text-destructive',
  recusado: 'border-destructive/40 bg-destructive/5 text-destructive',
  nao_conectado: 'border-border bg-muted text-muted-foreground',
};

const BOLINHA: Record<StatusNumero, string> = {
  conectado: 'bg-success',
  aguardando_qr: 'bg-warning',
  desconectado: 'bg-destructive',
  numero_diferente: 'bg-destructive',
  recusado: 'bg-destructive',
  nao_conectado: 'bg-muted-foreground/60',
};

/** O motivo sem o ponto final: o título junta outra frase depois dele. */
const semPontoFinal = (s: string) => s.replace(/[.\s]+$/, '');

export default function StatusDoNumero({
  numero, onClick, className,
}: {
  numero: (Pick<NumeroWhatsApp, 'status' | 'telefone' | 'status_motivo'> & { checklist_aceito_em?: string | null })
    | null | undefined;
  /** Quem administra abre o diálogo do número pelo próprio chip. */
  onClick?: () => void;
  className?: string;
}) {
  // A trava de número saiu: `numero_diferente` aparece como desconectado.
  const status = statusNaTela(numero?.status);
  // O checklist pendente (outro celular conectou sem o "Trocar de número") só
  // aparece no chip de quem administra, que é o que abre o diálogo para
  // confirmar: para o resto da equipe o número só está conectado.
  const pendente = !!onClick && checklistPendente(numero);
  // Religando sozinho ou com o checklist pendente: continua conectado, mas
  // pede atenção.
  const cor: StatusNumero = reconectando(numero) || pendente ? 'aguardando_qr' : status;
  const rotulo = rotuloDoStatus(numero);
  const texto = pendente ? `${reconectando(numero) ? 'Reconectando' : 'Conectado'} · checklist pendente` : rotulo;
  const classes = cn(
    'inline-flex min-w-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-[12px] font-medium',
    COR[cor],
    onClick && 'transition-opacity hover:opacity-80 focus:outline-none focus:ring-2 focus:ring-primary/30',
    className,
  );
  const conteudo = (
    <>
      <span className={cn('h-2 w-2 shrink-0 rounded-full', BOLINHA[cor])} />
      <span className="truncate">{texto}</span>
    </>
  );
  // O motivo da trava antiga ("não é o número deste buffet") não vale mais.
  const motivo = numero?.status_motivo && !reconectando(numero) && numero.status !== 'numero_diferente'
    ? semPontoFinal(numero.status_motivo) : '';
  // Com a pendência, o título diz de qual número (o texto do chip não cabe os dois).
  const titulo = pendente ? `${rotulo}, checklist pendente` : motivo ? `${texto}: ${motivo}` : texto;

  return onClick ? (
    <button type="button" onClick={onClick} title={`${titulo}. Abrir o WhatsApp do buffet`} className={classes}>
      {conteudo}
    </button>
  ) : (
    <span title={titulo} className={classes} role="status">{conteudo}</span>
  );
}
