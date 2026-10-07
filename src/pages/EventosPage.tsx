import { useState, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { format, parseISO } from 'date-fns';
import { Search, ExternalLink, CalendarDays, Plus, Trash2, Copy, Pencil, Users, Tag, TrendingUp } from 'lucide-react';
import { getEventos, getEventosByUser, updateEvento, seedIfEmpty, deleteEvento, duplicateEventoWithName, getEventsProgress, getAllOwners, getEventIdsByResponsible, limparSugestoesOcultas, DbEvent } from '@/lib/supabase-store';
import { getCategoryColor } from '@/lib/types';
import { useEventCategories } from '@/hooks/use-event-categories';
import { Switch } from '@/components/ui/switch';
import {
  DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuCheckboxItem,
} from '@/components/ui/dropdown-menu';
import { useIsAdmin } from '@/hooks/use-is-admin';
import { useMembership } from '@/hooks/use-membership';
import { useAuth } from '@/contexts/AuthContext';
import AdminUserPicker from '@/components/AdminUserPicker';
import BarraFixa from '@/components/BarraFixa';
import FiltroDropdown from '@/components/FiltroDropdown';
import FiltroPeriodo, { PERIODO_VAZIO, type Periodo } from '@/components/FiltroPeriodo';
import ConfirmDialog from '@/components/ConfirmDialog';
import InputDialog from '@/components/InputDialog';
import EventoForm from '@/components/EventoForm';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { toast } from 'sonner';
import { useSetHeaderActions } from '@/contexts/HeaderActionsContext';
import { useAdminSelectedUser } from '@/hooks/use-admin-selected-user';
import CampoBusca from '@/components/CampoBusca';
import { Button } from '@/components/ui/button';
import { combina } from '@/lib/texto';
import { useEstadoPersistente } from '@/hooks/use-estado-persistente';
import { BotaoOrdemPadrao, compararPor, type Ordem } from '@/components/ThOrd';
import OrdenarPorMenu from '@/components/OrdenarPorMenu';
import { useOrdemTabela } from '@/hooks/use-ordem-tabela';

const POTENCIAIS = ['Alto', 'Médio', 'Baixo'];

/*
  A ORDEM DOS CARTÕES (06/10/2026, "eventos.lista"). Pedido do dono: "essas
  regras devem ter em todos os lugares que têm ações". De partida, a data do
  evento, como sempre foi. O admin escolhe a ordem de todos; quem escolhe a
  dele fica com ela até voltar ao padrão.

  As campanhas LIGADAS continuam sempre em cima, antes de qualquer ordem
  escolhida: o cartão desligado já aparece apagado e é a parte da lista que
  ninguém está tocando. A ordem escolhida vale dentro de cada um dos dois
  grupos.
*/
type CampoDaLista = 'data' | 'nome' | 'categoria' | 'potencial' | 'andamento';
const ORDEM_DO_SISTEMA: Ordem<CampoDaLista> = { campo: 'data', asc: true };
const CAMPOS_DA_LISTA: Array<{ id: CampoDaLista; label: string }> = [
  { id: 'data', label: 'Data' },
  { id: 'nome', label: 'Nome' },
  { id: 'categoria', label: 'Categoria' },
  { id: 'potencial', label: 'Potencial' },
  { id: 'andamento', label: 'Andamento' },
];
const CAMPOS_VALIDOS = CAMPOS_DA_LISTA.map((c) => c.id);

// As mesmas cores das etiquetas de potencial (.potencial-alto/medio/baixo).
// Com um potencial marcado, é ela que pinta o ícone do filtro no celular.
const COR_POTENCIAL: Record<string, string> = {
  Alto:  'hsl(var(--alto))',
  Médio: 'hsl(var(--medio))',
  Baixo: 'hsl(var(--baixo))',
};

export default function EventosPage() {
  const { user } = useAuth();
  const { isAdmin } = useIsAdmin();
  const eventCategories = useEventCategories();
  const { isMember, isTeamAdmin, ownerId, loading: membershipLoading, name: myName } = useMembership();
  const queryClient = useQueryClient();
  // Persistido: o admin não perde o usuário ao trocar de aba.
  const [adminUserId, setAdminUserId] = useAdminSelectedUser();
  // Membro: por padrão vê só as campanhas em que ele é responsável ("ver tudo" desliga).
  const [soMinhas, setSoMinhas] = useEstadoPersistente('eventos.soMinhas', true);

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
  // O recorte da tela sobrevive a sair e voltar — ver `useEstadoPersistente`.
  const [search, setSearch] = useEstadoPersistente('eventos.busca', '');
  const [periodo, setPeriodo] = useEstadoPersistente<Periodo>('eventos.periodo', PERIODO_VAZIO);
  // Potencial aceita mais de um valor ao mesmo tempo (lista vazia = todos).
  const [potenciais, setPotenciais] = useEstadoPersistente<string[]>('eventos.potenciais', []);
  const [categorias, setCategorias] = useEstadoPersistente<string[]>('eventos.categorias', []);
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const [duplicateTarget, setDuplicateTarget] = useState<DbEvent | null>(null);
  const [renameTarget, setRenameTarget] = useState<DbEvent | null>(null);
  const [novoOpen, setNovoOpen] = useState(false); // modal "Novo evento"

  // Filtros mostram só o que EXISTE nos eventos deste calendário (mais o que
  // estiver marcado). Oferecer o catálogo inteiro enchia a lista de opções que
  // não achavam nada.
  const categoriasDisponiveis = useMemo(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const presentes = new Set(eventos.map((e) => (e as any).event_category).filter(Boolean) as string[]);
    categorias.forEach((k) => presentes.add(k));
    return Object.entries(eventCategories)
      .filter(([key]) => presentes.has(key))
      .map(([key, cat]) => ({ value: key, label: cat.shortLabel || cat.label, color: cat.color }));
  }, [eventos, eventCategories, categorias]);

  const potenciaisDisponiveis = useMemo(() => {
    const presentes = new Set(eventos.map((e) => e.sales_potential).filter(Boolean));
    potenciais.forEach((v) => presentes.add(v));
    return POTENCIAIS.filter((v) => presentes.has(v)).map((v) => ({ value: v, label: v, color: COR_POTENCIAL[v] }));
  }, [eventos, potenciais]);

  const { ordem, ordenar, personalizada, voltarAoPadrao } = useOrdemTabela<CampoDaLista>(
    'eventos.lista', ORDEM_DO_SISTEMA, { validas: CAMPOS_VALIDOS },
  );

  const filtered = useMemo(() => {
    // Cada campo é lido como a tela o mostra: a categoria pelo nome do filtro,
    // o andamento pela porcentagem. O potencial segue a ordem das opções
    // (alto, médio, baixo): o primeiro clique traz o que vale mais a pena.
    // No empate, a data e depois o nome.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const categoria = (e: DbEvent) => (e as any).event_category as string | null | undefined;
    const valor = (e: DbEvent): string | number | null => {
      switch (ordem.campo) {
        case 'data': return e.event_date;
        case 'nome': return e.name;
        case 'categoria': {
          const cat = eventCategories[categoria(e) ?? ''];
          return cat ? cat.shortLabel || cat.label : null;
        }
        case 'potencial': {
          const i = POTENCIAIS.indexOf(e.sales_potential);
          return i >= 0 ? i : null;
        }
        case 'andamento': {
          const p = progresso[e.id];
          return p && p.total > 0 ? p.pct : null;
        }
        default: return null;
      }
    };
    const porCampo = compararPor<DbEvent>(valor, ordem.asc);
    const porData = compararPor<DbEvent>((e) => e.event_date, true);
    const porNome = compararPor<DbEvent>((e) => e.name, true);
    return eventos
      .filter((e) => {
        // Sem acento dos dois lados: quem digita "pascoa" quer achar "Páscoa".
        const matchSearch = combina(e.name, search);
        // As datas estão em ISO (aaaa-mm-dd): comparar como texto já ordena
        // certo e não passa por fuso horário no caminho.
        const matchPeriodo = !periodo.de
          || (e.event_date >= periodo.de && e.event_date <= (periodo.ate || periodo.de));
        const matchPotencial = !potenciais.length || potenciais.includes(e.sales_potential);
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const matchCategory = !categorias.length || categorias.includes((e as any).event_category);
        // Membro em "minhas": só campanhas onde ele é responsável por alguma ação.
        const matchMine = !(isMember && soMinhas) || myEventIds.includes(e.id);
        return matchSearch && matchPeriodo && matchPotencial && matchCategory && matchMine;
      })
      .sort((a, b) => {
        // Critério fixo, antes da ordem escolhida: ligadas primeiro.
        const aOn = a.has_actions && !a.hidden;
        const bOn = b.has_actions && !b.hidden;
        if (aOn !== bOn) return aOn ? -1 : 1;
        return porCampo(a, b) || porData(a, b) || porNome(a, b);
      });
  }, [eventos, search, periodo, potenciais, categorias, isMember, soMinhas, myEventIds, ordem, eventCategories, progresso]);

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

  // Botão do app (o mesmo componente de Operações, CRM e Funil). Antes era um
  // <button> montado à mão aqui — mesma cor, mas peso de fonte, sombra e
  // espaçamento diferentes, e a diferença aparecia lado a lado.
  const novoEventoBtn = (
    <Button onClick={() => setNovoOpen(true)} title="Novo evento" className="shrink-0 px-2.5 sm:px-4">
      <Plus className="h-4 w-4" />
      {/* Só "Novo": o que se cria já está dito pelo título da tela ao lado.
          O nome completo fica no `title`, para quem passa o mouse. */}
      <span className="hidden sm:inline">Novo</span>
    </Button>
  );
  // Só quem pode editar cria evento.
  useSetHeaderActions(canWrite ? novoEventoBtn : null, [canWrite]);

  if (loading || membershipLoading) {
    return (
      <div className="flex min-h-[50vh] max-w-7xl items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
      </div>
    );
  }

  return (
    <div className="max-w-7xl px-4 pb-6 md:px-8 animate-fade-in">
      <BarraFixa>
      {/* Filtros. No celular: usuário + busca na primeira linha, mês + categoria
          na segunda, potencial + "novo" na terceira. No desktop tudo em uma
          linha só, que estica até a borda (alinhada com os cards). */}
      <div className="flex flex-wrap items-center gap-3">
        {isAdmin && (
          <div className="shrink-0">
            <AdminUserPicker owners={owners} value={adminUserId} onChange={setAdminUserId} />
          </div>
        )}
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
        {/*
          No celular a busca desce sozinha para a linha de baixo (`order-last`
          + largura cheia) e os botões ficam todos em cima: campo de digitar
          espremido entre ícones não serve para nada. No desktop `order-none`
          devolve a ordem natural e tudo volta para uma linha só.
        */}
        <CampoBusca
          value={search}
          onChange={setSearch}
          placeholder="Buscar evento…"
          className="order-last w-full sm:order-none sm:w-auto sm:flex-1 sm:basis-0"
        />
        {/* Os três filtros viram ícones no celular — mês com o calendário,
            categoria e potencial com a cor do que está marcado — então cabem
            todos na mesma faixa, ao lado do seletor de usuário. */}
        <FiltroPeriodo valor={periodo} onChange={setPeriodo} className="sm:w-44" />
        <FiltroDropdown
          multi
          compacto
          icone={Tag}
          className="sm:w-48"
          opcoes={categoriasDisponiveis}
          valores={categorias}
          onChange={setCategorias}
          rotuloTodos="Todas as categorias"
          rotuloTodosCurto="Categorias"
          title="Filtrar por tipo de ação"
        />
        <FiltroDropdown
          multi
          compacto
          icone={TrendingUp}
          className="sm:w-48"
          opcoes={potenciaisDisponiveis}
          valores={potenciais}
          onChange={setPotenciais}
          rotuloTodos="Todos os potenciais"
          rotuloTodosCurto="Potenciais"
          title="Filtrar por potencial de venda"
        />
        {/* ORDENAR: os cartões não têm cabeçalho para clicar, então o menu
            faz o papel dele, no computador e no celular. Ao lado, o voltar,
            que só aparece para quem tem a ordem própria. `[&>button]`: os
            dois ganham a altura dos vizinhos (h-10), senão a faixa fica
            torta; é a mesma medida das Próximas ações. */}
        <div className="flex shrink-0 items-center gap-0.5">
          <div className="flex [&>button]:h-10 [&>button]:w-10">
            <OrdenarPorMenu
              colunas={CAMPOS_DA_LISTA}
              ordenacao={{ colunaId: ordem.campo, direcao: ordem.asc ? 'asc' : 'desc' }}
              onOrdenar={(c) => ordenar(c as CampoDaLista)}
            />
          </div>
          <BotaoOrdemPadrao visivel={personalizada} onClick={voltarAoPadrao} className="h-10 w-10 rounded-lg" />
        </div>
        {/* Fecha a linha dos botões, encostado na borda direita (`ml-auto`):
            é a ação principal da tela e fica no canto de sempre. No desktop
            ele vive no cabeçalho (useSetHeaderActions), daí o `lg:hidden`. */}
        {canWrite && <div className="ml-auto shrink-0 lg:hidden">{novoEventoBtn}</div>}
      </div>
      </BarraFixa>

      {isAdmin && !adminUserId ? (
        <div className="glass rounded-2xl p-12 text-center">
          <Users className="mx-auto mb-4 h-12 w-12 text-muted-foreground/50" />
          <p className="text-lg font-semibold text-muted-foreground">Selecione um usuário para ver as campanhas</p>
        </div>
      ) : (
      <>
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
        <DialogContent className="glass-strong overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Novo evento</DialogTitle>
          </DialogHeader>
          {/* Sem `-mt` aqui: o cabeçalho do diálogo é fixo (sticky) e pintado,
              então margem negativa empurra este texto para DEBAIXO dele — era
              o que cortava a frase pela metade. */}
          {isAdmin && adminUserId && (
            <p className="text-xs text-muted-foreground">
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
        defaultValue={duplicateTarget ? `${duplicateTarget.name} (cópia)` : ''}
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
