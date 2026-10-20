// "Como a proposta vai para o cliente?" (pedido da dona, 16/10/2026: "faz o
// pdf entrar sozinho no histórico"). O Baixar PDF pergunta o canal antes: o PDF
// baixa e entra no histórico do negócio (ou do cliente) com o canal e o valor.
import { FileDown, Mail, MessageCircle, MoreHorizontal, Handshake } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { CANAIS_DA_PROPOSTA, type CanalDaProposta } from '@/lib/proposta-historico';

const ICONES: Record<CanalDaProposta, typeof FileDown> = {
  whatsapp: MessageCircle,
  email: Mail,
  presencial: Handshake,
  outro: MoreHorizontal,
};

export default function CanalDaPropostaDialog({
  aberto, onFechar, onEscolher, ondeEntra,
}: {
  aberto: boolean;
  onFechar: () => void;
  onEscolher: (canal: CanalDaProposta) => void;
  /** "negócio" ou "cliente": onde o PDF fica registrado. */
  ondeEntra: 'negocio' | 'cliente';
}) {
  return (
    <Dialog open={aberto} onOpenChange={(v) => !v && onFechar()}>
      <DialogContent className="gap-3 sm:max-w-sm">
        <DialogHeader>
          <DialogTitle className="text-[15px]">Como a proposta vai para o cliente?</DialogTitle>
        </DialogHeader>
        <p className="-mt-1 text-[12.5px] text-muted-foreground">
          O PDF baixa e entra no histórico do {ondeEntra === 'negocio' ? 'negócio' : 'cliente'}.
        </p>
        <div className="grid grid-cols-2 gap-2" role="group" aria-label="Canais">
          {CANAIS_DA_PROPOSTA.map((c) => {
            const Icone = ICONES[c.value] ?? FileDown;
            return (
              <button key={c.value} type="button" onClick={() => onEscolher(c.value)}
                className="flex h-10 items-center gap-2 rounded-md border border-border px-3 text-left text-[13px] font-medium text-foreground transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
                <Icone className="h-4 w-4 shrink-0 text-muted-foreground" /> {c.label}
              </button>
            );
          })}
        </div>
      </DialogContent>
    </Dialog>
  );
}
