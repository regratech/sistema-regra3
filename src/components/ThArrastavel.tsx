// Cabeçalho de coluna que o ADMIN usa para mandar na tabela de ações.
//
// Duas coisas no mesmo lugar, como numa planilha:
//   ARRASTAR muda a ordem das COLUNAS (vale para todos os buffets);
//   CLICAR ordena as LINHAS por esta coluna (quando quem usa passa `onOrdenar`).
//
// Mesma mecânica dos blocos de etapa: arrasta e solta, a coluna alvo acende e
// a origem esmaece. A ordem vale para todos os buffets — por isso só admin.
//
// Nativas e personalizadas usam este mesmo cabeçalho: para quem arrasta, não
// há diferença entre mover "Status" e mover "Aprovação da arte".
import { useRef, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, GripVertical } from 'lucide-react';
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
  id, arrastar, className, children, onOrdenar, ordenacao = null,
}: {
  id: string;
  arrastar: ArrastarColuna;
  className?: string;
  children: ReactNode;
  /** Clique no cabeçalho: ordenar as linhas por esta coluna. Sem isto, só arrasta. */
  onOrdenar?: () => void;
  /** Esta coluna está mandando na ordem agora? Em que sentido? */
  ordenacao?: 'asc' | 'desc' | null;
}) {
  const { arrastada, sobre, setArrastada, setSobre, soltar, ativo } = arrastar;
  // Soltar o arrasto em cima da própria coluna dispara um clique em alguns
  // navegadores. Sem esta marca, reordenar colunas reordenava as linhas junto.
  const arrastou = useRef(false);

  if (!ativo) return <th className={className}>{children}</th>;

  return (
    <th
      draggable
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
        {ordenacao === 'asc' && <ArrowUp className="h-3 w-3 shrink-0 text-primary" />}
        {ordenacao === 'desc' && <ArrowDown className="h-3 w-3 shrink-0 text-primary" />}
      </span>
    </th>
  );
}
