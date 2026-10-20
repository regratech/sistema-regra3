// A barra de cima da grade da agenda, copiando a do calendário do Teams
// (pedido do dono, 14/10/2026): uma faixa baixa e sem caixas, com "Hoje", as
// setas e o mês (que abre a escolha do mês) à esquerda, e o modo (Dia, Semana
// de trabalho, Semana, Mês) à direita. As contas estão em lib/agenda-calendario.
import { useState } from 'react';
import {
  Bot, CalendarDays, CalendarRange, Check, ChevronDown, ChevronLeft, ChevronRight, List, ListChecks, type LucideIcon,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { hojeEmBrasilia, nomeDoMes } from '@/lib/agenda';
import {
  MODOS_DA_AGENDA, andarNoModo, rotuloDoDiaInteiro, rotuloDoPeriodo, type ModoDaAgenda,
} from '@/lib/agenda-calendario';

const NOME_DO_PASSO: Record<ModoDaAgenda, string> = {
  dia: 'Dia', semana_trabalho: 'Semana', semana: 'Semana', mes: 'Mês',
};

/** O botão chato da faixa: sem borda, só o fundo ao passar o mouse. */
const plano = 'inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md px-2 text-[13px] text-foreground transition-colors hover:bg-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/30';

export default function BarraDaAgenda({
  modo, referencia, onModo, onReferencia, carregando = false, seletor,
}: {
  modo: ModoDaAgenda;
  /** Um dia qualquer do período mostrado (AAAA-MM-DD). */
  referencia: string;
  onModo: (m: ModoDaAgenda) => void;
  onReferencia: (data: string) => void;
  carregando?: boolean;
  /** O seletor da direita, quando a tela tem mais visões que os modos da grade. */
  seletor?: React.ReactNode;
}) {
  const passo = NOME_DO_PASSO[modo];
  const rotuloDoModo = MODOS_DA_AGENDA.find((m) => m.value === modo)?.label ?? '';
  return (
    <div className="flex min-h-[44px] flex-wrap items-center gap-x-1 gap-y-1 border-b border-border pb-1">
      <button type="button" className={plano} onClick={() => onReferencia(hojeEmBrasilia())}>
        <CalendarDays className="h-4 w-4 text-muted-foreground" aria-hidden /> Hoje
      </button>
      <button
        type="button"
        className={cn(plano, 'w-8 justify-center px-0')}
        aria-label={`${passo} anterior`}
        title={`${passo} anterior`}
        onClick={() => onReferencia(andarNoModo(modo, referencia, -1))}
      >
        <ChevronLeft className="h-4 w-4" />
      </button>
      <button
        type="button"
        className={cn(plano, 'w-8 justify-center px-0')}
        aria-label={`${passo} seguinte`}
        title={`${passo} seguinte`}
        onClick={() => onReferencia(andarNoModo(modo, referencia, 1))}
      >
        <ChevronRight className="h-4 w-4" />
      </button>

      <EscolhaDoMes
        rotulo={rotuloDoPeriodo(modo, referencia)}
        referencia={referencia}
        onEscolher={onReferencia}
      />
      {modo === 'dia' && (
        <span className="truncate text-[12.5px] text-muted-foreground">{rotuloDoDiaInteiro(referencia)}</span>
      )}
      {carregando && <span className="text-[12px] text-muted-foreground">Carregando…</span>}

      {seletor ? <div className="ml-auto">{seletor}</div> : (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button type="button" className={cn(plano, 'ml-auto')} title="Como ver a agenda" aria-label={`Como ver a agenda: ${rotuloDoModo}`}>
            <CalendarRange className="h-4 w-4 text-muted-foreground" aria-hidden />
            {rotuloDoModo}
            <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" aria-hidden />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-48">
          {MODOS_DA_AGENDA.map((m) => (
            <DropdownMenuItem key={m.value} onSelect={() => onModo(m.value)} className="gap-2">
              <Check className={cn('h-4 w-4', m.value === modo ? 'text-primary' : 'opacity-0')} aria-hidden />
              {m.label}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      )}
    </div>
  );
}

/** O que a agenda mostra: um modo da grade ou uma das listas. */
export type VisaoDaAgenda = ModoDaAgenda | 'hoje' | 'pedidos' | 'lista';

const LISTAS: { value: VisaoDaAgenda; label: string; icone: LucideIcon }[] = [
  { value: 'hoje', label: 'Hoje', icone: ListChecks },
  { value: 'pedidos', label: 'Pedidos da IA', icone: Bot },
  { value: 'lista', label: 'Lista', icone: List },
];

/**
 * O seletor da direita da barra, no lugar das abas que a agenda tinha
 * (pedido do dono, 14/10/2026): os modos da grade e, embaixo, as listas
 * (Hoje, Pedidos da IA e Lista). Os pedidos da IA esperando confirmação
 * aparecem como número no próprio botão, para não sumirem de vista.
 */
export function SeletorDeVisao({
  valor, onEscolher, pedidos = 0,
}: { valor: VisaoDaAgenda; onEscolher: (v: VisaoDaAgenda) => void; pedidos?: number }) {
  const atual = [...MODOS_DA_AGENDA, ...LISTAS].find((o) => o.value === valor)?.label ?? '';
  const marca = (v: VisaoDaAgenda) => (
    <Check className={cn('h-4 w-4 shrink-0', v === valor ? 'text-primary' : 'opacity-0')} aria-hidden />
  );
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className={plano}
          title="Como ver a agenda"
          aria-label={`Como ver a agenda: ${atual}${pedidos ? `, ${pedidos} ${pedidos === 1 ? 'pedido' : 'pedidos'} da IA esperando` : ''}`}
        >
          <CalendarRange className="h-4 w-4 text-muted-foreground" aria-hidden />
          {atual}
          {pedidos > 0 && (
            <span className="rounded-full bg-warning/15 px-1.5 text-[11px] font-semibold tabular-nums text-warning">{pedidos}</span>
          )}
          <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" aria-hidden />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        {MODOS_DA_AGENDA.map((m) => (
          <DropdownMenuItem key={m.value} onSelect={() => onEscolher(m.value)} className="gap-2">
            {marca(m.value)}
            {m.label}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuLabel className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Listas</DropdownMenuLabel>
        {LISTAS.map((l) => (
          <DropdownMenuItem key={l.value} onSelect={() => onEscolher(l.value)} className="gap-2">
            {marca(l.value)}
            <l.icone className="h-4 w-4 text-muted-foreground" aria-hidden />
            <span className="flex-1">{l.label}</span>
            {l.value === 'pedidos' && pedidos > 0 && (
              <span className="rounded-full bg-warning/15 px-1.5 text-[11px] font-semibold tabular-nums text-warning">{pedidos}</span>
            )}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/**
 * O nome do período, como no Teams ("Março 2020 ⌄"): clicar abre os doze
 * meses do ano, com as setas do ano. Escolher um mês leva a grade para o dia 1
 * dele, no mesmo modo.
 */
function EscolhaDoMes({
  rotulo, referencia, onEscolher,
}: { rotulo: string; referencia: string; onEscolher: (data: string) => void }) {
  const [aberto, setAberto] = useState(false);
  const anoAtivo = Number(referencia.slice(0, 4));
  const mesAtivo = Number(referencia.slice(5, 7));
  const [ano, setAno] = useState(anoAtivo);
  return (
    <Popover open={aberto} onOpenChange={(v) => { setAberto(v); if (v) setAno(anoAtivo); }}>
      <PopoverTrigger asChild>
        <button type="button" className={cn(plano, 'font-semibold')} aria-label={`Escolher o mês, agora ${rotulo}`}>
          {rotulo}
          <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" aria-hidden />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-64 p-3">
        <div className="mb-2 flex items-center justify-between">
          <button type="button" aria-label="Ano anterior" onClick={() => setAno((a) => a - 1)} className="rounded-md p-1.5 hover:bg-muted">
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="text-sm font-bold text-foreground">{ano}</span>
          <button type="button" aria-label="Ano seguinte" onClick={() => setAno((a) => a + 1)} className="rounded-md p-1.5 hover:bg-muted">
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          {Array.from({ length: 12 }, (_, i) => {
            const alvo = `${ano}-${String(i + 1).padStart(2, '0')}-01`;
            const ativo = i + 1 === mesAtivo && ano === anoAtivo;
            return (
              <button
                key={i}
                type="button"
                onClick={() => { onEscolher(alvo); setAberto(false); }}
                className={cn(
                  'rounded-md px-2 py-2 text-sm font-medium transition-colors',
                  ativo ? 'bg-primary text-primary-foreground' : 'text-foreground hover:bg-muted',
                )}
              >
                {nomeDoMes(alvo, true)}
              </button>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}
