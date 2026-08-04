// Peças de formulário reutilizadas pelas telas do CRM.
import React from 'react';
import { Check, ChevronsUpDown, Loader2, Plus, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { buscarCep, type EnderecoCep } from '@/lib/cep';
import { mascaraCep, soDigitos } from '@/lib/crm';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList,
} from '@/components/ui/command';

export function Campo({
  label, children, className, dica,
}: {
  label: string;
  children: React.ReactNode;
  className?: string;
  dica?: string;
}) {
  return (
    <label className={cn('flex flex-col gap-1', className)}>
      <span className="text-[12.5px] font-medium text-muted-foreground">{label}</span>
      {children}
      {dica && <span className="text-[11.5px] text-muted-foreground/80">{dica}</span>}
    </label>
  );
}

export const inputCls =
  'glass-input w-full rounded-lg px-3 py-2 text-[13.5px] text-foreground ' +
  'placeholder:text-muted-foreground/60 focus:outline-none focus:ring-2 focus:ring-primary/30';

export const Texto = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  (props, ref) => <input {...props} ref={ref} className={cn(inputCls, props.className)} />
);
Texto.displayName = 'Texto';

export function AreaTexto(props: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...props} className={cn(inputCls, 'min-h-[68px] resize-y', props.className)} />;
}

/**
 * Dropdown com busca. Mesma API do `<select>` que existia aqui antes, para os
 * pontos de uso não precisarem mudar: value/onChange trabalham com o `value`
 * da opção, e `vazio` (quando passado) vira a opção de limpar a escolha.
 */
export function Selecao({
  value, onChange, options, vazio, className, disabled,
}: {
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
  vazio?: string;
  className?: string;
  disabled?: boolean;
}) {
  const [aberto, setAberto] = React.useState(false);
  const escolhida = options.find((o) => o.value === value) ?? null;

  const escolher = (v: string) => {
    onChange(v);
    setAberto(false);
  };

  return (
    <Popover open={aberto} onOpenChange={setAberto}>
      <PopoverTrigger asChild>
        <button
          type="button"
          role="combobox"
          aria-expanded={aberto}
          disabled={disabled}
          className={cn(
            inputCls,
            'flex cursor-pointer items-center justify-between gap-2 text-left disabled:cursor-not-allowed disabled:opacity-50',
            className
          )}
        >
          <span className={cn('truncate', !escolhida && 'text-muted-foreground')}>
            {escolhida?.label ?? vazio ?? 'Selecionar…'}
          </span>
          <ChevronsUpDown className="h-3.5 w-3.5 shrink-0 opacity-50" />
        </button>
      </PopoverTrigger>

      {/*
        pointer-events-auto: dentro de um Dialog o Radix põe pointer-events:none
        no body, e este popover vai para um portal FORA do dialog. Sem isto o
        clique nas opções não chega.
      */}
      <PopoverContent
        align="start"
        className="pointer-events-auto w-[var(--radix-popover-trigger-width)] min-w-[220px] p-0"
      >
        <Command>
          <CommandInput placeholder="Buscar…" />
          <CommandList>
            <CommandEmpty>Nada encontrado.</CommandEmpty>
            <CommandGroup>
              {vazio !== undefined && (
                <CommandItem value={vazio} onSelect={() => escolher('')} className="cursor-pointer">
                  <Check className={cn('mr-2 h-4 w-4 shrink-0', !value ? 'opacity-100' : 'opacity-0')} />
                  <span className="truncate text-muted-foreground">{vazio}</span>
                </CommandItem>
              )}
              {options.map((o) => (
                <CommandItem
                  key={o.value}
                  value={o.label}
                  onSelect={() => escolher(o.value)}
                  className="cursor-pointer"
                >
                  <Check className={cn('mr-2 h-4 w-4 shrink-0', value === o.value ? 'opacity-100' : 'opacity-0')} />
                  <span className="truncate">{o.label}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

/**
 * Lista de itens que se adiciona e remove (restrições, por exemplo).
 * As sugestões entram por `datalist`: ajudam sem fechar a lista — dá para
 * digitar qualquer coisa que não esteja lá.
 */
export function ListaChips({
  itens, onChange, sugestoes = [], placeholder = 'Adicionar…',
}: {
  itens: string[];
  onChange: (itens: string[]) => void;
  sugestoes?: string[];
  placeholder?: string;
}) {
  const [texto, setTexto] = React.useState('');
  const idLista = React.useId();

  const adicionar = (bruto: string) => {
    const v = bruto.trim();
    if (!v) return;
    // Não repete o mesmo item com outra caixa ("Glúten" x "glúten").
    if (itens.some((i) => i.toLowerCase() === v.toLowerCase())) { setTexto(''); return; }
    onChange([...itens, v]);
    setTexto('');
  };

  const disponiveis = sugestoes.filter(
    (s) => !itens.some((i) => i.toLowerCase() === s.toLowerCase())
  );

  return (
    <div className="space-y-2">
      {itens.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {itens.map((item) => (
            <span
              key={item}
              className="inline-flex items-center gap-1 rounded-full bg-amber-100 py-0.5 pl-2.5 pr-1 text-[12.5px] font-medium text-amber-900"
            >
              {item}
              <button
                type="button"
                onClick={() => onChange(itens.filter((i) => i !== item))}
                aria-label={`Remover ${item}`}
                className="rounded-full p-0.5 text-amber-700 transition-colors hover:bg-amber-200 hover:text-amber-900"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>
      )}

      <div className="flex gap-2">
        <input
          value={texto}
          list={idLista}
          onChange={(e) => setTexto(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') { e.preventDefault(); adicionar(texto); }
          }}
          placeholder={placeholder}
          className={cn(inputCls, 'flex-1')}
        />
        <datalist id={idLista}>
          {disponiveis.map((s) => <option key={s} value={s} />)}
        </datalist>
        <button
          type="button"
          onClick={() => adicionar(texto)}
          disabled={!texto.trim()}
          className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-border px-2.5 text-[13px] font-medium text-foreground transition-colors hover:bg-accent disabled:opacity-40"
        >
          <Plus className="h-4 w-4" /> Adicionar
        </button>
      </div>
    </div>
  );
}

/**
 * CEP que busca o endereço sozinho assim que os 8 dígitos são digitados.
 *
 * Só preenche o que o CEP determina (logradouro, bairro, cidade, UF) — número
 * e complemento continuam com o que o usuário escreveu. Guarda o último CEP
 * consultado para não repetir a chamada a cada tecla.
 */
export function CampoCep({
  value, onChange, onEndereco, aoPreencher,
}: {
  value: string;
  onChange: (v: string) => void;
  onEndereco: (e: EnderecoCep) => void;
  /** Chamado depois de preencher — serve para pular o foco para o número. */
  aoPreencher?: () => void;
}) {
  const [buscando, setBuscando] = React.useState(false);
  const [aviso, setAviso] = React.useState<string | null>(null);
  const ultimo = React.useRef('');

  const digitar = async (bruto: string) => {
    onChange(bruto);
    setAviso(null);

    const d = soDigitos(bruto);
    if (d.length !== 8 || d === ultimo.current) return;
    ultimo.current = d;

    setBuscando(true);
    try {
      const end = await buscarCep(d);
      if (end) {
        onEndereco(end);
        // O número é a única coisa que o CEP não sabe — leva o cursor até ele.
        aoPreencher?.();
      } else {
        setAviso('CEP não encontrado');
      }
    } catch {
      setAviso('Não foi possível consultar o CEP agora');
    } finally {
      setBuscando(false);
    }
  };

  return (
    <div className="space-y-1">
      <div className="relative">
        <input
          value={mascaraCep(value)}
          onChange={(e) => digitar(e.target.value)}
          inputMode="numeric"
          placeholder="00000-000"
          className={cn(inputCls, 'pr-9')}
        />
        {buscando && (
          <Loader2 className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-primary" />
        )}
      </div>
      {buscando && <p className="text-[11.5px] text-muted-foreground">Buscando endereço…</p>}
      {aviso && <p className="text-[11.5px] text-amber-600">{aviso}</p>}
    </div>
  );
}

export function Secao({ titulo, children }: { titulo?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-3">
      {titulo && (
        <h3 className="text-[12px] font-semibold uppercase tracking-wide text-muted-foreground">
          {titulo}
        </h3>
      )}
      {children}
    </div>
  );
}

export function Grade({ children, cols = 2 }: { children: React.ReactNode; cols?: 2 | 3 | 4 }) {
  return (
    <div
      className={cn(
        'grid gap-3',
        cols === 2 && 'sm:grid-cols-2',
        cols === 3 && 'sm:grid-cols-3',
        cols === 4 && 'sm:grid-cols-2 md:grid-cols-4'
      )}
    >
      {children}
    </div>
  );
}

/** Abas internas de um formulário/ficha. */
export function Abas<T extends string>({
  abas, ativa, onChange,
}: {
  abas: { value: T; label: string }[];
  ativa: T;
  onChange: (v: T) => void;
}) {
  // Linha de base no wrapper: a faixa que rola não pode ser mais alta que a
  // própria caixa, senão o navegador desenha uma barra de rolagem vertical.
  //
  // O `after:` é o degradê na borda direita: em tela estreita as abas não cabem
  // e, com a barra de rolagem escondida, sem ele a última aba parece cortada
  // em vez de "tem mais, arraste".
  return (
    <div className="relative border-b border-border after:pointer-events-none after:absolute after:inset-y-0 after:right-0 after:w-8 after:bg-gradient-to-l after:from-background after:to-transparent sm:after:hidden">
      <div className="no-scrollbar -mb-px flex gap-1 overflow-x-auto overflow-y-hidden">
        {abas.map((a) => (
          <button
            key={a.value}
            type="button"
            onClick={() => onChange(a.value)}
            className={cn(
              'whitespace-nowrap border-b-2 px-2.5 py-2 text-[13px] font-medium transition-colors sm:px-3',
              ativa === a.value
                ? 'border-primary text-primary'
                : 'border-transparent text-muted-foreground hover:text-foreground'
            )}
          >
            {a.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Estado vazio das listas — com o caminho para a primeira ação. */
export function Vazio({
  icone: Icone, titulo, descricao, acao,
}: {
  icone: React.ComponentType<{ className?: string }>;
  titulo: string;
  descricao: string;
  acao?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border px-6 py-14 text-center">
      <Icone className="mb-3 h-9 w-9 text-muted-foreground/50" />
      <p className="text-[15px] font-semibold text-foreground">{titulo}</p>
      <p className="mt-1 max-w-md text-[13px] text-muted-foreground">{descricao}</p>
      {acao && <div className="mt-4">{acao}</div>}
    </div>
  );
}
