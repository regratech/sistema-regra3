// Seletor de buffet do CRM (só aparece para o admin do Regra 3).
// Mesma linguagem visual do seletor de usuário de Ver Campanhas.
import { useState } from 'react';
import { Popover, PopoverTrigger, PopoverContent } from '@/components/ui/popover';
import {
  Command, CommandInput, CommandList, CommandEmpty, CommandGroup, CommandItem,
} from '@/components/ui/command';
import { Building2, ChevronDown, Layers, Check } from 'lucide-react';
import { cn } from '@/lib/utils';
import { MEU, TODOS, useEscopo } from '@/contexts/CrmEscopoContext';
import { useCrm } from '@/hooks/use-crm-empresa';
import type { Buffet } from '@/lib/crm';

export default function BuffetPicker() {
  const [open, setOpen] = useState(false);
  const { valor, setValor, buffets, isAdmin, nomeEscopo } = useEscopo();
  const { empresaId } = useCrm();

  if (!isAdmin) return null;

  // O próprio buffet do admin entra como "Meu buffet", sem duplicar na lista.
  const outros = buffets.filter((b) => b.empresa_id !== empresaId);
  const rotulo = nomeEscopo ?? 'Carregando…';

  const avatar = (b: Buffet, size: string) =>
    b.avatar_url ? (
      <img src={b.avatar_url} alt="" className={`${size} shrink-0 rounded-full object-cover`} />
    ) : (
      <span className={`${size} flex shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary`}>
        {(b.nome || b.email || '?').charAt(0).toUpperCase()}
      </span>
    );

  const item = (chave: string, conteudo: React.ReactNode, busca: string) => (
    <CommandItem
      key={chave}
      value={busca}
      onSelect={() => { setValor(chave); setOpen(false); }}
      className="cursor-pointer gap-2"
    >
      {conteudo}
      <Check className={cn('ml-auto h-4 w-4', valor === chave ? 'opacity-100 text-primary' : 'opacity-0')} />
    </CommandItem>
  );

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        {/* `min-w-0` + `truncate`: em tela estreita o rótulo encurta em vez de
            estourar a linha do cabeçalho. */}
        <button className="glass-input inline-flex min-w-0 items-center gap-1.5 rounded-lg px-2.5 py-2 text-[13px] font-medium text-foreground sm:gap-2 sm:px-3">
          {valor === TODOS
            ? <Layers className="h-4 w-4 shrink-0 text-primary" />
            : <Building2 className="h-4 w-4 shrink-0 text-muted-foreground" />}
          <span className="min-w-0 flex-1 truncate text-left sm:max-w-[160px] sm:flex-none">{rotulo}</span>
          <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
        </button>
      </PopoverTrigger>

      <PopoverContent align="end" className="w-72 p-0">
        <Command filter={(v, s) => (v.toLowerCase().includes(s.toLowerCase()) ? 1 : 0)}>
          <CommandInput placeholder="Buscar buffet..." />
          <CommandList>
            <CommandEmpty>Nenhum buffet encontrado.</CommandEmpty>
            <CommandGroup>
              {item(TODOS,
                <>
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/10">
                    <Layers className="h-4 w-4 text-primary" />
                  </span>
                  <span className="min-w-0 flex-1 truncate">Todos os buffets</span>
                </>,
                'todos os buffets')}
              {item(MEU,
                <>
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-muted">
                    <Building2 className="h-4 w-4 text-muted-foreground" />
                  </span>
                  <span className="min-w-0 flex-1 truncate">Meu buffet</span>
                </>,
                'meu buffet')}
            </CommandGroup>

            {outros.length > 0 && (
              <CommandGroup heading="Buffets dos usuários">
                {outros.map((b) =>
                  item(b.empresa_id,
                    <>
                      {avatar(b, 'h-7 w-7')}
                      <span className="min-w-0 flex-1 truncate">{b.nome}</span>
                    </>,
                    `${b.nome} ${b.email ?? ''}`)
                )}
              </CommandGroup>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
