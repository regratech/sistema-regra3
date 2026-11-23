import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, ChevronDown, Eraser, Loader2, PackagePlus, Plus, Printer, RotateCcw, Trash2, Wheat } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import ConfirmDialog from '@/components/ConfirmDialog';
import FiltroDropdown from '@/components/FiltroDropdown';
import { Button } from '@/components/ui/button';
import { invalidarCompras, invalidarEstoque, useInsumos, useListaDeCompras, usePlanosDeEvento, useProdutos, useReceitas } from '@/encomendas/dados/consultas-da-producao';
import { chamarRepositorio, chavesDasEncomendas, usePapelNasEncomendas } from '@/encomendas/dados/repositorio';
import {
  consolidarCompras,
  esperaEntrada,
  eventoDaOrigem,
  itemComprado,
  itemPendente,
  parteADefinir,
  paxDaOrigem,
  pedidoDaOrigem,
  produtoDaOrigem,
  quantidadesDoItem,
  receitaDaOrigem,
  tipoDaOrigem,
  type CompraConsolidada,
  type ItemDaLista,
  type ParteDaCompra,
  type TipoDaOrigem,
} from '@/encomendas/dominio/compras';
import { numeroBR } from '@/encomendas/dominio/dinheiro';
import { insumoPeloNome, type MotivoDoAlerta } from '@/encomendas/dominio/insumos';
import { numeroDoPedido, type Pedido } from '@/encomendas/dominio/pedidos';
import { emFrase } from '@/encomendas/dominio/titulo';
import { cn } from '@/lib/utils';
import { CARTAO, LINK } from '../pedido/estilos';
import { Alerta } from '../pedidos/alerta';
import { quantidadeDoIngrediente, TABELA } from '../producao/regras-da-producao';
import { ENDERECO_DOS_INSUMOS, mensagemDoErro, partePendente } from './compras-regras';
import { JanelaDeEntrada, JanelaDeItemManual, QuantidadeNaCelula } from './compras-janelas';

/** As origens como a tela as mostra: a de um pedido, a de um produto e a geral antiga são da Produção. */
type Grupo = 'estoque' | 'manual' | 'ajuste' | 'receita' | 'evento' | 'pax' | 'producao';
const GRUPOS: Grupo[] = ['estoque', 'manual', 'ajuste', 'receita', 'evento', 'pax', 'producao'];
const ROTULO_DO_GRUPO: Record<Grupo, string> = {
  estoque: 'Alerta automático',
  manual: 'Manual',
  ajuste: 'Ajuste manual',
  receita: 'Receita',
  evento: 'Evento',
  pax: 'PAX',
  producao: 'Produção',
};
const ROTULO_DO_MOTIVO: Record<MotivoDoAlerta, string> = { zerado: 'Estoque zerado', minimo: 'Estoque mínimo' };
const grupoDoTipo = (tipo: TipoDaOrigem): Grupo => (tipo === 'pedido' || tipo === 'produto' || tipo === 'geral' ? 'producao' : tipo);
const grupoDaParte = (p: ParteDaCompra) => grupoDoTipo(tipoDaOrigem(p.origem));
const parteComprada = (p: ParteDaCompra) => p.comprada !== undefined;
/** O nome guardado no padrão de escrita (primeira letra maiúscula), sem mudar o dado (pedido da dona de 04/11/2026). */
const nomeNaTela = (nome: string | undefined) => (nome === undefined ? undefined : emFrase(nome));

type Situacao = 'todos' | 'pendentes' | 'comprados';
const SITUACOES: { value: Situacao; label: string }[] = [
  { value: 'todos', label: 'Pendentes e comprados' },
  { value: 'pendentes', label: 'Pendentes' },
  { value: 'comprados', label: 'Comprados' },
];
type Nomes = { pedido(id: string): string | undefined; produto(id: string): string | undefined; receita(id: string): string | undefined; evento(id: string): string | undefined };

/** O pedido, o produto ou a receita de uma origem; alerta, manual e a marca antiga geral não têm nome. */
function nomeDaOrigem(p: ParteDaCompra, nomes: Nomes): string | undefined {
  const pedido = pedidoDaOrigem(p.origem);
  if (pedido) return nomes.pedido(pedido);
  const produto = produtoDaOrigem(p.origem);
  if (produto) return nomes.produto(produto);
  const evento = eventoDaOrigem(p.origem);
  if (evento) return nomes.evento(evento);
  const pax = paxDaOrigem(p.origem);
  if (pax) return `${pax} ${pax === 1 ? 'pessoa' : 'pessoas'}`;
  const receita = receitaDaOrigem(p.origem);
  return receita ? nomes.receita(receita) : undefined;
}

/** Por que o item está na lista: uma linha por tipo de origem, com os produtos/receitas (ou o motivo do alerta). */
function Origens({ partes, nomes }: { partes: ParteDaCompra[]; nomes: Nomes }) {
  const linhas = GRUPOS.flatMap((grupo) => {
    const doGrupo = partes.filter((p) => grupoDaParte(p) === grupo);
    if (!doGrupo.length) return [];
    const detalhes = grupo === 'estoque' ? doGrupo.flatMap((p) => (p.motivo ? [ROTULO_DO_MOTIVO[p.motivo]] : [])) : doGrupo.flatMap((p) => nomeDaOrigem(p, nomes) ?? []);
    return [{ grupo, detalhe: [...new Set(detalhes)].join(', ') }];
  });
  return linhas.map((l) => (
    <span key={l.grupo} className="mt-0.5 block text-[13px] leading-snug text-muted-foreground">
      <span className="mr-1.5 rounded-sm bg-muted px-1.5 py-0.5 text-[11px] font-semibold">{ROTULO_DO_GRUPO[l.grupo]}</span>
      {l.detalhe && <span>{l.detalhe}</span>}
    </span>
  ));
}

/**
 * A quantidade do item, somada: por unidade, como sempre; quando as origens pedem em unidades diferentes da mesma
 * medida (g e kg), uma soma só, na unidade do insumo do cadastro.
 */
function Quantidades({ item, qual, consolidada }: { item: ItemDaLista; qual: 'pendente' | 'comprada'; consolidada: CompraConsolidada | undefined }) {
  const porUnidade = quantidadesDoItem(item, qual);
  const soma = consolidada?.[qual];
  if (porUnidade.length > 1 && consolidada?.unidade && soma !== null && soma !== undefined) return <span className="block">{`${numeroBR(soma, 3)} ${consolidada.unidade}`}</span>;
  return porUnidade.map((q) => (
    <span key={q.unidade} className="block">
      {quantidadeDoIngrediente(q.quantidade, q.unidade)}
    </span>
  ));
}

const LINHA = 'grid grid-cols-[minmax(0,1fr)_auto] sm:table-row print:table-row print:break-inside-avoid';
const ACOES = 'col-span-2 flex flex-wrap justify-end gap-x-1 whitespace-nowrap border-b border-border/50 pb-2 sm:table-cell sm:py-2.5 sm:pl-2 sm:text-right sm:align-middle print:hidden';
/** No celular a linha de ações vem embaixo: a borda fica nela, não nas células de cima. */
const SEM_BORDA_NO_CELULAR = 'max-sm:border-b-0 max-sm:pb-1 print:border-b print:pb-2.5';

/**
 * `/encomendas/compras` (Produção › Lista de compras): o que falta comprar, cada item uma vez, somado, com o motivo:
 * alerta automático do estoque (saldo zerado ou no mínimo), item acrescentado à mão, falta de uma receita ou falta
 * marcada na Produção. "Marcar Como Comprado" tira o item da lista e o guarda em "Comprados" (com "Desfazer", que
 * devolve tudo como estava, e "Remover dos comprados"; "Limpar Comprados" apaga todos depois de perguntar); de lá,
 * "Registrar Entrada No Estoque" lança a compra no estoque do insumo, uma vez só. Ao abrir, a verificação do estoque
 * roda de novo (só para quem grava). Quem só lê (papel `leitura`) vê a lista inteira, sem nenhum botão que grava.
 * O título da tela vem do cabeçalho do Regra+.
 */
export function ListaDeCompras() {
  const papel = usePapelNasEncomendas();
  // sem o papel (ainda chegando) ou de leitura: nada que grava
  const podeMexer = papel === 'adm';
  const consultas = useQueryClient();
  const lista = useListaDeCompras();
  const produtos = useProdutos();
  const receitas = useReceitas();
  const insumos = useInsumos();
  const pedidos = useQuery({ queryKey: chavesDasEncomendas.pedidos, queryFn: () => chamarRepositorio<Pedido[]>('pedidos', 'listar') });
  const planos = usePlanosDeEvento();
  const [verComprados, setVerComprados] = useState(false);
  const [situacao, setSituacao] = useState<Situacao>('todos');
  const [janela, setJanela] = useState<{ qual: 'manual' } | { qual: 'entrada'; chave: string } | null>(null);
  const [erroDaEntrada, setErroDaEntrada] = useState<{ chave: string; mensagem: string } | null>(null);
  const [falhaNaVerificacao, setFalhaNaVerificacao] = useState(false);
  const [confirmarLimpeza, setConfirmarLimpeza] = useState(false);

  // ao abrir a página: o alerta automático do estoque é refeito (não duplica nada). A primeira leitura da lista, que
  // pode ter saído antes da verificação, é descartada e refeita. A verificação grava, então só roda para o ADM.
  useEffect(() => {
    if (!podeMexer) return;
    let ativo = true;
    chamarRepositorio('compras', 'verificarEstoque')
      .then(async () => {
        await consultas.cancelQueries({ queryKey: chavesDasEncomendas.listaDeCompras });
        await invalidarCompras(consultas);
      })
      .catch(() => ativo && setFalhaNaVerificacao(true));
    return () => {
      ativo = false;
    };
  }, [podeMexer, consultas]);

  const mudar = useMutation({
    mutationFn: ({ acao, chave }: { acao: 'remover' | 'comprar' | 'desfazer' | 'apagar' | 'limpar'; chave: string }) => {
      if (acao === 'remover') return chamarRepositorio('compras', 'remover', chave);
      if (acao === 'comprar') return chamarRepositorio('compras', 'comprar', chave);
      if (acao === 'desfazer') return chamarRepositorio('compras', 'desfazerCompra', chave);
      if (acao === 'apagar') return chamarRepositorio('compras', 'apagarComprado', chave);
      return chamarRepositorio('compras', 'limparComprados');
    },
    // o que acabou de ser comprado aparece logo em "Comprados", já aberto
    onSuccess: (_r, { acao }) => {
      if (acao === 'comprar') setVerComprados(true);
      if (acao === 'limpar') setConfirmarLimpeza(false);
    },
    onSettled: () => invalidarCompras(consultas),
  });
  /** Sem insumo no cadastro não há onde lançar a entrada: quem responde é a regra, com a mensagem dela. */
  const entradaSemInsumo = useMutation({
    mutationFn: (item: ItemDaLista) => chamarRepositorio('compras', 'registrarEntrada', item.chave),
    onMutate: () => setErroDaEntrada(null),
    onError: (erro, item) => setErroDaEntrada({ chave: item.chave, mensagem: mensagemDoErro(erro, [item.nome]) }),
    onSettled: () => Promise.all([invalidarCompras(consultas), invalidarEstoque(consultas)]),
  });

  const aImprimir = (
    <Button variant="ghost" onClick={() => window.print()}>
      <Printer aria-hidden />
      Imprimir
    </Button>
  );
  if (lista.isError) return <Alerta className="mt-2">Não foi possível carregar a lista de compras.</Alerta>;
  if (lista.isPending) return <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" aria-label="Carregando" />;

  const nomes: Nomes = {
    pedido: (id) => {
      const p = pedidos.data?.find((x) => x.id === id);
      return p ? `Pedido ${numeroDoPedido(p.numero)}` : undefined;
    },
    // os nomes no padrão de escrita, só na tela (pedido da dona de 04/11/2026)
    produto: (id) => nomeNaTela(produtos.data?.find((p) => p.id === id)?.nome),
    receita: (id) => nomeNaTela(receitas.data?.find((r) => r.id === id)?.titulo),
    evento: (id) => planos.data?.find((p) => p.id === id)?.nome,
  };
  const cadastro = insumos.data ?? [];
  const consolidadas = new Map(consolidarCompras(lista.data ?? [], cadastro).map((c) => [c.chave, c]));
  const todos = [...(lista.data ?? [])].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  const itens = todos.filter(itemPendente);
  const comprados = todos.filter(itemComprado);
  const compradosAbertos = verComprados || situacao === 'comprados';
  const ocupado = mudar.isPending || entradaSemInsumo.isPending;
  const itemDaJanela = janela && janela.qual !== 'manual' ? todos.find((i) => i.chave === janela.chave) : undefined;
  const insumoDaJanela = itemDaJanela ? insumoPeloNome(cadastro, itemDaJanela.nome) : undefined;

  function rotuloDaParte(p: ParteDaCompra): string {
    const detalhe = p.motivo ? ROTULO_DO_MOTIVO[p.motivo] : nomeDaOrigem(p, nomes);
    return detalhe ? `${ROTULO_DO_GRUPO[grupoDaParte(p)]}: ${detalhe}` : ROTULO_DO_GRUPO[grupoDaParte(p)];
  }

  function registrarEntrada(item: ItemDaLista) {
    setErroDaEntrada(null);
    if (insumoPeloNome(cadastro, item.nome)) setJanela({ qual: 'entrada', chave: item.chave });
    else entradaSemInsumo.mutate(item);
  }

  return (
    <>
      {/* o título que a impressão mostra (o da tela fica no cabeçalho do Regra+, que não sai no papel) */}
      <h2 className="hidden text-xl font-semibold print:mb-3 print:block">Lista de compras</h2>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div role="group" aria-label="Situação" className="w-full sm:w-56">
          <FiltroDropdown
            manterEscolha
            semOpcaoTodos
            className="w-full"
            rotuloTodos="Pendentes e comprados"
            valores={[situacao]}
            onChange={(v) => setSituacao((v[0] as Situacao | undefined) ?? 'todos')}
            opcoes={SITUACOES}
          />
        </div>
        <div className="flex flex-wrap gap-2">
          {podeMexer && (
            <Button onClick={() => setJanela({ qual: 'manual' })}>
              <Plus aria-hidden />
              Adicionar item
            </Button>
          )}
          {/* proposta 13c: os insumos (saldo, preço, alertas) a um clique da lista; a tela ainda é a do sistema das Encomendas */}
          <Button asChild variant="outline">
            <a href={ENDERECO_DOS_INSUMOS} target="_blank" rel="noopener noreferrer">
              <Wheat aria-hidden />
              Ver insumos
            </a>
          </Button>
          {aImprimir}
        </div>
      </div>
      {mudar.isError && <Alerta>Não foi possível salvar.</Alerta>}
      {falhaNaVerificacao && <Alerta>Não foi possível verificar o estoque.</Alerta>}

      {situacao !== 'comprados' &&
        (!itens.length ? (
          <div className={cn(CARTAO, 'p-5 text-muted-foreground')}>
            <p>Nenhum ingrediente na lista.</p>
            <p className="mt-1 text-sm">
              Marque o que falta em{' '}
              <Link to="/encomendas/producao" className={LINK}>
                Produção
              </Link>
              .
            </p>
          </div>
        ) : (
          <section className={cn(CARTAO, 'p-5')}>
            <table aria-label="Lista de compras" className={cn(TABELA.tabela, 'block sm:table print:table')}>
              <thead className="sr-only sm:not-sr-only print:not-sr-only">
                <tr>
                  <th className={TABELA.cabeca}>Ingrediente</th>
                  <th className={`${TABELA.cabeca} text-right`}>Quantidade</th>
                  <th className={`${TABELA.cabeca} print:hidden`}>
                    <span className="sr-only">Ações</span>
                  </th>
                </tr>
              </thead>
              <tbody className="block sm:table-row-group print:table-row-group">
                {itens.map((i) => {
                  const aDefinir = i.partes.some(parteADefinir);
                  const nome = emFrase(i.nome);
                  return (
                    <tr key={i.chave} className={LINHA}>
                      <td className={cn(TABELA.celula, SEM_BORDA_NO_CELULAR, 'min-w-0 pr-3')}>
                        <span className="block font-semibold">{nome}</span>
                        <Origens partes={i.partes.filter(partePendente)} nomes={nomes} />
                      </td>
                      <td className={cn(TABELA.celula, TABELA.numero, SEM_BORDA_NO_CELULAR)}>
                        <QuantidadeNaCelula item={i} insumo={insumoPeloNome(cadastro, i.nome)} desativado={ocupado} somenteLeitura={!podeMexer} rotuloDaParte={rotuloDaParte}>
                          <Quantidades item={i} qual="pendente" consolidada={consolidadas.get(i.chave)} />
                          {aDefinir && <span className="block font-sans text-[13px] font-semibold text-accent-foreground">A definir</span>}
                        </QuantidadeNaCelula>
                      </td>
                      <td className={ACOES}>
                        {podeMexer && (
                          <>
                            <Button
                              variant="ghost"
                              size="sm"
                              aria-label={`Marcar como comprado: ${nome}`}
                              title="Marcar como comprado"
                              disabled={ocupado}
                              onClick={() => mudar.mutate({ acao: 'comprar', chave: i.chave })}
                            >
                              <Check aria-hidden />
                              <span className="hidden sm:inline">Marcar como comprado</span>
                            </Button>
                            <Button variant="ghost" size="icon" aria-label={`Remover ${nome}`} title="Remover" disabled={ocupado} onClick={() => mudar.mutate({ acao: 'remover', chave: i.chave })}>
                              <Trash2 aria-hidden />
                            </Button>
                          </>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>
        ))}

      {situacao === 'comprados' && comprados.length === 0 && <div className={cn(CARTAO, 'p-5 text-muted-foreground')}>Nenhum item comprado.</div>}
      {situacao !== 'pendentes' && comprados.length > 0 && (
        <section className={cn(CARTAO, 'p-5 print:hidden', situacao === 'todos' && 'mt-5')}>
          <button
            type="button"
            aria-expanded={compradosAbertos}
            aria-controls="lista-de-comprados"
            onClick={() => setVerComprados((v) => !v)}
            className="-mx-2 flex w-[calc(100%+1rem)] items-center gap-3 rounded-md px-2 py-1 text-left transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ChevronDown className={cn('h-4 w-4 shrink-0 text-muted-foreground transition-transform', compradosAbertos && 'rotate-180')} aria-hidden />
            <span className="text-lg font-semibold">Comprados</span>
            <span className="text-sm tabular-nums text-muted-foreground">({comprados.length})</span>
          </button>
          <div id="lista-de-comprados" hidden={!compradosAbertos} className="mt-2">
            {podeMexer && (
              <div className="flex justify-end">
                <Button variant="ghost" size="sm" disabled={ocupado} onClick={() => setConfirmarLimpeza(true)}>
                  <Eraser aria-hidden />
                  Limpar comprados
                </Button>
              </div>
            )}
            <table aria-label="Comprados" className={cn(TABELA.tabela, 'block sm:table')}>
              <tbody className="block sm:table-row-group">
                {comprados.map((i) => {
                  const aguarda = esperaEntrada(i);
                  const nome = emFrase(i.nome);
                  return (
                    <tr key={i.chave} className={LINHA}>
                      <td className={cn(TABELA.celula, SEM_BORDA_NO_CELULAR, 'min-w-0 pr-3')}>
                        <span className="flex items-center gap-1.5 font-semibold">
                          <Check className="h-4 w-4 shrink-0 text-success" aria-hidden />
                          {nome}
                        </span>
                        <Origens partes={i.partes.filter(parteComprada)} nomes={nomes} />
                        {erroDaEntrada?.chave === i.chave && (
                          <span role="alert" className="mt-1 block text-[13px] text-destructive">
                            {erroDaEntrada.mensagem}
                          </span>
                        )}
                      </td>
                      <td className={cn(TABELA.celula, TABELA.numero, SEM_BORDA_NO_CELULAR)}>
                        <Quantidades item={i} qual="comprada" consolidada={consolidadas.get(i.chave)} />
                      </td>
                      <td className={ACOES}>
                        {aguarda ? (
                          podeMexer && (
                            <>
                              <Button variant="ghost" size="sm" aria-label={`Registrar entrada no estoque: ${nome}`} disabled={ocupado} onClick={() => registrarEntrada(i)}>
                                <PackagePlus aria-hidden />
                                Registrar entrada no estoque
                              </Button>
                              <Button variant="ghost" size="sm" aria-label={`Desfazer: ${nome}`} title="Desfazer" disabled={ocupado} onClick={() => mudar.mutate({ acao: 'desfazer', chave: i.chave })}>
                                <RotateCcw aria-hidden />
                                <span className="hidden sm:inline">Desfazer</span>
                              </Button>
                            </>
                          )
                        ) : (
                          <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-success/10 px-2 py-0.5 text-[11px] font-semibold text-success">
                            <Check className="h-3 w-3" aria-hidden />
                            Entrada registrada no estoque
                          </span>
                        )}
                        {podeMexer && (
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label={`Remover dos comprados: ${nome}`}
                            title="Remover dos comprados"
                            disabled={ocupado}
                            onClick={() => mudar.mutate({ acao: 'apagar', chave: i.chave })}
                          >
                            <Trash2 aria-hidden />
                          </Button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {podeMexer && (
        <ConfirmDialog
          open={confirmarLimpeza}
          onOpenChange={(aberta) => !aberta && !mudar.isPending && setConfirmarLimpeza(false)}
          title="Limpar comprados?"
          description="Todos os itens comprados saem da lista. O que ainda falta comprar continua na lista."
          cancelLabel="Voltar"
          confirmLabel="Limpar comprados"
          destrutiva
          fecharAoConfirmar={false}
          confirmDisabled={mudar.isPending}
          onConfirm={() => mudar.mutate({ acao: 'limpar', chave: '' })}
        />
      )}
      {podeMexer && janela?.qual === 'manual' && <JanelaDeItemManual insumos={cadastro} aoFechar={() => setJanela(null)} />}
      {podeMexer && janela?.qual === 'entrada' && itemDaJanela && insumoDaJanela && <JanelaDeEntrada item={itemDaJanela} insumo={insumoDaJanela} aoFechar={() => setJanela(null)} />}
    </>
  );
}
