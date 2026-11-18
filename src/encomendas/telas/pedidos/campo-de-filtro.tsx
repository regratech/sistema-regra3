import { useId, type ComponentProps } from 'react';
import FiltroDropdown from '@/components/FiltroDropdown';
import { cn } from '@/lib/utils';

/** Um `FiltroDropdown` com o nome em cima (o grupo leva o nome, para a leitura de tela e para os testes). */
export function CampoDeFiltro({ rotulo, className, ...filtro }: { rotulo: string } & ComponentProps<typeof FiltroDropdown>) {
  const id = useId();
  return (
    <div role="group" aria-labelledby={id} className="min-w-0 space-y-1">
      <span id={id} className="block text-sm font-medium leading-none">
        {rotulo}
      </span>
      <FiltroDropdown {...filtro} className={cn('w-full', className)} />
    </div>
  );
}
