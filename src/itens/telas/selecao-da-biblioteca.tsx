// A seleção da Biblioteca da Regra 3 (30/11/2026): a caixa de cada linha, a marca "Já está no seu cadastro" e a
// faixa "Selecionar todos" acima da lista. As listas de sempre (itens, fichas, acervo) recebem a seleção como prop
// opcional: sem ela, ficam como eram. A caixa fica fora do botão da linha (botão dentro de botão não vale).
import type { ReactNode } from 'react';
import { Check } from 'lucide-react';
import { Checkbox } from '@/components/ui/checkbox';
import { cn } from '@/lib/utils';

/** A seleção que a página passa para a lista. */
export interface SelecaoNaLista {
  marcado: (id: string) => boolean;
  /** Dá para escolher esta linha? (o que o buffet já tem, não) */
  podeMarcar: (id: string) => boolean;
  onAlternar: (id: string) => void;
}

/** A linha da lista com a caixa à esquerda; sem seleção, só a linha. */
export function LinhaSelecionavel({ selecao, id, nome, children }: {
  selecao?: SelecaoNaLista;
  id: string;
  nome: string;
  children: ReactNode;
}) {
  if (!selecao) return <>{children}</>;
  return (
    <div className="flex items-stretch">
      <span className="flex w-9 shrink-0 items-center justify-end">
        {selecao.podeMarcar(id) && (
          <Checkbox
            checked={selecao.marcado(id)}
            onCheckedChange={() => selecao.onAlternar(id)}
            aria-label={`Selecionar ${nome}`} // TEXTO NOVO
          />
        )}
      </span>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

/** O que o buffet já copiou. */
export function MarcaJaTem() {
  return (
    <span
      data-ja-tem
      className="inline-flex h-4 shrink-0 items-center gap-1 rounded-md bg-success/10 px-1.5 text-[10.5px] font-medium text-success"
    >
      <Check className="h-2.5 w-2.5" aria-hidden />
      Já está no seu cadastro{/* TEXTO NOVO */}
    </span>
  );
}

/**
 * A faixa acima da lista: "Selecionar todos" (só com a lista à vista) marca o que dá para copiar entre as linhas
 * visíveis (a busca e os filtros valem) e, com todas já marcadas, desmarca. Ao lado, o que está escolhido em todos
 * os tipos ("2 alimentos, 1 ficha") e "Limpar". A página mostra a faixa também com o tipo vazio e com algo aberto,
 * enquanto houver algo escolhido: a escolha de outro tipo nunca fica escondida.
 */
export function FaixaDaSelecao({ visiveis, marcados, resumo, onMarcar, onDesmarcar, onLimpar }: {
  /** As linhas visíveis que dá para copiar; sem elas (nada listado), sem "Selecionar todos". */
  visiveis?: readonly string[];
  marcados: ReadonlySet<string>;
  /** O que está escolhido, por tipo ("2 alimentos, 1 ficha"). */
  resumo: string;
  onMarcar: (ids: readonly string[]) => void;
  onDesmarcar: (ids: readonly string[]) => void;
  onLimpar: () => void;
}) {
  const marcadosVisiveis = visiveis?.filter((id) => marcados.has(id)).length ?? 0;
  const todos = !!visiveis && visiveis.length > 0 && marcadosVisiveis === visiveis.length;
  const alguns = marcadosVisiveis > 0 && !todos;
  return (
    <section
      aria-label="Escolhidos para copiar" // TEXTO NOVO
      className={cn(
        'mb-2 flex min-h-8 flex-wrap items-center gap-x-2.5 gap-y-1 text-[12.5px] text-muted-foreground',
        !visiveis && 'px-4',
      )}
    >
      {visiveis && (
        <label className="inline-flex cursor-pointer items-center font-medium text-foreground">
          {/* A mesma coluna da caixa das linhas: 1px da borda do cartão + a coluna de 36px; o texto, no px-4 da linha. */}
          <span className="ml-px flex w-9 shrink-0 justify-end">
            <Checkbox
              checked={todos ? true : alguns ? 'indeterminate' : false}
              disabled={visiveis.length === 0}
              onCheckedChange={() => (todos ? onDesmarcar(visiveis) : onMarcar(visiveis))}
              aria-label="Selecionar todos" // TEXTO NOVO
            />
          </span>
          <span aria-hidden className="pl-4">Selecionar todos{/* TEXTO NOVO */}</span>
        </label>
      )}
      {marcados.size > 0 && (
        <>
          <span>{resumo}</span>
          <button type="button" onClick={onLimpar} className="font-medium text-primary hover:underline">
            Limpar{/* TEXTO NOVO */}
          </button>
        </>
      )}
    </section>
  );
}
