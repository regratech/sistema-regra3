import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';

/** "Deseja sair sem salvar?": Continuar editando (fecha o aviso) ou Sair sem salvar (descarta o rascunho). */
export function AvisoDeSairSemSalvar({ aberto, aoContinuar, aoSair }: { aberto: boolean; aoContinuar(): void; aoSair(): void }) {
  return (
    <Dialog open={aberto} onOpenChange={(o) => !o && aoContinuar()}>
      <DialogContent role="alertdialog" className="max-w-sm [&>button:last-child]:hidden">
        <DialogHeader className="text-left">
          <DialogTitle className="text-xl">Deseja sair sem salvar?</DialogTitle>
          <DialogDescription>As mudanças que não foram salvas serão perdidas.</DialogDescription>
        </DialogHeader>
        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={aoSair}>
            Sair sem salvar
          </Button>
          <Button onClick={aoContinuar} autoFocus>
            Continuar editando
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
