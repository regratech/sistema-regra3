// Próximas Ações das OPERAÇÕES — a fila do que fazer, entre todas as operações.
//
// Mesma tela das Próximas Ações de Ações de Vendas: três visões (kanban, lista
// e calendário), mesmos filtros (período, responsável, busca, "minhas ações"
// para membro) e as mesmas preferências lembradas entre sessões. O que muda é a
// origem: aqui as ações pertencem a operações, e a cor vem do TIPO do evento.
//
// A ORDEM DA FILA (pedido do dono, 06/10/2026: "essas regras devem ter em
// todos os lugares que têm ações, em operações também"). Os cartões não têm
// cabeçalho para clicar, então o "Ordenar" mora na barra, junto dos botões de
// visão, e vale para a lista e para o quadro: dentro de cada seção ou coluna
// de status, manda a ordem escolhida. O calendário não muda (lá a ordem é o
// dia). A escolha mora no banco (acoes.proximas-operacoes, useOrdemTabela):
// o admin do Regra 3 grava o padrão de todos; os demais gravam a própria, que
// ganha o "Voltar à ordem padrão". Sem escolha de ninguém, a de sempre: a
// entrega mais antiga primeiro.
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { format, parseISO } from 'date-fns';
import { toast } from 'sonner';
import { invalidarAcoesDeOperacao } from '@/lib/acoes-sync';
import { classeDaLinha, acaoAtrasada, colunaDoQuadro, statusDaColuna, COLUNAS_DO_QUADRO, type ColunaDoQuadro } from '@/lib/acoes-prazo';
import { useIsAdmin } from '@/hooks/use-is-admin';
import { useMembership } from '@/hooks/use-membership';
import { useOperacoesEscopo } from '@/hooks/use-operacoes-escopo';
import {
  getOperacoes, getTodasAcoes, getTipos, updateAcao, empresaDoDono,
  getEquipeDoBuffet, meuUsuarioId,
  COR_TIPO_PADRAO, type OperacaoAcao, type Operacao,
} from '@/lib/operacoes-store';
import { getMyMembers, getCargos, type DbAction, type DbEvent } from '@/lib/supabase-store';
import BarraFixa from '@/components/BarraFixa';
import FiltroDropdown from '@/components/FiltroDropdown';
import AdminUserPicker from '@/components/AdminUserPicker';
import TipoPicker from '@/components/operacoes/TipoPicker';
import EventCalendar, { CalendarNav, CalendarSummary } from '@/components/EventCalendar';
import ResponsavelPicker, { ResponsavelFilter, SEM_RESPONSAVEL } from '@/components/ResponsavelPicker';
import Selecao from '@/components/Selecao';
import { OPCOES_STATUS_ACAO } from '@/lib/operacoes-store';
import {
  Briefcase, CalendarDays, CheckCircle2, ChevronDown, ChevronUp, List, LayoutGrid, AlertTriangle, Search, Users,
  PartyPopper,
} from 'lucide-react';
import CampoBusca from '@/components/CampoBusca';
import { combinaAlgum } from '@/lib/texto';
import { useArrastarToque } from '@/hooks/use-arrastar-toque';
import { useEstadoPersistente } from '@/hooks/use-estado-persistente';
import FiltroPeriodo, { PERIODO_VAZIO, type Periodo } from '@/components/FiltroPeriodo';
import OrdenarPorMenu from '@/components/OrdenarPorMenu';
import { BotaoOrdemPadrao, compararPor, type Ordem } from '@/components/ThOrd';
import { useOrdemTabela } from '@/hooks/use-ordem-tabela';

type ViewMode = 'kanban' | 'list' | 'calendar';
const KANBAN_COLS = COLUNAS_DO_QUADRO;

// Pelo que a fila se ordena: o que o cartão mostra. Mesmos nomes e mesma
// sequência do menu da tela gêmea (Ações de vendas > Próximas ações), com
// "Operação" no lugar de "Evento" e o tipo logo depois, que o cartão daqui
// mostra em selo. Quem usa as duas telas acha cada opção no mesmo lugar.
// O status fica de fora porque as duas visões já agrupam por ele (seção da
// lista, coluna do quadro): ordenar por status não mudaria nada na tela.
type CampoDaFila = 'entrega' | 'acao' | 'operacao' | 'tipo' | 'etapa' | 'responsavel';
const CAMPOS_DA_FILA: Array<{ id: CampoDaFila; label: string }> = [
  { id: 'entrega', label: 'Data de entrega' },
  { id: 'acao', label: 'Ação' },
  { id: 'operacao', label: 'Operação' },
  { id: 'tipo', label: 'Tipo' },
  { id: 'etapa', label: 'Etapa' },
  { id: 'responsavel', label: 'Responsável' },
];
const CAMPOS_VALIDOS = CAMPOS_DA_FILA.map((c) => c.id);
// A ordem de antes disto, que vale enquanto ninguém escolheu outra.
const ORDEM_DO_SISTEMA: Ordem<CampoDaFila> = { campo: 'entrega', asc: true };

export default function ProximasAcoesOperacoesPage() {
  // Preferências lembradas entre sessões, em chaves próprias — a visão daqui
  // não deve mexer na da tela de campanhas.
  // Período (data ENTRE duas datas). Vazio = todos.
  const [periodo, setPeriodoState] = useState<Periodo>(() => {
    try {
      const bruto = localStorage.getItem('r3.op.periodoAcoes');
      const p = bruto ? JSON.parse(bruto) : null;
      return p && typeof p.de === 'string' ? p as Periodo : PERIODO_VAZIO;
    } catch { return PERIODO_VAZIO; }
  });
  const setPeriodo = (v: Periodo) => {
    setPeriodoState(v);
    try {
      if (v.de) localStorage.setItem('r3.op.periodoAcoes', JSON.stringify(v));
      else localStorage.removeItem('r3.op.periodoAcoes');
    } catch { /* segue em memória */ }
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
  // Todas as seções começam FECHADAS — ver o porquê em ProximasAcoesPage.
  const [openSections, setOpenSections] = useEstadoPersistente<Record<string, boolean>>(
    'acoesOps.secoes', {},
  );
  const [dragOverCol, setDragOverCol] = useState<string | null>(null);
  // Trazer de volta as atrasadas que caíram fora do período escolhido.
  const [mostrarAtrasadas, setMostrarAtrasadas] = useEstadoPersistente('acoesOps.atrasadas', false);
  const [search, setSearch] = useEstadoPersistente('acoesOps.busca', '');
  const [soMinhas, setSoMinhas] = useState(true);
  const [responsavelFilter, setResponsavelFilter] = useEstadoPersistente('acoesOps.responsavel', '');
  // Filtro por CARGO de quem é responsável ('' = todos).
  const [cargoFiltro, setCargoFiltro] = useEstadoPersistente('acoesOps.cargo', '');
  const [tipoFiltro, setTipoFiltro] = useEstadoPersistente('acoesOps.tipo', '');
  // Filtro por EVENTO (a operação). Lista vazia = todos. Guarda o id e não o
  // nome: dois casamentos "Silva" em datas diferentes são eventos diferentes.
  const [operacoesFiltro, setOperacoesFiltro] = useEstadoPersistente<string[]>('acoesOps.operacoes', []);
  // A ordem da fila, guardada no banco: a minha, senão a do admin, senão a de
  // sempre. Chave própria: a de Ações de vendas é outra tela, outra escolha.
  const { ordem, ordenar, personalizada, voltarAoPadrao } = useOrdemTabela<CampoDaFila>(
    'acoes.proximas-operacoes', ORDEM_DO_SISTEMA, { validas: CAMPOS_VALIDOS },
  );

  const { isAdmin } = useIsAdmin();
  const { isMember, isEditor, isTeamAdmin, name: myName } = useMembership();
  const isFullEditor = !isMember || isTeamAdmin;
  const canAssign = isFullEditor;
  // Compara VÍNCULO, não nome: homônimo na equipe daria acesso ao trabalho do
  // outro, e renomear um membro tirava o acesso dele ao que é dele.
  const { data: meuUsuario = null } = useQuery({
    queryKey: ['meu-usuario-crm'], queryFn: meuUsuarioId,
  });
  const canEditAcao = (a: OperacaoAcao) =>
    isFullEditor || (isEditor && !!meuUsuario && a.responsavel_usuario_id === meuUsuario);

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

  const { data: empresaDoBuffet = null } = useQuery({
    queryKey: ['empresa-do-dono', buffetId],
    enabled: !!buffetId,
    queryFn: () => empresaDoDono(buffetId!),
  });
  const { data: equipe = [] } = useQuery({
    queryKey: ['equipe-do-buffet', empresaDoBuffet],
    enabled: !!empresaDoBuffet,
    queryFn: () => getEquipeDoBuffet(empresaDoBuffet!),
  });
  const responsibleNames = useMemo(() => equipe.map((p) => p.nome), [equipe]);

  // CARGO de cada responsável. A ação guarda o vínculo (usuario.id); o cargo
  // mora no registro da equipe do calendário — `usuario.member_id` é a ponte.
  const { data: membrosDoBuffet = [] } = useQuery({
    queryKey: ['members', buffetId],
    enabled: !!buffetId,
    queryFn: () => getMyMembers(buffetId!),
  });
  const { data: cargos = [] } = useQuery({
    queryKey: ['cargos', buffetId],
    enabled: !!buffetId,
    queryFn: () => getCargos(buffetId!),
  });
  const cargoPorUsuario = useMemo(() => {
    const porMember = new Map(membrosDoBuffet.map((m) => [m.id, m.cargo_id]));
    const m = new Map<string, string>();
    equipe.forEach((p) => {
      const c = p.member_id ? porMember.get(p.member_id) : null;
      if (c) m.set(p.id, c);
    });
    return m;
  }, [equipe, membrosDoBuffet]);

  // Só os cargos de quem tem ação nesta tela (mais o escolhido).
  const cargosDisponiveis = useMemo(() => {
    const presentes = new Set<string>();
    acoes.forEach((a) => {
      const c = a.responsavel_usuario_id ? cargoPorUsuario.get(a.responsavel_usuario_id) : null;
      if (c) presentes.add(c);
    });
    if (cargoFiltro) presentes.add(cargoFiltro);
    return cargos.filter((c) => presentes.has(c.id)).map((c) => ({ value: c.id, label: c.nome }));
  }, [acoes, cargoPorUsuario, cargos, cargoFiltro]);

  // Carga por responsável, para a bolinha do filtro: verde tem ação aberta,
  // cinza não tem. Sai das ações já carregadas — nenhuma consulta a mais.
  const workload = useMemo(() => {
    const m: Record<string, { abertas: number; concluidas: number }> = {};
    acoes.forEach((a) => {
      if (a.hidden) return;
      const nome = a.responsible ?? '';
      if (!nome) return;
      const alvo = (m[nome] ||= { abertas: 0, concluidas: 0 });
      if (a.status === 'Concluído') alvo.concluidas++;
      else alvo.abertas++;
    });
    return m;
  }, [acoes]);

  const opPorId = useMemo(() => Object.fromEntries(operacoes.map((o) => [o.id, o])) as Record<string, Operacao>, [operacoes]);
  // Só os tipos que aparecem nas operações deste buffet — filtrar por um tipo
  // que ele não usa não leva a lugar nenhum.
  const tiposVisiveis = useMemo(
    () => tipos.filter((t) => operacoes.some((o) => o.tipo_key === t.key)),
    [tipos, operacoes],
  );
  const corDoTipo = (key?: string) => tipos.find((t) => t.key === key)?.color ?? COR_TIPO_PADRAO;
  const rotuloDoTipo = (key?: string) => tipos.find((t) => t.key === key)?.label ?? '';

  // O FILTRO mostra só quem tem ação aqui (mais o escolhido); atribuir
  // continua oferecendo a equipe inteira.
  const responsaveisComAcao = useMemo(() => {
    const presentes = new Set(acoes.map((a) => a.responsible ?? '').filter(Boolean));
    if (responsavelFilter && responsavelFilter !== SEM_RESPONSAVEL) presentes.add(responsavelFilter);
    return responsibleNames.filter((n) => presentes.has(n));
  }, [acoes, responsibleNames, responsavelFilter]);

  const todayStr = format(new Date(), 'yyyy-MM-dd');
  const isPast = (a: OperacaoAcao) => !!a.delivery_date && a.delivery_date < todayStr;
  // ATRASADO COMO AVISO: não concluída e vencida (regra única de
  // `acoes-prazo.ts`). Pinta a linha, a data e o selo.
  //
  // A COLUNA 'Atrasado' usa outra conta, `colunaDoQuadro`, mais estrita. Uma
  // responde "está devendo alguma coisa?", a outra "onde o cartão mora?".
  const isAtrasado = (a: OperacaoAcao) => acaoAtrasada(a.status, a.delivery_date, todayStr);

  /** Filtros de escopo (quem vê o quê) — valem também no calendário. */
  const noEscopo = (a: OperacaoAcao) => {
    // Ação órfã (operação excluída ou fora do buffet em foco) não aparece:
    // sem a operação, o cartão não diz de que evento é.
    if (!opPorId[a.operacao_id]) return false;
    // Ação oculta pelo buffet não entra na fila de trabalho.
    if (!a.delivery_date || a.hidden) return false;
    // "Só minhas" por vínculo: com homônimo na equipe, comparar nome mostrava
    // ao membro a fila do xará.
    if (isMember && soMinhas && a.responsavel_usuario_id !== meuUsuario) return false;
    const resp = a.responsible ?? '';
    // Cargo: filtra pelo cargo de quem é responsável.
    if (cargoFiltro && (!a.responsavel_usuario_id || cargoPorUsuario.get(a.responsavel_usuario_id) !== cargoFiltro)) return false;
    if (responsavelFilter === SEM_RESPONSAVEL) { if (resp !== '') return false; }
    else if (responsavelFilter && resp !== responsavelFilter) return false;
    if (tipoFiltro && opPorId[a.operacao_id]?.tipo_key !== tipoFiltro) return false;
    // Evento escolhido a dedo. Vazio quer dizer "todos" (padrão do FiltroDropdown).
    if (operacoesFiltro.length > 0 && !operacoesFiltro.includes(a.operacao_id)) return false;
    return true;
  };

  /**
   * Os eventos que TÊM ação nesta tela — são esses que entram no filtro.
   *
   * Listar a agenda inteira encheria o menu de evento sem ação nenhuma, e
   * escolher um deles devolveria a tela vazia sem dizer por quê. O escolhido
   * fica na lista mesmo que perca as ações, senão o filtro sumiria com ele
   * próprio ligado e não haveria como desligar.
   *
   * Nome REPETIDO ganha a data: "Casamento Silva" duas vezes vira duas linhas
   * iguais e não dá para escolher. Nome único dispensa a data.
   */
  const operacoesDisponiveis = useMemo(() => {
    const presentes = new Map<string, Operacao>();
    acoes.forEach((a) => {
      if (a.hidden) return;
      const op = opPorId[a.operacao_id];
      if (op) presentes.set(op.id, op);
    });
    operacoesFiltro.forEach((id) => {
      const op = opPorId[id];
      if (op && !presentes.has(id)) presentes.set(id, op);
    });
    const lista = [...presentes.values()];
    const vezesPorNome = new Map<string, number>();
    lista.forEach((o) => vezesPorNome.set(o.name, (vezesPorNome.get(o.name) ?? 0) + 1));
    return lista
      .map((o) => ({
        value: o.id,
        label: (vezesPorNome.get(o.name) ?? 0) > 1 && o.event_date
          ? `${o.name} · ${format(parseISO(o.event_date), 'dd/MM/yyyy')}`
          : o.name,
      }))
      .sort((x, y) => x.label.localeCompare(y.label, 'pt-BR'));
  }, [acoes, opPorId, operacoesFiltro]);

  const comparar = useMemo(() => {
    // A ORDEM ESCOLHIDA (ver o topo do arquivo). É viva: a lista se reordena
    // quando os dados mudam. Vazio vai para o fim nas duas direções (regra do
    // compararPor). Empate: a entrega mais antiga primeiro, que é a pergunta
    // da fila ("o que vence antes?").
    //
    // Na coluna Operação o nome não basta: dois "Casamento Silva" em datas
    // diferentes empatam, e o desempate pela entrega misturava as ações dos
    // dois (o cartão só mostra o nome, então não havia como separar). Quem
    // ordena por operação quer cada uma inteira, em bloco. Por isso, antes da
    // entrega, desempata pela própria operação: a de data mais cedo primeiro,
    // sem data no fim, e o id quando até a data coincide.
    const valor: Record<CampoDaFila, (a: OperacaoAcao) => string | null> = {
      operacao: (a) => opPorId[a.operacao_id]?.name || null,
      tipo: (a) => rotuloDoTipo(opPorId[a.operacao_id]?.tipo_key) || null,
      acao: (a) => a.what_to_do || null,
      etapa: (a) => a.bloco || null,
      entrega: (a) => a.delivery_date ?? null,
      responsavel: (a) => a.responsible || null,
    };
    const principal = compararPor(valor[ordem.campo], ordem.asc);
    const porOperacao: (a: OperacaoAcao, b: OperacaoAcao) => number = ordem.campo === 'operacao'
      ? compararPor<OperacaoAcao>((a) => {
          const o = opPorId[a.operacao_id];
          return o ? `${o.event_date || '9999-12-31'}|${o.id}` : null;
        }, true)
      : () => 0;
    const porEntrega = compararPor<OperacaoAcao>((a) => a.delivery_date ?? null, true);
    return (a: OperacaoAcao, b: OperacaoAcao) => principal(a, b) || porOperacao(a, b) || porEntrega(a, b);
    // `tipos` entra pelo rótulo do tipo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opPorId, tipos, ordem.campo, ordem.asc]);

  const relevantAcoes = useMemo(() => {
    const q = search.trim().toLowerCase();
    return acoes.filter((a) => {
      if (!noEscopo(a)) return false;
      const op = opPorId[a.operacao_id];
      // Busca sem acento nem caixa (ver lib/texto).
      if (!combinaAlgum([a.what_to_do, a.bloco, op?.name, op?.cliente_nome, a.responsible], q)) return false;
      if (!periodo.de) return true; // sem período escolhido = tudo
      const dentro = a.delivery_date! >= periodo.de && a.delivery_date! <= (periodo.ate || periodo.de);
      // O período FILTRA de verdade; as atrasadas em aberto voltam pelo botão
      // "+N atrasadas" ao lado do filtro — ver o mesmo raciocínio na tela de
      // próximas ações do calendário.
      const atrasadoAberto = a.delivery_date! < todayStr && a.status !== 'Concluído';
      return dentro || (mostrarAtrasadas && atrasadoAberto);
    }).sort(comparar);
    // O cargo faltava aqui e a fila só obedecia ao filtro de cargo quando
    // outro filtro mudava.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [acoes, periodo, todayStr, opPorId, search, isMember, soMinhas, meuUsuario, responsavelFilter, tipoFiltro, mostrarAtrasadas, operacoesFiltro, cargoFiltro, cargoPorUsuario, comparar]);

  /** Quantas atrasadas em aberto o período está escondendo agora. */
  const atrasadasFora = useMemo(() => {
    if (!periodo.de || mostrarAtrasadas) return 0;
    const ate = periodo.ate || periodo.de;
    return acoes.filter((a) => {
      if (!noEscopo(a)) return false;
      if (a.delivery_date! >= periodo.de && a.delivery_date! <= ate) return false;
      return a.delivery_date! < todayStr && a.status !== 'Concluído';
    }).length;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [acoes, periodo, todayStr, mostrarAtrasadas, opPorId, isMember, soMinhas, meuUsuario, responsavelFilter, tipoFiltro, operacoesFiltro, cargoFiltro, cargoPorUsuario]);

  // Calendário: só os filtros de escopo (o mês inteiro, sem período nem busca).
  // A grade reparte por dia e por situação com sort estável, então a ordem
  // escolhida vale dentro de cada situação do dia.
  const calendarAcoes = useMemo(() => acoes.filter(noEscopo).sort(comparar),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [acoes, isMember, soMinhas, meuUsuario, responsavelFilter, tipoFiltro, opPorId, operacoesFiltro, cargoFiltro, cargoPorUsuario, comparar]);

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

  // ONDE CADA AÇÃO MORA — serve ao quadro E aos grupos da lista.
  //
  // Usa `colunaDoQuadro` e não `isAtrasado`: a coluna 'Atrasado' empresta
  // cartões só de 'Pendente'. Com a conta ampla, soltar um cartão em 'Iniciado'
  // gravava o status novo e ele voltava na hora para 'Atrasado' (a data seguia
  // vencida), e o arrastar parecia não funcionar.
  const byStatus = useMemo(() => {
    const m: Record<string, OperacaoAcao[]> = { Atrasado: [], Pendente: [], Iniciado: [], Concluído: [] };
    relevantAcoes.forEach((a) => {
      m[colunaDoQuadro(a.status, a.delivery_date, todayStr)].push(a);
    });
    return m;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [relevantAcoes]);

  const changeStatus = async (id: string, novoStatus: string) => {
    const alvo = acoes.find((a) => a.id === id);
    if (alvo && !canEditAcao(alvo)) return;
    // Corta buscas EM VOO antes de escrever o otimista. Desde que o app passou
    // a ouvir o Realtime, uma busca disparada por um aviso de segundos atrás
    // pode pousar DEPOIS deste arrasto e trazer o status velho por cima dele —
    // o cartão andaria e voltaria sozinho. Cancelar é o remédio padrão do React
    // Query para essa corrida.
    await qc.cancelQueries({ queryKey: acoesKey });
    qc.setQueryData<OperacaoAcao[]>(acoesKey, (old) =>
      old ? old.map((a) => (a.id === id ? { ...a, status: novoStatus as OperacaoAcao['status'] } : a)) : old);
    try {
      await updateAcao(id, { status: novoStatus as OperacaoAcao['status'] });
      if (novoStatus === 'Concluído') toast.success('Tarefa concluída! 🎉');
      // Avisa as outras telas — inclusive o checklist da operação, que antes
      // ficava com o status velho depois de um arrasto aqui.
      invalidarAcoesDeOperacao(qc);
    } catch (e) {
      // Desfaz o otimista: sem isto, gravação recusada deixava o valor errado.
      qc.setQueryData<OperacaoAcao[]>(acoesKey, (old) =>
        old && alvo ? old.map((a) => (a.id === id ? alvo : a)) : old);
      toast.error((e as Error).message || 'Erro ao atualizar o status.');
    }
  };

  const atribuir = async (id: string, usuarioId: string) => {
    const nome = equipe.find((p) => p.id === usuarioId)?.nome ?? '';
    qc.setQueryData<OperacaoAcao[]>(acoesKey, (old) =>
      old ? old.map((a) => (a.id === id
        ? { ...a, responsavel_usuario_id: usuarioId || null, responsible: nome }
        : a)) : old);
    try {
      await updateAcao(id, { responsavel_usuario_id: usuarioId || null });
      invalidarAcoesDeOperacao(qc);
    } catch (e) {
      qc.invalidateQueries({ queryKey: acoesKey });
      toast.error((e as Error).message || 'Erro ao atribuir responsável.');
    }
  };

  const statusClass = (s: string) =>
    s === 'Concluído' ? 'status-concluido' : s === 'Iniciado' ? 'status-iniciado' : 'status-pendente';

  // Arrastar com o DEDO (o `draggable` do HTML só responde a mouse). "Atrasado"
  // não é status: soltar lá devolve a ação para Pendente, como no desktop.
  const arrastoToque = useArrastarToque((id, coluna) =>
    changeStatus(id, statusDaColuna(coluna as ColunaDoQuadro)));
  // Cor do retângulo: concluído cinza, vencido tijolo, pendente no prazo
  // amarelo, iniciado sem cor — regra única em `acoes-prazo.ts`.
  //
  // Não usa o `isAtrasado` daqui: aquele é o critério da COLUNA do quadro (só
  // Pendente). A cor segue o prazo ("não concluída e vencida"), igual às telas
  // de detalhe — senão a mesma ação teria cores diferentes em duas telas.
  const rowClass = (a: OperacaoAcao) =>
    classeDaLinha(a.status, isAtrasado(a));
  // No QUADRO a cor sai só por status: a coluna já se chama "Atrasado".
  const classeDoCartao = (a: OperacaoAcao) => classeDaLinha(a.status, false);
  const classeDaData = (a: OperacaoAcao) => (isAtrasado(a) ? 'text-destructive font-semibold' : '');

  // A ação só chega aqui com a operação carregada (o filtro de escopo descarta
  // as órfãs), então não há caso de "operação removida" para tratar.
  // `mini`: no cartão do kanban de celular tudo encolhe um degrau — do `sm:`
  // para cima volta ao tamanho normal, que é o usado na lista.
  const operacaoBadge = (op: Operacao, mini = false) => (
    <span className={`truncate rounded-md bg-primary/12 px-1.5 py-0.5 font-bold text-primary sm:px-2 sm:text-xs ${mini ? 'text-[10px]' : 'text-xs'}`}>
      {op.name}
    </span>
  );

  const tipoBadge = (op?: Operacao, mini = false) => {
    if (!op) return null;
    const cor = corDoTipo(op.tipo_key);
    return (
      <span className={`inline-flex items-center gap-1 truncate rounded-full px-1.5 py-0.5 font-semibold sm:px-2 sm:text-[11px] ${mini ? 'text-[9.5px]' : 'text-[11px]'}`}
        style={{ backgroundColor: `${cor}22`, color: cor }}>
        <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: cor }} />
        {rotuloDoTipo(op.tipo_key)}
      </span>
    );
  };

  const statusSelect = (a: OperacaoAcao) =>
    canEditAcao(a) ? (
      <Selecao
        variante="pilula"
        value={a.status}
        onChange={(v) => changeStatus(a.id, v)}
        options={OPCOES_STATUS_ACAO}
        className={`shrink-0 rounded-full border-0 px-3 py-1 text-xs font-bold ${statusClass(a.status)}`}
      />
    ) : (
      <span className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold ${statusClass(a.status)}`}>{a.status}</span>
    );

  const responsavelControl = (a: OperacaoAcao, mini = false) => (
    <ResponsavelPicker
      value={a.responsavel_usuario_id ?? ''}
      pessoas={equipe}
      // Quem saiu da equipe continua com o nome na ação que era dele.
      nomeAtual={a.responsible}
      canEdit={canAssign}
      mini={mini}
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
                {a.delivery_date ? format(parseISO(a.delivery_date), 'dd/MM/yyyy') : 'sem data'}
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
        // Toque: segurar o cartão e arrastar para outra coluna.
        {...(canEditAcao(a) ? arrastoToque.props(a.id) : {})}
        // TODOS OS CARTÕES COM A MESMA ALTURA, no celular e no desktop:
        // cada bloco ocupa um número FIXO de linhas (selo 1, título 2, etapa 1,
        // rodapé 1) e nada quebra. Antes o título crescia de uma a três linhas
        // e o quadro ficava com cartões de tamanhos diferentes.
        className={`glass flex flex-col overflow-hidden rounded-lg p-2 shadow-sm transition-shadow hover:shadow-md sm:p-3 ${canEditAcao(a) ? 'cursor-grab active:cursor-grabbing' : ''} ${classeDoCartao(a)}`}
        style={{ borderLeft: `3px solid ${cor}` }}
        title={a.what_to_do || undefined}
      >
        <div className="mb-1 flex h-[17px] min-w-0 items-center gap-1 overflow-hidden sm:mb-1.5 sm:h-[20px] sm:gap-1.5">
          {operacaoBadge(op, true)}
          {isAtrasado(a) && <AlertTriangle className="h-3 w-3 shrink-0 text-destructive sm:h-3.5 sm:w-3.5" />}
        </div>
        <p className="line-clamp-2 h-[30px] text-[11.5px] font-semibold leading-[15px] text-foreground sm:h-[36px] sm:text-sm sm:leading-[18px]">{a.what_to_do || '(sem descrição)'}</p>
        <p className="mt-0.5 h-[13px] truncate text-[10px] leading-[13px] text-muted-foreground sm:h-[16px] sm:text-xs sm:leading-[16px]">{a.bloco}</p>
        <div className="mt-1.5 flex h-[18px] items-center justify-between gap-1 sm:mt-2 sm:h-[20px]">
          {tipoBadge(op, true)}
          <span className={`shrink-0 text-[10px] font-semibold sm:text-[11px] ${isAtrasado(a) ? 'text-destructive' : 'text-muted-foreground'}`}>
            {a.delivery_date ? format(parseISO(a.delivery_date), 'dd/MM') : ''}
          </span>
        </div>
        {/* Sempre presente, mesmo sem ninguém atribuído: é o que mantém todos
            os cartões com a mesma altura. */}
        <div className="mt-1.5 border-t border-border/60 pt-1.5 sm:mt-2 sm:pt-2">{responsavelControl(a, true)}</div>
      </div>
    );
  };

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

  if (isLoading) {
    return (
      <div className="flex min-h-[50vh] max-w-7xl items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
      </div>
    );
  }

  return (
    <div className="max-w-7xl animate-fade-in px-4 pb-6 md:px-8">
      <BarraFixa>
        <div className="flex flex-wrap items-center gap-3">
          {/* Padrão único de cabeçalho: seletor e filtros em cima; busca e
              botões de visão juntos na ÚLTIMA linha. */}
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
          {/* Responsável primeiro, data depois — ver ProximasAcoesPage. */}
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
          {/* Período com DATA ENTRE, com os atalhos de 7/15/30 dias dentro. */}
          {viewMode !== 'calendar' && (
            <FiltroPeriodo valor={periodo} onChange={setPeriodo} atalhos className="sm:w-44" />
          )}
          {/* Aviso de que existe coisa vencida que o período está escondendo. */}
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
          {/* Tipo de evento em ícone, como na lista de Operações. */}
          <TipoPicker
            tipos={tiposVisiveis} value={tipoFiltro} onChange={setTipoFiltro}
            permiteTodos compacto className="sm:w-44"
          />
          {/* EVENTO — logo depois do tipo: primeiro "que espécie de evento",
              depois "qual deles". O menu abre com busca (a lupa lá dentro):
              são dezenas de eventos com nomes parecidos, e digitar três letras
              é mais rápido que rolar a lista. */}
          {operacoesDisponiveis.length > 1 && (
            <FiltroDropdown
              multi
              compacto
              icone={PartyPopper}
              className="sm:w-52"
              classeMenu="w-72"
              envolverTexto
              opcoes={operacoesDisponiveis}
              valores={operacoesFiltro}
              onChange={setOperacoesFiltro}
              rotuloTodos="Todos os eventos"
              rotuloTodosCurto="Eventos"
              title="Filtrar por evento"
            />
          )}
          {/* Na visão calendário, a navegação de mês entra na MESMA linha dos
              filtros — ela é um filtro (que mês estou vendo). */}
          {viewMode === 'calendar' && (
            <div className="flex min-w-0 flex-1 sm:flex-none"><CalendarNav /></div>
          )}

          {/* ÚLTIMA LINHA: busca (ou o resumo do mês) e os botões de visão
              juntos. `w-full` quebra a linha no celular; no desktop
              `sm:contents` devolve tudo à faixa única. */}
          <div className="flex w-full min-w-0 items-center gap-3 sm:contents">
            {viewMode === 'calendar' ? (
              <CalendarSummary acoes={paraCalendario(calendarAcoes)} />
            ) : (
              <CampoBusca
                value={search}
                onChange={setSearch}
                placeholder="Buscar ação…"
                className="min-w-0 flex-1 sm:max-w-xs"
              />
            )}
            <div className="ml-auto flex shrink-0 items-center gap-1">
              {/* ORDENAR, antes dos botões de visão: serve às três visões, no
                  computador e no celular (os cartões não têm cabeçalho). No
                  calendário vale dentro de cada situação do dia. O wrapper só
                  iguala o botão à altura dos vizinhos (h-10). A barra é a
                  mesma da tela gêmea (Ações de vendas > Próximas ações). */}
                <>
                  <BotaoOrdemPadrao visivel={personalizada} onClick={voltarAoPadrao} className="h-10 w-10 rounded-lg" />
                  <div className="flex [&>button]:h-10 [&>button]:w-10">
                    <OrdenarPorMenu
                      colunas={CAMPOS_DA_FILA}
                      ordenacao={{ colunaId: ordem.campo, direcao: ordem.asc ? 'asc' : 'desc' }}
                      onOrdenar={(id) => ordenar(id as CampoDaFila)}
                    />
                  </div>
                  {/* O traço separa "ordem" de "visão"; no celular a linha é
                      curta e a busca precisa do espaço. */}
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
          // MINI KANBAN no celular: colunas lado a lado numa faixa que rola,
          // com encaixe por coluna — ver ProximasAcoesPage.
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
