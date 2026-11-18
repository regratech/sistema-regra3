import { useMutation } from '@tanstack/react-query';
import { useEffect, useId, useState } from 'react';
import ConfirmDialog from '@/components/ConfirmDialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { chamarRepositorio } from '@/encomendas/dados/repositorio';
import { MAXIMO_DO_MOTIVO_DO_CANCELAMENTO, numeroDoPedido, type Pedido } from '@/encomendas/dominio/pedidos';
import { Alerta } from '../pedidos/alerta';
import { motivoDaFalha } from '../pedidos/regras';
import { MENSAGEM_NAO_CANCELOU, useAtualizarTudo } from './dados';

/** "Cancelar o pedido #5400?": a confirmação, com o motivo (opcional). Voltar ou fechar não cancela. */
export function CancelarPedido({ pedido, aberta, aoFechar }: { pedido: Pedido; aberta: boolean; aoFechar(): void }) {
  const idDoMotivo = useId();
  const [motivo, setMotivo] = useState('');
  const atualizar = useAtualizarTudo(pedido.id);
  const cancelar = useMutation({
    // quem cancela: a administração da loja (o papel de leitura não chega aqui)
    mutationFn: () =>
      chamarRepositorio<Pedido | undefined>('pedidos', 'cancelar', pedido.id, { ...(motivo.trim() && { motivo: motivo.trim() }), por: 'Administrador' }),
    onSuccess: (novo) => {
      atualizar(novo);
      aoFechar();
      setMotivo('');
    },
  });
  const { reset } = cancelar;
  // ao abrir de novo, o erro de antes não reaparece
  useEffect(() => {
    if (aberta) reset();
  }, [aberta, reset]);
  return (
    <ConfirmDialog
      open={aberta}
      onOpenChange={(o) => {
        if (!o) aoFechar();
      }}
      title={`Cancelar o pedido ${numeroDoPedido(pedido.numero)}?`}
      description="O pedido sai das entregas, da produção e da lista de compras. É possível reabri-lo depois."
      confirmLabel="Cancelar pedido"
      cancelLabel="Voltar"
      destrutiva
      fecharAoConfirmar={false}
      confirmDisabled={cancelar.isPending}
      onConfirm={() => cancelar.mutate()}
    >
      <div className="space-y-1.5">
        <Label htmlFor={idDoMotivo}>Motivo (opcional)</Label>
        <Input id={idDoMotivo} autoComplete="off" maxLength={MAXIMO_DO_MOTIVO_DO_CANCELAMENTO} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
      </div>
      {cancelar.isError && <Alerta className="mb-0">{motivoDaFalha(cancelar.error, MENSAGEM_NAO_CANCELOU)}</Alerta>}
    </ConfirmDialog>
  );
}
