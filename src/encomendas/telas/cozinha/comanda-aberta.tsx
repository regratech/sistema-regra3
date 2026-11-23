import { ArrowLeft, Check, Package, PackageCheck } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import type { EtapaDaComanda, ItemDaComanda } from '@/encomendas/dominio/comandas';
import type { ComandaDaCozinha, TarefaNoQuadro } from '@/encomendas/dominio/cozinha';
import { numeroDoPedido } from '@/encomendas/dominio/pedidos';
import { rotuloDoHorario } from '@/encomendas/dominio/recebimento';
import { MENSAGEM_SEM_CONTA, tarefaAberta } from '@/encomendas/dominio/tarefas';
import { emFrase } from '@/encomendas/dominio/titulo';
import { cn } from '@/lib/utils';
import { SeloDeTeste } from '../pedidos/selos';
import { Alerta } from '../pedidos/alerta';
import { CARTAO, SOBRETITULO } from '../pedido/estilos';
import { AvisoDeSucesso } from '../producao/janela';
import { quantidadeDaEtapa, rotuloDasUnidades } from '../producao/regras-da-producao';
import { ListaDaBaixa, TabelaDaConferencia } from '../producao/tarefas-comum';
import { Selo } from './cozinha-comum';
import { etapaPronta, MENSAGEM_PREPARO_DESCONTADO, quandoSaiDaComanda, situacaoDaComanda } from './cozinha-regras';
import { JanelaDeCancelar, JanelaDeComecar, JanelaDeConcluir, JanelaDeConcluirComanda } from './janelas-da-etapa';
import { BotaoImprimirComanda } from './imprimir-comanda';
import { ResponsavelDaEtapa } from './responsavel-da-etapa';

type Janela =
  | { qual: 'comecar' | 'concluir'; produtoId: string; blocos: number[] }
  | { qual: 'cancelar'; tarefaId: string }
  | { qual: 'comanda' }
  | null;

/** A comanda aberta: o cabeçalho do pedido e, para cada produto, o passo a passo do que vai ser feito. */
export function ComandaAberta({
  comanda: c,
  podeMexer,
  aviso,
  aoAvisar,
  aoVoltar,
}: {
  comanda: ComandaDaCozinha;
  podeMexer: boolean;
  aviso: string;
  aoAvisar(m: string): void;
  aoVoltar(): void;
}) {
  const [janela, setJanela] = useState<Janela>(null);
  const numero = numeroDoPedido(c.numero);
  const terminar = (mensagem: string) => {
    setJanela(null);
    aoAvisar(mensagem);
  };
  const itemDaJanela = janela && 'produtoId' in janela ? c.itens.find((i) => i.produtoId === janela.produtoId) : undefined;
  const etapasDaJanela = itemDaJanela && janela && 'blocos' in janela ? itemDaJanela.etapas.filter((e) => janela.blocos.includes(e.bloco)) : [];
  const tarefaDaJanela = janela?.qual === 'cancelar' ? c.itens.flatMap((i) => i.etapas.flatMap((e) => e.tarefas)).find((t) => t.id === janela.tarefaId) : undefined;
  const abrir = (j: NonNullable<Janela>) => {
    aoAvisar('');
    setJanela(j);
  };

  return (
    <div className="grid gap-4">
      <button
        type="button"
        onClick={aoVoltar}
        className="-ml-2 flex w-fit items-center gap-1.5 rounded-md px-2 py-1 text-sm font-medium text-primary transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden />
        Voltar às comandas
      </button>
      {aviso && <AvisoDeSucesso>{aviso}</AvisoDeSucesso>}
      <article aria-label={`Comanda do pedido ${numero}`} className="grid gap-4">
        <header className={cn(CARTAO, 'grid gap-2 p-5')}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            {/* o título da tela vem do cabeçalho do Regra+; aqui o número do pedido é um título de segundo nível */}
            <h2 className="text-2xl font-semibold">
              Comanda <span className="tabular-nums">{numero}</span>
            </h2>
            {c.teste && <SeloDeTeste />}
            <Selo texto={situacaoDaComanda(c)} />
          </div>
          {c.cliente && <p className="text-lg font-semibold">{c.cliente}</p>}
          <dl className="grid gap-1 text-sm sm:grid-cols-2">
            {quandoSaiDaComanda(c) && (
              <div>
                <dt className={SOBRETITULO}>Sai</dt>
                <dd className="font-semibold tabular-nums">{quandoSaiDaComanda(c)}</dd>
              </div>
            )}
            {c.horarioParaReceber && (
              <div>
                <dt className={SOBRETITULO}>Preferência de horário</dt>
                <dd className="font-semibold tabular-nums">{rotuloDoHorario(c.horarioParaReceber)}</dd>
              </div>
            )}
            {c.horarioDaRetirada && (
              <div>
                <dt className={SOBRETITULO}>Horário da retirada</dt>
                <dd className="font-semibold tabular-nums">{c.horarioDaRetirada}</dd>
              </div>
            )}
          </dl>
          <div className="pt-1">
            <BotaoImprimirComanda comanda={c} />
          </div>
          {c.observacoes && (
            <p className="rounded-md border border-border bg-muted/70 px-3 py-2 text-sm">
              <span className={cn(SOBRETITULO, 'block')}>Observação</span>
              <span className="block whitespace-pre-line break-words">{c.observacoes}</span>
            </p>
          )}
          {c.situacao === 'cancelado' && <Alerta className="mb-0">Pedido cancelado. Nada novo começa; o que já está em andamento pode ser concluído ou cancelado.</Alerta>}
          {podeMexer && c.itens.some((i) => i.etapas.some((e) => e.podeComecar || e.podeConcluir)) && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1">
              <Button className="min-h-10" onClick={() => abrir({ qual: 'comanda' })}>
                <Check aria-hidden />
                Concluir comanda
              </Button>
              <span className="text-[13px] text-muted-foreground">Ou etapa por etapa, abaixo.</span>
            </div>
          )}
          {c.pronta && (
            <p role="status" className="flex items-center gap-2 rounded-md bg-success/10 px-3 py-2 text-sm font-semibold text-success">
              <PackageCheck className="h-4 w-4 shrink-0" aria-hidden />
              Pedido pronto na cozinha.
            </p>
          )}
        </header>
        {c.itens.map((i) => (
          <ItemDaComandaAberta key={i.produtoId} pedidoId={c.pedidoId} item={i} podeMexer={podeMexer} aoAbrir={abrir} />
        ))}
      </article>

      {janela?.qual === 'comecar' && itemDaJanela && etapasDaJanela.length > 0 && <JanelaDeComecar comanda={c} item={itemDaJanela} etapas={etapasDaJanela} aoFechar={() => setJanela(null)} aoTerminar={terminar} />}
      {janela?.qual === 'concluir' && itemDaJanela && etapasDaJanela.length > 0 && <JanelaDeConcluir comanda={c} item={itemDaJanela} etapas={etapasDaJanela} aoFechar={() => setJanela(null)} aoTerminar={terminar} />}
      {janela?.qual === 'comanda' && <JanelaDeConcluirComanda comanda={c} aoFechar={() => setJanela(null)} aoTerminar={terminar} />}
      {tarefaDaJanela && <JanelaDeCancelar tarefa={tarefaDaJanela} aoFechar={() => setJanela(null)} aoCancelar={() => terminar('Etapa cancelada. Ela volta para fazer.')} />}
    </div>
  );
}

/** Um produto da comanda: quantas unidades, se é feito de uma vez ou em etapas, e o passo a passo. */
function ItemDaComandaAberta({ pedidoId, item, podeMexer, aoAbrir }: { pedidoId: string; item: ItemDaComanda<TarefaNoQuadro>; podeMexer: boolean; aoAbrir(j: NonNullable<Janela>): void }) {
  const paraComecar = item.etapas.filter((e) => e.podeComecar);
  const paraConcluir = item.etapas.filter((e) => e.podeConcluir);
  const feitas = item.etapas.filter((e) => e.situacao !== 'Não Precisa');
  return (
    <section aria-label={item.nome} className={cn(CARTAO, 'grid gap-3 p-4 sm:p-5')}>
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
        <div className="min-w-0">
          <h2 className="break-words text-xl font-semibold leading-tight">{emFrase(item.nome)}</h2>
          <p className="mt-0.5 text-sm tabular-nums text-muted-foreground">
            {item.unidades > 0 ? rotuloDasUnidades(item.unidades) : `${item.pessoas} pessoas`}
            {item.unidades > 0 && feitas.length > 0 && ` · ${feitas.length === 1 ? 'Feito de uma vez' : `Feito em ${feitas.length} etapas, uma depois da outra`}`}
          </p>
        </div>
        {item.unidades > 0 && <Selo texto={item.situacao} />}
      </div>
      {/* REGRA PENDENTE: como converter pedidos antigos por pessoa em produção. */}
      {item.unidades === 0 && <p className="text-[13px] text-muted-foreground">Pedido antigo por pessoa: fica fora da cozinha.</p>}
      {item.semConta && item.unidades > 0 && <p className="text-[13px] text-muted-foreground">{emFrase(MENSAGEM_SEM_CONTA[item.semConta])}</p>}

      {podeMexer && (paraComecar.length > 1 || paraConcluir.length > 1) && (
        <div className="flex flex-wrap gap-2">
          {paraComecar.length > 1 && (
            <Button variant="outline" onClick={() => aoAbrir({ qual: 'comecar', produtoId: item.produtoId, blocos: paraComecar.map((e) => e.bloco) })}>
              Começar tudo o que dá agora ({paraComecar.length})
            </Button>
          )}
          {paraConcluir.length > 1 && (
            <Button variant="outline" onClick={() => aoAbrir({ qual: 'concluir', produtoId: item.produtoId, blocos: paraConcluir.map((e) => e.bloco) })}>
              Concluir tudo em andamento ({paraConcluir.length})
            </Button>
          )}
        </div>
      )}

      {item.etapas.length > 0 && (
        <ol aria-label={`Etapas: ${item.nome}`} className="grid gap-3">
          {item.etapas.map((e, n) => (
            <EtapaAberta key={e.bloco} pedidoId={pedidoId} etapa={e} numero={n + 1} item={item} podeMexer={podeMexer} aoAbrir={aoAbrir} />
          ))}
        </ol>
      )}
    </section>
  );
}

function Linha({ icone, children, tom = 'neutro' }: { icone?: ReactNode; children: ReactNode; tom?: 'neutro' | 'estoque' }) {
  return (
    <div className={cn('flex items-start gap-2 rounded-md px-3 py-2 text-sm', tom === 'estoque' ? 'bg-success/10 text-success' : 'bg-muted/70 text-muted-foreground')}>
      {icone}
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

/** Uma etapa do passo a passo: o que fazer, quanto, o que já está pronto e as ações (começar, concluir, cancelar). */
function EtapaAberta({
  pedidoId,
  etapa: e,
  numero,
  item,
  podeMexer,
  aoAbrir,
}: {
  pedidoId: string;
  etapa: EtapaDaComanda<TarefaNoQuadro>;
  numero: number;
  item: ItemDaComanda<TarefaNoQuadro>;
  podeMexer: boolean;
  aoAbrir(j: NonNullable<Janela>): void;
}) {
  const abertas = e.tarefas.filter(tarefaAberta);
  const baixas = e.tarefas.filter((t) => t.estado !== 'Cancelada' && t.baixa);
  const registradas = e.tarefas.filter((t) => t.producaoRegistrada);
  const apagada = e.situacao === 'Não Precisa';
  return (
    <li aria-label={e.nome} className={cn('rounded-lg border border-border/80 p-4', apagada ? 'bg-muted/30' : 'bg-card')}>
      <div className="flex items-start gap-3">
        <span aria-hidden className={cn('grid h-7 w-7 shrink-0 place-items-center rounded-full text-sm font-semibold', etapaPronta(e.situacao) ? 'bg-success text-success-foreground' : 'bg-accent text-primary')}>
          {etapaPronta(e.situacao) ? <Check className="h-4 w-4" /> : numero}
        </span>
        <div className="grid min-w-0 flex-1 gap-2">
          <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
            <p className="min-w-0 break-words text-base font-semibold">
              {emFrase(e.nome)}
              {e.principal && item.etapas.length > 1 && <span className="ml-2 rounded-full bg-muted px-2 py-0.5 align-middle text-[11px] font-semibold text-muted-foreground">Montagem</span>}
            </p>
            <Selo texto={e.situacao} />
          </div>
          {!apagada && (
            <p className="text-sm tabular-nums">
              Fazer: <span className="font-semibold">{quantidadeDaEtapa(e.quantidade, e.unidade)}</span>
              {item.unidades > 1 && <span className="text-muted-foreground"> · Por unidade: {quantidadeDaEtapa(e.quantidadePorUnidade, e.unidade)}</span>}
            </p>
          )}
          {!apagada && e.situacao !== 'Pronto no Estoque' && <ResponsavelDaEtapa pedidoId={pedidoId} etapa={e} item={item} podeMexer={podeMexer} />}

          {e.situacao === 'Aguardando' && <Linha>Antes, termine: {e.aguardando.join(', ')}.</Linha>}
          {e.situacao === 'Não Precisa' && <Linha>Não precisa fazer: a etapa seguinte vem pronta do estoque.</Linha>}
          {e.prontoNoEstoque && (
            <Linha tom="estoque" icone={<Package className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />}>
              <p className="font-semibold">Pronto no estoque: {emFrase(e.prontoNoEstoque.nome)}</p>
              {e.prontoNoEstoque.consumido ? (
                <p>{MENSAGEM_PREPARO_DESCONTADO}</p>
              ) : (
                <>
                  <p className="tabular-nums">
                    Usa {quantidadeDaEtapa(e.prontoNoEstoque.necessario, e.prontoNoEstoque.unidade)} de {quantidadeDaEtapa(e.prontoNoEstoque.saldo, e.prontoNoEstoque.unidade)} em estoque.
                  </p>
                  <p>Será descontado dos preparos prontos quando a etapa seguinte começar.</p>
                </>
              )}
            </Linha>
          )}

          {e.podeComecar && e.conferencia && !item.semConta && (
            <div>
              <p className={cn(SOBRETITULO, 'mb-1')}>O que usa</p>
              <TabelaDaConferencia conferencia={e.conferencia} titulo={`O que usa: ${e.nome}`} />
            </div>
          )}
          {e.preparosDescontados.length > 0 && (
            <div className="grid gap-0.5 rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-sm">
              <p className="font-semibold">{MENSAGEM_PREPARO_DESCONTADO}</p>
              <p className="tabular-nums">{e.preparosDescontados.map((l) => `${emFrase(l.nome)}: ${quantidadeDaEtapa(l.baixado, l.unidade)}`).join('; ')}</p>
            </div>
          )}
          {baixas.length > 0 && !item.semConta && (
            <div>
              <p className={cn(SOBRETITULO, 'mb-1')}>Saiu do estoque</p>
              <ListaDaBaixa linhas={baixas.flatMap((t) => t.baixa!.linhas)} />
            </div>
          )}
          {registradas.map((t) => (
            <p key={t.id} className="text-[13px] tabular-nums text-muted-foreground">
              Entrou em preparos prontos: {emFrase(t.producaoRegistrada!.nome)}, {quantidadeDaEtapa(t.producaoRegistrada!.quantidade, t.producaoRegistrada!.unidade)}
            </p>
          ))}

          {podeMexer && (e.podeComecar || e.podeConcluir || abertas.length > 0) && (
            <div className="flex flex-wrap gap-2 pt-1">
              {e.podeComecar && (
                <Button className="min-h-10" aria-label={`Começar: ${e.nome}`} onClick={() => aoAbrir({ qual: 'comecar', produtoId: item.produtoId, blocos: [e.bloco] })}>
                  Começar
                </Button>
              )}
              {e.podeConcluir && (
                <Button className="min-h-10" aria-label={`Concluir: ${e.nome}`} onClick={() => aoAbrir({ qual: 'concluir', produtoId: item.produtoId, blocos: [e.bloco] })}>
                  Concluir
                </Button>
              )}
              {abertas.length > 0 && (
                <Button variant="outline" className="min-h-10" aria-label={`Cancelar: ${e.nome}`} onClick={() => aoAbrir({ qual: 'cancelar', tarefaId: abertas[abertas.length - 1].id })}>
                  Cancelar
                </Button>
              )}
            </div>
          )}
        </div>
      </div>
    </li>
  );
}
