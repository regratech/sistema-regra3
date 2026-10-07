// O botão "Duplicar ação" das tabelas de ações (ver src/lib/duplicar-acao.ts).
// Fica ao lado da lixeira da linha, no mesmo tamanho dela.
import { Copy } from 'lucide-react';

interface Props {
  onClick: () => void;
  disabled?: boolean;
  /** As linhas do checklist do buffet usam o ícone menor (h-3.5) da lixeira delas. */
  pequeno?: boolean;
}

export default function BotaoDuplicarAcao({ onClick, disabled, pequeno }: Props) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title="Duplicar ação"
      aria-label="Duplicar ação"
      className={`${pequeno ? 'p-1' : 'rounded-md p-1.5'} text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary disabled:pointer-events-none disabled:opacity-40`}
    >
      <Copy className={pequeno ? 'h-3.5 w-3.5' : 'h-4 w-4'} />
    </button>
  );
}
