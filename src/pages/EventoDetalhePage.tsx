import { useState, useMemo, useEffect, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useParams, Link } from 'react-router-dom';
import { format, parseISO, differenceInCalendarDays, subDays } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import {
  podeEditarConteudo as podeEditarAcao,
  podeOcultar as podeOcultarAcao,
  podeExcluirAcao,
  campoDaExecucao,
} from '@/lib/acoes-trava';
import { classeDaLinha, acaoAtrasada } from '@/lib/acoes-prazo';
import { invalidarAcoesDeCampanha } from '@/lib/acoes-sync';
import { marcarDigitacao } from '@/lib/acoes-ao-vivo';
import { getEvento, updateEvento, getAcoesByEvento, updateAcao, saveAcao, deleteAcao, deleteAcoesByCategory, deleteBlocoDoEvento, propagateSuggestion, propagateCategory, propagateEventName, propagateNewAction, propagateDeleteActionCategory, propagateSalesPotential, propagateHasActions, propagateEventDate, propagateActionUpdate, propagateOrdemDosBlocos, propagateOrdemDasAcoes, getMyMembers, getResponsibleWorkload, salvarOrdemDosBlocos, salvarOrdemDasAcoes, DbEvent, DbAction } from '@/lib/supabase-store';
import {
  moverItem, numerarOrdem, ordenarPorColuna, podeArrastarAcao, proximaDirecao,
  proximaOrdemDeBloco, proximaOrdemNoBloco,
  type AcaoOrdenavel, type OrdenacaoDoBloco,
} from '@/lib/acoes-ordem';
import { CATEGORIES_WITH_ADD_BUTTON, DEFAULT_PROGRAMACOES, getCategoryColor, getCategoryLabel } from '@/lib/types';
import { useEventCategories } from '@/hooks/use-event-categories';
import { ArrowLeft, ToggleRight, EyeOff, Plus, Trash2, StickyNote, Lock, GripVertical, Columns3, ListOrdered } from 'lucide-react';
import { colunasDaEtapa, listarColunas, type CamposExtras, type ColunaPersonalizada } from '@/lib/colunas-store';
import { useOrdemColunas } from '@/hooks/use-ordem-colunas';
import CampoExtra from '@/components/CampoExtra';
import ColunasPersonalizadasDialog from '@/components/ColunasPersonalizadasDialog';
import OrdenarDialog, { type ItemOrdenavel } from '@/components/OrdenarDialog';
import NovaAcaoDialog, { type NovaAcao } from '@/components/NovaAcaoDialog';
import ThArrastavel from '@/components/ThArrastavel';
import { Switch } from '@/components/ui/switch';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import ConfirmDialog from '@/components/ConfirmDialog';
import ResponsavelPicker from '@/components/ResponsavelPicker';
import { toast } from 'sonner';
import { useIsAdmin } from '@/hooks/use-is-admin';
import { useMeuPerfil } from '@/hooks/use-meu-perfil';
import { useAuth } from '@/contexts/AuthContext';
import Selecao from '@/components/Selecao';
import { OPCOES_STATUS_ACAO } from '@/lib/operacoes-store';

export default function EventoDetalhePage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const eventCategories = useEventCategories();
  const [evento, setEvento] = useState<DbEvent | null>(null);
  const [acoes, setAcoes] = useState<DbAction[]>([]);
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const [deleteCategoryTarget, setDeleteCategoryTarget] = useState<string | null>(null);
  const [showNewCategoryDropdown, setShowNewCategoryDropdown] = useState(false);
  const [showCustomCategoryInput, setShowCustomCategoryInput] = useState(false);
  const [customCategoryName, setCustomCategoryName] = useState('');
  const [suggestionLocal, setSuggestionLocal] = useState('');
  const suggestionTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { isAdmin } = useIsAdmin();

  /**
   * PUBLICAR ≠ SER ADMIN.
   *
   * O admin nunca olha "o sistema": ele entra sempre pelo calendário de ALGUÉM
   * (o seletor de usuário em Campanhas), inclusive o dele. Enquanto a
   * propagação olhava só `isAdmin`, corrigir uma vírgula no evento de um buffet
   * reescrevia o mesmo evento nos outros 1.900 — e não havia como arrumar uma
   * coisa para um cliente só.
   *
   * O método mora no calendário DO ADMIN. Editar ali publica; editar no
   * calendário de um buffet é atendimento daquele buffet, e para por ali. O
   * banco já pensava assim: `propagate_new_action` procura a ação de origem
   * por `e.user_id = auth.uid()` — fora do calendário do admin ela não achava
   * nada e a cópia saía com o cadeado errado.
   */
  const publicando = isAdmin && !!user && evento?.user_id === user.id;

  // ── Colunas personalizadas (definidas pelo admin, por etapa) ──
  const [colunasAbertas, setColunasAbertas] = useState(false);
  const { data: colunasCustom = [] } = useQuery({
    queryKey: ['acao-colunas'], staleTime: 5 * 60_000, queryFn: () => listarColunas(),
  });
  // O que decide as colunas "de um dono só": a campanha do catálogo de onde este
  // evento veio (colunas criadas dentro dela) e a categoria + subcategoria dele
  // (colunas criadas no pacote de Ações padrão). Evento criado à mão não tem
  // campanha de origem, mas tem categoria: recebe as colunas do pacote.
  const colunasDoBloco = (prog: string) =>
    colunasDaEtapa(colunasCustom, 'campanha', prog, {
      sugestaoId: evento?.suggested_event_id ?? null,
      categoria: evento?.event_category ?? null,
      subcategoria: evento?.event_subcategory ?? null,
      // E as colunas criadas para ESTE buffet, neste evento: o admin as cria
      // pelo botão do bloco, e elas não existem no calendário de mais ninguém.
      eventoId: evento?.id ?? null,
    });
  /**
   * Coluna criada pelo admin.
   *
   * Quando o controle é DIGITADO (texto ou número), grava com folga, igual às
   * notas: antes era uma ida ao servidor por tecla, e com o ouvinte do Realtime
   * ligado passaria a ser também um aviso de volta por tecla. Os outros tipos
   * (sim/não, lista, data) são um clique só — esses gravam na hora.
   */
  const handleCampoExtra = (acao: DbAction, coluna: ColunaPersonalizada, valor: unknown) => {
    const atual = ((acao as unknown as { campos_extras?: CamposExtras }).campos_extras ?? {});
    const novo = { ...atual, [coluna.id]: valor } as unknown as string;
    if (coluna.tipo !== 'texto' && coluna.tipo !== 'numero') {
      handleAcaoUpdate(acao.id, 'campos_extras' as keyof DbAction, novo);
      return;
    }
    marcarDigitacao();
    // A folga só funciona se a tela mostrar a tecla na hora: com a gravação
    // adiada, quem pinta o campo é este estado local.
    setAcoes((prev) => prev.map((a) => (
      a.id === acao.id ? ({ ...a, campos_extras: novo } as unknown as DbAction) : a
    )));
    const chave = chaveDoTexto(acao.id, `extra:${coluna.id}`);
    clearTimeout(textoTimers.current[chave]);
    textoTimers.current[chave] = setTimeout(() => {
      delete textoTimers.current[chave];
      handleAcaoUpdate(acao.id, 'campos_extras' as keyof DbAction, novo);
    }, 600);
  };
  const [blocoArrastado, setBlocoArrastado] = useState<string | null>(null);
  const [blocoSobre, setBlocoSobre] = useState<string | null>(null);
  const [acaoArrastada, setAcaoArrastada] = useState<string | null>(null);
  const [acaoSobre, setAcaoSobre] = useState<string | null>(null);
  /**
   * Quem está com o dedo na ALÇA agora — e só aí a linha (ou o bloco) fica
   * arrastável.
   *
   * Com `draggable` ligado o tempo todo, o Chrome tira a seleção de texto dos
   * campos que estão dentro: arrastar para marcar uma palavra em "O que fazer"
   * virava arrastar a linha inteira. A alça resolve os dois problemas de uma
   * vez — dá o lugar de pegar e devolve o campo a quem digita.
   */
  const [agarrado, setAgarrado] = useState<string | null>(null);
  /** Qual coluna manda na ordem de cada bloco (só para desenhar a setinha). */
  const [ordenacoes, setOrdenacoes] = useState<Record<string, OrdenacaoDoBloco>>({});
  /** Bloco cujo diálogo de "qual ação fica onde" está aberto. */
  const [ordenarAcoesDe, setOrdenarAcoesDe] = useState<string | null>(null);
  const [ordenarBlocosAberto, setOrdenarBlocosAberto] = useState(false);
  /** Bloco que vai receber a ação sendo criada no popup. */
  const [novaAcaoEm, setNovaAcaoEm] = useState<string | null>(null);
  /** Bloco que vai receber a coluna só-deste-buffet sendo criada. */
  const [novaColunaEm, setNovaColunaEm] = useState<string | null>(null);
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
  // Recarrega ESTE evento e avisa as telas irmãs. Ocultar, criar e excluir ação
  // mudam a fila de Próximas Ações e o andamento tanto quanto trocar o status.
  const recarregar = () => {
    invalidarAcoesDeCampanha(queryClient);
    return queryClient.invalidateQueries({ queryKey: ['evento', id] });
  };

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

  // O nome do dono vem do perfil (a fonte) e não do metadata da sessão.
  const ownerName = useMeuPerfil().nome;
  const responsibleOptions = useMemo(() => {
    // Só membro COM ACESSO entra na lista de atribuir — ver ProximasAcoesPage.
    const nomes = membros.filter((m) => m.member_user_id).map((m) => m.name);
    return Array.from(new Set([ownerName, ...nomes].filter(Boolean)));
  }, [membros, ownerName]);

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

  /**
   * Posição gravada de um bloco. Sem número, vai para o FIM.
   *
   * O fim, e não o começo: é o que a consulta faz (`nullsFirst: false`), e a
   * tela tem de concordar com ela. Com o `?? 0` que estava aqui, o bloco sem
   * número ia para o topo no JS e para o fim no SQL — a lista pulava de lugar
   * ao recarregar a página.
   *
   * MENOR número do grupo, e não o da primeira linha: uma ação recém-criada
   * pode ainda estar sem número, e deixar a posição do bloco na mão de qual
   * linha veio primeiro é sorteio.
   */
  const ordemDoBloco = (linhas: DbAction[]) =>
    linhas.reduce((menor, a) => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const n = (a as any).category_order;
      return typeof n === 'number' ? Math.min(menor, n) : menor;
    }, Number.POSITIVE_INFINITY);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const ordemDaAcao = (a: DbAction) => (typeof (a as any).sort_order === 'number' ? (a as any).sort_order as number : Number.POSITIVE_INFINITY);

  const grouped = useMemo(() => {
    const groups: Record<string, DbAction[]> = {};
    visibleAcoes.forEach((a) => {
      if (!groups[a.category_key]) groups[a.category_key] = [];
      groups[a.category_key].push(a);
    });

    // A ordem é a que alguém ESCOLHEU: `category_order` para o bloco,
    // `sort_order` para a linha. Aqui não se ordena por data — era isso que
    // fazia a linha (e às vezes o bloco inteiro) fugir do lugar quando se
    // mexia numa entrega.
    //
    // Repetir a ordenação da consulta na tela é o que faz arrastar surtir
    // efeito na hora: a gravação vai por trás, mas o número já mudou aqui.
    const posicao = (x: number, y: number) => (x === y ? 0 : x < y ? -1 : 1);
    const porOrdem: Record<string, DbAction[]> = {};
    Object.keys(groups)
      .sort((x, y) => posicao(ordemDoBloco(groups[x]), ordemDoBloco(groups[y])))
      .forEach((k) => {
        // Empate mantém a ordem que veio do banco (que desempata por
        // `created_at`) — `sort` do JS é estável.
        porOrdem[k] = [...groups[k]].sort((a, b) => posicao(ordemDaAcao(a), ordemDaAcao(b)));
      });
    return porOrdem;
  }, [visibleAcoes]);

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

  const handleEventoFieldUpdate = async (field: string, value: string | boolean) => {
    if (!evento) return;
    await updateEvento(evento.id, { [field]: value });
    setEvento((prev) => prev ? { ...prev, [field]: value } as DbEvent : prev);

    // Só publica a partir do calendário-modelo do admin.
    if (publicando) {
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
    if (publicando) {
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
    marcarDigitacao();
    setEditingName(newName);
    if (nameTimer.current) clearTimeout(nameTimer.current);
    nameTimer.current = setTimeout(async () => {
      const oldName = evento.name;
      await updateEvento(evento.id, { name: newName });
      setEvento(prev => prev ? { ...prev, name: newName } as DbEvent : prev);
      if (publicando) {
        await propagateEventName(oldName, evento.event_date, newName);
      }
    }, 600);
  };

  /**
   * TEXTO DIGITADO (notas e "o que fazer"): grava com folga, não a cada tecla.
   *
   * Antes cada tecla disparava um update próprio. Com o texto crescendo, as
   * respostas voltavam FORA DE ORDEM e a última a chegar — que podia ser a de
   * uma tecla anterior — reescrevia o estado e o cache. Na tela isso aparecia
   * como texto sumindo enquanto se digita. (E eram ~20 idas ao servidor para
   * escrever uma frase.)
   *
   * A folga já valia para as notas; "o que fazer" continuava gravando tecla a
   * tecla — e ali é pior, porque quando quem edita é administrador cada tecla
   * ainda propagava o texto para o mesmo evento de todos os outros buffets.
   * Agora os dois campos usam o mesmo caminho: digitação local, gravação 600ms
   * depois da última tecla.
   */
  const textoTimers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const chaveDoTexto = (acaoId: string, campo: string) => `${acaoId}:${campo}`;

  const handleTextoChange = (acaoId: string, campo: 'notes' | 'what_to_do', valor: string) => {
    // Avisa o ouvinte do Realtime que tem gente escrevendo: um aviso chegando
    // agora buscaria o texto do servidor (ainda sem estas teclas) e o colocaria
    // por cima do que está na tela.
    marcarDigitacao();
    setAcoes((prev) => prev.map((a) => (a.id === acaoId ? ({ ...a, [campo]: valor } as DbAction) : a)));
    const chave = chaveDoTexto(acaoId, campo);
    clearTimeout(textoTimers.current[chave]);
    textoTimers.current[chave] = setTimeout(() => {
      delete textoTimers.current[chave];
      handleAcaoUpdate(acaoId, campo as keyof DbAction, valor);
    }, 600);
  };

  /** Sair do campo grava na hora: fechar o balão não pode perder o que foi escrito. */
  const handleTextoBlur = (acaoId: string, campo: 'notes' | 'what_to_do', valor: string) => {
    const chave = chaveDoTexto(acaoId, campo);
    if (!textoTimers.current[chave]) return;
    clearTimeout(textoTimers.current[chave]);
    delete textoTimers.current[chave];
    handleAcaoUpdate(acaoId, campo as keyof DbAction, valor);
  };

  // Desmontou com timer pendente? Só descarta o timer — o que estava escrito já
  // foi gravado pelo `onBlur`, que dispara antes da tela sair.
  useEffect(() => () => {
    Object.values(textoTimers.current).forEach(clearTimeout);
  }, []);

  const handleAcaoUpdate = async (acaoId: string, field: keyof DbAction, value: string | number | null) => {
    const acao = acoes.find((a) => a.id === acaoId);
    if (!acao || !evento) return;
    // Trava de segurança: campanha inativa não grava nada, mesmo que algum
    // controle escape do bloqueio visual.
    if (evento.has_actions === false) return;
    // Mesma ideia para a trava do admin. Antes, quem impedia a edição de uma
    // ação travada era só o ternário do JSX — qualquer caminho que chamasse
    // esta função sem passar por ele (campo extra, nota, uma tela futura)
    // gravava no método sem reclamar. O banco também recusa; aqui o ganho é a
    // tela não desfazer uma edição otimista que nunca deveria ter começado.
    if (!podeEditarConteudo(acao) && !campoDaExecucao(field as string)) {
      toast.error('Ação travada pelo administrador: só o status pode mudar.');
      return;
    }
    const oldWhatToDo = acao.what_to_do;
    const updates: Record<string, string | number | null> = { [field]: value };

    if (field === 'days_to_delivery' && typeof value === 'number' && evento.event_date) {
      const eventDate = parseISO(evento.event_date);
      const actionDate = subDays(eventDate, value);
      updates.delivery_date = format(actionDate, 'yyyy-MM-dd');
    }
    if (field === 'delivery_date' && typeof value === 'string' && value && evento.event_date) {
      // Negativo = depois do evento (o pós da degustação, por exemplo). Antes
      // era Math.max(0, diff): a data ficava certa, mas o prazo gravava 0 e, na
      // próxima troca da data do evento, a ação pulava para o dia do evento.
      updates.days_to_delivery = differenceInCalendarDays(parseISO(evento.event_date), parseISO(value));
    }

    const updatedAcao = { ...acao, ...updates } as DbAction;
    setAcoes((prev) =>
      prev.map((a) => (a.id === acaoId ? updatedAcao : a))
    );

    try {
      await updateAcao(acaoId, updates);
      // Grava também no CACHE da tela: sem isto a alteração vivia só no estado
      // local e, ao sair e voltar dentro do minuto de cache, a lista voltava
      // como estava antes. Não usa `invalidate` para não atropelar o texto que
      // ainda está sendo digitado.
      queryClient.setQueryData<{ evento: DbEvent | null; acoes: DbAction[] }>(
        ['evento', id],
        (antigo) => antigo
          ? { ...antigo, acoes: antigo.acoes.map((a) => (a.id === acaoId ? updatedAcao : a)) }
          : antigo,
      );
      // E avisa as OUTRAS telas que mostram esta mesma ação (Próximas Ações nas
      // três visões, andamento, semáforo). Elas ficam marcadas como velhas e
      // buscam sozinhas ao serem abertas — nada é refeito agora, para não
      // atropelar o texto que ainda está sendo digitado nesta tela.
      invalidarAcoesDeCampanha(queryClient, { responsavelMudou: field === 'responsible' });
    } catch {
      // RLS negou (ex.: membro sem permissão) ou erro de rede: desfaz na tela.
      setAcoes((prev) => prev.map((a) => (a.id === acaoId ? acao : a)));
      toast.error('Não foi possível salvar a alteração (sem permissão ou sem conexão).');
      return;
    }

    // Conteúdo do método: só publica a partir do calendário do admin.
    if (publicando && (field === 'what_to_do' || field === 'days_to_delivery' || field === 'delivery_date')) {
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

  // Ação travada pelo admin não se oculta: a regra mora em `acoes-trava.ts`,
  // que as duas telas de checklist compartilham.
  const podeOcultar = (a: DbAction) => podeOcultarAcao(a, isAdmin);

  const handleToggleAcaoOculta = async (acaoId: string, currentHidden: boolean) => {
    const acao = acoes.find((a) => a.id === acaoId);
    // Trava de segurança, no mesmo espírito da campanha congelada: se o
    // controle escapar do bloqueio visual, aqui ele para. O banco recusa de
    // qualquer jeito — isto é só para a tela não prometer o que não vai valer.
    if (acao && !podeOcultar(acao)) {
      toast.error('Ação obrigatória do método: não dá para ocultar.');
      return;
    }
    await updateAcao(acaoId, { hidden: !currentHidden });
    recarregar();
  };

  /**
   * Cria a ação com o que veio do popup — completa, nunca em branco.
   *
   * Nasce no FIM do bloco. Antes ela nascia com prazo fixo de 30 dias e, como
   * quem ordenava era o prazo, caía num lugar arbitrário do meio do checklist
   * (depois das de 40 dias, antes das de 20). Agora entra no fim, que é onde
   * quem acabou de criar espera encontrá-la, e de lá se arrasta para o lugar.
   */
  const handleAddAcao = async (categoryKey: string, dados: NovaAcao) => {
    if (!evento || !user) return;
    const doBloco = acoes.filter((a) => a.category_key === categoryKey);
    const posicaoDoBloco = doBloco.length ? ordemDoBloco(doBloco) : Number.POSITIVE_INFINITY;
    await saveAcao({
      event_id: evento.id,
      // Ação pertence ao DONO do evento (admin/membro adicionando em evento
      // de outro usuário não pode "roubar" a ação para o próprio calendário).
      user_id: evento.user_id,
      category_key: categoryKey,
      what_to_do: dados.what_to_do,
      days_to_delivery: dados.days_to_delivery,
      delivery_date: dados.delivery_date,
      status: dados.status,
      responsible: dados.responsible,
      campos_extras: dados.campos_extras,
      is_user_created: true,
      // Bloco que ainda não existe entra no fim da tela, não no topo.
      category_order: Number.isFinite(posicaoDoBloco)
        ? posicaoDoBloco
        : proximaOrdemDeBloco(acoes as unknown as AcaoOrdenavel[]),
      sort_order: proximaOrdemNoBloco(doBloco as unknown as AcaoOrdenavel[]),
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } as any);
    if (publicando) {
      await propagateNewAction(evento.name, evento.event_date, categoryKey, dados.what_to_do, dados.days_to_delivery ?? 0);
    }
    recarregar();
    toast.success('Ação adicionada');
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
    // No calendário-modelo, apagar o bloco apaga em todo mundo. No calendário
    // de um buffet, o admin apaga só ali — mas leva o método junto, que é o que
    // o caminho do usuário (logo abaixo) não pode fazer.
    if (publicando) {
      await propagateDeleteActionCategory(evento.name, evento.event_date, deleteCategoryTarget);
    } else if (isAdmin) {
      await deleteBlocoDoEvento(evento.id, deleteCategoryTarget);
    } else {
      await deleteAcoesByCategory(evento.id, deleteCategoryTarget);
    }
    setDeleteCategoryTarget(null);
    recarregar();
    toast.success('Categoria excluída com sucesso');
  };

  /**
   * Categoria nova = bloco novo. Ele só passa a existir quando tiver a
   * primeira ação, e ela nasce completa, pelo mesmo popup das outras — antes
   * entrava uma linha em branco que o admin ainda propagava para todo mundo.
   */
  const handleAddCategory = (categoryKey: string) => {
    if (!evento || !user) return;
    setShowNewCategoryDropdown(false);
    const existing = acoes.find(a => a.category_key === categoryKey && !a.hidden);
    if (existing) {
      toast.error('Esta categoria já existe neste evento');
      return;
    }
    setNovaAcaoEm(categoryKey);
  };

  const availableCategories = DEFAULT_PROGRAMACOES.filter(
    cat => !Object.keys(grouped).includes(cat)
  );

  // Campanha inativa não esconde mais as ações: elas continuam à vista, só que
  // congeladas. O usuário consulta o cronograma sem poder alterar nada.
  const campanhaAtiva = evento?.has_actions !== false;
  const congelado = !campanhaAtiva;

  // Arrastar o cabeçalho para reordenar as colunas: a ordem vale para todos os
  // buffets, então só o admin mexe. Independe de a campanha estar congelada —
  // congelar bloqueia editar AÇÃO, não a configuração da tabela.
  const arrastarColuna = useOrdemColunas(colunasCustom, isAdmin);

  /** Largura de cada coluna: "O que fazer" é a que respira, o resto é fixo. */
  const larguraDaColuna = (c: ColunaPersonalizada) =>
    c.chave === 'what_to_do' ? 'min-w-[200px]'
      : c.chave === 'responsavel' || c.chave === 'status' ? 'w-32'
        : c.chave === 'data' ? 'w-36'
          : c.chave === 'dias' ? 'w-28' : 'w-36';

  const statusClass = (s: string) => {
    if (s === 'Concluído') return 'status-concluido';
    if (s === 'Iniciado') return 'status-iniciado';
    return 'status-pendente';
  };

  // Ação "travada" pelo admin: o usuário só preenche a execução (status,
  // responsável, notas e as colunas personalizadas). Texto e prazo do método
  // são dele, e nem ocultar nem excluir valem.
  const podeEditarConteudo = (a: DbAction) => !congelado && podeEditarAcao(a, isAdmin);

  // Cor do retângulo: concluído = cinza, vencido = tijolo, pendente no prazo =
  // amarelo, iniciado = sem cor. A regra mora em `acoes-prazo.ts`, junto das
  // outras telas — cor é linguagem, e a mesma ação não pode ter duas.
  //
  // O atraso usa a MESMA conta que pinta a data de vermelho logo ao lado
  // (`atrasada`): linha e data discordarem na mesma tela é o que fazia parecer
  // que a tela não tinha reagido à troca da data.
  //
  // Ação OCULTA não pinta de atraso: ela saiu da fila de trabalho por decisão
  // do buffet, e gritar vermelho dentro de "Ações ocultas" é cobrar por algo
  // que a pessoa já disse que não vai fazer.
  const rowClass = (a: DbAction) => classeDaLinha(a.status, atrasada(a) && !a.hidden);

  // ── ORDEM: quem monta a sequência do checklist ────────────────────────────
  //
  // Duas ordens, dois donos:
  //   BLOCO  — só o administrador. A sequência das etapas é o método, e método
  //            igual para todos os buffets só existe se um decidir por todos.
  //   AÇÃO   — o administrador em qualquer uma; o buffet, só nas que ele mesmo
  //            criou (que ele pode encaixar entre as do método à vontade).
  //
  // Nos dois casos a tela reordena na hora (otimista), a gravação vai por trás
  // e, quando é o admin, a decisão desce para o mesmo evento de todo mundo. Se
  // falhar, recarrega do banco para não deixar a ordem mentindo.

  const podeOrdenarBlocos = isAdmin && !congelado;

  /**
   * Leva a nova ordem para o CACHE da tela, não só para o estado local.
   *
   * Sem isto ela viveria só aqui: sair do evento e voltar dentro do minuto de
   * cache mostraria a ordem antiga até a consulta refazer. É o mesmo cuidado
   * que `handleAcaoUpdate` toma com o texto.
   */
  const atualizarCache = (aplicar: (a: DbAction) => DbAction) => {
    queryClient.setQueryData<{ evento: DbEvent | null; acoes: DbAction[] }>(
      ['evento', id],
      (antigo) => (antigo ? { ...antigo, acoes: antigo.acoes.map(aplicar) } : antigo),
    );
  };

  const aplicarOrdemDosBlocos = async (chavesNaOrdem: string[]) => {
    if (!evento) return;
    const ordens = chavesNaOrdem.map((k, i) => ({ category_key: k, ordem: i + 1 }));
    const mapa = new Map(ordens.map((o) => [o.category_key, o.ordem]));
    const aplicar = (a: DbAction) =>
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (mapa.has(a.category_key) ? ({ ...a, category_order: mapa.get(a.category_key) } as any) : a);
    setAcoes((prev) => prev.map(aplicar));

    try {
      await salvarOrdemDosBlocos(evento.id, ordens);
      atualizarCache(aplicar);
      if (publicando) await propagateOrdemDosBlocos(evento.name, evento.event_date, chavesNaOrdem);
      invalidarAcoesDeCampanha(queryClient);
    } catch {
      toast.error('Não foi possível salvar a ordem das etapas.');
      recarregar();
    }
  };

  const soltarBloco = async (destino: string) => {
    const origem = blocoArrastado;
    setBlocoArrastado(null);
    setBlocoSobre(null);
    setAgarrado(null);
    if (!origem || origem === destino || !podeOrdenarBlocos) return;

    const chaves = Object.keys(grouped);
    const de = chaves.indexOf(origem);
    const para = chaves.indexOf(destino);
    if (de < 0 || para < 0) return;
    await aplicarOrdemDosBlocos(moverItem(chaves, de, para));
  };

  /**
   * Props de arrastar aplicadas ao bloco inteiro.
   *
   * `draggable` só enquanto a alça está pressionada: com ele ligado o tempo
   * todo, arrastar para selecionar texto dentro de um campo da tabela
   * arrastava o bloco.
   */
  const propsDoBloco = (prog: string) =>
    !podeOrdenarBlocos
      ? {}
      : {
          draggable: agarrado === `bloco:${prog}`,
          onDragStart: () => setBlocoArrastado(prog),
          onDragEnd: () => { setBlocoArrastado(null); setBlocoSobre(null); setAgarrado(null); },
          onDragOver: (e: React.DragEvent) => {
            if (blocoArrastado) { e.preventDefault(); setBlocoSobre(prog); }
          },
          onDragLeave: () => setBlocoSobre((s) => (s === prog ? null : s)),
          onDrop: () => soltarBloco(prog),
        };

  /** A alça: é ela que liga o arrasto. */
  const propsDaAlca = (chave: string) => ({
    onMouseDown: () => setAgarrado(chave),
    onMouseUp: () => setAgarrado(null),
  });

  // Soltar o botão FORA da alça (um clique que escorregou, um arrasto
  // cancelado com Esc) não passa pelo `onMouseUp` dela — e a linha ficaria
  // arrastável sozinha até o próximo arrasto terminar.
  useEffect(() => {
    if (!agarrado) return;
    const soltar = () => setAgarrado(null);
    document.addEventListener('mouseup', soltar);
    return () => document.removeEventListener('mouseup', soltar);
  }, [agarrado]);

  const classeDoBloco = (prog: string) =>
    [
      blocoSobre === prog && blocoArrastado !== prog ? 'ring-2 ring-primary' : '',
      blocoArrastado === prog ? 'opacity-50' : '',
    ].join(' ');

  /** Esta ação pode ser levantada por quem está olhando? */
  const podeMover = (a: DbAction) => !congelado && podeArrastarAcao(a, isAdmin);

  /**
   * Grava a nova ordem das ações de UM bloco.
   *
   * É o caminho único das três portas — arrastar a linha, o diálogo do ícone e
   * o clique no cabeçalho —, para as três não discordarem sobre o que fica
   * gravado nem sobre o que desce para os outros buffets.
   */
  const aplicarOrdemDasAcoes = async (bloco: string, idsNaOrdem: string[]) => {
    if (!evento) return;
    const ordens = numerarOrdem(idsNaOrdem);
    const mapa = new Map(ordens.map((o) => [o.id, o.ordem]));
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const aplicar = (a: DbAction) => (mapa.has(a.id) ? ({ ...a, sort_order: mapa.get(a.id) } as any) : a);
    setAcoes((prev) => prev.map(aplicar));

    try {
      await salvarOrdemDasAcoes(ordens);
      atualizarCache(aplicar);
      if (publicando) {
        // Casa por TEXTO no outro calendário (a ação não tem id compartilhado),
        // como já faz `propagateActionUpdate`. Ação sem texto não teria como ser
        // encontrada do outro lado; fica de fora.
        const porId = new Map(acoes.map((a) => [a.id, a]));
        const textos = idsNaOrdem.map((i) => porId.get(i)?.what_to_do ?? '').filter(Boolean);
        await propagateOrdemDasAcoes(evento.name, evento.event_date, bloco, textos);
      }
      invalidarAcoesDeCampanha(queryClient);
    } catch {
      toast.error('Não foi possível salvar a ordem das ações.');
      recarregar();
    }
  };

  const soltarAcao = async (destino: DbAction) => {
    const origemId = acaoArrastada;
    setAcaoArrastada(null);
    setAcaoSobre(null);
    setAgarrado(null);
    if (!origemId || origemId === destino.id || congelado) return;

    // Só dentro do MESMO bloco: mudar de bloco é outra decisão (a etapa da
    // ação), e ela tem o seu próprio caminho.
    const linhas = grouped[destino.category_key] ?? [];
    const de = linhas.findIndex((a) => a.id === origemId);
    const para = linhas.findIndex((a) => a.id === destino.id);
    if (de < 0 || para < 0) return;
    await aplicarOrdemDasAcoes(destino.category_key, moverItem(linhas, de, para).map((a) => a.id));
  };

  /**
   * Props de arrastar da LINHA.
   *
   * O alvo não exige permissão de propósito: a ação da casa pode ser solta
   * entre duas ações do método — o que se protege é quem é levantado, não quem
   * é ultrapassado.
   */
  const propsDaAcao = (acao: DbAction) => {
    if (congelado) return {};
    return {
      draggable: podeMover(acao) && agarrado === `acao:${acao.id}`,
      onDragStart: (e: React.DragEvent) => { e.stopPropagation(); setAcaoArrastada(acao.id); },
      onDragEnd: () => { setAcaoArrastada(null); setAcaoSobre(null); setAgarrado(null); },
      onDragOver: (e: React.DragEvent) => {
        // Sem arrasto de linha em curso, deixa o evento subir: pode ser o
        // BLOCO passando por cima, e ele precisa do dragover para aceitar.
        if (!acaoArrastada) return;
        e.preventDefault();
        e.stopPropagation();
        setAcaoSobre(acao.id);
      },
      onDragLeave: () => setAcaoSobre((s) => (s === acao.id ? null : s)),
      onDrop: (e: React.DragEvent) => {
        if (!acaoArrastada) return;
        e.preventDefault();
        e.stopPropagation();
        soltarAcao(acao);
      },
    };
  };

  const classeDaAcao = (acao: DbAction) =>
    [
      acaoSobre === acao.id && acaoArrastada !== acao.id ? 'ring-2 ring-inset ring-primary' : '',
      acaoArrastada === acao.id ? 'opacity-40' : '',
    ].join(' ');

  /**
   * Clique no cabeçalho: arruma o bloco por aquela coluna — e GRAVA.
   *
   * Gravar, e não só mostrar: a ordem é decisão do administrador e tem de
   * chegar ao buffet. Uma ordenação que só vivesse na tela de quem clicou
   * voltaria ao normal no F5 e não valeria para mais ninguém.
   */
  const ordenarBlocoPor = async (bloco: string, coluna: ColunaPersonalizada) => {
    if (!isAdmin || congelado) return;
    const direcao = proximaDirecao(ordenacoes[bloco] ?? null, coluna.id);
    setOrdenacoes((o) => ({ ...o, [bloco]: { colunaId: coluna.id, direcao } }));
    const linhas = (grouped[bloco] ?? []) as unknown as AcaoOrdenavel[];
    await aplicarOrdemDasAcoes(bloco, ordenarPorColuna(linhas, coluna, direcao).map((a) => a.id));
  };

  const atrasada = (a: DbAction) => acaoAtrasada(a.status, a.delivery_date, today);

  const classeDaData = (a: DbAction) =>
    atrasada(a) ? 'text-destructive font-semibold' : 'text-foreground';

  if (loading) {
    return (
      <div className="flex min-h-[50vh] max-w-7xl items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
      </div>
    );
  }

  if (!evento) {
    return (
      <div className="max-w-7xl px-4 py-12 text-center md:px-8">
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

  /**
   * O conteúdo de UMA célula, escolhido pela coluna.
   *
   * Antes cada `<td>` era fixo no JSX; agora a linha é montada percorrendo o
   * catálogo, e é isto que permite ao admin arrastar "Status" para antes de
   * "Responsável" — nativa e personalizada são só entradas da mesma lista.
   */
  const celulaDaColuna = (acao: DbAction, c: ColunaPersonalizada) => {
    switch (c.chave) {
      case 'what_to_do':
        return podeEditarConteudo(acao) ? (
          <input
            type="text"
            value={acao.what_to_do}
            onChange={(e) => handleTextoChange(acao.id, 'what_to_do', e.target.value)}
            onBlur={(e) => handleTextoBlur(acao.id, 'what_to_do', e.target.value)}
            placeholder="Insira sua ação…"
            className="w-full rounded-md border border-transparent bg-transparent px-2 py-1 text-sm font-medium text-foreground transition-colors placeholder:text-muted-foreground/40 hover:border-border focus:border-primary/50 focus:bg-primary/5 focus:outline-none"
            style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}
          />
        ) : (
          // MESMAS classes de caixa do <input> acima (borda transparente, px-2,
          // py-1): é isso que faz o texto travado começar no mesmo pixel do
          // texto editável.
          <span
            className="relative block w-full rounded-md border border-transparent px-2 py-1 text-sm font-medium text-foreground"
            title="Ação padrão do método (não editável)"
          >
            {/* O cadeado mora na MARGEM da célula, fora do fluxo do texto.
                Antes ele entrava na linha e empurrava a frase uns 10px para a
                direita — só na linha travada, o que deixava a coluna torta. */}
            <Lock className="absolute -left-2.5 top-1/2 h-3 w-3 -translate-y-1/2 text-muted-foreground/60" />
            {acao.what_to_do || ''}
          </span>
        );

      case 'responsavel':
        return responsibleSelect(acao);

      // Prazo e data: a linha travada usa O MESMO <input>, só que somente
      // leitura. Copiar as classes num <span> não bastava — o campo de número
      // reserva espaço interno para as setinhas e o de data tem o recuo dos
      // próprios segmentos, então o texto do <span> caía alguns pixels fora do
      // texto do campo e a coluna ficava torta numa linha só. Mesmo elemento,
      // mesma métrica.
      case 'dias':
        return (
          <input
            type="number"
            value={acao.days_to_delivery ?? ''}
            readOnly={!podeEditarConteudo(acao)}
            tabIndex={podeEditarConteudo(acao) ? undefined : -1}
            title={podeEditarConteudo(acao) ? undefined : 'Prazo do método (não editável)'}
            onChange={(e) => handleAcaoUpdate(acao.id, 'days_to_delivery', e.target.value ? parseInt(e.target.value) : null)}
            className={`w-14 rounded-md border border-transparent bg-transparent px-1 py-1 text-center text-sm font-medium text-foreground [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none ${
              podeEditarConteudo(acao)
                ? 'transition-colors hover:border-border focus:border-primary/50 focus:bg-primary/5 focus:outline-none'
                : 'cursor-default'
            }`}
          />
        );

      case 'data':
        // Sem data e travada: aí vale o travessão — não há texto para alinhar.
        if (!podeEditarConteudo(acao) && !acao.delivery_date) {
          return (
            <span className="inline-block rounded-md border border-transparent px-2 py-1 text-sm font-medium text-muted-foreground">Sem data</span>
          );
        }
        return (
          <input
            type="date"
            value={acao.delivery_date || ''}
            readOnly={!podeEditarConteudo(acao)}
            tabIndex={podeEditarConteudo(acao) ? undefined : -1}
            title={atrasada(acao) ? 'Entrega atrasada' : podeEditarConteudo(acao) ? undefined : 'Entrega definida pelo método'}
            onChange={(e) => handleAcaoUpdate(acao.id, 'delivery_date', e.target.value)}
            className={`rounded-md border border-transparent bg-transparent px-2 py-1 text-sm font-medium ${classeDaData(acao)} ${
              podeEditarConteudo(acao)
                ? 'transition-colors hover:border-border focus:border-primary/50 focus:bg-primary/5 focus:outline-none'
                // O ícone do calendário some na linha travada: ele fica na
                // ponta direita, não desloca o texto, mas convida a um clique
                // que não vai levar a nada.
                : 'cursor-default [&::-webkit-calendar-picker-indicator]:hidden'
            }`}
          />
        );

      case 'status':
        return (
          <Selecao
            variante="pilula"
            value={acao.status}
            disabled={congelado}
            onChange={(v) => handleAcaoUpdate(acao.id, 'status', v)}
            options={OPCOES_STATUS_ACAO}
            className={`rounded-md border-0 px-2.5 py-1 text-xs font-bold ${statusClass(acao.status)}`}
          />
        );

      default: // coluna criada pelo admin
        return (
          <CampoExtra
            coluna={c}
            valor={((acao as unknown as { campos_extras?: CamposExtras }).campos_extras ?? {})[c.id]}
            disabled={congelado}
            onChange={(v) => handleCampoExtra(acao, c, v)}
          />
        );
    }
  };

  const renderActionRow = (acao: DbAction, isHidden: boolean) => (
    <tr
      key={acao.id}
      {...(isHidden ? {} : propsDaAcao(acao))}
      className={`border-b border-border/50 transition-colors hover:bg-primary/[0.02] ${rowClass(acao)} ${isHidden ? '' : classeDaAcao(acao)}`}
    >
      {/* A alça da linha. Ela só aparece em quem PODE ser movido: no checklist
          do buffet, as ações do método não têm alça — e é assim que ele
          descobre, sem ler aviso nenhum, que a dele é a que se remaneja. */}
      {!isHidden && (
        <td className="w-8 px-1 py-2">
          {podeMover(acao) && (
            <span
              {...propsDaAlca(`acao:${acao.id}`)}
              title="Arraste para mudar a posição desta ação"
              className="inline-flex cursor-grab text-muted-foreground/40 transition-colors hover:text-muted-foreground active:cursor-grabbing"
            >
              <GripVertical className="h-4 w-4" />
            </span>
          )}
        </td>
      )}
      {colunasDoBloco(acao.category_key).map((c) => (
        <td key={c.id} className={`px-4 py-2 ${c.chave === 'dias' ? 'text-center' : ''}`}>
          {celulaDaColuna(acao, c)}
        </td>
      ))}
      <td className="px-4 py-2">
        <div className="flex items-center gap-1">
          <Switch
            checked={!isHidden}
            disabled={congelado || !podeOcultar(acao)}
            onCheckedChange={() => handleToggleAcaoOculta(acao.id, isHidden)}
            title={!podeOcultar(acao) ? 'Ação obrigatória do método: não dá para ocultar' : isHidden ? 'Ação oculta' : 'Ação visível'}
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
            {/* Balao mais largo e campo mais alto: nota de acao costuma ser
                frase, nao palavra. No celular ele nunca passa da tela. */}
            <PopoverContent className="w-[min(24rem,calc(100vw-2rem))]" align="end">
              <label className="mb-1 block text-xs font-semibold text-muted-foreground">Notas</label>
              <textarea
                value={(acao as any).notes || ''}
                onChange={(e) => handleTextoChange(acao.id, 'notes', e.target.value)}
                onBlur={(e) => handleTextoBlur(acao.id, 'notes', e.target.value)}
                readOnly={congelado}
                className="w-full resize-y rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
                rows={8}
                placeholder="Adicionar notas..."
              />
            </PopoverContent>
          </Popover>
          {podeExcluirAcao(acao, isAdmin) && !congelado && (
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

  // Rótulo dos campos no cartão do celular: uma linha só, sempre igual.
  const rotuloMobile = 'block whitespace-nowrap text-[10px] font-semibold uppercase tracking-wider text-muted-foreground';

  const renderMobileAction = (acao: DbAction, isHidden: boolean) => (
    <div key={acao.id} className={`p-4 ${rowClass(acao)}`}>
      {/* Cabeçalho do cartão: rótulo à esquerda, controles à direita, na MESMA
          linha — antes os ícones flutuavam ao lado do campo e cada informação
          quebrava numa altura diferente. */}
      <div className="mb-1 flex items-center justify-between gap-2">
        <span className={rotuloMobile}>O que fazer</span>
        <div className="flex shrink-0 items-center gap-1">
          <Switch
            checked={!isHidden}
            disabled={congelado || !podeOcultar(acao)}
            onCheckedChange={() => handleToggleAcaoOculta(acao.id, isHidden)}
            title={!podeOcultar(acao) ? 'Ação obrigatória do método: não dá para ocultar' : isHidden ? 'Ação oculta' : 'Ação visível'}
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
            {/* Balao mais largo e campo mais alto: nota de acao costuma ser
                frase, nao palavra. No celular ele nunca passa da tela. */}
            <PopoverContent className="w-[min(24rem,calc(100vw-2rem))]" align="end">
              <label className="mb-1 block text-xs font-semibold text-muted-foreground">Notas</label>
              <textarea
                value={(acao as any).notes || ''}
                onChange={(e) => handleTextoChange(acao.id, 'notes', e.target.value)}
                onBlur={(e) => handleTextoBlur(acao.id, 'notes', e.target.value)}
                readOnly={congelado}
                className="w-full resize-y rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
                rows={8}
                placeholder="Adicionar notas..."
              />
            </PopoverContent>
          </Popover>
          {podeExcluirAcao(acao, isAdmin) && !congelado && (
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

      {podeEditarConteudo(acao) ? (
        <input
          type="text"
          value={acao.what_to_do}
          onChange={(e) => handleTextoChange(acao.id, 'what_to_do', e.target.value)}
          onBlur={(e) => handleTextoBlur(acao.id, 'what_to_do', e.target.value)}
          placeholder="Insira sua ação…"
          className="w-full bg-transparent text-sm font-semibold text-foreground focus:outline-none focus:bg-primary/5 rounded px-1 placeholder:text-muted-foreground/40"
          style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}
        />
      ) : (
        // Mesma caixa do <input> de cima e o cadeado na margem do cartão: no
        // celular a diferença de alinhamento aparecia igual.
        <p className="relative w-full rounded px-1 text-sm font-semibold text-foreground"
          title="Ação padrão do método (não editável)">
          <Lock className="absolute -left-2.5 top-1/2 h-3 w-3 -translate-y-1/2 text-muted-foreground/60" />
          {acao.what_to_do || ''}
        </p>
      )}

      {/* Grade de 2 colunas, na MESMA ordem do desktop — reordenar no cabeçalho
          vale aqui também. "O que fazer" fica de fora: já está acima. */}
      <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3">
        {colunasDoBloco(acao.category_key)
          .filter((c) => c.chave !== 'what_to_do')
          .map((c) => (
            <div key={c.id} className="min-w-0">
              <span className={`${rotuloMobile} truncate`}>{c.label}</span>
              <div className="mt-1">{celulaDaColuna(acao, c)}</div>
            </div>
          ))}
      </div>
    </div>
  );

  // Cabeçalho do bloco: o mesmo no desktop e no celular, escrito uma vez só —
  // eram duas cópias, e cada botão novo virava duas edições (e uma chance de
  // esquecer uma delas).
  const tituloDoBloco = (prog: string) => (
    <h3 className="flex items-center gap-2 font-bold text-foreground text-sm">
      {/* A alça do bloco só existe para o administrador: a sequência das
          etapas é o método, e método é decisão de um para todos. */}
      {podeOrdenarBlocos && (
        <span
          {...propsDaAlca(`bloco:${prog}`)}
          title="Arraste para mudar a posição deste bloco"
          className="inline-flex cursor-grab text-muted-foreground/50 transition-colors hover:text-muted-foreground active:cursor-grabbing"
        >
          <GripVertical className="h-4 w-4 shrink-0" />
        </span>
      )}
      {prog}
    </h3>
  );

  const controlesDoBloco = (prog: string, rows: DbAction[]) => (
    <div className="flex items-center gap-2">
      {/* Ordenar pelo ícone é a porta que funciona no celular (arrastar não
          existe no toque) e para quem prefere escolher a posição a mirar. Só
          aparece se houver o que mover: no checklist do buffet sem ação
          própria, é tudo do método. */}
      {!congelado && rows.length > 1 && rows.some(podeMover) && (
        <button
          onClick={() => setOrdenarAcoesDe(prog)}
          title="Ordenar as ações deste bloco"
          className="p-1 text-muted-foreground/60 transition-colors hover:text-foreground"
        >
          <ListOrdered className="h-4 w-4" />
        </button>
      )}
      {!congelado && (
        <button
          onClick={() => setNovaAcaoEm(prog)}
          className="inline-flex items-center gap-1 rounded p-1 sm:p-0 text-xs font-semibold text-primary hover:text-primary/80 transition-colors"
        >
          <Plus className="h-4 w-4 sm:h-3.5 sm:w-3.5" /><span className="sr-only sm:not-sr-only">Adicionar ação</span>
        </button>
      )}
      {/* Coluna para ESTE buffet, neste bloco. A do botão "Colunas" lá em cima
          é a do catálogo, que vale para todos — esta é o atendimento de um
          cliente só, e é por isso que mora aqui dentro do bloco. */}
      {isAdmin && (
        <button
          onClick={() => setNovaColunaEm(prog)}
          title="Nova coluna só para este buffet, neste evento"
          className="inline-flex items-center gap-1 rounded p-1 sm:p-0 text-xs font-semibold text-muted-foreground/70 transition-colors hover:text-foreground"
        >
          <Columns3 className="h-4 w-4 sm:h-3.5 sm:w-3.5" /><span className="sr-only sm:not-sr-only">Nova coluna</span>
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
        {/* min-w-0 nas duas colunas: sem isso a coluna da esquerda não encolhe
            e os selects de categoria empurram a página para fora da tela no
            celular (rolagem horizontal). */}
        <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-start sm:justify-between">
          <div className="min-w-0 flex-1">
            <input
              type="date"
              value={evento.event_date}
              onChange={(e) => handleDateChange(e.target.value)}
              className="w-full max-w-[150px] cursor-pointer rounded bg-transparent px-1 py-0.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground focus:bg-primary/5 focus:outline-none"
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
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <Selecao
                  variante="pilula"
                  value={(evento as any).event_category || ''}
                  onChange={async (v) => {
                    const newCat = v || null;
                    await handleEventoFieldUpdate('event_category', newCat as any);
                    if (!newCat) await handleEventoFieldUpdate('event_subcategory', null as any);
                    if (publicando) await propagateCategory(evento.name, evento.event_date, newCat, !newCat ? null : (evento as any).event_subcategory || null);
                  }}
                  vazio="Sem categoria"
                  options={Object.entries(eventCategories).map(([key, cat]) => ({
                    value: key, label: cat.label, cor: cat.color,
                  }))}
                  className="min-w-0 max-w-full flex-1 rounded-md border-0 px-2.5 py-1 text-xs font-bold sm:flex-none"
                  style={{
                    backgroundColor: getCategoryColor((evento as any).event_category)
                      ? getCategoryColor((evento as any).event_category) + '30'
                      : 'hsl(var(--muted))',
                    color: 'hsl(var(--foreground))',
                  }}
                />
                {(evento as any).event_category && eventCategories[(evento as any).event_category] && (
                  <Selecao
                    variante="pilula"
                    value={(evento as any).event_subcategory || ''}
                    onChange={async (v) => {
                      const newSub = v || null;
                      await handleEventoFieldUpdate('event_subcategory', newSub as any);
                      if (publicando) await propagateCategory(evento.name, evento.event_date, (evento as any).event_category, newSub);
                    }}
                    vazio="Subcategoria…"
                    options={(eventCategories[(evento as any).event_category]?.subcategories ?? []).map((sub) => ({
                      value: sub, label: sub,
                    }))}
                    className="min-w-0 max-w-full flex-1 rounded-md border-0 px-2.5 py-1 text-xs font-bold sm:flex-none"
                    style={{
                      backgroundColor: getCategoryColor((evento as any).event_category) + '20',
                      color: 'hsl(var(--foreground))',
                    }}
                  />
                )}
              </div>
            ) : (evento as any).event_category ? (
              <div className="mt-1 flex items-center gap-2">
                <span
                  className="inline-flex items-center rounded-md px-2 py-0.5 text-xs font-semibold"
                  style={{ backgroundColor: getCategoryColor((evento as any).event_category) + '30', color: 'hsl(var(--foreground))' }}
                >
                  {getCategoryLabel((evento as any).event_category)}
                  {(evento as any).event_subcategory && ` · ${(evento as any).event_subcategory}`}
                </span>
              </div>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            {(isAdmin || ((evento as any).is_user_created && evento.user_id === user?.id)) ? (
              <Selecao
                variante="pilula"
                value={evento.sales_potential}
                onChange={(v) => handleEventoFieldUpdate('sales_potential', v)}
                options={[
                  { value: 'Alto', label: 'Potencial: alto' },
                  { value: 'Médio', label: 'Potencial: médio' },
                  { value: 'Baixo', label: 'Potencial: baixo' },
                ]}
                className={`rounded-md border-0 px-3 py-1 text-sm font-bold ${potencialClass(evento.sales_potential)}`}
              />
            ) : (
              <span className={`rounded-md px-3 py-1 text-sm font-bold ${potencialClass(evento.sales_potential)}`}>
                Potencial: {evento.sales_potential}
              </span>
            )}
            {/* Selo, não botão: ligar/desligar a campanha é decisão do
                "Farei campanha?" na lista de eventos. Aqui só informa o
                estado — e, quando inativa, avisa que está só para leitura. */}
            <span
              title={campanhaAtiva
                ? 'Campanha ativa: você pode editar as ações'
                : 'Campanha inativa: as ações ficam visíveis, mas bloqueadas. Ative em "Farei campanha?" na lista de eventos.'}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold ${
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
                marcarDigitacao();
                setSuggestionLocal(val);
                if (suggestionTimer.current) clearTimeout(suggestionTimer.current);
                suggestionTimer.current = setTimeout(async () => {
                  await updateEvento(evento.id, { suggestion: val });
                  setEvento(prev => prev ? { ...prev, suggestion: val } as DbEvent : prev);
                  if (publicando) {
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
              {evento.suggestion || ''}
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
            {/* No celular os botões ficam só com o ícone — o title diz o resto.
                O antigo "Ordenar por data" saiu daqui: era ele que, junto com a
                consulta, fazia a lista se remontar sozinha. A ordem agora se
                escolhe, e é este botão que a escolhe. */}
            {podeOrdenarBlocos && Object.keys(grouped).length > 1 && (
              <button
                onClick={() => setOrdenarBlocosAberto(true)}
                title="Ordenar os blocos: escolher qual etapa fica em cada posição"
                className="inline-flex items-center gap-1.5 rounded-lg bg-muted px-4 py-2 text-sm font-semibold text-muted-foreground transition-colors hover:bg-muted/70"
              >
                <ListOrdered className="h-4 w-4" />
                <span className="hidden sm:inline">Ordenar blocos</span>
              </button>
            )}
            {isAdmin && (
              <button
                onClick={() => setColunasAbertas(true)}
                title="Colunas personalizadas"
                className="inline-flex items-center gap-1.5 rounded-lg bg-muted px-4 py-2 text-sm font-semibold text-muted-foreground transition-colors hover:bg-muted/70"
              >
                <Columns3 className="h-4 w-4" />
                <span className="hidden sm:inline">Colunas</span>
              </button>
            )}
            {isAdmin && !congelado && (
              <div className="relative">
                <button
                  onClick={() => setShowNewCategoryDropdown(prev => !prev)}
                  title="Nova ação de venda"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
                >
                  <Plus className="h-4 w-4" />
                  <span className="hidden sm:inline">Novo</span>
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
                  {tituloDoBloco(prog)}
                  {controlesDoBloco(prog, rows)}
                </div>
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      {/* Coluna da alça de arrastar a linha. */}
                      <th className="w-8 px-1 py-2.5"><span className="sr-only">Posição</span></th>
                      {colunasDoBloco(prog).map((c) => (
                        <ThArrastavel
                          key={c.id}
                          id={c.id}
                          arrastar={arrastarColuna}
                          // Clicar no cabeçalho arruma ESTE bloco por esta
                          // coluna — cada bloco tem o seu critério, e o do
                          // vizinho não muda junto.
                          onOrdenar={isAdmin && !congelado ? () => ordenarBlocoPor(prog, c) : undefined}
                          ordenacao={ordenacoes[prog]?.colunaId === c.id ? ordenacoes[prog].direcao : null}
                          className={`px-4 py-2.5 ${c.chave === 'dias' ? 'text-center w-28' : 'text-left'} ${larguraDaColuna(c)}`}
                        >
                          {c.label}
                        </ThArrastavel>
                      ))}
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
                  {tituloDoBloco(prog)}
                  {controlesDoBloco(prog, rows)}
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
                          {/* Ocultas: cabeçalho só informativo, sem arrastar. */}
                          {colunasDoBloco(prog).map((c) => (
                            <th
                              key={c.id}
                              className={`px-4 py-2.5 ${c.chave === 'dias' ? 'text-center w-28' : 'text-left'} ${larguraDaColuna(c)}`}
                            >
                              {c.label}
                            </th>
                          ))}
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

      <ColunasPersonalizadasDialog
        aberto={colunasAbertas}
        onFechar={() => setColunasAbertas(false)}
        escopoPadrao="campanha"
      />

      {/* Segundo diálogo, em "modo evento": a coluna nasce presa a ESTE evento
          deste buffet. O de cima continua sendo o do catálogo. */}
      {novaColunaEm && (
        <ColunasPersonalizadasDialog
          aberto
          onFechar={() => setNovaColunaEm(null)}
          evento={{
            modulo: 'buffet',
            eventoId: evento.id,
            nome: evento.name,
            blocos: Object.keys(grouped),
          }}
          blocoInicial={novaColunaEm}
        />
      )}

      <OrdenarDialog
        aberto={ordenarBlocosAberto}
        onFechar={() => setOrdenarBlocosAberto(false)}
        titulo="Ordem dos blocos"
        dica="Decide em que posição cada etapa aparece no evento. A ordem vale para o mesmo evento no calendário de todos os buffets."
        itens={Object.entries(grouped).map(([prog, rows]) => ({
          id: prog,
          rotulo: prog,
          detalhe: `${rows.length} ${rows.length === 1 ? 'ação' : 'ações'}`,
        }))}
        onSalvar={aplicarOrdemDosBlocos}
      />

      <OrdenarDialog
        aberto={!!ordenarAcoesDe}
        onFechar={() => setOrdenarAcoesDe(null)}
        titulo={`Ordem das ações · ${ordenarAcoesDe ?? ''}`}
        dica={isAdmin
          ? 'Decide em que posição cada ação aparece neste bloco. A ordem vale para o mesmo evento no calendário de todos os buffets.'
          : 'Você reposiciona as ações que criou — inclusive entre as ações do método, que ficam travadas aqui.'}
        itens={(ordenarAcoesDe ? grouped[ordenarAcoesDe] ?? [] : []).map((a) => ({
          id: a.id,
          rotulo: a.what_to_do,
          detalhe: a.delivery_date
            ? `Entrega ${format(parseISO(a.delivery_date), 'dd/MM/yyyy')}`
            : 'Sem data de entrega',
          fixo: !podeMover(a),
          motivoFixo: 'Ação do método: só o administrador reposiciona',
        }))}
        onSalvar={(ids) => aplicarOrdemDasAcoes(ordenarAcoesDe!, ids)}
      />

      {novaAcaoEm && (
        <NovaAcaoDialog
          aberto
          onFechar={() => setNovaAcaoEm(null)}
          bloco={novaAcaoEm}
          colunas={colunasDoBloco(novaAcaoEm)}
          dataDoEvento={evento.event_date}
          responsaveis={responsibleOptions}
          workload={workload}
          onAdicionar={(dados) => handleAddAcao(novaAcaoEm, dados)}
        />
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
        // O ALCANCE tem de aparecer na hora de decidir: a mesma exclusão
        // apaga um bloco só aqui ou em 1.900 calendários, dependendo de onde
        // o admin está.
        description={publicando
          ? `Todas as ações de "${deleteCategoryTarget}" serão excluídas aqui E no mesmo evento de todos os buffets.\n\nEsta exclusão não poderá ser desfeita.`
          : isAdmin
            ? `Todas as ações de "${deleteCategoryTarget}" serão excluídas deste evento.\n\nVale só para este buffet — o calendário dos outros não muda. A exclusão não poderá ser desfeita.`
            : `Todas as ações de "${deleteCategoryTarget}" serão excluídas permanentemente.`}
        onConfirm={handleConfirmDeleteCategory}
        confirmLabel="Excluir"
        cancelLabel="Cancelar"
        destrutiva
      />
    </div>
  );
}
