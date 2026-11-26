import { ImageUp } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * O quadro "Enviar foto" do lugar de uma foto (ADM), com ícone e "Enviar foto", como o `QuadroImportarLogo`. É um
 * rótulo do mesmo campo de arquivo do botão de enviar (abre a mesma escolha de arquivo). Nunca nas telas dos clientes.
 */
export function QuadroEnviarFoto({ htmlFor, className }: { htmlFor: string; className?: string }) {
  return (
    <label
      htmlFor={htmlFor}
      data-enviar-foto
      className={cn(
        'flex shrink-0 cursor-pointer flex-col items-center justify-center gap-1 rounded-md border border-dashed border-input bg-card px-2 text-center text-[12px] font-semibold leading-tight text-muted-foreground transition-colors hover:border-primary/50 hover:bg-muted/60 hover:text-foreground',
        className,
      )}
    >
      <ImageUp className="h-5 w-5" aria-hidden />
      Enviar foto
    </label>
  );
}
