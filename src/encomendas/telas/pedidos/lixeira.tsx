import { RotateCcw, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import ConfirmDialog from '@/components/ConfirmDialog';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { formatarReais } from '@/encomendas/dominio/dinheiro';
import { numeroDoPedido, type Pedido } from '@/encomendas/dominio/pedidos';
import { cn } from '@/lib/utils';
import { Alerta } from './alerta';
import { dataCurta } from './formato';
import { enderecoDoPedido, motivoDaFalha } from './regras';
import { useLixeira } from './usar-lixeira';

/**
 * Os pedidos excluídos: cada um com a caixa de seleção, Restaurar e Apagar de vez (este pergunta antes).
 * `aoMarcar` ausente (papel de leitura): sem caixa, sem Restaurar e sem Apagar de vez; só a lista.
 */
export function Lixeira({ pedidos, marcados, aoMarcar }: { pedidos: Pedido[]; marcados: ReadonlySet<string>; aoMarcar?(id: string, sim: boolean): void }) {
  const { restaurar, apagar } = useLixeira();
  const [aApagar, setAApagar] = useState<Pedido | null>(null);
  const ocupado = restaurar.isPending || apagar.isPending;
  const podeMexer = !!aoMarcar;

  return (
    <>
      {apagar.isError && <Alerta>{motivoDaFalha(apagar.error)}</Alerta>}
      <ul aria-label="Pedidos na lixeira" className="glass-strong divide-y divide-border/70 overflow-hidden rounded-2xl text-sm shadow-sm">
        {pedidos.map((p) => (
          <li key={p.id} className={cn('flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-3 py-2.5', marcados.has(p.id) && 'bg-accent/40')}>
            {aoMarcar && <Checkbox aria-label={`Selecionar pedido ${numeroDoPedido(p.numero)}`} checked={marcados.has(p.id)} onCheckedChange={(v) => aoMarcar(p.id, v === true)} />}
            <Link
              to={enderecoDoPedido(p.id)}
              className="mr-auto grid min-w-0 gap-0.5 rounded-sm transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="flex items-baseline gap-3">
                <span className="font-semibold tabular-nums">{numeroDoPedido(p.numero)}</span>
                <span className="min-w-0 truncate">{p.dados.nomeCompleto}</span>
                <span className="font-semibold tabular-nums">{formatarReais(p.total)}</span>
              </span>
              <span className="text-[12px] tabular-nums text-muted-foreground">Na lixeira desde {dataCurta(p.excluidoEm!)}</span>
            </Link>
            {podeMexer && (
              <span className="ml-auto flex shrink-0 gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={ocupado}
                  onClick={() => restaurar.mutate(p, { onError: (erro) => toast.error(motivoDaFalha(erro)) })}
                >
                  <RotateCcw aria-hidden />
                  Restaurar
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                  disabled={ocupado}
                  onClick={() => {
                    apagar.reset();
                    setAApagar(p);
                  }}
                >
                  <Trash2 aria-hidden />
                  Apagar de vez
                </Button>
              </span>
            )}
          </li>
        ))}
      </ul>

      <ConfirmDialog
        open={!!aApagar}
        onOpenChange={(aberta) => !aberta && setAApagar(null)}
        title={`Apagar o pedido ${aApagar ? numeroDoPedido(aApagar.numero) : ''} para sempre?`}
        description="O pedido e o comprovante serão apagados. Esta ação não pode ser desfeita."
        confirmLabel="Apagar de vez"
        destrutiva
        fecharAoConfirmar={false}
        confirmDisabled={apagar.isPending}
        onConfirm={() => {
          if (!aApagar) return;
          apagar.mutate(aApagar, { onSuccess: () => setAApagar(null) });
        }}
      >
        {apagar.isError && <Alerta className="mb-0">{motivoDaFalha(apagar.error, 'Não foi possível apagar. Tente novamente.')}</Alerta>}
      </ConfirmDialog>
    </>
  );
}
