// Receitas: os itens prontos que entram no cardápio (risoto, filé ao molho,
// sobremesa), com a porção por convidado e o custo.
//
// A lista junta a base da Regra 3 com as receitas do próprio buffet, separada
// pelas partes do cardápio. O custo sai da FICHA TÉCNICA: os produtos de cada
// receita, pelo preço de referência de quem está olhando (o que ele pagou; sem
// isso, a mediana da cidade, do estado e a geral). Receita que ainda não tem
// ficha mostra o custo que veio da planilha.
import { Fragment, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { AlertTriangle, ChevronRight, CookingPot, Layers, Pencil, Plus, Tag, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import BarraFixa from '@/components/BarraFixa';
import CampoBusca from '@/components/CampoBusca';
import ConfirmDialog from '@/components/ConfirmDialog';
import FiltroDropdown from '@/components/FiltroDropdown';
import ThOrd, { BotaoOrdemPadrao, compararPor, type Ordem } from '@/components/ThOrd';
import OrdenarPorMenu from '@/components/OrdenarPorMenu';
import { Vazio } from '@/components/crm/Campos';
import ReceitaForm from '@/components/produtos/ReceitaForm';
import { BotaoDosBlocos, LinhaDoBloco } from '@/components/produtos/Blocos';
import { useBlocos } from '@/hooks/use-blocos';
import { useSetHeaderActions } from '@/contexts/HeaderActionsContext';
import { useEstadoPersistente } from '@/hooks/use-estado-persistente';
import { useOrdemTabela } from '@/hooks/use-ordem-tabela';
import {
  useItensDasFichas, useNomesDosBuffets, usePrecosDeReferencia, useProdutosEscopo, useReceitas,
} from '@/hooks/use-produtos';
import { brl } from '@/lib/financeiro';
import { combinaAlgum } from '@/lib/texto';
import { cn } from '@/lib/utils';
import { excluirReceita } from '@/lib/produtos-store';
import {
  CATEGORIAS_RECEITA, custoDaFicha, custoDaPlanilha, custoPorUnidadeDaFicha, precoNaUnidade, rotuloEmbalagem, rotuloPorcao,
  unidadeDoPreco,
  type CustoDaFicha, type ItemDaFicha, type PrecoDeReferencia, type Produto, type Receita,
} from '@/lib/produtos';

type CampoOrdem = 'nome' | 'categoria' | 'porcao' | 'custo' | 'origem';

// A ordem mora no banco (prod.receitas). Por categoria é a que separa a lista
// em blocos, na ordem em que o cardápio é servido.
const ORDEM_DO_SISTEMA: Ordem<CampoOrdem> = { campo: 'categoria', asc: true };
const COLUNAS: readonly CampoOrdem[] = ['nome', 'categoria', 'porcao', 'custo', 'origem'];
const COLUNAS_SEM_ORIGEM = COLUNAS.filter((c) => c !== 'origem');
const COLUNAS_DO_MENU: { id: CampoOrdem; label: string }[] = [
  { id: 'nome', label: 'Receita' },
  { id: 'categoria', label: 'Categoria' },
  { id: 'porcao', label: 'Porção' },
  { id: 'custo', label: 'Custo' },
  { id: 'origem', label: 'Origem' },
];

const DICAS: Record<CampoOrdem, [string, string]> = {
  nome:      ['A → Z', 'Z → A'],
  categoria: ['na ordem do cardápio', 'na ordem inversa'],
  porcao:    ['menor primeiro', 'maior primeiro'],
  custo:     ['mais barata primeiro', 'mais cara primeiro'],
  origem:    ['A → Z', 'Z → A'],
};

const LISTAS = [
  { value: 'base', label: 'Base Regra 3' },
  { value: 'buffet', label: 'Do buffet' },
];

const posicaoDaCategoria = (c: string) => {
  const i = (CATEGORIAS_RECEITA as readonly string[]).indexOf(c);
  return i === -1 ? CATEGORIAS_RECEITA.length : i;
};

const dataBr = (iso: string) => iso.split('-').reverse().join('/');

const SEM_FICHA: ItemDaFicha[] = [];

interface Linha {
  r: Receita;
  /** O que a ficha técnica custa e o que falta nela. */
  ficha: CustoDaFicha;
  /** O custo calculado pela ficha, por kg, litro ou unidade. null = ficha vazia ou sem preço. */
  calculado: number | null;
  /** O custo que veio da planilha, na mesma unidade. */
  planilha: number | null;
  /** O número que a lista mostra e ordena: o calculado; sem ficha, o da planilha. */
  custo: number | null;
  origem: string;
}

const produtosNoPlural = (n: number) => (n === 1 ? '1 produto' : `${n} produtos`);

/**
 * Os produtos que a receita leva (15/10/2026, pedido da dona: "coloca o
 * expandir pra mostrar os produtos que leva"): quanto vai de cada um no
 * rendimento da ficha, o preço que vale e quanto ele custa ali.
 */
function ProdutosDaReceita({
  r, itens, produtos, precos,
}: {
  r: Receita;
  itens: ItemDaFicha[];
  produtos: Map<string, Produto>;
  precos: Map<string, PrecoDeReferencia | null>;
}) {
  const linhas = [...itens].sort((a, b) => a.ordem - b.ordem).map((i) => {
    const p = produtos.get(i.produto_id);
    const preco = precos.get(i.produto_id) ?? null;
    return { i, p, preco, custo: p && preco ? i.quantidade * p.fator_correcao * preco.precoBase : null };
  });
  return (
    <div className="py-1.5 pl-7 pr-2 sm:pl-10 sm:pr-4">
      <table className="w-full text-[12.5px]">
        <thead className="text-left text-[11px] uppercase tracking-wide text-muted-foreground">
          <tr>
            <th className="py-1 pr-2 font-medium">Produto</th>
            <th className="py-1 pr-2 text-right font-medium">Quantidade</th>
            <th className="hidden py-1 pr-2 text-right font-medium sm:table-cell">Preço</th>
            <th className="py-1 text-right font-medium">Custo</th>
          </tr>
        </thead>
        <tbody>
          {linhas.map(({ i, p, preco, custo }) => (
            <tr key={`${i.produto_id}-${i.ordem}`} className="border-t border-border/60">
              <td className="py-1 pr-2 text-foreground">
                <span className="block max-w-[150px] truncate sm:max-w-[360px]" title={p?.nome}>{p?.nome ?? 'Produto que saiu da lista'}</span>
              </td>
              <td className="whitespace-nowrap py-1 pr-2 text-right tabular-nums text-muted-foreground"
                title={p && p.fator_correcao !== 1 ? `Líquido; compra-se ${rotuloEmbalagem(p.medida, i.quantidade * p.fator_correcao)} (FC ${p.fator_correcao.toLocaleString('pt-BR')})` : undefined}>
                {p ? rotuloEmbalagem(p.medida, i.quantidade) : i.quantidade.toLocaleString('pt-BR')}
              </td>
              <td className="hidden whitespace-nowrap py-1 pr-2 text-right tabular-nums text-muted-foreground sm:table-cell">
                {p && preco ? (
                  <>
                    {brl(precoNaUnidade(preco.precoBase, p.medida))}
                    <span> por {unidadeDoPreco(p.medida)}</span>
                    {preco.estimado && <span className="ml-1 text-warning" title="Preço estimado pela Regra 3">est.</span>}
                  </>
                ) : ''}
              </td>
              <td className="whitespace-nowrap py-1 text-right tabular-nums text-foreground">
                {custo != null ? brl(custo) : <span className="text-warning">sem preço</span>}
              </td>
            </tr>
          ))}
          <tr className="border-t border-border">
            <td className="py-1 pr-2 text-muted-foreground" colSpan={2}>
              Rende {rotuloEmbalagem(r.medida, r.rendimento) || r.rendimento.toLocaleString('pt-BR')}
            </td>
            <td className="hidden sm:table-cell" />
            <td className="whitespace-nowrap py-1 text-right font-medium tabular-nums text-foreground">
              {brl(linhas.reduce((s, l) => s + (l.custo ?? 0), 0))}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

export default function ReceitasPage() {
  const qc = useQueryClient();
  const escopo = useProdutosEscopo();
  const { isAdmin, empresaId, podeEditar, pronto, carregando } = escopo;

  const { data: receitas = [], isLoading, error } = useReceitas(escopo);
  const { data: itens = SEM_FICHA, isLoading: carregandoFichas } = useItensDasFichas(escopo);
  const { produtos, porProduto: precos, carregando: carregandoPrecos } = usePrecosDeReferencia(escopo);
  const { data: buffets = {} } = useNomesDosBuffets(isAdmin);

  const [busca, setBusca] = useState('');
  const [categorias, setCategorias] = useEstadoPersistente<string[]>('prod.receitas.categorias', []);
  const [listas, setListas] = useEstadoPersistente<string[]>('prod.receitas.listas', []);
  const [form, setForm] = useState<{ aberto: boolean; item: Receita | null }>({ aberto: false, item: null });
  const [excluir, setExcluir] = useState<Receita | null>(null);
  const [expandidas, setExpandidas] = useState<Set<string>>(new Set());
  const expandir = (id: string) => setExpandidas((s) => {
    const n = new Set(s);
    if (n.has(id)) n.delete(id); else n.add(id);
    return n;
  });

  const { ordem, ordenar, personalizada, voltarAoPadrao } = useOrdemTabela<CampoOrdem>(
    'prod.receitas',
    ORDEM_DO_SISTEMA,
    { validas: isAdmin ? COLUNAS : COLUNAS_SEM_ORIGEM },
  );

  /** Só o admin mexe na base; o buffet mexe nas receitas dele. */
  const podeAlterar = (r: Receita) => isAdmin || (podeEditar && !!empresaId && r.empresa_id === empresaId);

  const fichas = useMemo(() => {
    const mapa = new Map<string, ItemDaFicha[]>();
    itens.forEach((i) => {
      const lista = mapa.get(i.receita_id);
      if (lista) lista.push(i); else mapa.set(i.receita_id, [i]);
    });
    return mapa;
  }, [itens]);

  const produtoPorId = useMemo(() => new Map(produtos.map((p) => [p.id, p])), [produtos]);

  const lista = useMemo(() => {
    const porId = produtoPorId;
    const base: Linha[] = receitas
      .filter((r) => categorias.length === 0 || categorias.includes(r.categoria))
      .filter((r) => listas.length === 0 || listas.includes(r.empresa_id ? 'buffet' : 'base'))
      .filter((r) => combinaAlgum([r.nome, r.observacoes], busca))
      .map((r) => {
        const ficha = custoDaFicha(fichas.get(r.id) ?? SEM_FICHA, porId, precos);
        const calculado = custoPorUnidadeDaFicha(ficha, r);
        const planilha = custoDaPlanilha(r);
        return {
          r, ficha, calculado, planilha,
          // Sem ficha vale o da planilha; com ficha incompleta não vale nenhum.
          custo: ficha.itens === 0 ? planilha : calculado,
          origem: r.empresa_id ? buffets[r.empresa_id] ?? 'Buffet' : 'Regra 3',
        };
      });

    const valor: Record<CampoOrdem, (l: Linha) => string | number | null> = {
      nome:      (l) => l.r.nome,
      categoria: (l) => posicaoDaCategoria(l.r.categoria),
      // Porções de medidas diferentes não se comparam: agrupa pela medida.
      porcao:    (l) => (l.r.porcao == null ? null : `${l.r.medida} ${String(Math.round(l.r.porcao * 1000)).padStart(12, '0')}`),
      custo:     (l) => l.custo,
      origem:    (l) => l.origem,
    };
    // Primeiro por nome e depois pela coluna: o `sort` é estável, então quem
    // empata na coluna (a categoria inteira, por exemplo) fica em ordem de nome.
    return [...base]
      .sort(compararPor((l: Linha) => l.r.nome, true))
      .sort(compararPor(valor[ordem.campo], ordem.asc));
  }, [receitas, fichas, produtoPorId, precos, categorias, listas, busca, buffets, ordem.campo, ordem.asc]);

  const opcoesCategoria = useMemo(() => {
    const usadas = [...new Set([...receitas.map((r) => r.categoria), ...categorias])];
    return usadas
      .sort((a, b) => posicaoDaCategoria(a) - posicaoDaCategoria(b) || a.localeCompare(b, 'pt-BR'))
      .map((c) => ({ value: c, label: c }));
  }, [receitas, categorias]);

  const acoes = podeEditar && pronto ? (
    <Button
      className="shrink-0 px-2.5 sm:px-4"
      title={isAdmin ? 'Nova receita na base da Regra 3' : 'Nova receita'}
      onClick={() => setForm({ aberto: true, item: null })}
    >
      <Plus className="h-4 w-4" />
      <span className="hidden sm:inline">Nova receita</span>
    </Button>
  ) : null;

  useSetHeaderActions(acoes, [podeEditar, pronto, isAdmin]);

  const ordProps = { ordem, dicas: DICAS, onOrdenar: ordenar };
  const colunasDoMenu = isAdmin ? COLUNAS_DO_MENU : COLUNAS_DO_MENU.filter((c) => c.id !== 'origem');
  const emBlocos = ordem.campo === 'categoria';
  const totalDeColunas = isAdmin ? 6 : 5;
  const filtrando = !!busca.trim() || categorias.length > 0 || listas.length > 0;
  const empresaDaNova = isAdmin ? null : empresaId;

  const contagem = new Map<string, number>();
  lista.forEach((l) => contagem.set(l.r.categoria, (contagem.get(l.r.categoria) ?? 0) + 1));
  const blocos = useBlocos('prod.receitas.abertas', [...contagem.keys()], filtrando);

  return (
    <div className="max-w-7xl px-4 pb-6 md:px-8">
      <BarraFixa className="mb-4">
        {/* Uma linha só também no celular (pedido da dona, 14/10/2026): a
            busca fica com o que sobra e filtros e botões viram ícone. */}
        <div className="flex items-center gap-1.5 sm:flex-wrap sm:gap-2">
          <CampoBusca
            value={busca}
            onChange={setBusca}
            placeholder="Buscar receita"
            className="min-w-0 flex-1 sm:basis-0"
          />
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <FiltroDropdown
              multi
              compacto
              icone={Tag}
              opcoes={opcoesCategoria}
              valores={categorias}
              onChange={setCategorias}
              rotuloTodos="Todas as categorias"
              rotuloTodosCurto="Categorias"
              title="Filtrar por categoria"
              className="shrink-0 sm:w-[200px]"
            />
            <FiltroDropdown
              multi
              compacto
              icone={Layers}
              opcoes={LISTAS}
              valores={listas}
              onChange={setListas}
              tudoEhTodos
              rotuloTodos="Todas as listas"
              rotuloTodosCurto="Listas"
              title="Filtrar entre a base da Regra 3 e as receitas do buffet"
              className="shrink-0 sm:w-[170px]"
            />
          </div>
          <span className="flex shrink-0 items-center gap-1.5 sm:ml-auto sm:gap-2 lg:hidden">{acoes}</span>
        </div>
      </BarraFixa>

      {/* A animação fica no conteúdo: `transform` em um ancestral quebra o
          `position: sticky` da faixa acima. */}
      <div className="animate-fade-in">
        {error || escopo.erro ? (
          <p className="rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-[13px] text-destructive">
            Não foi possível abrir as receitas: {((error || escopo.erro) as Error).message}
          </p>
        ) : carregando || isLoading || carregandoFichas || carregandoPrecos ? (
          <div className="flex min-h-[40vh] items-center justify-center">
            <div className="h-7 w-7 animate-spin rounded-full border-4 border-primary border-t-transparent" />
          </div>
        ) : lista.length === 0 ? (
          filtrando ? (
            <Vazio
              icone={CookingPot}
              titulo="Nenhuma receita encontrada"
              descricao="Nada na lista combina com a busca e os filtros escolhidos."
            />
          ) : (
            <Vazio
              icone={CookingPot}
              titulo="Nenhuma receita por aqui"
              descricao="Cadastre os pratos e itens prontos que entram nos seus cardápios, com a porção por convidado e os produtos de cada um. O custo sai do preço dos produtos."
              acao={
                podeEditar ? (
                  <Button onClick={() => setForm({ aberto: true, item: null })}>
                    <Plus className="mr-1.5 h-4 w-4" /> Cadastrar
                  </Button>
                ) : null
              }
            />
          )
        ) : (
          <div className="overflow-x-auto rounded-xl border border-border">
            {/* No celular ficam Receita e Custo; a porção desce para baixo do
                nome e a categoria é o título do bloco. */}
            <table className="w-full text-[13.5px] sm:min-w-[680px]">
              <thead className="bg-muted/40 text-left text-[12px] uppercase tracking-wide text-muted-foreground">
                <tr>
                  <ThOrd campo="nome"      label="Receita"   {...ordProps} />
                  <ThOrd campo="categoria" label="Categoria" cls="hidden sm:table-cell" {...ordProps} />
                  <ThOrd campo="porcao"    label="Porção"    cls="hidden sm:table-cell" {...ordProps} />
                  <ThOrd campo="custo"     label="Custo"     {...ordProps} />
                  {isAdmin && <ThOrd campo="origem" label="Origem" cls="hidden sm:table-cell" {...ordProps} />}
                  <th className="px-1 py-2.5 sm:px-2">
                    <div className="flex items-center justify-end gap-0.5">
                      {emBlocos && !filtrando && (
                        <BotaoDosBlocos todasAbertas={blocos.todasAbertas} onClick={blocos.alternarTodas} />
                      )}
                      <BotaoOrdemPadrao visivel={personalizada} onClick={voltarAoPadrao} className="-my-1.5" />
                      <div className="-my-1.5 sm:hidden">
                        <OrdenarPorMenu
                          colunas={colunasDoMenu}
                          ordenacao={{ colunaId: ordem.campo, direcao: ordem.asc ? 'asc' : 'desc' }}
                          onOrdenar={(id) => ordenar(id as CampoOrdem)}
                        />
                      </div>
                    </div>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {lista.map((l, i) => {
                  const { r } = l;
                  const abreBloco = emBlocos && (i === 0 || lista[i - 1].r.categoria !== r.categoria);
                  // Fora dos blocos (outra ordem) não há o que recolher.
                  const aberto = !emBlocos || blocos.aberto(r.categoria);
                  return (
                    <Fragment key={r.id}>
                      {abreBloco && (
                        <LinhaDoBloco
                          categoria={r.categoria}
                          quantidade={contagem.get(r.categoria) ?? 0}
                          aberto={aberto}
                          colunas={totalDeColunas}
                          onAlternar={() => blocos.alternar(r.categoria)}
                        />
                      )}
                      {aberto && (
                        <tr className={r.ativo ? undefined : 'opacity-50'}>
                          <td className="py-2.5 pl-1 pr-2 sm:pl-2 sm:pr-4">
                           <div className="flex items-start gap-1">
                            {/* O expandir só aparece com ficha: sem produto não há o que mostrar. */}
                            {l.ficha.itens > 0 ? (
                              <button type="button" onClick={() => expandir(r.id)} aria-expanded={expandidas.has(r.id)}
                                aria-label={`${expandidas.has(r.id) ? 'Esconder' : 'Ver'} os produtos de ${r.nome}`}
                                title={expandidas.has(r.id) ? 'Esconder os produtos' : 'Ver os produtos que leva'}
                                className="mt-px shrink-0 rounded p-0.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground">
                                <ChevronRight className={cn('h-4 w-4 transition-transform', expandidas.has(r.id) && 'rotate-90')} />
                              </button>
                            ) : <span className="w-5 shrink-0" />}
                           <div className="min-w-0">
                            <span className="block max-w-[150px] font-medium text-foreground sm:max-w-[420px] sm:truncate" title={r.nome}>
                              {r.nome}
                            </span>
                            <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[11.5px] text-muted-foreground">
                              {r.porcao != null && <span className="sm:hidden">{rotuloPorcao(r.medida, r.porcao)} por pessoa</span>}
                              {r.fator_correcao !== 1 && (
                                <span title="Fator de correção">FC {r.fator_correcao.toLocaleString('pt-BR')}</span>
                              )}
                              {r.ficha_estimada && (
                                <span
                                  className="inline-flex shrink-0 items-center whitespace-nowrap rounded-full bg-warning/10 px-1.5 py-0.5 leading-none text-warning"
                                  title="Produtos e quantidades estimados a partir do nome da receita. Falta conferir."
                                >
                                  ficha estimada
                                </span>
                              )}
                              {!isAdmin && r.empresa_id && (
                                <span className="inline-flex shrink-0 items-center whitespace-nowrap rounded-full bg-primary/10 px-1.5 py-0.5 leading-none text-primary">
                                  do seu buffet
                                </span>
                              )}
                              {!r.ativo && (
                                <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-warning">
                                  <AlertTriangle className="h-3 w-3" /> inativa
                                </span>
                              )}
                            </div>
                           </div>
                           </div>
                          </td>
                          <td className="hidden px-4 py-2.5 text-muted-foreground sm:table-cell">{r.categoria}</td>
                          <td className="hidden whitespace-nowrap px-4 py-2.5 tabular-nums text-muted-foreground sm:table-cell"
                            title={r.porcao != null ? 'Porção por pessoa' : undefined}>
                            {rotuloPorcao(r.medida, r.porcao)}
                          </td>
                          <td className="px-2 py-2.5 sm:px-4">
                            <div className="leading-tight">
                              {l.custo != null ? (
                                <span className="whitespace-nowrap font-medium tabular-nums text-foreground">
                                  {brl(l.custo)}
                                  <span className="font-normal text-muted-foreground"> por {unidadeDoPreco(r.medida)}</span>
                                </span>
                              ) : (
                                <span className="text-muted-foreground">Sem custo</span>
                              )}
                              {/* De onde o número vem, e o que falta para ele valer. */}
                              <span className="mt-0.5 block max-w-[150px] truncate text-[12px] text-muted-foreground sm:max-w-[260px]">
                                {l.ficha.itens === 0
                                  ? (l.planilha != null
                                    ? `Custo de referência${r.custo_em ? ` de ${dataBr(r.custo_em)}` : ''}, sem ficha`
                                    : 'Sem ficha técnica')
                                  : l.ficha.semPreco > 0
                                    ? `Falta o preço de ${produtosNoPlural(l.ficha.semPreco)}`
                                    : `${produtosNoPlural(l.ficha.itens)}${l.ficha.estimados > 0 ? ', preço estimado' : ''}${l.planilha != null ? ` · referência ${brl(l.planilha)}` : ''}`}
                              </span>
                            </div>
                          </td>
                          {isAdmin && (
                            <td className="hidden px-4 py-2.5 text-muted-foreground sm:table-cell">
                              <span className="block max-w-[160px] truncate" title={l.origem}>{l.origem}</span>
                            </td>
                          )}
                          <td className="px-1 py-2.5 sm:px-2">
                            {podeAlterar(r) && (
                              <div className="flex justify-end gap-0.5">
                                <Button variant="ghost" size="icon" className="h-8 w-8" title="Editar"
                                  aria-label={`Editar ${r.nome}`}
                                  onClick={() => setForm({ aberto: true, item: r })}>
                                  <Pencil className="h-4 w-4" />
                                </Button>
                                <Button variant="ghost" size="icon" className="h-8 w-8" title="Excluir"
                                  aria-label={`Excluir ${r.nome}`}
                                  onClick={() => setExcluir(r)}>
                                  <Trash2 className="h-4 w-4 text-destructive" />
                                </Button>
                              </div>
                            )}
                          </td>
                        </tr>
                      )}
                      {aberto && expandidas.has(r.id) && l.ficha.itens > 0 && (
                        <tr className="bg-muted/25">
                          <td colSpan={totalDeColunas} className="p-0">
                            <ProdutosDaReceita r={r} itens={fichas.get(r.id) ?? SEM_FICHA} produtos={produtoPorId} precos={precos} />
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <ReceitaForm
        aberto={form.aberto}
        receita={form.item}
        itens={form.item ? fichas.get(form.item.id) ?? SEM_FICHA : SEM_FICHA}
        empresaDaNova={empresaDaNova}
        naBase={isAdmin}
        existentes={receitas}
        produtos={produtos}
        precos={precos}
        onFechar={() => setForm({ aberto: false, item: null })}
      />

      <ConfirmDialog
        open={!!excluir}
        title="Excluir receita"
        description={`Excluir "${excluir?.nome}"? Se ela ainda entra em algum cardápio, prefira marcar como inativa.`}
        confirmLabel="Excluir"
        onOpenChange={(v) => !v && setExcluir(null)}
        onConfirm={async () => {
          if (!excluir) return;
          try {
            await excluirReceita(excluir.id);
            qc.invalidateQueries({ queryKey: ['prod', 'receitas'] });
            qc.invalidateQueries({ queryKey: ['prod', 'fichas'] });
            toast.success('Receita excluída.');
          } catch (e) {
            toast.error('Não foi possível excluir', { description: (e as Error).message });
          } finally {
            setExcluir(null);
          }
        }}
      />
    </div>
  );
}
