import type { ReactNode } from 'react';
import { Info } from 'lucide-react';
import { Popover, PopoverTrigger, PopoverContent } from '@/components/ui/popover';
import { DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';

/**
 * Ícone de informação ao lado de um título/rótulo: o texto explicativo só
 * aparece quando a pessoa clica.
 *
 * PADRÃO DO SISTEMA: texto de apoio (o que é a seção, para que serve o campo,
 * o que o diálogo faz) não fica solto embaixo do título ocupando espaço — vira
 * um `<InfoDica>` colado no título. Vale para telas novas também.
 *
 *   <h2 className="flex items-center gap-1.5">
 *     Minha equipe <InfoDica>Cadastre os membros da sua equipe…</InfoDica>
 *   </h2>
 */
export default function InfoDica({
  children, className, rotulo = 'Mais informações',
}: {
  children: ReactNode;
  className?: string;
  /** Rótulo acessível do botão (o que este "i" explica). */
  rotulo?: string;
}) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={rotulo}
          title={rotulo}
          // Dentro de linhas/cards clicáveis, o "i" não dispara a ação do item.
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          className={cn(
            'inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full align-middle',
            'text-muted-foreground/70 transition-colors hover:bg-muted hover:text-foreground',
            'focus:outline-none focus:ring-2 focus:ring-primary/30',
            className,
          )}
        >
          <Info className="h-[15px] w-[15px]" />
        </button>
      </PopoverTrigger>
      {/* pointer-events-auto: dentro de um Dialog o Radix desliga os eventos do
          body e este popover vai para um portal fora dele. */}
      <PopoverContent
        align="start"
        className="pointer-events-auto w-72 max-w-[calc(100vw-2rem)] p-3 text-[12.5px] font-normal leading-relaxed text-muted-foreground"
      >
        {children}
      </PopoverContent>
    </Popover>
  );
}

/**
 * Cabeçalho de diálogo no mesmo padrão: título + "i". O texto continua ligado
 * ao diálogo para leitores de tela (DialogDescription), só não ocupa espaço.
 */
export function TituloComDica({
  children, dica, className,
}: {
  children: ReactNode;
  dica: ReactNode;
  className?: string;
}) {
  return (
    <>
      <DialogTitle className={cn('flex items-center gap-1.5', className)}>
        {children}
        <InfoDica>{dica}</InfoDica>
      </DialogTitle>
      <DialogDescription className="sr-only">{dica}</DialogDescription>
    </>
  );
}
