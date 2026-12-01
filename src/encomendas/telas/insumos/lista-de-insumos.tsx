import { AlertTriangle, ChevronLeft, ChevronRight, ClipboardList, FileSpreadsheet, Info, Loader2, Plus, Search, X } from 'lucide-react';
import { useDeferredValue, useId, useMemo, useState } from 'react';
import FiltroDropdown from '@/components/FiltroDropdown';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useInsumos } from '@/encomendas/dados/consultas-da-producao';
import { usePapelNasEncomendas } from '@/encomendas/dados/repositorio';
import { numeroBR } from '@/encomendas/dominio/dinheiro';
import {
  buscarInsumos,
  chaveDaCategoria,
  dataDaReferencia,
  grupoPrincipal,
  gruposDeInsumos,
  gruposPrincipais,
  insumoAtivo,
  precoPorUnidade,
  referenciaAntiga,
  situacaoDoEstoque,
  situacaoDoPreco,
  type GrupoPrincipal,
  type Insumo,
  type SituacaoDoEstoque,
  type SituacaoDoPreco,
} from '@/encomendas/dominio/insumos';
import { emFrase, rotuloDoValor } from '@/encomendas/dominio/titulo';
import { cn } from '@/lib/utils';
import { SeloNaoUso } from '../estoque/estoque-comum';
import { ENDERECO_DOS_INSUMOS } from '../compras/compras-regras';
import { Alerta } from '../pedidos/alerta';
import { AvisoDeSucesso } from '../producao/janela';
import { JanelaDoNovoInsumo } from './formulario-insumo';
import {
  AVISO_DA_REFERENCIA_ANTIGA,
  AVISO_DOS_PRECOS,
  CHAVE_DO_AVISO_FECHADO,
  dataBR,
  ITENS_POR_PAGINA,
  PRECOS,
  reais,
  ROTULO_DO_PRECO,
  rotuloDaCategoria,
  SITUACOES,
} from './insumos-regras';
import { JanelaDoInsumo } from './janela-do-insumo';
import { JanelaDoInventario } from './inventario';
import { INVENTARIO_NA_TELA } from './inventario-na-tela';

/**
 * `/encomendas/insumos`: o cadastro de insumos numa lista limpa, uma linha por item com só a Descrição e o Preço De Compra
 * (sem ponto colorido: o Preço De Referência fica dito na janela). Clicar no item abre a janela própria dele
 * (`JanelaDoInsumo`).
 *
 * No alto, o cartão do aviso dos preços, com a data da referência. A navegação é em dois níveis: os grupos principais
 * (Hortifruti, Carnes e Peixes…) numa faixa de botões com a contagem, que cabe numa linha no computador e corre de lado
 * no celular, e a categoria exata num campo com busca (as sugestões são as categorias do grupo escolhido). Os
 * desativados ficam de fora até ligar "Mostrar inativos". A lista vem em páginas. Quem só lê (papel `leitura`) vê a
 * lista e a ficha, sem nada que grava.
 *
 * `aoImportar`: o ponto único do "Importar planilha" (a tarefa 8 liga a importação do Regra+ aqui); sem ele, o botão abre a
 * tela do sistema de sempre em outra aba.
 */
export function ListaDeInsumos({ aoImportar, hoje = new Date() }: { aoImportar?(): void; hoje?: Date }) {
  const lista = useInsumos();
  const podeGravar = usePapelNasEncomendas() === 'adm';
  const id = useId();
  const [busca, setBusca] = useState('');
  const [grupo, setGrupo] = useState<GrupoPrincipal | null>(null);
  const [textoDaCategoria, setTextoDaCategoria] = useState('');
  const [subcategoria, setSubcategoria] = useState('');
  const [preco, setPreco] = useState<SituacaoDoPreco | ''>('');
  const [situacao, setSituacao] = useState<SituacaoDoEstoque | ''>('');
  const [inativos, setInativos] = useState(false);
  const [pagina, setPagina] = useState(1);
  const [novo, setNovo] = useState(false);
  const [aberto, setAberto] = useState<string | null>(null);
  const [aviso, setAviso] = useState('');
  const [inventario, setInventario] = useState(false);

  const todos = useMemo(() => lista.data ?? [], [lista.data]);
  const quantosInativos = useMemo(() => todos.filter((i) => !insumoAtivo(i)).length, [todos]);
  const insumos = useMemo(() => (inativos ? todos : todos.filter(insumoAtivo)), [todos, inativos]);
  const principais = useMemo(() => gruposPrincipais(insumos), [insumos]);
  const categorias = useMemo(() => gruposDeInsumos(insumos).filter((g) => grupo === null || grupoPrincipal(g.nome) === grupo), [insumos, grupo]);
  const semPreco = useMemo(() => insumos.filter((i) => situacaoDoPreco(i) === 'sem').length, [insumos]);
  const referencia = useMemo(() => dataDaReferencia(todos), [todos]);
  const antiga = referenciaAntiga(referencia, hoje);

  // a categoria exata vale quando o texto é o nome de uma delas (maiúsculas e acentos não contam)
  const categoriaAtual = textoDaCategoria.trim() ? categorias.find((g) => chaveDaCategoria(g.nome) === chaveDaCategoria(textoDaCategoria)) : undefined;
  const categoriaInvalida = textoDaCategoria.trim() !== '' && !categoriaAtual;
  // a lista filtra quase dois mil itens: o campo de busca responde na hora e a lista acompanha logo depois (no celular,
  // digitar não espera a lista)
  const buscaDaLista = useDeferredValue(busca);
  const visiveis = useMemo(
    () =>
      buscarInsumos(insumos, buscaDaLista).filter(
        (i) =>
          (grupo === null || grupoPrincipal(i.categoria) === grupo) &&
          (!categoriaAtual || chaveDaCategoria(i.categoria) === categoriaAtual.chave) &&
          (!subcategoria || chaveDaCategoria(i.subcategoria) === subcategoria) &&
          (!preco || situacaoDoPreco(i) === preco) &&
          // o item "Não uso" (pedido da dona de 03/11/2026) mostra o selo "Não uso", não a situação do estoque
          (!situacao || (!i.naoUso && situacaoDoEstoque(i) === situacao)),
      ),
    [insumos, buscaDaLista, grupo, categoriaAtual, subcategoria, preco, situacao],
  );
  const paginas = Math.max(1, Math.ceil(visiveis.length / ITENS_POR_PAGINA));
  const atual = Math.min(pagina, paginas);
  const daPagina = visiveis.slice((atual - 1) * ITENS_POR_PAGINA, atual * ITENS_POR_PAGINA);
  const doAberto = aberto ? todos.find((i) => i.id === aberto) : undefined;
  const comFiltro = !!busca.trim() || grupo !== null || !!categoriaAtual || !!preco || !!situacao;

  /** Qualquer filtro novo volta à primeira página. */
  function filtrar(mudar: () => void) {
    mudar();
    setPagina(1);
  }
  function escolherGrupo(g: GrupoPrincipal | null) {
    filtrar(() => {
      setGrupo(g);
      setTextoDaCategoria('');
      setSubcategoria('');
    });
  }
  function escreverCategoria(texto: string) {
    filtrar(() => {
      setTextoDaCategoria(texto);
      setSubcategoria('');
      // escolher uma categoria de outro grupo (com "Todos" marcado) já marca o grupo dela
      const achada = gruposDeInsumos(insumos).find((g) => chaveDaCategoria(g.nome) === chaveDaCategoria(texto));
      if (achada && grupo !== null && grupoPrincipal(achada.nome) !== grupo) setGrupo(grupoPrincipal(achada.nome));
    });
  }

  return (
    <>
      <div className="mb-4 flex flex-wrap gap-2">
        {/* grava insumos e estoque, então só o ADM vê "Importar planilha", "Inventário" e "Novo insumo" */}
        {podeGravar &&
          (aoImportar ? (
            <Button variant="outline" onClick={aoImportar}>
              <FileSpreadsheet aria-hidden />
              Importar planilha
            </Button>
          ) : (
            <Button asChild variant="outline">
              <a href={ENDERECO_DOS_INSUMOS} target="_blank" rel="noopener noreferrer">
                <FileSpreadsheet aria-hidden />
                Importar planilha
              </a>
            </Button>
          ))}
        {/* a contagem do estoque na tela (pedido da dona de 03/11/2026); botão escondido em 04/11/2026 a pedido da dona (ela
            tem ajustes para depois): nada do inventário foi apagado */}
        {podeGravar && INVENTARIO_NA_TELA && (
          <Button variant="outline" onClick={() => setInventario(true)}>
            <ClipboardList aria-hidden />
            Inventário
          </Button>
        )}
        {podeGravar && (
          <Button
            onClick={() => {
              setAviso('');
              setNovo(true);
            }}
          >
            <Plus aria-hidden />
            Novo insumo
          </Button>
        )}
      </div>
      <AvisoDosPrecos referencia={referencia} antiga={antiga} />
      {aviso && <AvisoDeSucesso>{aviso}</AvisoDeSucesso>}
      {lista.isError && <Alerta>Não foi possível carregar os insumos.</Alerta>}
      {lista.isLoading && <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" aria-label="Carregando" />}
      {lista.data && (
        <>
          {/* os grupos principais: a navegação de primeiro nível, com a contagem */}
          <nav aria-label="Grupos" className="-mx-4 mb-3 overflow-x-auto px-4 pb-1 [scrollbar-width:none] md:-mx-8 md:px-8">
            <ul className="flex w-max gap-1.5 lg:w-auto lg:flex-wrap">
              <li>
                <BotaoDoGrupo nome="Todos" quantidade={insumos.length} ativo={grupo === null} aoEscolher={() => escolherGrupo(null)} />
              </li>
              {principais.map((g) => (
                <li key={g.nome}>
                  <BotaoDoGrupo nome={g.nome} quantidade={g.quantidade} ativo={grupo === g.nome} aoEscolher={() => escolherGrupo(grupo === g.nome ? null : g.nome)} />
                </li>
              ))}
            </ul>
          </nav>

          {/* a barra: busca, categoria exata e filtros */}
          <div data-filtros className="mb-2 grid grid-cols-2 gap-2 md:flex md:flex-wrap md:items-center">
            <div className="relative col-span-2 md:min-w-[14rem] md:flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <Input
                type="search"
                aria-label="Buscar por nome ou código"
                placeholder="Buscar por nome ou código"
                className="h-10 pl-9"
                value={busca}
                onChange={(e) => filtrar(() => setBusca(e.target.value))}
              />
            </div>
            <div className="relative col-span-2 md:w-[14rem] md:shrink-0">
              <Input
                aria-label="Categoria"
                list={`${id}-categorias`}
                autoComplete="off"
                placeholder={grupo ? `Categorias de ${rotuloDoValor(grupo).toLocaleLowerCase('pt-BR')}` : 'Todas as categorias'}
                aria-invalid={categoriaInvalida || undefined}
                className={cn('h-10 pr-9', categoriaAtual && 'border-primary/60 font-medium')}
                value={textoDaCategoria}
                onChange={(e) => escreverCategoria(e.target.value)}
              />
              <datalist id={`${id}-categorias`}>
                {categorias.map((g) => (
                  <option key={g.chave} value={rotuloDaCategoria(g.nome)}>
                    {numeroBR(g.quantidade, 0)} {g.quantidade === 1 ? 'item' : 'itens'}
                  </option>
                ))}
              </datalist>
              {textoDaCategoria && (
                <button
                  type="button"
                  aria-label="Limpar categoria"
                  title="Limpar categoria"
                  onClick={() => escreverCategoria('')}
                  className="absolute right-1.5 top-1/2 grid h-7 w-7 -translate-y-1/2 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <X className="h-4 w-4" aria-hidden />
                </button>
              )}
            </div>
            {categoriaAtual && categoriaAtual.subcategorias.length > 0 && (
              <div className="col-span-2 md:w-[11rem] md:shrink-0">
                <FiltroDropdown
                  ariaLabel="Subcategoria"
                  className="w-full"
                  rotuloTodos="Todas as subcategorias"
                  valores={subcategoria ? [subcategoria] : []}
                  onChange={(v) => filtrar(() => setSubcategoria(v[0] ?? ''))}
                  opcoes={categoriaAtual.subcategorias.map((s) => ({ value: s.chave, label: `${rotuloDaCategoria(s.nome)} (${s.quantidade})` }))}
                />
              </div>
            )}
            <div className="md:w-[10rem] md:shrink-0">
              <FiltroDropdown
                ariaLabel="Preço"
                className="w-full"
                rotuloTodos="Todos os preços"
                valores={preco ? [preco] : []}
                onChange={(v) => filtrar(() => setPreco((v[0] as SituacaoDoPreco | undefined) ?? ''))}
                opcoes={PRECOS.map((p) => ({ value: p, label: ROTULO_DO_PRECO[p] }))}
              />
            </div>
            <div className="md:w-[11rem] md:shrink-0">
              <FiltroDropdown
                ariaLabel="Situação do estoque"
                className="w-full"
                rotuloTodos="Todo o estoque"
                valores={situacao ? [situacao] : []}
                onChange={(v) => filtrar(() => setSituacao((v[0] as SituacaoDoEstoque | undefined) ?? ''))}
                opcoes={SITUACOES.map((s) => ({ value: s, label: `Estoque ${s.toLocaleLowerCase('pt-BR')}` }))}
              />
            </div>
          </div>
          {categoriaInvalida && <p className="mb-2 text-[12.5px] text-muted-foreground">Escolha uma categoria da lista.</p>}

          <div className="mb-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
            <p aria-label="Contagem" className="text-[12px] tabular-nums text-muted-foreground">
              {numeroBR(insumos.length, 0)} {insumos.length === 1 ? 'item' : 'itens'}, {numeroBR(semPreco, 0)} sem preço
              {comFiltro && `. Mostrando ${numeroBR(visiveis.length, 0)}`}
            </p>
            {quantosInativos > 0 && (
              <div className="flex items-center gap-2 text-[12.5px] text-muted-foreground">
                <Checkbox id={`${id}-inativos`} checked={inativos} onCheckedChange={(marcado) => filtrar(() => setInativos(marcado === true))} />
                <Label htmlFor={`${id}-inativos`} className="cursor-pointer text-[12.5px] font-normal text-muted-foreground">
                  {`Mostrar inativos (${numeroBR(quantosInativos, 0)})`}
                </Label>
              </div>
            )}
          </div>
          {!insumos.length ? (
            <p className="rounded-xl border bg-card p-5 text-muted-foreground">Nenhum insumo cadastrado.</p>
          ) : !visiveis.length ? (
            <p className="py-10 text-center text-muted-foreground">Nenhum insumo encontrado.</p>
          ) : (
            <>
              <div className="overflow-hidden rounded-xl border bg-card">
                <div aria-hidden className="flex items-center justify-between gap-3 border-b border-border bg-card px-4 py-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground sm:px-5">
                  <span>Descrição</span>
                  <span>Preço de compra</span>
                </div>
                <ul aria-label="Insumos">
                  {daPagina.map((i) => (
                    <ItemDaLista
                      key={i.id}
                      insumo={i}
                      aberto={aberto === i.id}
                      aoAbrir={() => {
                        setAviso('');
                        setAberto(i.id);
                      }}
                    />
                  ))}
                </ul>
              </div>
              {paginas > 1 && (
                <nav aria-label="Páginas" className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                  <p className="text-[12.5px] tabular-nums text-muted-foreground">
                    Mostrando {numeroBR((atual - 1) * ITENS_POR_PAGINA + 1, 0)} A {numeroBR((atual - 1) * ITENS_POR_PAGINA + daPagina.length, 0)} de {numeroBR(visiveis.length, 0)}
                  </p>
                  <div className="flex items-center gap-2">
                    <Button variant="outline" size="sm" disabled={atual <= 1} onClick={() => setPagina(atual - 1)}>
                      <ChevronLeft aria-hidden />
                      Anterior
                    </Button>
                    <p className="min-w-[7.5rem] text-center text-[13px] font-medium tabular-nums">
                      Página {atual} de {paginas}
                    </p>
                    <Button variant="outline" size="sm" disabled={atual >= paginas} onClick={() => setPagina(atual + 1)}>
                      Próxima
                      <ChevronRight aria-hidden />
                    </Button>
                  </div>
                </nav>
              )}
            </>
          )}
        </>
      )}

      {podeGravar && inventario && <JanelaDoInventario insumos={todos} aoFechar={() => setInventario(false)} />}
      {podeGravar && novo && (
        <JanelaDoNovoInsumo
          insumos={todos}
          aoFechar={() => setNovo(false)}
          aoSalvar={() => {
            setNovo(false);
            setAviso('Insumo salvo.');
          }}
        />
      )}
      {doAberto && (
        <JanelaDoInsumo
          key={doAberto.id}
          insumo={doAberto}
          insumos={todos}
          aoFechar={() => setAberto(null)}
          aoExcluir={() => {
            setAberto(null);
            setAviso('Insumo excluído.');
          }}
        />
      )}
    </>
  );
}

/**
 * O cartão do aviso dos preços: o ícone, o aviso da dona em destaque e, embaixo, a data da referência ("Atualizado em
 * …"). Passados 30 dias, o cartão muda para o tom de atenção e pede para conferir os valores.
 */
function AvisoDosPrecos({ referencia, antiga }: { referencia: string | null; antiga: boolean }) {
  const Icone = antiga ? AlertTriangle : Info;
  // O OK esconde o aviso até fechar a aba do navegador (a dona pediu um OK dentro do cartão).
  const [fechado, setFechado] = useState(() => {
    try {
      return sessionStorage.getItem(CHAVE_DO_AVISO_FECHADO) === '1';
    } catch {
      return false;
    }
  });
  if (fechado) return null;
  const fechar = () => {
    setFechado(true);
    try {
      sessionStorage.setItem(CHAVE_DO_AVISO_FECHADO, '1');
    } catch {
      // sem armazenamento: some só nesta tela
    }
  };
  return (
    <section
      role="note"
      aria-label="Aviso dos preços"
      data-antiga={antiga || undefined}
      className={cn('mb-4 flex gap-3 rounded-xl border px-4 py-3.5 sm:items-center sm:px-5', antiga ? 'border-warning/40 bg-warning/10' : 'border-primary/20 bg-accent/70')}
    >
      <span aria-hidden className={cn('grid h-9 w-9 shrink-0 place-items-center rounded-full', antiga ? 'bg-warning/20 text-foreground' : 'bg-card text-foreground shadow-sm')}>
        <Icone className="h-[1.1rem] w-[1.1rem]" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[14.5px] font-semibold leading-snug text-foreground">{AVISO_DOS_PRECOS}</p>
        <p className="mt-0.5 text-[12.5px] leading-snug tabular-nums text-muted-foreground">
          {referencia ? <>Preço de referência. Atualizado em {dataBR(referencia)}.</> : 'Nenhum preço de referência em uso.'}
          {antiga && <span className="mt-0.5 block font-semibold text-foreground">{AVISO_DA_REFERENCIA_ANTIGA}</span>}
        </p>
      </div>
      <Button type="button" variant="outline" size="sm" className="shrink-0 self-center" onClick={fechar}>
        OK
      </Button>
    </section>
  );
}

/** Um botão da faixa dos grupos principais: o nome e a contagem; o escolhido fica preenchido. */
function BotaoDoGrupo({ nome, quantidade, ativo, aoEscolher }: { nome: string; quantidade: number; ativo: boolean; aoEscolher(): void }) {
  return (
    <button
      type="button"
      aria-pressed={ativo}
      onClick={aoEscolher}
      className={cn(
        'flex h-9 items-center gap-2 whitespace-nowrap rounded-full border px-3.5 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        ativo ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card text-foreground hover:border-primary/40 hover:bg-accent/50',
      )}
    >
      {rotuloDoValor(nome)}
      <span className={cn('rounded-full px-1.5 text-[11.5px] tabular-nums', ativo ? 'bg-primary-foreground/20' : 'bg-muted text-muted-foreground')}>{numeroBR(quantidade, 0)}</span>
    </button>
  );
}

/**
 * Uma linha da lista: só a Descrição e o Preço De Compra (por unidade do insumo), sem ponto colorido, e o selo
 * "Inativo" do desativado. A linha inteira é o botão que abre a janela do item.
 */
function ItemDaLista({ insumo: i, aberto, aoAbrir }: { insumo: Insumo; aberto: boolean; aoAbrir(): void }) {
  const situacao = situacaoDoPreco(i);
  const inativo = !insumoAtivo(i);
  return (
    <li data-insumo={i.id} className="border-b border-border/60 last:border-b-0">
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={aberto}
        onClick={aoAbrir}
        className={cn(
          'flex min-h-[3.25rem] w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-accent/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:px-5',
          aberto && 'bg-accent/30',
        )}
      >
        <span title={i.nome} className={cn('min-w-0 flex-1 truncate text-[14px] font-medium leading-snug', inativo && 'text-muted-foreground')}>
          {emFrase(i.nome)}
        </span>
        {inativo && <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[11.5px] font-semibold text-muted-foreground">Inativo</span>}
        {i.naoUso && <SeloNaoUso />}
        {/* sem ponto colorido antes do preço (pedido da dona de 16/10/2026): o Preço de Referência fica dito na janela */}
        <span data-preco className="flex shrink-0 items-center gap-2 text-[13.5px] tabular-nums">
          {situacao === 'sem' ? (
            <span className="text-muted-foreground">Sem preço</span>
          ) : (
            <span>
              <span className="font-semibold">{reais(precoPorUnidade(i))}</span>
              <span className="text-[12px] text-muted-foreground"> / {i.unidade}</span>
            </span>
          )}
        </span>
      </button>
    </li>
  );
}
