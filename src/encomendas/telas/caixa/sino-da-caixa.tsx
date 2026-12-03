import { Bell } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { useCaixaDeEntrada } from '@/encomendas/dados/caixa-de-entrada';
import { useCacheDestaLoja } from '@/encomendas/dados/dono-do-cache';
import { cn } from '@/lib/utils';
import { CAMINHO_DA_CAIXA } from './caixa-regras';

/**
 * O sino do cabeçalho: leva à caixa de entrada, com o número das não lidas. Só com a entrada lida (a conta tem loja) e o
 * cache já desta conta e desta loja; antes disso nada é pedido à caixa nem mostrado. Quem só lê (papel `leitura`) também vê. O tamanho e as cores vêm do cabeçalho, como no
 * `AtalhoAgenda`.
 */
export default function SinoDaCaixa({ className }: { className?: string }) {
  const ligado = useCacheDestaLoja();
  const consulta = useCaixaDeEntrada(ligado);
  const aqui = useLocation().pathname === CAMINHO_DA_CAIXA;
  if (!ligado) return null;
  const naoLidas = consulta.data?.naoLidas ?? 0;
  return (
    <Link
      to={CAMINHO_DA_CAIXA}
      title="Caixa de entrada"
      aria-label={naoLidas > 0 ? `Caixa de entrada, ${naoLidas} não ${naoLidas === 1 ? 'lida' : 'lidas'}` : 'Caixa de entrada'}
      aria-current={aqui ? 'page' : undefined}
      className={cn('relative inline-flex shrink-0 items-center justify-center rounded-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring print:hidden', className)}
    >
      <Bell className="h-[18px] w-[18px]" aria-hidden />
      {naoLidas > 0 && (
        <span
          aria-hidden
          className="absolute -right-0.5 -top-0.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-primary px-1 text-[11px] font-semibold tabular-nums text-primary-foreground"
        >
          {naoLidas > 99 ? '99+' : naoLidas}
        </span>
      )}
    </Link>
  );
}
