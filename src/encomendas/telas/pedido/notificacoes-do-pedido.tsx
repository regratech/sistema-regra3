import { useQuery } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { chamarRepositorio, chavesDasEncomendas } from '@/encomendas/dados/repositorio';
import { NOME_DA_SITUACAO, NOME_DO_EVENTO, type Notificacao, type SituacaoDaNotificacao } from '@/encomendas/dominio/notificacoes';
import type { Pedido } from '@/encomendas/dominio/pedidos';
import { cn } from '@/lib/utils';
import { Alerta } from '../pedidos/alerta';
import { CARTAO, SOBRETITULO } from './estilos';

const dataEHora = (iso: string) => new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(iso));

const TOM: Record<SituacaoDaNotificacao, string> = {
  pendente: 'bg-muted text-muted-foreground',
  enviado: 'bg-success/15 text-success',
  falhou: 'bg-destructive/10 text-destructive',
};

/** "Pendente", "Enviado" ou "Falhou", com o motivo ao lado quando há (pendente: o serviço não está configurado). */
function SituacaoDoEnvio({ notificacao: n }: { notificacao: Notificacao }) {
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
      <span className={cn('inline-flex whitespace-nowrap rounded-full px-2.5 py-0.5 text-[12px] font-semibold', TOM[n.situacao])}>{NOME_DA_SITUACAO[n.situacao]}</span>
      {n.motivo && <span className="text-[12px] text-muted-foreground">{n.motivo}</span>}
    </span>
  );
}

/** A mensagem inteira, como o cliente receberia: para quem, o assunto e o texto. */
function JanelaDaMensagem({ notificacao: n, aoFechar }: { notificacao: Notificacao | null; aoFechar(): void }) {
  return (
    <Dialog open={n !== null} onOpenChange={(aberta) => !aberta && aoFechar()}>
      {n && (
        <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Mensagem do e-mail</DialogTitle>
            <DialogDescription>{n.situacao === 'enviado' ? 'Esta mensagem foi enviada.' : 'Esta mensagem não foi enviada. Ela está só guardada no sistema.'}</DialogDescription>
          </DialogHeader>
          <dl className="grid gap-3 text-sm">
            <div>
              <dt className={SOBRETITULO}>Para</dt>
              <dd className="break-words">
                {n.nome} · {n.email || 'Sem e-mail'}
              </dd>
            </div>
            <div>
              <dt className={SOBRETITULO}>Assunto</dt>
              <dd className="font-semibold tabular-nums">{n.assunto}</dd>
            </div>
            <div>
              <dt className={SOBRETITULO}>Texto</dt>
              <dd className="mt-1 whitespace-pre-line break-words rounded-md border border-border/80 bg-muted/40 px-3.5 py-3">{n.texto}</dd>
            </div>
          </dl>
        </DialogContent>
      )}
    </Dialog>
  );
}

/** Uma notificação numa linha: o aviso, a data, a situação do envio e o botão que abre a mensagem. */
function LinhaDaNotificacao({ notificacao: n, aoVer }: { notificacao: Notificacao; aoVer(): void }) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3 first:pt-0 last:pb-0">
      <div className="grid min-w-0 gap-1 text-sm">
        <p className="flex flex-wrap items-baseline gap-x-2">
          <span className="font-semibold">{NOME_DO_EVENTO[n.evento]}</span>
          <span className="text-[13px] tabular-nums text-muted-foreground">{dataEHora(n.criadaEm)}</span>
        </p>
        <SituacaoDoEnvio notificacao={n} />
      </div>
      <Button type="button" variant="outline" size="sm" onClick={aoVer} aria-label={`Ver mensagem: ${NOME_DO_EVENTO[n.evento]}`}>
        Ver mensagem
      </Button>
    </li>
  );
}

/**
 * No detalhe do pedido: as notificações guardadas para ele. A consulta leva as situações do pedido na chave: ao trocar
 * uma situação na tela, a lista é relida sozinha.
 */
export function NotificacoesDoPedido({ pedido }: { pedido: Pick<Pedido, 'id' | 'situacaoDoPagamento' | 'situacaoDaEntrega'> }) {
  const [aberta, setAberta] = useState<Notificacao | null>(null);
  const lista = useQuery({
    queryKey: [...chavesDasEncomendas.notificacoes(pedido.id), pedido.situacaoDoPagamento, pedido.situacaoDaEntrega],
    queryFn: () => chamarRepositorio<Notificacao[]>('notificacoes', 'doPedido', pedido.id),
  });
  return (
    <section aria-label="Notificações por e-mail" className={cn(CARTAO, 'grid gap-3 p-5 text-sm')}>
      <h2 className={SOBRETITULO}>Notificações por e-mail</h2>
      {lista.isLoading ? (
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" aria-label="Carregando" />
      ) : lista.isError ? (
        <Alerta className="mb-0">Não foi possível carregar as notificações.</Alerta>
      ) : lista.data!.length === 0 ? (
        <p className="text-muted-foreground">Nenhuma notificação guardada para este pedido.</p>
      ) : (
        <>
          <ul className="divide-y divide-border/80">
            {lista.data!.map((n) => (
              <LinhaDaNotificacao key={n.id} notificacao={n} aoVer={() => setAberta(n)} />
            ))}
          </ul>
          <JanelaDaMensagem notificacao={aberta} aoFechar={() => setAberta(null)} />
        </>
      )}
    </section>
  );
}
