// Os cartões da Início do cadastro de itens (02/12/2026): a contagem, o que há dentro (as maiores categorias) e, numa
// linha própria embaixo, o que pede atenção. O cartão inteiro é o link (o `after` do título cobre o cartão); os links de
// dentro ficam por cima dele.
import type { ElementType } from 'react';
import { Link } from 'react-router-dom';
import { Check, Library } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { rotuloDosAtualizados } from '@/itens/dominio/biblioteca';
import { LinkCopiarDaBiblioteca, type TipoNaBiblioteca } from '@/itens/telas/atualizacao-da-regra3';

export interface ContagemDoCartao {
  /** Registros ativos. */
  total: number;
  semPreco: number;
  estimadas: number;
  atualizados: number;
  /** "Hortifrúti, Carnes, Secos e mais 5". */
  categorias: string | null;
}

export interface CartaoDoCadastro {
  tipo: TipoNaBiblioteca;
  titulo: string;
  rota: string;
  icone: ElementType;
  contagem: ContagemDoCartao;
}

const CARTAO = 'relative transition-[border-color,box-shadow] hover:border-primary/50 hover:shadow-md';
const LINK_DO_CARTAO = cn(
  'text-[15px] font-semibold text-foreground focus-visible:outline-none',
  'after:absolute after:inset-0 after:rounded-lg focus-visible:after:ring-2 focus-visible:after:ring-ring',
);

/** `compra` = o que se compra (âmbar); `tem` = o que o buffet tem e prepara (petróleo, a cor dos preparos). */
export type TomDoCartao = 'compra' | 'tem';
const TOM: Record<TomDoCartao, string> = {
  compra: 'bg-primary/10 text-primary',
  tem: 'bg-petrol/10 text-petrol',
};

const PENDENCIA = 'inline-flex items-center gap-1.5 text-[12.5px] font-medium';
const FOCO = 'rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
const Ponto = ({ className }: { className: string }) => (
  <span aria-hidden className={cn('h-1.5 w-1.5 shrink-0 rounded-full', className)} />
);

export function CartaoDoTipo({ cartao, tom, mostrarCopiar, semNovidades = false }: {
  cartao: CartaoDoCadastro;
  tom: TomDoCartao;
  mostrarCopiar: boolean;
  /** Não deu para ler a biblioteca: sem saber das novidades, o cartão não afirma "Tudo em dia". */
  semNovidades?: boolean;
}) {
  const { titulo, rota, icone: Icone, contagem: c } = cartao;
  const vazio = c.total === 0;
  const pendente = c.semPreco > 0 || c.estimadas > 0 || c.atualizados > 0;
  const emDia = !vazio && !pendente && !semNovidades;

  return (
    <Card data-cartao className={cn(CARTAO, 'flex flex-col')}>
      {/* No celular, ícone e texto lado a lado; do tablet para cima, o ícone sobe e o texto ganha a largura toda. */}
      <div className="flex flex-1 items-start gap-3.5 p-4 sm:block sm:p-5 sm:pb-4">
        <span className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-lg', TOM[tom])}>
          <Icone className="h-5 w-5" aria-hidden />
        </span>
        <div className="min-w-0 flex-1 sm:mt-4">
          <Link to={rota} className={LINK_DO_CARTAO}>{titulo}</Link>
          <p className="mt-0.5 line-clamp-2 text-[13px] leading-snug text-muted-foreground">
            {vazio ? 'Nada cadastrado ainda' /* TEXTO NOVO */ : c.categorias}
          </p>
        </div>
        <span
          className={cn(
            // Por cima do link do cartão (é `absolute`): o clique tem de passar por ele.
            'pointer-events-none font-display text-[26px] font-semibold leading-10 tabular-nums sm:absolute sm:right-5 sm:top-5 sm:text-[30px]',
            vazio ? 'text-muted-foreground/60' : 'text-foreground',
          )}
        >
          {c.total}
        </span>
      </div>

      {(pendente || emDia || (vazio && mostrarCopiar)) && (
        <div className="flex min-h-10 flex-wrap items-center gap-x-4 gap-y-1 border-t border-border px-4 py-2 sm:px-5">
          {vazio && (
            // A margem do link é da lista vazia; aqui ele já está na linha certa.
            <span className="relative text-[12.5px] [&>a]:mt-0"><LinkCopiarDaBiblioteca tipo={cartao.tipo} /></span>
          )}
          {emDia && (
            <span className={cn(PENDENCIA, 'text-muted-foreground')}>
              <Check className="h-3.5 w-3.5" aria-hidden />
              Tudo em dia{/* TEXTO NOVO */}
            </span>
          )}
          {c.semPreco > 0 && (
            <span className={cn(PENDENCIA, 'text-warning')}>
              <Ponto className="bg-warning" />
              {`${c.semPreco} sem preço` /* TEXTO NOVO */}
            </span>
          )}
          {c.estimadas > 0 && (
            <span className={cn(PENDENCIA, 'text-warning')}>
              <Ponto className="bg-warning" />
              {`${c.estimadas} ${c.estimadas === 1 ? 'estimada' : 'estimadas'}` /* TEXTO NOVO */}
            </span>
          )}
          {c.atualizados > 0 && (
            <Link to={`${rota}?atualizados=1`} className={cn(PENDENCIA, FOCO, 'relative text-primary hover:underline')}>
              <Ponto className="bg-primary" />
              {/* As fichas são "atualizadas", como na lista delas. */}
              {rotuloDosAtualizados(c.atualizados, cartao.tipo === 'prato')}
            </Link>
          )}
        </div>
      )}
    </Card>
  );
}

/** A Biblioteca não é mais um tipo do cadastro: é de onde ele vem. Por isso o cartão é outro, na largura toda. */
export function CartaoDaBiblioteca({ oQueTem }: { oQueTem: string }) {
  return (
    <Card data-cartao className={cn(CARTAO, 'flex items-center gap-3.5 bg-secondary/60 p-4 shadow-none sm:p-5')}>
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-card text-primary">
        <Library className="h-5 w-5" aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <Link to="/itens/biblioteca" className={LINK_DO_CARTAO}>Biblioteca da Regra 3{/* TEXTO NOVO */}</Link>
        <p className="mt-0.5 text-[13px] leading-snug text-muted-foreground">{oQueTem}</p>
      </div>
    </Card>
  );
}
