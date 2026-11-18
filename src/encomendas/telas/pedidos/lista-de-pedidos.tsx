import { useQuery } from '@tanstack/react-query';
import { Ban, Bell, Loader2, RotateCcw, Trash2, X, type LucideIcon } from 'lucide-react';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { chamarRepositorio, chavesDasEncomendas, usePapelNasEncomendas } from '@/encomendas/dados/repositorio';
import { NOME_DO_TIPO, type TipoDeEntrega } from '@/encomendas/dominio/agenda';
import {
  SITUACOES_DA_ENTREGA,
  SITUACOES_DO_PAGAMENTO,
  type CampoDeSituacao,
  type Pedido,
} from '@/encomendas/dominio/pedidos';
import { emFrase } from '@/encomendas/dominio/titulo';
import { cn } from '@/lib/utils';
import { JanelaDaAcaoEmLote } from './acoes-em-lote';
import { Alerta } from './alerta';
import { CampoDeFiltro } from './campo-de-filtro';
import { JanelaDoLote } from './janela-do-lote';
import { LinhaDoPedido } from './linha-do-pedido';
import { Lixeira } from './lixeira';
import { COLUNAS, etapaParaVarios, modalidadeDoPedido, type AcaoEmLote } from './regras';
import { useAvisoDePedidoNovo } from './usar-aviso-de-pedido';

/** O que a lista mostra: os pedidos ativos (o padrão), só os cancelados ou a lixeira. */
type Aba = 'Ativos' | 'Cancelados' | 'Lixeira';
const ABAS: Aba[] = ['Ativos', 'Cancelados', 'Lixeira'];

/**
 * Quais pedidos cada opção de "Mostrar" traz: Ativos = os que não foram cancelados nem excluídos; Cancelados = só eles;
 * Lixeira = só os excluídos.
 */
function daAba(aba: Aba, lista: Pedido[]): Pedido[] {
  if (aba === 'Lixeira') return lista.filter((p) => p.excluidoEm);
  const foraDaLixeira = lista.filter((p) => !p.excluidoEm);
  return foraDaLixeira.filter((p) => (aba === 'Cancelados' ? !!p.cancelamento : !p.cancelamento));
}

/** Um nome no endereço (`?aba=aguardando-pagamento`, `?pagamento=em-analise`…). */
const noEndereco = (a: string) =>
  a
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, '-');

const MODALIDADES: TipoDeEntrega[] = ['entrega', 'retirada'];

/** Os filtros da lista, além do Mostrar. */
type Filtro = 'pagamento' | 'entrega' | 'modalidade';
const FILTROS: Filtro[] = ['pagamento', 'entrega', 'modalidade'];
const valorDoFiltro = (p: Pedido, f: Filtro): string => (f === 'pagamento' ? p.situacaoDoPagamento : f === 'entrega' ? p.situacaoDaEntrega : modalidadeDoPedido(p));

/**
 * As ações em lote de cada Mostrar (além de Mudar Pagamento e Mudar Entrega, que só valem nos Ativos): nos Ativos,
 * cancelar e mover para a lixeira; nos Cancelados, reabrir e mover para a lixeira; na Lixeira, restaurar e apagar de vez.
 */
const ACOES_DA_ABA: Record<Aba, { acao: AcaoEmLote; rotulo: string; icone: LucideIcon; perigo?: boolean }[]> = {
  Ativos: [
    { acao: 'cancelar', rotulo: 'Cancelar', icone: Ban, perigo: true },
    { acao: 'lixeira', rotulo: 'Mover para a lixeira', icone: Trash2 },
  ],
  Cancelados: [
    { acao: 'reabrir', rotulo: 'Reabrir', icone: RotateCcw },
    { acao: 'lixeira', rotulo: 'Mover para a lixeira', icone: Trash2 },
  ],
  Lixeira: [
    { acao: 'restaurar', rotulo: 'Restaurar', icone: RotateCcw },
    { acao: 'apagar', rotulo: 'Apagar de vez', icone: Trash2, perigo: true },
  ],
};

/**
 * `/encomendas/pedidos`: só listas de escolha no topo (Mostrar: Ativos, Cancelados ou Lixeira; Pagamento; Entrega;
 * Modalidade), sem pílulas. Os pedidos vêm numa lista compacta, do mais novo para o mais antigo: no computador, uma
 * linha por pedido (caixa, número, cliente, data e modalidade, total, pagamento, entrega e abrir); no celular, um
 * cartão pequeno de duas linhas, sem rolar para o lado. Cada opção dos filtros mostra quantos pedidos traria. Em todo
 * Mostrar e em toda combinação de filtros dá para selecionar os pedidos e agir em todos de uma vez (com revisão antes e
 * o resultado de cada um): nos Ativos, mudar o pagamento, mudar a entrega, cancelar e mover para a lixeira; nos
 * Cancelados, reabrir e mover para a lixeira; na Lixeira, restaurar e apagar de vez. As escolhas ficam no endereço
 * (`?aba=lixeira`, `?pagamento=…`): ao voltar de um pedido, continuam as mesmas. O papel de leitura vê tudo, mas sem
 * caixas de seleção nem ações que gravam.
 */
export function ListaDePedidos() {
  const papel = usePapelNasEncomendas();
  // sem o papel (ainda chegando) ou de leitura: nada que grava
  const podeMexer = papel === 'adm';
  const lista = useQuery({
    queryKey: chavesDasEncomendas.pedidos,
    queryFn: () => chamarRepositorio<Pedido[]>('pedidos', 'listar'),
    // sem reler a lista inteira a cada 10 s: o vigia da versão (montado no layout da aba Encomendas) pergunta ao
    // servidor se algo mudou e só então a lista é relida; o aviso de pedido novo continua chegando com a aba em segundo plano
  });
  const { ativar, permissao } = useAvisoDePedidoNovo(lista.data);
  const [busca, setBusca] = useSearchParams();
  const aba: Aba = ABAS.find((a) => a !== 'Ativos' && noEndereco(a) === busca.get('aba')) ?? 'Ativos';
  const pagamento = SITUACOES_DO_PAGAMENTO.find((s) => noEndereco(s) === busca.get('pagamento')) ?? '';
  const entrega = SITUACOES_DA_ENTREGA.find((s) => noEndereco(s) === busca.get('entrega')) ?? '';
  const modalidade = MODALIDADES.find((m) => m === busca.get('modalidade')) ?? '';
  /** Troca um filtro no endereço sem mexer nos outros; vazio tira o filtro. */
  function filtrar(nome: 'aba' | 'pagamento' | 'entrega' | 'modalidade', valor: string) {
    setBusca(
      (atual) => {
        const nova = new URLSearchParams(atual);
        if (valor) nova.set(nome, valor);
        else nova.delete(nome);
        return nova;
      },
      { replace: true },
    );
  }
  const todos = lista.data ?? [];
  const escolhidos: Record<Filtro, string> = { pagamento, entrega, modalidade };
  const daAbaAtual = daAba(aba, todos);
  /** O pedido passa nos filtros escolhidos? `menos`: um filtro que não conta (para a contagem das opções dele). */
  const passa = (p: Pedido, menos?: Filtro) => FILTROS.every((f) => f === menos || !escolhidos[f] || valorDoFiltro(p, f) === escolhidos[f]);
  const daVez = daAbaAtual.filter((p) => passa(p));
  const filtrando = !!(pagamento || entrega || modalidade);
  /** Quantos pedidos a opção traria, com os outros filtros como estão (vazio = todas as opções do filtro). */
  const quantos = (f: Filtro, valor: string) => daAbaAtual.filter((p) => passa(p, f) && (!valor || valorDoFiltro(p, f) === valor)).length;

  // Seleção: só vale o que está à vista (mudar um filtro ou o Mostrar tira da conta os que saíram da tela).
  const [marcados, setMarcados] = useState<ReadonlySet<string>>(new Set());
  const selecionados = daVez.filter((p) => marcados.has(p.id));
  const todosMarcados = daVez.length > 0 && selecionados.length === daVez.length;
  const marcar = (id: string, sim: boolean) =>
    setMarcados((antes) => {
      const novo = new Set(antes);
      if (sim) novo.add(id);
      else novo.delete(id);
      return novo;
    });
  const [lote, setLote] = useState<CampoDeSituacao | null>(null);
  const [acao, setAcao] = useState<AcaoEmLote | null>(null);
  const limparSelecao = () => setMarcados(new Set());

  return (
    <>
      {permissao !== 'granted' && permissao !== 'indisponivel' && (
        <Button variant="outline" size="sm" className="mb-4" onClick={ativar}>
          <Bell aria-hidden />
          Ativar aviso de novo pedido
        </Button>
      )}
      {lista.isLoading ? (
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" aria-label="Carregando" />
      ) : lista.isError ? (
        <Alerta>Não foi possível carregar os pedidos.</Alerta>
      ) : !todos.length ? (
        <p className="glass-strong rounded-2xl p-5 shadow-sm">Nenhum pedido registrado.</p>
      ) : (
        <>
          <div role="group" aria-label="Filtros" className="mb-4 grid grid-cols-2 gap-x-3 gap-y-2.5 lg:grid-cols-4">
            <CampoDeFiltro
              rotulo="Mostrar"
              manterEscolha
              rotuloTodos={`Ativos (${daAba('Ativos', todos).length})`}
              valores={aba === 'Ativos' ? [] : [aba]}
              onChange={(v) => filtrar('aba', v[0] ? noEndereco(v[0]) : '')}
              opcoes={ABAS.filter((a) => a !== 'Ativos').map((a) => ({ value: a, label: `${a} (${daAba(a, todos).length})` }))}
            />
            <CampoDeFiltro
              rotulo="Pagamento"
              manterEscolha
              rotuloTodos={`Todos os pagamentos (${quantos('pagamento', '')})`}
              valores={pagamento ? [pagamento] : []}
              onChange={(v) => filtrar('pagamento', v[0] ? noEndereco(v[0]) : '')}
              opcoes={SITUACOES_DO_PAGAMENTO.map((s) => ({ value: s, label: `${emFrase(s)} (${quantos('pagamento', s)})` }))}
            />
            <CampoDeFiltro
              rotulo="Entrega"
              manterEscolha
              rotuloTodos={`Todas as situações da entrega (${quantos('entrega', '')})`}
              valores={entrega ? [entrega] : []}
              onChange={(v) => filtrar('entrega', v[0] ? noEndereco(v[0]) : '')}
              opcoes={SITUACOES_DA_ENTREGA.map((s) => ({ value: s, label: `${etapaParaVarios(s, todos)} (${quantos('entrega', s)})` }))}
            />
            <CampoDeFiltro
              rotulo="Modalidade"
              manterEscolha
              rotuloTodos={`Entrega e retirada (${quantos('modalidade', '')})`}
              valores={modalidade ? [modalidade] : []}
              onChange={(v) => filtrar('modalidade', v[0] ?? '')}
              opcoes={MODALIDADES.map((m) => ({ value: m, label: `${NOME_DO_TIPO[m]} (${quantos('modalidade', m)})` }))}
            />
          </div>

          {!daVez.length ? (
            <p className="glass-strong rounded-2xl p-5 text-muted-foreground shadow-sm">
              {filtrando ? 'Nenhum pedido com estes filtros.' : aba === 'Lixeira' ? 'A lixeira está vazia.' : aba === 'Cancelados' ? 'Nenhum pedido cancelado.' : 'Nenhum pedido nesta lista.'}
            </p>
          ) : (
            <>
              {/* A seleção fica sempre à mão; as ações em lote só aparecem com algum pedido selecionado, numa barra própria. */}
              {podeMexer && (
                <div
                  className={cn(
                    'mb-2 flex min-h-11 flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border px-3 py-1.5 transition-colors',
                    selecionados.length > 0 ? 'border-primary/30 bg-accent/70 shadow-sm' : 'border-transparent',
                  )}
                >
                  <label className="flex items-center gap-2 text-[13px] font-medium">
                    <Checkbox
                      aria-label="Selecionar todos os visíveis"
                      checked={todosMarcados ? true : selecionados.length > 0 ? 'indeterminate' : false}
                      onCheckedChange={(v) => setMarcados(v === true ? new Set(daVez.map((p) => p.id)) : new Set())}
                    />
                    <span aria-hidden>Selecionar todos os visíveis</span>
                  </label>
                  <p role="status" className={cn('text-[13px] tabular-nums', selecionados.length > 0 ? 'font-semibold text-foreground' : 'text-muted-foreground')}>
                    {selecionados.length === 0 ? 'Nenhum selecionado' : selecionados.length === 1 ? '1 selecionado' : `${selecionados.length} selecionados`}
                  </p>
                  {selecionados.length > 0 && (
                    <div role="group" aria-label="Ações em lote" className="flex w-full flex-wrap items-center gap-2 sm:ml-auto sm:w-auto">
                      {aba === 'Ativos' && (
                        <>
                          <Button variant="outline" size="sm" className="flex-1 bg-card sm:flex-none" onClick={() => setLote('situacaoDoPagamento')}>
                            Mudar pagamento
                          </Button>
                          <Button variant="outline" size="sm" className="flex-1 bg-card sm:flex-none" onClick={() => setLote('situacaoDaEntrega')}>
                            Mudar entrega
                          </Button>
                        </>
                      )}
                      {ACOES_DA_ABA[aba].map(({ acao: a, rotulo, icone: Icone, perigo }) => (
                        <Button
                          key={a}
                          variant="outline"
                          size="sm"
                          aria-label={`${rotulo} os selecionados`}
                          className={cn('flex-1 bg-card sm:flex-none', perigo && 'text-destructive hover:bg-destructive/10 hover:text-destructive')}
                          onClick={() => setAcao(a)}
                        >
                          <Icone aria-hidden />
                          {rotulo}
                        </Button>
                      ))}
                      <span aria-hidden className="mx-0.5 hidden h-5 w-px bg-foreground/20 sm:block" />
                      <Button variant="ghost" size="sm" className="flex-1 text-foreground sm:flex-none" onClick={limparSelecao}>
                        <X aria-hidden />
                        Limpar seleção
                      </Button>
                    </div>
                  )}
                </div>
              )}
              {aba === 'Lixeira' ? (
                <Lixeira pedidos={daVez} marcados={marcados} aoMarcar={podeMexer ? marcar : undefined} />
              ) : (
                <div className="glass-strong overflow-hidden rounded-2xl shadow-sm">
                  <div aria-hidden className={cn('hidden items-center gap-x-3 border-b border-border/80 bg-muted/50 px-3 py-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground lg:grid', COLUNAS)}>
                    <span className="w-5" />
                    <span>Pedido</span>
                    <span>Cliente</span>
                    <span>Data · Modalidade</span>
                    <span className="text-right">Total</span>
                    <span>Pagamento</span>
                    <span>Entrega</span>
                    <span className="w-[4.25rem]" />
                  </div>
                  <ul aria-label="Lista de pedidos" className="divide-y divide-border/70">
                    {daVez.map((p) => (
                      <LinhaDoPedido key={p.id} pedido={p} marcado={marcados.has(p.id)} aoMarcar={podeMexer ? (sim) => marcar(p.id, sim) : undefined} />
                    ))}
                  </ul>
                </div>
              )}
            </>
          )}
        </>
      )}
      {lote && <JanelaDoLote campo={lote} pedidos={selecionados} aoFechar={() => setLote(null)} aoAplicar={limparSelecao} />}
      {acao && <JanelaDaAcaoEmLote acao={acao} pedidos={selecionados} aoFechar={() => setAcao(null)} aoAplicar={limparSelecao} />}
    </>
  );
}
