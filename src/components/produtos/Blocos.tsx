// Os blocos por categoria das listas de Produtos e de Receitas: cada categoria
// abre e fecha no título dela (pedido do dono, 13/10/2026). O estado de aberto
// e fechado está em src/hooks/use-blocos.ts.
import { ChevronRight, ChevronsDownUp, ChevronsUpDown } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';

/** A linha de título de uma categoria, que abre e fecha o bloco. */
export function LinhaDoBloco({
  categoria, quantidade, aberto, colunas, onAlternar,
}: {
  categoria: string;
  quantidade: number;
  aberto: boolean;
  /** Quantas colunas a tabela tem: o título ocupa a linha inteira. */
  colunas: number;
  onAlternar: () => void;
}) {
  return (
    <tr className="bg-muted/30">
      <td colSpan={colunas} className="p-0">
        <button
          type="button"
          aria-expanded={aberto}
          onClick={onAlternar}
          className="flex w-full items-center gap-1.5 px-2 py-2 text-left text-[12px] font-semibold uppercase tracking-wide text-foreground transition-colors hover:bg-muted/60 sm:px-3"
        >
          <ChevronRight
            className={cn('h-4 w-4 shrink-0 text-muted-foreground transition-transform', aberto && 'rotate-90')}
            aria-hidden
          />
          {categoria}
          <span className="font-normal normal-case tracking-normal text-muted-foreground">{quantidade}</span>
        </button>
      </td>
    </tr>
  );
}

/** O botão do cabeçalho da tabela que abre ou recolhe todas as categorias. */
export function BotaoDosBlocos({ todasAbertas, onClick }: { todasAbertas: boolean; onClick: () => void }) {
  const rotulo = todasAbertas ? 'Recolher todas as categorias' : 'Expandir todas as categorias';
  return (
    <Button
      variant="ghost"
      size="icon"
      className="-my-1.5 h-8 w-8 text-muted-foreground"
      title={rotulo}
      aria-label={rotulo}
      onClick={onClick}
    >
      {todasAbertas ? <ChevronsDownUp className="h-4 w-4" /> : <ChevronsUpDown className="h-4 w-4" />}
    </Button>
  );
}
