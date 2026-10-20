// O seletor de pessoa no cabeçalho (19/10/2026, pedido da dona na Agenda:
// "tira isso aqui e coloca um desse no cabeçalho pra cada adm de buffet"). O
// mesmo desenho do seletor de buffet (BuffetPicker compacto): a bolinha com a
// inicial, o nome e a setinha, sem caixa; a lista com busca. Quem administra o
// buffet escolhe de quem é a agenda que está vendo: toda a equipe, a sua ou a
// de alguém.
import { useState } from 'react';
import { Check, ChevronDown, Users } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { filtroCmdk } from '@/lib/texto';
import { cn } from '@/lib/utils';

export interface OpcaoDePessoa {
  value: string;
  label: string;
  /**
   * Se a pessoa entra no sistema: a bolinha verde (tem acesso) ou vermelha (não
   * tem) no canto da inicial, no lugar do "(sem acesso)" escrito (pedido da dona,
   * 19/10/2026). Sem o campo (o "Meus"), não há bolinha.
   */
  acesso?: boolean;
}

const Inicial = ({ nome, acesso, className }: { nome: string; acesso?: boolean; className?: string }) => (
  <span className={cn('relative flex shrink-0 items-center justify-center rounded-full bg-primary/10 text-[10.5px] font-semibold text-primary', className)}>
    {(nome.trim() || '?').charAt(0).toUpperCase()}
    {acesso !== undefined && (
      // Verde a pedido da dona: o único verde da paleta é o do lucro, usado aqui só nesta bolinha.
      <span
        role="img"
        aria-label={acesso ? 'Com acesso ao sistema' : 'Sem acesso ao sistema'}
        title={acesso ? 'Com acesso ao sistema' : 'Sem acesso ao sistema'}
        className={cn('absolute -bottom-0.5 -right-0.5 h-2 w-2 rounded-full ring-2 ring-popover', acesso ? 'bg-lucro' : 'bg-destructive')}
      />
    )}
  </span>
);

export default function PessoaPicker({
  opcoes, valor, onChange, rotuloTodos = 'Toda a equipe', titulo = 'Pessoa',
}: {
  /** As pessoas (e o "Meus", quando vale), na ordem da lista. */
  opcoes: OpcaoDePessoa[];
  /** A escolhida; null = toda a equipe. */
  valor: string | null;
  onChange: (valor: string | null) => void;
  rotuloTodos?: string;
  /** Para o title e o leitor de tela ("Agenda de"). */
  titulo?: string;
}) {
  const [aberto, setAberto] = useState(false);
  const escolhida = valor ? opcoes.find((o) => o.value === valor) ?? null : null;
  const rotulo = escolhida?.label ?? rotuloTodos;
  const escolher = (v: string | null) => { onChange(v); setAberto(false); };

  return (
    <Popover open={aberto} onOpenChange={setAberto}>
      <PopoverTrigger asChild>
        <button
          type="button"
          title={`${titulo}: ${rotulo}`}
          aria-label={`${titulo}: ${rotulo}. Trocar`}
          className="inline-flex h-8 min-w-0 max-w-[220px] shrink items-center gap-1.5 rounded-md px-1.5 text-[13px] font-medium text-foreground transition-colors hover:bg-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
        >
          {escolhida ? <Inicial nome={escolhida.label} acesso={escolhida.acesso} className="h-5 w-5" /> : <Users className="h-4 w-4 shrink-0 text-muted-foreground" />}
          {/* No celular sobra só a bolinha, como no seletor de buffet. */}
          <span className="hidden min-w-0 truncate text-left sm:inline sm:max-w-[160px]">{rotulo}</span>
          <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-64 p-0">
        <Command filter={filtroCmdk}>
          <CommandInput placeholder="Buscar pessoa..." />
          <CommandList>
            <CommandEmpty>Ninguém encontrado.</CommandEmpty>
            <CommandGroup>
              <CommandItem value={rotuloTodos} onSelect={() => escolher(null)} className="gap-2">
                <Users className="h-4 w-4 shrink-0 text-muted-foreground" />
                <span className="min-w-0 flex-1 truncate">{rotuloTodos}</span>
                <Check className={cn('h-4 w-4 shrink-0 text-primary', valor ? 'opacity-0' : 'opacity-100')} />
              </CommandItem>
              {opcoes.map((o) => (
                <CommandItem key={o.value} value={`${o.label} ${o.value}`} onSelect={() => escolher(o.value)} className="gap-2">
                  <Inicial nome={o.label} acesso={o.acesso} className="h-5 w-5" />
                  <span className="min-w-0 flex-1 truncate">{o.label}</span>
                  <Check className={cn('h-4 w-4 shrink-0 text-primary', valor === o.value ? 'opacity-100' : 'opacity-0')} />
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
