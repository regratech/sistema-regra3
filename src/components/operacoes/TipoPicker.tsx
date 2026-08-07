// Seletor de TIPO de evento (Social, Corporativo, Encomenda…) com busca.
//
// Serve aos dois usos: filtro da lista de Operações (com "Todos os tipos") e
// escolha do tipo no formulário. Com muitos tipos, uma lista fechada cansa —
// por isso a busca. O admin ainda ganha "Novo tipo" no rodapé, para cadastrar
// sem sair da tela; o usuário comum só escolhe entre os que o admin deixou.
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Check, ChevronsUpDown, Plus } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList,
} from '@/components/ui/command';
import InputDialog from '@/components/InputDialog';
import { addTipo, COR_TIPO_PADRAO, type OperacaoTipo } from '@/lib/operacoes-store';

interface Props {
  tipos: OperacaoTipo[];
  /** key do tipo; '' = "Todos os tipos" quando `permiteTodos`. */
  value: string;
  onChange: (key: string) => void;
  /** Mostra a opção "Todos os tipos" (uso como filtro). */
  permiteTodos?: boolean;
  /** Admin: libera cadastrar um tipo novo pelo próprio seletor. */
  podeCriar?: boolean;
  placeholder?: string;
  className?: string;
}

export default function TipoPicker({
  tipos, value, onChange, permiteTodos, podeCriar,
  placeholder = 'Escolha o tipo…', className,
}: Props) {
  const [aberto, setAberto] = useState(false);
  const [criando, setCriando] = useState(false);
  const qc = useQueryClient();

  const atual = tipos.find((t) => t.key === value) ?? null;
  const rotulo = atual?.label ?? (permiteTodos && !value ? 'Todos os tipos' : placeholder);

  const escolher = (key: string) => {
    onChange(key);
    setAberto(false);
  };

  const criar = async (nome: string) => {
    try {
      const novo = await addTipo(nome);
      await qc.invalidateQueries({ queryKey: ['operacao-tipos'] });
      qc.invalidateQueries({ queryKey: ['operacao-tipos-ativos'] });
      toast.success(`Tipo "${novo.label}" criado`);
      onChange(novo.key);
    } catch (e) {
      toast.error((e as Error).message || 'Erro ao criar o tipo');
    }
  };

  return (
    <>
      <Popover open={aberto} onOpenChange={setAberto}>
        <PopoverTrigger asChild>
          <button
            type="button" role="combobox" aria-expanded={aberto}
            className={cn(
              'glass-input flex w-full items-center justify-between gap-2 rounded-lg px-4 py-2.5 text-sm font-medium text-foreground transition-colors hover:border-primary/40 focus:outline-none focus:ring-2 focus:ring-primary/30',
              className,
            )}
          >
            <span className="flex min-w-0 items-center gap-2">
              {atual && (
                <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: atual.color || COR_TIPO_PADRAO }} />
              )}
              <span className={cn('truncate', !atual && !permiteTodos && 'text-muted-foreground')}>{rotulo}</span>
            </span>
            <ChevronsUpDown className="h-4 w-4 shrink-0 opacity-50" />
          </button>
        </PopoverTrigger>
        {/* pointer-events-auto: dentro de um Dialog o Radix desliga os eventos
            do body e este popover vai para um portal fora dele. */}
        <PopoverContent align="start" className="pointer-events-auto w-[var(--radix-popover-trigger-width)] min-w-[220px] p-0">
          <Command>
            <CommandInput placeholder="Buscar tipo…" />
            <CommandList>
              <CommandEmpty>Nenhum tipo com esse nome.</CommandEmpty>
              <CommandGroup>
                {permiteTodos && (
                  <CommandItem value="Todos os tipos" onSelect={() => escolher('')}>
                    <Check className={cn('mr-2 h-4 w-4 shrink-0', !value ? 'opacity-100' : 'opacity-0')} />
                    Todos os tipos
                  </CommandItem>
                )}
                {tipos.map((t) => (
                  <CommandItem key={t.key} value={t.label} onSelect={() => escolher(t.key)}>
                    <Check className={cn('mr-2 h-4 w-4 shrink-0', value === t.key ? 'opacity-100' : 'opacity-0')} />
                    <span className="mr-2 h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: t.color || COR_TIPO_PADRAO }} />
                    <span className="truncate">{t.label}</span>
                  </CommandItem>
                ))}
              </CommandGroup>
            </CommandList>
            {/* Fora da lista filtrável: a busca sem resultado esconderia justo
                a opção que a pessoa quer nesse momento. */}
            {podeCriar && (
              <div className="border-t border-border p-1">
                <button
                  type="button"
                  onClick={() => { setAberto(false); setCriando(true); }}
                  className="flex w-full items-center rounded-sm px-2 py-1.5 text-sm text-foreground transition-colors hover:bg-accent"
                >
                  <Plus className="mr-2 h-4 w-4 shrink-0 text-primary" />
                  <span className="truncate">Novo tipo de evento…</span>
                </button>
              </div>
            )}
          </Command>
        </PopoverContent>
      </Popover>

      <InputDialog
        open={criando}
        onOpenChange={setCriando}
        title="Novo tipo de evento"
        placeholder="Ex.: Formatura"
        onConfirm={criar}
      />
    </>
  );
}
