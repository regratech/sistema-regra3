import { Box } from 'lucide-react';
import { useImagemProtegida } from '@/encomendas/dados/midias';
import type { Embalagem } from '@/encomendas/dominio/produtos';
import { cn } from '@/lib/utils';

/**
 * A imagem da embalagem (ou a caixinha, sem imagem ou enquanto ela não chega), do tamanho pedido. A imagem é protegida:
 * vem pela ponte, com o token (`useImagemProtegida`); a recém-escolhida (data URL) aparece como está.
 */
export function ImagemDaEmbalagem({ embalagem, className, alt = '', classeDoIcone = 'h-1/2 w-1/2' }: { embalagem: Embalagem; className: string; alt?: string; classeDoIcone?: string }) {
  const imagem = useImagemProtegida(embalagem.imagem);
  return imagem ? (
    <img src={imagem} alt={alt} className={cn('shrink-0 rounded-md border border-border/80 object-cover', className)} />
  ) : (
    <span className={cn('flex shrink-0 items-center justify-center rounded-md bg-accent/50 text-foreground', className)}>
      <Box className={classeDoIcone} aria-hidden data-testid="icone-caixa" />
    </span>
  );
}
