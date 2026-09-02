// Cabeçalho de coluna que o ADMIN arrasta para reordenar a tabela de ações.
//
// Mesma mecânica dos blocos de etapa: arrasta e solta, a coluna alvo acende e
// a origem esmaece. A ordem vale para todos os buffets — por isso só admin.
//
// Nativas e personalizadas usam este mesmo cabeçalho: para quem arrasta, não
// há diferença entre mover "Status" e mover "Aprovação da arte".
import type { ReactNode } from 'react';
import { GripVertical } from 'lucide-react';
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
  id, arrastar, className, children,
}: {
  id: string;
  arrastar: ArrastarColuna;
  className?: string;
  children: ReactNode;
}) {
  const { arrastada, sobre, setArrastada, setSobre, soltar, ativo } = arrastar;

  if (!ativo) return <th className={className}>{children}</th>;

  return (
    <th
      draggable
      onDragStart={(e) => { e.stopPropagation(); setArrastada(id); }}
      onDragEnd={() => { setArrastada(null); setSobre(null); }}
      onDragOver={(e) => { if (arrastada) { e.preventDefault(); setSobre(id); } }}
      onDragLeave={() => { if (sobre === id) setSobre(null); }}
      onDrop={(e) => { e.preventDefault(); soltar(id); }}
      title="Arraste para mudar a ordem das colunas"
      className={cn(
        'group cursor-grab select-none transition-colors active:cursor-grabbing',
        sobre === id && arrastada !== id && 'bg-primary/10 ring-2 ring-inset ring-primary',
        arrastada === id && 'opacity-40',
        className,
      )}
    >
      <span className="inline-flex items-center gap-1">
        <GripVertical className="h-3 w-3 shrink-0 text-muted-foreground/0 transition-colors group-hover:text-muted-foreground/60" />
        {children}
      </span>
    </th>
  );
}
