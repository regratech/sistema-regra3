// Seletor de MÚLTIPLAS etapas, com busca e caixas de seleção.
//
// Substitui a nuvem de "chips" clicáveis: com 8, 15 ou 30 etapas na base, a
// nuvem vira uma parede de botões e o admin não acha o que procura. Aqui a
// lista é fechada, buscável e agrupada por módulo — e o que está escolhido
// aparece resumido no botão.
import { useMemo, useState } from 'react';
import { Check, ChevronDown, Search, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';

export interface GrupoDeEtapas {
  titulo: string;
  etapas: string[];
}

const normalizar = (s: string) =>
  s.toLocaleLowerCase('pt-BR').normalize('NFD').replace(/\p{Diacritic}/gu, '');

export default function EtapasPicker({
  grupos, valor, onChange, carregando,
}: {
  /** Etapas disponíveis, agrupadas por módulo (1 grupo = sem cabeçalho). */
  grupos: GrupoDeEtapas[];
  valor: string[];
  onChange: (etapas: string[]) => void;
  carregando?: boolean;
}) {
  const [aberto, setAberto] = useState(false);
  const [busca, setBusca] = useState('');

  const todas = useMemo(() => grupos.flatMap((g) => g.etapas), [grupos]);
  const filtrados = useMemo(() => {
    const q = normalizar(busca.trim());
    if (!q) return grupos;
    return grupos
      .map((g) => ({ ...g, etapas: g.etapas.filter((e) => normalizar(e).includes(q)) }))
      .filter((g) => g.etapas.length > 0);
  }, [grupos, busca]);

  const marcada = (e: string) => valor.some((v) => normalizar(v) === normalizar(e));
  const alternar = (e: string) =>
    onChange(marcada(e) ? valor.filter((v) => normalizar(v) !== normalizar(e)) : [...valor, e]);

  const rotulo = valor.length === 0
    ? 'Escolher etapas…'
    : valor.length === todas.length && todas.length > 0
      ? `Todas as etapas (${valor.length})`
      : `${valor.length} etapa${valor.length > 1 ? 's' : ''} selecionada${valor.length > 1 ? 's' : ''}`;

  return (
    <div>
      <Popover open={aberto} onOpenChange={(o) => { setAberto(o); if (!o) setBusca(''); }}>
        <PopoverTrigger asChild>
          <button
            type="button"
            role="combobox"
            aria-expanded={aberto}
            disabled={carregando}
            className="flex h-10 w-full items-center justify-between gap-2 rounded-md border border-input bg-background px-3 text-sm transition-colors hover:border-primary/40 focus:outline-none focus:ring-2 focus:ring-primary/30 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <span className={cn('truncate', valor.length === 0 && 'text-muted-foreground')}>
              {carregando ? 'Carregando etapas…' : rotulo}
            </span>
            <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
          </button>
        </PopoverTrigger>

        {/* pointer-events-auto: o popover vai para um portal FORA do dialog, e o
            Radix põe pointer-events:none no body enquanto o dialog está aberto. */}
        <PopoverContent
          align="start"
          className="pointer-events-auto w-[var(--radix-popover-trigger-width)] min-w-[280px] p-0"
        >
          <div className="flex items-center gap-2 border-b border-border px-3">
            <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
            <input
              autoFocus
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar etapa…"
              className="h-10 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
            />
          </div>

          <div className="flex items-center justify-between border-b border-border px-3 py-1.5 text-[12px]">
            <button
              type="button"
              onClick={() => onChange([...new Set([...valor, ...filtrados.flatMap((g) => g.etapas)])])}
              className="font-medium text-primary hover:underline"
            >
              Selecionar {busca ? 'os filtrados' : 'todas'}
            </button>
            <button
              type="button"
              onClick={() => onChange([])}
              className="text-muted-foreground hover:text-foreground"
            >
              Limpar
            </button>
          </div>

          <div className="max-h-56 overflow-y-auto py-1">
            {filtrados.length === 0 ? (
              <p className="px-3 py-6 text-center text-[13px] text-muted-foreground">
                Nenhuma etapa encontrada.
              </p>
            ) : (
              filtrados.map((g) => (
                <div key={g.titulo}>
                  {grupos.length > 1 && (
                    <p className="px-3 pb-1 pt-2 text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground">
                      {g.titulo}
                    </p>
                  )}
                  {g.etapas.map((e) => (
                    <button
                      key={`${g.titulo}-${e}`}
                      type="button"
                      onClick={() => alternar(e)}
                      className="flex w-full items-center gap-2.5 px-3 py-1.5 text-left text-sm hover:bg-muted/60"
                    >
                      <span
                        className={cn(
                          'flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors',
                          marcada(e) ? 'border-primary bg-primary text-primary-foreground' : 'border-input'
                        )}
                      >
                        {marcada(e) && <Check className="h-3 w-3" />}
                      </span>
                      <span className="min-w-0 flex-1 truncate">{e}</span>
                    </button>
                  ))}
                </div>
              ))
            )}
          </div>
        </PopoverContent>
      </Popover>

      {/* O que já foi escolhido fica à vista, sem precisar reabrir a lista. */}
      {valor.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {valor.map((e) => (
            <span
              key={e}
              className="inline-flex max-w-full items-center gap-1 rounded-md bg-primary/10 px-2 py-1 text-[12px] font-medium text-primary"
            >
              <span className="truncate">{e}</span>
              <button
                type="button"
                onClick={() => onChange(valor.filter((v) => v !== e))}
                title="Remover"
                className="shrink-0 opacity-60 hover:opacity-100"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
