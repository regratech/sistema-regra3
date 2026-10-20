// O código de um registro numa etiqueta pequena: "#48213" (pedido da dona,
// 14/10/2026, no desenho do print de referência). São 5 dígitos sorteados pelo
// banco, que nunca mudam: dá para achar o cliente, o negócio ou o orçamento
// pela busca digitando o número.
//   neutro   negócio e orçamento: cinza;
//   cliente  o cliente: petróleo, para não confundir com o do negócio ao lado.
import { cn } from '@/lib/utils';

export default function CodigoBadge({
  codigo, variante = 'neutro', className, title,
}: {
  codigo: number | null | undefined;
  variante?: 'neutro' | 'cliente';
  className?: string;
  title?: string;
}) {
  if (!(codigo != null && codigo > 0)) return null;
  return (
    <span
      title={title}
      className={cn(
        'inline-flex shrink-0 items-center rounded border px-1.5 text-[11.5px] font-medium leading-[18px] tabular-nums',
        variante === 'cliente'
          ? 'border-petrol/25 bg-petrol/10 text-petrol'
          : 'border-border bg-muted/60 text-muted-foreground',
        className,
      )}
    >
      #{codigo}
    </span>
  );
}
