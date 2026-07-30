import { useState } from 'react';
import { Popover, PopoverTrigger, PopoverContent } from '@/components/ui/popover';
import {
  Command, CommandInput, CommandList, CommandEmpty, CommandGroup, CommandItem,
} from '@/components/ui/command';
import { UserCircle2, ChevronsUpDown, Check, X } from 'lucide-react';
import { cn } from '@/lib/utils';

// Filtro por responsável (dono/admin) COM BUSCA.
// '' = Todos · SEM_RESPONSAVEL = ações ainda não distribuídas.
export const SEM_RESPONSAVEL = '__none__';

export function ResponsavelFilter({
  value, options, onChange,
}: {
  value: string;
  options: string[];
  onChange: (v: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const label = value === SEM_RESPONSAVEL
    ? 'Responsável: Nenhum'
    : value ? `Responsável: ${value}` : 'Responsável: Todos';
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="glass-input flex items-center gap-2 rounded-lg px-3 py-2.5 text-sm font-medium text-foreground"
        >
          <span className="max-w-[170px] truncate">{label}</span>
          <ChevronsUpDown className="h-4 w-4 shrink-0 opacity-50" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-56 p-0">
        <Command filter={(v, s) => (v.toLowerCase().includes(s.toLowerCase()) ? 1 : 0)}>
          <CommandInput placeholder="Buscar responsável..." />
          <CommandList>
            <CommandEmpty>Nenhum encontrado.</CommandEmpty>
            <CommandGroup>
              <CommandItem value="Todos" onSelect={() => { onChange(''); setOpen(false); }} className="cursor-pointer gap-2">
                <Check className={cn('h-4 w-4', !value ? 'text-primary opacity-100' : 'opacity-0')} /> Todos
              </CommandItem>
              <CommandItem value="Sem responsável (não distribuídas)" onSelect={() => { onChange(SEM_RESPONSAVEL); setOpen(false); }} className="cursor-pointer gap-2">
                <Check className={cn('h-4 w-4', value === SEM_RESPONSAVEL ? 'text-primary opacity-100' : 'opacity-0')} />
                <X className="h-4 w-4 text-muted-foreground" /> Sem responsável
              </CommandItem>
              {options.map((o) => (
                <CommandItem key={o} value={o} onSelect={() => { onChange(o); setOpen(false); }} className="cursor-pointer gap-2">
                  <Check className={cn('h-4 w-4', value === o ? 'text-primary opacity-100' : 'opacity-0')} />
                  <span className="min-w-0 flex-1 truncate">{o}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

// Seletor de responsável com BUSCA. Editável (combobox) ou somente leitura (selo).
export default function ResponsavelPicker({
  value, options, onChange, canEdit = true, className,
}: {
  value: string;
  options: string[];
  onChange: (name: string) => void;
  canEdit?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const opts = value && !options.includes(value) ? [value, ...options] : options;

  const avatar = (name: string) => (
    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/15 text-[10px] font-bold text-primary">
      {name.charAt(0).toUpperCase()}
    </span>
  );

  // Somente leitura: selo (ou "—" quando vazio).
  if (!canEdit) {
    return value ? (
      <span className={cn('inline-flex items-center gap-1.5 rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground', className)}>
        {avatar(value)} <span className="max-w-[120px] truncate">{value}</span>
      </span>
    ) : (
      <span className="text-xs text-muted-foreground">—</span>
    );
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          className={cn(
            'inline-flex max-w-full items-center gap-1.5 rounded-full border border-border bg-background/70 px-2 py-1 text-xs font-medium text-foreground transition-colors hover:bg-primary/5',
            className,
          )}
        >
          {value ? avatar(value) : <UserCircle2 className="h-4 w-4 shrink-0 text-muted-foreground" />}
          <span className={cn('max-w-[120px] truncate', !value && 'text-muted-foreground')}>{value || 'Atribuir'}</span>
          <ChevronsUpDown className="h-3.5 w-3.5 shrink-0 opacity-50" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-56 p-0">
        <Command filter={(v, s) => (v.toLowerCase().includes(s.toLowerCase()) ? 1 : 0)}>
          <CommandInput placeholder="Buscar responsável..." />
          <CommandList>
            <CommandEmpty>Nenhum encontrado.</CommandEmpty>
            <CommandGroup>
              <CommandItem value="Sem responsável" onSelect={() => { onChange(''); setOpen(false); }} className="gap-2 text-muted-foreground">
                <X className="h-4 w-4" /> Sem responsável
              </CommandItem>
              {opts.map((o) => (
                <CommandItem key={o} value={o} onSelect={() => { onChange(o); setOpen(false); }} className="cursor-pointer gap-2">
                  {avatar(o)}
                  <span className="min-w-0 flex-1 truncate">{o}</span>
                  {value === o && <Check className="h-4 w-4 shrink-0 text-primary" />}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
