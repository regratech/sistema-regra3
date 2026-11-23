import { X } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { cn } from '@/lib/utils';
import { textoDosSelecionados } from './selecao-em-lote-regras';

/** A contagem da seleção, forte quando há algum selecionado. */
export function ContagemDaSelecao({ quantos }: { quantos: number }) {
  return (
    <p role="status" className={cn('whitespace-nowrap text-[13px] tabular-nums', quantos > 0 ? 'font-semibold text-foreground' : 'text-muted-foreground')}>
      {textoDosSelecionados(quantos)}
    </p>
  );
}

/**
 * A barra da seleção das listas do ADM (Produtos, 10/11/2026; Receitas desde 10/11/2026), como em Pedidos: "Selecionar
 * todos os visíveis" e a contagem sempre à mão; as ações (`children`) e "Limpar seleção" só com algum selecionado.
 */
export function BarraDaSelecao({
  visiveis,
  selecionados,
  ocupado = false,
  aoMarcarTodos,
  aoLimpar,
  children,
}: {
  visiveis: number;
  selecionados: number;
  ocupado?: boolean;
  aoMarcarTodos(sim: boolean): void;
  aoLimpar(): void;
  children: ReactNode;
}) {
  const todos = visiveis > 0 && selecionados === visiveis;
  return (
    <div
      className={cn(
        'mb-4 flex min-h-11 flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border px-3 py-1.5 transition-colors',
        selecionados > 0 ? 'border-primary/30 bg-accent/70 shadow-sm' : 'border-transparent',
      )}
    >
      <label className={cn('inline-flex select-none items-center gap-2.5 text-[13px] font-medium', ocupado ? 'cursor-not-allowed opacity-60' : 'cursor-pointer')}>
        <Checkbox
          checked={todos ? true : selecionados > 0 ? 'indeterminate' : false}
          disabled={ocupado}
          onCheckedChange={(marcado) => aoMarcarTodos(marcado === true)}
        />
        Selecionar todos os visíveis
      </label>
      <ContagemDaSelecao quantos={selecionados} />
      {selecionados > 0 && (
        <div role="group" aria-label="Ações em lote" className="flex w-full flex-wrap items-center gap-2 sm:ml-auto sm:w-auto">
          {children}
          <span aria-hidden className="mx-0.5 hidden h-5 w-px bg-foreground/20 sm:block" />
          <Button variant="ghost" size="sm" className="flex-1 sm:flex-none" onClick={aoLimpar}>
            <X aria-hidden />
            Limpar seleção
          </Button>
        </div>
      )}
    </div>
  );
}

const PILULA =
  'shrink-0 whitespace-nowrap rounded-full border px-3.5 py-1.5 text-[13px] transition-colors hover:border-primary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

/**
 * Os atalhos de categoria (de Receitas; em Produtos desde 10/11/2026): "Todas" e uma pílula por categoria, que filtram a
 * lista da aba. `nome` dá o texto de uma categoria (a receita antiga sem categoria aparece como "Sem categoria").
 */
export function PilulasDeCategoria({
  categorias,
  ativa,
  aoEscolher,
  nome = (c) => c,
  className,
}: {
  categorias: readonly string[];
  ativa: string | null;
  aoEscolher(c: string | null): void;
  nome?(c: string): string;
  className?: string;
}) {
  return (
    <nav aria-label="Categorias" className={cn('-mx-4 mb-6 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0', className)}>
      {[null, ...categorias].map((c) => (
        <button
          key={c === null ? 'todas' : `categoria:${c}`}
          type="button"
          aria-pressed={ativa === c}
          onClick={() => aoEscolher(c)}
          className={cn(PILULA, ativa === c ? 'border-primary bg-accent font-semibold text-accent-foreground' : 'bg-card text-muted-foreground')}
        >
          {c === null ? 'Todas' : nome(c)}
        </button>
      ))}
    </nav>
  );
}
