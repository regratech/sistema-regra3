import { useQuery } from '@tanstack/react-query';
import { ChefHat, ChevronRight, Loader2, Printer, ShoppingCart } from 'lucide-react';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { useComandas, useFaltasDaProducao, useListaDeCompras, usePrecos, useProdutos, useReceitas } from '@/encomendas/dados/consultas-da-producao';
import { chamarRepositorio, chavesDasEncomendas, usePapelNasEncomendas } from '@/encomendas/dados/repositorio';
import { chaveDoIngrediente, estadoDoIngrediente, origemDoPedido } from '@/encomendas/dominio/compras';
import { numeroDoPedido, rotuloDaQuantidade, type Pedido } from '@/encomendas/dominio/pedidos';
import { entraNaProducao, ingredientesDoPedido, itensDaProducao, produtosDoPedido, type IngredienteParaComprar } from '@/encomendas/dominio/producao';
import { emFrase } from '@/encomendas/dominio/titulo';
import { CARTAO } from '../pedido/estilos';
import { Alerta } from '../pedidos/alerta';
import { JanelaDoPedido } from './janela-do-pedido';
import { naCozinha, quandoSai, rotuloDasQuantidades } from './ordem-regras';
import { ProducaoPorItem } from './producao-por-item';
import { quantidadeDoIngrediente, TABELA } from './regras-da-producao';
import { Visoes } from './tarefas-comum';

type Visao = 'pedido' | 'item';
const VISOES: readonly { id: Visao; nome: string }[] = [
  { id: 'pedido', nome: 'Por pedido' },
  { id: 'item', nome: 'Por item' },
];

/**
 * `/encomendas/producao` (Produção › Ordem de produção), por pedido (pedido da dona de 14/10/2026) ou, desde 16/10/2026, por
 * item (`?visao=item`, ver `ProducaoPorItem`): os pedidos com pagamento confirmado, fora da lixeira e ainda não entregues.
 * Cada pedido vai INTEIRO para a cozinha, sozinho, como uma comanda: aqui ninguém divide o pedido em etapas (é a cozinha
 * que decide o que fazer). Abrir o pedido mostra os ingredientes que ele pede, pelas receitas: marcar "Falta" põe o
 * ingrediente na Lista de Compras na hora, com a origem do pedido (o mesmo ingrediente de dois pedidos soma num item só,
 * com as duas origens). O título da tela vem do cabeçalho do Regra+.
 */
export function OrdemDeProducao() {
  const papel = usePapelNasEncomendas();
  // sem o papel (ainda chegando) ou de leitura: nada que grava
  const podeMexer = papel === 'adm';
  const pedidos = useQuery({ queryKey: chavesDasEncomendas.pedidos, queryFn: () => chamarRepositorio<Pedido[]>('pedidos', 'listar') });
  const produtos = useProdutos();
  const receitas = useReceitas();
  const precos = usePrecos();
  const compras = useListaDeCompras();
  const faltas = useFaltasDaProducao();
  const comandas = useComandas();
  const [aberto, setAberto] = useState<string | null>(null);
  // "Por Pedido" (padrão) ou "Por Item" (16/10/2026), lembrado no endereço (?visao=item)
  const [busca, setBusca] = useSearchParams();
  const porItem = busca.get('visao') === 'item';
  const mudarVisao = (v: Visao) =>
    setBusca(
      (b) => {
        const nova = new URLSearchParams(b);
        if (v === 'item') nova.set('visao', 'item');
        else nova.delete('visao');
        return nova;
      },
      { replace: true },
    );

  const consultas = [pedidos, produtos, receitas, precos, compras, faltas];
  const cabecalho = (
    <>
      {/* o título que a impressão mostra (o da tela fica no cabeçalho do Regra+, que não sai no papel) */}
      <h2 className="hidden text-xl font-semibold print:mb-3 print:block">Ordem de produção</h2>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Visoes<Visao> rotulo="Ver a produção" opcoes={VISOES} valor={porItem ? 'item' : 'pedido'} aoMudar={mudarVisao} />
        <Button variant="ghost" onClick={() => window.print()}>
          <Printer aria-hidden />
          Imprimir
        </Button>
      </div>
    </>
  );
  if (consultas.some((c) => c.isLoading))
    return (
      <>
        {cabecalho}
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" aria-label="Carregando" />
      </>
    );
  if (consultas.some((c) => c.isError))
    return (
      <>
        {cabecalho}
        <Alerta className="mt-2">Não foi possível carregar a produção.</Alerta>
      </>
    );

  const emProducao = (pedidos.data ?? [])
    .filter(entraNaProducao)
    .sort((a, b) => (a.entrega?.data ?? '9999').localeCompare(b.entrega?.data ?? '9999') || a.numero - b.numero);
  const ingredientes = (p: Pedido) => ingredientesDoPedido(p, produtos.data ?? [], receitas.data ?? [], precos.data ?? {});
  const porProduto = (p: Pedido) => produtosDoPedido(p, produtos.data ?? [], receitas.data ?? [], precos.data ?? {});
  const estado = (p: Pedido, l: IngredienteParaComprar) => estadoDoIngrediente(chaveDoIngrediente(l.nome, l.unidade), origemDoPedido(p.id), faltas.data ?? {}, compras.data ?? []);
  const comandaDe = (p: Pedido) => comandas.data?.find((c) => c.pedidoId === p.id);
  const pedidoAberto = emProducao.find((p) => p.id === aberto);

  return (
    <>
      {cabecalho}
      <p className="mb-3 text-[13px] text-muted-foreground print:hidden">Entram na produção os pedidos com pagamento confirmado. Cada pedido vai inteiro para a cozinha.</p>
      {!emProducao.length ? (
        <p className={`${CARTAO} p-5 text-muted-foreground`}>Nenhum pedido para produzir.</p>
      ) : porItem ? (
        <ProducaoPorItem itens={itensDaProducao(emProducao, produtos.data ?? [], receitas.data ?? [], precos.data ?? {})} faltas={faltas.data ?? {}} compras={compras.data ?? []} podeMexer={podeMexer} />
      ) : (
        <>
          <ul aria-label="Pedidos em produção" className="grid gap-3 print:hidden">
            {emProducao.map((p) => {
              const lista = ingredientes(p);
              const emFalta = lista.linhas.filter((l) => ['Falta', 'Na lista de compras'].includes(estado(p, l))).length;
              return (
                <li key={p.id} aria-label={`Pedido ${numeroDoPedido(p.numero)}`} className={CARTAO}>
                  <button
                    type="button"
                    aria-haspopup="dialog"
                    aria-label={`Abrir o pedido ${numeroDoPedido(p.numero)}`}
                    onClick={() => setAberto(p.id)}
                    className="flex w-full items-center gap-3 rounded-2xl p-4 text-left transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:p-5"
                  >
                    <span className="grid min-w-0 flex-1 gap-0.5">
                      <span className="font-semibold tabular-nums">
                        Pedido {numeroDoPedido(p.numero)}
                        {quandoSai(p) && <span className="font-normal text-muted-foreground"> · {quandoSai(p)}</span>}
                      </span>
                      {p.itens.map((i, n) => (
                        <span key={n} className="block break-words text-[13px] tabular-nums text-muted-foreground">
                          {emFrase(rotuloDaQuantidade(i))} · {emFrase(i.nome)}
                        </span>
                      ))}
                      <span className="mt-1 flex flex-wrap items-center gap-2 text-[13px] font-semibold">
                        <span className="inline-flex items-center gap-1">
                          <ChefHat className="h-3.5 w-3.5" aria-hidden />
                          {naCozinha(comandaDe(p))}
                        </span>
                        {emFalta > 0 && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-accent px-2 py-0.5 text-[11px] tabular-nums text-accent-foreground">
                            <ShoppingCart className="h-3 w-3" aria-hidden />
                            {emFalta} em falta
                          </span>
                        )}
                      </span>
                    </span>
                    <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                  </button>
                </li>
              );
            })}
          </ul>

          {/* Na impressão, cada pedido sai com os ingredientes de cada produto, um bloco por produto (na tela, eles ficam na janela do pedido). */}
          <div data-testid="producao-impressa" className="hidden print:block">
            {emProducao.map((p) => (
              <section key={p.id} className="break-inside-avoid border-b border-border/60 py-3">
                <h3 className="font-semibold tabular-nums">
                  Pedido {numeroDoPedido(p.numero)}
                  {quandoSai(p) && ` · ${quandoSai(p)}`}
                </h3>
                {porProduto(p).map((b) => (
                  <div key={b.produtoId} className="mt-2">
                    <h4 className="text-sm font-semibold tabular-nums">
                      Produto: {emFrase(b.nome)} · {rotuloDasQuantidades(b)}
                    </h4>
                    {b.ingredientes.linhas.length > 0 && (
                      <table aria-label={`Ingredientes do pedido ${numeroDoPedido(p.numero)}: ${b.nome}`} className={`${TABELA.tabela} mt-1`}>
                        <tbody>
                          {b.ingredientes.linhas.map((l) => (
                            <tr key={`${l.nome}|${l.unidade}`}>
                              <td className={`${TABELA.celula} pr-3`}>{emFrase(l.nome)}</td>
                              <td className={`${TABELA.celula} ${TABELA.numero} pr-3`}>{quantidadeDoIngrediente(l.quantidade, l.unidade)}</td>
                              <td className={`${TABELA.celula} text-right`}>{emFrase(estado(p, l))}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </div>
                ))}
              </section>
            ))}
          </div>
        </>
      )}
      {pedidoAberto && (
        <JanelaDoPedido
          pedido={pedidoAberto}
          lista={ingredientes(pedidoAberto)}
          blocos={porProduto(pedidoAberto)}
          estado={(l) => estado(pedidoAberto, l)}
          comanda={comandaDe(pedidoAberto)}
          podeMexer={podeMexer}
          aoFechar={() => setAberto(null)}
        />
      )}
    </>
  );
}
