// Quem da equipe trabalha neste evento.
//
// Pedido do dono em 23/09/2026: "coloca opção para ele selecionar a equipe que
// vai trabalhar nesse evento, pode ser colocado em qualquer fase do funil".
// Daí o campo viver na aba Interno do negócio, sem olhar etapa nenhuma: dá
// para montar a escala já no primeiro contato e ir trocando até a véspera.
//
// A lista mostra as pessoas ATIVAS do cadastro. Quem está inativo só aparece
// se já estiver escalado: sumir da lista deixaria a pessoa presa no evento,
// sem jeito de tirar.
import { useMemo, useState } from 'react';
import { Check, ChevronDown, Plus, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList,
} from '@/components/ui/command';
import { filtrarEquipe, formatBRL, nomeInteiro, type PessoaEquipe } from '@/lib/crm';

export default function EscalaDoEvento({
  pessoas, valor, onChange, desabilitado = false,
}: {
  /** Cadastro inteiro da equipe do buffet. */
  pessoas: PessoaEquipe[];
  /** Ids das pessoas escaladas. */
  valor: string[];
  onChange: (ids: string[]) => void;
  desabilitado?: boolean;
}) {
  const [aberto, setAberto] = useState(false);
  const [busca, setBusca] = useState('');

  const escalados = useMemo(
    () => valor.map((id) => pessoas.find((p) => p.id === id)).filter(Boolean) as PessoaEquipe[],
    [valor, pessoas],
  );

  // Ativos mais quem já está escalado (mesmo inativo), para o desmarcar existir.
  const oferecidas = useMemo(
    () => pessoas.filter((p) => p.ativo || valor.includes(p.id)),
    [pessoas, valor],
  );
  // Mesma busca da aba Equipe: nome, e-mail, função ou dígitos do telefone.
  const visiveis = useMemo(() => filtrarEquipe(oferecidas, { busca }), [oferecidas, busca]);

  const alternar = (id: string) =>
    onChange(valor.includes(id) ? valor.filter((v) => v !== id) : [...valor, id]);

  // Só soma quem tem diária cadastrada, e o texto diz isso: senão o total
  // parecia o custo do evento inteiro.
  const comDiaria = escalados.filter((p) => p.diaria);
  const soma = comDiaria.reduce((t, p) => t + Number(p.diaria ?? 0), 0);

  return (
    <div className="space-y-2">
      <Popover open={aberto} onOpenChange={setAberto}>
        <PopoverTrigger asChild disabled={desabilitado}>
          <button
            type="button"
            aria-label="Escolher quem trabalha no evento"
            className={cn(
              'glass-input flex h-10 w-full items-center justify-between gap-2 rounded-lg px-3',
              'text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30',
              desabilitado && 'cursor-not-allowed opacity-60',
            )}
          >
            <span className="flex items-center gap-2 truncate">
              <Plus className="h-4 w-4 shrink-0 text-muted-foreground" />
              {escalados.length ? `${escalados.length} na escala` : 'Escolher quem trabalha'}
            </span>
            <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
          </button>
        </PopoverTrigger>
        <PopoverContent className="w-[var(--radix-popover-trigger-width)] p-0" align="start">
          <Command shouldFilter={false}>
            <CommandInput placeholder="Buscar por nome, função ou telefone…" value={busca} onValueChange={setBusca} />
            <CommandList>
              <CommandEmpty>
                {pessoas.length
                  ? 'Ninguém encontrado.'
                  : 'Nenhuma pessoa cadastrada ainda. O cadastro fica em CRM, Equipe.'}
              </CommandEmpty>
              <CommandGroup>
                {visiveis.map((p) => {
                  const marcado = valor.includes(p.id);
                  return (
                    <CommandItem
                      key={p.id}
                      value={p.id}
                      // O menu fica aberto: montar escala é marcar vários de uma vez.
                      onSelect={() => alternar(p.id)}
                      className="gap-2"
                    >
                      <Check className={cn('h-4 w-4 shrink-0', marcado ? 'opacity-100' : 'opacity-0')} />
                      <span className="min-w-0 flex-1 truncate">
                        {nomeInteiro(p)}
                        {(p.funcoes ?? []).length > 0 && (
                          <span className="text-muted-foreground"> · {(p.funcoes ?? []).join(', ')}</span>
                        )}
                        {!p.ativo && <span className="text-muted-foreground"> · inativo</span>}
                      </span>
                      {!!p.diaria && (
                        <span className="shrink-0 text-[12.5px] text-muted-foreground">
                          {formatBRL(Number(p.diaria))}
                        </span>
                      )}
                    </CommandItem>
                  );
                })}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>

      {escalados.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {escalados.map((p) => (
            <span
              key={p.id}
              className="inline-flex items-center gap-1 rounded-full border border-border bg-muted/40 py-1 pl-2.5 pr-1 text-[12.5px] text-foreground"
            >
              {nomeInteiro(p)}
              {!desabilitado && (
                <button
                  type="button"
                  onClick={() => alternar(p.id)}
                  aria-label={`Tirar ${nomeInteiro(p)} da escala`}
                  className="rounded-full p-0.5 text-muted-foreground transition-colors hover:bg-background hover:text-foreground"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </span>
          ))}
        </div>
      )}

      {comDiaria.length > 0 && (
        <p className="text-[12.5px] text-muted-foreground">
          {comDiaria.length === escalados.length
            ? `Diárias somam ${formatBRL(soma)}.`
            : `Diárias de ${comDiaria.length} de ${escalados.length} somam ${formatBRL(soma)}.`}
          {' '}Não entra sozinho no Staff acima.
        </p>
      )}
    </div>
  );
}
