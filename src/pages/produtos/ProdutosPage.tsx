// Produtos: as mercadorias que o buffet compra (arroz, feijão, filé) e o preço de cada uma.
//
// A lista junta a base da Regra 3 com os produtos do próprio buffet, separada
// por categoria. O preço mostrado é o de REFERÊNCIA: o que o buffet pagou por
// último; sem ele, a mediana da cidade, do estado e a geral, nessa ordem. É
// esse número que a conta dos cardápios vai usar.
import { Fragment, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  AlertTriangle, CircleDollarSign, Layers, MapPin, Package, Pencil, Plus, Tag, Trash2, Upload,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import BarraFixa from '@/components/BarraFixa';
import CampoBusca from '@/components/CampoBusca';
import ConfirmDialog from '@/components/ConfirmDialog';
import FiltroDropdown from '@/components/FiltroDropdown';
import ThOrd, { BotaoOrdemPadrao, compararPor, type Ordem } from '@/components/ThOrd';
import OrdenarPorMenu from '@/components/OrdenarPorMenu';
import { Vazio } from '@/components/crm/Campos';
import ImportarDialog from '@/components/crm/ImportarDialog';
import ProdutoForm from '@/components/produtos/ProdutoForm';
import PrecoDialog from '@/components/produtos/PrecoDialog';
import RegiaoDialog from '@/components/produtos/RegiaoDialog';
import { BotaoDosBlocos, LinhaDoBloco } from '@/components/produtos/Blocos';
import { useBlocos } from '@/hooks/use-blocos';
import { useSetHeaderActions } from '@/contexts/HeaderActionsContext';
import { useEstadoPersistente } from '@/hooks/use-estado-persistente';
import { useOrdemTabela } from '@/hooks/use-ordem-tabela';
import {
  useNomesDosBuffets, usePrecos, useProdutos, useProdutosEscopo, useReferencias, useRegiao,
} from '@/hooks/use-produtos';
import { brl } from '@/lib/financeiro';
import { COLUNAS_PRODUTO } from '@/lib/importacao';
import { combinaAlgum } from '@/lib/texto';
import { excluirProduto, importarProdutos } from '@/lib/produtos-store';
import {
  CATEGORIAS_PRODUTO, chaveDoProduto, precoDeReferencia, precoNaUnidade, regiaoDoPreco, rotuloDaFonte,
  rotuloEmbalagem, rotuloRegiao, ultimoPrecoPorProduto, unidadeDoPreco,
  type PrecoDeReferencia, type Produto,
} from '@/lib/produtos';

type CampoOrdem = 'nome' | 'categoria' | 'embalagem' | 'preco' | 'regiao' | 'origem';

// A ordem mora no banco (prod.produtos): a do usuário, senão a que o admin
// escolheu para todos, senão esta. Por categoria é a que separa a lista em
// blocos, como na lista de compras.
const ORDEM_DO_SISTEMA: Ordem<CampoOrdem> = { campo: 'categoria', asc: true };
const COLUNAS: readonly CampoOrdem[] = ['nome', 'categoria', 'embalagem', 'preco', 'regiao', 'origem'];
// "Origem" só existe para o admin: o buffet não pode ficar preso à ordem dele por ela.
const COLUNAS_SEM_ORIGEM = COLUNAS.filter((c) => c !== 'origem');
const COLUNAS_DO_MENU: { id: CampoOrdem; label: string }[] = [
  { id: 'nome', label: 'Produto' },
  { id: 'categoria', label: 'Categoria' },
  { id: 'embalagem', label: 'Embalagem' },
  { id: 'preco', label: 'Preço' },
  { id: 'regiao', label: 'Região' },
  { id: 'origem', label: 'Origem' },
];

// O que o PRÓXIMO clique faz, para o tooltip da coluna.
const DICAS: Record<CampoOrdem, [string, string]> = {
  nome:      ['A → Z', 'Z → A'],
  categoria: ['na ordem da lista de compras', 'na ordem inversa'],
  embalagem: ['menor primeiro', 'maior primeiro'],
  preco:     ['mais barato primeiro', 'mais caro primeiro'],
  regiao:    ['A → Z', 'Z → A'],
  origem:    ['A → Z', 'Z → A'],
};

const LISTAS = [
  { value: 'base', label: 'Base Regra 3' },
  { value: 'buffet', label: 'Do buffet' },
];

/** A posição da categoria na lista do sistema; a que não está nela vai para o fim. */
const posicaoDaCategoria = (c: string) => {
  const i = (CATEGORIAS_PRODUTO as readonly string[]).indexOf(c);
  return i === -1 ? CATEGORIAS_PRODUTO.length : i;
};

/** "g 000000060000": a medida na frente e o tamanho com zeros, para ordenar como texto. */
const tamanhoParaOrdenar = (medida: string, tamanho: number) =>
  `${medida} ${String(Math.round(tamanho * 1000)).padStart(12, '0')}`;

interface Linha {
  p: Produto;
  ref: PrecoDeReferencia | null;
  /** O preço de referência por kg, por litro ou por unidade. */
  valor: number | null;
  /** De onde é o preço usado: "Campinas, SP", "SP" ou "Geral". */
  regiao: string | null;
  origem: string;
}

export default function ProdutosPage() {
  const qc = useQueryClient();
  const escopo = useProdutosEscopo();
  const { isAdmin, empresaId, podeEditar, pronto, carregando } = escopo;

  const { data: produtos = [], isLoading, error } = useProdutos(escopo);
  const { data: precos = [] } = usePrecos(escopo);
  const { regiao, salvar: salvarRegiao } = useRegiao(escopo);
  const { data: referencias = [] } = useReferencias(escopo, regiao);
  const { data: buffets = {} } = useNomesDosBuffets(isAdmin);

  const [busca, setBusca] = useState('');
  const [categorias, setCategorias] = useEstadoPersistente<string[]>('prod.produtos.categorias', []);
  const [listas, setListas] = useEstadoPersistente<string[]>('prod.produtos.listas', []);
  const [form, setForm] = useState<{ aberto: boolean; item: Produto | null }>({ aberto: false, item: null });
  const [comPreco, setComPreco] = useState<Produto | null>(null);
  const [regiaoAberta, setRegiaoAberta] = useState(false);
  const [importar, setImportar] = useState(false);
  const [excluir, setExcluir] = useState<Produto | null>(null);

  const { ordem, ordenar, personalizada, voltarAoPadrao } = useOrdemTabela<CampoOrdem>(
    'prod.produtos',
    ORDEM_DO_SISTEMA,
    { validas: isAdmin ? COLUNAS : COLUNAS_SEM_ORIGEM },
  );

  /** Só o admin mexe na base; o buffet mexe nos produtos dele. */
  const podeAlterar = (p: Produto) => isAdmin || (podeEditar && !!empresaId && p.empresa_id === empresaId);

  const linhas = useMemo<Linha[]>(() => {
    const ultimo = ultimoPrecoPorProduto(precos);
    const refs = new Map(referencias.map((r) => [r.produto_id, r]));
    return produtos.map((p) => {
      const ref = precoDeReferencia(ultimo.get(p.id), refs.get(p.id));
      return {
        p,
        ref,
        valor: ref ? precoNaUnidade(ref.precoBase, p.medida) : null,
        regiao: ref ? regiaoDoPreco(ref, regiao) : null,
        origem: p.empresa_id ? buffets[p.empresa_id] ?? 'Buffet' : 'Regra 3',
      };
    });
  }, [produtos, precos, referencias, buffets, regiao]);

  const lista = useMemo(() => {
    const base = linhas
      .filter(({ p }) => categorias.length === 0 || categorias.includes(p.categoria))
      .filter(({ p }) => listas.length === 0 || listas.includes(p.empresa_id ? 'buffet' : 'base'))
      .filter(({ p }) => combinaAlgum([p.nome, p.marca, p.codigo_barras], busca));

    const valor: Record<CampoOrdem, (l: Linha) => string | number | null> = {
      nome:      (l) => l.p.nome,
      categoria: (l) => posicaoDaCategoria(l.p.categoria),
      // Tamanhos de medidas diferentes não se comparam: agrupa pela medida.
      embalagem: (l) => tamanhoParaOrdenar(l.p.medida, l.p.embalagem),
      preco:     (l) => l.valor,
      regiao:    (l) => l.regiao,
      origem:    (l) => l.origem,
    };
    // Primeiro por nome e depois pela coluna: o `sort` é estável, então quem
    // empata na coluna (a categoria inteira, por exemplo) fica em ordem de nome.
    return [...base]
      .sort(compararPor((l: Linha) => l.p.nome, true))
      .sort(compararPor(valor[ordem.campo], ordem.asc));
  }, [linhas, categorias, listas, busca, ordem.campo, ordem.asc]);

  // O filtro oferece só as categorias que EXISTEM na lista, e mantém a
  // escolhida mesmo que o último produto dela acabe de sair.
  const opcoesCategoria = useMemo(() => {
    const usadas = [...new Set([...produtos.map((p) => p.categoria), ...categorias])];
    return usadas
      .sort((a, b) => posicaoDaCategoria(a) - posicaoDaCategoria(b) || a.localeCompare(b, 'pt-BR'))
      .map((c) => ({ value: c, label: c }));
  }, [produtos, categorias]);

  const acoes = podeEditar && pronto ? (
    <>
      <Button
        variant="outline"
        className="shrink-0 px-2.5 sm:px-4"
        title="Importar lista de produtos (CSV ou Excel)"
        onClick={() => setImportar(true)}
      >
        <Upload className="h-4 w-4" />
        <span className="hidden sm:inline">Importar</span>
      </Button>
      <Button
        className="shrink-0 px-2.5 sm:px-4"
        title={isAdmin ? 'Novo produto na base da Regra 3' : 'Novo produto'}
        onClick={() => setForm({ aberto: true, item: null })}
      >
        <Plus className="h-4 w-4" />
        <span className="hidden sm:inline">Novo produto</span>
      </Button>
    </>
  ) : null;

  // No computador os botões sobem para o cabeçalho do app; no celular não há
  // cabeçalho com ações e eles ficam na barra de filtros.
  useSetHeaderActions(acoes, [podeEditar, pronto, isAdmin]);

  const ordProps = { ordem, dicas: DICAS, onOrdenar: ordenar };
  const colunasDoMenu = isAdmin ? COLUNAS_DO_MENU : COLUNAS_DO_MENU.filter((c) => c.id !== 'origem');
  // Por categoria a lista ganha o título de cada bloco; em outra ordem os
  // blocos se desfazem e a categoria fica só na coluna.
  const emBlocos = ordem.campo === 'categoria';
  const totalDeColunas = isAdmin ? 7 : 6;
  const filtrando = !!busca.trim() || categorias.length > 0 || listas.length > 0;

  // Cada categoria abre e fecha no título dela (ver use-blocos.ts).
  const contagem = new Map<string, number>();
  lista.forEach((l) => contagem.set(l.p.categoria, (contagem.get(l.p.categoria) ?? 0) + 1));
  const blocos = useBlocos('prod.produtos.abertas', [...contagem.keys()], filtrando);
  // A lista do produto novo e da importação: a base para o admin, a do buffet
  // para os demais.
  const empresaDoNovo = isAdmin ? null : empresaId;

  return (
    <div className="max-w-7xl px-4 pb-6 md:px-8">
      <BarraFixa className="mb-4">
        {/* Uma linha só também no celular (pedido da dona, 14/10/2026): a
            busca fica com o que sobra e região, filtros e botões viram ícone.
            O nome da região e dos filtros fica no title (toque longo). */}
        <div className="flex items-center gap-1.5 sm:flex-wrap sm:gap-2">
          <CampoBusca
            value={busca}
            onChange={setBusca}
            placeholder="Buscar por nome, marca ou código de barras"
            className="min-w-0 flex-1 sm:basis-0"
          />
          <Button
            variant="outline"
            className="shrink-0 px-2.5 sm:min-w-0 sm:shrink sm:px-3"
            title={`Região em que você compra: define a referência de preço${regiao ? ` (${rotuloRegiao(regiao)})` : ''}`}
            aria-label={rotuloRegiao(regiao) ? `Região: ${rotuloRegiao(regiao)}` : 'Definir região'}
            onClick={() => setRegiaoAberta(true)}
          >
            <MapPin className="h-4 w-4 shrink-0" />
            <span className="hidden truncate sm:inline">{rotuloRegiao(regiao) || 'Definir região'}</span>
          </Button>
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
              // Todo produto é da base ou de um buffet: marcar as duas é o
              // mesmo que não filtrar.
              tudoEhTodos
              rotuloTodos="Todas as listas"
              rotuloTodosCurto="Listas"
              title="Filtrar entre a base da Regra 3 e os produtos do buffet"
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
            Não foi possível abrir os produtos: {((error || escopo.erro) as Error).message}
          </p>
        ) : carregando || isLoading ? (
          <div className="flex min-h-[40vh] items-center justify-center">
            <div className="h-7 w-7 animate-spin rounded-full border-4 border-primary border-t-transparent" />
          </div>
        ) : lista.length === 0 ? (
          filtrando ? (
            <Vazio
              icone={Package}
              titulo="Nenhum produto encontrado"
              descricao="Nada na lista combina com a busca e os filtros escolhidos."
            />
          ) : (
            <Vazio
              icone={Package}
              titulo="Nenhum produto por aqui"
              descricao="Cadastre as mercadorias que você compra (arroz, feijão, filé, creme de leite), ou importe a lista de uma planilha. Depois é só registrar o preço pago em cada uma."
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
            {/* No celular ficam Produto e Preço; a embalagem desce para baixo
                do nome e a categoria vira o título do bloco. */}
            <table className="w-full text-[13.5px] sm:min-w-[760px]">
              <thead className="bg-muted/40 text-left text-[12px] uppercase tracking-wide text-muted-foreground">
                <tr>
                  <ThOrd campo="nome"      label="Produto"   {...ordProps} />
                  <ThOrd campo="categoria" label="Categoria" cls="hidden sm:table-cell" {...ordProps} />
                  <ThOrd campo="embalagem" label="Embalagem" cls="hidden sm:table-cell" {...ordProps} />
                  <ThOrd campo="preco"     label="Preço"     {...ordProps} />
                  <ThOrd campo="regiao"    label="Região"    cls="hidden sm:table-cell" {...ordProps} />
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
                  const { p, ref } = l;
                  const abreBloco = emBlocos && (i === 0 || lista[i - 1].p.categoria !== p.categoria);
                  // Fora dos blocos (outra ordem) não há o que recolher.
                  const aberto = !emBlocos || blocos.aberto(p.categoria);
                  const unidade = unidadeDoPreco(p.medida);
                  return (
                    <Fragment key={p.id}>
                      {abreBloco && (
                        <LinhaDoBloco
                          categoria={p.categoria}
                          quantidade={contagem.get(p.categoria) ?? 0}
                          aberto={aberto}
                          colunas={totalDeColunas}
                          onAlternar={() => blocos.alternar(p.categoria)}
                        />
                      )}
                      {aberto && (
                      <tr className={p.ativo ? undefined : 'opacity-50'}>
                        <td className="px-2 py-2.5 sm:px-4">
                          <span className="block max-w-[150px] truncate font-medium text-foreground sm:max-w-[300px]" title={p.nome}>
                            {p.nome}
                          </span>
                          <div className="flex max-w-[150px] flex-wrap items-center gap-x-1.5 gap-y-1 text-[11.5px] text-muted-foreground sm:max-w-none">
                            {p.marca && <span className="truncate">{p.marca}</span>}
                            <span className="sm:hidden">{rotuloEmbalagem(p.medida, p.embalagem)}</span>
                            {!isAdmin && p.empresa_id && (
                              <span className="inline-flex shrink-0 items-center whitespace-nowrap rounded-full bg-primary/10 px-1.5 py-0.5 leading-none text-primary">
                                do seu buffet
                              </span>
                            )}
                            {!p.ativo && (
                              <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-warning">
                                <AlertTriangle className="h-3 w-3" /> inativo
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="hidden px-4 py-2.5 text-muted-foreground sm:table-cell">{p.categoria}</td>
                        <td className="hidden whitespace-nowrap px-4 py-2.5 tabular-nums text-muted-foreground sm:table-cell">
                          {rotuloEmbalagem(p.medida, p.embalagem)}
                          {p.fator_correcao !== 1 && (
                            <span className="block text-[12px]" title="Fator de correção">
                              FC {p.fator_correcao.toLocaleString('pt-BR')}
                            </span>
                          )}
                        </td>
                        <td className="px-2 py-2.5 sm:px-4">
                          {ref && l.valor != null ? (
                            <div className="leading-tight">
                              <span className="whitespace-nowrap font-medium tabular-nums text-foreground">
                                {brl(l.valor)}
                                <span className="font-normal text-muted-foreground"> por {unidade}</span>
                              </span>
                              <span className="mt-0.5 block max-w-[130px] truncate text-[12px] text-muted-foreground sm:max-w-[220px]">
                                {rotuloDaFonte(ref, regiao, isAdmin)}
                              </span>
                            </div>
                          ) : (
                            <span className="text-muted-foreground">Sem preço</span>
                          )}
                        </td>
                        <td className="hidden whitespace-nowrap px-4 py-2.5 text-muted-foreground sm:table-cell">
                          {l.regiao ?? ''}
                        </td>
                        {isAdmin && (
                          <td className="hidden px-4 py-2.5 text-muted-foreground sm:table-cell">
                            <span className="block max-w-[160px] truncate" title={l.origem}>{l.origem}</span>
                          </td>
                        )}
                        <td className="px-1 py-2.5 sm:px-2">
                          <div className="flex justify-end gap-0.5">
                            <Button variant="ghost" size="icon" className="h-8 w-8"
                              title={podeEditar ? 'Registrar preço' : 'Ver preços'}
                              aria-label={`${podeEditar ? 'Registrar preço de' : 'Ver preços de'} ${p.nome}`}
                              onClick={() => setComPreco(p)}>
                              <CircleDollarSign className="h-4 w-4 text-primary" />
                            </Button>
                            {podeAlterar(p) && (
                              <>
                                <Button variant="ghost" size="icon" className="h-8 w-8" title="Editar"
                                  aria-label={`Editar ${p.nome}`}
                                  onClick={() => setForm({ aberto: true, item: p })}>
                                  <Pencil className="h-4 w-4" />
                                </Button>
                                <Button variant="ghost" size="icon" className="h-8 w-8" title="Excluir"
                                  aria-label={`Excluir ${p.nome}`}
                                  onClick={() => setExcluir(p)}>
                                  <Trash2 className="h-4 w-4 text-destructive" />
                                </Button>
                              </>
                            )}
                          </div>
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

      <ProdutoForm
        aberto={form.aberto}
        produto={form.item}
        empresaDoNovo={empresaDoNovo}
        naBase={isAdmin}
        existentes={produtos}
        onFechar={() => setForm({ aberto: false, item: null })}
      />

      <PrecoDialog
        produto={comPreco}
        onFechar={() => setComPreco(null)}
        empresaId={empresaId}
        regiao={regiao}
        aoDefinirRegiao={salvarRegiao}
        precos={precos}
        podeEditar={podeEditar}
        souAdmin={isAdmin}
      />

      <RegiaoDialog
        aberto={regiaoAberta}
        onFechar={() => setRegiaoAberta(false)}
        regiao={regiao}
        onSalvar={salvarRegiao}
        souAdmin={isAdmin}
      />

      <ImportarDialog
        aberto={importar}
        onFechar={() => setImportar(false)}
        titulo={isAdmin ? 'Importar produtos para a base' : 'Importar produtos'}
        colunas={COLUNAS_PRODUTO}
        nomeModelo="modelo-produtos.xlsx"
        // A identidade é o nome com a marca, dentro da lista que recebe a
        // planilha (a base ou a do buffet).
        chaveExistente={new Set(
          produtos.filter((p) => p.empresa_id === empresaDoNovo).map((p) => chaveDoProduto(p.nome, p.marca)),
        )}
        chaveDaLinha={(d) => chaveDoProduto(d.nome, d.marca)}
        onImportar={async (linhasDaPlanilha) => {
          if (!isAdmin && !empresaId) throw new Error('O buffet ainda não carregou. Tente de novo.');
          await importarProdutos(empresaDoNovo, linhasDaPlanilha);
          qc.invalidateQueries({ queryKey: ['prod', 'produtos'] });
        }}
      />

      <ConfirmDialog
        open={!!excluir}
        title="Excluir produto"
        description={`Excluir "${excluir?.nome}"? Se ele já tiver preço registrado ou estiver em alguma receita, prefira marcar como inativo.`}
        confirmLabel="Excluir"
        onOpenChange={(v) => !v && setExcluir(null)}
        onConfirm={async () => {
          if (!excluir) return;
          try {
            await excluirProduto(excluir.id);
            qc.invalidateQueries({ queryKey: ['prod', 'produtos'] });
            toast.success('Produto excluído.');
          } catch {
            toast.error('Não foi possível excluir', {
              description: 'Ele já tem preço registrado ou está na ficha de alguma receita. Marque como inativo.',
            });
          } finally {
            setExcluir(null);
          }
        }}
      />
    </div>
  );
}
