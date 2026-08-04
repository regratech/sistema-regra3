import { useState, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { format, parseISO, addDays } from 'date-fns';
import { getAcoes, getAcoesByUser, getEvento, updateAcao, getAllOwners, getMyMembers, seedIfEmpty, DbAction, DbEvent } from '@/lib/supabase-store';
import { getAllCategories, getCategoryColor } from '@/lib/types';
import { useEventCategories } from '@/hooks/use-event-categories';
import { CalendarDays, CheckCircle2, ChevronDown, ChevronUp, List, LayoutGrid, AlertTriangle, Search, Users } from 'lucide-react';
import { toast } from 'sonner';
import EventCalendar, { CalendarNav, CalendarSummary } from '@/components/EventCalendar';
import { useIsAdmin } from '@/hooks/use-is-admin';
import { useMembership } from '@/hooks/use-membership';
import { useAuth } from '@/contexts/AuthContext';
import AdminUserPicker from '@/components/AdminUserPicker';
import BarraFixa from '@/components/BarraFixa';
import ResponsavelPicker, { ResponsavelFilter, SEM_RESPONSAVEL } from '@/components/ResponsavelPicker';
import { useAdminSelectedUser } from '@/hooks/use-admin-selected-user';

type ViewMode = 'kanban' | 'list' | 'calendar';
const KANBAN_COLS = ['Atrasado', 'Pendente', 'Iniciado', 'Concluído'] as const;

function catInfo(key?: string | null) {
  if (!key) return null;
  const def = getAllCategories()[key];
  return def ? { color: def.color, label: def.shortLabel } : null;
}

export default function ProximasAcoesPage() {
  // 0 = Todos (padrão). >0 = próximos N dias. Preferência lembrada entre sessões.
  const [rangeFilter, setRangeFilterState] = useState<number>(() => {
    try { return Number(localStorage.getItem('r3.rangeFilter')) || 0; } catch { return 0; }
  });
  const setRangeFilter = (n: number) => {
    setRangeFilterState(n);
    try { localStorage.setItem('r3.rangeFilter', String(n)); } catch { /* segue em memória */ }
  };
  // Lista: cada etapa é uma seção recolhível. Concluído começa fechado.
  const [openSections, setOpenSections] = useState<Record<string, boolean>>({
    Atrasado: true, Pendente: true, Iniciado: true, Concluído: false,
  });
  // Visão preferida (kanban/lista/calendário) lembrada entre sessões.
  const [viewMode, setViewModeState] = useState<ViewMode>(() => {
    try {
      const v = localStorage.getItem('r3.viewMode') as ViewMode | null;
      return v === 'kanban' || v === 'list' || v === 'calendar' ? v : 'kanban';
    } catch { return 'kanban'; }
  });
  const setViewMode = (m: ViewMode) => {
    setViewModeState(m);
    try { localStorage.setItem('r3.viewMode', m); } catch { /* segue em memória */ }
  };
  const [dragOverCol, setDragOverCol] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const { isAdmin } = useIsAdmin();
  const { user } = useAuth();
  useEventCategories(); // popula o mapa dinâmico de cores/labels das categorias
  const { isMember, isEditor, isTeamAdmin, name: myName, ownerId, loading: membershipLoading } = useMembership();
  // "Editor pleno" = dono/admin ou membro admin da equipe: edita tudo do buffet.
  const isFullEditor = !isMember || isTeamAdmin;
  // Atribuir responsável e gerenciar campanhas: só editor pleno.
  const canAssign = isFullEditor;
  // Editar UMA ação: editor pleno edita qualquer; editor comum só as dele (responsável).
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const canEditAcao = (acao: DbAction) => isFullEditor || (isEditor && (((acao as any).responsible as string) || '') === (myName || ''));
  // Membro: por padrão vê só as ações em que ele é o responsável ("ver tudo" desliga).
  const [soMinhas, setSoMinhas] = useState(true);
  // Dono/admin: filtro por responsável ('' = todos).
  const [responsavelFilter, setResponsavelFilter] = useState('');
  // Persistido: o admin não perde o usuário ao trocar de aba.
  const [adminUserId, setAdminUserId] = useAdminSelectedUser();
  const queryClient = useQueryClient();

  // Admin: lista de usuários (com foto) para escolher de quem ver as ações.
  const { data: owners = [] } = useQuery({ queryKey: ['admin-owners'], enabled: isAdmin, queryFn: getAllOwners });

  // Equipe do buffet efetivo (para atribuir/filtrar por responsável). Só dono/admin.
  const effectiveOwnerId = isAdmin ? adminUserId : (isMember ? ownerId : user?.id ?? null);
  const { data: teamMembers = [] } = useQuery({
    queryKey: ['members', effectiveOwnerId],
    enabled: !isMember && !!effectiveOwnerId,
    queryFn: () => getMyMembers(effectiveOwnerId!),
  });
  const ownerName = isAdmin
    ? (owners.find((o) => o.user_id === adminUserId)?.name || '')
    : ((user?.user_metadata?.nome as string) || user?.email?.split('@')[0] || '');
  const responsibleNames = useMemo(
    () => Array.from(new Set([ownerName, ...teamMembers.map((m) => m.name)].filter(Boolean))) as string[],
    [ownerName, teamMembers],
  );

  // Atribui responsável a uma ação (dono/admin), com feedback otimista.
  const assignResponsible = async (id: string, name: string) => {
    queryClient.setQueryData<{ acoes: DbAction[]; eventosMap: Record<string, DbEvent> }>(
      acoesKey,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (old) => old ? { ...old, acoes: old.acoes.map((a) => (a.id === id ? ({ ...a, responsible: name } as any) : a)) } : old,
    );
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      await updateAcao(id, { responsible: name } as any);
    } catch (e) {
      toast.error((e as Error).message || 'Erro ao atribuir responsável.');
    }
    queryClient.invalidateQueries({ queryKey: acoesKey });
  };

  const acoesKey = ['proximas-acoes', isAdmin ? (adminUserId ?? 'none') : (isMember ? ownerId : 'self')];

  const { data, isLoading: loading } = useQuery({
    queryKey: acoesKey,
    // Espera resolver se é membro (evita buscar antes de saber o dono).
    enabled: isAdmin ? !!adminUserId : !membershipLoading,
    queryFn: async () => {
      // Admin abrindo direto: garante que o calendário-modelo do usuário exista.
      if (isAdmin && adminUserId) await seedIfEmpty(adminUserId);
      // Membro busca explicitamente as ações do DONO (nada de dado próprio misturado).
      const allAcoes = isAdmin && adminUserId
        ? await getAcoesByUser(adminUserId)
        : isMember && ownerId
          ? await getAcoesByUser(ownerId)
          : await getAcoes();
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

  // Carga de trabalho por responsável (semáforo no seletor), calculada das ações
  // já carregadas: verde = tem aberta, cinza = só concluídas, vermelho = nada.
  const workload = useMemo(() => {
    const m: Record<string, { abertas: number; concluidas: number }> = {};
    acoes.forEach((a) => {
      if (a.hidden) return;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const nome = ((a as any).responsible as string) || '';
      if (!nome) return;
      const alvo = (m[nome] ||= { abertas: 0, concluidas: 0 });
      if (a.status === 'Concluído') alvo.concluidas++;
      else alvo.abertas++;
    });
    return m;
  }, [acoes]);

  const todayStr = format(new Date(), 'yyyy-MM-dd');
  const endStr = format(addDays(new Date(), rangeFilter || 0), 'yyyy-MM-dd');

  const isPast = (a: DbAction) => !!a.delivery_date && a.delivery_date < todayStr;
  // Atrasado: ainda pendente (não iniciado) e com a data já passada.
  const isAtrasado = (a: DbAction) => a.status === 'Pendente' && isPast(a);

  const relevantAcoes = useMemo(() => {
    const q = search.trim().toLowerCase();
    return acoes.filter(a => {
      if (!a.delivery_date || a.hidden) return false;
      const evento = eventosMap[a.event_id];
      if (evento && !evento.has_actions) return false;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const resp = ((a as any).responsible as string) || '';
      // Membro em "minhas": só ações onde ele é o responsável.
      if (isMember && soMinhas && resp !== myName) return false;
      // Dono/admin: filtro por responsável ('__none__' = sem responsável).
      if (responsavelFilter === SEM_RESPONSAVEL) { if (resp !== '') return false; }
      else if (responsavelFilter && resp !== responsavelFilter) return false;
      // Busca: texto da ação, categoria, evento e também o responsável.
      if (q && !`${a.what_to_do} ${a.category_key} ${evento?.name ?? ''} ${resp}`.toLowerCase().includes(q)) return false;
      if (rangeFilter === 0) return true; // Todos
      const inRange = a.delivery_date >= todayStr && a.delivery_date <= endStr;
      const overduePending = a.delivery_date < todayStr && a.status !== 'Concluído';
      return inRange || overduePending;
    }).sort((a, b) => (a.delivery_date || '').localeCompare(b.delivery_date || '')); // data mais antiga primeiro
  }, [acoes, rangeFilter, todayStr, endStr, eventosMap, search, isMember, soMinhas, myName, responsavelFilter]);

  // Ações para o CALENDÁRIO: aplica só os filtros de escopo (membro / responsável),
  // sem período nem busca (o calendário mostra o mês inteiro).
  const calendarAcoes = useMemo(
    () => acoes.filter((a) => {
      if (!a.delivery_date || a.hidden) return false;
      const evento = eventosMap[a.event_id];
      if (evento && !evento.has_actions) return false;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const resp = ((a as any).responsible as string) || '';
      if (isMember && soMinhas && resp !== myName) return false;
      if (responsavelFilter === SEM_RESPONSAVEL) { if (resp !== '') return false; }
      else if (responsavelFilter && resp !== responsavelFilter) return false;
      return true;
    }),
    [acoes, eventosMap, isMember, soMinhas, myName, responsavelFilter],
  );

  // Kanban: Atrasado (pendente + vencido) vem antes de Pendente.
  const byStatus = useMemo(() => {
    const m: Record<string, DbAction[]> = { Atrasado: [], Pendente: [], Iniciado: [], Concluído: [] };
    relevantAcoes.forEach(a => {
      if (isAtrasado(a)) m.Atrasado.push(a);
      else if (a.status === 'Concluído') m.Concluído.push(a);
      else if (a.status === 'Iniciado') m.Iniciado.push(a);
      else m.Pendente.push(a);
    });
    return m;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [relevantAcoes]);

  const changeStatus = async (id: string, newStatus: string) => {
    const alvo = (data?.acoes ?? []).find((a) => a.id === id);
    if (alvo && !canEditAcao(alvo)) return; // sem permissão para esta ação
    queryClient.setQueryData<{ acoes: DbAction[]; eventosMap: Record<string, DbEvent> }>(
      acoesKey,
      (old) =>
        old
          ? { ...old, acoes: old.acoes.map((a) => (a.id === id ? ({ ...a, status: newStatus } as DbAction) : a)) }
          : old
    );
    try {
      await updateAcao(id, { status: newStatus });
      if (newStatus === 'Concluído') toast.success('Tarefa concluída! 🎉');
    } catch (e) {
      toast.error((e as Error).message || 'Erro ao atualizar o status.');
    }
    queryClient.invalidateQueries({ queryKey: acoesKey });
  };

  const statusClass = (s: string) => {
    if (s === 'Concluído') return 'status-concluido';
    if (s === 'Iniciado') return 'status-iniciado';
    return 'status-pendente';
  };
  // Uma cor por status: concluído cinza, pendente amarelo, iniciado branco.
  // O atraso é prazo, não status — antes ele repintava o cartão e duas ações
  // "Pendente" ficavam de cores diferentes. Agora sai marcado na data.
  const rowClass = (acao: DbAction) => {
    if (acao.status === 'Concluído') return 'row-concluido';
    if (acao.status === 'Pendente') return 'row-pendente';
    return '';
  };

  const classeDaData = (acao: DbAction) =>
    isAtrasado(acao) ? 'text-destructive font-semibold' : '';

  const eventoBadge = (evento?: DbEvent) => (
    <span className="rounded-md bg-primary/12 px-2 py-0.5 text-xs font-bold text-primary">
      {evento?.name || 'Evento removido'}
    </span>
  );
  const catBadge = (evento?: DbEvent) => {
    const info = catInfo((evento as any)?.event_category);
    if (!info) return null;
    return (
      <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold"
        style={{ backgroundColor: `${info.color}22`, color: info.color }}>
        <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: info.color }} />
        {info.label}
      </span>
    );
  };

  const statusSelect = (acao: DbAction) =>
    canEditAcao(acao) ? (
      <select
        value={acao.status}
        onChange={(e) => changeStatus(acao.id, e.target.value)}
        className={`shrink-0 rounded-full border-0 px-3 py-1 text-xs font-bold cursor-pointer ${statusClass(acao.status)}`}
      >
        <option value="Pendente">Pendente</option>
        <option value="Iniciado">Iniciado</option>
        <option value="Concluído">Concluído</option>
      </select>
    ) : (
      // Somente leitura: mostra o status sem permitir alterar.
      <span className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold ${statusClass(acao.status)}`}>
        {acao.status}
      </span>
    );

  // Responsável pela ação: dono/admin editam (busca); demais veem um selo.
  const responsavelControl = (acao: DbAction) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const current = ((acao as any).responsible as string) || '';
    return (
      <ResponsavelPicker
        value={current}
        options={responsibleNames}
        canEdit={canAssign}
        workload={workload}
        onChange={(name) => assignResponsible(acao.id, name)}
        className="shrink-0"
      />
    );
  };

  // Linha da LISTA (retângulo colorido por status).
  const renderRow = (acao: DbAction) => {
    const evento = eventosMap[acao.event_id];
    const atrasado = isAtrasado(acao);
    return (
      <div key={acao.id} className={`glass rounded-xl p-3.5 ${rowClass(acao)}`}>
        <div className="mb-1.5 flex flex-wrap items-center gap-2">
          {eventoBadge(evento)}
          {catBadge(evento)}
          {atrasado && (
            <span className="inline-flex items-center gap-1 rounded-full bg-destructive/12 px-2 py-0.5 text-[11px] font-semibold text-destructive">
              <AlertTriangle className="h-3 w-3" /> Atrasado
            </span>
          )}
        </div>
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-foreground">{acao.what_to_do || '(sem descrição)'}</p>
            <p className="text-xs text-muted-foreground">
              {acao.category_key} ·{' '}
              <span className={classeDaData(acao)} title={isAtrasado(acao) ? 'Entrega atrasada' : undefined}>
                {acao.delivery_date ? format(parseISO(acao.delivery_date), 'dd/MM/yyyy') : '—'}
              </span>
            </p>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            {responsavelControl(acao)}
            {statusSelect(acao)}
            {evento && (
              <Link to={`/eventos/${evento.id}`} className="hidden text-xs font-medium text-primary hover:underline sm:inline">
                Ver evento
              </Link>
            )}
          </div>
        </div>
      </div>
    );
  };

  // Card do KANBAN (arrastável).
  const renderKanbanCard = (acao: DbAction) => {
    const evento = eventosMap[acao.event_id];
    const atrasado = isAtrasado(acao);
    const color = getCategoryColor((evento as any)?.event_category);
    // Sem fundo vermelho de atraso: o cartão já avisa pelo ícone e pela data em
    // destaque — repintar tudo faria duas ações do mesmo status parecerem
    // coisas diferentes.
    return (
      <div
        key={acao.id}
        draggable={canEditAcao(acao)}
        onDragStart={canEditAcao(acao) ? (e) => e.dataTransfer.setData('text/plain', acao.id) : undefined}
        className={`glass rounded-lg p-3 shadow-sm transition-shadow hover:shadow-md ${canEditAcao(acao) ? 'cursor-grab active:cursor-grabbing' : ''} ${rowClass(acao)}`}
        style={{ borderLeft: color ? `3px solid ${color}` : undefined }}
      >
        <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
          {eventoBadge(evento)}
          {atrasado && <AlertTriangle className="h-3.5 w-3.5 text-destructive" />}
        </div>
        <p className="text-sm font-semibold text-foreground">{acao.what_to_do || '(sem descrição)'}</p>
        <p className="mt-0.5 truncate text-xs text-muted-foreground">{acao.category_key}</p>
        <div className="mt-2 flex items-center justify-between">
          {catBadge(evento)}
          <span className={`text-[11px] font-semibold ${isPast(acao) && acao.status !== 'Concluído' ? 'text-destructive' : 'text-muted-foreground'}`}>
            {acao.delivery_date ? format(parseISO(acao.delivery_date), 'dd/MM') : '—'}
          </span>
        </div>
        {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
        {(canAssign || (acao as any).responsible) && (
          <div className="mt-2 border-t border-border/60 pt-2">
            {responsavelControl(acao)}
          </div>
        )}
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

  const viewBtn = (mode: ViewMode, Icon: typeof List, title: string) => (
    <button
      onClick={() => setViewMode(mode)}
      className={`rounded-lg p-2 transition-colors ${viewMode === mode ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-accent'}`}
      title={title}
    >
      <Icon className="h-4 w-4" />
    </button>
  );

  return (
    <div className="max-w-7xl px-4 pb-6 md:px-8 animate-fade-in">
      <BarraFixa>
      <h1 className="mb-3 text-2xl font-bold text-foreground lg:hidden">Próximas Ações</h1>

      <div className="flex flex-wrap items-center gap-3">
        {isAdmin && <AdminUserPicker owners={owners} value={adminUserId} onChange={setAdminUserId} />}
        {isMember && (
          <div className="inline-flex overflow-hidden rounded-lg border border-border">
            <button
              type="button"
              onClick={() => setSoMinhas(true)}
              className={`px-3 py-2 text-sm font-medium transition-colors ${soMinhas ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-accent'}`}
            >
              Minhas ações
            </button>
            <button
              type="button"
              onClick={() => setSoMinhas(false)}
              className={`px-3 py-2 text-sm font-medium transition-colors ${!soMinhas ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-accent'}`}
            >
              Ver tudo
            </button>
          </div>
        )}
        {canAssign && responsibleNames.length > 0 && (
          <ResponsavelFilter value={responsavelFilter} options={responsibleNames} onChange={setResponsavelFilter} />
        )}
        {viewMode !== 'calendar' && (
          <select
            value={rangeFilter}
            onChange={e => setRangeFilter(Number(e.target.value))}
            className="glass-input rounded-lg px-4 py-2.5 text-sm font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
          >
            <option value={0}>Todos os períodos</option>
            <option value={7}>Próximos 7 dias</option>
            <option value={15}>Próximos 15 dias</option>
            <option value={30}>Próximos 30 dias</option>
          </select>
        )}
        {viewMode !== 'calendar' && (
          <div className="relative min-w-[170px] flex-1 sm:max-w-xs">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar ação..."
              className="glass-input w-full rounded-lg py-2.5 pl-9 pr-3 text-sm font-medium text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
          </div>
        )}
        {viewMode === 'calendar' && <CalendarNav />}
        {viewMode === 'calendar' && <CalendarSummary acoes={calendarAcoes} />}
        <div className="ml-auto flex items-center gap-1">
          {viewBtn('kanban', LayoutGrid, 'Kanban')}
          {viewBtn('list', List, 'Lista')}
          {viewBtn('calendar', CalendarDays, 'Calendário')}
        </div>
      </div>
      </BarraFixa>

      {isAdmin && !adminUserId ? (
        <div className="glass rounded-2xl p-12 text-center">
          <Users className="mx-auto mb-4 h-12 w-12 text-muted-foreground/50" />
          <p className="text-lg font-semibold text-muted-foreground">Selecione um usuário para ver as ações</p>
        </div>
      ) : viewMode === 'calendar' ? (
        <EventCalendar acoes={calendarAcoes} eventosMap={eventosMap} onStatusChange={changeStatus} canEditAcao={canEditAcao} />
      ) : viewMode === 'kanban' ? (
        relevantAcoes.length === 0 ? (
          <div className="glass rounded-2xl p-12 text-center">
            <CalendarDays className="mx-auto mb-4 h-12 w-12 text-muted-foreground/50" />
            <p className="text-lg font-semibold text-muted-foreground">Nenhuma ação encontrada</p>
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {KANBAN_COLS.map((col) => (
              <div
                key={col}
                onDragOver={(e) => { e.preventDefault(); if (dragOverCol !== col) setDragOverCol(col); }}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOverCol(null);
                  const id = e.dataTransfer.getData('text/plain');
                  if (id) changeStatus(id, col === 'Atrasado' ? 'Pendente' : col);
                }}
                className={`rounded-xl border p-3 transition-colors ${dragOverCol === col ? 'border-primary bg-primary/[0.05]' : 'border-border bg-muted/20'}`}
              >
                <div className="mb-3 flex items-center justify-between">
                  <span className={`rounded-full px-3 py-1 text-xs font-bold ${col === 'Atrasado' ? 'bg-destructive/15 text-destructive' : statusClass(col)}`}>{col}</span>
                  <span className="text-xs font-semibold text-muted-foreground">{byStatus[col].length}</span>
                </div>
                <div className="space-y-2">
                  {byStatus[col].length === 0 ? (
                    <p className="rounded-lg border border-dashed border-border px-3 py-6 text-center text-xs text-muted-foreground">
                      Arraste ações para cá
                    </p>
                  ) : (
                    byStatus[col].map((acao) => renderKanbanCard(acao))
                  )}
                </div>
              </div>
            ))}
          </div>
        )
      ) : relevantAcoes.length === 0 ? (
        <div className="glass rounded-2xl p-12 text-center">
          <CalendarDays className="mx-auto mb-4 h-12 w-12 text-muted-foreground/50" />
          <p className="text-lg font-semibold text-muted-foreground">Nenhuma ação encontrada</p>
        </div>
      ) : (
        <div className="space-y-6">
          {([
            { key: 'Atrasado', label: 'Atrasados', color: 'text-destructive', dot: 'bg-destructive' },
            { key: 'Pendente', label: 'Pendentes', color: 'text-amber-600 dark:text-amber-400', dot: 'bg-amber-500' },
            { key: 'Iniciado', label: 'Iniciados', color: 'text-foreground', dot: 'bg-foreground/60' },
            { key: 'Concluído', label: 'Concluídas', color: 'text-muted-foreground', dot: 'bg-muted-foreground' },
          ] as const).map(({ key, label, color, dot }) => {
            const items = byStatus[key];
            if (items.length === 0) return null;
            const open = openSections[key];
            return (
              <div key={key}>
                <button
                  onClick={() => setOpenSections((p) => ({ ...p, [key]: !p[key] }))}
                  className={`mb-3 inline-flex items-center gap-2 text-sm font-bold transition-opacity hover:opacity-80 ${color}`}
                >
                  {key === 'Atrasado' ? <AlertTriangle className="h-4 w-4" />
                    : key === 'Concluído' ? <CheckCircle2 className="h-4 w-4" />
                    : <span className={`h-2.5 w-2.5 rounded-full ${dot}`} />}
                  {label} ({items.length})
                  {open ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                </button>
                {open && (
                  <div className={`space-y-2 ${key === 'Concluído' ? 'opacity-80' : ''}`}>
                    {items.map((acao) => renderRow(acao))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
