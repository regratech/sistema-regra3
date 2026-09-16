// Seletor de grupo de acesso com busca.
//
// Substitui o <select> nativo na lista de usuários: com muitos grupos, rolar
// uma lista fechada é ruim. Além da busca, oferece "criar novo grupo" ali
// mesmo — o admin classifica um cliente novo sem sair da tela.
import { useState } from 'react';
import { Check, ChevronDown, Plus } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList,
} from '@/components/ui/command';
import type { GrupoAcesso } from '@/lib/permissoes';

interface Props {
  grupos: GrupoAcesso[];
  /** id do grupo escolhido */
  value: string;
  onChange: (groupId: string) => void;
  /** Quando informado, mostra a opção de criar um grupo novo no rodapé. */
  onCriarNovo?: () => void;
  className?: string;
  placeholder?: string;
  disabled?: boolean;
  /**
   * Mostra no topo uma opção que TIRA o grupo (onChange('')), com este rótulo.
   * A tabela de ofertas precisa dela: sem, uma oferta ligada a grupo por engano
   * não tinha como voltar a não dar grupo nenhum por ali.
   */
  rotuloSemGrupo?: string;
  /** Rótulo acessível do botão, quando o placeholder não diz o que se escolhe. */
  ariaLabel?: string;
}

export default function GrupoPicker({
  grupos, value, onChange, onCriarNovo, className,
  placeholder = 'Escolha o grupo…', disabled, rotuloSemGrupo, ariaLabel,
}: Props) {
  const [aberto, setAberto] = useState(false);
  const atual = grupos.find((g) => g.id === value) ?? null;

  const escolher = (id: string) => {
    onChange(id);
    setAberto(false);
  };

  return (
    <Popover open={aberto} onOpenChange={setAberto}>
      <PopoverTrigger asChild>
        <button
          type="button" role="combobox" aria-expanded={aberto} disabled={disabled} aria-label={ariaLabel}
          className={cn(
            'glass-input flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-[12.5px] font-medium text-foreground transition-colors hover:border-primary/40 focus:outline-none focus:ring-2 focus:ring-primary/30 disabled:cursor-not-allowed disabled:opacity-50',
            className,
          )}
        >
          <span className={cn('truncate text-left', !atual && 'text-muted-foreground')}>
            {atual?.name ?? placeholder}
          </span>
          <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
        </button>
      </PopoverTrigger>
      {/*
        pointer-events-auto: dentro de um Dialog o Radix põe pointer-events:none
        no body, e este popover vai para um portal FORA do dialog. Reafirmar aqui
        garante que o clique nas opções chegue.
      */}
      <PopoverContent align="start" className="pointer-events-auto w-[var(--radix-popover-trigger-width)] min-w-[240px] p-0">
        <Command>
          <CommandInput placeholder="Buscar grupo…" />
          <CommandList>
            <CommandEmpty>Nenhum grupo com esse nome.</CommandEmpty>
            <CommandGroup>
              {rotuloSemGrupo && (
                <CommandItem value={rotuloSemGrupo} onSelect={() => escolher('')}>
                  <Check className={cn('mr-2 h-4 w-4 shrink-0', !value ? 'opacity-100' : 'opacity-0')} />
                  <span className="truncate text-muted-foreground">{rotuloSemGrupo}</span>
                </CommandItem>
              )}
              {grupos.map((g) => (
                <CommandItem key={g.id} value={g.name} onSelect={() => escolher(g.id)}>
                  <Check className={cn('mr-2 h-4 w-4 shrink-0', value === g.id ? 'opacity-100' : 'opacity-0')} />
                  <span className="truncate">{g.name}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
          {/* Fora da CommandList de propósito: dentro dela o filtro da busca
              esconderia justo a opção que a pessoa quer quando não achou nada. */}
          {onCriarNovo && (
            <div className="border-t border-border p-1">
              <button
                type="button"
                onClick={() => { setAberto(false); onCriarNovo(); }}
                className="flex w-full items-center rounded-sm px-2 py-1.5 text-sm text-foreground transition-colors hover:bg-accent"
              >
                <Plus className="mr-2 h-4 w-4 shrink-0 text-primary" />
                <span className="truncate">Criar novo grupo…</span>
              </button>
            </div>
          )}
        </Command>
      </PopoverContent>
    </Popover>
  );
}
