import { useState, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { cn } from '@/lib/utils';
import { getDay, getDaysInMonth, isSameDay, parseISO, format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { ChevronLeft, ChevronRight, ChevronDown, ExternalLink, CalendarDays, UserCircle2 } from 'lucide-react';
import { colunaDoQuadro } from '@/lib/acoes-prazo';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { create } from 'zustand';
import type { DbAction, DbEvent } from '@/lib/supabase-store';
import { getCategoryColor } from '@/lib/types';
import Selecao from '@/components/Selecao';
import InfoDica from '@/components/InfoDica';
import { OPCOES_STATUS_ACAO } from '@/lib/operacoes-store';

// --- Estado do mês/ano (compartilhado entre a barra de navegação e a grade) ---
type CalendarMonth = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11;
type CalendarState = {
  month: CalendarMonth;
  year: number;
  selected: string | null; // 'yyyy-MM-dd' do dia selecionado
  setMonth: (m: CalendarMonth) => void;
  setYear: (y: number) => void;
  setSelected: (d: string) => void;
  goToday: () => void;
};
const useCalendarStore = create<CalendarState>((set) => ({
  month: new Date().getMonth() as CalendarMonth,
  year: new Date().getFullYear(),
  selected: format(new Date(), 'yyyy-MM-dd'),
  setMonth: (month) => set({ month }),
  setYear: (year) => set({ year }),
  setSelected: (selected) => set({ selected }),
  goToday: () => {
    const n = new Date();
    set({ month: n.getMonth() as CalendarMonth, year: n.getFullYear(), selected: format(n, 'yyyy-MM-dd') });
  },
}));

// --- Situação (mesma linguagem de cores do resto do app) ---
type Situacao = 'Atrasado' | 'Pendente' | 'Iniciado' | 'Concluído';
const SIT: Record<Situacao, { color: string; label: string }> = {
  Atrasado:  { color: 'hsl(0 72% 51%)',   label: 'Atrasado' },
  Pendente:  { color: 'hsl(38 92% 50%)',  label: 'Pendente' },
  Iniciado:  { color: 'hsl(211 74% 55%)', label: 'Iniciado' },
  Concluído: { color: 'hsl(142 45% 42%)', label: 'Concluído' },
};
const ORDEM: Situacao[] = ['Atrasado', 'Pendente', 'Iniciado', 'Concluído'];
// Calculado a cada chamada, e não uma vez no carregamento: com a aba aberta
// virando a meia-noite, o calendário ficava com o 'hoje' de ontem enquanto as
// outras telas já tinham virado.
const hojeStr = () => format(new Date(), 'yyyy-MM-dd');
// Em qual das quatro situações a ação ENTRA — as mesmas quatro do quadro e dos
// grupos da lista, e a conta é a mesma (`colunaDoQuadro`, em acoes-prazo.ts).
// É isso que faz as pílulas do resumo do mês baterem com o número da coluna do
// quadro ao lado: antes cada tela tinha a sua conta e os dois números
// discordavam na mesma janela.
//
// 'Atrasado' aqui é moradia, não aviso: quem já COMEÇOU aparece como Iniciado,
// ainda que fora do prazo. O aviso de prazo estourado é outra conta
// (`acaoAtrasada`), e é ela que pinta a linha e a data nas listas.
const situacaoDe = (a: DbAction): Situacao =>
  colunaDoQuadro(a.status, a.delivery_date, hojeStr());
const monthName = (m: number) => format(new Date(2021, m, 1), 'MMMM', { locale: ptBR });
const anoAtual = new Date().getFullYear();
const WEEKDAYS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

function computeResumo(acoes: DbAction[], month: number, year: number) {
  const c = { Atrasado: 0, Pendente: 0, Iniciado: 0, Concluído: 0 };
  acoes.forEach((a) => {
    if (!a.delivery_date) return;
    const d = parseISO(a.delivery_date);
    if (d.getMonth() === month && d.getFullYear() === year) c[situacaoDe(a)]++;
  });
  return c;
}

// Resumo do mês (pílulas). Fica na mesma linha da navegação (barra de cima).
export function CalendarSummary({ acoes }: { acoes: DbAction[] }) {
  const { month, year } = useCalendarStore();
  const resumo = useMemo(() => computeResumo(acoes, month, year), [acoes, month, year]);
  // No celular sobra a COR e o NÚMERO: quatro pílulas com texto ocupavam duas
  // linhas inteiras da barra. O que cada cor quer dizer fica no "i" ao lado —
  // é informação de consulta, não de leitura constante.
  const stat = (s: Situacao, n: number, plural: string, singular: string) => (
    <span
      title={`${n} ${n === 1 ? singular : plural}`}
      className="inline-flex items-center gap-1.5 rounded-full bg-muted/60 px-2 py-1 text-xs font-semibold text-foreground sm:px-2.5"
    >
      <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: SIT[s].color }} />
      {n}
      <span className="hidden sm:inline">{n === 1 ? singular : plural}</span>
    </span>
  );
  return (
    <div className="flex min-h-10 flex-wrap items-center gap-1.5 sm:gap-2">
      {resumo.Atrasado > 0 && stat('Atrasado', resumo.Atrasado, 'atrasadas', 'atrasada')}
      {stat('Pendente', resumo.Pendente, 'pendentes', 'pendente')}
      {resumo.Iniciado > 0 && stat('Iniciado', resumo.Iniciado, 'iniciadas', 'iniciada')}
      {stat('Concluído', resumo.Concluído, 'concluídas', 'concluída')}
      {/* Legenda das cores — só faz falta no celular, onde o texto some. */}
      <span className="sm:hidden">
        <InfoDica rotulo="O que cada cor quer dizer">
          <span className="flex flex-col gap-1.5">
            {ORDEM.map((s) => (
              <span key={s} className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: SIT[s].color }} />
                {SIT[s].label}
              </span>
            ))}
          </span>
        </InfoDica>
      </span>
    </div>
  );
}

// ==========================================================================
// Barra de navegação (renderizada na linha dos botões Kanban/Lista/Calendário)
// ==========================================================================
export function CalendarNav() {
  const { month, year, setMonth, setYear, goToday } = useCalendarStore();
  const [open, setOpen] = useState(false);
  const [viewYear, setViewYear] = useState(year);

  const prev = () => { if (month === 0) { setMonth(11); setYear(year - 1); } else setMonth((month - 1) as CalendarMonth); };
  const next = () => { if (month === 11) { setMonth(0); setYear(year + 1); } else setMonth((month + 1) as CalendarMonth); };

  // No celular a barra inteira precisa caber ao lado dos filtros: setas mais
  // estreitas e mês abreviado. No desktop volta ao tamanho de sempre.
  const navBtn = 'glass-input flex h-10 w-8 shrink-0 items-center justify-center rounded-lg text-foreground transition-colors hover:bg-primary/10 sm:w-9';

  return (
    <div className="flex min-w-0 items-center gap-1 sm:gap-1.5">
      <button onClick={prev} title="Mês anterior" className={navBtn}><ChevronLeft className="h-4 w-4" /></button>

      <Popover open={open} onOpenChange={(o) => { setOpen(o); if (o) setViewYear(year); }}>
        <PopoverTrigger asChild>
          {/* `min-w-0` no celular: com largura mínima fixa a navegação de mês
              não cabia ao lado dos filtros e caía para uma linha só dela. */}
          {/*
            `shrink-0` e sem `truncate`: o mês precisa caber INTEIRO. Truncado
            virava "Ago …", que não diz nada — e reticências num rótulo de três
            letras é só ruído.
            No celular o ANO só aparece quando não é o corrente: é o que libera
            a largura para o nome caber sem cortar, sem perder informação
            (navegou para outro ano, o ano volta).
          */}
          <button className="glass-input flex h-10 shrink-0 items-center justify-between gap-1.5 rounded-lg px-2 text-[13px] font-semibold capitalize text-foreground sm:min-w-[140px] sm:gap-2 sm:px-3 sm:text-sm">
            <span className="whitespace-nowrap sm:hidden">
              {monthName(month).slice(0, 3)}{year === anoAtual ? '' : ` ${year}`}
            </span>
            <span className="hidden whitespace-nowrap sm:inline">{monthName(month)} {year}</span>
            <ChevronDown className="h-4 w-4 shrink-0 opacity-60" />
          </button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-64 p-3">
          <div className="mb-2 flex items-center justify-between">
            <button onClick={() => setViewYear((y) => y - 1)} className="rounded-md p-1.5 hover:bg-primary/10"><ChevronLeft className="h-4 w-4" /></button>
            <span className="text-sm font-bold text-foreground">{viewYear}</span>
            <button onClick={() => setViewYear((y) => y + 1)} className="rounded-md p-1.5 hover:bg-primary/10"><ChevronRight className="h-4 w-4" /></button>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {Array.from({ length: 12 }, (_, i) => {
              const active = i === month && viewYear === year;
              return (
                <button
                  key={i}
                  onClick={() => { setMonth(i as CalendarMonth); setYear(viewYear); setOpen(false); }}
                  className={cn(
                    'rounded-md px-2 py-2 text-sm font-medium capitalize transition-colors',
                    active ? 'bg-primary text-primary-foreground' : 'text-foreground hover:bg-primary/10',
                  )}
                >
                  {monthName(i).slice(0, 3)}
                </button>
              );
            })}
          </div>
        </PopoverContent>
      </Popover>

      <button onClick={next} title="Próximo mês" className={navBtn}><ChevronRight className="h-4 w-4" /></button>
      <button onClick={goToday} className="h-10 shrink-0 rounded-lg bg-primary/10 px-2 text-[13px] font-semibold text-primary transition-colors hover:bg-primary/20 sm:ml-1 sm:px-3 sm:text-sm">Hoje</button>
    </div>
  );
}

// ==========================================================================
// Grade do calendário + resumo + painel do dia
// ==========================================================================
type EventCalendarProps = {
  acoes: DbAction[];
  eventosMap: Record<string, DbEvent>;
  // Permite mudar o status direto no painel do dia (quem pode = canEditAcao).
  onStatusChange?: (id: string, status: string) => void;
  canEditAcao?: (a: DbAction) => boolean;
  /** Base do link "ver evento" — Operações reusa esta grade apontando para lá. */
  linkBase?: string;
};

export default function EventCalendar({ acoes, eventosMap, onStatusChange, canEditAcao, linkBase = '/eventos' }: EventCalendarProps) {
  const { month, year, selected, setSelected } = useCalendarStore();

  const daysInMonth = getDaysInMonth(new Date(year, month, 1));
  const firstDay = getDay(new Date(year, month, 1));
  const remaining = (7 - ((firstDay + daysInMonth) % 7)) % 7;

  const byDay = useMemo(() => {
    const m: Record<number, DbAction[]> = {};
    acoes.forEach((a) => {
      if (!a.delivery_date) return;
      const d = parseISO(a.delivery_date);
      if (d.getMonth() === month && d.getFullYear() === year) (m[d.getDate()] ||= []).push(a);
    });
    return m;
  }, [acoes, month, year]);

  const selDate = selected ? parseISO(selected) : null;
  const selInMonth = !!selDate && selDate.getMonth() === month && selDate.getFullYear() === year;
  const selDay = selInMonth && selDate ? selDate.getDate() : null;
  const selectedAcoes = selInMonth && selDate
    ? [...(byDay[selDate.getDate()] ?? [])].sort((a, b) => ORDEM.indexOf(situacaoDe(a)) - ORDEM.indexOf(situacaoDe(b)))
    : [];

  return (
    <div className="space-y-4">
      {/* Grade */}
      <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
        <div className="grid grid-cols-7 border-b border-border bg-muted/50">
          {WEEKDAYS.map((d, i) => (
            <div key={d} className={cn('py-2.5 text-center text-[11px] font-bold uppercase tracking-wider',
              (i === 0 || i === 6) ? 'text-muted-foreground/60' : 'text-muted-foreground')}>
              <span className="hidden sm:inline">{d}</span>
              <span className="sm:hidden">{d.charAt(0)}</span>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7">
          {Array.from({ length: firstDay }, (_, i) => (
            <div key={`prev-${i}`} className="min-h-[64px] border-b border-r border-border/50 bg-muted/20 last:border-r-0 sm:min-h-[104px]" />
          ))}

          {Array.from({ length: daysInMonth }, (_, i) => {
            const day = i + 1;
            const dayAcoes = byDay[day] ?? [];
            const cellDate = new Date(year, month, day);
            const weekend = [0, 6].includes(cellDate.getDay());
            const isToday = isSameDay(cellDate, new Date());
            const isSel = selDay === day;
            const counts: Record<Situacao, number> = { Atrasado: 0, Pendente: 0, Iniciado: 0, Concluído: 0 };
            dayAcoes.forEach((a) => { counts[situacaoDe(a)]++; });
            const ordered = [...dayAcoes].sort((a, b) => ORDEM.indexOf(situacaoDe(a)) - ORDEM.indexOf(situacaoDe(b)));

            return (
              <button
                key={day}
                onClick={() => setSelected(format(cellDate, 'yyyy-MM-dd'))}
                className={cn(
                  'flex min-h-[64px] flex-col gap-1 border-b border-r border-border/50 p-1.5 text-left align-top transition-colors sm:min-h-[104px] sm:p-2',
                  weekend && !isSel && 'bg-muted/15',
                  isSel ? 'bg-primary/[0.07] ring-2 ring-inset ring-primary/60' : 'hover:bg-muted/40',
                )}
              >
                <span className={cn(
                  'flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold',
                  isToday ? 'bg-primary text-primary-foreground shadow-sm' : isSel ? 'text-primary' : 'text-foreground',
                )}>
                  {day}
                </span>

                {/* Desktop: pílulas com o nome da atividade */}
                {dayAcoes.length > 0 && (
                  <div className="mt-0.5 hidden flex-col gap-1 sm:flex">
                    {ordered.slice(0, 2).map((a) => {
                      const sit = situacaoDe(a);
                      const ev = eventosMap[a.event_id];
                      // eslint-disable-next-line @typescript-eslint/no-explicit-any
                      const resp = ((a as any).responsible as string) || '';
                      return (
                        <div key={a.id} className="min-w-0 rounded-md px-1.5 py-1 leading-tight"
                          style={{ backgroundColor: SIT[sit].color + '1a', borderLeft: `2px solid ${SIT[sit].color}` }}>
                          <p className="flex items-center gap-1 truncate text-[10px] font-semibold text-foreground">
                            <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: SIT[sit].color }} />
                            <span className="truncate">{a.what_to_do || '(sem descrição)'}</span>
                          </p>
                          <p className="truncate text-[9px] text-muted-foreground">
                            {ev?.name}{a.category_key ? ` · ${a.category_key}` : ''}
                          </p>
                          {resp && (
                            <p className="flex items-center gap-0.5 truncate text-[9px] text-muted-foreground/80">
                              <UserCircle2 className="h-2.5 w-2.5 shrink-0" /> <span className="truncate">{resp}</span>
                            </p>
                          )}
                        </div>
                      );
                    })}
                    {dayAcoes.length > 2 && (
                      <span className="pl-1 text-[10px] font-semibold text-primary">+{dayAcoes.length - 2} mais</span>
                    )}
                  </div>
                )}

                {/* Mobile: bolinhas por situação */}
                {dayAcoes.length > 0 && (
                  <div className="mt-auto flex flex-wrap gap-1 sm:hidden">
                    {ORDEM.filter((s) => counts[s] > 0).map((s) => (
                      <span key={s} className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: SIT[s].color }} />
                    ))}
                  </div>
                )}
              </button>
            );
          })}

          {Array.from({ length: remaining }, (_, i) => (
            <div key={`next-${i}`} className="min-h-[64px] border-b border-r border-border/50 bg-muted/20 last:border-r-0 sm:min-h-[104px]" />
          ))}
        </div>
      </div>

      {/* Painel do dia selecionado */}
      <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
        <div className="mb-3 flex items-center gap-2">
          <CalendarDays className="h-5 w-5 text-primary" />
          <h3 className="text-sm font-bold capitalize text-foreground">
            {selInMonth && selDate ? format(selDate, "EEEE, d 'de' MMMM", { locale: ptBR }) : `${monthName(month)} de ${year}`}
          </h3>
          {selectedAcoes.length > 0 && (
            <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary">
              {selectedAcoes.length} açã{selectedAcoes.length > 1 ? 'ões' : 'o'}
            </span>
          )}
        </div>

        {!selInMonth ? (
          <p className="py-6 text-center text-sm text-muted-foreground">Clique em um dia para ver as ações.</p>
        ) : selectedAcoes.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">Nenhuma ação neste dia. 🎉</p>
        ) : (
          <div className="space-y-2">
            {selectedAcoes.map((acao) => {
              const evento = eventosMap[acao.event_id];
              const sit = situacaoDe(acao);
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              const catColor = getCategoryColor((evento as any)?.event_category);
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              const responsavel = ((acao as any).responsible as string) || '';
              return (
                <div key={acao.id}
                  className="flex items-center gap-3 rounded-lg border border-border bg-background/50 p-2.5 transition-shadow hover:shadow-sm"
                  style={{ borderLeft: `4px solid ${SIT[sit].color}` }}>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-foreground">{acao.what_to_do || '(sem descrição)'}</p>
                    <p className="flex items-center gap-1.5 truncate text-xs text-muted-foreground">
                      {catColor && <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: catColor }} />}
                      {evento?.name}{acao.category_key ? ` · ${acao.category_key}` : ''}
                    </p>
                  </div>
                  {responsavel && (
                    <span className="hidden shrink-0 items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground sm:inline-flex" title="Responsável">
                      <UserCircle2 className="h-3.5 w-3.5" /> {responsavel}
                    </span>
                  )}
                  {onStatusChange && canEditAcao?.(acao) ? (
                    <Selecao
                      variante="pilula"
                      value={acao.status}
                      onChange={(v) => onStatusChange(acao.id, v)}
                      title="Mudar o status"
                      options={OPCOES_STATUS_ACAO}
                      className="shrink-0 rounded-full border-0 px-2 py-0.5 text-[11px] font-bold"
                      style={{ backgroundColor: SIT[sit].color + '22', color: SIT[sit].color }}
                    />
                  ) : (
                    <span className="shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold"
                      style={{ backgroundColor: SIT[sit].color + '22', color: SIT[sit].color }}>
                      {SIT[sit].label}
                    </span>
                  )}
                  {evento && (
                    <Link to={`${linkBase}/${evento.id}`} title="Ver evento"
                      className="hidden shrink-0 items-center gap-1 text-xs font-medium text-primary hover:underline sm:inline-flex">
                      <ExternalLink className="h-3.5 w-3.5" />
                    </Link>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Legenda */}
      <div className="flex flex-wrap gap-4 pt-1 text-xs text-muted-foreground">
        {ORDEM.map((s) => (
          <span key={s} className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: SIT[s].color }} /> {SIT[s].label}
          </span>
        ))}
      </div>
    </div>
  );
}
