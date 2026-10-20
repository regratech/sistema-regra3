// O diálogo da disponibilidade de uma pessoa: o editor dentro de uma janela.
// Abre por Minha equipe (a ficha do membro) e pela Agenda ("Minha
// disponibilidade" e, para quem administra o buffet, "Disponibilidade de
// fulano"). Pedido da dona, 19/10/2026.
import { Dialog, DialogContent, DialogHeader } from '@/components/ui/dialog';
import { TituloComDica } from '@/components/InfoDica';
import DisponibilidadeEditor from './DisponibilidadeEditor';

export interface DisponibilidadeDialogProps {
  /** A pessoa do CRM (public.usuario.id). Nulo fecha o diálogo. */
  usuarioId: string | null;
  /** O nome no título ("Disponibilidade de Carla"). Sem ele, "Minha disponibilidade". */
  nome?: string | null;
  empresaId?: string | null;
  /** Aberto pelo interruptor de Minha equipe: a agenda já vem ligada. */
  ligarAoAbrir?: boolean;
  onFechar: () => void;
}

export default function DisponibilidadeDialog({
  usuarioId, nome, empresaId, ligarAoAbrir, onFechar,
}: DisponibilidadeDialogProps) {
  return (
    <Dialog open={!!usuarioId} onOpenChange={(v) => { if (!v) onFechar(); }}>
      <DialogContent className="max-h-[calc(100dvh-1.5rem)] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <TituloComDica dica="Os dias e horários em que a pessoa aceita reunião. Fora deles a agenda fica trancada em cinza. O agente só sugere horário de quem ligou a agenda.">
            {nome ? `Disponibilidade de ${nome}` : 'Minha disponibilidade'}
          </TituloComDica>
        </DialogHeader>
        {usuarioId && (
          <DisponibilidadeEditor
            usuarioId={usuarioId}
            empresaId={empresaId}
            ligarAoAbrir={ligarAoAbrir}
            onSalvo={onFechar}
            onCancelar={onFechar}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
