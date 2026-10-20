import { useState, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { format, parseISO } from 'date-fns';
import { getAcoes, getAcoesByUser, getEventosPorIds, updateAcao, getAllOwners, getMyMembers, getCargos, seedIfEmpty, DbAction, DbEvent } from '@/lib/supabase-store';
import { getAllCategories, getCategoryColor } from '@/lib/types';
import { useEventCategories } from '@/hooks/use-event-categories';
import { Briefcase, CalendarDays, CheckCircle2, ChevronDown, ChevronUp, List, LayoutGrid, AlertTriangle, Search, Users, Megaphone } from 'lucide-react';
import { toast } from 'sonner';
import { invalidarAcoesDeCampanha } from '@/lib/acoes-sync';
import { classeDaLinha, acaoAtrasada, colunaDoQuadro, statusDaColuna, COLUNAS_DO_QUADRO, type ColunaDoQuadro } from '@/lib/acoes-prazo';
import EventCalendar, { CalendarNav, CalendarSummary } from '@/components/EventCalendar';
import { useIsAdmin } from '@/hooks/use-is-admin';
import { useMembership } from '@/hooks/use-membership';
import { useMeuPerfil } from '@/hooks/use-meu-perfil';
import { useAuth } from '@/contexts/AuthContext';
import AdminUserPicker from '@/components/AdminUserPicker';
import BarraFixa from '@/components/BarraFixa';
import ResponsavelPicker, { ResponsavelFilter, SEM_RESPONSAVEL } from '@/components/ResponsavelPicker';
import { useAdminSelectedUser } from '@/hooks/use-admin-selected-user';
import Selecao from '@/components/Selecao';
import { OPCOES_STATUS_ACAO } from '@/lib/operacoes-store';
import CampoBusca from '@/components/CampoBusca';
import FiltroDropdown from '@/components/FiltroDropdown';
import FiltroPeriodo, { PERIODO_VAZIO, type Periodo } from '@/components/FiltroPeriodo';
import { combinaAlgum } from '@/lib/texto';
import { useArrastarToque } from '@/hooks/use-arrastar-toque';
import { useEstadoPersistente } from '@/hooks/use-estado-persistente';
import { useOrdemTabela } from '@/hooks/use-ordem-tabela';
import { BotaoOrdemPadrao, compararPor, type Ordem } from '@/components/ThOrd';
import OrdenarPorMenu from '@/components/OrdenarPorMenu';

type ViewMode = 'kanban' | 'list' | 'calendar';
const KANBAN_COLS = COLUNAS_DO_QUADRO;

/*
  ORDEM DA FILA (pedido do dono, 06/10/2026: "essas regras devem ter em todos
  os lugares que têm ações"). É a ordem de tela das demais tabelas: viva, o
  admin escolhe a de todos e quem escolhe a própria fica com a dela.
  O status NÃO está aqui de propósito: a lista e o quadro já separam por
  status, e a ordem escolhida manda dentro de cada seção ou coluna. Só os
  campos que o cartão mostra, para a ordem nunca depender de algo invisível.
*/
type CampoOrdem = 'entrega' | 'acao' | 'evento' | 'etapa' | 'responsavel';
const COLUNAS_DA_ORDEM: Array<{ id: CampoOrdem; label: string }> = [
  { id: 'entrega', label: 'Data de entrega' },
  { id: 'acao', label: 'Ação' },
  { id: 'evento', label: 'Evento' },
  { id: 'etapa', label: 'Etapa' },
  { id: 'responsavel', label: 'Responsável' },
];
const CAMPOS_DA_ORDEM = COLUNAS_DA_ORDEM.map((c) => c.id);
// A de sempre, que vale enquanto ninguém escolher: entrega mais antiga primeiro.
const ORDEM_DO_SISTEMA: Ordem<CampoOrdem> = { campo: 'entrega', asc: true };

function catInfo(key?: string | null) {
  if (!key) return null;
  const def = getAllCategories()[key];
  return def ? { color: def.color, label: def.shortLabel } : null;
}

export default function ProximasAcoesPage() {
  // Período (data ENTRE duas datas). Vazio = todos. Lembrado entre sessões,
  // como era com o filtro de dias que existia antes.
  const [periodo, setPeriodoState] = useState<Periodo>(() => {
    try {
      const bruto = localStorage.getItem('r3.periodoAcoes');
      const p = bruto ? JSON.parse(bruto) : null;
      return p && typeof p.de === 'string' ? p as Periodo : PERIODO_VAZIO;
    } catch { return PERIODO_VAZIO; }
  });
  const setPeriodo = (v: Periodo) => {
    setPeriodoState(v);
    try {
      if (v.de) localStorage.setItem('r3.periodoAcoes', JSON.stringify(v));
      else localStorage.removeItem('r3.periodoAcoes');
    } catch { /* segue em memória */ }
  };
  // Lista: cada etapa é uma seção recolhível. Concluído começa fechado.
  // Todas as seções começam FECHADAS: com quase 100 ações atrasadas, abrir
  // tudo de saída era uma rolagem sem fim antes de conseguir ler qualquer
  // coisa. Quem quiser ver uma etapa abre a etapa.
  const [openSections, setOpenSections] = useEstadoPersistente<Record<string, boolean>>(
    'acoes.secoes', {},
  );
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
  // Trazer de volta as atrasadas que caíram fora do período escolhido.
  const [mostrarAtrasadas, setMostrarAtrasadas] = useEstadoPersistente('acoes.atrasadas', false);
  const [search, setSearch] = useEstadoPersistente('acoes.busca', '');
  // `validas`: uma ordem guardada por coluna que esta tela não oferece (um
  // "status" escrito à mão, por exemplo) é pulada e vale a do nível seguinte.
  const { ordem, ordenar, personalizada, voltarAoPadrao } = useOrdemTabela<CampoOrdem>(
    'acoes.proximas-vendas', ORDEM_DO_SISTEMA, { validas: CAMPOS_DA_ORDEM },
  );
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
  const [responsavelFilter, setResponsavelFilter] = useEstadoPersistente('acoes.responsavel', '');
  // Filtro por CARGO de quem é responsável ('' = todos).
  const [cargoFiltro, setCargoFiltro] = useEstadoPersistente('acoes.cargo', '');
  // Filtro por CAMPANHA (lista vazia = todas). Guarda o id, não o nome: há
  // campanha repetida de um ano para o outro, e filtrar por nome misturaria a
  // Páscoa deste ano com a do ano passado.
  const [eventosFiltro, setEventosFiltro] = useEstadoPersistente<string[]>('acoes.eventos', []);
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
  // O nome de quem está logado vem do perfil (a fonte, que o banco leva para
  // as ações quando muda) e não do metadata da sessão (29/09/2026).
  const meuNome = useMeuPerfil().nome;
  const ownerName = isAdmin
    ? (owners.find((o) => o.user_id === adminUserId)?.name || '')
    : meuNome;
  const responsibleNames = useMemo(
    // Só quem tem ACESSO (member_user_id): pessoa "sem acesso" na equipe não
    // abre o sistema — atribuir a ela criava fila que ninguém olha.
    () => Array.from(new Set([
      ownerName,
      ...teamMembers.filter((m) => m.member_user_id).map((m) => m.name),
    ].filter(Boolean))) as string[],
    [ownerName, teamMembers],
  );

  // Cargos do buffet e o cargo de cada responsável (por nome, que é como a
  // ação guarda o responsável nesta tela).
  const { data: cargos = [] } = useQuery({
    queryKey: ['cargos', effectiveOwnerId],
    enabled: !!effectiveOwnerId,
    queryFn: () => getCargos(effectiveOwnerId!),
  });
  const cargoPorNome = useMemo(() => {
    const m = new Map<string, string>();
    teamMembers.forEach((x) => { if (x.cargo_id) m.set(x.name, x.cargo_id); });
    return m;
  }, [teamMembers]);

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
      invalidarAcoesDeCampanha(queryClient, { responsavelMudou: true });
    } catch (e) {
      queryClient.invalidateQueries({ queryKey: acoesKey });
      toast.error((e as Error).message || 'Erro ao atribuir responsável.');
    }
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
      // UMA consulta para todos os eventos das ações. Era uma por evento
      // (11 requisições nos buffets maiores), e elas caíam no fim do
      // carregamento — a parte da espera que a pessoa sente.
      const eventIds = [...new Set(allAcoes.map((a) => a.event_id))];
      const map: Record<string, DbEvent> = {};
      (await getEventosPorIds(eventIds)).forEach((ev) => { map[ev.id] = ev; });
      return { acoes: allAcoes, eventosMap: map };
    },
  });
  // `useMemo` e não `?? []` solto: o valor padrão é criado DE NOVO a cada
  // render, e esses dois entram nas dependências de meia dúzia de useMemo
  // pesados (a fila filtrada, o agrupamento das colunas, a lista de campanhas).
  // Sem isto, todos recalculavam a cada render, com centenas de ações na mão.
  const acoes = useMemo(() => data?.acoes ?? [], [data]);
  const eventosMap = useMemo(() => data?.eventosMap ?? {}, [data]);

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

  // Cargos oferecidos: só os que alguém COM AÇÃO nesta tela tem.
  const cargosDisponiveis = useMemo(() => {
    const presentes = new Set<string>();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    acoes.forEach((a) => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const nome = ((a as any).responsible as string) || '';
      const c = cargoPorNome.get(nome);
      if (c) presentes.add(c);
    });
    if (cargoFiltro) presentes.add(cargoFiltro);
    return cargos.filter((c) => presentes.has(c.id)).map((c) => ({ value: c.id, label: c.nome }));
  }, [acoes, cargoPorNome, cargos, cargoFiltro]);

  // O FILTRO de responsável mostra só quem realmente tem ação aqui (mais o
  // escolhido). A lista completa da equipe continua no seletor de ATRIBUIR,
  // que é onde faz sentido oferecer quem ainda não tem nada.
  const responsaveisComAcao = useMemo(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const presentes = new Set(acoes.map((a) => ((a as any).responsible as string) || '').filter(Boolean));
    if (responsavelFilter && responsavelFilter !== SEM_RESPONSAVEL) presentes.add(responsavelFilter);
    return responsibleNames.filter((n) => presentes.has(n));
  }, [acoes, responsibleNames, responsavelFilter]);

  const todayStr = format(new Date(), 'yyyy-MM-dd');

  const isPast = (a: DbAction) => !!a.delivery_date && a.delivery_date < todayStr;
  // ATRASADO COMO AVISO: não concluída e vencida. Uma regra só para o app
  // inteiro (ver `acoes-prazo.ts`). É o que pinta a linha, a data e o selo.
  //
  // Não confundir com a COLUNA 'Atrasado', que usa `colunaDoQuadro` e é mais
  // estrita. São perguntas diferentes: esta é "está devendo alguma coisa?";
  // a de lá é "onde o cartão mora?".
  const isAtrasado = (a: DbAction) => acaoAtrasada(a.status, a.delivery_date, todayStr);

  /**
   * As campanhas que TÊM ação nesta tela — são essas que entram no filtro.
   *
   * Listar o catálogo inteiro encheria o menu de campanha sem ação nenhuma, e
   * escolher uma delas devolveria a tela vazia sem explicar por quê. A escolhida
   * fica na lista mesmo que deixe de ter ação (senão o filtro sumiria com ele
   * mesmo ligado, e não haveria como desligar).
   *
   * Nome REPETIDO ganha a data ao lado: "Páscoa" de 2026 e de 2027 viram duas
   * linhas idênticas, e aí não dá para escolher. Quando o nome já é único, a
   * data só faria barulho.
   */
  const eventosDisponiveis = useMemo(() => {
    const presentes = new Map<string, DbEvent>();
    acoes.forEach((a) => {
      if (a.hidden) return;
      const ev = eventosMap[a.event_id];
      if (ev && ev.has_actions !== false) presentes.set(ev.id, ev);
    });
    eventosFiltro.forEach((id) => {
      const ev = eventosMap[id];
      if (ev && !presentes.has(id)) presentes.set(id, ev);
    });
    const lista = [...presentes.values()];
    const vezesPorNome = new Map<string, number>();
    lista.forEach((e) => vezesPorNome.set(e.name, (vezesPorNome.get(e.name) ?? 0) + 1));
    return lista
      .map((e) => ({
        value: e.id,
        label: (vezesPorNome.get(e.name) ?? 0) > 1 && e.event_date
          ? `${e.name} · ${format(parseISO(e.event_date), 'dd/MM/yyyy')}`
          : e.name,
      }))
      .sort((x, y) => x.label.localeCompare(y.label, 'pt-BR'));
  }, [acoes, eventosMap, eventosFiltro]);

  // A ordem escolhida (ou a de sempre, entrega mais antiga primeiro). O
  // quadro, as seções da lista e o calendário repartem a fila por status (ou
  // por dia) sem reordenar, então ela vale dentro de cada coluna, seção e dia.
  // Sem responsável ou sem evento vai para o fim, nas duas direções (regra do
  // compararPor).
  const comparar = useMemo(() => {
    const valor: Record<CampoOrdem, (a: DbAction) => string | null> = {
      entrega:     (a) => a.delivery_date,
      acao:        (a) => a.what_to_do,
      evento:      (a) => eventosMap[a.event_id]?.name ?? null,
      etapa:       (a) => a.category_key,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      responsavel: (a) => ((a as any).responsible as string) || null,
    };
    const porCampo = compararPor(valor[ordem.campo], ordem.asc);
    // Empate (o mesmo evento, a mesma etapa, a mesma pessoa): a entrega mais
    // antiga primeiro, que é a pergunta de todo dia nesta tela. Na própria
    // entrega o empate fica como o banco devolveu, igual a antes.
    const porEntrega = compararPor(valor.entrega, true);
    return (a: DbAction, b: DbAction) =>
      porCampo(a, b) || (ordem.campo === 'entrega' ? 0 : porEntrega(a, b));
  }, [eventosMap, ordem.campo, ordem.asc]);

  const relevantAcoes = useMemo(() => {
    const q = search;
    return acoes.filter(a => {
      if (!a.delivery_date || a.hidden) return false;
      const evento = eventosMap[a.event_id];
      if (evento && !evento.has_actions) return false;
      // Campanha: lista vazia quer dizer "todas" (padrão do FiltroDropdown).
      if (eventosFiltro.length > 0 && !eventosFiltro.includes(a.event_id)) return false;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const resp = ((a as any).responsible as string) || '';
      // Membro em "minhas": só ações onde ele é o responsável.
      if (isMember && soMinhas && resp !== myName) return false;
      // Dono/admin: filtro por responsável ('__none__' = sem responsável).
      if (responsavelFilter === SEM_RESPONSAVEL) { if (resp !== '') return false; }
      else if (responsavelFilter && resp !== responsavelFilter) return false;
      // Cargo: filtra pelo cargo de quem é responsável.
      if (cargoFiltro && cargoPorNome.get(resp) !== cargoFiltro) return false;
      // Busca: texto da ação, categoria, evento e também o responsável.
      // Busca sem acento nem caixa (ver lib/texto).
      if (!combinaAlgum([a.what_to_do, a.category_key, evento?.name, resp], q)) return false;
      if (!periodo.de) return true; // sem período escolhido = tudo
      const dentro = a.delivery_date >= periodo.de && a.delivery_date <= (periodo.ate || periodo.de);
      // O período FILTRA de verdade. As atrasadas em aberto continuam ao
      // alcance, mas por escolha de quem está olhando (o botão "+N atrasadas"
      // ao lado do filtro) — antes elas entravam sempre e, com 69 vencidas na
      // base, escolher um período parecia não fazer nada.
      const atrasadoAberto = a.delivery_date < todayStr && a.status !== 'Concluído';
      return dentro || (mostrarAtrasadas && atrasadoAberto);
    }).sort(comparar);
  }, [acoes, periodo, todayStr, eventosMap, search, isMember, soMinhas, myName, responsavelFilter, cargoFiltro, cargoPorNome, mostrarAtrasadas, eventosFiltro, comparar]);

  /** Quantas atrasadas em aberto o período está escondendo agora. */
  const atrasadasFora = useMemo(() => {
    if (!periodo.de || mostrarAtrasadas) return 0;
    const ate = periodo.ate || periodo.de;
    return acoes.filter((a) => {
      if (!a.delivery_date || a.hidden) return false;
      if (a.delivery_date >= periodo.de && a.delivery_date <= ate) return false;
      return a.delivery_date < todayStr && a.status !== 'Concluído';
    }).length;
  }, [acoes, periodo, todayStr, mostrarAtrasadas]);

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
      // A campanha escolhida vale no calendário também: é filtro de escopo
      // ("o que estou olhando"), não recorte de período.
      if (eventosFiltro.length > 0 && !eventosFiltro.includes(a.event_id)) return false;
      return true;
    // O calendário só reparte por dia e por situação (sort estável), então a
    // ordem escolhida vale dentro de cada situação do dia.
    }).sort(comparar),
    [acoes, eventosMap, isMember, soMinhas, myName, responsavelFilter, eventosFiltro, comparar],
  );

  // ONDE CADA AÇÃO MORA — serve ao quadro E aos grupos da lista.
  //
  // A conta é a de `colunaDoQuadro`, não a de `isAtrasado`: a coluna 'Atrasado'
  // empresta cartões só de 'Pendente'. Foi assim que o arrastar voltou a
  // funcionar — com a conta ampla, soltar em 'Iniciado' gravava o status novo e
  // o cartão voltava na hora para 'Atrasado', porque a data seguia vencida.
  const byStatus = useMemo(() => {
    const m: Record<string, DbAction[]> = { Atrasado: [], Pendente: [], Iniciado: [], Concluído: [] };
    relevantAcoes.forEach(a => {
      m[colunaDoQuadro(a.status, a.delivery_date, todayStr)].push(a);
    });
    return m;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [relevantAcoes]);

  const changeStatus = async (id: string, newStatus: string) => {
    const alvo = (data?.acoes ?? []).find((a) => a.id === id);
    if (alvo && !canEditAcao(alvo)) return; // sem permissão para esta ação
    // Corta buscas EM VOO antes de escrever o otimista. Desde que o app passou
    // a ouvir o Realtime, uma busca disparada por um aviso de segundos atrás
    // pode pousar DEPOIS deste arrasto e trazer o status velho por cima dele —
    // o cartão andaria e voltaria sozinho. Cancelar é o remédio padrão do React
    // Query para essa corrida.
    await queryClient.cancelQueries({ queryKey: acoesKey });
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
      // Avisa as outras telas (o evento, o andamento, o semáforo). NÃO invalida
      // a própria chave: o otimista acima já deixou esta tela certa, e refazer
      // só traria o mesmo dado de volta com uma piscada no meio.
      invalidarAcoesDeCampanha(queryClient);
    } catch (e) {
      // Desfaz o otimista: sem isto, uma gravação recusada (membro só leitura)
      // deixava o status errado na tela até sair e voltar.
      queryClient.setQueryData<{ acoes: DbAction[]; eventosMap: Record<string, DbEvent> }>(
        acoesKey,
        (old) => old && alvo
          ? { ...old, acoes: old.acoes.map((a) => (a.id === id ? alvo : a)) }
          : old,
      );
      toast.error((e as Error).message || 'Erro ao atualizar o status.');
    }
  };

  const statusClass = (s: string) => {
    if (s === 'Concluído') return 'status-concluido';
    if (s === 'Iniciado') return 'status-iniciado';
    return 'status-pendente';
  };

  // Arrastar com o DEDO (o `draggable` do HTML só responde a mouse). "Atrasado"
  // não é status: soltar lá devolve a ação para Pendente, como no desktop.
  const arrastoToque = useArrastarToque((id, coluna) =>
    changeStatus(id, statusDaColuna(coluna as ColunaDoQuadro)));
  // Cor do retângulo: concluído cinza, vencido tijolo, pendente no prazo
  // amarelo, iniciado sem cor. A regra mora em `acoes-prazo.ts`, a mesma das
  // telas de detalhe.
  //
  // A cor NÃO usa o `isAtrasado` daqui de propósito. Aquele é o critério da
  // COLUNA do quadro, que só aceita Pendente; a cor segue o critério do prazo
  // ("não concluída e vencida"), que é o das telas de detalhe. Sem isso, a
  // mesma ação Iniciada e vencida sairia tijolo no evento e sem cor aqui — e
  // discordar em vermelho é bem mais visível do que discordar em texto.
  const rowClass = (acao: DbAction) =>
    classeDaLinha(acao.status, isAtrasado(acao));
  // No QUADRO a cor sai só por status: a coluna já se chama "Atrasado" e
  // pintar o cartão de vermelho lá dentro é dizer a mesma coisa duas vezes.
  const classeDoCartao = (acao: DbAction) => classeDaLinha(acao.status, false);

  const classeDaData = (acao: DbAction) =>
    isAtrasado(acao) ? 'text-destructive font-semibold' : '';

  // `mini`: no cartão do kanban de celular tudo encolhe um degrau — do `sm:`
  // para cima volta ao tamanho normal, que é o usado na lista.
  const eventoBadge = (evento?: DbEvent, mini = false) => (
    <span className={`truncate rounded-md bg-primary/12 px-1.5 py-0.5 font-bold text-primary sm:px-2 sm:text-xs ${mini ? 'text-[10px]' : 'text-xs'}`}>
      {evento?.name || 'Evento removido'}
    </span>
  );
  const catBadge = (evento?: DbEvent, mini = false) => {
    const info = catInfo((evento as any)?.event_category);
    if (!info) return null;
    return (
      <span className={`inline-flex items-center gap-1 truncate rounded-full px-1.5 py-0.5 font-semibold sm:px-2 sm:text-[11px] ${mini ? 'text-[9.5px]' : 'text-[11px]'}`}
        style={{ backgroundColor: `${info.color}22`, color: info.color }}>
        <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: info.color }} />
        {info.label}
      </span>
    );
  };

  const statusSelect = (acao: DbAction) =>
    canEditAcao(acao) ? (
      <Selecao
        variante="pilula"
        value={acao.status}
        onChange={(v) => changeStatus(acao.id, v)}
        options={OPCOES_STATUS_ACAO}
        className={`shrink-0 rounded-full border-0 px-3 py-1 text-xs font-bold ${statusClass(acao.status)}`}
      />
    ) : (
      // Somente leitura: mostra o status sem permitir alterar.
      <span className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold ${statusClass(acao.status)}`}>
        {acao.status}
      </span>
    );

  // Responsável pela ação: dono/admin editam (busca); demais veem um selo.
  const responsavelControl = (acao: DbAction, mini = false) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const current = ((acao as any).responsible as string) || '';
    return (
      <ResponsavelPicker
        value={current}
        options={responsibleNames}
        canEdit={canAssign}
        workload={workload}
        mini={mini}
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
                {acao.delivery_date ? format(parseISO(acao.delivery_date), 'dd/MM/yyyy') : ''}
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
        // Toque: segurar o cartão e arrastar para outra coluna.
        {...(canEditAcao(acao) ? arrastoToque.props(acao.id) : {})}
        // TODOS OS CARTÕES COM A MESMA ALTURA, no celular e no desktop:
        // cada bloco ocupa um número FIXO de linhas (selo 1, título 2, etapa 1,
        // rodapé 1) e nada quebra. Antes o título crescia de uma a três linhas
        // e o quadro ficava com cartões de tamanhos diferentes.
        className={`glass flex flex-col overflow-hidden rounded-lg p-2 shadow-sm transition-shadow hover:shadow-md sm:p-3 ${canEditAcao(acao) ? 'cursor-grab active:cursor-grabbing' : ''} ${classeDoCartao(acao)}`}
        style={{ borderLeft: color ? `3px solid ${color}` : undefined }}
        title={acao.what_to_do || undefined}
      >
        <div className="mb-1 flex h-[17px] min-w-0 items-center gap-1 overflow-hidden sm:mb-1.5 sm:h-[20px] sm:gap-1.5">
          {eventoBadge(evento, true)}
          {atrasado && <AlertTriangle className="h-3 w-3 shrink-0 text-destructive sm:h-3.5 sm:w-3.5" />}
        </div>
        <p className="line-clamp-2 h-[30px] text-[11.5px] font-semibold leading-[15px] text-foreground sm:h-[36px] sm:text-sm sm:leading-[18px]">{acao.what_to_do || '(sem descrição)'}</p>
        <p className="mt-0.5 h-[13px] truncate text-[10px] leading-[13px] text-muted-foreground sm:h-[16px] sm:text-xs sm:leading-[16px]">{acao.category_key}</p>
        <div className="mt-1.5 flex h-[18px] items-center justify-between gap-1 sm:mt-2 sm:h-[20px]">
          {catBadge(evento, true)}
          <span className={`shrink-0 text-[10px] font-semibold sm:text-[11px] ${isAtrasado(acao) ? 'text-destructive' : 'text-muted-foreground'}`}>
            {acao.delivery_date ? format(parseISO(acao.delivery_date), 'dd/MM') : ''}
          </span>
        </div>
        {/* Sempre presente, mesmo sem ninguém atribuído: é o que mantém todos
            os cartões com a mesma altura. */}
        <div className="mt-1.5 border-t border-border/60 pt-1.5 sm:mt-2 sm:pt-2">
          {responsavelControl(acao, true)}
        </div>
      </div>
    );
  };

  if (loading) {
    return (
      <div className="flex min-h-[50vh] max-w-7xl items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
      </div>
    );
  }

  const viewBtn = (mode: ViewMode, Icon: typeof List, title: string) => (
    <button
      onClick={() => setViewMode(mode)}
      // h-10 w-10: a mesma altura dos filtros e da busca, que dividem a linha
      // com estes botões. Com 32px aqui e 40px ao lado, a faixa parecia torta.
      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg transition-colors ${viewMode === mode ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-accent'}`}
      title={title}
    >
      <Icon className="h-4 w-4" />
    </button>
  );

  return (
    <div className="max-w-7xl px-4 pb-6 md:px-8 animate-fade-in">
      <BarraFixa>
      {/*
        Padrão único de cabeçalho do app (o mesmo do CRM): primeira linha com
        o seletor de quem/onde, a BUSCA ocupando o meio e os botões de visão na
        ponta; os filtros caem na linha de baixo, dois por linha no celular.
      */}
      <div className="flex flex-wrap items-center gap-3">
        {isAdmin && (
          <AdminUserPicker
            owners={owners}
            value={adminUserId}
            onChange={setAdminUserId}
            // Abrir o buffet e escolher alguém da equipe já filtra as ações dela.
            onMembro={(_, nome) => setResponsavelFilter(nome)}
            membroFiltrado={responsavelFilter || null}
          />
        )}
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
        {/* Período com DATA ENTRE — o mesmo calendário de intervalo das outras
            telas. Os atalhos de 7/15/30 dias continuam lá dentro: aqui a
            pergunta de todo dia é "o que vem pela frente". */}
        {/* Responsável primeiro, data depois: a pergunta começa em "de quem
            é esta fila" e só então em "de quando". */}
        {canAssign && responsibleNames.length > 0 && (
          <ResponsavelFilter
            compacto
            workload={workload}
            className="sm:w-52"
            value={responsavelFilter} options={responsaveisComAcao} onChange={setResponsavelFilter}
          />
        )}
        {/* Cargo de quem é responsável — "o que é do Comercial". */}
        {canAssign && cargosDisponiveis.length > 0 && (
          <Selecao
            className="w-auto shrink-0 sm:w-44"
            compacto
            icone={Briefcase}
            value={cargoFiltro}
            onChange={setCargoFiltro}
            vazio="Todos os cargos"
            title="Filtrar por cargo do responsável"
            options={cargosDisponiveis}
          />
        )}
        {/* CAMPANHA — "de qual campanha é esta fila". Entra entre "de quem" e
            "de quando", que é a ordem em que a pergunta costuma vir.
            O menu abre com busca (a lupa lá dentro): são dezenas de campanhas,
            quase todas começando pelo mesmo tipo de nome, e rolar a lista para
            achar "Páscoa" é mais lento que digitar três letras. */}
        {eventosDisponiveis.length > 1 && (
          <FiltroDropdown
            multi
            compacto
            icone={Megaphone}
            className="sm:w-52"
            classeMenu="w-72"
            envolverTexto
            opcoes={eventosDisponiveis}
            valores={eventosFiltro}
            onChange={setEventosFiltro}
            rotuloTodos="Todas as campanhas"
            rotuloTodosCurto="Campanhas"
            title="Filtrar por campanha"
          />
        )}
        {viewMode !== 'calendar' && (
          <FiltroPeriodo valor={periodo} onChange={setPeriodo} atalhos className="sm:w-44" />
        )}
        {/* Só aparece quando há atrasada fora do período: é o aviso de que
            existe coisa vencida que o filtro está escondendo. */}
        {viewMode !== 'calendar' && (atrasadasFora > 0 || mostrarAtrasadas) && (
            <button
              type="button"
              onClick={() => setMostrarAtrasadas((v) => !v)}
              title={mostrarAtrasadas
                ? 'Mostrando também as atrasadas de fora do período'
                : `${atrasadasFora} ação(ões) atrasada(s) fora do período`}
              className={`flex h-10 shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-[12.5px] font-semibold transition-colors ${
                mostrarAtrasadas
                  ? 'border-destructive/60 bg-destructive/10 text-destructive'
                  : 'border-border text-muted-foreground hover:bg-accent'
              }`}
            >
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span className="hidden sm:inline">{mostrarAtrasadas ? 'Atrasadas' : `+${atrasadasFora} atrasadas`}</span>
            </button>
        )}
        {/* Na visão calendário, a navegação de mês entra na MESMA linha dos
            filtros — ela é um filtro (que mês estou vendo), não um cabeçalho. */}
        {viewMode === 'calendar' && (
          <div className="flex min-w-0 flex-1 sm:flex-none"><CalendarNav /></div>
        )}

        {/*
          ÚLTIMA LINHA: busca (ou o resumo do mês) e os botões de visão juntos.
          `w-full` força a quebra no celular; no desktop `sm:contents` dissolve
          o agrupador e tudo volta para a linha única.
        */}
        <div className="flex w-full min-w-0 items-center gap-3 sm:contents">
          {viewMode === 'calendar' ? (
            <CalendarSummary acoes={calendarAcoes} />
          ) : (
            <CampoBusca
              value={search}
              onChange={setSearch}
              placeholder="Buscar ação…"
              className="min-w-0 flex-1 sm:max-w-xs"
            />
          )}
          <div className="ml-auto flex shrink-0 items-center gap-1">
            {/* ORDENAR: um controle só para as três visões (cartão não tem
                cabeçalho para clicar), no celular e no computador. Fica
                colado às visões porque responde a elas; no calendário vale
                dentro de cada situação do dia escolhido. O "voltar" só
                aparece para quem tem a ordem própria guardada. `[&>button]`:
                o botão do menu ganha a altura dos vizinhos, senão a faixa
                fica torta. */}
              <>
                <BotaoOrdemPadrao visivel={personalizada} onClick={voltarAoPadrao} className="h-10 w-10 rounded-lg" />
                <div className="flex [&>button]:h-10 [&>button]:w-10">
                  <OrdenarPorMenu
                    colunas={COLUNAS_DA_ORDEM}
                    ordenacao={{ colunaId: ordem.campo, direcao: ordem.asc ? 'asc' : 'desc' }}
                    onOrdenar={(id) => ordenar(id as CampoOrdem)}
                  />
                </div>
                {/* O traço separa "ordem" de "visão" só no computador: no
                    celular a linha é curta e a busca precisa do espaço. É a
                    mesma barra da tela gêmea (Operações > Próximas ações). */}
                <span aria-hidden className="mx-0.5 hidden h-6 w-px shrink-0 bg-border sm:block" />
              </>
            {viewBtn('kanban', LayoutGrid, 'Kanban')}
            {viewBtn('list', List, 'Lista')}
            {viewBtn('calendar', CalendarDays, 'Calendário')}
          </div>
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
          /*
            MINI KANBAN no celular: as quatro colunas ficam lado a lado numa
            faixa que rola de lado, com "encaixe" (snap) a cada coluna. Empilhadas
            elas viravam quatro listas em sequência — o kanban existe justamente
            para mostrar as etapas UMA AO LADO DA OUTRA. No desktop volta a ser
            grade normal.
            `-mx-4 px-4`: a faixa sangra até a borda da tela, então a próxima
            coluna aparece cortada e diz "tem mais para o lado".
          */
          <div data-faixa-kanban className="-mx-4 flex snap-x snap-mandatory gap-2 overflow-x-auto px-4 pb-2 [scrollbar-width:none] sm:mx-0 sm:grid sm:grid-cols-2 sm:gap-4 sm:overflow-visible sm:px-0 sm:pb-0 xl:grid-cols-4">
            {KANBAN_COLS.map((col) => (
              <div
                key={col}
                // `data-coluna`: é por ele que o arrasto com o DEDO descobre
                // onde o cartão foi solto (ver use-arrastar-toque).
                data-coluna={col}
                onDragOver={(e) => { e.preventDefault(); if (dragOverCol !== col) setDragOverCol(col); }}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOverCol(null);
                  const id = e.dataTransfer.getData('text/plain');
                  if (id) changeStatus(id, statusDaColuna(col));
                }}
                // 152px no celular: cabem duas colunas inteiras e o começo da
                // terceira, que é o que faz o quadro parecer um quadro.
                className={`w-[152px] shrink-0 snap-start rounded-xl border p-2 transition-colors sm:w-auto sm:shrink sm:p-3 ${dragOverCol === col ? 'border-primary bg-primary/[0.05]' : 'border-border bg-muted/20'}`}
              >
                {/*
                  No celular as quatro colunas viram uma pilha, e cada uma
                  despejava a lista inteira — com 98 atrasadas era rolagem sem
                  fim antes de achar qualquer coisa. Aqui o cabeçalho da coluna
                  vira botão: abre a que interessa. No desktop as colunas ficam
                  lado a lado e sempre abertas (o `sm:` cuida disso).
                */}
                <div className="mb-2 flex items-center justify-between gap-1 sm:mb-3 sm:gap-2">
                  <span className={`truncate rounded-full px-1.5 py-0.5 text-[10px] font-bold sm:px-2.5 sm:py-1 sm:text-xs ${col === 'Atrasado' ? 'bg-destructive/15 text-destructive' : statusClass(col)}`}>{col}</span>
                  <span className="shrink-0 text-[10px] font-semibold text-muted-foreground sm:text-xs">{byStatus[col].length}</span>
                </div>
                <div className="space-y-1.5 sm:space-y-2">
                  {byStatus[col].length === 0 ? (
                    <p className="rounded-lg border border-dashed border-border px-2 py-4 text-center text-[10px] text-muted-foreground sm:px-3 sm:py-6 sm:text-xs">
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
