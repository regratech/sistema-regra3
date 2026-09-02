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
import { filtroCmdk } from '@/lib/texto';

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

  /** Buffet em foco: o escolhido na lista, ou o próprio quando é "Meu buffet". */
  const buffetEscolhido =
    valor === TODOS
      ? null
      : buffets.find((b) => b.empresa_id === (valor === MEU ? empresaId : valor)) ?? null;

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
        {/*
          No celular sobra só o ícone. O nome do buffet ocupava metade da linha
          do cabeçalho e empurrava a busca para uma segunda faixa — e ele não
          se perde: quando o admin não está no próprio buffet, a lista ganha
          uma coluna "Buffet" com o nome em cada registro.
        */}
        <button
          title={`Buffet: ${rotulo}`}
          className="glass-input inline-flex h-10 min-w-0 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-medium text-foreground sm:gap-2 sm:px-3"
        >
          {/* Com um buffet escolhido, quem identifica é a FOTO dele — no
              celular o ícone genérico era igual para todos e não dizia nada. */}
          {valor === TODOS
            ? <Layers className="h-4 w-4 shrink-0 text-primary" />
            : buffetEscolhido
              ? avatar(buffetEscolhido, 'h-5 w-5')
              : <Building2 className="h-4 w-4 shrink-0 text-muted-foreground" />}
          <span className="hidden min-w-0 truncate text-left sm:inline sm:max-w-[160px]">{rotulo}</span>
          <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
        </button>
      </PopoverTrigger>

      <PopoverContent align="end" className="w-72 p-0">
        <Command filter={filtroCmdk}>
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
