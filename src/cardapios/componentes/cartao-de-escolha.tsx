import { Check, Plus } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export interface CartaoDeEscolhaProps {
  /** Texto do botão (o cartão inteiro é clicável). */
  titulo: string;
  selecionado: boolean;
  aoEscolher: () => void;
  /** Texto da marca de escolhido ("Selecionado", "Incluída"). */
  marca?: string;
  /** Botões do cartão (ex.: renomear), ao lado do título, fora do botão de escolha e por cima dele. */
  acoes?: ReactNode;
  /** Algo no lugar do título (ex.: o campo de renomear); enquanto isso, o cartão fica sem o botão de escolha. */
  campoDoTitulo?: ReactNode;
  /** Título na cor dos valores digitados pela equipe (ex.: nome trocado). */
  tituloDestacado?: boolean;
  /** Id de um texto do cartão que o leitor de tela lê junto com o botão (ex.: o aviso de versão anterior). */
  descricaoId?: string;
  /** Cartão de "criar do zero": borda tracejada e um "+" grande em cima do título (o título continua o nome do botão). */
  mais?: boolean;
  children?: ReactNode;
  className?: string;
}

/** Cartão clicável de escolha (serviço, tipo, parte): o título é o botão e cobre o cartão todo. */
export function CartaoDeEscolha(props: CartaoDeEscolhaProps) {
  const { titulo, selecionado, aoEscolher, marca = 'Selecionado', acoes, campoDoTitulo, tituloDestacado, descricaoId, mais = false, children, className } = props;
  const topo = campoDoTitulo ?? (
    <button
      type="button"
      aria-pressed={selecionado}
      aria-describedby={descricaoId}
      data-mais={mais || undefined}
      onClick={aoEscolher}
      className={cn(
        'text-left font-titulo text-lg font-semibold leading-snug after:absolute after:inset-0 after:rounded-lg focus-visible:ring-0 focus-visible:ring-offset-0 focus-visible:after:ring-2 focus-visible:after:ring-ring',
        tituloDestacado && 'text-primary-forte',
        mais && 'flex flex-col items-center gap-1 text-center',
      )}
    >
      {mais && (
        <span className="grid h-12 w-12 place-items-center rounded-full bg-primary text-primary-foreground shadow-botao">
          <Plus className="h-6 w-6" strokeWidth={2.5} aria-hidden />
        </span>
      )}
      {titulo}
    </button>
  );
  return (
    <div
      data-cartao={mais ? 'mais' : 'escolha'}
      className={cn(
        'relative flex flex-col gap-2 rounded-lg border border-border/80 bg-card p-5 transition-[border-color,box-shadow,transform] duration-150 hover:-translate-y-0.5 hover:border-primary/50',
        !mais && !selecionado && 'shadow-cartao hover:shadow-elevado',
        mais && 'items-center justify-center border-dashed border-primary/50 bg-accent/40 text-center hover:bg-accent/70',
        selecionado && 'border-primary bg-accent/30 shadow-[inset_0_0_0_1px_hsl(var(--destaque)),0_6px_20px_-8px_hsl(var(--destaque)/0.35)] hover:border-primary',
        className,
      )}
    >
      {acoes ? (
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">{topo}</div>
          <div className="relative z-10 -mr-2 -mt-1 flex shrink-0 items-center">{acoes}</div>
        </div>
      ) : (
        topo
      )}
      {children}
      {selecionado && (
        <span className="mt-auto flex items-center gap-1.5 pt-1 text-[13px] font-semibold text-primary-forte">
          <span className="grid h-[18px] w-[18px] place-items-center rounded-full bg-primary text-primary-foreground">
            <Check className="h-3 w-3" strokeWidth={3} aria-hidden />
          </span>
          {marca}
        </span>
      )}
    </div>
  );
}

/** Grade de cartões que se ajusta à largura. */
export function GradeDeCartoes({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('grid gap-4 [grid-template-columns:repeat(auto-fill,minmax(240px,1fr))]', className)}>{children}</div>;
}
