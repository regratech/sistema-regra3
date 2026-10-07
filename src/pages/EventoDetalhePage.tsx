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
import { getEvento, updateEvento, getAcoesByEvento, updateAcao, saveAcao, deleteAcao, deleteAcoesByCategory, deleteBlocoDoEvento, propagateSuggestion, propagateCategory, propagateEventName, propagateNewAction, propagateDeleteActionCategory, propagateSalesPotential, propagateHasActions, propagateEventDate, propagateActionUpdate, propagateOrdemDosBlocos, getMyMembers, getResponsibleWorkload, salvarOrdemDasAcoes, salvarOrdemDosBlocos, DbEvent, DbAction } from '@/lib/supabase-store';
import {
  escolheuOutraColuna, moverItem, numerarOrdem, ordenarPorColuna, podeArrastarAcao, posicaoPelaEntrega,
  proximaDirecao, proximaOrdemDeBloco, proximaOrdemNoBloco, sequenciaDoBloco,
  type AcaoOrdenavel, type OrdenacaoDoBloco,
} from '@/lib/acoes-ordem';
import {
  FALTA_ATUALIZAR_O_BANCO, listarBlocosComOrdemPropria, ordenarBlocoEvento, voltarOrdemPadraoEvento,
  type MarcaDeOrdemPropria,
} from '@/lib/ordem-propria';
import { useMembership } from '@/hooks/use-membership';
import { CATEGORIES_WITH_ADD_BUTTON, DEFAULT_PROGRAMACOES, getCategoryColor, getCategoryLabel } from '@/lib/types';
import { useEventCategories } from '@/hooks/use-event-categories';
import { ArrowLeft, ToggleRight, EyeOff, Plus, Trash2, StickyNote, Lock, GripVertical, Columns3, ListOrdered, RotateCcw } from 'lucide-react';
import { colunasDaEtapa, listarColunas, type CamposExtras, type ColunaPersonalizada } from '@/lib/colunas-store';
import { useOrdemColunas } from '@/hooks/use-ordem-colunas';
import CampoExtra from '@/components/CampoExtra';
import ColunasPersonalizadasDialog from '@/components/ColunasPersonalizadasDialog';
import OrdenarDialog, { type ItemOrdenavel } from '@/components/OrdenarDialog';
import NovaAcaoDialog, { type NovaAcao } from '@/components/NovaAcaoDialog';
import BotaoDuplicarAcao from '@/components/BotaoDuplicarAcao';
import { podeDuplicar, textoDaCopia } from '@/lib/duplicar-acao';
import ThArrastavel from '@/components/ThArrastavel';
import ThOrd, { alternarOrdem, type Ordem } from '@/components/ThOrd';
import OrdenarPorMenu from '@/components/OrdenarPorMenu';
import InfoDica from '@/components/InfoDica';
import { Switch } from '@/components/ui/switch';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import ConfirmDialog from '@/components/ConfirmDialog';
import ExcluirColunaDialog from '@/components/ExcluirColunaDialog';
import ResponsavelPicker from '@/components/ResponsavelPicker';
import { toast } from 'sonner';
import { useIsAdmin } from '@/hooks/use-is-admin';
import { useMeuPerfil } from '@/hooks/use-meu-perfil';
import { useAuth } from '@/contexts/AuthContext';
import Selecao from '@/components/Selecao';
import { OPCOES_STATUS_ACAO } from '@/lib/operacoes-store';

/** Evento sem etapa marcada (e o banco de antes da migração). Fora do componente: um Map novo por render refaria tudo. */
const SEM_MARCAS: ReadonlyMap<string, MarcaDeOrdemPropria> = new Map();

/** Tabela das ocultas ainda sem coluna escolhida: nenhuma seta acesa. */
const OCULTAS_SEM_ORDEM: Ordem<string> = { campo: '', asc: true };

/** O erro da ordenação em frase de tela. O banco sem a migração tem frase própria, que diz o que fazer. */
const erroDaOrdem = (e: unknown, padrao: string) =>
  e instanceof Error && e.message === FALTA_ATUALIZAR_O_BANCO ? FALTA_ATUALIZAR_O_BANCO : padrao;

/** O mesmo registro sem a entrada do bloco. */
function semOBloco<T>(registro: Record<string, T>, bloco: string): Record<string, T> {
  if (!(bloco in registro)) return registro;
  const resto = { ...registro };
  delete resto[bloco];
  return resto;
}

// ── A ação nova e a ordem de entrega ──────────────────────────────────────

/** O lugar da ação nova na sequência da etapa, enquanto ela ainda não tem id. */
const LUGAR_DA_NOVA = 'lugar-da-nova';

/**
 * Prazo da ação em dias antes do evento, que é o que decide a ordem de
 * entrega. Sem `days_to_delivery`, sai da data de entrega (a mesma conta da
 * tabela); sem nenhum dos dois, a ação não tem prazo e fica no fim.
 */
function prazoEmDias(
  a: { days_to_delivery?: number | null; delivery_date?: string | null },
  dataDoEvento: string | null | undefined,
): number | null {
  if (typeof a.days_to_delivery === 'number') return a.days_to_delivery;
  if (a.delivery_date && dataDoEvento) {
    return differenceInCalendarDays(parseISO(dataDoEvento), parseISO(a.delivery_date));
  }
  return null;
}

/** Um número livre entre `piso` e `teto` (os dois de fora), o mais perto do meio. */
function numeroEntre(piso: number, teto: number, usados: ReadonlySet<number>): number | null {
  const cabe = (n: number) => n > piso && n < teto && !usados.has(n);
  const meio = Math.floor((piso + teto) / 2);
  for (let d = 0; meio - d > piso || meio + d < teto; d++) {
    if (cabe(meio - d)) return meio - d;
    if (cabe(meio + d)) return meio + d;
  }
  return null;
}

interface EncaixeDaNova {
  /**
   * O `sort_order` com que a ação nova é gravada. Null quando a vizinha de
   * cima não tem número: sem número a nova fica depois de todas (é a mais
   * recente no desempate por `created_at`), que é o fim de verdade da etapa.
   */
  sortOrder: number | null;
  /**
   * Só quando a nova não cabe com um número só dela: a etapa inteira na ordem
   * final, com LUGAR_DA_NOVA onde ela entra. A nova é gravada antes, com
   * `sortOrder`, e a etapa é renumerada logo depois, já com o id dela.
   */
  sequencia: string[] | null;
}

/**
 * A etapa inteira na vaga de hoje: as visíveis na ordem da tela, as ocultas na
 * vaga delas. Entrar pelo prazo não é ordenar a etapa, então ninguém sai do
 * lugar. Mandar as ocultas para o fim (como a RPC de ordenar faz) tiraria a
 * oculta da vaga dela sem motivo, e no dia em que o buffet voltasse a mostrá-la
 * ela apareceria no fim, com a etapa fora da ordem de entrega.
 *
 * As visíveis entram nas vagas das visíveis na ordem da tela, e não na do
 * desempate da vaga: duas com o mesmo número e o mesmo `created_at` (ações
 * copiadas do modelo na mesma gravação) não trocam de lugar na renumeração.
 */
function etapaNaVaga(doBloco: readonly AcaoOrdenavel[], visiveis: readonly AcaoOrdenavel[]): string[] {
  const noBloco = new Set(doBloco.map((a) => a.id));
  const daTela = visiveis.map((a) => a.id).filter((id) => noBloco.has(id));
  const naTela = new Set(daTela);
  let proxima = 0;
  return sequenciaDoBloco(doBloco, []).map((id) => (naTela.has(id) ? daTela[proxima++] : id));
}

/**
 * Onde a ação NOVA entra na etapa, e com que número.
 *
 * O caso (06/10/2026): o dono criou uma ação de 20 dias numa etapa de 45 e 50
 * dias, ela foi para o fim, e ele perguntou "por que ainda não arrumou". Depois
 * pediu "por padrão deixa sempre na ordem do mais recente para o mais distante
 * as ações, mesmo quando ele cria um ou quando um adm cria". A regra: a nova
 * entra no lugar do prazo dela SEMPRE (ver posicaoPelaEntrega), entre as ações
 * VISÍVEIS na ordem da tela, mesmo numa etapa que não está toda em ordem de
 * entrega (45, 45, 50, 20 recebe a de 30 logo depois da de 50). As ocultas não
 * entram na conta: saíram da fila de trabalho e ninguém as vê.
 *
 * A única exceção é `paraOFim`: a etapa tem uma ordem escolhida de propósito
 * por OUTRA coluna (ver escolheuOutraColuna e quem chama). Aí a escolha fica e
 * a nova vai para o fim, de onde se arrasta para o lugar. Arrastar e o
 * diálogo não são exceção: não dizem por qual coluna, e a nova entra pelo prazo.
 *
 * O número cabe no buraco entre as vizinhas (a etapa é numerada de 10 em 10),
 * sem repetir o de nenhuma ação da etapa, ocultas inclusive. Sem buraco, a
 * etapa inteira é renumerada na vaga de hoje (ver etapaNaVaga), com a nova no
 * lugar dela.
 *
 * Vizinha de cima sem número (dado antigo: sem número a ação fica depois de
 * qualquer número): a nova também nasce sem número, e não com o "fim" de
 * `proximaOrdemNoBloco`. Numa etapa sem número nenhum esse fim é 10, que sobe
 * a nova para o TOPO, acima de todas; sem número ela fica depois de todas. Se
 * o lugar dela é o fim, isso basta; senão a etapa é renumerada, e se a
 * renumeração falhar ela fica no fim, não no topo.
 *
 * `abaixoDe` é a cópia do "Duplicar": ela não procura o lugar do prazo, entra
 * logo abaixo da original. As vizinhas aí são as da etapa inteira na vaga de
 * hoje (ver etapaNaVaga), ocultas inclusive: a de baixo é a que vem logo
 * depois da original, e a cópia não cai depois de uma oculta que esteja entre
 * a original e a próxima visível. Da original oculta, a cópia (que nasce
 * visível) aparece no lugar em que a original estaria. O número e a
 * renumeração seguem as mesmas regras de cima.
 */
function encaixeDaNova(
  doBloco: readonly AcaoOrdenavel[],
  visiveis: readonly AcaoOrdenavel[],
  dias: ReadonlyArray<number | null>,
  prazoNovo: number | null,
  paraOFim: boolean,
  abaixoDe?: string,
): EncaixeDaNova {
  const naVaga = abaixoDe ? etapaNaVaga(doBloco, visiveis) : [];
  const daOriginal = abaixoDe ? naVaga.indexOf(abaixoDe) : -1;
  const porId = new Map(doBloco.map((a) => [a.id, a]));
  const fila = daOriginal >= 0 ? naVaga.map((x) => porId.get(x)!) : visiveis;
  const indice = daOriginal >= 0
    ? daOriginal + 1
    : paraOFim ? visiveis.length : posicaoPelaEntrega(dias, prazoNovo);
  const numeroDe = (a: AcaoOrdenavel | undefined) => (typeof a?.sort_order === 'number' ? a.sort_order : null);
  const antes = indice > 0 ? fila[indice - 1] : undefined;
  const depois = fila[indice];
  const piso = antes ? numeroDe(antes) : 0;

  /** A etapa na vaga de hoje com LUGAR_DA_NOVA logo antes da vizinha de baixo (ou logo depois da de cima). */
  const sequenciaComANova = () => {
    const sequencia = etapaNaVaga(doBloco, visiveis);
    const onde = depois
      ? sequencia.indexOf(depois.id)
      : antes ? sequencia.indexOf(antes.id) + 1 : 0;
    sequencia.splice(onde, 0, LUGAR_DA_NOVA);
    return sequencia;
  };

  if (piso === null) {
    // Sem número a nova já é a última da etapa: no fim não há o que renumerar.
    return { sortOrder: null, sequencia: depois ? sequenciaComANova() : null };
  }
  const fim = proximaOrdemNoBloco(doBloco);
  const teto = numeroDe(depois);
  // Ninguém com número embaixo: o fim da etapa já é o lugar (fica depois de
  // todo número e antes de quem não tem).
  if (teto === null) return { sortOrder: fim, sequencia: null };
  const usados = new Set(doBloco.map(numeroDe).filter((n): n is number => n !== null));
  const numero = numeroEntre(piso, teto, usados);
  if (numero !== null) return { sortOrder: numero, sequencia: null };
  return { sortOrder: fim, sequencia: sequenciaComANova() };
}

/**
 * As etapas do evento numeradas 1, 2, 3 na ordem em que a tela as mostra.
 *
 * Serve ao evento antigo, com etapa sem `category_order`. Ali a posição da
 * etapa sem número não está gravada em lugar nenhum: a consulta a põe no fim e
 * desempata pela ação de menor `sort_order` do evento inteiro, então a ação
 * nova que entra no topo da etapa pelo prazo (sort_order 5) levava a etapa
 * junto para o topo. Numerar o que a tela já mostra tira a posição das etapas
 * do desempate, de uma vez para esse evento.
 *
 * `alvo` (a etapa que recebe a ação nova) que ainda não está na tela entra no
 * fim dela. As etapas só de ações ocultas não aparecem na tabela: vão depois
 * de todas, na ordem gravada (sem número no fim, empate pela consulta), para
 * nenhum número se repetir.
 */
function etapasNaOrdemDaTela(
  naTela: readonly string[],
  todas: ReadonlyArray<{ category_key: string; category_order?: number | null }>,
  alvo: string,
): Array<{ category_key: string; ordem: number }> {
  const sequencia = [...naTela];
  if (!sequencia.includes(alvo)) sequencia.push(alvo);
  const primeiraVez = new Map<string, number>();
  const menor = new Map<string, number>();
  todas.forEach((a, i) => {
    if (!primeiraVez.has(a.category_key)) primeiraVez.set(a.category_key, i);
    const n = typeof a.category_order === 'number' ? a.category_order : Number.POSITIVE_INFINITY;
    menor.set(a.category_key, Math.min(menor.get(a.category_key) ?? Number.POSITIVE_INFINITY, n));
  });
  const naSequencia = new Set(sequencia);
  const fora = [...primeiraVez.keys()]
    .filter((k) => !naSequencia.has(k))
    .sort((x, y) => {
      const mx = menor.get(x)!;
      const my = menor.get(y)!;
      if (mx !== my) return mx < my ? -1 : 1;
      return primeiraVez.get(x)! - primeiraVez.get(y)!;
    });
  return [...sequencia, ...fora].map((category_key, i) => ({ category_key, ordem: i + 1 }));
}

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
  const [colunaAExcluir, setColunaAExcluir] = useState<ColunaPersonalizada | null>(null);
  // Membro de equipe: só o admin da equipe ordena (como o dono). Leitura e
  // editor não, e o banco nem deixaria gravar.
  const membro = useMembership();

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
  /**
   * Qual coluna manda na ordem de cada bloco (só para desenhar a setinha).
   *
   * É a memória DESTA tela. A que sobrevive ao F5 é a marca da etapa (logo
   * abaixo), e ela tem a palavra quando existe. O admin no calendário dele não
   * marca nada (está publicando), então para ele a seta vive só aqui.
   */
  const [ordenacoes, setOrdenacoes] = useState<Record<string, OrdenacaoDoBloco>>({});
  /** Coluna escolhida na tabela de cada bloco de ocultas. Só ordem de tela, nada se grava. */
  const [ordemOcultas, setOrdemOcultas] = useState<Record<string, Ordem<string>>>({});
  /** Bloco cujo "Voltar à ordem do admin" está em andamento (contra o clique duplo). */
  const [voltandoEm, setVoltandoEm] = useState<string | null>(null);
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
      const buscandoDeNovo = queryClient.getQueryData(['evento', id]) !== undefined;
      const [ev, ac] = await Promise.all([getEvento(id!), getAcoesByEvento(id!)]);
      // Buscou de novo? Relê as marcas também. Quando outra pessoa ordena (ou
      // volta) uma etapa deste evento, o ouvinte do tempo real
      // (use-acoes-ao-vivo) manda o evento buscar de novo, mas não conhece a
      // consulta das marcas: a seta e o botão de voltar ficariam velhos até
      // reabrir a tela. É aqui, na busca, e não num efeito sobre o dado,
      // porque gravar um campo também muda o dado (no cache, sem buscar), e
      // reler as marcas a cada campo gravado seria ida ao banco à toa. A
      // primeira carga fica de fora: as marcas já são buscadas junto com ela.
      if (buscandoDeNovo) recarregarMarcas();
      return { evento: ev, acoes: ac };
    },
  });
  // Recarrega ESTE evento e avisa as telas irmãs. Ocultar, criar e excluir ação
  // mudam a fila de Próximas Ações e o andamento tanto quanto trocar o status.
  const recarregar = () => {
    invalidarAcoesDeCampanha(queryClient);
    return queryClient.invalidateQueries({ queryKey: ['evento', id] });
  };

  /**
   * As etapas deste evento que têm ORDEM PRÓPRIA (calendario.ordem_propria).
   *
   * Etapa marcada é a que alguém ordenou no calendário deste buffet: ela não
   * recebe mais a ordem que o admin publica, até alguém clicar em "Voltar à
   * ordem do admin". A marca também guarda a última coluna do cabeçalho, e é
   * dela que vem a seta depois de um F5. No banco sem a migração a lista vem
   * vazia e a tela funciona como antes.
   */
  const chaveDasMarcas = ['ordem-propria', 'evento', id];
  const { data: marcas = SEM_MARCAS } = useQuery({
    queryKey: chaveDasMarcas,
    enabled: !!id,
    queryFn: () => listarBlocosComOrdemPropria({ eventId: id! }),
  });
  const recarregarMarcas = () => queryClient.invalidateQueries({ queryKey: chaveDasMarcas });
  /** A marca na tela antes da resposta do banco (null tira). */
  const anotarMarca = (bloco: string, marca: MarcaDeOrdemPropria | null) => {
    queryClient.setQueryData<ReadonlyMap<string, MarcaDeOrdemPropria>>(chaveDasMarcas, (antigo) => {
      const novo = new Map(antigo ?? SEM_MARCAS);
      if (marca) novo.set(bloco, marca);
      else novo.delete(bloco);
      return novo;
    });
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
   * Onde ela nasce (ver encaixeDaNova): no lugar do prazo, que é o que o dono
   * pediu desde o começo, em qualquer etapa. Só a etapa ordenada pelo
   * cabeçalho de OUTRA coluna (ver ordenadaPorOutraColuna) recebe a nova no
   * fim, de onde se arrasta para o lugar. (Antes de 06/10/2026 era sempre o
   * fim, e a etapa em ordem de entrega saía dela a cada ação nova.)
   *
   * Entrar pelo prazo NÃO é personalizar a etapa: quando falta buraco, a
   * renumeração vai por update direto de `sort_order`, e não pela RPC de
   * ordenar, que marcaria a etapa como ordem própria do buffet (ela deixaria de
   * receber a ordem do admin por causa de uma ação nova). Pelo mesmo motivo a
   * marca de quem já tinha fica como está.
   *
   * A nova é gravada antes da renumeração: a renumeração precisa do id dela.
   * Gravar antes também deixa de fora quem não pode criar ação (membro de
   * leitura ou editor): o banco recusa a ação e nada é renumerado. Se a
   * renumeração falhar, a nova fica com o número com que nasceu (o maior da
   * etapa, ou nenhum, que é o fim de verdade) e o aviso diz só que ela não
   * entrou pelo prazo: são updates em paralelo, e uma falha no meio deixa parte
   * da etapa renumerada, então a tela não promete lugar nenhum.
   *
   * A ETAPA não sai do lugar. A nova leva o número que a etapa já tem, mesmo
   * quando ele é nulo (é o que a `propagate_new_action` da 20261006210000 faz
   * no banco): o "max + 1" de antes, numa etapa sem número, a subia para o
   * topo (1 num evento todo sem número) ou para a frente das outras sem
   * número. Etapa que ainda não existe vai para o fim: max + 1, ou sem número
   * quando alguma etapa do evento não tem (o sem número é o fim). E, no evento
   * com etapa sem número, as etapas são numeradas na ordem da tela logo depois
   * de gravar a nova (ver etapasNaOrdemDaTela): sem isso a posição delas fica
   * no desempate da consulta, e a nova de sort_order 5 levaria a etapa junto
   * para o topo. É update direto de `category_order`, sem propagar e sem
   * marca: a ordem das etapas não muda, só passa a estar gravada. Vem depois
   * de gravar a nova pelo mesmo motivo da renumeração: só quem pode criar ação
   * (o dono, o admin da equipe, o admin) pode mexer em todas as linhas do
   * evento; o editor só altera as dele e numeraria a etapa pela metade. Se
   * falhar, a nova fica com o número da etapa (nulo) e o aviso diz isso.
   *
   * No calendário do admin a ação desce para os outros buffets pela
   * `propagate_new_action`. Com a migration 20261006210000 ela entra pelo
   * prazo na etapa de cada um, com a mesma exceção da marca de outra coluna;
   * antes dela, vai para o fim.
   *
   * `copiaDe` é o "Duplicar" (ver handleDuplicar): a cópia passa por este
   * mesmo caminho, só que na vaga logo abaixo da original, e leva o que o
   * popup não tem (a nota) e o que faz dela uma ação do buffet.
   */
  const handleAddAcao = async (categoryKey: string, dados: NovaAcao, copiaDe?: DbAction) => {
    if (!evento || !user) return;
    const ordenaveis = acoes as unknown as AcaoOrdenavel[];
    const doBloco = acoes.filter((a) => a.category_key === categoryKey);
    const posicaoDoBloco = doBloco.length ? ordemDoBloco(doBloco) : Number.POSITIVE_INFINITY;
    // Evento antigo: alguma etapa (visível ou não) ainda sem número.
    const faltaNumero = ordenaveis.some((a) => typeof a.category_order !== 'number');
    const categoryOrder = doBloco.length
      ? (Number.isFinite(posicaoDoBloco) ? posicaoDoBloco : null)
      : faltaNumero ? null : proximaOrdemDeBloco(ordenaveis);
    // A ordem que a tela mostra, só as visíveis: é nela que a nova procura o
    // lugar do prazo.
    const visiveis = (grouped[categoryKey] ?? []) as unknown as AcaoOrdenavel[];
    const encaixe = encaixeDaNova(
      doBloco as unknown as AcaoOrdenavel[],
      visiveis,
      visiveis.map((a) => prazoEmDias(a, evento.event_date)),
      prazoEmDias(dados, evento.event_date),
      ordenadaPorOutraColuna(categoryKey),
      copiaDe?.id,
    );
    const nova = await saveAcao({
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
      // O número da etapa, nulo inclusive; etapa nova no fim (ver acima).
      category_order: categoryOrder,
      sort_order: encaixe.sortOrder,
      // A cópia é do buffet: visível, editável e excluível por ele, mesmo que
      // a original seja do método ou esteja oculta. `modelo_id` não vai: com
      // `is_user_created` o gatilho do banco a deixa sem modelo.
      ...(copiaDe ? { notes: copiaDe.notes ?? '', hidden: false, editable: true, hideable: true } : {}),
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } as any);
    let etapasSemPosicao = false;
    if (faltaNumero) {
      const comANova: Array<{ category_key: string; category_order?: number | null }> = [
        ...acoes.map((a, i) => ({ category_key: a.category_key, category_order: ordenaveis[i].category_order })),
        { category_key: categoryKey, category_order: categoryOrder },
      ];
      // Só a etapa em que alguma linha (a nova inclusive) muda de número vai ao banco.
      const mudam = etapasNaOrdemDaTela(Object.keys(grouped), comANova, categoryKey)
        .filter((o) => comANova.some((a) => a.category_key === o.category_key && a.category_order !== o.ordem));
      try {
        await salvarOrdemDosBlocos(evento.id, mudam);
      } catch {
        etapasSemPosicao = true;
      }
    }
    let naoEncaixou = false;
    if (encaixe.sequencia && nova?.id) {
      const ids = encaixe.sequencia.map((x) => (x === LUGAR_DA_NOVA ? nova.id : x));
      const atual = new Map<string, number | null | undefined>(
        (doBloco as unknown as AcaoOrdenavel[]).map((a) => [a.id, a.sort_order]),
      );
      atual.set(nova.id, encaixe.sortOrder);
      // Só quem muda de número vai ao banco.
      const mudam = numerarOrdem(ids).filter((o) => atual.get(o.id) !== o.ordem);
      try {
        await salvarOrdemDasAcoes(mudam);
      } catch {
        naoEncaixou = true;
      }
    }
    if (publicando) {
      await propagateNewAction(evento.name, evento.event_date, categoryKey, dados.what_to_do, dados.days_to_delivery ?? 0);
    }
    const recarga = recarregar();
    // A cópia espera a lista nova: a próxima cópia tira dela o texto e a vaga.
    if (copiaDe) await recarga;
    const feito = copiaDe ? 'Ação duplicada' : 'Ação adicionada';
    if (etapasSemPosicao) toast.error(`${feito}, mas não deu para gravar a posição das etapas.`);
    if (naoEncaixou) {
      toast.error(copiaDe
        ? 'Ação duplicada, mas não deu para encaixá-la logo abaixo da original.'
        : 'Ação adicionada, mas não deu para encaixá-la pelo prazo.');
    }
    if (!etapasSemPosicao && !naoEncaixou) toast.success(copiaDe ? 'Ação duplicada.' : 'Ação adicionada');
  };

  /** A ação sendo duplicada agora (o botão dela fica desligado enquanto grava). */
  const [duplicando, setDuplicando] = useState<string | null>(null);
  /** A trava do clique duplo: o estado só muda no próximo render, a ref muda na hora. */
  const duplicandoAgora = useRef(false);

  /**
   * "Duplicar ação" (pedido do dono de 07/10/2026). A cópia entra pelo mesmo
   * caminho da ação nova (handleAddAcao), logo abaixo da original, com o texto
   * "(cópia)" que a etapa ainda não tem (ver src/lib/duplicar-acao.ts). Leva o
   * prazo, o responsável, a nota e as colunas personalizadas; o andamento
   * fica: nasce Pendente.
   *
   * Uma cópia por vez na tela inteira, e não só por linha: o texto e a vaga
   * saem da lista de agora, e duas cópias ao mesmo tempo leriam a mesma lista.
   */
  const handleDuplicar = async (original: DbAction) => {
    if (!evento || !podeCriarAcao || duplicandoAgora.current || !podeDuplicar(original.what_to_do)) return;
    duplicandoAgora.current = true;
    setDuplicando(original.id);
    // Todas as da etapa, ocultas inclusive: o texto da cópia não pode repetir nenhum.
    const textosDaEtapa = acoes
      .filter((a) => a.category_key === original.category_key)
      .map((a) => a.what_to_do ?? '');
    const extras = (original as unknown as { campos_extras?: CamposExtras }).campos_extras ?? {};
    try {
      await handleAddAcao(original.category_key, {
        what_to_do: textoDaCopia(original.what_to_do, textosDaEtapa),
        days_to_delivery: original.days_to_delivery,
        delivery_date: original.delivery_date,
        status: 'Pendente',
        responsible: original.responsible ?? '',
        campos_extras: { ...extras },
      }, original);
    } catch {
      // A cópia não tem popup para ficar aberto: sem o aviso, a falha passaria calada.
      toast.error('Não foi possível duplicar a ação (sem permissão ou sem conexão).');
    } finally {
      duplicandoAgora.current = false;
      setDuplicando(null);
    }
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
  //   AÇÃO   — quem pode ordenar o calendário (dono, admin da equipe, admin).
  //            O CABEÇALHO arruma a etapa inteira por uma coluna, ações do
  //            método inclusive (pedido do dono em 06/10/2026). O ARRASTAR e o
  //            DIÁLOGO continuam como eram: o admin move qualquer uma, o buffet
  //            só as que criou (e as encaixa entre as do método à vontade).
  //
  // As três portas da ação gravam pela mesma RPC (ordenar_bloco_evento), e é
  // o banco que decide o resto: no calendário de um buffet a etapa ganha a
  // marca de ordem própria e para de seguir o admin; no calendário do admin
  // nada é marcado e a ordem desce para os buffets que não ordenaram aquela
  // etapa. A tela reordena na hora (otimista); se falhar, recarrega do banco
  // para não deixar a ordem mentindo.

  const podeOrdenarBlocos = isAdmin && !congelado;

  /**
   * Pode ordenar as ações deste calendário?
   *
   * Mesma conta do banco (`private.ordem_pode_ordenar`): o dono, o membro
   * admin da equipe e o admin do Regra 3. Membro de leitura ou editor fica sem
   * clique no cabeçalho, sem alça e sem diálogo, porque o banco recusaria a
   * gravação. Enquanto o vínculo de membro carrega, ninguém ordena: um membro
   * de leitura veria por um instante controles que não valem para ele.
   */
  const podeOrdenar = !congelado && !membro.loading
    && (isAdmin || !membro.isMember || membro.isTeamAdmin);

  /**
   * Pode criar ação neste evento? A conta das policies de `calendario.actions`:
   * o dono, o membro admin da equipe e o admin (a mesma gente que ordena). O
   * editor só altera e a leitura só lê, então o "Duplicar" nem aparece para
   * eles; campanha inativa também não. Enquanto o vínculo de membro carrega,
   * ninguém duplica.
   */
  const podeCriarAcao = !congelado && !membro.loading
    && (isAdmin || !membro.isMember || membro.isTeamAdmin);

  /** A coluna que manda na ordem do bloco: a da marca (sobrevive ao F5) ou a desta tela. */
  const ordenacaoDoBloco = (bloco: string): OrdenacaoDoBloco | null => {
    const marca = marcas.get(bloco);
    if (marca?.coluna && marca.direcao) return { colunaId: marca.coluna, direcao: marca.direcao };
    return ordenacoes[bloco] ?? null;
  };

  /**
   * A etapa está ordenada de propósito por OUTRA coluna? É a única exceção à
   * ação nova pelo prazo (ver encaixeDaNova): aí ela vai para o fim.
   *
   * A pergunta é feita à mesma seta que o cabeçalho desenha (ordenacaoDoBloco):
   * a da marca gravada, que sobrevive ao F5, ou a desta tela. A marca guarda o
   * id da coluna, e quem diz se ela é a de entrega é a chave, por isso a coluna
   * é procurada no catálogo inteiro, e não só entre as da etapa. A conta é a
   * mesma da `propagate_new_action` (20261006210000), para a ação que o buffet
   * cria e a que o admin publica entrarem no mesmo lugar: a coluna que não
   * está mais no catálogo (excluída ou desligada) não tem chave e conta pelo
   * id, que não é 'data' nem 'dias', então é outra coluna; a que existe mas
   * foi tirada da etapa conta pela chave dela. Coluna personalizada (sem
   * chave) é sempre outra coluna. As nativas (Entrega e Dias) não se desligam
   * nem se excluem, então estão sempre no catálogo. Antes de o catálogo
   * carregar não há como errar: sem a coluna "O que fazer" o popup não deixa
   * adicionar.
   *
   * O admin no calendário dele não grava marca (está publicando): a seta dele
   * vive só nesta tela e, depois de recarregar a página, a etapa volta a
   * receber a nova pelo prazo.
   */
  const ordenadaPorOutraColuna = (bloco: string): boolean => {
    const ordenacao = ordenacaoDoBloco(bloco);
    if (!ordenacao) return false;
    const coluna = colunasCustom.find((c) => c.id === ordenacao.colunaId);
    return escolheuOutraColuna({
      colunaId: ordenacao.colunaId,
      chave: coluna ? coluna.chave : undefined,
      direcao: ordenacao.direcao,
    });
  };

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

  /** Esta ação pode ser levantada (alça e diálogo) por quem está olhando? */
  const podeMover = (a: DbAction) => podeOrdenar && podeArrastarAcao(a, isAdmin);

  /**
   * Grava a nova ordem das ações de UM bloco.
   *
   * É o caminho único das três portas (arrastar a linha, o diálogo do ícone e
   * o clique no cabeçalho), para as três não discordarem sobre o que fica
   * gravado. `porColuna` só vem do cabeçalho: é o que a marca guarda para
   * redesenhar a seta.
   *
   * Quem decide se a etapa ganha a marca ou se a ordem desce para os outros
   * buffets é o banco. A tela só antecipa o que ele vai fazer: fora do
   * calendário do admin a marca aparece na hora (com o botão de voltar); no
   * calendário do admin não aparece nada, porque ali ordenar é publicar.
   *
   * A seta também é daqui: o cabeçalho acende a da coluna, e arrastar ou
   * mover no diálogo a apaga (acesa, ela mentiria sobre a ordem da tabela).
   * Assim, se o banco recusar, é um lugar só que desfaz tudo.
   */
  const aplicarOrdemDasAcoes = async (
    bloco: string,
    idsNaOrdem: string[],
    porColuna: OrdenacaoDoBloco | null = null,
  ) => {
    if (!evento || !podeOrdenar) return;
    // A etapa inteira, ocultas no fim: é o que o banco grava (ver sequenciaDoBloco).
    const doBloco = acoes.filter((a) => a.category_key === bloco) as unknown as AcaoOrdenavel[];
    const ordens = numerarOrdem(sequenciaDoBloco(doBloco, idsNaOrdem));
    const mapa = new Map(ordens.map((o) => [o.id, o.ordem]));
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const aplicar = (a: DbAction) => (mapa.has(a.id) ? ({ ...a, sort_order: mapa.get(a.id) } as any) : a);
    // Como estava antes, para desfazer se o banco recusar (ver o catch).
    const ordemAntes = new Map(doBloco.map((a) => [a.id, a.sort_order]));
    const setaAntes = ordenacoes[bloco];
    const marcaAntes = marcas.get(bloco) ?? null;

    setAcoes((prev) => prev.map(aplicar));
    setOrdenacoes((o) => (porColuna ? { ...o, [bloco]: porColuna } : semOBloco(o, bloco)));
    if (!publicando) {
      anotarMarca(bloco, {
        coluna: porColuna?.colunaId ?? null,
        direcao: porColuna?.direcao ?? null,
      });
    }

    try {
      await ordenarBlocoEvento(evento.id, bloco, idsNaOrdem, porColuna?.colunaId ?? null, porColuna?.direcao ?? null);
      atualizarCache(aplicar);
      invalidarAcoesDeCampanha(queryClient);
      if (!publicando) recarregarMarcas();
    } catch (e) {
      toast.error(erroDaOrdem(e, 'Não foi possível salvar a ordem das ações.'));
      // Desfaz aqui, sem esperar a recarga. A ordem otimista foi só para o
      // estado local (o cache só muda no sucesso), então a nova busca traz do
      // banco o mesmo que o cache já tinha, o React Query devolve o mesmo
      // objeto e a sincronização com o estado local nem roda: a tela ficaria
      // com a ordem que o banco recusou. Só a posição volta, porque trocar a
      // lista inteira pela do cache jogaria fora o que está sendo digitado.
      setAcoes((prev) => prev.map((a) => (
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        ordemAntes.has(a.id) ? ({ ...a, sort_order: ordemAntes.get(a.id) } as any) : a
      )));
      setOrdenacoes((o) => (setaAntes ? { ...o, [bloco]: setaAntes } : semOBloco(o, bloco)));
      if (!publicando) anotarMarca(bloco, marcaAntes);
      // As marcas são relidas junto com a busca do evento (ver o queryFn dele).
      recarregar();
    }
  };

  /**
   * "Voltar à ordem do admin" numa etapa marcada.
   *
   * O banco apaga a marca e encaixa a etapa de novo na ordem do modelo (o
   * evento do admin, a campanha sugerida ou o pacote). As ações que o buffet
   * criou ficam na vaga em que estão. A ordem nova vem do banco, por isso
   * recarrega em vez de calcular aqui.
   */
  const voltarOrdemDoAdmin = async (bloco: string) => {
    if (!evento || !podeOrdenar || voltandoEm) return;
    setVoltandoEm(bloco);
    try {
      await voltarOrdemPadraoEvento(evento.id, bloco);
      anotarMarca(bloco, null);
      setOrdenacoes((o) => semOBloco(o, bloco));
      toast.success('A etapa voltou à ordem do admin');
    } catch (e) {
      toast.error(erroDaOrdem(e, 'Não foi possível voltar à ordem do admin.'));
    } finally {
      setVoltandoEm(null);
      // As marcas são relidas junto com a busca do evento (ver o queryFn dele).
      recarregar();
    }
  };

  const soltarAcao = async (destino: DbAction) => {
    const origemId = acaoArrastada;
    setAcaoArrastada(null);
    setAcaoSobre(null);
    setAgarrado(null);
    if (!origemId || origemId === destino.id || !podeOrdenar) return;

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
    if (!podeOrdenar) return {};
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
   * Gravar, e não só mostrar: é uma FOTO da ordem, não uma ordem viva. No caso
   * de 15/09/2026 a linha pulava enquanto se digitava a data; com a foto, a
   * linha fica onde a ordenação a pôs até alguém ordenar de novo. No
   * calendário do admin a foto desce para os buffets; no de um buffet ela vale
   * só ali e marca a etapa.
   *
   * A etapa INTEIRA entra na conta, ações do método inclusive: quem pede "por
   * data" quer todas por data, não só as que criou.
   */
  const ordenarBlocoPor = async (bloco: string, coluna: ColunaPersonalizada) => {
    if (!podeOrdenar) return;
    const nova: OrdenacaoDoBloco = {
      colunaId: coluna.id,
      direcao: proximaDirecao(ordenacaoDoBloco(bloco), coluna.id),
    };
    const linhas = (grouped[bloco] ?? []) as unknown as AcaoOrdenavel[];
    await aplicarOrdemDasAcoes(
      bloco,
      ordenarPorColuna(linhas, coluna, nova.direcao).map((a) => a.id),
      nova,
    );
  };

  /** O "Ordenar" do celular escolhe a coluna pelo id; o resto é o mesmo clique do cabeçalho. */
  const ordenarBlocoPeloId = (bloco: string, colunaId: string) => {
    const coluna = colunasDoBloco(bloco).find((c) => c.id === colunaId);
    if (coluna) ordenarBlocoPor(bloco, coluna);
  };

  /**
   * Ocultas: ordem só de TELA, por bloco. Elas saíram da fila de trabalho, a
   * posição delas não decide nada, então nada se grava e nenhuma etapa é
   * marcada por isso.
   */
  const ordenarOcultas = (bloco: string, campo: string) =>
    setOrdemOcultas((o) => ({ ...o, [bloco]: alternarOrdem(o[bloco] ?? OCULTAS_SEM_ORDEM, campo) }));

  const linhasOcultas = (bloco: string, rows: DbAction[]): DbAction[] => {
    const ordem = ordemOcultas[bloco];
    const coluna = ordem ? colunasDoBloco(bloco).find((c) => c.id === ordem.campo) : undefined;
    if (!ordem || !coluna) return rows;
    return ordenarPorColuna(
      rows as unknown as AcaoOrdenavel[], coluna, ordem.asc ? 'asc' : 'desc',
    ) as unknown as DbAction[];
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

  // Ao lado da lixeira, na tabela e no cartão do celular. Linha sem texto não
  // tem o que duplicar. Fica desligado em todas enquanto uma cópia grava (ver
  // handleDuplicar).
  const botaoDuplicar = (acao: DbAction) =>
    podeCriarAcao && podeDuplicar(acao.what_to_do) ? (
      <BotaoDuplicarAcao pequeno disabled={duplicando !== null} onClick={() => handleDuplicar(acao)} />
    ) : null;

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
          {botaoDuplicar(acao)}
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
          {botaoDuplicar(acao)}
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

  const controlesDoBloco = (prog: string, rows: DbAction[], celular = false) => (
    <div className="flex items-center gap-2">
      {/* Etapa com ordem própria neste calendário: ela não acompanha mais a
          ordem do admin, e é daqui que se volta a ela. Só para quem pode
          ordenar (o banco recusaria os outros). */}
      {podeOrdenar && marcas.has(prog) && (
        <span className="inline-flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => voltarOrdemDoAdmin(prog)}
            disabled={voltandoEm === prog}
            title="Voltar à ordem do admin"
            aria-label="Voltar à ordem do admin"
            className="p-1 text-muted-foreground/70 transition-colors hover:text-foreground disabled:opacity-40"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
          <InfoDica compacto rotulo="Sobre a ordem desta etapa">
            Esta etapa foi ordenada neste calendário e não acompanha mais a ordem do admin.
          </InfoDica>
        </span>
      )}
      {/* No celular não há cabeçalho para clicar: o "Ordenar" faz o papel dele,
          com as mesmas colunas e a mesma gravação. */}
      {celular && podeOrdenar && rows.length > 1 && (
        <OrdenarPorMenu
          colunas={colunasDoBloco(prog).map((c) => ({ id: c.id, label: c.label }))}
          ordenacao={ordenacaoDoBloco(prog)}
          onOrdenar={(colunaId) => ordenarBlocoPeloId(prog, colunaId)}
        />
      )}
      {/* Ordenar pelo ícone é a porta que funciona no celular (arrastar não
          existe no toque) e para quem prefere escolher a posição a mirar. Só
          aparece se houver o que mover: no checklist do buffet sem ação
          própria, é tudo do método. */}
      {rows.length > 1 && rows.some(podeMover) && (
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
                          // vizinho não muda junto. Arrastar a coluna continua
                          // só do admin (`arrastarColuna.ativo`).
                          onOrdenar={podeOrdenar ? () => ordenarBlocoPor(prog, c) : undefined}
                          ordenacao={ordenacaoDoBloco(prog)?.colunaId === c.id ? ordenacaoDoBloco(prog)!.direcao : null}
                          className={`px-4 py-2.5 ${c.chave === 'dias' ? 'text-center w-28' : 'text-left'} ${larguraDaColuna(c)}`}
                          // Lixeira: só o admin, só nas colunas que ele criou.
                          onExcluir={isAdmin && !c.sistema ? () => setColunaAExcluir(c) : undefined}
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
                  {controlesDoBloco(prog, rows, true)}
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
                          {/* Ocultas: o cabeçalho ordena só a TELA (para achar
                              uma ação), sem arrastar e sem gravar. */}
                          {colunasDoBloco(prog).map((c) => (
                            <ThOrd
                              key={c.id}
                              campo={c.id}
                              label={c.label}
                              ordem={ordemOcultas[prog] ?? OCULTAS_SEM_ORDEM}
                              onOrdenar={(campo) => ordenarOcultas(prog, campo)}
                              cls={`${c.chave === 'dias' ? 'text-center w-28' : 'text-left'} ${larguraDaColuna(c)}`}
                            />
                          ))}
                          <th className="px-4 py-2.5 w-24">Visível</th>
                        </tr>
                      </thead>
                      <tbody>
                        {linhasOcultas(prog, rows).map((acao) => renderActionRow(acao, true))}
                      </tbody>
                    </table>
                  </div>
                ))}
              </div>

              {/* Mobile */}
              <div className="md:hidden space-y-4">
                {Object.entries(hiddenGrouped).map(([prog, rows]) => (
                  <div key={prog} className="glass rounded-2xl overflow-hidden opacity-60 hover:opacity-100 transition-opacity">
                    {/* No celular não há cabeçalho: o mesmo "Ordenar" das
                        ativas, que aqui também só ordena a tela. */}
                    <div className="flex items-center justify-between gap-2 bg-muted/50 px-4 py-2 border-b border-border">
                      <h3 className="font-bold text-foreground text-sm">{prog}</h3>
                      <OrdenarPorMenu
                        colunas={colunasDoBloco(prog).map((c) => ({ id: c.id, label: c.label }))}
                        ordenacao={ordemOcultas[prog]?.campo
                          ? { colunaId: ordemOcultas[prog].campo, direcao: ordemOcultas[prog].asc ? 'asc' : 'desc' }
                          : null}
                        onOrdenar={(campo) => ordenarOcultas(prog, campo)}
                      />
                    </div>
                    <div className="divide-y divide-border/50">
                      {linhasOcultas(prog, rows).map((acao) => renderMobileAction(acao, true))}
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
        // Só as colunas que valem neste evento, pelo mesmo critério das tabelas
        // (colunasDoBloco): não as dos outros pacotes e eventos.
        noEvento={{
          escopo: 'campanha',
          nome: evento.name,
          contexto: {
            sugestaoId: evento.suggested_event_id ?? null,
            categoria: evento.event_category ?? null,
            subcategoria: evento.event_subcategory ?? null,
            eventoId: evento.id,
          },
        }}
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
        // Mesmo cuidado da dica das ações: quem publica é o calendário do
        // admin, não o papel de admin (atendendo um buffet, vale só para ele).
        dica={publicando
          ? 'Decide em que posição cada etapa aparece no evento. A ordem vale para o mesmo evento no calendário de todos os buffets.'
          : 'Decide em que posição cada etapa aparece no evento. Vale só para este buffet.'}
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
        // `publicando`, e não `isAdmin`: o admin atendendo um buffet ordena só
        // aquele calendário (e marca a etapa). Dizer a ele que a ordem desce
        // para todos era prometer o que o banco não faz.
        dica={publicando
          ? 'Decide em que posição cada ação aparece neste bloco. A ordem desce para o mesmo evento no calendário dos buffets que não ordenaram esta etapa.'
          : isAdmin
            ? 'Decide em que posição cada ação aparece neste bloco. Vale só para este buffet e a etapa deixa de acompanhar a ordem do admin.'
            : 'Você reposiciona as ações que criou, inclusive entre as ações do método, que ficam travadas aqui. Ao salvar, a etapa deixa de acompanhar a ordem do admin.'}
        itens={(ordenarAcoesDe ? grouped[ordenarAcoesDe] ?? [] : []).map((a) => ({
          id: a.id,
          rotulo: a.what_to_do,
          detalhe: a.delivery_date
            ? `Entrega ${format(parseISO(a.delivery_date), 'dd/MM/yyyy')}`
            : 'Sem data de entrega',
          fixo: !podeMover(a),
          // Uma a uma ela não se move aqui; ordenar a etapa por uma coluna
          // (cabeçalho ou "Ordenar" no celular) leva ela junto.
          motivoFixo: 'Ação do método: para mudar a posição dela, ordene a etapa por uma coluna',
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

      <ExcluirColunaDialog coluna={colunaAExcluir} onFechar={() => setColunaAExcluir(null)} />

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
