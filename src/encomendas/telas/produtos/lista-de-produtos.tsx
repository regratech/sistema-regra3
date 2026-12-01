import { useQuery } from '@tanstack/react-query';
import { ChevronRight, Copy, FileSpreadsheet, Loader2, Package, Plus, Search, Star, Store } from 'lucide-react';
import { useState } from 'react';
import FiltroDropdown from '@/components/FiltroDropdown';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { useEntradaNasEncomendas } from '@/encomendas/dados/api';
import { useProdutos } from '@/encomendas/dados/consultas-da-producao';
import { useCategorias, useEmbalagens } from '@/encomendas/dados/consultas-dos-produtos';
import { chamarRepositorio, chavesDasEncomendas, usePapelNasEncomendas } from '@/encomendas/dados/repositorio';
import { categoriasDaTela } from '@/encomendas/dominio/categorias';
import { arredondar, formatarReais } from '@/encomendas/dominio/dinheiro';
import { precoDeVenda } from '@/encomendas/dominio/precificacao';
import {
  apareceNaLoja,
  disponibilidadeDe,
  DISPONIBILIDADES,
  estaAVenda,
  temPrecoDeVenda,
  vendidoPorPeso,
  type Disponibilidade,
  type Embalagem,
  type Produto,
} from '@/encomendas/dominio/produtos';
import { emFrase } from '@/encomendas/dominio/titulo';
import { alternarDestaque, comoMostrarTodasDe, destaquesDe, MAXIMO_DE_DESTAQUES_POR_CATEGORIA } from '@/encomendas/dominio/todas-na-vitrine';
import { cn } from '@/lib/utils';
import { Alerta } from '../pedidos/alerta';
import { AbasDasSecoes } from './abas-das-secoes';
import { JanelaDasCategorias } from './janela-das-categorias';
import { JanelaDoProduto } from './janela-do-produto';
import { JanelaDoProdutoNovo } from './novo-produto';
import {
  ehLojaRegra3,
  ENDERECO_DA_IMPORTACAO_DE_PRODUTOS,
  estaNaAba,
  semAcento,
  TITULOS_DAS_ABAS,
  type AbaDosProdutos,
} from './produtos-regras';
import { BarraDaSelecao, PilulasDeCategoria } from './selecao-em-lote';
import { BOTAO_DA_BARRA } from './selecao-em-lote-regras';
import { useMudarDisponibilidade, useMudarDisponibilidadeEmLote } from './usar-mudar-disponibilidade';
import { useSalvarConfiguracao, type Configuracao } from './usar-salvar-configuracao';
import { VerEmNossosModelos } from './ver-em-nossos-modelos';

const ABAS_DOS_PRODUTOS: { id: AbaDosProdutos; titulo: string; icone: typeof Package }[] = [
  { id: 'na-vitrine', titulo: TITULOS_DAS_ABAS['na-vitrine'], icone: Store },
  { id: 'meus-produtos', titulo: TITULOS_DAS_ABAS['meus-produtos'], icone: Package },
  { id: 'do-regra3', titulo: TITULOS_DAS_ABAS['do-regra3'], icone: Copy },
];

/** A configuração da loja (os destaques de "Todas"): a mesma chave da que a tela do pedido usa, com os campos desta tela. */
function useConfiguracaoDosDestaques() {
  return useQuery({ queryKey: chavesDasEncomendas.configuracao, queryFn: () => chamarRepositorio<Configuracao>('configuracao', 'obter') });
}

/**
 * `/encomendas/produtos`: os produtos em lista, por categoria, com o preço de venda e a disponibilidade (À Venda, Esgotado
 * Visível ou Fora Da Vitrine) de cada um; um clique abre o produto (`aoAbrir`: a janela do produto liga aqui). "Novo
 * Produto" cadastra um à mão. O PAX (planejar evento) saiu desta página (pedido da dona de 04/11/2026). Abas
 * (09/11/2026): "Na vitrine" (o que o cliente vê: `apareceNaLoja`, À Venda ou Esgotado Visível e com preço de venda, de
 * todas as origens), "Meus produtos" (os criados pelo buffet; a página abre nela) e "Produtos Festa salva" (os copiados do
 * Regra 3; some no próprio Regra 3, onde tudo é "meu"). Desde 10/11/2026: "Categorias" só na aba "Na vitrine"; em todas
 * as abas, a busca pelo nome (lupa) e uma caixinha em cada linha, com "Pôr na vitrine" e "Tirar da vitrine" para os
 * selecionados; as pílulas de categoria filtram a aba (voltam a "Todas" ao trocar de aba). Proposta 12 (10/11/2026):
 * copiar do Festa salva fica só em Nossos modelos ("Ver em Nossos modelos"). Quem só lê (papel `leitura`) vê a lista,
 * sem nada que grava.
 */
export function ListaDeProdutos({ aoAbrir }: { aoAbrir?(id: string): void }) {
  const podeGravar = usePapelNasEncomendas() === 'adm';
  const produtos = useProdutos();
  const embalagens = useEmbalagens();
  const categorias = useCategorias();
  // o produto aberto (a janela dele); `aoAbrir` é o ponto único por onde a linha abre
  const [aberto, setAberto] = useState<string | null>(null);
  const [novo, setNovo] = useState(false);
  const [categoriasAbertas, setCategoriasAbertas] = useState(false);
  const [aba, setAba] = useState<AbaDosProdutos>('meus-produtos');
  // no Regra+ a loja é a da entrada: a do Regra 3 é a que tem o id dele
  const ehRegra3 = ehLojaRegra3(useEntradaNasEncomendas().data?.loja.id);
  const abas = ehRegra3 ? ABAS_DOS_PRODUTOS.filter((a) => a.id !== 'do-regra3') : ABAS_DOS_PRODUTOS;
  const pronto = !!produtos.data && !!embalagens.data && !!categorias.data;
  const produtoAberto = aberto ? produtos.data?.find((p) => p.id === aberto) : undefined;
  const erro = produtos.isError || embalagens.isError || categorias.isError;
  // na ordem da lista do buffet (04/11/2026); o produto antigo de uma categoria fora da lista fica numa com o nome gravado
  const [busca, setBusca] = useState('');
  const [categoria, setCategoria] = useState<string | null>(null);
  const termo = semAcento(busca.trim());
  const daAba = pronto ? produtos.data!.filter((p) => estaNaAba(p, aba, ehRegra3)) : [];
  // as pílulas: as categorias que a aba tem, na ordem da lista do buffet
  const guardadas = daAba.map((p) => p.categoria);
  const categoriasDaAba = categoriasDaTela(categorias.data ?? [], guardadas).filter((c) => guardadas.includes(c));
  const lista = daAba.filter((p) => (!termo || semAcento(p.nome).includes(termo)) && (categoria === null || p.categoria === categoria));
  const [marcados, setMarcados] = useState<ReadonlySet<string>>(new Set());
  // só contam os que estão à vista (a aba e a busca)
  const selecionados = lista.filter((p) => marcados.has(p.id)).map((p) => p.id);
  const emLote = useMudarDisponibilidadeEmLote();
  // os destaques de "Todas" (12/11/2026): a estrela só em "Na vitrine" e só quando a loja mostra com "Ver todas"
  const configuracao = useConfiguracaoDosDestaques();
  const comEstrelas = podeGravar && aba === 'na-vitrine' && !!configuracao.data && comoMostrarTodasDe(configuracao.data.comoMostrarTodas) === 'com-ver-todas';
  const destaques = destaquesDe(configuracao.data?.destaquesNaCategoria);
  const salvarDestaques = useSalvarConfiguracao(() => undefined);
  function alternar(id: string) {
    // a lista é relida na hora de gravar (outra estrela pode ter acabado de ser salva)
    salvarDestaques.mutate((guardada) => {
      const nova = alternarDestaque(destaquesDe(guardada.destaquesNaCategoria), id, produtos.data ?? []);
      return nova ? { destaquesNaCategoria: nova } : {};
    });
  }
  function abrir(id: string) {
    setAberto(id);
    aoAbrir?.(id);
  }
  function marcar(id: string, sim: boolean) {
    setMarcados((atual) => {
      const novo = new Set(atual);
      if (sim) novo.add(id);
      else novo.delete(id);
      return novo;
    });
  }
  function mudarEmLote(disponibilidade: Disponibilidade) {
    emLote.mutate({ ids: selecionados, disponibilidade }, { onSuccess: () => setMarcados(new Set()) });
  }
  const secoes = categoriasDaTela(categorias.data ?? [], lista.map((p) => p.categoria))
    .map((categoria) => ({ categoria, itens: lista.filter((p) => p.categoria === categoria) }))
    .filter((s) => s.itens.length > 0);
  const campoDeBusca = (
    <div className="relative">
      <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
      <Input type="search" aria-label="Buscar produto" placeholder="Nome do produto" className="pl-10" value={busca} onChange={(e) => setBusca(e.target.value)} />
    </div>
  );
  const pilulas = categoriasDaAba.length > 0 && <PilulasDeCategoria categorias={categoriasDaAba} ativa={categoria} aoEscolher={setCategoria} />;

  return (
    <>
      {pronto && (
        <div className="mb-4 flex flex-wrap gap-2">
          {/* "Importar planilha" ainda é a tela do sistema de sempre, aberta em outra aba; grava produtos, então só o ADM a vê */}
          {podeGravar && (
            <Button asChild variant="outline">
              <a href={ENDERECO_DA_IMPORTACAO_DE_PRODUTOS} target="_blank" rel="noopener noreferrer">
                <FileSpreadsheet aria-hidden />
                Importar planilha
              </a>
            </Button>
          )}
          {podeGravar && aba === 'na-vitrine' && (
            <Button variant="outline" onClick={() => setCategoriasAbertas(true)}>
              Categorias
            </Button>
          )}
          {/* "Novo produto" só em "Meus produtos" (pedido da dona de 11/11/2026) */}
          {podeGravar && aba === 'meus-produtos' && (
            <Button onClick={() => setNovo(true)}>
              <Plus aria-hidden /> Novo produto
            </Button>
          )}
        </div>
      )}
      {pronto ? null : erro ? <Alerta>Não foi possível carregar os produtos.</Alerta> : <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" aria-label="Carregando" />}
      {pronto && (
        <>
          <div className="mb-6">
            <AbasDasSecoes
              rotulo="Produtos"
              deitadas
              ativa={aba}
              aoEscolher={(id) => {
                setAba(id as AbaDosProdutos);
                setMarcados(new Set());
                setCategoria(null);
              }}
              partes={abas}
            />
          </div>
          <div role="tabpanel" id={`painel-${aba}`} aria-labelledby={`aba-${aba}`}>
            {/* proposta 12: copiar outros produtos do Festa salva é em Nossos modelos */}
            {podeGravar && aba === 'do-regra3' && <VerEmNossosModelos aba="produtos" />}
            <div className="mb-4">{campoDeBusca}</div>
            {pilulas}
            {podeGravar && lista.length > 0 && (
              // como em Pedidos: a seleção sempre à mão; as ações só com algum selecionado
              <BarraDaSelecao
                visiveis={lista.length}
                selecionados={selecionados.length}
                ocupado={emLote.isPending}
                aoMarcarTodos={(sim) => setMarcados(sim ? new Set(lista.map((p) => p.id)) : new Set())}
                aoLimpar={() => setMarcados(new Set())}
              >
                <Button variant="outline" size="sm" className={BOTAO_DA_BARRA} disabled={emLote.isPending} onClick={() => mudarEmLote('a-venda')}>
                  Pôr na vitrine
                </Button>
                <Button variant="outline" size="sm" className={BOTAO_DA_BARRA} disabled={emLote.isPending} onClick={() => mudarEmLote('oculto')}>
                  Tirar da vitrine
                </Button>
              </BarraDaSelecao>
            )}
            {emLote.isError && <Alerta>{emLote.error instanceof Error ? emLote.error.message : String(emLote.error)}</Alerta>}
            {comEstrelas && salvarDestaques.isError && (
              <Alerta>{salvarDestaques.error instanceof Error ? salvarDestaques.error.message : 'Não foi possível salvar.'}</Alerta>
            )}
            {secoes.map((s) => (
              <ListaDaCategoria
                key={s.categoria}
                categoria={s.categoria}
                produtos={s.itens}
                embalagens={embalagens.data!}
                podeGravar={podeGravar}
                aoAbrir={abrir}
                marcados={marcados}
                aoMarcar={marcar}
                estrelas={
                  comEstrelas
                    ? {
                        marcados: destaques,
                        // contam os da categoria inteira (também os que a busca escondeu)
                        naCategoria: destaques.filter((d) => produtos.data!.find((p) => p.id === d)?.categoria === s.categoria).length,
                        ocupado: salvarDestaques.isPending,
                        aoAlternar: alternar,
                      }
                    : undefined
                }
              />
            ))}
          </div>
        </>
      )}
      {podeGravar && categoriasAbertas && pronto && <JanelaDasCategorias produtos={produtos.data!} aoFechar={() => setCategoriasAbertas(false)} />}
      {/* o produto aberto: a janela relê o produto da lista e fecha sozinha se ele saiu dela */}
      {pronto && produtoAberto && <JanelaDoProduto key={produtoAberto.id} produto={produtoAberto} embalagens={embalagens.data!} aoFechar={() => setAberto(null)} />}
      {podeGravar && novo && pronto && <JanelaDoProdutoNovo embalagens={embalagens.data!} aoFechar={() => setNovo(false)} />}
    </>
  );
}

function ListaDaCategoria({
  categoria,
  produtos,
  embalagens,
  podeGravar,
  aoAbrir,
  marcados,
  aoMarcar,
  estrelas,
}: {
  categoria: string;
  produtos: Produto[];
  embalagens: Embalagem[];
  podeGravar: boolean;
  aoAbrir(id: string): void;
  marcados: ReadonlySet<string>;
  aoMarcar(id: string, sim: boolean): void;
  /** A estrela "Destaque na categoria" (12/11/2026): os marcados, quantos a categoria já tem e o que fazer ao clicar. */
  estrelas?: { marcados: readonly string[]; naCategoria: number; ocupado: boolean; aoAlternar(id: string): void };
}) {
  const mudar = useMudarDisponibilidade();
  const cheia = !!estrelas && estrelas.naCategoria >= MAXIMO_DE_DESTAQUES_POR_CATEGORIA;
  return (
    <section aria-label={categoria} className="mb-8">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{categoria}</h2>
        {estrelas && (
          <p className="flex items-center gap-1 text-[12px] text-muted-foreground">
            <Star className="h-3.5 w-3.5 fill-primary text-primary" aria-hidden />
            <span className="tabular-nums">{`${estrelas.naCategoria} de ${MAXIMO_DE_DESTAQUES_POR_CATEGORIA}`}</span>
            <span aria-hidden>·</span>
            <span>{`Até ${MAXIMO_DE_DESTAQUES_POR_CATEGORIA} por categoria.`}</span>
          </p>
        )}
      </div>
      <ul className="overflow-hidden rounded-xl border border-border bg-card">
        {produtos.map((p) => {
          const embalagem = embalagens.find((e) => e.id === p.embalagemId);
          const preco = precoDeVenda(p, embalagem);
          const aVenda = estaAVenda(p);
          const disponibilidade = disponibilidadeDe(p);
          // sem preço de venda (Preço Calculado ainda sem fórmula), o produto só fica Fora Da Vitrine: as outras ficam apagadas
          const opcoes = DISPONIBILIDADES.map((d) => ({ value: d.id, label: d.nome, disabled: d.id !== 'oculto' && !temPrecoDeVenda(p) }));
          return (
            <li
              key={p.id}
              className={cn('flex flex-wrap items-stretch border-t border-border/60 first:border-t-0 sm:flex-nowrap', marcados.has(p.id) && 'bg-accent/40')}
            >
              <div className="flex min-w-0 flex-1 basis-full items-stretch sm:basis-0">
                {podeGravar && (
                  <div className="flex shrink-0 items-center pl-4">
                    <Checkbox aria-label={`Selecionar ${p.nome}`} checked={marcados.has(p.id)} onCheckedChange={(marcado) => aoMarcar(p.id, marcado === true)} />
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => aoAbrir(p.id)}
                  className={cn(
                    'flex min-w-0 flex-1 items-center gap-3 py-3 pr-2 text-left transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
                    podeGravar ? 'pl-3' : 'pl-4',
                  )}
                >
                  <span className={cn('min-w-0 flex-1 font-medium leading-snug', !aVenda && 'text-muted-foreground')}>{emFrase(p.nome)}</span>
                  <span className={cn('flex shrink-0 flex-col items-end gap-0.5 text-[13px] leading-tight tabular-nums', !aVenda && 'opacity-60')}>
                    <span className="text-muted-foreground">
                      {preco === null ? <span className="font-semibold">Sem preço de venda</span> : <b className="font-semibold text-foreground">{formatarReais(arredondar(preco))}</b>}
                      {/* o produto por peso (27/11/2026): o preço é o do kg, como a vitrine mostra */}
                      {preco !== null && vendidoPorPeso(p) && ' / kg'}
                    </span>
                  </span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                </button>
              </div>
              <div className="flex w-full shrink-0 flex-wrap items-center gap-2 border-t border-border/60 px-3 py-2 sm:w-auto sm:flex-nowrap sm:border-l sm:border-t-0">
                {podeGravar ? (
                  <>
                    {estrelas &&
                      (() => {
                        const ligada = estrelas.marcados.includes(p.id);
                        const rotulo = ligada ? 'Tirar o destaque' : cheia ? `Já há ${MAXIMO_DE_DESTAQUES_POR_CATEGORIA} destaques nesta categoria` : 'Destacar na categoria';
                        return (
                          <button
                            type="button"
                            aria-label="Destaque na categoria"
                            aria-pressed={ligada}
                            title={rotulo}
                            disabled={estrelas.ocupado || (!ligada && cheia)}
                            onClick={() => estrelas.aoAlternar(p.id)}
                            className={cn(
                              'grid h-9 w-9 shrink-0 place-items-center rounded-md border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-40',
                              ligada ? 'border-primary bg-accent text-accent-foreground' : 'border-input text-muted-foreground hover:border-primary/50 hover:text-foreground',
                            )}
                          >
                            <Star className={cn('h-4 w-4', ligada && 'fill-current')} aria-hidden />
                          </button>
                        );
                      })()}
                    <FiltroDropdown
                      opcoes={opcoes}
                      valores={[disponibilidade]}
                      onChange={(v) => v[0] && mudar.mutate({ id: p.id, disponibilidade: v[0] as Disponibilidade })}
                      rotuloTodos={DISPONIBILIDADES.find((d) => d.id === disponibilidade)?.nome ?? disponibilidade}
                      semOpcaoTodos
                      manterEscolha
                      ariaLabel={`${p.nome}: disponibilidade`}
                      className={cn('flex-1 font-semibold sm:w-[11.5rem] sm:flex-none', !aVenda && 'text-muted-foreground')}
                    />
                    {/* tirar da vitrine não apaga: o produto fica em "Meus produtos" (09/11/2026); sem preço de venda, o cliente não o vê
                        e ele só pode ficar fora (o "Pôr na vitrine" desativado) */}
                    {!apareceNaLoja(p) ? (
                      <Button variant="outline" size="sm" className="shrink-0" disabled={!temPrecoDeVenda(p)} onClick={() => mudar.mutate({ id: p.id, disponibilidade: 'a-venda' })}>
                        Pôr na vitrine
                      </Button>
                    ) : (
                      <Button variant="outline" size="sm" className="shrink-0" onClick={() => mudar.mutate({ id: p.id, disponibilidade: 'oculto' })}>
                        Tirar da vitrine
                      </Button>
                    )}
                  </>
                ) : (
                  // quem só lê vê a disponibilidade como texto, sem o que a muda
                  <span className={cn('text-sm font-semibold', !aVenda && 'text-muted-foreground')}>{DISPONIBILIDADES.find((d) => d.id === disponibilidade)?.nome}</span>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
