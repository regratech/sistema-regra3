// Próximas Ações das OPERAÇÕES — a fila do que fazer, entre todas as operações.
//
// Mesma tela das Próximas Ações de Ações de Vendas: três visões (kanban, lista
// e calendário), mesmos filtros (período, responsável, busca, "minhas ações"
// para membro) e as mesmas preferências lembradas entre sessões. O que muda é a
// origem: aqui as ações pertencem a operações, e a cor vem do TIPO do evento.
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { format, parseISO, addDays } from 'date-fns';
import { toast } from 'sonner';
import { useIsAdmin } from '@/hooks/use-is-admin';
import { useMembership } from '@/hooks/use-membership';
import { useOperacoesEscopo } from '@/hooks/use-operacoes-escopo';
import { getMyMembers } from '@/lib/supabase-store';
import {
  getOperacoes, getTodasAcoes, getTipos, updateAcao,
  COR_TIPO_PADRAO, type OperacaoAcao, type Operacao,
} from '@/lib/operacoes-store';
import type { DbAction, DbEvent } from '@/lib/supabase-store';
import BarraFixa from '@/components/BarraFixa';
import AdminUserPicker from '@/components/AdminUserPicker';
import TipoPicker from '@/components/operacoes/TipoPicker';
import EventCalendar, { CalendarNav, CalendarSummary } from '@/components/EventCalendar';
import ResponsavelPicker, { ResponsavelFilter, SEM_RESPONSAVEL } from '@/components/ResponsavelPicker';
import {
  CalendarDays, CheckCircle2, ChevronDown, ChevronUp, List, LayoutGrid, AlertTriangle, Search, Users,
} from 'lucide-react';

type ViewMode = 'kanban' | 'list' | 'calendar';
const KANBAN_COLS = ['Atrasado', 'Pendente', 'Iniciado', 'Concluído'] as const;

export default function ProximasAcoesOperacoesPage() {
  // Preferências lembradas entre sessões, em chaves próprias — a visão daqui
  // não deve mexer na da tela de campanhas.
  const [rangeFilter, setRangeFilterState] = useState<number>(() => {
    try { return Number(localStorage.getItem('r3.op.rangeFilter')) || 0; } catch { return 0; }
  });
  const setRangeFilter = (n: number) => {
    setRangeFilterState(n);
    try { localStorage.setItem('r3.op.rangeFilter', String(n)); } catch { /* segue em memória */ }
  };
  const [viewMode, setViewModeState] = useState<ViewMode>(() => {
    try {
      const v = localStorage.getItem('r3.op.viewMode') as ViewMode | null;
      return v === 'kanban' || v === 'list' || v === 'calendar' ? v : 'kanban';
    } catch { return 'kanban'; }
  });
  const setViewMode = (m: ViewMode) => {
    setViewModeState(m);
    try { localStorage.setItem('r3.op.viewMode', m); } catch { /* segue em memória */ }
  };
  const [openSections, setOpenSections] = useState<Record<string, boolean>>({
    Atrasado: true, Pendente: true, Iniciado: true, Concluído: false,
  });
  const [dragOverCol, setDragOverCol] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [soMinhas, setSoMinhas] = useState(true);
  const [responsavelFilter, setResponsavelFilter] = useState('');
  const [tipoFiltro, setTipoFiltro] = useState('');

  const { isAdmin } = useIsAdmin();
  const { isMember, isEditor, isTeamAdmin, name: myName } = useMembership();
  const isFullEditor = !isMember || isTeamAdmin;
  const canAssign = isFullEditor;
  const canEditAcao = (a: OperacaoAcao) =>
    isFullEditor || (isEditor && (a.responsible ?? '') === (myName ?? ''));

  const qc = useQueryClient();
  // Admin vê todos os buffets, então escolhe um; dono/membro já vêm escopados.
  const { buffetId, owners, adminUserId, setAdminUserId } = useOperacoesEscopo();
  const acoesKey = ['operacao-acoes-todas', buffetId];

  const { data: acoes = [], isLoading } = useQuery({
    queryKey: acoesKey, enabled: !!buffetId, queryFn: () => getTodasAcoes(buffetId),
  });
  const { data: operacoes = [] } = useQuery({
    queryKey: ['operacoes', buffetId], enabled: !!buffetId, queryFn: () => getOperacoes(buffetId),
  });
  const { data: tipos = [] } = useQuery({ queryKey: ['operacao-tipos'], queryFn: () => getTipos(false) });

  const { data: membros = [] } = useQuery({
    queryKey: ['membros', buffetId], enabled: !!buffetId, queryFn: () => getMyMembers(buffetId!),
  });
  const responsibleNames = useMemo(() => membros.map((m) => m.name), [membros]);

  const opPorId = useMemo(() => Object.fromEntries(operacoes.map((o) => [o.id, o])) as Record<string, Operacao>, [operacoes]);
  // Só os tipos que aparecem nas operações deste buffet — filtrar por um tipo
  // que ele não usa não leva a lugar nenhum.
  const tiposVisiveis = useMemo(
    () => tipos.filter((t) => operacoes.some((o) => o.tipo_key === t.key)),
    [tipos, operacoes],
  );
  const corDoTipo = (key?: string) => tipos.find((t) => t.key === key)?.color ?? COR_TIPO_PADRAO;
  const rotuloDoTipo = (key?: string) => tipos.find((t) => t.key === key)?.label ?? '';

  const todayStr = format(new Date(), 'yyyy-MM-dd');
  const endStr = format(addDays(new Date(), rangeFilter || 0), 'yyyy-MM-dd');
  const isPast = (a: OperacaoAcao) => !!a.delivery_date && a.delivery_date < todayStr;
  // Atrasado: ainda pendente (não iniciado) e com a data já passada.
  const isAtrasado = (a: OperacaoAcao) => a.status === 'Pendente' && isPast(a);

  /** Filtros de escopo (quem vê o quê) — valem também no calendário. */
  const noEscopo = (a: OperacaoAcao) => {
    // Ação órfã (operação excluída ou fora do buffet em foco) não aparece:
    // sem a operação, o cartão não diz de que evento é.
    if (!opPorId[a.operacao_id]) return false;
    // Ação oculta pelo buffet não entra na fila de trabalho.
    if (!a.delivery_date || a.hidden) return false;
    const resp = a.responsible ?? '';
    if (isMember && soMinhas && resp !== myName) return false;
    if (responsavelFilter === SEM_RESPONSAVEL) { if (resp !== '') return false; }
    else if (responsavelFilter && resp !== responsavelFilter) return false;
    if (tipoFiltro && opPorId[a.operacao_id]?.tipo_key !== tipoFiltro) return false;
    return true;
  };

  const relevantAcoes = useMemo(() => {
    const q = search.trim().toLowerCase();
    return acoes.filter((a) => {
      if (!noEscopo(a)) return false;
      const op = opPorId[a.operacao_id];
      if (q && !`${a.what_to_do} ${a.bloco} ${op?.name ?? ''} ${op?.cliente_nome ?? ''} ${a.responsible ?? ''}`.toLowerCase().includes(q)) return false;
      if (rangeFilter === 0) return true; // Todos
      const inRange = a.delivery_date! >= todayStr && a.delivery_date! <= endStr;
      const overduePending = a.delivery_date! < todayStr && a.status !== 'Concluído';
      return inRange || overduePending;
    }).sort((a, b) => (a.delivery_date ?? '').localeCompare(b.delivery_date ?? ''));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [acoes, rangeFilter, todayStr, endStr, opPorId, search, isMember, soMinhas, myName, responsavelFilter, tipoFiltro]);

  // Calendário: só os filtros de escopo (o mês inteiro, sem período nem busca).
  const calendarAcoes = useMemo(() => acoes.filter(noEscopo),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [acoes, isMember, soMinhas, myName, responsavelFilter, tipoFiltro, opPorId]);

  // A grade do calendário é a mesma das campanhas: traduz operação → evento.
  const paraCalendario = (lista: OperacaoAcao[]) =>
    lista.map((a) => ({
      id: a.id,
      event_id: a.operacao_id,
      what_to_do: a.what_to_do,
      category_key: a.bloco,
      delivery_date: a.delivery_date,
      status: a.status,
      responsible: a.responsible,
      hidden: false,
    })) as unknown as DbAction[];

  const operacoesComoEventos = useMemo(
    () => Object.fromEntries(
      operacoes.map((o) => [o.id, { id: o.id, name: o.name, has_actions: true, event_category: null }]),
    ) as unknown as Record<string, DbEvent>,
    [operacoes],
  );

  const byStatus = useMemo(() => {
    const m: Record<string, OperacaoAcao[]> = { Atrasado: [], Pendente: [], Iniciado: [], Concluído: [] };
    relevantAcoes.forEach((a) => {
      if (isAtrasado(a)) m.Atrasado.push(a);
      else if (a.status === 'Concluído') m.Concluído.push(a);
      else if (a.status === 'Iniciado') m.Iniciado.push(a);
      else m.Pendente.push(a);
    });
    return m;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [relevantAcoes]);

  const changeStatus = async (id: string, novoStatus: string) => {
    const alvo = acoes.find((a) => a.id === id);
    if (alvo && !canEditAcao(alvo)) return;
    qc.setQueryData<OperacaoAcao[]>(acoesKey, (old) =>
      old ? old.map((a) => (a.id === id ? { ...a, status: novoStatus as OperacaoAcao['status'] } : a)) : old);
    try {
      await updateAcao(id, { status: novoStatus as OperacaoAcao['status'] });
      if (novoStatus === 'Concluído') toast.success('Tarefa concluída! 🎉');
    } catch (e) {
      toast.error((e as Error).message || 'Erro ao atualizar o status.');
    }
    qc.invalidateQueries({ queryKey: acoesKey });
  };

  const atribuir = async (id: string, nome: string) => {
    qc.setQueryData<OperacaoAcao[]>(acoesKey, (old) =>
      old ? old.map((a) => (a.id === id ? { ...a, responsible: nome } : a)) : old);
    try {
      await updateAcao(id, { responsible: nome });
    } catch (e) {
      toast.error((e as Error).message || 'Erro ao atribuir responsável.');
    }
    qc.invalidateQueries({ queryKey: acoesKey });
  };

  const statusClass = (s: string) =>
    s === 'Concluído' ? 'status-concluido' : s === 'Iniciado' ? 'status-iniciado' : 'status-pendente';
  const rowClass = (a: OperacaoAcao) =>
    a.status === 'Concluído' ? 'row-concluido' : a.status === 'Pendente' ? 'row-pendente' : '';
  const classeDaData = (a: OperacaoAcao) => (isAtrasado(a) ? 'text-destructive font-semibold' : '');

  // A ação só chega aqui com a operação carregada (o filtro de escopo descarta
  // as órfãs), então não há caso de "operação removida" para tratar.
  const operacaoBadge = (op: Operacao) => (
    <span className="rounded-md bg-primary/12 px-2 py-0.5 text-xs font-bold text-primary">
      {op.name}
    </span>
  );

  const tipoBadge = (op?: Operacao) => {
    if (!op) return null;
    const cor = corDoTipo(op.tipo_key);
    return (
      <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold"
        style={{ backgroundColor: `${cor}22`, color: cor }}>
        <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: cor }} />
        {rotuloDoTipo(op.tipo_key)}
      </span>
    );
  };

  const statusSelect = (a: OperacaoAcao) =>
    canEditAcao(a) ? (
      <select
        value={a.status}
        onChange={(e) => changeStatus(a.id, e.target.value)}
        className={`shrink-0 cursor-pointer rounded-full border-0 px-3 py-1 text-xs font-bold ${statusClass(a.status)}`}
      >
        <option value="Pendente">Pendente</option>
        <option value="Iniciado">Iniciado</option>
        <option value="Concluído">Concluído</option>
      </select>
    ) : (
      <span className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold ${statusClass(a.status)}`}>{a.status}</span>
    );

  const responsavelControl = (a: OperacaoAcao) => (
    <ResponsavelPicker
      value={a.responsible ?? ''}
      options={responsibleNames}
      canEdit={canAssign}
      onChange={(nome) => atribuir(a.id, nome)}
      className="shrink-0"
    />
  );

  // Linha da LISTA
  const renderRow = (a: OperacaoAcao) => {
    const op = opPorId[a.operacao_id];
    return (
      <div key={a.id} className={`glass rounded-xl p-3.5 ${rowClass(a)}`}>
        <div className="mb-1.5 flex flex-wrap items-center gap-2">
          {operacaoBadge(op)}
          {tipoBadge(op)}
          {isAtrasado(a) && (
            <span className="inline-flex items-center gap-1 rounded-full bg-destructive/12 px-2 py-0.5 text-[11px] font-semibold text-destructive">
              <AlertTriangle className="h-3 w-3" /> Atrasado
            </span>
          )}
        </div>
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-foreground">{a.what_to_do || '(sem descrição)'}</p>
            <p className="text-xs text-muted-foreground">
              {a.bloco} ·{' '}
              <span className={classeDaData(a)} title={isAtrasado(a) ? 'Entrega atrasada' : undefined}>
                {a.delivery_date ? format(parseISO(a.delivery_date), 'dd/MM/yyyy') : '—'}
              </span>
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2.5">
            {responsavelControl(a)}
            {statusSelect(a)}
            {op && (
              <Link to={`/operacoes/${op.id}`} className="hidden text-xs font-medium text-primary hover:underline sm:inline">
                Ver operação
              </Link>
            )}
          </div>
        </div>
      </div>
    );
  };

  // Card do KANBAN (arrastável)
  const renderKanbanCard = (a: OperacaoAcao) => {
    const op = opPorId[a.operacao_id];
    const cor = corDoTipo(op?.tipo_key);
    return (
      <div
        key={a.id}
        draggable={canEditAcao(a)}
        onDragStart={canEditAcao(a) ? (e) => e.dataTransfer.setData('text/plain', a.id) : undefined}
        className={`glass rounded-lg p-3 shadow-sm transition-shadow hover:shadow-md ${canEditAcao(a) ? 'cursor-grab active:cursor-grabbing' : ''} ${rowClass(a)}`}
        style={{ borderLeft: `3px solid ${cor}` }}
      >
        <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
          {operacaoBadge(op)}
          {isAtrasado(a) && <AlertTriangle className="h-3.5 w-3.5 text-destructive" />}
        </div>
        <p className="text-sm font-semibold text-foreground">{a.what_to_do || '(sem descrição)'}</p>
        <p className="mt-0.5 truncate text-xs text-muted-foreground">{a.bloco}</p>
        <div className="mt-2 flex items-center justify-between">
          {tipoBadge(op)}
          <span className={`text-[11px] font-semibold ${isPast(a) && a.status !== 'Concluído' ? 'text-destructive' : 'text-muted-foreground'}`}>
            {a.delivery_date ? format(parseISO(a.delivery_date), 'dd/MM') : '—'}
          </span>
        </div>
        {(canAssign || a.responsible) && (
          <div className="mt-2 border-t border-border/60 pt-2">{responsavelControl(a)}</div>
        )}
      </div>
    );
  };

  const viewBtn = (mode: ViewMode, Icon: typeof List, title: string) => (
    <button
      onClick={() => setViewMode(mode)}
      className={`rounded-lg p-2 transition-colors ${viewMode === mode ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-accent'}`}
      title={title}
    >
      <Icon className="h-4 w-4" />
    </button>
  );

  if (isLoading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
      </div>
    );
  }

  return (
    <div className="max-w-7xl animate-fade-in px-4 pb-6 md:px-8">
      <BarraFixa>
        <h1 className="mb-3 text-2xl font-bold text-foreground lg:hidden">Próximas Ações</h1>

        <div className="flex flex-wrap items-center gap-3">
          {isAdmin && <AdminUserPicker owners={owners} value={adminUserId} onChange={setAdminUserId} />}
          {isMember && (
            <div className="inline-flex overflow-hidden rounded-lg border border-border">
              <button type="button" onClick={() => setSoMinhas(true)}
                className={`px-3 py-2 text-sm font-medium transition-colors ${soMinhas ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-accent'}`}>
                Minhas ações
              </button>
              <button type="button" onClick={() => setSoMinhas(false)}
                className={`px-3 py-2 text-sm font-medium transition-colors ${!soMinhas ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-accent'}`}>
                Ver tudo
              </button>
            </div>
          )}
          {canAssign && responsibleNames.length > 0 && (
            <ResponsavelFilter value={responsavelFilter} options={responsibleNames} onChange={setResponsavelFilter} />
          )}
          {/* Tipo de evento: mesma linguagem do filtro da lista de Operações. */}
          <div className="w-full sm:w-44">
            <TipoPicker tipos={tiposVisiveis} value={tipoFiltro} onChange={setTipoFiltro} permiteTodos />
          </div>
          {viewMode !== 'calendar' && (
            <select
              value={rangeFilter}
              onChange={(e) => setRangeFilter(Number(e.target.value))}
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
          {viewMode === 'calendar' && <CalendarSummary acoes={paraCalendario(calendarAcoes)} />}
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
        <EventCalendar
          acoes={paraCalendario(calendarAcoes)}
          eventosMap={operacoesComoEventos}
          onStatusChange={changeStatus}
          canEditAcao={(a) => {
            const original = acoes.find((x) => x.id === a.id);
            return original ? canEditAcao(original) : false;
          }}
          linkBase="/operacoes"
        />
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
                    byStatus[col].map(renderKanbanCard)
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
                    {items.map(renderRow)}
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
