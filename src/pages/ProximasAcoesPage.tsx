import { useState, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { format, parseISO, addDays } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { getAcoes, getEvento, updateAcao, DbAction, DbEvent } from '@/lib/supabase-store';
import { getCategoryColor } from '@/lib/types';
import { CalendarDays, CheckCircle2, ChevronDown, ChevronUp, List } from 'lucide-react';
import { toast } from 'sonner';
import EventCalendar from '@/components/EventCalendar';

export default function ProximasAcoesPage() {
  const [rangeFilter, setRangeFilter] = useState<number>(30);
  const [showConcluidas, setShowConcluidas] = useState(false);
  const [viewMode, setViewMode] = useState<'list' | 'calendar'>('list');
  const queryClient = useQueryClient();

  const { data, isLoading: loading } = useQuery({
    queryKey: ['proximas-acoes'],
    queryFn: async () => {
      const allAcoes = await getAcoes();
      const eventIds = [...new Set(allAcoes.map((a) => a.event_id))];
      const map: Record<string, DbEvent> = {};
      await Promise.all(
        eventIds.map(async (eid) => {
          const ev = await getEvento(eid);
          if (ev) map[eid] = ev;
        })
      );
      return { acoes: allAcoes, eventosMap: map };
    },
  });
  const acoes = data?.acoes ?? [];
  const eventosMap = data?.eventosMap ?? {};

  const today = new Date();
  const todayStr = format(today, 'yyyy-MM-dd');
  const endStr = format(addDays(today, rangeFilter), 'yyyy-MM-dd');

  const relevantAcoes = useMemo(() => {
    return acoes.filter(a => {
      if (!a.delivery_date || a.hidden) return false;
      const evento = eventosMap[a.event_id];
      if (evento && !evento.has_actions) return false;
      const matchDate = a.delivery_date >= todayStr && a.delivery_date <= endStr;
      const isOverdue = a.delivery_date < todayStr && a.status !== 'Concluído';
      return matchDate || isOverdue;
    }).sort((a, b) => (a.delivery_date || '').localeCompare(b.delivery_date || ''));
  }, [acoes, rangeFilter, todayStr, endStr, eventosMap]);

  const pendentes = useMemo(() => relevantAcoes.filter(a => a.status !== 'Concluído'), [relevantAcoes]);
  const concluidas = useMemo(() => relevantAcoes.filter(a => a.status === 'Concluído'), [relevantAcoes]);

  const changeStatus = async (id: string, newStatus: string) => {
    // Atualização otimista no cache (UI instantânea)
    queryClient.setQueryData<{ acoes: DbAction[]; eventosMap: Record<string, DbEvent> }>(
      ['proximas-acoes'],
      (old) =>
        old
          ? { ...old, acoes: old.acoes.map((a) => (a.id === id ? ({ ...a, status: newStatus } as DbAction) : a)) }
          : old
    );
    await updateAcao(id, { status: newStatus });
    if (newStatus === 'Concluído') toast.success('Tarefa concluída! 🎉');
    queryClient.invalidateQueries({ queryKey: ['proximas-acoes'] });
  };

  const statusClass = (s: string) => {
    if (s === 'Concluído') return 'bg-success/15 text-success';
    if (s === 'Iniciado') return 'bg-primary/15 text-primary';
    return 'bg-warning/15 text-warning';
  };

  const renderAcaoCard = (acao: DbAction, i: number) => {
    const evento = eventosMap[acao.event_id];
    const overdue = acao.delivery_date && acao.delivery_date < todayStr && acao.status !== 'Concluído';
    return (
      <div
        key={acao.id}
        className={`glass rounded-xl p-4 flex flex-col sm:flex-row sm:items-center gap-3 animate-fade-in ${overdue ? 'overdue-row' : ''}`}
        style={{
          animationDelay: `${i * 40}ms`,
          borderLeft: getCategoryColor((evento as any)?.event_category) ? `4px solid ${getCategoryColor((evento as any)?.event_category)}` : undefined,
        }}
      >
        <div className="flex-1 min-w-0">
          <p className="text-sm font-bold text-foreground truncate">{acao.what_to_do || '(sem descrição)'}</p>
          <p className="text-xs text-muted-foreground mt-0.5">
            {acao.category_key} · {evento?.name || 'Evento removido'}
          </p>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <span className="text-xs font-semibold text-muted-foreground">
            {acao.delivery_date ? format(parseISO(acao.delivery_date), "dd/MM/yyyy") : '—'}
          </span>
          <select
            value={acao.status}
            onChange={(e) => changeStatus(acao.id, e.target.value)}
            className={`rounded-full px-3 py-1 text-xs font-bold border-0 cursor-pointer ${statusClass(acao.status)}`}
          >
            <option value="Pendente">Pendente</option>
            <option value="Iniciado">Iniciado</option>
            <option value="Concluído">Concluído</option>
          </select>
          {evento && (
            <Link to={`/eventos/${evento.id}`} className="text-xs font-medium text-primary hover:underline">
              Ver evento
            </Link>
          )}
        </div>
      </div>
    );
  };

  if (loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl px-4 py-6 md:px-8 animate-fade-in">
      <h1 className="mb-6 text-2xl font-bold text-foreground">Próximas Ações</h1>

      <div className="mb-6 flex flex-wrap items-center gap-3">
        {viewMode === 'list' && (
          <select
            value={rangeFilter}
            onChange={e => setRangeFilter(Number(e.target.value))}
            className="glass-input rounded-lg px-4 py-2.5 text-sm font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
          >
            <option value={7}>Próximos 7 dias</option>
            <option value={15}>Próximos 15 dias</option>
            <option value={30}>Próximos 30 dias</option>
          </select>
        )}
        <div className="flex items-center gap-1 ml-auto">
          <button
            onClick={() => setViewMode('list')}
            className={`rounded-lg p-2 transition-colors ${viewMode === 'list' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-accent'}`}
            title="Lista"
          >
            <List className="h-4 w-4" />
          </button>
          <button
            onClick={() => setViewMode('calendar')}
            className={`rounded-lg p-2 transition-colors ${viewMode === 'calendar' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-accent'}`}
            title="Calendário"
          >
            <CalendarDays className="h-4 w-4" />
          </button>
        </div>
      </div>

      {viewMode === 'calendar' ? (
        <EventCalendar acoes={acoes.filter(a => a.delivery_date && !a.hidden)} eventosMap={eventosMap} />
      ) : (
        <>
          {pendentes.length === 0 ? (
            <div className="glass rounded-2xl p-12 text-center">
              <CalendarDays className="mx-auto mb-4 h-12 w-12 text-muted-foreground/50" />
              <p className="text-lg font-semibold text-muted-foreground">Nenhuma ação pendente encontrada</p>
            </div>
          ) : (
            <div className="space-y-3">
              {pendentes.map((acao, i) => renderAcaoCard(acao, i))}
            </div>
          )}

          {concluidas.length > 0 && (
            <div className="mt-8">
              <button
                onClick={() => setShowConcluidas(p => !p)}
                className="mb-3 inline-flex items-center gap-2 text-sm font-semibold text-muted-foreground hover:text-foreground transition-colors"
              >
                <CheckCircle2 className="h-4 w-4" />
                Concluídas ({concluidas.length})
                {showConcluidas ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
              </button>

              {showConcluidas && (
                <div className="space-y-3 opacity-70">
                  {concluidas.map((acao, i) => renderAcaoCard(acao, i))}
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
