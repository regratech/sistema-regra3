import { ArrowDown, ArrowUp, ArrowUpDown, RotateCcw } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface Ordem<C extends string> {
  campo: C;
  asc: boolean;
}

/** Clicar na coluna ativa alterna a direção; em outra coluna, começa crescente. */
export function alternarOrdem<C extends string>(atual: Ordem<C>, campo: C): Ordem<C> {
  return atual.campo === campo ? { campo, asc: !atual.asc } : { campo, asc: true };
}

type Valor = string | number | null | undefined;

/**
 * Comparador para `Array.sort`. Texto compara ignorando acento e caixa;
 * vazio vai sempre para o fim, independentemente da direção — item sem dado
 * no topo da lista só atrapalha quem está procurando.
 */
export function compararPor<T>(valor: (x: T) => Valor, asc: boolean) {
  return (a: T, b: T) => {
    const va = valor(a);
    const vb = valor(b);
    const vazioA = va === null || va === undefined || va === '';
    const vazioB = vb === null || vb === undefined || vb === '';
    if (vazioA && vazioB) return 0;
    if (vazioA) return 1;
    if (vazioB) return -1;

    const cmp = typeof va === 'number' && typeof vb === 'number'
      ? va - vb
      : String(va).localeCompare(String(vb), 'pt-BR', { sensitivity: 'base', numeric: true });

    return asc ? cmp : -cmp;
  };
}

/** A dica de quem não passa `dicas`: serve a qualquer coluna. */
const DICA_PADRAO: [string, string] = ['crescente', 'decrescente'];

/**
 * Cabeçalho de coluna que ordena a tabela.
 *
 * `dicas` traz, por campo, o que o PRÓXIMO clique fará — [crescente, decrescente]
 * — para o tooltip explicar em vez de deixar o usuário adivinhar. É opcional:
 * sem ela (ou sem a do campo), o tooltip diz "crescente" ou "decrescente".
 */
export default function ThOrd<C extends string>({
  campo, label, cls = '', ordem, onOrdenar, dicas,
}: {
  campo: C;
  label: string;
  cls?: string;
  ordem: Ordem<C>;
  onOrdenar: (campo: C) => void;
  dicas?: Partial<Record<C, [string, string]>>;
}) {
  const ativo = ordem.campo === campo;
  const Icon = !ativo ? ArrowUpDown : ordem.asc ? ArrowUp : ArrowDown;
  const dica = dicas?.[campo] ?? DICA_PADRAO;

  return (
    <th className={cn('px-4 py-2.5', cls)}>
      <button
        type="button"
        onClick={() => onOrdenar(campo)}
        title={`Ordenar: ${dica[ativo && ordem.asc ? 1 : 0]}`}
        // uppercase/tracking explícitos: <button> não herda text-transform do <tr>
        className={cn(
          'inline-flex items-center gap-1 whitespace-nowrap text-[12px] font-semibold uppercase tracking-wide transition-colors hover:text-foreground',
          ativo && 'text-foreground'
        )}
      >
        {label}
        <Icon className={cn('h-3 w-3 shrink-0', ativo ? 'text-primary' : 'opacity-40')} />
      </button>
    </th>
  );
}

/**
 * "Voltar à ordem padrão": apaga a ordem que o usuário escolheu e a tabela
 * volta à do admin (ou à do sistema). Discreto de propósito: só aparece quando
 * existe a ordem dele, e é um ícone, não mais um botão disputando a barra.
 */
export function BotaoOrdemPadrao({
  visivel, onClick, className,
}: {
  visivel: boolean;
  onClick: () => void;
  className?: string;
}) {
  if (!visivel) return null;
  return (
    <button
      type="button"
      onClick={onClick}
      title="Voltar à ordem padrão"
      aria-label="Voltar à ordem padrão"
      className={cn(
        'inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground',
        className,
      )}
    >
      <RotateCcw className="h-3.5 w-3.5" />
    </button>
  );
}
