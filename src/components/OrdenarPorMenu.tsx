// "Ordenar por" do CELULAR, nas tabelas de ações.
//
// No celular a etapa vira uma pilha de cartões, sem cabeçalho para clicar.
// Este botão faz o papel do cabeçalho: abre a lista das mesmas colunas do
// computador, e escolher uma é o mesmo que clicar nela lá (a coluna ativa
// mostra a seta e um novo toque inverte a direção, quem decide é quem usa).
// Mesmo menu dos filtros do app (o DropdownMenu do FiltroDropdown), em versão
// de ícone para caber no cabeçalho da etapa.
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';

export interface OrdenarPorMenuProps {
  colunas: Array<{ id: string; label: string }>;
  ordenacao: { colunaId: string; direcao: 'asc' | 'desc' } | null;
  onOrdenar: (colunaId: string) => void;
}

export default function OrdenarPorMenu({ colunas, ordenacao, onOrdenar }: OrdenarPorMenuProps) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          title="Ordenar"
          aria-label="Ordenar"
          className={cn(
            'inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors',
            'hover:bg-muted hover:text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30',
            ordenacao && 'text-primary',
          )}
        >
          <ArrowUpDown className="h-4 w-4" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-[190px]">
        {colunas.map((c) => {
          const ativa = ordenacao?.colunaId === c.id;
          const Seta = ordenacao?.direcao === 'desc' ? ArrowDown : ArrowUp;
          return (
            <DropdownMenuItem
              key={c.id}
              onSelect={() => onOrdenar(c.id)}
              aria-current={ativa ? 'true' : undefined}
              className={cn(
                'flex items-center justify-between gap-3 text-[13px]',
                ativa && 'font-semibold text-foreground',
              )}
            >
              <span className="truncate">{c.label}</span>
              {ativa && (
                <Seta
                  className="h-3.5 w-3.5 shrink-0 text-primary"
                  aria-label={ordenacao?.direcao === 'desc' ? 'decrescente' : 'crescente'}
                />
              )}
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
