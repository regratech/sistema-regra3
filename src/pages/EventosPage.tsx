import { useState, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { format, parseISO } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { Search, ExternalLink, CalendarDays, Plus, Trash2, Copy, Pencil, Users } from 'lucide-react';
import { getEventos, getEventosByUser, updateEvento, seedIfEmpty, deleteEvento, duplicateEventoWithName, getEventsProgress, getAllOwners, getEventIdsByResponsible, limparSugestoesOcultas, DbEvent } from '@/lib/supabase-store';
import { getCategoryColor } from '@/lib/types';
import { useEventCategories } from '@/hooks/use-event-categories';
import { Switch } from '@/components/ui/switch';
import { useIsAdmin } from '@/hooks/use-is-admin';
import { useMembership } from '@/hooks/use-membership';
import { useAuth } from '@/contexts/AuthContext';
import AdminUserPicker from '@/components/AdminUserPicker';
import BarraFixa from '@/components/BarraFixa';
import ConfirmDialog from '@/components/ConfirmDialog';
import InputDialog from '@/components/InputDialog';
import EventoForm from '@/components/EventoForm';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { toast } from 'sonner';
import { useSetHeaderActions } from '@/contexts/HeaderActionsContext';
import { useAdminSelectedUser } from '@/hooks/use-admin-selected-user';

export default function EventosPage() {
  const { user } = useAuth();
  const { isAdmin } = useIsAdmin();
  const eventCategories = useEventCategories();
  const { isMember, isTeamAdmin, ownerId, loading: membershipLoading, name: myName } = useMembership();
  const queryClient = useQueryClient();
  // Persistido: o admin não perde o usuário ao trocar de aba.
  const [adminUserId, setAdminUserId] = useAdminSelectedUser();
  // Membro: por padrão vê só as campanhas em que ele é responsável ("ver tudo" desliga).
  const [soMinhas, setSoMinhas] = useState(true);

  // Editar campanhas (ligar/criar/excluir): dono/admin sempre; entre membros, só admin da equipe.
  const canWrite = isMember ? isTeamAdmin : true;

  // Membro: IDs dos eventos em que ele é responsável por alguma ação.
  const { data: myEventIds = [] } = useQuery({
    queryKey: ['my-event-ids', myName],
    enabled: isMember && !!myName,
    queryFn: () => getEventIdsByResponsible(myName!),
  });

  // Admin: lista de usuários (com foto) para escolher de quem ver as campanhas.
  const { data: owners = [] } = useQuery({ queryKey: ['admin-owners'], enabled: isAdmin, queryFn: getAllOwners });

  const eventosKey = ['eventos', isAdmin ? (adminUserId ?? 'none') : user?.id];
  const { data: eventos = [], isLoading: loading } = useQuery({
    queryKey: eventosKey,
    // Espera saber se é membro antes de rodar (evita semear calendário próprio).
    enabled: isAdmin ? !!adminUserId : (!!user && !membershipLoading),
    queryFn: async () => {
      // Admin vendo outro usuário: cria o calendário-modelo dele se ainda não
      // existir (o RLS de admin permite gravar em nome do usuário), depois lê.
      if (isAdmin && adminUserId) {
        await seedIfEmpty(adminUserId);
        // Limpa também o calendário do usuário visualizado.
        await limparSugestoesOcultas(adminUserId);
        return getEventosByUser(adminUserId);
      }
      // Tira do calendário os eventos descontinuados pelo admin que não estão
      // em uso (sem campanha ligada e sem andamento).
      await limparSugestoesOcultas();
      // Membro trabalha no calendário do DONO: busca explicitamente pelo dono
      // (garante que nenhum dado antigo do próprio membro apareça misturado).
      if (isMember && ownerId) return getEventosByUser(ownerId);
      await seedIfEmpty(user!.id);
      return getEventos();
    },
  });
  const recarregar = () => queryClient.invalidateQueries({ queryKey: ['eventos'] });
  const { data: progresso = {} } = useQuery({
    // A view event_progress é security_invoker: o admin (RLS events_admin_all)
    // já enxerga o progresso de todos os eventos, então basta a mesma chamada.
    queryKey: ['eventos-progresso', isAdmin ? (adminUserId ?? 'none') : user?.id],
    enabled: isAdmin ? !!adminUserId : !!user,
    queryFn: getEventsProgress,
  });
  const [search, setSearch] = useState('');
  const [mesAno, setMesAno] = useState('');
  const [potencialFilter, setPotencialFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const [duplicateTarget, setDuplicateTarget] = useState<DbEvent | null>(null);
  const [renameTarget, setRenameTarget] = useState<DbEvent | null>(null);
  const [novoOpen, setNovoOpen] = useState(false); // modal "Novo evento"

  const filtered = useMemo(() => {
    return eventos
      .filter((e) => {
        const matchSearch = !search || e.name.toLowerCase().includes(search.toLowerCase());
        const matchMesAno = !mesAno || e.event_date.startsWith(mesAno);
        const matchPotencial = !potencialFilter || e.sales_potential === potencialFilter;
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const matchCategory = !categoryFilter || (e as any).event_category === categoryFilter;
        // Membro em "minhas": só campanhas onde ele é responsável por alguma ação.
        const matchMine = !(isMember && soMinhas) || myEventIds.includes(e.id);
        return matchSearch && matchMesAno && matchPotencial && matchCategory && matchMine;
      })
      .sort((a, b) => {
        const aOn = a.has_actions && !a.hidden;
        const bOn = b.has_actions && !b.hidden;
        if (aOn !== bOn) return aOn ? -1 : 1;
        return a.event_date.localeCompare(b.event_date);
      });
  }, [eventos, search, mesAno, potencialFilter, categoryFilter, isMember, soMinhas, myEventIds]);

  const months = useMemo(() => {
    const set = new Set(eventos.map((e) => e.event_date.slice(0, 7)));
    return Array.from(set).sort();
  }, [eventos]);

  // Liga/desliga a campanha: a tela responde na hora (otimista) e a gravação
  // acontece por trás; se falhar, desfaz e avisa.
  const handleToggleAcoes = async (id: string, currentOn: boolean) => {
    const patchCache = (on: boolean) =>
      queryClient.setQueryData<DbEvent[]>(eventosKey, (old) =>
        old ? old.map((e) => (e.id === id ? { ...e, has_actions: on, hidden: !on } : e)) : old,
      );
    patchCache(!currentOn);
    try {
      await updateEvento(id, { has_actions: !currentOn, hidden: currentOn });
    } catch {
      patchCache(currentOn);
      toast.error('Não foi possível salvar. Tente de novo.');
      return;
    }
    // Ao desligar: se o admin já descontinuou este evento e não houve andamento,
    // ele sai do calendário agora (não fica ocupando espaço como "sem campanha").
    // Admin vendo outro usuário: a limpeza roda no calendário DAQUELE usuário.
    if (currentOn) {
      const removidos = await limparSugestoesOcultas(isAdmin ? adminUserId : undefined);
      if (removidos > 0) {
        queryClient.setQueryData<DbEvent[]>(eventosKey, (old) => old ? old.filter((e) => e.id !== id) : old);
        toast.info('Este evento foi descontinuado pelo administrador e saiu do seu calendário.');
        recarregar(); // ressincroniza caso outros eventos também tenham saído
      }
    }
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

  const novoEventoBtn = (
    <button
      type="button"
      onClick={() => setNovoOpen(true)}
      className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground shadow-sm transition-all hover:brightness-110"
    >
      <Plus className="h-4 w-4" /> Novo evento
    </button>
  );
  // Só quem pode editar cria evento.
  useSetHeaderActions(canWrite ? novoEventoBtn : null, [canWrite]);

  if (loading || membershipLoading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
      </div>
    );
  }

  return (
    <div className="max-w-7xl px-4 pb-6 md:px-8 animate-fade-in">
      <BarraFixa>
      <div className="mb-3 flex items-center justify-between lg:hidden">
        <h1 className="text-2xl md:text-3xl font-bold text-foreground">Calendário</h1>
        {canWrite && novoEventoBtn}
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        {isAdmin && <AdminUserPicker owners={owners} value={adminUserId} onChange={setAdminUserId} />}
        {isMember && (
          <div className="inline-flex shrink-0 overflow-hidden rounded-lg border border-border">
            <button
              type="button"
              onClick={() => setSoMinhas(true)}
              className={`px-3 py-2.5 text-sm font-medium transition-colors ${soMinhas ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-accent'}`}
            >
              Minhas campanhas
            </button>
            <button
              type="button"
              onClick={() => setSoMinhas(false)}
              className={`px-3 py-2.5 text-sm font-medium transition-colors ${!soMinhas ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-accent'}`}
            >
              Ver tudo
            </button>
          </div>
        )}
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
        {/* No mobile, "Todos os meses" e "Potencial" dividem a mesma linha. */}
        <div className="flex gap-3">
          <select
            value={mesAno}
            onChange={(e) => setMesAno(e.target.value)}
            className="glass-input min-w-0 flex-1 rounded-lg px-4 py-2.5 text-sm font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 sm:flex-none"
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
            className="glass-input min-w-0 flex-1 rounded-lg px-4 py-2.5 text-sm font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 sm:flex-none"
            title="Filtrar por potencial de venda"
          >
            <option value="">Potencial: Todos</option>
            <option value="Alto">Potencial: Alto</option>
            <option value="Médio">Potencial: Médio</option>
            <option value="Baixo">Potencial: Baixo</option>
          </select>
        </div>
      </div>
      </BarraFixa>

      {isAdmin && !adminUserId ? (
        <div className="glass rounded-2xl p-12 text-center">
          <Users className="mx-auto mb-4 h-12 w-12 text-muted-foreground/50" />
          <p className="text-lg font-semibold text-muted-foreground">Selecione um usuário para ver as campanhas</p>
        </div>
      ) : (
      <>
      {/* Category filter buttons — no mobile cabem em uma linha só (menores);
          no desktop voltam ao tamanho normal e podem quebrar se preciso. */}
      <div className="mb-6 flex flex-nowrap gap-1.5 overflow-x-auto sm:flex-wrap sm:gap-2">
        {(Object.entries(eventCategories) as [string, { label: string; color: string }][]).map(([key, cat]) => {
          const active = categoryFilter === key;
          return (
            <button
              key={key}
              onClick={() => setCategoryFilter(active ? '' : key)}
              className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1.5 text-[11px] font-semibold transition-all sm:gap-2 sm:px-4 sm:py-2 sm:text-sm"
              style={{
                backgroundColor: active ? `${cat.color}33` : 'transparent',
                borderColor: active ? cat.color : 'hsl(var(--border))',
                color: 'hsl(var(--foreground))',
              }}
            >
              <span
                className="h-2 w-2 rounded-full shrink-0 sm:h-3 sm:w-3"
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
        <div className="grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(230px,1fr))]">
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
                  <div className="min-w-0 flex-1">
                    <p className="text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground">
                      {format(parseISO(evento.event_date), 'dd/MM/yyyy')}
                    </p>
                    <h3 className="mt-0.5 truncate text-[15px] font-bold text-foreground leading-tight" title={evento.name}>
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
                  {canWrite ? (
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-medium text-muted-foreground">Farei campanha?</span>
                      <Switch
                        checked={on}
                        onCheckedChange={() => handleToggleAcoes(evento.id, on)}
                        className="data-[state=checked]:bg-success"
                      />
                    </div>
                  ) : (
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${on ? 'bg-success/15 text-success' : 'bg-muted text-muted-foreground'}`}>
                      {on ? 'Campanha ativa' : 'Sem campanha'}
                    </span>
                  )}
                </div>
                {canWrite && (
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
                        title="Editar"
                      >
                        <Pencil className="h-3 w-3" /> Editar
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
                )}
              </div>
            );
          })}
        </div>
      )}
      </>
      )}

      {/* Modal "Novo evento" (o mesmo formulário da página) */}
      <Dialog open={novoOpen} onOpenChange={setNovoOpen}>
        <DialogContent className="glass-strong max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Novo evento</DialogTitle>
          </DialogHeader>
          {isAdmin && adminUserId && (
            <p className="-mt-2 text-xs text-muted-foreground">
              O evento será criado no calendário de{' '}
              <strong>{owners.find((o) => o.user_id === adminUserId)?.name || 'usuário selecionado'}</strong>.
            </p>
          )}
          {novoOpen && (
            <EventoForm
              forUserId={isAdmin ? adminUserId : undefined}
              onSaved={() => { setNovoOpen(false); recarregar(); }}
              onCancel={() => setNovoOpen(false)}
            />
          )}
        </DialogContent>
      </Dialog>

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
