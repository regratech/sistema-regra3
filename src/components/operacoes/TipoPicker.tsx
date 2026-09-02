// Seletor de TIPO de evento (Social, Corporativo, Encomenda…) com busca.
//
// Serve aos dois usos: filtro da lista de Operações (com "Todos os tipos") e
// escolha do tipo no formulário. Com muitos tipos, uma lista fechada cansa —
// por isso a busca. O admin ainda ganha "Novo tipo" no rodapé, para cadastrar
// sem sair da tela; o usuário comum só escolhe entre os que o admin deixou.
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Check, ChevronDown, Plus, Tag } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList,
} from '@/components/ui/command';
import { filtroCmdk } from '@/lib/texto';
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
  /**
   * Botão de ÍCONE (uso como filtro na barra): sem rótulo, e a bolinha vira o
   * ícone inteiro pintado com a cor do tipo escolhido. O nome volta no desktop.
   */
  compacto?: boolean;
  placeholder?: string;
  className?: string;
}

export default function TipoPicker({
  tipos, value, onChange, permiteTodos, podeCriar, compacto,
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
            title={compacto ? `Tipo de evento: ${rotulo}` : undefined}
            className={cn(
              // h-10 no modo filtro: a mesma altura da busca e dos seletores.
              'glass-input flex items-center gap-2 rounded-lg text-sm font-medium text-foreground transition-colors hover:border-primary/40 focus:outline-none focus:ring-2 focus:ring-primary/30',
              compacto
                ? 'h-10 shrink-0 justify-center px-2.5 sm:w-auto sm:justify-between sm:px-3'
                : 'w-full justify-between px-4 py-2.5',
              // Filtro ligado acende a borda com a COR DO TIPO (vem do `style`
              // abaixo). Nada de classe de borda aqui: uma utility com `!`
              // venceria o inline e todo tipo ficaria da mesma cor.
              compacto && atual && 'bg-primary/[0.04] ring-1 ring-primary/20',
              className,
            )}
            style={compacto && atual ? { borderColor: atual.color || COR_TIPO_PADRAO } : undefined}
          >
            <span className="flex min-w-0 items-center gap-2">
              {/* Compacto e com tipo escolhido: a bolinha cresce e é o único
                  sinal na barra — a cor identifica o filtro sem gastar texto. */}
              {atual ? (
                <span
                  className={cn('shrink-0 rounded-full', compacto ? 'h-4 w-4' : 'h-2.5 w-2.5')}
                  style={{ backgroundColor: atual.color || COR_TIPO_PADRAO }}
                />
              ) : compacto ? (
                <Tag className="h-4 w-4 shrink-0 text-muted-foreground" />
              ) : null}
              <span
                className={cn(
                  'truncate',
                  compacto && 'hidden sm:inline',
                  !atual && !permiteTodos && 'text-muted-foreground',
                )}
              >
                {rotulo}
              </span>
            </span>
            <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
          </button>
        </PopoverTrigger>
        {/* pointer-events-auto: dentro de um Dialog o Radix desliga os eventos
            do body e este popover vai para um portal fora dele. */}
        <PopoverContent align="start" className="pointer-events-auto w-[var(--radix-popover-trigger-width)] min-w-[220px] p-0">
          <Command filter={filtroCmdk}>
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
