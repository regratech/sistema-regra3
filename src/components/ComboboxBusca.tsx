import { useState } from 'react';
import { Check, ChevronsUpDown, Plus } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';

interface ComboboxBuscaProps {
  value: string;
  onChange: (valor: string) => void;
  options: string[];
  /** Texto do botão quando nada foi escolhido. */
  placeholder?: string;
  searchPlaceholder?: string;
  /** Mensagem quando a lista está vazia e nada foi digitado. */
  emptyLabel?: string;
  maxLength?: number;
  className?: string;
  disabled?: boolean;
}

/**
 * Dropdown com busca. A lista mostra o que já existe no catálogo; se o texto
 * digitado não estiver lá, aparece "Usar «...»" para criar o item na hora —
 * assim não é preciso escolher entre lista fechada e campo livre.
 */
export default function ComboboxBusca({
  value, onChange, options,
  placeholder = 'Selecionar...',
  searchPlaceholder = 'Buscar ou digitar...',
  emptyLabel = 'Digite para adicionar.',
  maxLength, className, disabled,
}: ComboboxBuscaProps) {
  const [aberto, setAberto] = useState(false);
  const [busca, setBusca] = useState('');

  const digitado = busca.trim();
  const podeCriar = digitado !== '' && !options.some((o) => o.toLowerCase() === digitado.toLowerCase());

  const escolher = (v: string) => {
    onChange(v);
    setBusca('');
    setAberto(false);
  };

  return (
    <Popover open={aberto} onOpenChange={(o) => { setAberto(o); if (!o) setBusca(''); }}>
      <PopoverTrigger asChild>
        <button
          type="button" role="combobox" aria-expanded={aberto} disabled={disabled}
          className={cn(
            'flex h-10 w-full items-center justify-between gap-2 rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background transition-colors hover:border-primary/40 focus:outline-none focus:ring-2 focus:ring-primary/30 disabled:cursor-not-allowed disabled:opacity-50',
            className,
          )}
        >
          <span className={cn('truncate text-left', !value && 'text-muted-foreground')}>{value || placeholder}</span>
          <ChevronsUpDown className="h-4 w-4 shrink-0 opacity-50" />
        </button>
      </PopoverTrigger>
      {/*
        pointer-events-auto: dentro de um Dialog o Radix põe pointer-events:none
        no body, e este popover vai para um portal FORA do dialog. Reafirmar aqui
        garante que o clique nas opções chegue.
      */}
      <PopoverContent align="start" className="pointer-events-auto w-[var(--radix-popover-trigger-width)] min-w-[260px] p-0">
        <Command>
          <CommandInput value={busca} onValueChange={setBusca} placeholder={searchPlaceholder} maxLength={maxLength} />
          <CommandList>
            <CommandEmpty>{emptyLabel}</CommandEmpty>
            {options.length > 0 && (
              <CommandGroup heading="Já cadastradas">
                {options.map((o) => (
                  <CommandItem key={o} value={o} onSelect={() => escolher(o)}>
                    <Check className={cn('mr-2 h-4 w-4 shrink-0', value === o ? 'opacity-100' : 'opacity-0')} />
                    <span className="truncate">{o}</span>
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
            {podeCriar && (
              <CommandGroup heading="Não está na lista?">
                {/* o valor carrega o texto buscado para o item nunca sumir no filtro */}
                <CommandItem value={`criar ${digitado}`} onSelect={() => escolher(digitado)}>
                  <Plus className="mr-2 h-4 w-4 shrink-0 text-primary" />
                  <span className="truncate">Usar “{digitado}”</span>
                </CommandItem>
              </CommandGroup>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
