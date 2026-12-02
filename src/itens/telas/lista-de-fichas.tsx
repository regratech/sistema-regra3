// A lista das fichas técnicas (pratos) ou dos preparos, separada por categoria,
// no mesmo jeito da lista dos itens comprados (passo 1).
//
// Recebe as fichas JÁ filtradas e a conta de cada uma: busca, categoria e
// situação são da página. Cada linha mostra o nome, o rendimento, a porção (só
// prato) e, à direita, o custo por convidado (prato) ou por unidade (preparo).
// Custo com linha sem preço vira "sem preço": conta parcial não passa por certa.
import type { ReactNode } from 'react';
import { Card } from '@/components/ui/card';
import { brl } from '@/lib/financeiro';
import { cn } from '@/lib/utils';
import { MarcaDeAtualizado } from '@/itens/telas/atualizacao-da-regra3';
import { LinhaSelecionavel, MarcaJaTem, type SelecaoNaLista } from '@/itens/telas/selecao-da-biblioteca';
import type { Unidade } from '@/encomendas/dominio/insumos';
import {
  agruparFichas, custoPorUnidadeDeExibicao, porcaoDeExibicao, quantidadeDeExibicao, type FichaCalculada, type FichaTecnica,
} from '@/itens/dominio/fichas';

const numero = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 3 });

/** "5 kg" (5000 g sobe para kg), "180 g", "0,5 kg". */
function rotuloDaQuantidade(quantidade: number, unidade: Unidade): string {
  const q = quantidadeDeExibicao(quantidade, unidade);
  return `${numero(q.quantidade)} ${q.unidade}`;
}

/** A porção: "180 g", e 0,05 kg desce para "50 g". */
function rotuloDaPorcao(quantidade: number, unidade: Unidade): string {
  const q = porcaoDeExibicao(quantidade, unidade);
  return `${numero(q.quantidade)} ${q.unidade}`;
}

/** O Intl põe um espaço sem quebra depois do R$; na tela e nos testes vale o espaço comum. */
const reais = (v: number) => brl(v).replace(/\u00a0/g, ' ');

/** Sem preço: alguma linha sem custo, ou nenhum custo (a mesma regra do filtro "Sem preço"). */
const fichaSemPreco = (c: FichaCalculada) => c.semPreco > 0 || c.total == null;

/**
 * O custo da direita: por convidado (prato com porção) ou por unidade do rendimento (preparo, ou
 * prato sem porção). null = sem preço.
 */
function custoDaLinha(ficha: FichaTecnica, calculo: FichaCalculada): { valor: string; porConvidado: boolean } | null {
  if (fichaSemPreco(calculo)) return null;
  if (ficha.tipo === 'prato' && calculo.custoPorConvidado != null) {
    return { valor: reais(calculo.custoPorConvidado), porConvidado: true };
  }
  // Por kg, L ou und: rendimento em g ou ml daria "R$ 0,00/g".
  const porUnidade = custoPorUnidadeDeExibicao(calculo, ficha);
  if (porUnidade == null) return null;
  return { valor: `${reais(porUnidade.valor)}/${porUnidade.unidade}`, porConvidado: false };
}

function Etiqueta({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span className={cn('inline-flex h-4 shrink-0 items-center rounded-md bg-muted px-1.5 text-[10.5px] font-medium text-muted-foreground', className)}>
      {children}
    </span>
  );
}

export function ListaDeFichas({
  fichas, calculo, daRegra3, onAbrir, atualizado, jaTem, selecao,
}: {
  fichas: FichaTecnica[];
  calculo: (id: string) => FichaCalculada;
  /** A ficha é da biblioteca e quem olha é o buffet (leva a etiqueta, nunca é editável). */
  daRegra3: (f: FichaTecnica) => boolean;
  onAbrir: (id: string) => void;
  /** A Regra 3 atualizou a ficha de que esta cópia veio (a linha leva a marca). */
  atualizado?: (id: string) => boolean;
  /** Na biblioteca: o buffet já copiou (a linha leva "Já está no seu cadastro"). */
  jaTem?: (id: string) => boolean;
  /** Na biblioteca: a caixa de seleção de cada linha (sem ela, a lista fica como sempre). */
  selecao?: SelecaoNaLista;
}) {
  const grupos = agruparFichas(fichas);

  return (
    <Card className="overflow-hidden shadow-none">
      {grupos.map((g) => (
        <section key={g.categoria} aria-label={g.categoria} className="border-t border-border first:border-t-0">
          <h3 className="flex gap-2 border-b border-border bg-secondary px-4 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            {g.categoria}
            <span className="font-medium">{g.fichas.length}</span>
          </h3>
          <div className="divide-y divide-border/60">
            {g.fichas.map((f) => {
              const custo = custoDaLinha(f, calculo(f.id));
              const prato = f.tipo === 'prato';
              return (
                <LinhaSelecionavel key={f.id} selecao={selecao} id={f.id} nome={f.nome}>
                  <button
                    type="button"
                    data-linha
                    onClick={() => onAbrir(f.id)}
                    className={cn(
                      'grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-2.5 px-4 py-2 text-left text-[13px] transition-colors',
                      'hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
                      !f.ativo && 'opacity-50',
                    )}
                  >
                    <span className="min-w-0">
                      <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5">
                        <span className="max-w-full truncate font-medium text-foreground" title={f.nome}>{f.nome}</span>
                        {f.estimada && <Etiqueta>estimada{/* TEXTO NOVO */}</Etiqueta>}
                        {atualizado?.(f.id) && <MarcaDeAtualizado />}
                        {jaTem?.(f.id) && <MarcaJaTem />}
                        {daRegra3(f) && <Etiqueta className="bg-primary/10 text-primary">da Regra 3{/* TEXTO NOVO */}</Etiqueta>}
                        {!f.ativo && <Etiqueta>Inativa{/* TEXTO NOVO */}</Etiqueta>}
                      </span>
                      <span className="flex min-w-0 flex-wrap gap-x-1.5 text-[11.5px] text-muted-foreground">
                        <span>{`rende ${rotuloDaQuantidade(f.rendimento_quantidade, f.rendimento_unidade)}` /* TEXTO NOVO */}</span>
                        {prato && f.porcao_quantidade != null && (
                          <>
                            <span aria-hidden>·</span>
                            <span>{`${rotuloDaPorcao(f.porcao_quantidade, f.rendimento_unidade)} por convidado` /* TEXTO NOVO */}</span>
                          </>
                        )}
                      </span>
                    </span>
                    <span className="text-right tabular-nums leading-tight">
                      {custo == null ? (
                        <span className="font-medium text-warning">sem preço</span>
                      ) : (
                        <>
                          <span className="block whitespace-nowrap font-medium text-foreground">{custo.valor}</span>
                          {custo.porConvidado && <span className="block text-[11px] text-muted-foreground">por convidado{/* TEXTO NOVO */}</span>}
                        </>
                      )}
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
