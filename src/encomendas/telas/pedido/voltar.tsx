import { ArrowLeft } from 'lucide-react';
import type { MouseEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { cn } from '@/lib/utils';

/**
 * "← Voltar": volta para a página anterior do app (`navigate(-1)`, que devolve a lista com os filtros que estavam no
 * endereço); se a página foi aberta direto, vai para `destino`. É um link de verdade para `destino`, para abrir em
 * outra aba.
 */
export function Voltar({ destino, className }: { destino: string; className?: string }) {
  const navegar = useNavigate();
  // A primeira página aberta no app tem a chave 'default': antes dela não há página do app para voltar.
  const local = useLocation();
  const temAnterior = local.key !== 'default';

  function aoClicar(e: MouseEvent<HTMLAnchorElement>) {
    if (!temAnterior || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    navegar(-1);
  }

  return (
    <Link
      to={destino}
      onClick={aoClicar}
      className={cn(
        '-ml-2 flex w-fit items-center gap-1.5 rounded-md px-2 py-1 text-sm font-medium text-primary transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring print:hidden',
        className,
      )}
    >
      <ArrowLeft className="h-4 w-4" aria-hidden />
      Voltar
    </Link>
  );
}
