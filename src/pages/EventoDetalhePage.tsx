import { useState, useMemo, useEffect, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useParams, Link } from 'react-router-dom';
import { format, parseISO, differenceInCalendarDays, subDays } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { getEvento, updateEvento, getAcoesByEvento, updateAcao, saveAcao, deleteAcao, deleteAcoesByCategory, propagateSuggestion, propagateCategory, propagateEventName, propagateNewAction, propagateDeleteActionCategory, propagateSalesPotential, propagateHasActions, propagateEventDate, propagateActionUpdate, getMyMembers, getResponsibleWorkload, salvarOrdemDosBlocos, DbEvent, DbAction } from '@/lib/supabase-store';
import { CATEGORIES_WITH_ADD_BUTTON, DEFAULT_PROGRAMACOES, getCategoryColor, getCategoryLabel } from '@/lib/types';
import { useEventCategories } from '@/hooks/use-event-categories';
import { ArrowUpDown, ArrowLeft, ToggleRight, EyeOff, Plus, Trash2, StickyNote, Lock, GripVertical } from 'lucide-react';
import { Switch } from '@/components/ui/switch';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import ConfirmDialog from '@/components/ConfirmDialog';
import ResponsavelPicker from '@/components/ResponsavelPicker';
import { toast } from 'sonner';
import { useIsAdmin } from '@/hooks/use-is-admin';
import { useAuth } from '@/contexts/AuthContext';

export default function EventoDetalhePage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const eventCategories = useEventCategories();
  const [evento, setEvento] = useState<DbEvent | null>(null);
  const [acoes, setAcoes] = useState<DbAction[]>([]);
  const [sortByDate, setSortByDate] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const [deleteCategoryTarget, setDeleteCategoryTarget] = useState<string | null>(null);
  const [showNewCategoryDropdown, setShowNewCategoryDropdown] = useState(false);
  const [showCustomCategoryInput, setShowCustomCategoryInput] = useState(false);
  const [customCategoryName, setCustomCategoryName] = useState('');
  const [suggestionLocal, setSuggestionLocal] = useState('');
  const suggestionTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { isAdmin } = useIsAdmin();
  const [blocoArrastado, setBlocoArrastado] = useState<string | null>(null);
  const [blocoSobre, setBlocoSobre] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const nameTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const { data: fetched, isLoading: loading } = useQuery({
    queryKey: ['evento', id],
    enabled: !!id,
    queryFn: async () => {
      const [ev, ac] = await Promise.all([getEvento(id!), getAcoesByEvento(id!)]);
      return { evento: ev, acoes: ac };
    },
  });
  const recarregar = () => queryClient.invalidateQueries({ queryKey: ['evento', id] });

  // Membros da equipe do dono → opções do dropdown de responsável.
  const { data: membros = [] } = useQuery({
    queryKey: ['members', user?.id],
    enabled: !!user,
    queryFn: () => getMyMembers(user!.id),
  });
  // Carga de trabalho de cada responsável no calendário deste evento (semáforo).
  const { data: workload } = useQuery({
    queryKey: ['workload', evento?.user_id],
    enabled: !!evento?.user_id,
    queryFn: () => getResponsibleWorkload(evento!.user_id),
  });

  const responsibleOptions = useMemo(() => {
    const ownerName =
      (user?.user_metadata?.nome as string) || user?.email?.split('@')[0] || '';
    const nomes = membros.map((m) => m.name);
    return Array.from(new Set([ownerName, ...nomes].filter(Boolean)));
  }, [membros, user]);

  // Sincroniza os dados (cacheados) para o estado local — mantém as edições otimistas
  useEffect(() => {
    if (!fetched) return;
    setEvento(fetched.evento);
    setAcoes(fetched.acoes);
    if (fetched.evento) {
      setSuggestionLocal(fetched.evento.suggestion || '');
      setEditingName(fetched.evento.name);
    }
  }, [fetched]);

  const visibleAcoes = useMemo(() => acoes.filter((a) => !a.hidden), [acoes]);
  const hiddenAcoes = useMemo(() => acoes.filter((a) => a.hidden), [acoes]);

  const grouped = useMemo(() => {
    const groups: Record<string, DbAction[]> = {};
    const sorted = [...visibleAcoes].sort((a, b) => {
      if (sortByDate) return (a.delivery_date || '').localeCompare(b.delivery_date || '');
      return 0;
    });
    sorted.forEach((a) => {
      if (!groups[a.category_key]) groups[a.category_key] = [];
      groups[a.category_key].push(a);
    });

    // A ORDEM DAS CHAVES é a ordem dos blocos na tela. Reordenar aqui (e não
    // só na consulta) é o que faz o arrastar surtir efeito imediato.
    const porOrdem: Record<string, DbAction[]> = {};
    Object.keys(groups)
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      .sort((x, y) => (((groups[x][0] as any).category_order ?? 0) - ((groups[y][0] as any).category_order ?? 0)))
      .forEach((k) => { porOrdem[k] = groups[k]; });
    return porOrdem;
  }, [visibleAcoes, sortByDate]);

  const hiddenGrouped = useMemo(() => {
    const groups: Record<string, DbAction[]> = {};
    hiddenAcoes.forEach((a) => {
      if (!groups[a.category_key]) groups[a.category_key] = [];
      groups[a.category_key].push(a);
    });
    return groups;
  }, [hiddenAcoes]);

  // Data local (não UTC): igual à Próximas Ações, para "atrasado" bater entre as telas.
  const today = format(new Date(), 'yyyy-MM-dd');

  const maxDeliveryDate = useMemo(() => {
    if (!evento?.event_date) return '';
    return format(subDays(parseISO(evento.event_date), 30), 'yyyy-MM-dd');
  }, [evento?.event_date]);

  const handleEventoFieldUpdate = async (field: string, value: string | boolean) => {
    if (!evento) return;
    await updateEvento(evento.id, { [field]: value });
    setEvento((prev) => prev ? { ...prev, [field]: value } as DbEvent : prev);

    // Admin propagation
    if (isAdmin) {
      if (field === 'sales_potential' && typeof value === 'string') {
        await propagateSalesPotential(evento.name, evento.event_date, value);
      }
      if (field === 'has_actions' && typeof value === 'boolean') {
        await propagateHasActions(evento.name, evento.event_date, value);
      }
    }
  };

  const handleDateChange = async (newDate: string) => {
    if (!evento || !newDate) return;
    const oldDate = evento.event_date;
    await updateEvento(evento.id, { event_date: newDate });
    setEvento((prev) => prev ? { ...prev, event_date: newDate } as DbEvent : prev);
    if (isAdmin) {
      await propagateEventDate(evento.name, oldDate, newDate);
    }
    // Recalculate delivery_date for all actions with days_to_delivery
    const newEventDate = parseISO(newDate);
    const updatedAcoes = acoes.filter(a => a.days_to_delivery != null);
    for (const acao of updatedAcoes) {
      const newDeliveryDate = format(subDays(newEventDate, acao.days_to_delivery!), 'yyyy-MM-dd');
      await updateAcao(acao.id, { delivery_date: newDeliveryDate });
    }
    if (updatedAcoes.length > 0) {
      recarregar();
    }
    toast.success('Data do evento atualizada');
  };

  const handleNameChange = (newName: string) => {
    if (!evento) return;
    setEditingName(newName);
    if (nameTimer.current) clearTimeout(nameTimer.current);
    nameTimer.current = setTimeout(async () => {
      const oldName = evento.name;
      await updateEvento(evento.id, { name: newName });
      setEvento(prev => prev ? { ...prev, name: newName } as DbEvent : prev);
      if (isAdmin) {
        await propagateEventName(oldName, evento.event_date, newName);
      }
    }, 600);
  };

  const handleAcaoUpdate = async (acaoId: string, field: keyof DbAction, value: string | number | null) => {
    const acao = acoes.find((a) => a.id === acaoId);
    if (!acao || !evento) return;
    // Trava de segurança: campanha inativa não grava nada, mesmo que algum
    // controle escape do bloqueio visual.
    if (evento.has_actions === false) return;
    const oldWhatToDo = acao.what_to_do;
    const updates: Record<string, string | number | null> = { [field]: value };

    if (field === 'days_to_delivery' && typeof value === 'number' && evento.event_date) {
      const eventDate = parseISO(evento.event_date);
      const actionDate = subDays(eventDate, value);
      updates.delivery_date = format(actionDate, 'yyyy-MM-dd');
    }
    if (field === 'delivery_date' && typeof value === 'string' && value && evento.event_date) {
      const diff = differenceInCalendarDays(parseISO(evento.event_date), parseISO(value));
      updates.days_to_delivery = Math.max(0, diff);
    }

    const updatedAcao = { ...acao, ...updates } as DbAction;
    setAcoes((prev) =>
      prev.map((a) => (a.id === acaoId ? updatedAcao : a))
    );

    try {
      await updateAcao(acaoId, updates);
    } catch {
      // RLS negou (ex.: membro sem permissão) ou erro de rede: desfaz na tela.
      setAcoes((prev) => prev.map((a) => (a.id === acaoId ? acao : a)));
      toast.error('Não foi possível salvar a alteração (sem permissão ou sem conexão).');
      return;
    }

    // Admin propagation for action content fields
    if (isAdmin && (field === 'what_to_do' || field === 'days_to_delivery' || field === 'delivery_date')) {
      await propagateActionUpdate(
        evento.name,
        evento.event_date,
        acao.category_key,
        oldWhatToDo,
        updatedAcao.what_to_do,
        updatedAcao.days_to_delivery,
        updatedAcao.delivery_date,
      );
    }
  };

  const handleToggleAcaoOculta = async (acaoId: string, currentHidden: boolean) => {
    await updateAcao(acaoId, { hidden: !currentHidden });
    recarregar();
  };

  const handleAddAcao = async (categoryKey: string) => {
    if (!evento || !user) return;
    const daysToDelivery = 30;
    await saveAcao({
      event_id: evento.id,
      // Ação pertence ao DONO do evento (admin/membro adicionando em evento
      // de outro usuário não pode "roubar" a ação para o próprio calendário).
      user_id: evento.user_id,
      category_key: categoryKey,
      what_to_do: '',
      days_to_delivery: daysToDelivery,
      delivery_date: maxDeliveryDate,
      status: 'Pendente',
      is_user_created: true,
    });
    // If admin, propagate
    if (isAdmin) {
      await propagateNewAction(evento.name, evento.event_date, categoryKey, '', daysToDelivery);
    }
    recarregar();
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    await deleteAcao(deleteTarget);
    setDeleteTarget(null);
    recarregar();
    toast.success('Ação excluída com sucesso');
  };

  const handleConfirmDeleteCategory = async () => {
    if (!deleteCategoryTarget || !evento) return;
    // If admin, propagate deletion to all users
    if (isAdmin) {
      await propagateDeleteActionCategory(evento.name, evento.event_date, deleteCategoryTarget);
    } else {
      await deleteAcoesByCategory(evento.id, deleteCategoryTarget);
    }
    setDeleteCategoryTarget(null);
    recarregar();
    toast.success('Categoria excluída com sucesso');
  };

  const handleAddCategory = async (categoryKey: string) => {
    if (!evento || !user) return;
    setShowNewCategoryDropdown(false);
    const existing = acoes.find(a => a.category_key === categoryKey && !a.hidden);
    if (existing) {
      toast.error('Esta categoria já existe neste evento');
      return;
    }
    const daysToDelivery = 30;
    await saveAcao({
      event_id: evento.id,
      user_id: evento.user_id, // pertence ao dono do evento

      category_key: categoryKey,
      what_to_do: '',
      days_to_delivery: daysToDelivery,
      delivery_date: maxDeliveryDate,
      status: 'Pendente',
      is_user_created: true,
    });
    // If admin, propagate
    if (isAdmin) {
      await propagateNewAction(evento.name, evento.event_date, categoryKey, '', daysToDelivery);
    }
    recarregar();
    toast.success('Categoria adicionada');
  };

  const availableCategories = DEFAULT_PROGRAMACOES.filter(
    cat => !Object.keys(grouped).includes(cat)
  );

  // Campanha inativa não esconde mais as ações: elas continuam à vista, só que
  // congeladas. O usuário consulta o cronograma sem poder alterar nada.
  const campanhaAtiva = evento?.has_actions !== false;
  const congelado = !campanhaAtiva;

  const statusClass = (s: string) => {
    if (s === 'Concluído') return 'status-concluido';
    if (s === 'Iniciado') return 'status-iniciado';
    return 'status-pendente';
  };

  // Cor da linha (retângulo) por status: Concluído cinza, Iniciado branco, Pendente vermelho
  // Ação "travada" pelo admin (editable=false): o usuário só muda status/visível/notas.
  const podeEditarConteudo = (a: DbAction) =>
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    !congelado && (isAdmin || a.is_user_created || (a as any).editable !== false);

  // Cor do retângulo: vermelho SÓ quando Pendente e vencido; iniciado = branco,
  // concluído = cinza, pendente (no prazo) = amarelo.
  // Uma cor por status, e só. O atraso é informação de PRAZO, não de status —
  // antes ele repintava a linha inteira e duas ações "Pendente" apareciam com
  // cores diferentes. Agora o atraso é sinalizado na própria data.
  const rowClass = (a: DbAction) => {
    if (a.status === 'Concluído') return 'row-concluido';
    if (a.status === 'Iniciado') return '';
    return 'row-pendente';
  };

  /**
   * Arrastar e soltar os BLOCOS de etapa para montar a sequência do buffet.
   * Vale para admin e usuário — a ordem de trabalho é de quem executa.
   *
   * A tela reordena na hora (otimista) e a gravação vai por trás; se falhar,
   * recarrega do banco para não deixar a ordem mentindo.
   */
  const soltarBloco = async (destino: string) => {
    const origem = blocoArrastado;
    setBlocoArrastado(null);
    setBlocoSobre(null);
    if (!origem || origem === destino || congelado || !evento) return;

    const chaves = Object.keys(grouped);
    const de = chaves.indexOf(origem);
    const para = chaves.indexOf(destino);
    if (de < 0 || para < 0) return;

    const nova = [...chaves];
    nova.splice(de, 1);
    nova.splice(para, 0, origem);

    const ordens = nova.map((k, i) => ({ category_key: k, ordem: i + 1 }));
    const mapa = new Map(ordens.map((o) => [o.category_key, o.ordem]));
    setAcoes((prev) =>
      prev.map((a) =>
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        mapa.has(a.category_key) ? ({ ...a, category_order: mapa.get(a.category_key) } as any) : a
      )
    );

    try {
      await salvarOrdemDosBlocos(evento.id, ordens);
    } catch {
      toast.error('Não foi possível salvar a ordem das etapas.');
      recarregar();
    }
  };

  /** Props de arrastar aplicadas ao bloco inteiro. */
  const propsDoBloco = (prog: string) =>
    congelado
      ? {}
      : {
          draggable: true,
          onDragStart: () => setBlocoArrastado(prog),
          onDragEnd: () => { setBlocoArrastado(null); setBlocoSobre(null); },
          onDragOver: (e: React.DragEvent) => {
            if (blocoArrastado) { e.preventDefault(); setBlocoSobre(prog); }
          },
          onDragLeave: () => setBlocoSobre((s) => (s === prog ? null : s)),
          onDrop: () => soltarBloco(prog),
        };

  const classeDoBloco = (prog: string) =>
    [
      blocoSobre === prog && blocoArrastado !== prog ? 'ring-2 ring-primary' : '',
      blocoArrastado === prog ? 'opacity-50' : '',
    ].join(' ');

  const atrasada = (a: DbAction) =>
    a.status !== 'Concluído' && !!a.delivery_date && a.delivery_date < today;

  const classeDaData = (a: DbAction) =>
    atrasada(a) ? 'text-destructive font-semibold' : 'text-foreground';

  if (loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
      </div>
    );
  }

  if (!evento) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-12 text-center">
        <p className="text-lg font-semibold text-muted-foreground">Evento não encontrado</p>
        <Link to="/eventos" className="mt-4 inline-block text-sm font-medium text-primary underline">Voltar</Link>
      </div>
    );
  }

  const potencialClass = (p: string) => {
    if (p === 'Alto') return 'potencial-alto';
    if (p === 'Médio') return 'potencial-medio';
    return 'potencial-baixo';
  };

  // Seletor de responsável (equipe do dono) COM BUSCA. Preserva valores antigos
  // de texto livre que não estejam na lista de membros.
  const responsibleSelect = (acao: DbAction) => (
    <ResponsavelPicker
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      value={((acao as any).responsible as string) || ''}
      options={responsibleOptions}
      canEdit={!congelado}
      workload={workload}
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      onChange={(name) => handleAcaoUpdate(acao.id, 'responsible' as any, name)}
    />
  );

  const renderActionRow = (acao: DbAction, isHidden: boolean) => (
    <tr key={acao.id} className={`border-b border-border/50 transition-colors hover:bg-primary/[0.02] ${rowClass(acao)}`}>
      <td className="px-4 py-2">
        {podeEditarConteudo(acao) ? (
          <input
            type="text"
            value={acao.what_to_do}
            onChange={(e) => handleAcaoUpdate(acao.id, 'what_to_do', e.target.value)}
            placeholder="Insira sua ação…"
            className="w-full rounded-md border border-transparent bg-transparent px-2 py-1 text-sm font-medium text-foreground transition-colors placeholder:text-muted-foreground/40 hover:border-border focus:border-primary/50 focus:bg-primary/5 focus:outline-none"
            style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}
          />
        ) : (
          <span className="flex items-center gap-1.5 text-sm font-medium text-foreground" title="Ação padrão do método — não editável">
            <Lock className="h-3 w-3 shrink-0 text-muted-foreground/60" /> {acao.what_to_do || '—'}
          </span>
        )}
      </td>
      <td className="px-4 py-2">
        {responsibleSelect(acao)}
      </td>
      <td className="px-4 py-2 text-center">
        {podeEditarConteudo(acao) ? (
          <input
            type="number"
            value={acao.days_to_delivery ?? ''}
            onChange={(e) => handleAcaoUpdate(acao.id, 'days_to_delivery', e.target.value ? parseInt(e.target.value) : null)}
            className="w-14 rounded-md border border-transparent bg-transparent px-1 py-1 text-center text-sm font-medium text-foreground transition-colors hover:border-border focus:border-primary/50 focus:bg-primary/5 focus:outline-none"
          />
        ) : (
          <span className="text-sm font-medium text-foreground">{acao.days_to_delivery ?? '—'}</span>
        )}
      </td>
      <td className="px-4 py-2">
        {podeEditarConteudo(acao) ? (
          <input
            type="date"
            value={acao.delivery_date || ''}
            title={atrasada(acao) ? 'Entrega atrasada' : undefined}
            onChange={(e) => handleAcaoUpdate(acao.id, 'delivery_date', e.target.value)}
            className={`rounded-md border border-transparent bg-transparent px-2 py-1 text-sm font-medium transition-colors hover:border-border focus:border-primary/50 focus:bg-primary/5 focus:outline-none ${classeDaData(acao)}`}
          />
        ) : (
          <span className={`text-sm font-medium ${classeDaData(acao)}`} title={atrasada(acao) ? 'Entrega atrasada' : undefined}>
            {acao.delivery_date ? format(parseISO(acao.delivery_date), 'dd/MM/yyyy') : '—'}
          </span>
        )}
      </td>
      <td className="px-4 py-2">
        <select
          value={acao.status}
          disabled={congelado}
          onChange={(e) => handleAcaoUpdate(acao.id, 'status', e.target.value)}
          className={`rounded-full border-0 px-2.5 py-1 text-xs font-bold disabled:cursor-not-allowed disabled:opacity-70 ${congelado ? '' : 'cursor-pointer'} ${statusClass(acao.status)}`}
        >
          <option value="Iniciado">Iniciado</option>
          <option value="Pendente">Pendente</option>
          <option value="Concluído">Concluído</option>
        </select>
      </td>
      <td className="px-4 py-2">
        <div className="flex items-center gap-1">
          <Switch
            checked={!isHidden}
            disabled={congelado}
            onCheckedChange={() => handleToggleAcaoOculta(acao.id, isHidden)}
            className="data-[state=checked]:bg-success scale-75"
          />
          <Popover>
            <PopoverTrigger asChild>
              <button
                className={`p-1 transition-colors ${(acao as any).notes ? 'text-primary' : 'text-muted-foreground/40 hover:text-muted-foreground'}`}
                title="Notas"
              >
                <StickyNote className="h-5 w-5" fill={(acao as any).notes ? 'hsl(var(--primary))' : 'none'} />
              </button>
            </PopoverTrigger>
            <PopoverContent className="w-72" align="end">
              <label className="mb-1 block text-xs font-semibold text-muted-foreground">Notas</label>
              <textarea
                value={(acao as any).notes || ''}
                onChange={(e) => handleAcaoUpdate(acao.id, 'notes' as any, e.target.value)}
                readOnly={congelado}
                className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 resize-none"
                rows={4}
                placeholder="Adicionar notas..."
              />
            </PopoverContent>
          </Popover>
          {(acao.is_user_created || isAdmin) && !congelado && (
            <button
              onClick={() => setDeleteTarget(acao.id)}
              className="p-1 text-destructive/60 hover:text-destructive transition-colors"
              title="Excluir ação"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </td>
    </tr>
  );

  const renderMobileAction = (acao: DbAction, isHidden: boolean) => (
    <div key={acao.id} className={`p-4 space-y-2 ${rowClass(acao)}`}>
      <div className="flex justify-between items-start">
        <div className="flex-1">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">O que fazer</span>
          {podeEditarConteudo(acao) ? (
            <input
              type="text"
              value={acao.what_to_do}
              onChange={(e) => handleAcaoUpdate(acao.id, 'what_to_do', e.target.value)}
              placeholder="Insira sua ação…"
              className="w-full bg-transparent text-sm font-semibold text-foreground focus:outline-none focus:bg-primary/5 rounded px-1 placeholder:text-muted-foreground/40"
              style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}
            />
          ) : (
            <p className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
              <Lock className="h-3 w-3 shrink-0 text-muted-foreground/60" /> {acao.what_to_do || '—'}
            </p>
          )}
        </div>
        <div className="flex items-center gap-1">
          <Switch
            checked={!isHidden}
            disabled={congelado}
            onCheckedChange={() => handleToggleAcaoOculta(acao.id, isHidden)}
            className="data-[state=checked]:bg-success scale-75"
          />
          <Popover>
            <PopoverTrigger asChild>
              <button
                className={`p-1 transition-colors ${(acao as any).notes ? 'text-primary' : 'text-muted-foreground/40 hover:text-muted-foreground'}`}
                title="Notas"
              >
                <StickyNote className="h-5 w-5" fill={(acao as any).notes ? 'hsl(var(--primary))' : 'none'} />
              </button>
            </PopoverTrigger>
            <PopoverContent className="w-72" align="end">
              <label className="mb-1 block text-xs font-semibold text-muted-foreground">Notas</label>
              <textarea
                value={(acao as any).notes || ''}
                onChange={(e) => handleAcaoUpdate(acao.id, 'notes' as any, e.target.value)}
                readOnly={congelado}
                className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 resize-none"
                rows={4}
                placeholder="Adicionar notas..."
              />
            </PopoverContent>
          </Popover>
          {(acao.is_user_created || isAdmin) && !congelado && (
            <button
              onClick={() => setDeleteTarget(acao.id)}
              className="p-1 text-destructive/60 hover:text-destructive transition-colors"
              title="Excluir ação"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>
      <div className="flex gap-3 items-center">
        <div className="flex-1">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Responsável</span>
          <div className="mt-0.5">{responsibleSelect(acao)}</div>
        </div>
      </div>
      <div className="flex gap-3 items-center">
        <div className="flex-1">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Dias p/ entrega</span>
          {podeEditarConteudo(acao) ? (
            <input
              type="number"
              value={acao.days_to_delivery ?? ''}
              onChange={(e) => handleAcaoUpdate(acao.id, 'days_to_delivery', e.target.value ? parseInt(e.target.value) : null)}
              className="w-full bg-transparent text-sm text-foreground focus:outline-none focus:bg-primary/5 rounded px-1"
            />
          ) : (
            <p className="px-1 text-sm text-foreground">{acao.days_to_delivery ?? '—'}</p>
          )}
        </div>
        <div className="flex-1">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Data de entrega</span>
          {podeEditarConteudo(acao) ? (
            <input
              type="date"
              value={acao.delivery_date || ''}
              title={atrasada(acao) ? 'Entrega atrasada' : undefined}
              onChange={(e) => handleAcaoUpdate(acao.id, 'delivery_date', e.target.value)}
              className={`w-full bg-transparent text-sm focus:outline-none focus:bg-primary/5 rounded px-1 ${classeDaData(acao)}`}
            />
          ) : (
            <p className={`px-1 text-sm ${classeDaData(acao)}`} title={atrasada(acao) ? 'Entrega atrasada' : undefined}>
              {acao.delivery_date ? format(parseISO(acao.delivery_date), 'dd/MM/yyyy') : '—'}
            </p>
          )}
        </div>
        <div>
          <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Status</span>
          <select
            value={acao.status}
            disabled={congelado}
            onChange={(e) => handleAcaoUpdate(acao.id, 'status', e.target.value)}
            className={`block rounded-full px-2 py-0.5 text-xs font-bold disabled:cursor-not-allowed disabled:opacity-70 ${statusClass(acao.status)}`}
          >
            <option value="Iniciado">Iniciado</option>
            <option value="Pendente">Pendente</option>
            <option value="Concluído">Concluído</option>
          </select>
        </div>
      </div>
    </div>
  );

  return (
    <div className="max-w-7xl px-4 py-6 md:px-8 animate-fade-in">
      <Link to="/eventos" className="mb-4 inline-flex items-center gap-1 text-sm font-medium text-muted-foreground hover:text-foreground transition-colors">
        <ArrowLeft className="h-4 w-4" /> Voltar aos eventos
      </Link>

      <div
        className="glass-strong rounded-2xl p-4 mb-4"
        style={{ borderLeft: getCategoryColor((evento as any).event_category) ? `4px solid ${getCategoryColor((evento as any).event_category)}` : undefined }}
      >
        <div className="flex flex-wrap items-start gap-3 justify-between mb-3">
          <div>
            <input
              type="date"
              value={evento.event_date}
              onChange={(e) => handleDateChange(e.target.value)}
              className="bg-transparent text-xs font-semibold uppercase tracking-wider text-muted-foreground focus:outline-none focus:bg-primary/5 rounded px-1 py-0.5 cursor-pointer"
            />
            {(isAdmin || ((evento as any).is_user_created && evento.user_id === user?.id)) ? (
              <input
                type="text"
                value={editingName}
                onChange={(e) => handleNameChange(e.target.value)}
                className="block text-xl font-bold text-foreground bg-transparent focus:outline-none focus:bg-primary/5 rounded px-1 py-0.5 w-full"
              />
            ) : (
              <h1 className="text-xl font-bold text-foreground">{evento.name}</h1>
            )}
            {isAdmin ? (
              <div className="mt-1 flex items-center gap-2">
                <select
                  value={(evento as any).event_category || ''}
                  onChange={async (e) => {
                    const newCat = e.target.value || null;
                    await handleEventoFieldUpdate('event_category', newCat as any);
                    if (!newCat) await handleEventoFieldUpdate('event_subcategory', null as any);
                    await propagateCategory(evento.name, evento.event_date, newCat, !newCat ? null : (evento as any).event_subcategory || null);
                  }}
                  className="rounded-full px-2.5 py-1 text-xs font-bold border-0 cursor-pointer"
                  style={{
                    backgroundColor: getCategoryColor((evento as any).event_category)
                      ? getCategoryColor((evento as any).event_category) + '30'
                      : 'hsl(var(--muted))',
                    color: 'hsl(var(--foreground))',
                  }}
                >
                  <option value="">Sem categoria</option>
                  {Object.entries(eventCategories).map(([key, cat]) => (
                    <option key={key} value={key}>{cat.label}</option>
                  ))}
                </select>
                {(evento as any).event_category && eventCategories[(evento as any).event_category] && (
                  <select
                    value={(evento as any).event_subcategory || ''}
                    onChange={async (e) => {
                      const newSub = e.target.value || null;
                      await handleEventoFieldUpdate('event_subcategory', newSub as any);
                      await propagateCategory(evento.name, evento.event_date, (evento as any).event_category, newSub);
                    }}
                    className="rounded-full px-2.5 py-1 text-xs font-bold border-0 cursor-pointer"
                    style={{
                      backgroundColor: getCategoryColor((evento as any).event_category) + '20',
                      color: 'hsl(var(--foreground))',
                    }}
                  >
                    <option value="">Subcategoria...</option>
                    {(eventCategories[(evento as any).event_category]?.subcategories ?? []).map(sub => (
                      <option key={sub} value={sub}>{sub}</option>
                    ))}
                  </select>
                )}
              </div>
            ) : (evento as any).event_category ? (
              <div className="mt-1 flex items-center gap-2">
                <span
                  className="inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold"
                  style={{ backgroundColor: getCategoryColor((evento as any).event_category) + '30', color: 'hsl(var(--foreground))' }}
                >
                  {getCategoryLabel((evento as any).event_category)}
                  {(evento as any).event_subcategory && ` · ${(evento as any).event_subcategory}`}
                </span>
              </div>
            ) : null}
          </div>
          <div className="flex items-center gap-3">
            {(isAdmin || ((evento as any).is_user_created && evento.user_id === user?.id)) ? (
              <select
                value={evento.sales_potential}
                onChange={(e) => handleEventoFieldUpdate('sales_potential', e.target.value)}
                className={`rounded-full px-3 py-1 text-sm font-bold border-0 cursor-pointer ${potencialClass(evento.sales_potential)}`}
              >
                <option value="Alto">Potencial: Alto</option>
                <option value="Médio">Potencial: Médio</option>
                <option value="Baixo">Potencial: Baixo</option>
              </select>
            ) : (
              <span className={`rounded-full px-3 py-1 text-sm font-bold ${potencialClass(evento.sales_potential)}`}>
                Potencial: {evento.sales_potential}
              </span>
            )}
            {/* Selo, não botão: ligar/desligar a campanha é decisão do
                "Farei campanha?" na lista de eventos. Aqui só informa o
                estado — e, quando inativa, avisa que está só para leitura. */}
            <span
              title={campanhaAtiva
                ? 'Campanha ativa — você pode editar as ações'
                : 'Campanha inativa — as ações ficam visíveis, mas bloqueadas. Ative em "Farei campanha?" na lista de eventos.'}
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${
                campanhaAtiva ? 'bg-success/15 text-success' : 'bg-muted text-muted-foreground'
              }`}
            >
              {campanhaAtiva
                ? <><ToggleRight className="h-3.5 w-3.5" /> Campanha ativa</>
                : <><Lock className="h-3.5 w-3.5" /> Campanha inativa · somente leitura</>}
            </span>
          </div>
        </div>

        {/* Orientação é conteúdo do método, escrito pelo Regra 3: só o admin
            edita. O usuário lê — e, se não houver orientação nenhuma, o campo
            nem aparece para ele, em vez de mostrar um quadro vazio. */}
        {(isAdmin || evento.suggestion) && (
        <div>
          <label className="mb-1 block text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">Orientação para a campanha de vendas</label>
          {isAdmin ? (
            <textarea
              value={suggestionLocal}
              onChange={(e) => {
                const val = e.target.value;
                setSuggestionLocal(val);
                if (suggestionTimer.current) clearTimeout(suggestionTimer.current);
                suggestionTimer.current = setTimeout(async () => {
                  await updateEvento(evento.id, { suggestion: val });
                  setEvento(prev => prev ? { ...prev, suggestion: val } as DbEvent : prev);
                  if (isAdmin) {
                    await propagateSuggestion(evento.name, evento.event_date, val);
                  }
                }, 600);
              }}
              className="glass-input w-full rounded-lg px-3 py-2 text-sm font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 resize-none"
              rows={2}
              placeholder="Adicionar orientação..."
            />
          ) : (
            <p className="glass-input w-full whitespace-pre-wrap rounded-lg px-3 py-1.5 text-sm font-medium text-foreground min-h-[2rem]">
              {evento.suggestion || '—'}
            </p>
          )}
        </div>
        )}
      </div>

      {congelado && (
        <div className="mb-4 flex items-start gap-2 rounded-xl border border-border bg-muted/40 px-4 py-3 text-sm text-muted-foreground">
          <Lock className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            Esta campanha está <strong className="text-foreground">inativa</strong>. O cronograma
            continua à vista para consulta, mas nada pode ser alterado. Para voltar a editar,
            ligue “Farei campanha?” na lista de eventos.
          </span>
        </div>
      )}

      {(
        <>
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <button
              onClick={() => setSortByDate((p) => !p)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-muted px-4 py-2 text-sm font-semibold text-muted-foreground transition-colors hover:bg-muted/70"
            >
              <ArrowUpDown className="h-4 w-4" />
              {sortByDate ? 'Ordem do cronograma' : 'Ordenar por data'}
            </button>
            {isAdmin && !congelado && (
              <div className="relative">
                <button
                  onClick={() => setShowNewCategoryDropdown(prev => !prev)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
                >
                  <Plus className="h-4 w-4" />
                  Nova Ação de Venda
                </button>
                {showNewCategoryDropdown && (
                  <>
                    <div className="fixed inset-0 z-40" onClick={() => { setShowNewCategoryDropdown(false); setShowCustomCategoryInput(false); setCustomCategoryName(''); }} />
                    <div className="absolute left-0 top-full mt-1 z-50 min-w-[280px] rounded-lg border border-border bg-popover shadow-lg">
                      <ul className="py-1 text-sm">
                        {DEFAULT_PROGRAMACOES.map(cat => (
                          <li key={cat}>
                            <button
                              onClick={() => handleAddCategory(cat)}
                              className="w-full px-4 py-2.5 text-left text-foreground hover:bg-accent transition-colors"
                            >
                              {cat}
                            </button>
                          </li>
                        ))}
                        <li className="border-t border-border">
                          {!showCustomCategoryInput ? (
                            <button
                              onClick={() => setShowCustomCategoryInput(true)}
                              className="w-full px-4 py-2.5 text-left text-primary font-semibold hover:bg-accent transition-colors flex items-center gap-1.5"
                            >
                              <Plus className="h-3.5 w-3.5" /> Criar nova categoria
                            </button>
                          ) : (
                            <div className="px-4 py-2.5 flex gap-2">
                              <input
                                autoFocus
                                type="text"
                                value={customCategoryName}
                                onChange={(e) => setCustomCategoryName(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' && customCategoryName.trim()) {
                                    handleAddCategory(customCategoryName.trim());
                                    setCustomCategoryName('');
                                    setShowCustomCategoryInput(false);
                                  }
                                  if (e.key === 'Escape') {
                                    setCustomCategoryName('');
                                    setShowCustomCategoryInput(false);
                                  }
                                }}
                                placeholder="Nome da categoria..."
                                className="flex-1 rounded-md border border-border bg-background px-2 py-1 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
                              />
                              <button
                                onClick={() => {
                                  if (customCategoryName.trim()) {
                                    handleAddCategory(customCategoryName.trim());
                                    setCustomCategoryName('');
                                    setShowCustomCategoryInput(false);
                                  }
                                }}
                                className="rounded-md bg-primary px-3 py-1 text-xs font-semibold text-primary-foreground hover:bg-primary/90"
                              >
                                OK
                              </button>
                            </div>
                          )}
                        </li>
                      </ul>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>

          {/* Desktop table */}
          <div className="hidden md:block">
            {Object.entries(grouped).map(([prog, rows]) => (
              <div
                key={prog}
                {...propsDoBloco(prog)}
                className={`glass rounded-2xl mb-4 overflow-hidden transition-shadow ${classeDoBloco(prog)}`}
              >
                <div className="bg-muted/50 px-5 py-3 border-b border-border flex items-center justify-between">
                  <h3 className="flex items-center gap-2 font-bold text-foreground text-sm">
                    {!congelado && (
                      <GripVertical className="h-4 w-4 shrink-0 cursor-grab text-muted-foreground/50" />
                    )}
                    {prog}
                  </h3>
                  <div className="flex items-center gap-2">
                    {!congelado && (
                      <button
                        onClick={() => handleAddAcao(prog)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:text-primary/80 transition-colors"
                      >
                        <Plus className="h-3.5 w-3.5" /> Adicionar ação
                      </button>
                    )}
                    {isAdmin && !congelado && (
                      <button
                        onClick={() => setDeleteCategoryTarget(prog)}
                        className="p-1 text-destructive/60 hover:text-destructive transition-colors"
                        title="Excluir categoria"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      <th className="px-4 py-2.5 text-left" style={{ minWidth: 200 }}>O que fazer</th>
                      <th className="px-4 py-2.5 text-left w-32">Responsável</th>
                      <th className="px-4 py-2.5 text-center w-28">Dias p/ entrega</th>
                      <th className="px-4 py-2.5 text-left w-36">Data de entrega</th>
                      <th className="px-4 py-2.5 text-left w-32">Status</th>
                      <th className="px-4 py-2.5 w-24">Visível</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((acao) => renderActionRow(acao, false))}
                  </tbody>
                </table>
              </div>
            ))}
          </div>

          {/* Mobile stacked */}
          <div className="md:hidden space-y-4">
            {Object.entries(grouped).map(([prog, rows]) => (
              <div
                key={prog}
                {...propsDoBloco(prog)}
                className={`glass rounded-2xl overflow-hidden transition-shadow ${classeDoBloco(prog)}`}
              >
                <div className="bg-muted/50 px-4 py-3 border-b border-border flex items-center justify-between">
                  <h3 className="flex items-center gap-2 font-bold text-foreground text-sm">
                    {!congelado && (
                      <GripVertical className="h-4 w-4 shrink-0 cursor-grab text-muted-foreground/50" />
                    )}
                    {prog}
                  </h3>
                  <div className="flex items-center gap-2">
                    {!congelado && (
                      <button
                        onClick={() => handleAddAcao(prog)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:text-primary/80 transition-colors"
                      >
                        <Plus className="h-3.5 w-3.5" /> Adicionar ação
                      </button>
                    )}
                    {isAdmin && !congelado && (
                      <button
                        onClick={() => setDeleteCategoryTarget(prog)}
                        className="p-1 text-destructive/60 hover:text-destructive transition-colors"
                        title="Excluir categoria"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
                <div className="divide-y divide-border/50">
                  {rows.map((acao) => renderMobileAction(acao, false))}
                </div>
              </div>
            ))}
          </div>

          {Object.keys(grouped).length === 0 && hiddenAcoes.length === 0 && (
            <div className="glass rounded-2xl p-12 text-center">
              <p className="text-lg font-semibold text-muted-foreground">Nenhuma ação cadastrada</p>
            </div>
          )}

          {/* Hidden actions section */}
          {hiddenAcoes.length > 0 && (
            <div className="mt-8">
              <div className="mb-3 inline-flex items-center gap-2 text-sm font-semibold text-muted-foreground">
                <EyeOff className="h-4 w-4" />
                Ações ocultas ({hiddenAcoes.length})
              </div>

              {/* Desktop */}
              <div className="hidden md:block">
                {Object.entries(hiddenGrouped).map(([prog, rows]) => (
                  <div key={prog} className="glass rounded-2xl mb-4 overflow-hidden opacity-60 hover:opacity-100 transition-opacity">
                    <div className="bg-muted/50 px-5 py-3 border-b border-border">
                      <h3 className="font-bold text-foreground text-sm">{prog}</h3>
                    </div>
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-border text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                          <th className="px-4 py-2.5 text-left" style={{ minWidth: 200 }}>O que fazer</th>
                          <th className="px-4 py-2.5 text-left w-32">Responsável</th>
                          <th className="px-4 py-2.5 text-center w-28">Dias p/ entrega</th>
                          <th className="px-4 py-2.5 text-left w-36">Data de entrega</th>
                          <th className="px-4 py-2.5 text-left w-32">Status</th>
                          <th className="px-4 py-2.5 w-24">Visível</th>
                        </tr>
                      </thead>
                      <tbody>
                        {rows.map((acao) => renderActionRow(acao, true))}
                      </tbody>
                    </table>
                  </div>
                ))}
              </div>

              {/* Mobile */}
              <div className="md:hidden space-y-4">
                {Object.entries(hiddenGrouped).map(([prog, rows]) => (
                  <div key={prog} className="glass rounded-2xl overflow-hidden opacity-60 hover:opacity-100 transition-opacity">
                    <div className="bg-muted/50 px-4 py-3 border-b border-border">
                      <h3 className="font-bold text-foreground text-sm">{prog}</h3>
                    </div>
                    <div className="divide-y divide-border/50">
                      {rows.map((acao) => renderMobileAction(acao, true))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}

      <ConfirmDialog
        open={!!deleteTarget}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title="Excluir ação?"
        description="Essa exclusão não poderá ser desfeita."
        onConfirm={handleConfirmDelete}
        confirmLabel="Excluir"
        cancelLabel="Cancelar"
      />

      <ConfirmDialog
        open={!!deleteCategoryTarget}
        onOpenChange={(open) => !open && setDeleteCategoryTarget(null)}
        title="Excluir categoria?"
        description={`Todas as ações da categoria "${deleteCategoryTarget}" serão excluídas permanentemente.`}
        onConfirm={handleConfirmDeleteCategory}
        confirmLabel="Excluir"
        cancelLabel="Cancelar"
      />
    </div>
  );
}
