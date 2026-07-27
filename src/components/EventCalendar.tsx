import { useState, createContext, useContext, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import { getDay, getDaysInMonth, isSameDay, parseISO } from 'date-fns';
import { ChevronLeftIcon, ChevronRightIcon, Check, ChevronsUpDown } from 'lucide-react';
import { create } from 'zustand';
import type { DbAction, DbEvent } from '@/lib/supabase-store';
import { getCategoryColor } from '@/lib/types';

// --- Zustand store ---
type CalendarMonth = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11;

type CalendarState = {
  month: CalendarMonth;
  year: number;
  setMonth: (m: CalendarMonth) => void;
  setYear: (y: number) => void;
};

const useCalendarStore = create<CalendarState>((set) => ({
  month: new Date().getMonth() as CalendarMonth,
  year: new Date().getFullYear(),
  setMonth: (month) => set({ month }),
  setYear: (year) => set({ year }),
}));

// --- Helpers ---
const monthsForLocale = (locale: Intl.LocalesArgument) => {
  const fmt = new Intl.DateTimeFormat(locale, { month: 'long' });
  return [...Array(12).keys()].map((m) => fmt.format(new Date(2021, m)));
};

const daysForLocale = (locale: Intl.LocalesArgument, startDay: number) => {
  const weekdays: string[] = [];
  const base = new Date(2024, 0, startDay);
  for (let i = 0; i < 7; i++) {
    weekdays.push(new Intl.DateTimeFormat(locale, { weekday: 'short' }).format(base));
    base.setDate(base.getDate() + 1);
  }
  return weekdays;
};

const statusColor = (status: string) => {
  if (status === 'Concluído') return 'hsl(142 40% 40%)';            // verde R3
  if (status === 'Iniciado') return 'hsl(var(--muted-foreground))'; // neutro (branco não aparece)
  return 'hsl(6 64% 50%)';                                          // vermelho R3 (Pendente)
};

// --- Combobox ---
type ComboboxProps = {
  value: string;
  setValue: (v: string) => void;
  data: { value: string; label: string }[];
  labels: { button: string; empty: string; search: string };
  className?: string;
};

const Combobox = ({ value, setValue, data, labels, className }: ComboboxProps) => {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="outline" role="combobox" aria-expanded={open} className={cn('justify-between capitalize', className)}>
          {value ? data.find((i) => i.value === value)?.label : labels.button}
          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-48 p-0">
        <Command filter={(val, search) => {
          const label = data.find((i) => i.value === val)?.label;
          return label?.toLowerCase().includes(search.toLowerCase()) ? 1 : 0;
        }}>
          <CommandInput placeholder={labels.search} />
          <CommandList>
            <CommandEmpty>{labels.empty}</CommandEmpty>
            <CommandGroup>
              {data.map((item) => (
                <CommandItem key={item.value} value={item.value} onSelect={(v) => { setValue(v === value ? '' : v); setOpen(false); }} className="capitalize">
                  <Check className={cn('mr-2 h-4 w-4', value === item.value ? 'opacity-100' : 'opacity-0')} />
                  {item.label}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
};

// --- Main component ---
type EventCalendarProps = {
  acoes: DbAction[];
  eventosMap: Record<string, DbEvent>;
};

export default function EventCalendar({ acoes, eventosMap }: EventCalendarProps) {
  const { month, year, setMonth, setYear } = useCalendarStore();
  const locale: Intl.LocalesArgument = 'pt-BR';
  const startDay = 0;
  const [expandedDays, setExpandedDays] = useState<Set<number>>(new Set());

  const daysInMonth = getDaysInMonth(new Date(year, month, 1));
  const firstDay = (getDay(new Date(year, month, 1)) - startDay + 7) % 7;

  // Previous month fill
  const prevMonth = month === 0 ? 11 : month - 1;
  const prevMonthYear = month === 0 ? year - 1 : year;
  const prevMonthDays = getDaysInMonth(new Date(prevMonthYear, prevMonth, 1));

  // Next month fill
  const remainingDays = (7 - ((firstDay + daysInMonth) % 7)) % 7;

  // Year range
  const currentYear = new Date().getFullYear();
  const startYear = currentYear - 2;
  const endYear = currentYear + 3;

  const handlePrev = () => {
    if (month === 0) { setMonth(11); setYear(year - 1); }
    else setMonth((month - 1) as CalendarMonth);
  };
  const handleNext = () => {
    if (month === 11) { setMonth(0); setYear(year + 1); }
    else setMonth((month + 1) as CalendarMonth);
  };

  const toggleExpandDay = (day: number) => {
    setExpandedDays(prev => {
      const next = new Set(prev);
      if (next.has(day)) next.delete(day);
      else next.add(day);
      return next;
    });
  };

  const acoesByDay = (day: number) =>
    acoes.filter((a) => a.delivery_date && isSameDay(parseISO(a.delivery_date), new Date(year, month, day)));

  return (
    <TooltipProvider delayDuration={200}>
      <div className="space-y-4">
        {/* Header: pickers + pagination */}
        <div className="flex flex-wrap items-center gap-2">
          <Combobox
            value={month.toString()}
            setValue={(v) => setMonth(Number(v) as CalendarMonth)}
            data={monthsForLocale(locale).map((m, i) => ({ value: i.toString(), label: m }))}
            labels={{ button: 'Selecionar mês', empty: 'Nenhum encontrado', search: 'Buscar...' }}
            className="w-40"
          />
          <Combobox
            value={year.toString()}
            setValue={(v) => setYear(Number(v))}
            data={Array.from({ length: endYear - startYear + 1 }, (_, i) => ({ value: (startYear + i).toString(), label: (startYear + i).toString() }))}
            labels={{ button: 'Selecionar ano', empty: 'Nenhum encontrado', search: 'Buscar...' }}
            className="w-28"
          />
          <div className="flex items-center gap-1 ml-auto">
            <Button onClick={handlePrev} variant="ghost" size="icon"><ChevronLeftIcon className="h-4 w-4" /></Button>
            <Button onClick={handleNext} variant="ghost" size="icon"><ChevronRightIcon className="h-4 w-4" /></Button>
          </div>
        </div>

        {/* Weekday header */}
        <div className="grid grid-cols-7 gap-px">
          {daysForLocale(locale, startDay).map((d) => (
            <div key={d} className="py-2 text-center text-xs font-semibold text-muted-foreground uppercase">{d}</div>
          ))}
        </div>

        {/* Days grid */}
        <div className="grid grid-cols-7 gap-px">
          {/* Prev month */}
          {Array.from({ length: firstDay }, (_, i) => (
            <div key={`prev-${i}`} className="min-h-24 rounded-lg border border-border/50 bg-muted/30 p-2 text-muted-foreground/50">
              <span className="text-xs">{prevMonthDays - firstDay + i + 1}</span>
            </div>
          ))}

          {/* Current month */}
          {Array.from({ length: daysInMonth }, (_, i) => {
            const day = i + 1;
            const dayAcoes = acoesByDay(day);
            const isToday = isSameDay(new Date(year, month, day), new Date());
            const isExpanded = expandedDays.has(day);
            const displayAcoes = isExpanded ? dayAcoes : dayAcoes.slice(0, 3);
            return (
              <div key={day} className={cn('min-h-24 rounded-lg border p-2 transition-colors', isToday ? 'border-primary bg-primary/5' : 'border-border/50')}>
                <span className={cn('text-xs font-medium', isToday ? 'text-primary font-bold' : 'text-foreground')}>{day}</span>
                <div className="mt-1 space-y-0.5">
                  {displayAcoes.map((acao) => {
                    const evento = eventosMap[acao.event_id];
                    const catColor = getCategoryColor((evento as any)?.event_category);
                    return (
                      <Tooltip key={acao.id}>
                        <TooltipTrigger asChild>
                          <Link
                            to={evento ? `/eventos/${evento.id}` : '#'}
                            className="flex items-center gap-1 rounded px-1 py-0.5 text-[10px] leading-tight truncate transition-colors"
                            style={{ borderLeft: catColor ? `3px solid ${catColor}` : undefined }}
                            onMouseEnter={(e) => {
                              if (catColor) (e.currentTarget as HTMLElement).style.backgroundColor = catColor + '20';
                            }}
                            onMouseLeave={(e) => {
                              (e.currentTarget as HTMLElement).style.backgroundColor = '';
                            }}
                          >
                            <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: statusColor(acao.status) }} />
                            <span className="truncate text-foreground">{acao.what_to_do || '(sem descrição)'}</span>
                          </Link>
                        </TooltipTrigger>
                        <TooltipContent side="top" className="max-w-xs">
                          <p className="font-semibold">{acao.what_to_do || '(sem descrição)'}</p>
                          {evento && <p className="text-xs text-muted-foreground">{evento.name}</p>}
                        </TooltipContent>
                      </Tooltip>
                    );
                  })}
                  {dayAcoes.length > 3 && !isExpanded && (
                    <button
                      onClick={() => toggleExpandDay(day)}
                      className="text-[10px] text-primary font-semibold pl-1 hover:underline cursor-pointer"
                    >
                      +{dayAcoes.length - 3} mais
                    </button>
                  )}
                  {isExpanded && dayAcoes.length > 3 && (
                    <button
                      onClick={() => toggleExpandDay(day)}
                      className="text-[10px] text-muted-foreground font-semibold pl-1 hover:underline cursor-pointer"
                    >
                      recolher
                    </button>
                  )}
                </div>
              </div>
            );
          })}

          {/* Next month */}
          {Array.from({ length: remainingDays }, (_, i) => (
            <div key={`next-${i}`} className="min-h-24 rounded-lg border border-border/50 bg-muted/30 p-2 text-muted-foreground/50">
              <span className="text-xs">{i + 1}</span>
            </div>
          ))}
        </div>

        {/* Legend */}
        <div className="flex flex-wrap gap-4 text-xs text-muted-foreground pt-2">
          <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: 'hsl(6 64% 50%)' }} /> Pendente</span>
          <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: 'hsl(var(--muted-foreground))' }} /> Iniciado</span>
          <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: 'hsl(142 40% 40%)' }} /> Concluído</span>
        </div>
      </div>
    </TooltipProvider>
  );
}
