// Cabeçalho de coluna que o ADMIN usa para mandar na tabela de ações.
//
// Duas coisas no mesmo lugar, como numa planilha:
//   ARRASTAR muda a ordem das COLUNAS (vale para todos os buffets; só com
//     `arrastar.ativo`, que é do admin);
//   CLICAR ordena as LINHAS por esta coluna (quando quem usa passa `onOrdenar`,
//     com ou sem o arrastar ligado).
//
// Mesma mecânica dos blocos de etapa: arrasta e solta, a coluna alvo acende e
// a origem esmaece. A ordem vale para todos os buffets — por isso só admin.
//
// Nativas e personalizadas usam este mesmo cabeçalho: para quem arrasta, não
// há diferença entre mover "Status" e mover "Aprovação da arte".
import { useRef, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, GripVertical, Trash2 } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface ArrastarColuna {
  /** Coluna sendo arrastada agora (null = ninguém). */
  arrastada: string | null;
  /** Coluna sob o cursor. */
  sobre: string | null;
  setArrastada: (id: string | null) => void;
  setSobre: (id: string | null) => void;
  /** Grava a nova ordem: mover `origem` para a posição de `destino`. */
  soltar: (destinoId: string) => void;
  ativo: boolean;
}

export default function ThArrastavel({
  id, arrastar, className, children, onOrdenar, ordenacao = null, onExcluir,
}: {
  id: string;
  arrastar: ArrastarColuna;
  className?: string;
  children: ReactNode;
  /** Clique no cabeçalho: ordenar as linhas por esta coluna. Sem isto, só arrasta. */
  onOrdenar?: () => void;
  /** Esta coluna está mandando na ordem agora? Em que sentido? */
  ordenacao?: 'asc' | 'desc' | null;
  /**
   * Lixeira da coluna (só o admin, só nas colunas criadas por ele). Quem usa
   * confirma antes de apagar: aqui é só o botão.
   */
  onExcluir?: () => void;
}) {
  const { arrastada, sobre, setArrastada, setSobre, soltar, ativo } = arrastar;
  // Soltar o arrasto em cima da própria coluna dispara um clique em alguns
  // navegadores. Sem esta marca, reordenar colunas reordenava as linhas junto.
  const arrastou = useRef(false);

  // Aparece ao passar o mouse na coluna (ou ao chegar nela pelo teclado), para
  // não encher o cabeçalho de lixeiras. O clique não ordena nem arrasta.
  const lixeira = onExcluir && (
    <button
      type="button"
      draggable={false}
      onDragStart={(e) => { e.preventDefault(); e.stopPropagation(); }}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => { e.stopPropagation(); onExcluir(); }}
      onKeyDown={(e) => e.stopPropagation()}
      title="Excluir esta coluna"
      aria-label="Excluir esta coluna"
      className="ml-0.5 shrink-0 rounded p-0.5 text-destructive/60 opacity-0 transition-opacity hover:bg-destructive/10 hover:text-destructive focus:opacity-100 focus:outline-none group-hover:opacity-100"
    >
      <Trash2 className="h-3 w-3" />
    </button>
  );

  // Ordenar e arrastar são coisas separadas desde 06/10/2026: o buffet ordena
  // as linhas da etapa dele pelo cabeçalho, mas a ordem das COLUNAS continua
  // do admin. Sem `ativo`, o cabeçalho só não é arrastável.
  if (!ativo) {
    if (!onOrdenar) {
      return (
        <th className={cn('group', className)}>
          <span className="inline-flex items-center gap-1">{children}{lixeira}</span>
        </th>
      );
    }
    const SetaDaOrdem = ordenacao === 'asc' ? ArrowUp : ordenacao === 'desc' ? ArrowDown : ArrowUpDown;
    return (
      <th
        onClick={onOrdenar}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOrdenar(); }
        }}
        tabIndex={0}
        aria-sort={ordenacao === 'asc' ? 'ascending' : ordenacao === 'desc' ? 'descending' : 'none'}
        title="Clique para ordenar as linhas por esta coluna"
        className={cn(
          'group cursor-pointer select-none transition-colors hover:text-foreground',
          ordenacao && 'text-foreground',
          className,
        )}
      >
        <span className="inline-flex items-center gap-1">
          {children}
          <SetaDaOrdem className={cn('h-3 w-3 shrink-0', ordenacao ? 'text-primary' : 'opacity-40')} />
          {lixeira}
        </span>
      </th>
    );
  }

  // A mesma seta do cabeçalho só clicável: sem ela o admin não via que a
  // coluna ordena (só aparecia a seta da coluna que já mandava).
  const SetaDoAdmin = ordenacao === 'asc' ? ArrowUp : ordenacao === 'desc' ? ArrowDown : ArrowUpDown;
  return (
    <th
      draggable
      aria-sort={onOrdenar ? (ordenacao === 'asc' ? 'ascending' : ordenacao === 'desc' ? 'descending' : 'none') : undefined}
      onDragStart={(e) => { e.stopPropagation(); arrastou.current = true; setArrastada(id); }}
      onDragEnd={() => {
        setArrastada(null);
        setSobre(null);
        setTimeout(() => { arrastou.current = false; }, 0);
      }}
      onDragOver={(e) => { if (arrastada) { e.preventDefault(); setSobre(id); } }}
      onDragLeave={() => { if (sobre === id) setSobre(null); }}
      onDrop={(e) => { e.preventDefault(); soltar(id); }}
      onClick={() => { if (!arrastou.current) onOrdenar?.(); }}
      title={onOrdenar
        ? 'Clique para ordenar as linhas por esta coluna · arraste para mudar a ordem das colunas'
        : 'Arraste para mudar a ordem das colunas'}
      className={cn(
        'group cursor-grab select-none transition-colors active:cursor-grabbing',
        sobre === id && arrastada !== id && 'bg-primary/10 ring-2 ring-inset ring-primary',
        arrastada === id && 'opacity-40',
        ordenacao && 'text-foreground',
        className,
      )}
    >
      <span className="inline-flex items-center gap-1">
        <GripVertical className="h-3 w-3 shrink-0 text-muted-foreground/0 transition-colors group-hover:text-muted-foreground/60" />
        {children}
        {onOrdenar && (
          <SetaDoAdmin className={cn('h-3 w-3 shrink-0', ordenacao ? 'text-primary' : 'opacity-40')} />
        )}
        {lixeira}
      </span>
    </th>
  );
}
