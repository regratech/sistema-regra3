// A lista do acervo de materiais, separada por subcategoria, no mesmo desenho da
// lista dos itens comprados (prévia de 23/11/2026, parte 2).
//
// Recebe os materiais JÁ filtrados: busca, subcategoria, "sem preço" e "sem
// foto" são da página. Uma linha por material: a miniatura da foto (ou um ícone
// neutro), o nome com as medidas embaixo, o preço de compra, o preço para
// locação com o fator e a quantidade.
import { Image as IconeDeFoto } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { MarcaDeAtualizado } from '@/itens/telas/atualizacao-da-regra3';
import { LinhaSelecionavel, MarcaJaTem, type SelecaoNaLista } from '@/itens/telas/selecao-da-biblioteca';
import {
  agruparAcervo, precoDeLocacao, reais, rotuloDaQuantidade, rotuloDoFator, type ItemDeAcervo,
} from '@/itens/dominio/acervo';

// No celular ficam a miniatura, o nome e o preço para locação; compra e quantidade só a partir do `sm`.
const COLUNAS = 'grid-cols-[40px_minmax(0,1fr)_auto] sm:grid-cols-[40px_minmax(0,1fr)_96px_136px_56px]';

function MiniaturaDaFoto({ url }: { url: string | undefined }) {
  if (url) return <img src={url} alt="" loading="lazy" className="h-10 w-10 rounded-md border border-border object-cover" />;
  return (
    <span data-sem-foto className="flex h-10 w-10 items-center justify-center rounded-md bg-muted text-muted-foreground/60">
      <IconeDeFoto className="h-4 w-4" aria-hidden />
    </span>
  );
}

const SemPreco = () => <span className="font-medium text-warning">sem preço</span>; // TEXTO NOVO

export function ListaDoAcervo({
  itens, fotos, selecionado, onSelecionar, atualizado, jaTem, selecao,
}: {
  itens: ItemDeAcervo[];
  /** Link assinado de cada foto, pelo caminho no bucket. */
  fotos: Map<string, string>;
  selecionado: string | null;
  onSelecionar: (id: string) => void;
  /** A Regra 3 atualizou o material de que esta cópia veio (a linha leva a marca). */
  atualizado?: (id: string) => boolean;
  /** Na biblioteca: o buffet já copiou (a linha leva "Já está no seu cadastro"). */
  jaTem?: (id: string) => boolean;
  /** Na biblioteca: a caixa de seleção de cada linha (sem ela, a lista fica como sempre). */
  selecao?: SelecaoNaLista;
}) {
  const grupos = agruparAcervo(itens);

  return (
    <Card className="overflow-hidden shadow-none">
      {grupos.map((g) => (
        <section key={g.subcategoria} aria-label={g.subcategoria} className="border-t border-border first:border-t-0">
          <h3 className="flex gap-2 border-b border-border bg-secondary px-4 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            {g.subcategoria}
            <span className="font-medium">{g.itens.length}</span>
          </h3>
          <div className="divide-y divide-border/60">
            {g.itens.map((i) => {
              const locacao = precoDeLocacao(i);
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
                      COLUNAS,
                      marcada && 'bg-primary/10 shadow-[inset_3px_0_0_hsl(var(--primary))] hover:bg-primary/10',
                      !i.ativo && 'opacity-50',
                    )}
                  >
                    <MiniaturaDaFoto url={i.foto_caminho ? fotos.get(i.foto_caminho) : undefined} />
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
                      {i.medidas && <span className="block truncate text-[11px] text-muted-foreground">{i.medidas}</span>}
                    </span>
                    <span
                      className="hidden whitespace-nowrap text-right tabular-nums text-muted-foreground sm:block"
                      title="Preço de compra" // TEXTO NOVO
                    >
                      {i.preco_compra == null ? <SemPreco /> : reais(i.preco_compra)}
                    </span>
                    <span className="whitespace-nowrap text-right tabular-nums" title="Preço para locação" /* TEXTO NOVO */>
                      {locacao == null ? (
                        <SemPreco />
                      ) : (
                        <span className="font-medium text-foreground">{`${reais(locacao)} · ${rotuloDoFator(i.fator_locacao_pct)}`}</span>
                      )}
                    </span>
                    <span className="hidden text-right tabular-nums text-muted-foreground sm:block" title="Quantidade" /* TEXTO NOVO */>
                      {rotuloDaQuantidade(i.quantidade)}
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
