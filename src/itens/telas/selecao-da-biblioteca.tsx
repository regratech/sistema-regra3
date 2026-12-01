// A seleção da Biblioteca da Regra 3 (30/11/2026): a caixa de cada linha, a marca "Já está no seu cadastro" e a
// faixa "Selecionar todos" acima da lista. As listas de sempre (itens, fichas, acervo) recebem a seleção como prop
// opcional: sem ela, ficam como eram. A caixa fica fora do botão da linha (botão dentro de botão não vale).
import type { ReactNode } from 'react';
import { Check } from 'lucide-react';
import { Checkbox } from '@/components/ui/checkbox';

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
 * "Selecionar todos" acima da lista: marca o que dá para copiar entre as linhas visíveis (a busca e os filtros
 * valem) e, com todas já marcadas, desmarca. Ao lado, quantos estão escolhidos (em qualquer tipo) e "Limpar".
 */
export function FaixaDaSelecao({ visiveis, marcados, onMarcar, onDesmarcar, onLimpar }: {
  /** As linhas visíveis que dá para copiar. */
  visiveis: readonly string[];
  marcados: ReadonlySet<string>;
  onMarcar: (ids: readonly string[]) => void;
  onDesmarcar: (ids: readonly string[]) => void;
  onLimpar: () => void;
}) {
  const marcadosVisiveis = visiveis.filter((id) => marcados.has(id)).length;
  const todos = visiveis.length > 0 && marcadosVisiveis === visiveis.length;
  const alguns = marcadosVisiveis > 0 && !todos;
  return (
    <div className="mb-2 flex min-h-8 items-center gap-2.5 px-4 text-[12.5px] text-muted-foreground">
      <label className="inline-flex cursor-pointer items-center gap-2 font-medium text-foreground">
        <Checkbox
          checked={todos ? true : alguns ? 'indeterminate' : false}
          disabled={visiveis.length === 0}
          onCheckedChange={() => (todos ? onDesmarcar(visiveis) : onMarcar(visiveis))}
          aria-label="Selecionar todos" // TEXTO NOVO
        />
        <span aria-hidden>Selecionar todos{/* TEXTO NOVO */}</span>
      </label>
      {marcados.size > 0 && (
        <>
          <span>{marcados.size === 1 ? '1 escolhido' : `${marcados.size} escolhidos` /* TEXTO NOVO */}</span>
          <button type="button" onClick={onLimpar} className="font-medium text-primary hover:underline">
            Limpar{/* TEXTO NOVO */}
          </button>
        </>
      )}
    </div>
  );
}
