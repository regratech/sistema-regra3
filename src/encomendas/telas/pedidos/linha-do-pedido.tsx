import { ChevronRight, MessageSquareText } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Checkbox } from '@/components/ui/checkbox';
import { NOME_DO_TIPO, rotuloDaEntrega } from '@/encomendas/dominio/agenda';
import { formatarReais } from '@/encomendas/dominio/dinheiro';
import { nomeDaForma } from '@/encomendas/dominio/pagamentos';
import { ehRetirada, numeroDoPedido, type Pedido } from '@/encomendas/dominio/pedidos';
import { emFrase } from '@/encomendas/dominio/titulo';
import { cn } from '@/lib/utils';
import { dataCurta } from './formato';
import { COLUNAS, enderecoDoPedido, modalidadeDoPedido } from './regras';
import { SeloDeCancelado, SeloDeSituacao, SeloDeTeste } from './selos';

/**
 * Um pedido na lista. No computador é uma linha só, nas colunas do cabeçalho. No celular vira um cartão de duas linhas:
 * em cima o número, o cliente e o total; embaixo a data, a modalidade e as duas situações, com o abrir à direita.
 * `aoMarcar` ausente (papel de leitura): sem a caixa de seleção.
 */
export function LinhaDoPedido({ pedido: p, marcado, aoMarcar }: { pedido: Pedido; marcado: boolean; aoMarcar?(sim: boolean): void }) {
  const numero = numeroDoPedido(p.numero);
  return (
    <li
      className={cn(
        'grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 px-3 py-2.5 text-sm transition-colors hover:bg-muted/40 lg:gap-y-0 lg:py-2',
        COLUNAS,
        marcado && 'bg-accent/40 hover:bg-accent/50',
      )}
    >
      {aoMarcar ? (
        <span className="row-span-2 flex self-start lg:row-span-1 lg:self-center">
          <Checkbox aria-label={`Selecionar pedido ${numero}`} checked={marcado} onCheckedChange={(v) => aoMarcar(v === true)} />
        </span>
      ) : (
        <span aria-hidden className="row-span-2 w-0 self-start lg:row-span-1 lg:w-5 lg:self-center" />
      )}
      <div className="flex min-w-0 items-baseline gap-2 lg:contents">
        <span className="shrink-0 font-semibold tabular-nums">{numero}</span>
        <span className="flex min-w-0 items-center gap-2">
          <span className="truncate font-medium">{p.dados.nomeCompleto}</span>
          {/* o pedido com observação do cliente (10/11/2026): o texto inteiro fica no detalhe */}
          {p.observacoes && (
            <span role="img" aria-label="Tem observação" title={p.observacoes} className="shrink-0 text-muted-foreground">
              <MessageSquareText className="h-3.5 w-3.5" aria-hidden />
            </span>
          )}
          {p.cancelamento && <SeloDeCancelado />}
          {p.teste && <SeloDeTeste />}
        </span>
      </div>
      <span className="text-right font-semibold tabular-nums lg:col-start-5 lg:row-start-1">{formatarReais(p.total)}</span>
      <div className="col-start-2 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 lg:contents">
        <span className="truncate text-[12px] tabular-nums text-muted-foreground lg:col-start-4 lg:row-start-1">
          {dataCurta(p.criadoEm)}
          {` · ${emFrase(p.entrega ? rotuloDaEntrega(p.entrega) : NOME_DO_TIPO[modalidadeDoPedido(p)])}`}
        </span>
        <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 lg:col-start-6 lg:row-start-1">
          <SeloDeSituacao situacao={p.situacaoDoPagamento} tipo="pagamento" compacto />
          <span className="hidden text-[11px] text-muted-foreground xl:inline">{emFrase(nomeDaForma(p.formaDePagamento))}</span>
        </span>
        <span className="lg:col-start-7 lg:row-start-1">
          <SeloDeSituacao situacao={p.situacaoDaEntrega} tipo="entrega" retirada={ehRetirada(p)} compacto />
        </span>
      </div>
      <Link
        to={enderecoDoPedido(p.id)}
        aria-label={`Abrir pedido ${numero}`}
        className="col-start-3 inline-flex h-8 items-center justify-self-end rounded-md px-1.5 text-[13px] font-semibold text-primary transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:col-start-8 lg:row-start-1 lg:px-2"
      >
        <span className="hidden lg:inline">Abrir</span>
        <ChevronRight className="h-4 w-4" aria-hidden />
      </Link>
    </li>
  );
}
