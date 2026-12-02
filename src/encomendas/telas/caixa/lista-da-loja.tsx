import { Link } from 'react-router-dom';
import { linkDoItem, tituloDoItem, type ComLida, type ItemDoBuffet } from '@/encomendas/dominio/caixa-de-entrada';
import { cn } from '@/lib/utils';
import { ESTILO_DA_LINHA, quando } from './caixa-regras';

/** "Minha loja": cada item leva à encomenda ou ao produto. */
export function ListaDaLoja({ itens, aoAbrir }: { itens: ComLida<ItemDoBuffet>[]; aoAbrir(i: ComLida<ItemDoBuffet>): void }) {
  return (
    <ul aria-label="Minha loja" className="grid grid-cols-1 gap-2">
      {itens.map((i) => {
        const conteudo = (
          <>
            <span aria-hidden className={cn(ESTILO_DA_LINHA.ponto, i.lida ? 'bg-transparent' : 'bg-primary')} />
            <span className="min-w-0 flex-1">
              <span className={cn('block break-words', i.lida ? 'font-medium' : 'font-semibold')}>{tituloDoItem(i)}</span>
              <span className="block text-[13px] tabular-nums text-muted-foreground">{quando(i.em)}</span>
            </span>
          </>
        );
        const link = linkDoItem(i);
        return (
          <li key={i.id} className={ESTILO_DA_LINHA.cartao}>
            {link ? (
              <Link to={link} onClick={() => aoAbrir(i)} className={ESTILO_DA_LINHA.linha}>
                {conteudo}
              </Link>
            ) : (
              <button type="button" onClick={() => aoAbrir(i)} className={ESTILO_DA_LINHA.linha}>
                {conteudo}
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
}
