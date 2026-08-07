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

// Carga de trabalho: usada para o "semáforo" ao lado de cada nome.
export type Workload = Record<string, { abertas: number; concluidas: number }>;

// verde = tem ação pendente/iniciada · cinza = só concluídas · vermelho = nada atribuído
function semaforo(nome: string, workload?: Workload) {
  const w = workload?.[nome];
  if (w && w.abertas > 0) {
    return { cor: 'hsl(142 45% 42%)', titulo: `${w.abertas} ação(ões) em aberto` };
  }
  if (w && w.concluidas > 0) {
    return { cor: 'hsl(var(--muted-foreground))', titulo: `Tudo concluído (${w.concluidas})` };
  }
  return { cor: 'hsl(0 72% 51%)', titulo: 'Sem nenhuma responsabilidade' };
}

// Seletor de responsável com BUSCA. Editável (combobox) ou somente leitura (selo).
export default function ResponsavelPicker({
  value, options, onChange, canEdit = true, className, workload,
}: {
  value: string;
  options: string[];
  onChange: (name: string) => void;
  canEdit?: boolean;
  className?: string;
  workload?: Workload;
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
      {/* pointer-events-auto: dentro de um Dialog (form de operação) o Radix
          põe pointer-events:none no body e este popover vai para um portal
          fora do dialog — sem isto o clique nas opções não chega. */}
      <PopoverContent align="start" className="pointer-events-auto w-56 p-0">
        <Command filter={(v, s) => (v.toLowerCase().includes(s.toLowerCase()) ? 1 : 0)}>
          <CommandInput placeholder="Buscar responsável..." />
          <CommandList>
            <CommandEmpty>Nenhum encontrado.</CommandEmpty>
            <CommandGroup>
              <CommandItem value="Sem responsável" onSelect={() => { onChange(''); setOpen(false); }} className="gap-2 text-muted-foreground">
                <X className="h-4 w-4" /> Sem responsável
              </CommandItem>
              {opts.map((o) => {
                const s = semaforo(o, workload);
                const w = workload?.[o];
                return (
                  <CommandItem key={o} value={o} onSelect={() => { onChange(o); setOpen(false); }} className="cursor-pointer gap-2">
                    <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: s.cor }} title={s.titulo} />
                    {avatar(o)}
                    <span className="min-w-0 flex-1 truncate">{o}</span>
                    {w && w.abertas > 0 && (
                      <span className="shrink-0 text-[10px] font-semibold text-muted-foreground">{w.abertas}</span>
                    )}
                    {value === o && <Check className="h-4 w-4 shrink-0 text-primary" />}
                  </CommandItem>
                );
              })}
            </CommandGroup>
          </CommandList>
          {workload && (
            <div className="flex items-center gap-3 border-t border-border px-3 py-2 text-[10px] text-muted-foreground">
              <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full" style={{ backgroundColor: 'hsl(142 45% 42%)' }} /> tem tarefa</span>
              <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full" style={{ backgroundColor: 'hsl(var(--muted-foreground))' }} /> concluiu</span>
              <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full" style={{ backgroundColor: 'hsl(0 72% 51%)' }} /> livre</span>
            </div>
          )}
        </Command>
      </PopoverContent>
    </Popover>
  );
}
