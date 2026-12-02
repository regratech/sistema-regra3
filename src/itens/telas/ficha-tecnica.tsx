// A ficha técnica aberta (26/11/2026), no jeito da prévia (parte 3): à esquerda o que vai na receita e o modo de
// preparo; à direita o rendimento e o custo, com o custo por convidado em destaque (prato).
//
// Só mostra: recebe a ficha e a conta prontas. As contas são as do domínio (`calcularFicha`) e os arredondamentos
// ficam aqui. Conta parcial (alguma linha sem preço ou com erro) não passa por certa: o total aparece com
// "+ N sem preço", mas o custo por unidade e por convidado viram "sem preço", como na lista.
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Copy, Info, Pencil } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { brl } from '@/lib/financeiro';
import { cn } from '@/lib/utils';
import type { Unidade } from '@/encomendas/dominio/insumos';
import {
  UNIDADE_DO_CUSTO, custoPorUnidadeDeExibicao, porcaoDeExibicao, quantidadeDeExibicao,
  type FichaCalculada, type FichaTecnica, type LinhaCalculada,
} from '@/itens/dominio/fichas';

const numero = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 3 });

/** O Intl põe um espaço sem quebra depois do R$; na tela e nos testes vale o espaço comum. */
const reais = (v: number) => brl(v).replace(/\u00a0/g, ' ');

/** "1,2 kg" (1200 g sobe para kg), "0,4 L", "180 g". */
function rotuloDaQuantidade(quantidade: number, unidade: Unidade): string {
  const q = quantidadeDeExibicao(quantidade, unidade);
  return `${numero(q.quantidade)} ${q.unidade}`;
}

/** A porção: "180 g", e 0,05 kg desce para "50 g". */
function rotuloDaPorcao(quantidade: number, unidade: Unidade): string {
  const q = porcaoDeExibicao(quantidade, unidade);
  return `${numero(q.quantidade)} ${q.unidade}`;
}

/** O custo informado pela planilha antiga só aparece quando difere mais de 1 % da conta de agora, e a conta é inteira. */
function diferenteDaPlanilha(ficha: FichaTecnica, calculo: FichaCalculada): boolean {
  const antigo = ficha.custo_informado;
  // Conta parcial (linha sem preço ou com erro) não se compara: a diferença seria só a linha que falta.
  if (antigo == null || !(antigo > 0) || calculo.total == null || calculo.semPreco > 0) return false;
  return Math.abs(calculo.total - antigo) / antigo > 0.01;
}

function Etiqueta({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span className={cn('inline-flex h-5 shrink-0 items-center rounded-md bg-muted px-1.5 text-[11px] font-medium text-muted-foreground', className)}>
      {children}
    </span>
  );
}

const SemPreco = () => <span className="font-medium text-warning">sem preço{/* TEXTO NOVO */}</span>;

function Bloco({ titulo, children, className }: { titulo: string; children: ReactNode; className?: string }) {
  return (
    <Card className={cn('p-4 shadow-none', className)}>
      <h3 className="mb-3 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{titulo}</h3>
      {children}
    </Card>
  );
}

/** O par rótulo → valor do bloco da direita. */
function Par({ rotulo, children }: { rotulo: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-border/60 py-1.5 text-[13px] last:border-b-0">
      <dt className="text-muted-foreground">{rotulo}</dt>
      <dd className="text-right font-medium tabular-nums text-foreground">{children}</dd>
    </div>
  );
}

/** O endereço do preparo aberto a partir da linha (o cadastro, por padrão). */
const PREPARO_NO_CADASTRO = (id: string) => `/itens/fichas/${id}`;

function LinhaDaReceita({ linha, linkDoPreparo }: { linha: LinhaCalculada; linkDoPreparo: (id: string) => string }) {
  const { componente: c, nome, custo, erro, ehPreparo } = linha;
  return (
    <tr className="border-b border-border/60 last:border-b-0">
      <td className="py-2 pr-3 align-top">
        <span className="flex min-w-0 flex-wrap items-center gap-1.5">
          {ehPreparo && c.preparo_id ? (
            <Link
              to={linkDoPreparo(c.preparo_id)}
              className="font-medium text-foreground underline decoration-border decoration-dotted underline-offset-4 hover:decoration-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {nome}
            </Link>
          ) : (
            <span className="font-medium text-foreground">{nome}</span>
          )}
          {ehPreparo && <Etiqueta className="h-4 bg-petrol/10 text-[10.5px] text-petrol">preparo{/* TEXTO NOVO */}</Etiqueta>}
        </span>
        {erro && <span className="mt-0.5 block text-[11.5px] text-destructive">{erro}</span>}
      </td>
      <td className="whitespace-nowrap py-2 pr-3 text-right align-top tabular-nums text-muted-foreground">
        {rotuloDaQuantidade(c.quantidade, c.unidade)}
      </td>
      <td className="whitespace-nowrap py-2 text-right align-top tabular-nums">
        {custo != null ? <span className="font-medium text-foreground">{reais(custo)}</span>
          : erro ? <span className="text-muted-foreground">—</span>
            : <SemPreco />}
      </td>
    </tr>
  );
}

export function FichaTecnicaAberta({
  ficha, calculo, podeEditar, onEditar, onDuplicar, daRegra3 = false, aviso, linkDoPreparo = PREPARO_NO_CADASTRO,
}: {
  ficha: FichaTecnica;
  calculo: FichaCalculada;
  podeEditar: boolean;
  onEditar: () => void;
  onDuplicar: () => void;
  /** Ficha da biblioteca vista pelo buffet: leva a etiqueta (e quem chama manda `podeEditar` falso). */
  daRegra3?: boolean;
  /** O aviso "A Regra 3 atualizou esta ficha" (só o buffet, só quando a cópia está atrás). */
  aviso?: ReactNode;
  /** Para onde vai o preparo da linha (na biblioteca, o preparo da biblioteca). */
  linkDoPreparo?: (id: string) => string;
}) {
  const prato = ficha.tipo === 'prato';
  const parcial = calculo.semPreco > 0 || calculo.total == null;
  const porUnidade = custoPorUnidadeDeExibicao(calculo, ficha);
  const comPorcao = prato && ficha.porcao_quantidade != null && ficha.porcao_quantidade > 0;
  const passos = ficha.passos.map((p) => p.trim()).filter(Boolean);
  const unidadeDoCusto = UNIDADE_DO_CUSTO[ficha.rendimento_unidade];

  return (
    <div className="grid gap-4">
      <header className="flex flex-wrap items-center gap-x-3 gap-y-2">
        {/* O título da tela ("Ficha técnica") mora no cabeçalho do app; o nome da ficha é um título de segundo nível. */}
        <h2 className="min-w-0 text-lg font-semibold text-foreground">{ficha.nome}</h2>
        <span className="flex flex-wrap items-center gap-1.5">
          {ficha.categoria.trim() && <Etiqueta className="bg-petrol/10 text-petrol">{ficha.categoria}</Etiqueta>}
          {daRegra3 && <Etiqueta className="bg-primary/10 text-primary">da Regra 3{/* TEXTO NOVO */}</Etiqueta>}
          {!ficha.ativo && <Etiqueta>Inativa{/* TEXTO NOVO */}</Etiqueta>}
        </span>
        {podeEditar && (
          <span className="flex items-center gap-2 sm:ml-auto">
            <Button variant="outline" size="sm" onClick={onDuplicar}>
              <Copy className="h-4 w-4" />
              Duplicar{/* TEXTO NOVO */}
            </Button>
            <Button size="sm" onClick={onEditar}>
              <Pencil className="h-4 w-4" />
              Editar ficha{/* TEXTO NOVO */}
            </Button>
          </span>
        )}
      </header>

      {aviso && <div className="max-w-3xl">{aviso}</div>}

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="grid min-w-0 gap-4">
          <Bloco titulo="O que vai na receita" /* TEXTO NOVO */>
            <table className="w-full text-[13px]">
              <thead>
                <tr className="border-b border-border text-[11px] uppercase tracking-wider text-muted-foreground">
                  <th className="pb-1.5 pr-3 text-left font-semibold">Item{/* TEXTO NOVO */}</th>
                  <th className="pb-1.5 pr-3 text-right font-semibold">Quantidade{/* TEXTO NOVO */}</th>
                  <th className="pb-1.5 text-right font-semibold">Custo{/* TEXTO NOVO */}</th>
                </tr>
              </thead>
              <tbody>
                {calculo.linhas.map((l) => <LinhaDaReceita key={l.componente.id} linha={l} linkDoPreparo={linkDoPreparo} />)}
              </tbody>
            </table>
            <div className="mt-2 flex items-baseline justify-between gap-3 border-t border-border pt-2 text-[13px]">
              <span className="font-semibold text-foreground">Custo da receita{/* TEXTO NOVO */}</span>
              <span className="text-right tabular-nums">
                {calculo.total != null ? <span className="font-semibold text-foreground">{reais(calculo.total)}</span> : <SemPreco />}
                {calculo.total != null && calculo.semPreco > 0 && (
                  <small className="ml-1.5 text-[11.5px] font-normal text-muted-foreground">
                    {`+ ${calculo.semPreco} sem preço` /* TEXTO NOVO */}
                  </small>
                )}
              </span>
            </div>
          </Bloco>

          {passos.length > 0 && (
            <Bloco titulo="Modo de preparo" /* TEXTO NOVO */>
              <ol className="list-decimal space-y-1.5 pl-5 text-[13px] leading-relaxed text-foreground marker:text-muted-foreground">
                {passos.map((p, i) => <li key={i}>{p}</li>)}
              </ol>
            </Bloco>
          )}
        </div>

        <Bloco titulo="Rendimento e custo" /* TEXTO NOVO */>
          {ficha.estimada && (
            <p className="mb-2 flex items-center gap-1.5 text-[11.5px] text-muted-foreground">
              <Info className="h-3.5 w-3.5 shrink-0" aria-hidden />
              <span>Ficha estimada, ainda não conferida{/* TEXTO NOVO */}</span>
            </p>
          )}
          <dl>
            <Par rotulo="Rende">{rotuloDaQuantidade(ficha.rendimento_quantidade, ficha.rendimento_unidade)}</Par>{/* TEXTO NOVO */}
            {comPorcao && (
              <>
                <Par rotulo="Porção por convidado">{rotuloDaPorcao(ficha.porcao_quantidade!, ficha.rendimento_unidade)}</Par>{/* TEXTO NOVO */}
                {calculo.serve != null && (
                  <Par rotulo="Serve">{`≈ ${calculo.serve} ${calculo.serve === 1 ? 'convidado' : 'convidados'}` /* TEXTO NOVO */}</Par>
                )}
              </>
            )}
            <Par rotulo={`Custo por ${unidadeDoCusto}` /* TEXTO NOVO */}>
              {!parcial && porUnidade ? reais(porUnidade.valor) : <SemPreco />}
            </Par>
          </dl>
          {comPorcao && (
            <div className="mt-3 rounded-md border border-primary/20 bg-primary/5 px-3 py-2.5">
              <small className="block text-[11.5px] font-medium text-muted-foreground">Custo por convidado{/* TEXTO NOVO */}</small>
              <b className="block text-xl font-bold tabular-nums text-primary">
                {!parcial && calculo.custoPorConvidado != null ? reais(calculo.custoPorConvidado) : <SemPreco />}
              </b>
            </div>
          )}
          {diferenteDaPlanilha(ficha, calculo) && (
            <p className="mt-2 text-[11.5px] text-muted-foreground">
              {`Na planilha antiga: ${reais(ficha.custo_informado!)}` /* TEXTO NOVO */}
            </p>
          )}
        </Bloco>
      </div>
    </div>
  );
}
