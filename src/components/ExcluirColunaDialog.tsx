// Excluir uma coluna pela lixeira do cabeçalho da tabela de ações (pedido do
// dono em 06/10/2026: a exclusão existia, mas só dentro da janela de
// gerenciar colunas, e o admin não a achava olhando para a tabela).
//
// É a mesma exclusão da janela, com o mesmo aviso de alcance (oQueSomeAoExcluir):
// a coluna de um pacote some de todo evento que usa o pacote, e quem clicou no
// cabeçalho de UM evento precisa saber disso antes de confirmar.
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import ConfirmDialog from '@/components/ConfirmDialog';
import { excluirColuna, oQueSomeAoExcluir, type ColunaPersonalizada } from '@/lib/colunas-store';

export default function ExcluirColunaDialog({ coluna, onFechar }: {
  /** A coluna a excluir; nula = diálogo fechado. */
  coluna: ColunaPersonalizada | null;
  onFechar: () => void;
}) {
  const qc = useQueryClient();
  return (
    <ConfirmDialog
      open={!!coluna}
      onOpenChange={(o) => { if (!o) onFechar(); }}
      title="Excluir esta coluna?"
      description={coluna ? oQueSomeAoExcluir(coluna) : undefined}
      destrutiva
      confirmLabel="Excluir"
      onConfirm={async () => {
        if (!coluna) return;
        try {
          await excluirColuna(coluna.id);
        } catch (e) {
          toast.error((e as Error).message || 'Erro ao excluir a coluna');
          return;
        }
        onFechar();
        qc.invalidateQueries({ queryKey: ['acao-colunas'] });
        toast.success('Coluna excluída');
      }}
    />
  );
}
