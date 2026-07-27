import { useState, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { format, parseISO } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { Search, ExternalLink, CalendarDays, Plus, Trash2, Copy, Pencil } from 'lucide-react';
import { getEventos, updateEvento, seedIfEmpty, deleteEvento, duplicateEventoWithName, getEventsProgress, DbEvent } from '@/lib/supabase-store';
import { EVENT_CATEGORIES, getCategoryColor } from '@/lib/types';
import { Switch } from '@/components/ui/switch';
import { useIsAdmin } from '@/hooks/use-is-admin';
import { useAuth } from '@/contexts/AuthContext';
import ConfirmDialog from '@/components/ConfirmDialog';
import InputDialog from '@/components/InputDialog';
import { toast } from 'sonner';

export default function EventosPage() {
  const { user } = useAuth();
  const { isAdmin } = useIsAdmin();
  const queryClient = useQueryClient();
  const { data: eventos = [], isLoading: loading } = useQuery({
    queryKey: ['eventos', user?.id],
    enabled: !!user,
    queryFn: async () => {
      await seedIfEmpty(user!.id);
      return getEventos();
    },
  });
  const recarregar = () => queryClient.invalidateQueries({ queryKey: ['eventos'] });
  const { data: progresso = {} } = useQuery({
    queryKey: ['eventos-progresso', user?.id],
    enabled: !!user,
    queryFn: getEventsProgress,
  });
  const [search, setSearch] = useState('');
  const [mesAno, setMesAno] = useState('');
  const [potencialFilter, setPotencialFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const [duplicateTarget, setDuplicateTarget] = useState<DbEvent | null>(null);
  const [renameTarget, setRenameTarget] = useState<DbEvent | null>(null);

  const filtered = useMemo(() => {
    return eventos
      .filter((e) => {
        const matchSearch = !search || e.name.toLowerCase().includes(search.toLowerCase());
        const matchMesAno = !mesAno || e.event_date.startsWith(mesAno);
        const matchPotencial = !potencialFilter || e.sales_potential === potencialFilter;
        const matchCategory = !categoryFilter || (e as any).event_category === categoryFilter;
        return matchSearch && matchMesAno && matchPotencial && matchCategory;
      })
      .sort((a, b) => {
        const aOn = a.has_actions && !a.hidden;
        const bOn = b.has_actions && !b.hidden;
        if (aOn !== bOn) return aOn ? -1 : 1;
        return a.event_date.localeCompare(b.event_date);
      });
  }, [eventos, search, mesAno, potencialFilter, categoryFilter]);

  const months = useMemo(() => {
    const set = new Set(eventos.map((e) => e.event_date.slice(0, 7)));
    return Array.from(set).sort();
  }, [eventos]);

  const handleToggleAcoes = async (id: string, currentOn: boolean) => {
    await updateEvento(id, { has_actions: !currentOn, hidden: currentOn });
    recarregar();
  };

  const handleDuplicateWithName = async (newName: string) => {
    if (!duplicateTarget) return;
    await duplicateEventoWithName(duplicateTarget.id, newName);
    setDuplicateTarget(null);
    recarregar();
    toast.success('Evento duplicado com sucesso');
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    await deleteEvento(deleteTarget);
    setDeleteTarget(null);
    recarregar();
    toast.success('Evento excluído com sucesso');
  };

  const potencialClass = (p: string) => {
    if (p === 'Alto') return 'potencial-alto';
    if (p === 'Médio') return 'potencial-medio';
    return 'potencial-baixo';
  };

  const isOn = (e: DbEvent) => e.has_actions && !e.hidden;

  const isUserCreatedEvent = (evento: DbEvent) => {
    return evento.user_id === user?.id && (evento as any).is_user_created === true;
  };

  const canUserDelete = (evento: DbEvent) => {
    if (isAdmin) return true;
    return isUserCreatedEvent(evento);
  };

  const handleRename = async (newName: string) => {
    if (!renameTarget) return;
    await updateEvento(renameTarget.id, { name: newName });
    setRenameTarget(null);
    recarregar();
    toast.success('Nome do evento atualizado');
  };

  if (loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 md:px-8 animate-fade-in">
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-2xl md:text-3xl font-bold text-foreground">
          Calendário de vendas para buffet 2026
        </h1>
        <Link
          to="/eventos/novo"
          className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground shadow-md transition-all hover:shadow-lg hover:brightness-110"
        >
          <Plus className="h-4 w-4" /> Novo evento
        </Link>
      </div>

      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="text"
            placeholder="Buscar evento..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="glass-input w-full rounded-lg py-2.5 pl-10 pr-4 text-sm font-medium text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
          />
        </div>
        <select
          value={mesAno}
          onChange={(e) => setMesAno(e.target.value)}
          className="glass-input rounded-lg px-4 py-2.5 text-sm font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
        >
          <option value="">Todos os meses</option>
          {months.map((m) => (
            <option key={m} value={m}>
              {format(parseISO(m + '-01'), 'MMMM yyyy', { locale: ptBR })}
            </option>
          ))}
        </select>
        <select
          value={potencialFilter}
          onChange={(e) => setPotencialFilter(e.target.value)}
          className="glass-input rounded-lg px-4 py-2.5 text-sm font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
          title="Filtrar por potencial de venda"
        >
          <option value="">Potencial: Todos</option>
          <option value="Alto">Potencial: Alto</option>
          <option value="Médio">Potencial: Médio</option>
          <option value="Baixo">Potencial: Baixo</option>
        </select>
      </div>

      {/* Category filter buttons */}
      <div className="mb-6 flex flex-wrap gap-2">
        {(Object.entries(EVENT_CATEGORIES) as [string, { label: string; color: string }][]).map(([key, cat]) => {
          const active = categoryFilter === key;
          return (
            <button
              key={key}
              onClick={() => setCategoryFilter(active ? '' : key)}
              className="inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold transition-all border"
              style={{
                backgroundColor: active ? `${cat.color}33` : 'transparent',
                borderColor: active ? cat.color : 'hsl(var(--border))',
                color: 'hsl(var(--foreground))',
              }}
            >
              <span
                className="h-3 w-3 rounded-full shrink-0"
                style={{ backgroundColor: cat.color }}
              />
              {(cat as any).shortLabel || cat.label}
            </button>
          );
        })}
      </div>

      {filtered.length === 0 ? (
        <div className="glass rounded-2xl p-12 text-center">
          <CalendarDays className="mx-auto mb-4 h-12 w-12 text-muted-foreground/50" />
          <p className="text-lg font-semibold text-muted-foreground">Nenhum evento encontrado</p>
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filtered.map((evento) => {
            const on = isOn(evento);
            const prog = progresso[evento.id];
            return (
              <div
                key={evento.id}
                className={`glass flex flex-col min-h-[124px] rounded-lg p-3 transition-shadow hover:shadow-md ${!on ? 'grayscale opacity-60' : ''}`}
                style={{
                  borderLeft: getCategoryColor((evento as any).event_category) ? `4px solid ${getCategoryColor((evento as any).event_category)}` : undefined,
                }}
              >
                <div className="mb-2 flex items-start justify-between gap-2">
                  <div>
                    <p className="text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground">
                      {format(parseISO(evento.event_date), 'dd/MM/yyyy')}
                    </p>
                    <h3 className="mt-0.5 line-clamp-2 text-[15px] font-bold text-foreground leading-tight" title={evento.name}>
                      {evento.name}
                    </h3>
                    {evento.suggestion && (
                      <p className="mt-1 text-xs text-muted-foreground line-clamp-2">{evento.suggestion}</p>
                    )}
                  </div>
                  <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold shrink-0 ${potencialClass(evento.sales_potential)}`}>
                    Potencial: {evento.sales_potential}
                  </span>
                </div>

                {prog && prog.total > 0 && (
                  <div className="mt-auto mb-2">
                    <div className="mb-0.5 flex items-center justify-between text-[10px] font-medium text-muted-foreground">
                      <span>Andamento</span>
                      <span>{prog.pct}% · {prog.done}/{prog.total}</span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                      <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${prog.pct}%` }} />
                    </div>
                  </div>
                )}
                <div className="mt-auto flex items-center justify-between">
                  <Link
                    to={`/eventos/${evento.id}`}
                    className="inline-flex items-center gap-1 rounded-md bg-primary/10 px-2.5 py-1.5 text-xs font-semibold text-primary transition-colors hover:bg-primary/20"
                  >
                    <ExternalLink className="h-3 w-3" /> Ver ações
                  </Link>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-medium text-muted-foreground">Farei campanha?</span>
                    <Switch
                      checked={on}
                      onCheckedChange={() => handleToggleAcoes(evento.id, on)}
                      className="data-[state=checked]:bg-success"
                    />
                  </div>
                </div>
                <div className="mt-1.5 flex items-center gap-2">
                    <button
                      onClick={() => setDuplicateTarget(evento)}
                      className="inline-flex items-center gap-1 rounded-md bg-muted px-2.5 py-1.5 text-xs font-semibold text-muted-foreground transition-colors hover:bg-muted/70"
                      title="Duplicar evento"
                    >
                      <Copy className="h-3 w-3" /> Duplicar
                    </button>
                    {!isAdmin && isUserCreatedEvent(evento) && (
                      <button
                        onClick={() => setRenameTarget(evento)}
                        className="inline-flex items-center gap-1 rounded-md bg-primary/10 px-2.5 py-1.5 text-xs font-semibold text-primary transition-colors hover:bg-primary/20"
                        title="Editar nome"
                      >
                        <Pencil className="h-3 w-3" /> Editar nome
                      </button>
                    )}
                    {canUserDelete(evento) && (
                      <button
                        onClick={() => setDeleteTarget(evento.id)}
                        className="inline-flex items-center gap-1 rounded-md bg-destructive/10 px-2.5 py-1.5 text-xs font-semibold text-destructive transition-colors hover:bg-destructive/20"
                        title="Excluir evento"
                      >
                        <Trash2 className="h-3 w-3" /> Excluir
                      </button>
                    )}
                  </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Category legend */}
      <div className="mt-6 flex flex-wrap gap-4 text-xs text-muted-foreground">
        {Object.entries(EVENT_CATEGORIES).map(([key, cat]) => (
          <span key={key} className="flex items-center gap-1.5">
            <span className="h-3 w-3 rounded-full" style={{ backgroundColor: cat.color }} />
            {cat.label}
          </span>
        ))}
      </div>

      <ConfirmDialog
        open={!!deleteTarget}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title="Excluir evento?"
        description="Todas as ações associadas a este evento também serão excluídas. Essa ação não poderá ser desfeita."
        onConfirm={handleConfirmDelete}
        confirmLabel="Excluir"
        cancelLabel="Cancelar"
      />

      <InputDialog
        open={!!duplicateTarget}
        onOpenChange={(open) => { if (!open) setDuplicateTarget(null); }}
        title="Nome do evento duplicado"
        defaultValue={duplicateTarget ? `${duplicateTarget.name} (Cópia)` : ''}
        onConfirm={handleDuplicateWithName}
        placeholder="Digite o nome do novo evento..."
      />

      <InputDialog
        open={!!renameTarget}
        onOpenChange={(open) => { if (!open) setRenameTarget(null); }}
        title="Editar nome do evento"
        defaultValue={renameTarget?.name ?? ''}
        onConfirm={handleRename}
        placeholder="Digite o novo nome..."
      />
    </div>
  );
}
