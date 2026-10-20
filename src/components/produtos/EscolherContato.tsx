// Escolher o cliente ou o negócio do orçamento (14/10/2026), no desenho do
// seletor de buffet e do print de referência da dona: busca no topo (por
// nome, telefone ou código), cada linha com o nome, uma linha cinza de apoio
// com o código no fim, e o check no escolhido. Sem a bolinha da inicial desde
// 15/10/2026: nem cliente nem negócio têm foto.
import { useState, type ReactNode } from 'react';
import { Check, ChevronDown, Plus, X } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import CodigoBadge from '@/components/CodigoBadge';
import { textoDoCodigo } from '@/lib/codigos';
import { filtroCmdk } from '@/lib/texto';
import { cn } from '@/lib/utils';

export interface OpcaoDeContato {
  value: string;
  nome: string;
  codigo?: number | null;
  /** A linha cinza embaixo do nome (cliente, convidados, data). */
  detalhe?: string;
  /** O telefone, para a busca achar pelo número digitado de qualquer jeito. */
  telefone?: string | null;
}

const soDigitos = (s: string) => s.replace(/\D/g, '');

/** Os jeitos de digitar o número: com 55, com DDD ou só o número. */
const chavesDoTelefone = (tel: string | null | undefined): string[] => {
  const d = soDigitos(tel ?? '');
  if (!d) return [];
  const semPais = d.startsWith('55') && d.length > 11 ? d.slice(2) : d;
  return [d, semPais];
};

/** Nome, código e o resto pelo texto; o número também só pelos dígitos. */
const filtroComTelefone = (valor: string, busca: string, palavras?: string[]) => {
  if (filtroCmdk(valor, busca)) return 1;
  const d = soDigitos(busca);
  return d.length >= 4 && (palavras ?? []).some((p) => p.includes(d)) ? 1 : 0;
};

export default function EscolherContato({
  value, onChange, opcoes, placeholder, titulo, varianteDoCodigo = 'neutro', vazio, aviso, falta = false, desligado = false, criar,
}: {
  value: string | null;
  onChange: (v: string | null) => void;
  opcoes: OpcaoDeContato[];
  placeholder: string;
  /** O título pequeno do grupo na lista ("Clientes do buffet"). */
  titulo: string;
  varianteDoCodigo?: 'neutro' | 'cliente';
  /** O texto da lista sem nenhuma opção (antes de buscar). */
  vazio: string;
  /** Uma linha acima das opções (ex.: "Só os negócios de Ana"). */
  aviso?: ReactNode;
  falta?: boolean;
  desligado?: boolean;
  /** "+ Novo cliente": no fim da lista, sempre à vista, levando o que foi digitado. */
  criar?: { rotulo: string; onCriar: (busca: string) => void };
}) {
  const [aberto, setAberto] = useState(false);
  const [busca, setBusca] = useState('');
  const escolhida = opcoes.find((o) => o.value === value) ?? null;

  return (
    <Popover open={aberto} onOpenChange={setAberto}>
      <PopoverTrigger asChild>
        <button
          type="button"
          role="combobox"
          aria-expanded={aberto}
          disabled={desligado}
          className={cn(
            'glass-input flex h-8 w-full items-center gap-2 rounded px-2 text-left text-[13px] transition-colors',
            'hover:border-primary/40 focus:outline-none focus:ring-2 focus:ring-primary/30 disabled:cursor-not-allowed disabled:opacity-60',
            falta && !escolhida && '!border-destructive',
          )}
        >
          {escolhida ? (
            <>
              <span className="min-w-0 flex-1 truncate font-medium text-foreground">{escolhida.nome}</span>
              <CodigoBadge codigo={escolhida.codigo} variante={varianteDoCodigo} />
            </>
          ) : (
            <span className="min-w-0 flex-1 truncate text-muted-foreground">{placeholder}</span>
          )}
          {escolhida && !desligado ? (
            <span
              role="button"
              tabIndex={-1}
              aria-label="Tirar a escolha"
              title="Tirar a escolha"
              onPointerDown={(e) => { e.preventDefault(); e.stopPropagation(); }}
              onClick={(e) => { e.preventDefault(); e.stopPropagation(); onChange(null); }}
              className="rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <X className="h-3.5 w-3.5" />
            </span>
          ) : (
            <ChevronDown className={cn('h-4 w-4 shrink-0 text-muted-foreground transition-transform', aberto && 'rotate-180')} />
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="pointer-events-auto w-[min(26rem,calc(100vw-2rem))] p-0">
        <Command filter={filtroComTelefone}>
          <CommandInput placeholder="Buscar por nome, telefone ou código" value={busca} onValueChange={setBusca} />
          {/* No topo, logo abaixo da busca (pedido da dona, 15/10/2026), e FORA da
              lista: o Enter continua escolhendo o primeiro cliente achado, não
              abre o cadastro sem querer. */}
          {criar && (
            <button
              type="button"
              onClick={() => { setAberto(false); criar.onCriar(busca.trim()); setBusca(''); }}
              className="flex w-full items-center gap-2 border-b border-border/70 px-3 py-2 text-left text-[13px] font-medium text-primary transition-colors hover:bg-primary/10"
            >
              <Plus className="h-4 w-4 shrink-0" />
              <span className="truncate">{criar.rotulo}</span>
              {busca.trim() && <span className="min-w-0 truncate font-normal text-muted-foreground">"{busca.trim()}"</span>}
            </button>
          )}
          <CommandList className="max-h-[320px]">
            <CommandEmpty className="px-3 py-6 text-center text-[13px] text-muted-foreground">
              {opcoes.length === 0 ? vazio : 'Nada encontrado.'}
            </CommandEmpty>
            {aviso && <p className="px-3 pt-2 text-[12px] text-muted-foreground">{aviso}</p>}
            {opcoes.length > 0 && (
              <CommandGroup heading={titulo}>
                {opcoes.map((o) => (
                  <CommandItem
                    key={o.value}
                    value={`${o.nome} ${textoDoCodigo(o.codigo)} ${o.detalhe ?? ''} ${o.value}`}
                    keywords={chavesDoTelefone(o.telefone)}
                    onSelect={() => { onChange(o.value); setAberto(false); }}
                    className="cursor-pointer gap-2 py-1.5"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] text-foreground">{o.nome}</span>
                      {/* O código depois do telefone, sem cor (pedido da dona, 15/10/2026). */}
                      {(o.detalhe || o.codigo) && (
                        <span className="flex min-w-0 items-center gap-1.5 text-[12px] tabular-nums text-muted-foreground">
                          {o.detalhe && <span className="truncate">{o.detalhe}</span>}
                          {o.codigo ? <span className="shrink-0 text-muted-foreground/80">#{o.codigo}</span> : null}
                        </span>
                      )}
                    </span>
                    <Check className={cn('h-4 w-4 shrink-0 text-primary', o.value === value ? 'opacity-100' : 'opacity-0')} />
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
