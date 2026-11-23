import type { ReactNode } from 'react';
import { ErroDasEncomendas } from '@/encomendas/dados/api';
import { NOME_DO_TIPO, formatarDataCurta } from '@/encomendas/dominio/agenda';
import type { TarefaNoQuadro } from '@/encomendas/dominio/cozinha';
import { porUnidade } from '@/encomendas/dominio/custos';
import { numeroBR } from '@/encomendas/dominio/dinheiro';
import { numeroDoPedido } from '@/encomendas/dominio/pedidos';
import { MENSAGEM_SEM_CONTA, type ConferenciaDaTarefa, type EstadoDaTarefa, type LinhaDaBaixa, type LinhaDaConferencia, type TarefaDeProducao } from '@/encomendas/dominio/tarefas';
import { emFrase, rotuloDoValor } from '@/encomendas/dominio/titulo';
import { cn } from '@/lib/utils';
import { CARTAO, SOBRETITULO } from '../pedido/estilos';

/** As células das tabelas simples da produção (Ordem de produção, Lista de compras). */
export const TABELA = {
  tabela: 'w-full text-sm',
  cabeca: `${SOBRETITULO} border-b border-border/80 pb-2 text-left`,
  celula: 'border-b border-border/50 py-2.5 align-baseline',
  numero: 'whitespace-nowrap text-right tabular-nums',
  rodape: 'pt-3 font-semibold',
};

export const quantidadeDoIngrediente = (q: number, unidade: string) => `${numeroBR(q, porUnidade(unidade) ? 2 : 1)} ${unidade}`;

/** Cada estado com a sua cor, para ninguém confundir o que está só planejado com o que a cozinha já pode fazer. */
const TOM_DO_ESTADO: Record<EstadoDaTarefa, string> = {
  Planejada: 'bg-muted text-muted-foreground',
  Liberada: 'bg-accent text-accent-foreground',
  'Em Andamento': 'bg-foreground/10 text-foreground',
  Concluída: 'bg-success/10 text-success',
  Cancelada: 'bg-destructive/10 text-destructive',
};

export function SeloDaTarefa({ estado }: { estado: EstadoDaTarefa }) {
  return (
    <span className={cn('inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[12px] font-semibold', TOM_DO_ESTADO[estado])}>
      <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden />
      {rotuloDoValor(estado)}
    </span>
  );
}

/** "233,3 g" ou "2 und". */
export const quantidadeDaEtapa = (quantidade: number, unidade: string) => `${numeroBR(quantidade, unidade === 'g' || unidade === 'ml' ? 1 : 3)} ${unidade}`;
export const rotuloDasUnidades = (n: number) => `${n} ${n === 1 ? 'unidade' : 'unidades'}`;
export const rotuloDoPedido = (numero: number) => `Pedido ${numeroDoPedido(numero)}`;

/** "Pedido #5400 · Retirada · qui, 24/12": o que a cozinha precisa saber do pedido, sem cliente nem valores. */
export function resumoDoPedido(p: TarefaNoQuadro['pedido']): string {
  return [rotuloDoPedido(p.numero), p.tipo && NOME_DO_TIPO[p.tipo], p.data && formatarDataCurta(p.data), p.horario].filter(Boolean).join(' · ');
}

const AVISO_DO_PEDIDO: Record<Exclude<TarefaNoQuadro['pedido']['situacao'], 'em-producao'>, string> = {
  cancelado: 'Pedido cancelado',
  lixeira: 'O pedido está na lixeira.',
  entregue: 'O pedido já foi entregue.',
  'pagamento-nao-confirmado': 'O pagamento do pedido não está confirmado.',
  apagado: 'O pedido foi apagado.',
};
/** O aviso de que o pedido da tarefa saiu da produção (a tarefa não muda sozinha: quem decide é o responsável). */
export const avisoDoPedido = (p: TarefaNoQuadro['pedido']): string | null => (p.situacao === 'em-producao' ? null : AVISO_DO_PEDIDO[p.situacao]);

/** A marca "Pedido Cancelado" das tarefas em curso de um pedido cancelado (Produção e Cozinha); some ao reabrir o pedido. */
export function MarcaDePedidoCancelado({ className }: { className?: string }) {
  return <span className={cn('inline-flex w-fit shrink-0 items-center rounded-full bg-destructive/10 px-2.5 py-0.5 text-[12px] font-semibold text-destructive', className)}>Pedido cancelado</span>;
}
/** A tarefa em curso de um pedido cancelado: não é liberada nem iniciada até o pedido ser reaberto. */
export const paradaPeloCancelamento = (t: Pick<TarefaNoQuadro, 'estado' | 'pedido'>): boolean => t.pedido.situacao === 'cancelado' && t.estado !== 'Concluída' && t.estado !== 'Cancelada';

/** A mensagem de uma regra recusada, escrita como as telas; os nomes digitados (`preservar`) ficam como são. */
export function mensagemDaRegra(erro: unknown, padrao: string, preservar: readonly string[] = []): string {
  // o servidor devolve a regra recusada como 400, 403 ou 409; falha de rede, 401, 404 e 5xx ficam com a mensagem padrão
  return erro instanceof ErroDasEncomendas && [400, 403, 409].includes(erro.status) ? emFrase(erro.message, preservar) : padrao;
}

/** Os nomes (de insumos, preparos e etapas) de uma tarefa, para as mensagens não mexerem neles. */
export function nomesDaTarefa(t: Pick<TarefaNoQuadro, 'etapa' | 'produtoNome' | 'conferencia' | 'baixa'>): string[] {
  return [t.etapa, t.produtoNome, ...(t.conferencia?.linhas ?? []).map((l) => l.nome), ...(t.baixa?.linhas ?? []).map((l) => l.nome)];
}

const CELULA = 'border-t border-border/60 py-2 align-baseline';

/**
 * O que a tarefa usa, comparado com o estoque de agora: necessário, em estoque (embaixo do nome, para caber no celular)
 * e o que falta. Sem preços nem custos. A tabela não alarga a comanda no celular (`w-0 min-w-full`): quando não cabe, rola
 * dentro da própria caixa.
 * A linha de outro preparo da receita sem Preparo Pronto cadastrado aparece só informada (é feita na tarefa dela).
 */
export function TabelaDaConferencia({ conferencia, titulo }: { conferencia: ConferenciaDaTarefa; titulo: string }) {
  if (conferencia.aviso) return <p className="text-[13px] text-muted-foreground">{emFrase(conferencia.aviso)}</p>;
  if (!conferencia.linhas.length) return <p className="text-[13px] text-muted-foreground">Esta etapa não usa itens do estoque.</p>;
  return (
    <div className="w-0 min-w-full overflow-x-auto">
      <table aria-label={titulo} className="w-full text-sm">
        <thead>
          <tr className={`${SOBRETITULO} text-left`}>
            <th scope="col" className="pb-1.5 pr-3 font-semibold">
              Item
            </th>
            <th scope="col" className="pb-1.5 pr-3 text-right font-semibold">
              Necessário
            </th>
            <th scope="col" className="pb-1.5 text-right font-semibold">
              Falta
            </th>
          </tr>
        </thead>
        <tbody>
          {conferencia.linhas.map((l) => (
            <LinhaDaTabela key={`${l.alvo}|${l.alvoId ?? l.nome}|${l.unidade}`} l={l} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function LinhaDaTabela({ l }: { l: LinhaDaConferencia }) {
  const falta = l.falta > 1e-9;
  return (
    <tr>
      <td className={cn(CELULA, 'pr-3')}>
        <span className="block break-words">{emFrase(l.nome)}</span>
        {l.alvo === 'preparo' && !l.semEstoque && <span className="block text-[12px] text-muted-foreground">Preparo pronto</span>}
        {l.saldo !== null && <span className="block text-[12px] tabular-nums text-muted-foreground">Em estoque: {quantidadeDaEtapa(l.saldo, l.unidade)}</span>}
        {l.semEstoque && <span className="block text-[12px] text-muted-foreground">Feito na tarefa desta etapa (sem preparo pronto cadastrado)</span>}
        {l.problema && <span className="block text-[12px] text-destructive">{emFrase(l.problema, [l.nome])}</span>}
      </td>
      <td className={cn(CELULA, 'whitespace-nowrap pr-3 text-right tabular-nums')}>{quantidadeDaEtapa(l.necessario, l.unidade)}</td>
      <td className={cn(CELULA, 'whitespace-nowrap text-right font-semibold tabular-nums', falta || l.problema ? 'text-destructive' : 'text-muted-foreground')}>
        {l.semEstoque ? 'Não se aplica' : falta ? quantidadeDaEtapa(l.falta, l.unidade) : l.problema ? 'Não conferido' : 'Nada'}
      </td>
    </tr>
  );
}

/** O que saiu do estoque quando a tarefa começou (e o que faltou), para quem acompanha e para quem cancela. */
export function ListaDaBaixa({ linhas }: { linhas: readonly LinhaDaBaixa[] }) {
  if (!linhas.length) return <p className="text-[13px] text-muted-foreground">Nada foi baixado do estoque.</p>;
  return (
    <ul aria-label="Baixa do estoque" className="grid text-sm">
      {linhas.map((l) => (
        <li key={`${l.alvo}|${l.alvoId ?? l.nome}`} className="flex flex-wrap items-baseline justify-between gap-x-3 border-t border-border/60 py-1.5 first:border-t-0">
          <span className="min-w-0 break-words">{emFrase(l.nome)}</span>
          <span className="text-right text-[13px] tabular-nums">
            {l.semEstoque ? 'Feito na tarefa desta etapa' : `Baixado: ${quantidadeDaEtapa(l.baixado, l.unidade)}`}
            {l.faltou > 1e-9 && <span className="font-semibold text-destructive"> · Faltou: {quantidadeDaEtapa(l.faltou, l.unidade)}</span>}
            {l.problema && <span className="block text-[12px] text-destructive">{emFrase(l.problema, [l.nome])}</span>}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** O aviso de uma tarefa que não baixa o estoque (produto sem receita da planilha ou com receita nova). */
export function AvisoSemConta({ tarefa }: { tarefa: Pick<TarefaDeProducao, 'semConta'> }) {
  if (!tarefa.semConta) return null;
  return <p className="text-[13px] text-muted-foreground">{emFrase(MENSAGEM_SEM_CONTA[tarefa.semConta])}</p>;
}

/** Os botões de escolha de uma visão ("Por Pedido" / "Por Preparo"), como abas pequenas. */
export function Visoes<T extends string>({ rotulo, opcoes, valor, aoMudar }: { rotulo: string; opcoes: readonly { id: T; nome: string }[]; valor: NoInfer<T>; aoMudar(v: T): void }) {
  return (
    <div role="group" aria-label={rotulo} className="inline-flex max-w-full flex-wrap gap-1 rounded-lg border border-border/80 bg-card p-1">
      {opcoes.map((o) => (
        <button
          key={o.id}
          type="button"
          aria-pressed={valor === o.id}
          onClick={() => aoMudar(o.id)}
          className={cn(
            'min-h-10 rounded-md px-3.5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            valor === o.id ? 'bg-accent text-primary-forte' : 'text-muted-foreground hover:bg-muted hover:text-foreground',
          )}
        >
          {o.nome}
        </button>
      ))}
    </div>
  );
}

export function Vazio({ children }: { children: ReactNode }) {
  return <p className={cn(CARTAO, 'p-5 text-muted-foreground')}>{children}</p>;
}
