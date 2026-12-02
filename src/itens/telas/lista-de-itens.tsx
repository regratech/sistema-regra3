// A lista de um tipo de item comprado (Alimentos, Bebidas ou Suprimentos),
// separada por categoria, como na prévia de 23/11/2026 (parte 2).
//
// Recebe os itens JÁ filtrados: busca, categoria e preço são da página. Aqui
// fica só o desenho: o grupo de cada categoria com a contagem e uma linha por
// item com nome e código, unidade, FC (fora em suprimento), preço por unidade
// com o detalhe e o fornecedor preferido.
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { MarcaDeAtualizado } from '@/itens/telas/atualizacao-da-regra3';
import { LinhaSelecionavel, MarcaJaTem, type SelecaoNaLista } from '@/itens/telas/selecao-da-biblioteca';
import {
  agruparPorCategoria, rotuloDoPreco, situacaoDoPreco, type ItemComprado, type TipoDeItem,
} from '@/itens/dominio/itens';

/** "FC 1,35": sempre com duas casas, nem mais nem menos, como na prévia ("FC 1,00"). */
const rotuloDoFc = (fc: number) =>
  `FC ${fc.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

// No celular ficam o nome e o preço; unidade, FC e fornecedor só a partir do `sm`.
// Suprimento não tem FC: a coluna sai do grid.
const COLUNAS_COM_FC = 'grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[minmax(0,1fr)_44px_62px_128px_130px]';
const COLUNAS_SEM_FC = 'grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[minmax(0,1fr)_44px_128px_130px]';

export function ListaDeItens({
  tipo, itens, nomeDoPreferido, selecionado, onSelecionar, atualizado, jaTem, selecao,
}: {
  tipo: TipoDeItem;
  itens: ItemComprado[];
  nomeDoPreferido: (itemId: string) => string | null;
  selecionado: string | null;
  onSelecionar: (id: string) => void;
  /** A Regra 3 atualizou o item de que esta cópia veio (a linha leva a marca). */
  atualizado?: (id: string) => boolean;
  /** Na biblioteca: o buffet já copiou (a linha leva "Já está no seu cadastro"). */
  jaTem?: (id: string) => boolean;
  /** Na biblioteca: a caixa de seleção de cada linha (sem ela, a lista fica como sempre). */
  selecao?: SelecaoNaLista;
}) {
  const comFc = tipo !== 'suprimento';
  const colunas = comFc ? COLUNAS_COM_FC : COLUNAS_SEM_FC;
  const grupos = agruparPorCategoria(itens);

  return (
    <Card className="overflow-hidden shadow-none">
      {grupos.map((g) => (
        <section key={g.categoria} aria-label={g.categoria} className="border-t border-border first:border-t-0">
          <h3 className="flex gap-2 border-b border-border bg-secondary px-4 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            {g.categoria}
            <span className="font-medium">{g.itens.length}</span>
          </h3>
          <div className="divide-y divide-border/60">
            {g.itens.map((i) => {
              const preco = rotuloDoPreco(i);
              const semPreco = situacaoDoPreco(i) === 'sem';
              const preferido = nomeDoPreferido(i.id);
              const marcada = selecionado === i.id;
              return (
                <LinhaSelecionavel key={i.id} selecao={selecao} id={i.id} nome={i.nome}>
                  <button
                    type="button"
                    data-linha
                    aria-pressed={marcada}
                    onClick={() => onSelecionar(i.id)}
                    className={cn(
                      'grid w-full items-center gap-2.5 px-4 py-2 text-left text-[13px] transition-colors',
                      'hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
                      colunas,
                      marcada && 'bg-primary/10 shadow-[inset_3px_0_0_hsl(var(--primary))] hover:bg-primary/10',
                      !i.ativo && 'opacity-50',
                    )}
                  >
                    <span className="min-w-0">
                      <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5">
                        <span className="max-w-full truncate font-medium text-foreground" title={i.nome}>{i.nome}</span>
                        {atualizado?.(i.id) && <MarcaDeAtualizado />}
                        {jaTem?.(i.id) && <MarcaJaTem />}
                        {!i.ativo && (
                          <span className="inline-flex h-4 shrink-0 items-center rounded-md bg-muted px-1.5 text-[10.5px] font-medium text-muted-foreground">
                            Inativo{/* TEXTO NOVO */}
                          </span>
                        )}
                      </span>
                      {i.codigo && <span className="block truncate text-[11px] text-muted-foreground">{i.codigo}</span>}
                    </span>
                    <span className="hidden text-right tabular-nums text-muted-foreground sm:block">{i.unidade}</span>
                    {comFc && (
                      <span className="hidden whitespace-nowrap text-right tabular-nums text-muted-foreground sm:block">
                        {i.fc != null ? rotuloDoFc(i.fc) : 'sem FC' /* TEXTO NOVO */}
                      </span>
                    )}
                    <span className="text-right tabular-nums leading-tight">
                      {semPreco ? (
                        <span className="font-medium text-warning">{preco.principal}</span>
                      ) : (
                        <>
                          <span className="block whitespace-nowrap font-medium text-foreground">{preco.principal}</span>
                          {preco.detalhe && (
                            <span className="block truncate text-[11px] text-muted-foreground">{preco.detalhe}</span>
                          )}
                        </>
                      )}
                    </span>
                    <span
                      className="hidden truncate text-[12.5px] text-muted-foreground sm:block"
                      title={preferido ?? undefined}
                    >
                      {preferido ?? '—'}
                    </span>
                  </button>
                </LinhaSelecionavel>
              );
            })}
          </div>
        </section>
      ))}
    </Card>
  );
}
