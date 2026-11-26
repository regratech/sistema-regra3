// As linhas do formulário da ficha (26/11/2026): o item ou preparo, a quantidade (líquida), a unidade e o custo da
// linha ao vivo; subir, descer e tirar. Só mostra e avisa: o rascunho e as contas são do formulário.
import { ArrowDown, ArrowUp, Plus, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Texto } from '@/components/crm/Campos';
import FiltroDropdown, { type OpcaoFiltro } from '@/components/FiltroDropdown';
import { brl } from '@/lib/financeiro';
import { UNIDADES, type Unidade } from '@/encomendas/dominio/insumos';
import type { LinhaCalculada } from '@/itens/dominio/fichas';

export interface LinhaDoRascunho {
  chave: string;
  /** '' (ainda não escolheu), `item:<id>` ou `preparo:<id>`. */
  escolha: string;
  quantidade: string;
  unidade: Unidade | '';
}

const CLASSE_DO_DROPDOWN = 'w-full px-3 text-[13.5px] font-normal';
const OPCOES_DE_UNIDADE: OpcaoFiltro[] = UNIDADES.map((u) => ({ value: u, label: u }));

/** O Intl põe um espaço sem quebra depois do R$; na tela e nos testes vale o espaço comum. */
const reais = (v: number) => brl(v).replace(/\u00a0/g, ' ');

const BOTAO_DA_LINHA = 'h-8 w-8 shrink-0 text-muted-foreground hover:text-foreground';

/** O custo da linha: o valor, "—" sem conta (falta escolher ou digitar), o erro dela ou "sem preço". */
function CustoDaLinha({ resultado }: { resultado: LinhaCalculada | undefined }) {
  if (!resultado) return <span className="text-muted-foreground">—</span>;
  if (resultado.custo != null) return <span className="font-medium text-foreground">{reais(resultado.custo)}</span>;
  if (resultado.erro) return <span className="text-muted-foreground">—</span>;
  return <span className="font-medium text-warning">sem preço{/* TEXTO NOVO */}</span>;
}

export function LinhasDaFicha({
  linhas, opcoes, resultados, onEscolher, onMudar, onMover, onTirar, onIncluir,
}: {
  linhas: readonly LinhaDoRascunho[];
  opcoes: OpcaoFiltro[];
  /** A conta de cada linha, pela chave; sem conta (falta escolher ou a quantidade) não está aqui. */
  resultados: ReadonlyMap<string, LinhaCalculada>;
  onEscolher: (indice: number, escolha: string) => void;
  onMudar: (indice: number, mudanca: Partial<Pick<LinhaDoRascunho, 'quantidade' | 'unidade'>>) => void;
  onMover: (indice: number, para: number) => void;
  onTirar: (indice: number) => void;
  onIncluir: () => void;
}) {
  return (
    <div className="grid gap-2">
      {linhas.length > 0 && (
        <div className="hidden grid-cols-[minmax(0,1fr)_6rem_5.5rem_6.5rem_6.5rem] gap-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground sm:grid">
          <span>Item ou preparo{/* TEXTO NOVO */}</span>
          <span>Quantidade *{/* TEXTO NOVO */}</span>
          <span>Unidade *</span>
          <span className="text-right">Custo{/* TEXTO NOVO */}</span>
          <span />
        </div>
      )}
      {linhas.map((l, i) => {
        const n = i + 1;
        const resultado = resultados.get(l.chave);
        return (
          <div key={l.chave} className="grid gap-1 rounded-lg border border-border/60 p-2 sm:border-0 sm:p-0">
            <div className="grid grid-cols-[minmax(0,1fr)_5.5rem_auto] items-center gap-2 sm:grid-cols-[minmax(0,1fr)_6rem_5.5rem_6.5rem_6.5rem]">
              <FiltroDropdown
                opcoes={opcoes}
                valores={l.escolha ? [l.escolha] : []}
                onChange={(v) => onEscolher(i, v[0] ?? '')}
                rotuloTodos="Escolha o item ou preparo" // TEXTO NOVO
                title={`Escolher o item da linha ${n}` /* TEXTO NOVO */}
                semOpcaoTodos
                manterEscolha
                className={`${CLASSE_DO_DROPDOWN} col-span-3 sm:col-span-1`}
                classeMenu="min-w-[260px]"
              />
              <Texto
                inputMode="decimal"
                aria-label={`Quantidade da linha ${n}` /* TEXTO NOVO */}
                value={l.quantidade}
                onChange={(e) => onMudar(i, { quantidade: e.target.value })}
              />
              <FiltroDropdown
                opcoes={OPCOES_DE_UNIDADE}
                valores={l.unidade ? [l.unidade] : []}
                onChange={(v) => onMudar(i, { unidade: (v[0] ?? '') as Unidade | '' })}
                rotuloTodos="—"
                title={`Unidade da linha ${n}` /* TEXTO NOVO */}
                semOpcaoTodos
                manterEscolha
                className={CLASSE_DO_DROPDOWN}
              />
              <span data-testid={`custo-da-linha-${n}`} className="whitespace-nowrap text-right text-[13px] tabular-nums">
                <CustoDaLinha resultado={resultado} />
              </span>
              <span className="col-span-3 flex items-center justify-end sm:col-span-1">
                <Button
                  type="button" variant="ghost" size="icon" className={BOTAO_DA_LINHA}
                  aria-label={`Subir a linha ${n}` /* TEXTO NOVO */}
                  disabled={i === 0}
                  onClick={() => onMover(i, i - 1)}
                >
                  <ArrowUp className="h-4 w-4" />
                </Button>
                <Button
                  type="button" variant="ghost" size="icon" className={BOTAO_DA_LINHA}
                  aria-label={`Descer a linha ${n}` /* TEXTO NOVO */}
                  disabled={i === linhas.length - 1}
                  onClick={() => onMover(i, i + 1)}
                >
                  <ArrowDown className="h-4 w-4" />
                </Button>
                <Button
                  type="button" variant="ghost" size="icon"
                  className={`${BOTAO_DA_LINHA} hover:bg-destructive/10 hover:text-destructive`}
                  aria-label={`Tirar a linha ${n}` /* TEXTO NOVO */}
                  onClick={() => onTirar(i)}
                >
                  <X className="h-4 w-4" />
                </Button>
              </span>
            </div>
            {resultado?.erro && <span className="text-[11.5px] text-destructive">{resultado.erro}</span>}
          </div>
        );
      })}
      <Button type="button" variant="outline" size="sm" className="w-fit gap-1.5" onClick={onIncluir}>
        <Plus className="h-4 w-4" />
        Incluir linha{/* TEXTO NOVO */}
      </Button>
    </div>
  );
}
