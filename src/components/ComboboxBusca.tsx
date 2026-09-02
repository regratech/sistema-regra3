import * as React from 'react';
import { Check, ChevronDown, Plus } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';

/** Ação no topo do dropdown — "Gerenciar…", "Ver a lista completa". */
export interface AcaoCombobox {
  rotulo: string;
  icone?: React.ComponentType<{ className?: string }>;
  onSelecionar: () => void;
}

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
  /** Título do grupo com o que já existe. */
  rotuloLista?: string;
  /**
   * Rótulo do item que CRIA. Ele fica sempre visível: com algo digitado, cria
   * aquilo; sem nada, leva o cursor para o campo de busca. Antes ele só
   * aparecia depois de a pessoa digitar um nome que não estava na lista — ou
   * seja, só descobria que dava para criar quem já tinha adivinhado que dava.
   */
  rotuloNovo?: string;
  /**
   * Quem cuida do "criar". Recebe o que estava digitado (pode vir vazio).
   *
   * Sem ele o item cria direto quando há texto e, sem texto, só leva o cursor
   * ao campo — que da primeira vez parece que o clique não fez nada. Quem
   * passa `onNovo` decide o que abrir (um campo de nome, por exemplo) e o
   * comportamento fica o mesmo com ou sem texto.
   */
  onNovo?: (textoDigitado: string) => void;
  /**
   * Ações no topo da lista ("Gerenciar…"). Ficam DENTRO do dropdown porque é
   * ali que se descobre que a lista está errada ou incompleta; um botão longe,
   * na barra de ferramentas, não se acha na hora. Mesmo padrão do `Selecao`.
   */
  acoes?: AcaoCombobox[];
}

/**
 * Dropdown com busca. A lista mostra o que já existe no catálogo; se o texto
 * digitado não estiver lá, dá para criar o item na hora — assim não é preciso
 * escolher entre lista fechada e campo livre.
 */
export default function ComboboxBusca({
  value, onChange, options,
  placeholder = 'Selecionar...',
  searchPlaceholder = 'Buscar ou digitar...',
  emptyLabel = 'Digite para adicionar.',
  rotuloLista = 'Já cadastradas',
  rotuloNovo = 'Adicionar',
  onNovo,
  acoes,
  maxLength, className, disabled,
}: ComboboxBuscaProps) {
  const [aberto, setAberto] = React.useState(false);
  const [busca, setBusca] = React.useState('');
  const campo = React.useRef<HTMLInputElement>(null);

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
          <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
        </button>
      </PopoverTrigger>
      {/*
        pointer-events-auto: dentro de um Dialog o Radix põe pointer-events:none
        no body, e este popover vai para um portal FORA do dialog. Reafirmar aqui
        garante que o clique nas opções chegue.
      */}
      <PopoverContent align="start" className="pointer-events-auto w-[var(--radix-popover-trigger-width)] min-w-[260px] p-0">
        <Command>
          <CommandInput
            ref={campo}
            value={busca}
            onValueChange={setBusca}
            placeholder={searchPlaceholder}
            maxLength={maxLength}
          />
          <CommandList>
            {/* Criar e gerenciar ANTES da lista: é o que se procura quando a
                opção desejada não está lá, e no fim de uma lista longa isso
                fica escondido atrás da rolagem. */}
            <CommandGroup className="border-b border-border/70">
              <CommandItem
                // O valor carrega o texto buscado para o item nunca sumir no
                // filtro do cmdk enquanto a pessoa digita.
                value={`__novo__ ${digitado}`}
                onSelect={() => {
                  if (onNovo) { setAberto(false); onNovo(digitado); return; }
                  if (podeCriar) escolher(digitado);
                  // Sem nada digitado o item não cria coisa nenhuma: ele leva o
                  // cursor para o campo, que é onde o nome novo se escreve.
                  else campo.current?.focus();
                }}
                className="cursor-pointer gap-2 text-[13.5px] font-medium text-primary aria-selected:bg-primary/10"
              >
                <Plus className="h-4 w-4 shrink-0" />
                <span className="truncate">
                  {podeCriar ? <>{rotuloNovo}: “{digitado}”</> : rotuloNovo}
                </span>
                {!podeCriar && !onNovo && (
                  <span className="ml-auto shrink-0 text-[11.5px] font-normal text-muted-foreground">
                    digite o nome
                  </span>
                )}
              </CommandItem>

              {acoes?.map(({ rotulo, icone: Icone, onSelecionar }) => (
                <CommandItem
                  key={rotulo}
                  // O texto buscado entra no `value` para a ação NUNCA sumir no
                  // filtro: é justamente quando não se acha o que procura que
                  // se quer ir mexer na lista.
                  value={`${rotulo} ${digitado}`}
                  onSelect={() => { setAberto(false); onSelecionar(); }}
                  className="cursor-pointer gap-2 text-[13.5px] font-medium text-primary aria-selected:bg-primary/10"
                >
                  {Icone && <Icone className="h-4 w-4 shrink-0" />}
                  <span className="truncate">{rotulo}</span>
                </CommandItem>
              ))}
            </CommandGroup>

            <CommandEmpty>{emptyLabel}</CommandEmpty>

            {options.length > 0 && (
              <CommandGroup heading={rotuloLista}>
                {options.map((o) => (
                  <CommandItem key={o} value={o} onSelect={() => escolher(o)}>
                    <Check className={cn('mr-2 h-4 w-4 shrink-0', value === o ? 'opacity-100' : 'opacity-0')} />
                    <span className="truncate">{o}</span>
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
