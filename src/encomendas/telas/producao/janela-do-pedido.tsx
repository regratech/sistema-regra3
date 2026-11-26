import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ChefHat, ListChecks, ListX, ShoppingBasket, ShoppingCart, UserRound } from 'lucide-react';
import { useId } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { invalidarCompras } from '@/encomendas/dados/consultas-da-producao';
import { chaveDoIngrediente, origemDoPedido, type EstadoDoIngrediente } from '@/encomendas/dominio/compras';
import type { EtapaDaComanda } from '@/encomendas/dominio/comandas';
import type { ComandaDaCozinha, TarefaNoQuadro } from '@/encomendas/dominio/cozinha';
import { formatarReais } from '@/encomendas/dominio/dinheiro';
import { numeroDoPedido, rotuloDaQuantidade, type Pedido } from '@/encomendas/dominio/pedidos';
import type { IngredienteParaComprar, ListaDeCompras, ProdutoDoPedido } from '@/encomendas/dominio/producao';
import { emFrase, rotuloDoValor } from '@/encomendas/dominio/titulo';
import { cn } from '@/lib/utils';
import { SOBRETITULO } from '../pedido/estilos';
import { Alerta } from '../pedidos/alerta';
import { AvisoDeProducao, SeloDoIngrediente } from './ordem-comum';
import { ESTILO, gravarMudanca, naCozinha, quandoSai, rotuloDasQuantidades, type Mudanca } from './ordem-regras';
import { quantidadeDaEtapa, quantidadeDoIngrediente, TABELA } from './regras-da-producao';

/** Põe na lista ou tira da lista, na ordem. */
function useMudarLista() {
  const consultas = useQueryClient();
  return useMutation({
    mutationFn: async (mudancas: Mudanca[]) => {
      for (const m of mudancas) await gravarMudanca(m);
    },
    onSettled: () => invalidarCompras(consultas),
  });
}

/**
 * O pedido aberto: os produtos, como ele está na cozinha e, para CADA produto, um bloco próprio ("Produto: Cuscuz"):
 * os ingredientes e materiais só dele, com as quantidades só dele, e as etapas de produção com o responsável de cada
 * uma (pedido da dona de 15/10/2026: nada misturado entre produtos). Cada ingrediente fica Disponível ou, marcado como
 * Falta, na Lista de Compras com a origem deste pedido; o mesmo ingrediente em dois produtos é UMA linha na lista (a
 * soma do pedido), então marcar num bloco marca nos dois e nada é contado duas vezes. Comprado na lista, fica "Comprado".
 * Quem só lê (papel `leitura`) vê tudo, sem as caixas de falta nem os botões que gravam.
 */
export function JanelaDoPedido({
  pedido: p,
  lista,
  blocos,
  estado,
  comanda,
  podeMexer,
  aoFechar,
}: {
  pedido: Pedido;
  /** A soma do pedido (o que vai para a Lista de Compras). */
  lista: ListaDeCompras;
  /** Os produtos do pedido, cada um com os ingredientes só dele. */
  blocos: ProdutoDoPedido[];
  estado(l: IngredienteParaComprar): EstadoDoIngrediente;
  comanda: ComandaDaCozinha | undefined;
  podeMexer: boolean;
  aoFechar(): void;
}) {
  const origem = origemDoPedido(p.id);
  const mudar = useMudarLista();
  const marcar = (linhas: IngredienteParaComprar[]) => mudar.mutate(linhas.map((l) => ({ tipo: 'marcar', ingrediente: { nome: l.nome, unidade: l.unidade, quantidade: l.quantidade }, origem })));
  const desmarcar = (linhas: IngredienteParaComprar[]) => mudar.mutate(linhas.map((l) => ({ tipo: 'desmarcar', nome: l.nome, unidade: l.unidade, origem })));
  const situacoes = lista.linhas.map(estado);
  const foraDaLista = lista.linhas.filter((_, i) => situacoes[i] === 'Disponível');
  const emFalta = lista.linhas.filter((_, i) => situacoes[i] === 'Falta' || situacoes[i] === 'Na lista de compras');
  /** A linha do pedido (a soma) de um ingrediente de um produto: é ela que entra na Lista de Compras. */
  const doPedido = (l: IngredienteParaComprar) => lista.linhas.find((x) => chaveDoIngrediente(x.nome, x.unidade) === chaveDoIngrediente(l.nome, l.unidade)) ?? l;
  const alternar = (l: IngredienteParaComprar) => {
    const soma = doPedido(l);
    if (estado(soma) === 'Disponível') marcar([soma]);
    else desmarcar([soma]);
  };

  return (
    <Dialog open onOpenChange={(aberta) => !aberta && aoFechar()}>
      <DialogContent aria-describedby={undefined} className={ESTILO.janela}>
        <div className={ESTILO.conteudo}>
          {/* as margens do cabeçalho na medida do espaço desta janela (p-5): com as de sempre (-mx-6) ele passava 4px
              para fora e a janela ganhava uma rolagem para o lado */}
          <DialogHeader className="gap-1 pr-10 text-left sm:-top-5 sm:-mx-5 sm:-mt-5 sm:px-5 sm:pr-12">
            {quandoSai(p) && <p className={cn(SOBRETITULO, 'tabular-nums')}>{quandoSai(p)}</p>}
            <DialogTitle className="text-2xl leading-tight tabular-nums">Pedido {numeroDoPedido(p.numero)}</DialogTitle>
          </DialogHeader>
          {p.observacoes && (
            <p className="rounded-md border border-border bg-muted/70 px-3 py-2 text-sm">
              <span className={cn(SOBRETITULO, 'block')}>Observação</span>
              <span className="block whitespace-pre-line break-words">{p.observacoes}</span>
            </p>
          )}
          <section aria-label="Produtos do pedido" className={ESTILO.bloco}>
            <ul className="grid gap-1 text-sm">
              {p.itens.map((i, n) => (
                <li key={n} className="flex items-baseline justify-between gap-4">
                  <span className="min-w-0 break-words font-semibold">{emFrase(i.nome)}</span>
                  <span className="shrink-0 tabular-nums">{emFrase(rotuloDaQuantidade(i))}</span>
                </li>
              ))}
            </ul>
            <p className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm">
              <span className="inline-flex items-center gap-1.5 font-semibold">
                <ChefHat className="h-4 w-4" aria-hidden />
                {naCozinha(comanda)}
              </span>
              <Button asChild variant="ghost" size="sm">
                <Link to={`/encomendas/cozinha?pedido=${p.id}`}>Ver a comanda</Link>
              </Button>
            </p>
          </section>

          {mudar.isError && <Alerta className="mb-0">Não foi possível salvar.</Alerta>}
          {blocos.map((b) => (
            <BlocoDoProduto
              key={b.produtoId}
              bloco={b}
              etapas={comanda?.itens.find((i) => i.produtoId === b.produtoId)?.etapas ?? []}
              estado={(l) => estado(doPedido(l))}
              ocupado={mudar.isPending}
              podeMexer={podeMexer}
              aoAlternar={alternar}
            />
          ))}

          {lista.linhas.length > 0 && (
            <section aria-label="Faltas do pedido" className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-1">
              <div className="-ml-3 flex flex-wrap gap-x-2">
                {podeMexer && foraDaLista.length > 0 && (
                  <Button variant="ghost" size="sm" disabled={mudar.isPending} onClick={() => marcar(foraDaLista)}>
                    <ListChecks aria-hidden />
                    Marcar todos como faltando
                  </Button>
                )}
                {podeMexer && emFalta.length > 0 && (
                  <Button variant="ghost" size="sm" disabled={mudar.isPending} onClick={() => desmarcar(emFalta)}>
                    <ListX aria-hidden />
                    Desmarcar todos
                  </Button>
                )}
              </div>
              <p className="text-sm text-muted-foreground">
                Custo estimado do pedido: <span className="font-semibold tabular-nums text-primary">{formatarReais(lista.total)}</span>
              </p>
            </section>
          )}
        </div>
        <DialogFooter className={ESTILO.rodape}>
          <Button asChild variant="ghost">
            <Link to="/encomendas/compras">
              <ShoppingCart aria-hidden />
              Ver lista de compras
            </Link>
          </Button>
          <Button variant="outline" onClick={aoFechar}>
            Fechar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * O bloco de UM produto do pedido: os ingredientes e materiais com as quantidades só dele, e as etapas de produção (a
 * situação e o responsável de cada uma, escolhido na comanda da cozinha).
 */
function BlocoDoProduto({
  bloco: b,
  etapas,
  estado,
  ocupado,
  podeMexer,
  aoAlternar,
}: {
  bloco: ProdutoDoPedido;
  etapas: EtapaDaComanda<TarefaNoQuadro>[];
  estado(l: IngredienteParaComprar): EstadoDoIngrediente;
  ocupado: boolean;
  podeMexer: boolean;
  aoAlternar(l: IngredienteParaComprar): void;
}) {
  const id = useId();
  const linhas = b.ingredientes.linhas;
  return (
    <section aria-labelledby={id} className={ESTILO.bloco}>
      <h3 id={id} className={cn(ESTILO.tituloDoBloco, 'flex-wrap')}>
        <span className={ESTILO.icone}>
          <ShoppingBasket aria-hidden />
        </span>
        <span className="min-w-0 break-words">Produto: {emFrase(b.nome)}</span>
        <span className="ml-auto text-sm font-semibold tabular-nums text-muted-foreground">{rotuloDasQuantidades(b)}</span>
      </h3>
      {b.ingredientes.semReceita.length > 0 && <AvisoDeProducao>Sem receita: fica fora da lista de compras.</AvisoDeProducao>}
      {/* REGRA PENDENTE: como converter pedidos antigos por pessoa em produção. */}
      {b.pessoas > 0 && <p className="mb-1 text-[13px] text-muted-foreground">Pedido antigo por pessoa: fica fora da lista de compras.</p>}

      <p className={cn(SOBRETITULO, 'mb-1')}>Ingredientes e materiais</p>
      {linhas.length > 0 ? (
        <table aria-label={`Ingredientes e materiais: ${b.nome}`} className={TABELA.tabela}>
          <thead className="sr-only">
            <tr>
              {podeMexer && <th>Falta</th>}
              <th>Ingrediente</th>
              <th>Quantidade</th>
            </tr>
          </thead>
          <tbody>
            {linhas.map((l) => {
              const e = estado(l);
              const marcada = e !== 'Disponível';
              return (
                <tr key={`${l.nome}|${l.unidade}`}>
                  {podeMexer && (
                    <td className={`${TABELA.celula} w-9 align-middle`}>
                      <Checkbox
                        aria-label={`Falta: ${l.nome}`}
                        checked={marcada}
                        disabled={ocupado || e === 'Comprado'}
                        title={e === 'Comprado' ? 'Comprado: desfaça na lista de compras' : undefined}
                        onCheckedChange={() => aoAlternar(l)}
                      />
                    </td>
                  )}
                  <td className={`${TABELA.celula} pr-3`}>
                    <span className="block">{emFrase(l.nome)}</span>
                    <SeloDoIngrediente estado={e} />
                  </td>
                  <td className={`${TABELA.celula} ${TABELA.numero}`}>{quantidadeDoIngrediente(l.quantidade, l.unidade)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : (
        <p className="text-sm text-muted-foreground">Nenhum ingrediente.</p>
      )}

      {etapas.length > 0 && (
        <>
          <p className={cn(SOBRETITULO, 'mb-1 mt-4')}>Etapas de produção</p>
          <ol aria-label={`Etapas de produção: ${b.nome}`} className="grid gap-1.5">
            {etapas.map((e, n) => (
              <li key={e.bloco} aria-label={e.nome} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 rounded-md bg-muted/60 px-3 py-2 text-sm">
                <span className="min-w-0 break-words">
                  <span className="mr-1.5 tabular-nums text-muted-foreground">{n + 1}.</span>
                  <span className="font-semibold">{emFrase(e.nome)}</span>
                  {e.situacao !== 'Não Precisa' && <span className="tabular-nums text-muted-foreground"> · {quantidadeDaEtapa(e.quantidade, e.unidade)}</span>}
                </span>
                <span className="flex flex-wrap items-baseline gap-x-2 text-[13px]">
                  <span className="font-semibold">{rotuloDoValor(e.situacao)}</span>
                  {e.situacao !== 'Não Precisa' && e.situacao !== 'Pronto no Estoque' && (
                    <span className="inline-flex items-center gap-1 text-muted-foreground">
                      <UserRound className="h-3.5 w-3.5 shrink-0" aria-hidden />
                      {e.responsavel ? `Responsável: ${e.responsavel.nome}` : 'Sem responsável'}
                    </span>
                  )}
                </span>
              </li>
            ))}
          </ol>
        </>
      )}
    </section>
  );
}
