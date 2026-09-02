import { useState } from 'react';
import { OwnerProfile } from '@/lib/supabase-store';
import { Popover, PopoverTrigger, PopoverContent } from '@/components/ui/popover';
import {
  Command, CommandInput, CommandList, CommandEmpty, CommandGroup, CommandItem,
} from '@/components/ui/command';
import { Users, ChevronDown } from 'lucide-react';
import { filtroCmdk } from '@/lib/texto';

// Seletor de usuário (admin): combobox com busca por nome/e-mail e foto.
export default function AdminUserPicker({
  owners, value, onChange,
}: {
  owners: OwnerProfile[];
  value: string | null;
  onChange: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const selected = owners.find((o) => o.user_id === value) ?? null;

  const avatar = (o: OwnerProfile, size: string) =>
    o.avatar_url ? (
      <img src={o.avatar_url} alt="" className={`${size} shrink-0 rounded-full object-cover`} />
    ) : (
      <span className={`${size} flex shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary`}>
        {(o.name || o.email || '?').charAt(0).toUpperCase()}
      </span>
    );

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        {/* No celular sobra o avatar: o nome ocupava metade da barra e empurrava
            busca e filtros para linhas extras. Mesmo padrão do seletor de
            buffet do CRM — o nome volta a partir de `sm`. */}
        <button
          title={selected ? `Usuário: ${selected.name || selected.email}` : 'Selecionar usuário'}
          className="glass-input inline-flex h-10 shrink-0 items-center gap-2 rounded-lg px-2.5 text-sm font-medium text-foreground sm:px-3"
        >
          {selected ? (
            <>
              {avatar(selected, 'h-6 w-6')}
              <span className="hidden max-w-[150px] truncate sm:inline">{selected.name || selected.email}</span>
            </>
          ) : (
            <>
              <Users className="h-4 w-4 shrink-0 text-muted-foreground" />
              <span className="hidden sm:inline">Selecionar usuário</span>
            </>
          )}
          <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 p-0">
        <Command filter={filtroCmdk}>
          <CommandInput placeholder="Buscar por nome ou e-mail..." />
          <CommandList>
            <CommandEmpty>Nenhum usuário encontrado.</CommandEmpty>
            <CommandGroup>
              {owners.map((o) => (
                <CommandItem
                  key={o.user_id}
                  value={`${o.name ?? ''} ${o.email ?? ''}`}
                  onSelect={() => { onChange(o.user_id); setOpen(false); }}
                  className="cursor-pointer gap-2"
                >
                  {avatar(o, 'h-7 w-7')}
                  <span className="min-w-0 flex-1 truncate">{o.name || o.email}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
