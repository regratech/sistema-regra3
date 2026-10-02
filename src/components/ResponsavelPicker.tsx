import { useState } from 'react';
import { Popover, PopoverTrigger, PopoverContent } from '@/components/ui/popover';
import {
  Command, CommandInput, CommandList, CommandEmpty, CommandGroup, CommandItem,
} from '@/components/ui/command';
import { UserCircle2, ChevronDown, Check, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { filtroCmdk } from '@/lib/texto';

// Filtro por responsável (dono/admin) COM BUSCA.
// '' = Todos · SEM_RESPONSAVEL = ações ainda não distribuídas.
export const SEM_RESPONSAVEL = '__none__';

// Carga de trabalho: usada para o "semáforo" ao lado de cada nome.
export type Workload = Record<string, { abertas: number; concluidas: number }>;

/**
 * Bolinha ao lado do nome: VERDE quando a pessoa tem alguma coisa para fazer,
 * CINZA quando não tem (nada atribuído ou tudo concluído). É o que responde
 * "para quem eu ainda posso passar trabalho?" sem abrir a fila de cada um.
 */
function semaforo(nome: string, workload?: Workload) {
  const w = workload?.[nome];
  if (w && w.abertas > 0) {
    return { cor: 'hsl(142 45% 42%)', titulo: `${w.abertas} ação(ões) em aberto` };
  }
  if (w && w.concluidas > 0) {
    return { cor: 'hsl(var(--muted-foreground))', titulo: `Tudo concluído (${w.concluidas})` };
  }
  return { cor: 'hsl(var(--muted-foreground))', titulo: 'Sem nada atribuído' };
}

/** Primeiro nome — é o que cabe no cartão estreito do mini kanban. */
const primeiroNome = (nome: string) => nome.trim().split(/\s+/)[0] || nome;

/** Iniciais do nome — aparecem no lugar do ícone quando há alguém escolhido. */
const iniciais = (nome: string) =>
  nome.trim().split(/\s+/).slice(0, 2).map((p) => p.charAt(0).toUpperCase()).join('') || '?';

export function ResponsavelFilter({
  value, options, onChange, className, compacto = false, workload,
}: {
  value: string;
  options: string[];
  onChange: (v: string) => void;
  className?: string;
  /** Botão de ÍCONE no celular, como os outros filtros da barra. */
  compacto?: boolean;
  /** Liga a bolinha de carga ao lado de cada nome. */
  workload?: Workload;
}) {
  const [open, setOpen] = useState(false);
  // Sem o prefixo "Responsável:" — em tela estreita ele comia o espaço do que
  // interessa (o nome). O que o filtro faz fica no title e na própria lista.
  const label = value === SEM_RESPONSAVEL ? 'Sem responsável' : value || 'Todos';
  const ligado = !!value;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          title={ligado ? `Responsável: ${label}` : 'Filtrar por responsável'}
          className={cn(
            'glass-input flex h-10 min-w-0 items-center gap-2 rounded-lg text-sm font-medium text-foreground transition-colors',
            'focus:outline-none focus:ring-2 focus:ring-primary/30',
            compacto
              ? 'shrink-0 justify-center px-2.5 sm:justify-between sm:px-3'
              : 'justify-between px-4',
            // Filtro ligado acende a borda — mesmo sinal dos outros.
            ligado && '!border-primary/70 bg-primary/[0.04] ring-1 ring-primary/20',
            className,
          )}
        >
          {compacto && (
            // Com alguém escolhido, as INICIAIS no lugar do ícone: o filtro
            // passa a dizer de quem é a fila sem gastar o nome inteiro.
            value && value !== SEM_RESPONSAVEL ? (
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/15 text-[10px] font-bold text-primary">
                {iniciais(value)}
              </span>
            ) : value === SEM_RESPONSAVEL ? (
              <X className="h-4 w-4 shrink-0 text-primary" />
            ) : (
              <UserCircle2 className="h-4 w-4 shrink-0 text-muted-foreground" />
            )
          )}
          <span className={cn('truncate', compacto && 'hidden sm:inline')}>{label}</span>
          <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-56 p-0">
        <Command filter={filtroCmdk}>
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
              {options.map((o) => {
                const s = semaforo(o, workload);
                return (
                  <CommandItem key={o} value={o} onSelect={() => { onChange(o); setOpen(false); }} className="cursor-pointer gap-2">
                    <Check className={cn('h-4 w-4', value === o ? 'text-primary opacity-100' : 'opacity-0')} />
                    {workload && (
                      <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: s.cor }} title={s.titulo} />
                    )}
                    <span className="min-w-0 flex-1 truncate">{o}</span>
                  </CommandItem>
                );
              })}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

/** Pessoa do buffet, quando o seletor trabalha por vínculo em vez de nome. */
export type Pessoa = { id: string; nome: string };

/**
 * Seletor de responsável com BUSCA. Editável (combobox) ou somente leitura.
 *
 * Trabalha de dois jeitos:
 *
 * - **por nome** (`options`): o que o módulo de Campanhas usa, onde o
 *   responsável ainda é texto livre casado com a equipe.
 * - **por vínculo** (`pessoas`): `value` e `onChange` trafegam o ID da pessoa
 *   (public.usuario). É o modo de Operações — nome igual entre dois membros
 *   deixa de ser ambiguidade, e a permissão passa a comparar id, não string.
 *
 * Passe um OU outro. Com `pessoas`, `options` é ignorado.
 */
export default function ResponsavelPicker({
  value, options = [], pessoas, onChange, canEdit = true, className, workload, mini = false, nomeAtual,
}: {
  value: string;
  options?: string[];
  pessoas?: Pessoa[];
  onChange: (valor: string) => void;
  canEdit?: boolean;
  className?: string;
  workload?: Workload;
  /** Cartão estreito (mini kanban do celular): só a inicial, sem o nome. */
  mini?: boolean;
  /**
   * Por vínculo: o nome que o registro já traz de `value` (a operação e a ação
   * leem o nome pelo vínculo). Vale quando a pessoa não está em `pessoas`, que
   * só tem quem entra no sistema: quem saiu da equipe ou ficou sem login. Sem
   * ele o campo mostrava "Atribuir" num registro que tem responsável
   * (29/09/2026).
   */
  nomeAtual?: string | null;
}) {
  const [open, setOpen] = useState(false);

  // No modo por vínculo, a lista e o rótulo saem das pessoas; o resto do
  // componente continua raciocinando em nomes.
  const porVinculo = !!pessoas;
  const nomePorId = new Map((pessoas ?? []).map((p) => [p.id, p.nome]));
  const idPorNome = new Map((pessoas ?? []).map((p) => [p.nome, p.id]));
  // Quem está fora da lista aparece com "(sem acesso)": não é oferecido a
  // mais ninguém e a marca não deixa o nome dele se confundir com o de um
  // homônimo da lista. Escolher de novo mantém o vínculo.
  const foraDaLista = porVinculo && !!value && !nomePorId.has(value) && !!nomeAtual?.trim();
  const rotuloDeFora = foraDaLista ? `${nomeAtual!.trim()} (sem acesso)` : '';
  const emitir = (nome: string) => onChange(porVinculo
    ? (foraDaLista && nome === rotuloDeFora ? value : (idPorNome.get(nome) ?? ''))
    : nome);

  const listaDeNomes = porVinculo ? (pessoas ?? []).map((p) => p.nome) : options;
  const rotulo = porVinculo ? (nomePorId.get(value) ?? rotuloDeFora) : value;

  const opts = rotulo && !listaDeNomes.includes(rotulo) ? [rotulo, ...listaDeNomes] : listaDeNomes;

  const avatar = (name: string) => (
    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/15 text-[10px] font-bold text-primary">
      {name.charAt(0).toUpperCase()}
    </span>
  );

  // Somente leitura: selo (ou "—" quando vazio).
  if (!canEdit) {
    return rotulo ? (
      <span className={cn('inline-flex items-center gap-1.5 rounded-md bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground', mini && 'gap-1 px-1 sm:gap-1.5 sm:px-2', className)}>
        {avatar(rotulo)}{' '}
        <span className="max-w-[120px] truncate">
          {mini ? (
            <>
              <span className="sm:hidden">{primeiroNome(rotulo)}</span>
              <span className="hidden sm:inline">{rotulo}</span>
            </>
          ) : rotulo}
        </span>
      </span>
    ) : (
      <span className="text-xs text-muted-foreground">Sem responsável</span>
    );
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          className={cn(
            'inline-flex max-w-full items-center gap-1.5 rounded-md border border-border bg-background/70 text-xs font-medium text-foreground transition-colors hover:bg-primary/5',
            // No mini kanban do celular o cartão tem ~150px: cabe a inicial e
            // o PRIMEIRO NOME. O nome inteiro e a seta voltam no `sm:`.
            mini ? 'gap-1 px-1 py-0.5 sm:gap-1.5 sm:px-2 sm:py-1' : 'px-2 py-1',
            className,
          )}
        >
          {rotulo ? avatar(rotulo) : <UserCircle2 className="h-4 w-4 shrink-0 text-muted-foreground" />}
          <span className={cn('max-w-[120px] truncate', !rotulo && 'text-muted-foreground')}>
            {mini ? (
              <>
                <span className="sm:hidden">{rotulo ? primeiroNome(rotulo) : 'Atribuir'}</span>
                <span className="hidden sm:inline">{rotulo || 'Atribuir'}</span>
              </>
            ) : (rotulo || 'Atribuir')}
          </span>
          <ChevronDown className={cn('h-3.5 w-3.5 shrink-0 text-muted-foreground', mini && 'hidden sm:block')} />
        </button>
      </PopoverTrigger>
      {/* pointer-events-auto: dentro de um Dialog (form de operação) o Radix
          põe pointer-events:none no body e este popover vai para um portal
          fora do dialog — sem isto o clique nas opções não chega. */}
      <PopoverContent align="start" className="pointer-events-auto w-56 p-0">
        <Command filter={filtroCmdk}>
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
                  <CommandItem key={o} value={o} onSelect={() => { emitir(o); setOpen(false); }} className="cursor-pointer gap-2">
                    <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: s.cor }} title={s.titulo} />
                    {avatar(o)}
                    <span className="min-w-0 flex-1 truncate">{o}</span>
                    {w && w.abertas > 0 && (
                      <span className="shrink-0 text-[10px] font-semibold text-muted-foreground">{w.abertas}</span>
                    )}
                    {rotulo === o && <Check className="h-4 w-4 shrink-0 text-primary" />}
                  </CommandItem>
                );
              })}
            </CommandGroup>
          </CommandList>
          {/* Duas cores só: verde tem trabalho, cinza não tem. "Livre" e
              "concluiu" eram estados diferentes na legenda mas a mesma coisa
              na prática — quem lê quer saber para quem dá para passar tarefa. */}
          {workload && (
            <div className="flex items-center gap-3 border-t border-border px-3 py-2 text-[10px] text-muted-foreground">
              <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full" style={{ backgroundColor: 'hsl(142 45% 42%)' }} /> Tem tarefa</span>
              <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full" style={{ backgroundColor: 'hsl(var(--muted-foreground))' }} /> Sem tarefa</span>
            </div>
          )}
        </Command>
      </PopoverContent>
    </Popover>
  );
}
