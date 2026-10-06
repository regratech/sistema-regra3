// Filtro por PERÍODO — calendário com duas pontas.
//
// Substituiu a lista de meses. Evento não respeita a fronteira do mês: "do
// dia 20 de março ao dia 10 de abril" é uma pergunta comum, e com a lista de
// meses ela virava duas consultas ou nenhuma. Aqui a pessoa clica no primeiro
// dia, clica no último e pronto.
//
// O valor é `{ de, ate }` em ISO (aaaa-mm-dd) — o mesmo formato de
// `event_date`, então a comparação é string contra string, sem fuso no meio.
import * as React from 'react';
import {
  format, parseISO, startOfWeek, endOfWeek, startOfMonth, endOfMonth,
  startOfYear, endOfYear, subWeeks, subMonths, subYears,
} from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { CalendarDays, ChevronDown, X } from 'lucide-react';
import type { DateRange } from 'react-day-picker';
import { cn } from '@/lib/utils';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';

export interface Periodo {
  /** aaaa-mm-dd */
  de: string;
  /** aaaa-mm-dd. Igual a `de` quando é um dia só. */
  ate: string;
}

/** Vazio = sem filtro (mostra tudo). */
export const PERIODO_VAZIO: Periodo = { de: '', ate: '' };

/** Data local (sem fuso) a partir do ISO, e o caminho de volta. */
const paraData = (iso: string) => (iso ? parseISO(iso) : undefined);
const paraIso = (d: Date) => format(d, 'yyyy-MM-dd');

/**
 * Rótulo curto de uma data. O ANO só entra quando não é o ano corrente — com
 * dois anos de histórico na base, "01/01 – 31/12" no botão não dizia de qual
 * ano era o filtro; e carregar o ano em todo período do mês atual só gastaria
 * largura.
 */
const curto = (iso: string, comAno = false) =>
  format(parseISO(iso), comAno ? 'dd/MM/yy' : 'dd/MM', { locale: ptBR });

const foraDoAnoAtual = (iso: string) =>
  !!iso && parseISO(iso).getFullYear() !== new Date().getFullYear();

/** Atalhos "a partir de hoje" — o que o filtro de dias fazia antes. */
const ATALHOS = [7, 15, 30];

/**
 * Períodos prontos. São as respostas para as perguntas que se repetem todo dia
 * ("o que tem esta semana?", "como foi o mês passado?") — montar isso à mão era
 * abrir o calendário, achar o primeiro dia, achar o último e conferir.
 *
 * Semana começa no domingo (padrão brasileiro, `weekStartsOn: 0`).
 */
const PRONTOS: { rotulo: string; calcular: () => Periodo }[] = [
  {
    rotulo: 'Esta semana',
    calcular: () => {
      const h = new Date();
      return { de: paraIso(startOfWeek(h, { weekStartsOn: 0 })), ate: paraIso(endOfWeek(h, { weekStartsOn: 0 })) };
    },
  },
  {
    rotulo: 'Semana passada',
    calcular: () => {
      const s = subWeeks(new Date(), 1);
      return { de: paraIso(startOfWeek(s, { weekStartsOn: 0 })), ate: paraIso(endOfWeek(s, { weekStartsOn: 0 })) };
    },
  },
  {
    rotulo: 'Este mês',
    calcular: () => {
      const h = new Date();
      return { de: paraIso(startOfMonth(h)), ate: paraIso(endOfMonth(h)) };
    },
  },
  {
    rotulo: 'Mês passado',
    calcular: () => {
      const m = subMonths(new Date(), 1);
      return { de: paraIso(startOfMonth(m)), ate: paraIso(endOfMonth(m)) };
    },
  },
  // O ano fechado é a pergunta do Financeiro: "como foi 2025?" não se responde
  // clicando 1º de janeiro e 31 de dezembro no calendário.
  {
    rotulo: 'Este ano',
    calcular: () => {
      const h = new Date();
      return { de: paraIso(startOfYear(h)), ate: paraIso(endOfYear(h)) };
    },
  },
  {
    rotulo: 'Ano passado',
    calcular: () => {
      const a = subYears(new Date(), 1);
      return { de: paraIso(startOfYear(a)), ate: paraIso(endOfYear(a)) };
    },
  },
];

export default function FiltroPeriodo({
  valor, onChange, className, compacto = true, atalhos = false, titulo = 'período',
}: {
  valor: Periodo;
  onChange: (v: Periodo) => void;
  className?: string;
  compacto?: boolean;
  /**
   * Mostra "Próximos 7/15/30 dias" acima do calendário. Ligado nas telas de
   * próximas ações, onde a pergunta quase sempre é "o que vem pela frente" —
   * escolher duas datas para isso seria trabalho a mais todo dia.
   */
  atalhos?: boolean;
  /**
   * Qual data o filtro usa, em minúscula, para a dica do botão ("Filtrar por
   * data da compra"). Serve à tela com mais de uma coluna de data, onde
   * "período" não diz qual delas. Sem ele, fica "período", como sempre foi.
   */
  titulo?: string;
}) {
  const [aberto, setAberto] = React.useState(false);
  const ligado = !!valor.de;

  const intervalo: DateRange | undefined = ligado
    ? { from: paraData(valor.de), to: paraData(valor.ate || valor.de) }
    : undefined;

  const comAno = foraDoAnoAtual(valor.de) || foraDoAnoAtual(valor.ate);
  const rotulo = !ligado
    ? 'Todas as datas'
    : valor.ate && valor.ate !== valor.de
      ? `${curto(valor.de, comAno)} a ${curto(valor.ate, comAno)}`
      : curto(valor.de, comAno);

  // NADA AQUI FECHA O CALENDÁRIO. Ele some quando se clica fora (ou com Esc),
  // e só. Fechar sozinho na segunda ponta atrapalhava quem errou o dia: era
  // preciso reabrir para corrigir, e a correção fechava de novo.
  const escolher = (r: DateRange | undefined) => {
    if (!r?.from) { onChange(PERIODO_VAZIO); return; }
    onChange({ de: paraIso(r.from), ate: r.to ? paraIso(r.to) : '' });
  };

  const limpar = () => onChange(PERIODO_VAZIO);

  return (
    <Popover open={aberto} onOpenChange={setAberto}>
      <PopoverTrigger asChild>
        <button
          type="button"
          title={ligado ? `${titulo.charAt(0).toUpperCase()}${titulo.slice(1)}: ${rotulo}` : `Filtrar por ${titulo}`}
          className={cn(
            'glass-input flex h-10 min-w-0 items-center gap-2 rounded-lg text-sm font-medium text-foreground transition-colors',
            'focus:outline-none focus:ring-2 focus:ring-primary/30',
            compacto ? 'shrink-0 justify-center px-2.5 sm:justify-between sm:px-3' : 'justify-between px-4',
            // Filtro ligado acende a borda — ver o porquê do `!` em FiltroDropdown.
            ligado && '!border-primary/70 bg-primary/[0.04] ring-1 ring-primary/20',
            className,
          )}
        >
          <CalendarDays className={cn('h-4 w-4 shrink-0', ligado ? 'text-primary' : 'text-muted-foreground')} />
          <span className={cn('truncate', compacto && 'hidden sm:inline')}>{rotulo}</span>
          {/* Mesma setinha dos outros filtros: é ela que diz "isto abre". */}
          <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
        </button>
      </PopoverTrigger>

      <PopoverContent
        align="start"
        // Rola por dentro quando a tela é baixa: sem isto o calendário abria
        // maior que o espaço disponível e o rodapé ("Hoje"/"Limpar") ficava
        // fora da tela, sem jeito de alcançar.
        className="pointer-events-auto flex max-h-[var(--radix-popover-content-available-height)] w-auto max-w-[calc(100vw-1.5rem)] flex-col overflow-y-auto p-0"
      >
        {/* Duas colunas no desktop: os períodos prontos ocupam a faixa que
            sobrava ao lado do calendário — antes eles eram uma fileira em cima,
            e o resto daquela linha ficava em branco. No celular voltam a ser
            uma fileira, que é o que cabe. */}
        <div className="flex flex-row-reverse">
          <div className="flex w-[116px] shrink-0 flex-col gap-1 border-l border-border/70 p-1.5 sm:w-[136px] sm:p-2">
            {/* "Hoje" abre a lista de períodos prontos — é o mais curto de
                todos e o que mais se usa. */}
            {(() => {
              const h = paraIso(new Date());
              const marcado = valor.de === h && valor.ate === h;
              return (
                <button
                  type="button"
                  onClick={() => onChange({ de: h, ate: h })}
                  className={cn(
                    'flex w-full items-center gap-1 truncate rounded-md px-1.5 py-1 text-left text-[11.5px] font-semibold transition-colors sm:px-2 sm:text-[12px]',
                    marcado ? 'bg-primary/10 text-primary' : 'text-primary hover:bg-primary/10',
                  )}
                >
                  <CalendarDays className="h-3.5 w-3.5 shrink-0" /> Hoje
                </button>
              );
            })()}

            {PRONTOS.map(({ rotulo: nome, calcular }) => {
              const p = calcular();
              const marcado = valor.de === p.de && valor.ate === p.ate;
              return (
                <button
                  key={nome}
                  type="button"
                  onClick={() => onChange(p)}
                  className={cn(
                    'w-full truncate rounded-md px-1.5 py-1 text-left text-[11.5px] font-medium transition-colors sm:px-2 sm:text-[12px]',
                    marcado ? 'bg-primary/10 text-primary' : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                  )}
                >
                  {nome}
                </button>
              );
            })}

            {atalhos && ATALHOS.map((dias) => {
              const hoje = new Date();
              const fim = new Date(hoje);
              fim.setDate(fim.getDate() + dias);
              const de = paraIso(hoje);
              const ate = paraIso(fim);
              const marcado = valor.de === de && valor.ate === ate;
              return (
                <button
                  key={dias}
                  type="button"
                  onClick={() => onChange({ de, ate })}
                  className={cn(
                    'w-full truncate rounded-md px-1.5 py-1 text-left text-[11.5px] font-medium transition-colors sm:px-2 sm:text-[12px]',
                    marcado ? 'bg-primary/10 text-primary' : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                  )}
                >
                  Próximos {dias} dias
                </button>
              );
            })}
          </div>

          <div className="flex min-w-0 flex-col">
            <Calendar
              mode="range"
              locale={ptBR}
              selected={intervalo}
              onSelect={escolher}
              defaultMonth={paraData(valor.de)}
              numberOfMonths={1}
              className="p-2"
            />
            {/* "Hoje" subiu para a coluna de períodos prontos: aqui embaixo
                ficam só o que está escolhido e a saída. */}
            <div className="flex items-center justify-between gap-2 border-t border-border/70 px-3 py-2">
              <span className="min-w-0 flex-1 truncate text-[12px] text-muted-foreground">
                {ligado ? rotulo : 'Escolha o primeiro e o último dia'}
              </span>
              <button
                type="button"
                onClick={limpar}
                disabled={!ligado}
                className="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-[12.5px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-40"
              >
                <X className="h-3.5 w-3.5" /> Limpar
              </button>
            </div>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
