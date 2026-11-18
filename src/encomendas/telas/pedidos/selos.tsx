import type { SituacaoDaEntrega, SituacaoDoPagamento } from '@/encomendas/dominio/pedidos';
import { emFrase } from '@/encomendas/dominio/titulo';
import { cn } from '@/lib/utils';
import { textoDaSituacaoDaEntrega } from './selos-texto';

type Tom = 'neutro' | 'destaque' | 'ok' | 'preparacao';

const CLASSES: Record<Tom, { pilula: string; ponto: string }> = {
  neutro: { pilula: 'bg-muted text-muted-foreground', ponto: 'bg-muted-foreground' },
  destaque: { pilula: 'bg-accent text-accent-foreground', ponto: 'bg-accent-foreground' },
  ok: { pilula: 'bg-success/15 text-success', ponto: 'bg-success' },
  preparacao: { pilula: 'bg-foreground/10 text-foreground', ponto: 'bg-foreground' },
};

const TOM_DA_ENTREGA: Record<SituacaoDaEntrega, Tom> = {
  'A preparar': 'neutro',
  'Em preparação': 'preparacao',
  Pronto: 'destaque',
  'Em transporte': 'destaque',
  Entregue: 'ok',
};

const TOM_DO_PAGAMENTO: Record<SituacaoDoPagamento, Tom> = {
  'Aguardando pagamento': 'neutro',
  'Comprovante enviado': 'destaque',
  'Em análise': 'destaque',
  Confirmado: 'ok',
};

/**
 * Pílula com ponto colorido para a situação da entrega ou do pagamento, sempre numa linha. `compacto`: menor. `rotulo`:
 * o texto mostrado no lugar da situação. A situação guardada não muda ("A preparar"); na tela ela aparece como frase.
 * `retirada`: o pedido é retirado no buffet (a etapa "Em transporte" aparece como "Pronto para retirada").
 */
export function SeloDeSituacao(props: { situacao: SituacaoDaEntrega | SituacaoDoPagamento; tipo: 'entrega' | 'pagamento'; compacto?: boolean; rotulo?: string; retirada?: boolean }) {
  const { situacao, tipo, compacto, rotulo, retirada } = props;
  const tons: Record<string, Tom> = tipo === 'entrega' ? TOM_DA_ENTREGA : TOM_DO_PAGAMENTO;
  const c = CLASSES[tons[situacao] ?? 'neutro'];
  return (
    <span
      className={cn(
        'inline-flex items-center whitespace-nowrap rounded-full font-semibold',
        compacto ? 'gap-1 px-2 py-0.5 text-[11px]' : 'gap-1.5 px-2.5 py-0.5 text-[12px]',
        c.pilula,
      )}
    >
      <span className={cn('h-1.5 w-1.5 rounded-full', c.ponto)} aria-hidden />
      {rotulo ?? (tipo === 'entrega' ? textoDaSituacaoDaEntrega(situacao as SituacaoDaEntrega, retirada) : emFrase(situacao))}
    </span>
  );
}

/** A marca do pedido cancelado, igual em todas as telas que mostram pedidos. */
export function SeloDeCancelado({ className }: { className?: string }) {
  return <span className={cn('inline-flex w-fit shrink-0 items-center rounded-full bg-destructive/10 px-2.5 py-0.5 text-[12px] font-semibold text-destructive', className)}>Cancelado</span>;
}

/**
 * A marca do pedido de teste (12/11/2026): o pedido feito pela administradora da plataforma na vitrine do Regra 3, sem
 * cliente de verdade.
 */
export function SeloDeTeste({ className }: { className?: string }) {
  return <span className={cn('inline-flex w-fit shrink-0 items-center rounded-full bg-warning/15 px-2.5 py-0.5 text-[12px] font-semibold text-foreground', className)}>Teste</span>;
}
