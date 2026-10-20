// Agenda comercial: o que a equipe de vendas tem para fazer, e quando.
//
// Cinco visões da mesma tabela (public.crm_compromisso):
//   Hoje           pensada para o celular: atrasados, o dia pela hora e os pedidos
//   Semana         a grade de sete dias, com os eventos da Operação em cinza
//   Mês            o mês inteiro na altura da tela, com "+N" no dia que não cabe
//   Pedidos da IA  o que o agente marcou pelo WhatsApp e espera a equipe confirmar
//   Lista          tudo num período, com busca e filtros
//
// O filtro de responsável vale para as cinco. "Meus" é o padrão: quem abre a
// agenda no celular quer o próprio dia, e não o do time inteiro.
//
// A degustação coletiva (public.crm_degustacao) é um evento com vagas, e cada
// cliente entra nela com o compromisso dele. No Hoje, na Semana e no Mês ela é
// uma linha só, que abre o painel da degustação; nos pedidos e na Lista os
// clientes seguem um por um, porque confirmar e dar baixa é de cada um.
//
// Horário sempre pelo fuso de Brasília (partesDeBrasilia e instanteDeBrasilia):
// quem abre de outro fuso tem de ver o mesmo horário que o buffet combinou.
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  AlarmClock, Bot, CalendarCheck, CalendarClock, CalendarDays, CalendarPlus, ChevronDown, ChevronRight, CircleDot, ListFilter,
  MoreVertical, Pencil, Plus, SearchX, Smartphone, Tag, UserRound,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Vazio } from '@/components/crm/Campos';
import FiltroDropdown, { type OpcaoFiltro } from '@/components/FiltroDropdown';
import PessoaPicker from '@/components/crm/PessoaPicker';
import { useMembership } from '@/hooks/use-membership';
import FiltroPeriodo, { type Periodo } from '@/components/FiltroPeriodo';
import CampoBusca from '@/components/CampoBusca';
import InfoDica from '@/components/InfoDica';
import ThOrd, { BotaoOrdemPadrao, compararPor, type Ordem } from '@/components/ThOrd';
import OrdenarPorMenu from '@/components/OrdenarPorMenu';
import ConfirmDialog from '@/components/ConfirmDialog';
import CompromissoForm from '@/components/crm/CompromissoForm';
import BaixaRapida from '@/components/crm/BaixaRapida';
import SemanaDaAgenda from '@/components/crm/SemanaDaAgenda';
import MesDaAgenda from '@/components/crm/MesDaAgenda';
import BarraDaAgenda, { SeletorDeVisao, type VisaoDaAgenda } from '@/components/crm/BarraDaAgenda';
import { diasDoModo, type ModoDaAgenda } from '@/lib/agenda-calendario';
import LigarCelularDialog from '@/components/crm/LigarCelularDialog';
import DegustacaoPainel from '@/components/crm/DegustacaoPainel';
import NovaDegustacaoDialog from '@/components/crm/NovaDegustacaoDialog';
import DisponibilidadeDialog from '@/components/crm/DisponibilidadeDialog';
import { useDisponibilidades } from '@/hooks/use-disponibilidade';
import type { PeriodoLivre } from '@/lib/disponibilidade';
import {
  useCompromissos, useCompromissosPendentes, useDegustacoes, useEventosOperacao, useMeuUsuarioId, useNomesUsuarios,
  useUsuarios,
} from '@/hooks/use-crm';
import { useEscopo } from '@/contexts/CrmEscopoContext';
import { useSetCrmFiltros } from '@/contexts/CrmFiltrosContext';
import { useEstadoPersistente } from '@/hooks/use-estado-persistente';
import { useOrdemTabela } from '@/hooks/use-ordem-tabela';
import { mudarStatusCompromisso, salvarCompromisso } from '@/lib/crm-store';
import {
  MEIOS_COMPROMISSO, STATUS_COMPROMISSO, TIPOS_COMPROMISSO,
  agruparDoDia, comQuem, degustacaoEhDaPessoa, degustacaoLotada, diaFalado, ehDaColetiva, ehDaPessoa, hojeEmBrasilia,
  horaFalada, horasDesde, instanteDeBrasilia, itensDaAgenda, movimentoAoConfirmar, partesDeBrasilia,
  pendentesDaDegustacao, primeiroDoMes, primeiroNome, rotuloMeio, segundaDaSemana, semanasDoMes, somarDias,
  tipoDoCompromisso, vagasCurtas, vagasFaladas,
  type Compromisso, type Degustacao, type ItemDaAgenda,
} from '@/lib/agenda';
import { rotuloDaEtapa } from '@/lib/crm';
import { combinaAlgum } from '@/lib/texto';
import { cn } from '@/lib/utils';
import { invalidarDaAgenda } from '@/lib/agenda-cache';

type Visao = 'hoje' | 'semana' | 'mes' | 'pedidos' | 'lista';

/** Valor do filtro de responsável que quer dizer "os meus". Lista vazia = todos. */
const MEUS = 'meus';

/** Acima disto o pedido da IA fica vermelho: o cliente está esperando resposta. */
const HORAS_ALERTA_PEDIDO = 2;

// O Hoje junta os clientes das coletivas dos atrasados e de hoje. A busca das
// degustações cobre esse tanto para trás (atrasado mais velho que isto fica
// com os clientes soltos, como antes) e para a frente, onde caem os pedidos.
const DIAS_PARA_TRAS = 60;
const DIAS_PARA_FRENTE = 180;

/** Lista vazia constante: array novo a cada render faria os useMemo girarem. */
const SEM_DEGUSTACAO: Degustacao[] = [];

// ── Regras da tela (puras, fora do componente) ────────────────────────────

/**
 * O compromisso passa no filtro de responsável?
 *
 * Pedido sem responsável entra em "Meus": até alguém assumir ele é de todo
 * mundo, e escondê-lo de cada vendedor era garantir que ninguém confirmasse.
 * Vale o mesmo para o responsável que não tem login (as próximas ações antigas
 * de quem não entra no sistema): ninguém veria o compromisso dele.
 */
function passaNoFiltro(
  c: Compromisso, filtro: string[], eu: string | null, semLogin: ReadonlySet<string> = new Set(),
): boolean {
  const alvo = filtro[0];
  if (!alvo) return true;
  if (alvo === MEUS) {
    if (c.status === 'solicitado' && !c.responsavel_usuario_id) return true;
    if (c.responsavel_usuario_id && semLogin.has(c.responsavel_usuario_id)) return true;
    return ehDaPessoa(c, eu);
  }
  return ehDaPessoa(c, alvo);
}

/**
 * A degustação passa no filtro de responsável? Passa quando é da pessoa
 * (responsável ou participante) e quando algum cliente dela passa: quem
 * acompanha um cliente precisa ver a coletiva em que ele está. Em "Meus", o
 * responsável sem login entra como no compromisso: ninguém veria a degustação.
 */
function degustacaoPassaNoFiltro(
  d: Degustacao, filtro: string[], eu: string | null, semLogin: ReadonlySet<string>,
  comClienteQuePassa: ReadonlySet<string>,
): boolean {
  const alvo = filtro[0];
  if (!alvo || comClienteQuePassa.has(d.id)) return true;
  if (alvo === MEUS) {
    if (d.responsavel_usuario_id && semLogin.has(d.responsavel_usuario_id)) return true;
    return degustacaoEhDaPessoa(d, eu);
  }
  return degustacaoEhDaPessoa(d, alvo);
}

/** As duas listas da agenda depois do filtro de responsável. */
interface AgendaFiltrada { compromissos: Compromisso[]; degustacoes: Degustacao[] }

/**
 * O filtro de responsável nas duas listas de uma vez. A coletiva que passa
 * leva TODOS os clientes dela: o bloco é um só, e com metade dos clientes ele
 * diria uma coisa e o painel outra. Sem filtro, as listas voltam como vieram.
 */
function filtrarAgenda(
  compromissos: Compromisso[], degustacoes: Degustacao[], filtro: string[], eu: string | null,
  semLogin: ReadonlySet<string>,
): AgendaFiltrada {
  if (!filtro[0]) return { compromissos, degustacoes };
  const passa = (c: Compromisso) => passaNoFiltro(c, filtro, eu, semLogin);
  const comClienteQuePassa = new Set(
    compromissos.filter((c) => !!c.degustacao_id && passa(c)).map((c) => c.degustacao_id as string),
  );
  const visiveis = degustacoes.filter((d) => degustacaoPassaNoFiltro(d, filtro, eu, semLogin, comClienteQuePassa));
  const ids = new Set(visiveis.map((d) => d.id));
  return {
    compromissos: compromissos.filter((c) => passa(c) || (ehDaColetiva(c) && ids.has(c.degustacao_id as string))),
    degustacoes: visiveis,
  };
}

/** Quantos itens a agenda mostra: a coletiva conta um, por mais clientes que tenha. */
const quantosItens = (a: AgendaFiltrada) => itensDaAgenda(a.compromissos, a.degustacoes).length;

/** O Hoje com a coletiva numa linha só. Os pedidos seguem por cliente. */
interface DiaDeHoje { atrasados: ItemDaAgenda[]; hoje: ItemDaAgenda[]; pedidos: Compromisso[] }

/**
 * Junta os clientes de cada coletiva numa linha. Nos atrasados, a coletiva
 * entra só com os clientes que esperam baixa. No dia de hoje, entra também a
 * coletiva sem cliente confirmado, enquanto não acabou (ela já ocupa o horário
 * de quem conduz) ou enquanto alguém dela espera baixa ou confirmação. A que
 * acabou com todos já com baixa sai, como o compromisso realizado. Os pedidos
 * ficam um por um: confirmar é de cada cliente.
 */
function juntarColetivas(
  g: ReturnType<typeof agruparDoDia>, degustacoes: Degustacao[], hoje: string, agora: Date,
): DiaDeHoje {
  const deHoje = degustacoes.filter((d) => partesDeBrasilia(d.inicio).data === hoje);
  return {
    atrasados: itensDaAgenda(g.atrasados, degustacoes)
      .filter((i) => i.tipo === 'compromisso' || i.clientes.length > 0),
    hoje: itensDaAgenda(g.hoje, deHoje).filter((i) => i.tipo === 'compromisso' || i.clientes.length > 0
      || pendentesDaDegustacao(i.degustacao) > 0 || new Date(i.degustacao.fim).getTime() > agora.getTime()),
    pedidos: g.pedidos,
  };
}

const totalDoDia = (g: DiaDeHoje) => g.atrasados.length + g.hoje.length + g.pedidos.length;

/** A pessoa está no compromisso só como participante (outro é o responsável). */
const soParticipa = (c: Compromisso, eu: string | null) =>
  !!eu && c.responsavel_usuario_id !== eu && (c.participantes_usuario_ids ?? []).includes(eu);

/** "Follow up 2" em vez de só "Follow up" quando a sequência existe. */
function nomeDoTipo(c: Pick<Compromisso, 'tipo' | 'follow_up_seq'>): string {
  if (c.tipo === 'follow_up' && c.follow_up_seq) {
    return c.follow_up_seq === 'final' ? 'Follow up final' : `Follow up ${c.follow_up_seq}`;
  }
  return tipoDoCompromisso(c.tipo)?.label ?? '';
}

const comQuemOuMotivo = (c: Compromisso) => comQuem(c) || c.motivo || 'Sem cliente';

const maiuscula = (s: string) => (s ? s[0].toLocaleUpperCase('pt-BR') + s.slice(1) : s);

/** "sex 02/10 10h", "amanhã 9h30". */
function quandoFalado(iso: string, hoje: string): string {
  const { data, hora } = partesDeBrasilia(iso);
  return `${diaFalado(data, hoje)} ${horaFalada(hora)}`;
}

/** O cronômetro do pedido: "25 min", "2h10", "3 dias". */
function tempoEsperando(horas: number): string {
  const minutos = Math.floor(horas * 60);
  if (minutos < 60) return `${minutos} min`;
  if (horas < 24) {
    const h = Math.floor(horas);
    const m = minutos - h * 60;
    return m ? `${h}h${String(m).padStart(2, '0')}` : `${h}h`;
  }
  const dias = Math.floor(horas / 24);
  return dias === 1 ? '1 dia' : `${dias} dias`;
}

/** Relógio da tela: vira o dia sozinho à meia-noite e mantém o cronômetro andando. */
function useAgora(intervaloMs = 60_000) {
  const [agora, setAgora] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setAgora(new Date()), intervaloMs);
    return () => clearInterval(t);
  }, [intervaloMs]);
  return agora;
}

const OPCOES_STATUS: OpcaoFiltro[] = STATUS_COMPROMISSO.map((s) => ({ value: s.value, label: s.label }));
const OPCOES_TIPO: OpcaoFiltro[] = TIPOS_COMPROMISSO.map((t) => ({ value: t.value, label: t.label }));
const OPCOES_MEIO: OpcaoFiltro[] = MEIOS_COMPROMISSO.map((m) => ({ value: m.value, label: m.label }));

// ── A página ──────────────────────────────────────────────────────────────

export default function AgendaPage() {
  const qc = useQueryClient();
  const { podeEditar, empresaAlvo, ehMeu, nomeDoBuffet, isAdmin } = useEscopo();
  // Quem administra o buffet (o dono, o admin da equipe e o admin da Regra 3)
  // escolhe a pessoa no cabeçalho, como o buffet (pedido da dona, 19/10/2026);
  // os outros da equipe seguem com o filtro na barra da tela.
  const membro = useMembership();
  const administra = isAdmin || (!membro.loading && (!membro.isMember || membro.isTeamAdmin));
  const agora = useAgora();
  const hoje = hojeEmBrasilia(agora);

  const [visao, setVisao] = useEstadoPersistente<Visao>('crm.agenda.visao', 'semana');
  const [responsavelEscolhido, setResponsavel] = useEstadoPersistente<string[]>('crm.agenda.responsavel', [MEUS]);
  // O admin olhando outro buffet (ou todos) não é da equipe: "Meus" não teria
  // nada e esconderia o que a equipe marcou. Para ele vale "Todos".
  const meusNaoVale = isAdmin && !ehMeu;
  const responsavel = useMemo(
    () => (meusNaoVale && responsavelEscolhido[0] === MEUS ? [] : responsavelEscolhido),
    [meusNaoVale, responsavelEscolhido],
  );
  // Quem chega pelo aviso do funil ("Ver na agenda") abre a Semana no dia marcado.
  const diaPedido = useMemo(() => {
    const d = new URLSearchParams(window.location.search).get('dia');
    return d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : null;
  }, []);
  // A grade no jeito do Teams (14/10/2026): um dia de referência e o modo
  // (Dia, Semana de trabalho, Semana, Mês). No celular começa no Dia.
  const [referencia, setReferencia] = useState(() => diaPedido ?? hojeEmBrasilia());
  const [modo, setModo] = useEstadoPersistente<ModoDaAgenda>(
    'crm.agenda.modo', typeof window !== 'undefined' && window.innerWidth < 768 ? 'dia' : 'semana_trabalho',
  );
  // A aba Mês virou um modo da grade: quem tinha ela guardada cai no Mês dela.
  useEffect(() => {
    if (visao !== 'mes') return;
    setModo('mes');
    setVisao('semana');
  }, [visao, setModo, setVisao]);
  useEffect(() => {
    if (!diaPedido) return;
    setVisao('semana');
    const url = new URL(window.location.href);
    url.searchParams.delete('dia');
    window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [diaPedido]);

  // Filtros da Lista. A busca não se guarda: é uma pergunta do momento.
  const [periodo, setPeriodo] = useEstadoPersistente<Periodo>(
    'crm.agenda.lista.periodo', { de: hoje, ate: somarDias(hoje, 30) },
  );
  const [status, setStatus] = useEstadoPersistente<string[]>('crm.agenda.lista.status', []);
  const [tipos, setTipos] = useEstadoPersistente<string[]>('crm.agenda.lista.tipos', []);
  const [meios, setMeios] = useEstadoPersistente<string[]>('crm.agenda.lista.meios', []);
  const [busca, setBusca] = useState('');

  // Diálogos.
  const [form, setForm] = useState<{
    aberto: boolean; compromisso: Compromisso | null; inicial?: Partial<Compromisso>;
    /** O buffet do compromisso novo, quando não é o do seletor (cliente posto numa degustação). */
    empresaId?: string | null;
  }>({ aberto: false, compromisso: null });
  const [baixa, setBaixa] = useState<Compromisso | null>(null);
  const [recusar, setRecusar] = useState<Compromisso | null>(null);
  const [ligar, setLigar] = useState(false);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [degustacaoAberta, setDegustacaoAberta] = useState<string | null>(null);
  const [novaDegustacao, setNovaDegustacao] = useState(false);

  const { data: pendentes, isLoading: carregandoPendentes, error: erroPendentes } = useCompromissosPendentes();
  const {
    data: degustacoesDoHoje, isLoading: carregandoDegustacoes, error: erroDegustacoes,
  } = useDegustacoes(
    instanteDeBrasilia(somarDias(hoje, -DIAS_PARA_TRAS), '00:00'),
    instanteDeBrasilia(somarDias(hoje, DIAS_PARA_FRENTE), '23:59'),
    { soAtivas: true },
  );
  const degustacoesAtivas = useMemo(
    () => (degustacoesDoHoje ?? SEM_DEGUSTACAO).filter((d) => d.status !== 'cancelada'),
    [degustacoesDoHoje],
  );
  const { data: eu = null, isLoading: carregandoEu } = useMeuUsuarioId();
  // Quem pode ser responsável: a equipe COM login do buffet em foco.
  const { data: usuarios } = useUsuarios();
  // Para exibir: todos os nomes do escopo da tela, com e sem login (o admin em
  // "Todos os buffets" vê os de todos).
  const { data: nomesDaEquipe } = useNomesUsuarios();
  const semLogin = useMemo(
    () => new Set((nomesDaEquipe ?? []).filter((u) => !u.tem_login).map((u) => u.id)),
    [nomesDaEquipe],
  );

  const nomeDoUsuario = useCallback(
    (id: string | null) => {
      if (!id) return '';
      const u = (nomesDaEquipe ?? []).find((x) => x.id === id);
      return u ? (u.tem_login ? u.nome : `${u.nome} (sem acesso)`) : '';
    },
    [nomesDaEquipe],
  );

  const opcoesResponsavel = useMemo<OpcaoFiltro[]>(
    () => [
      ...(meusNaoVale ? [] : [{ value: MEUS, label: 'Meus' }]),
      ...(nomesDaEquipe ?? []).map((u) => ({ value: u.id, label: u.tem_login ? u.nome : `${u.nome} (sem acesso)` })),
    ],
    [nomesDaEquipe, meusNaoVale],
  );
  // No seletor do cabeçalho o "(sem acesso)" vira a bolinha vermelha (19/10/2026).
  const pessoasDoSeletor = useMemo(
    () => [
      ...(meusNaoVale ? [] : [{ value: MEUS, label: 'Meus' }]),
      // Quem tem acesso vem primeiro (pedido da dona, 19/10/2026); dentro de cada grupo, a ordem de sempre.
      ...(nomesDaEquipe ?? [])
        .map((u) => ({ value: u.id, label: u.nome, acesso: !!u.tem_login }))
        .sort((x, y) => Number(y.acesso) - Number(x.acesso)),
    ],
    [nomesDaEquipe, meusNaoVale],
  );
  const ehDaEquipeComLogin = useCallback(
    (id: string | null) => !!id && (usuarios ?? []).some((u) => u.id === id),
    [usuarios],
  );

  // "Meus" espera saber quem sou eu: sem isso a tela piscaria vazia.
  const esperandoEu = responsavel[0] === MEUS && carregandoEu;

  const filtrados = useMemo(
    () => filtrarAgenda(pendentes ?? [], degustacoesAtivas, responsavel, eu, semLogin),
    [pendentes, degustacoesAtivas, responsavel, eu, semLogin],
  );
  const grupos = useMemo(
    () => juntarColetivas(agruparDoDia(filtrados.compromissos, agora), filtrados.degustacoes, hoje, agora),
    [filtrados, agora, hoje],
  );
  const semFiltro = useMemo(
    () => juntarColetivas(agruparDoDia(pendentes ?? [], agora), degustacoesAtivas, hoje, agora),
    [pendentes, degustacoesAtivas, agora, hoje],
  );

  /**
   * Quem o filtro ESCOLHERIA como responsável de um compromisso novo. Só vale
   * quem é da equipe com login do buffet em foco: o admin olhando outro buffet
   * não é, e o banco recusaria.
   */
  const candidato = responsavel[0] && responsavel[0] !== MEUS ? responsavel[0] : eu;
  const responsavelPadrao = ehDaEquipeComLogin(candidato) ? candidato : null;

  // Pedido da dona, 19/10/2026: cada pessoa tem a sua disponibilidade, e na
  // grade de UMA pessoa (ela mesma em "Meus", ou a escolhida) o que está fora
  // do horário livre dela fica trancado em cinza, como no Teams. Com a equipe
  // toda não há cinza: o livre de um é o ocupado do outro.
  const [disponibilidadeAberta, setDisponibilidadeAberta] = useState<{ usuarioId: string; nome: string | null } | null>(null);
  const pessoaMostrada = responsavel[0] === MEUS ? eu : responsavel[0] ?? null;
  const nomePuro = useCallback(
    (id: string | null) => (id ? (nomesDaEquipe ?? []).find((u) => u.id === id)?.nome ?? '' : ''),
    [nomesDaEquipe],
  );
  const { data: disponibilidades, isSuccess: disponibilidadesLidas } = useDisponibilidades(empresaAlvo);
  const horariosDaPessoa = useMemo<PeriodoLivre[] | null>(() => {
    if (!pessoaMostrada || !disponibilidadesLidas) return null;
    return (disponibilidades ?? []).find((d) => d.usuario_id === pessoaMostrada)?.horarios ?? [];
  }, [pessoaMostrada, disponibilidades, disponibilidadesLidas]);
  // A própria pessoa mexe na dela; quem administra o buffet, na de qualquer um.
  const podeMexerNaDisponibilidade = (id: string | null) => !!id && (id === eu || administra);
  const abrirDisponibilidade = (id: string | null) => {
    if (!id) return;
    setDisponibilidadeAberta({ usuarioId: id, nome: id === eu ? null : nomePuro(id) || null });
  };
  const pessoaEscolhidaPeloAdmin = administra && responsavel[0] && responsavel[0] !== MEUS && responsavel[0] !== eu
    ? responsavel[0] : null;

  // Confirmar degustação ou visita pode mover o negócio no funil e abrir a
  // operação da degustação.
  const atualizar = () => invalidarDaAgenda(qc);

  const novo = (inicial?: Partial<Compromisso>) => {
    if (!podeEditar || !empresaAlvo) return;
    setForm({
      aberto: true,
      compromisso: null,
      // Só manda o responsável quando há um: `undefined` num spread apagaria o
      // padrão que o próprio formulário escolhe.
      inicial: { ...(responsavelPadrao ? { responsavel_usuario_id: responsavelPadrao } : {}), ...inicial },
    });
  };
  const editar = (c: Compromisso) => setForm({ aberto: true, compromisso: c });

  /** Hoje: confirmado vai para a baixa; pedido (ou quem só vê) abre o compromisso. */
  const abrirNoDia = (c: Compromisso) => {
    if (podeEditar && c.status === 'confirmado') setBaixa(c);
    else editar(c);
  };

  /**
   * Semana, Mês e o cliente no painel da degustação: o que já passou e segue
   * confirmado pede baixa; o resto abre o compromisso.
   */
  const abrirNaSemana = (c: Compromisso) => {
    if (podeEditar && c.status === 'confirmado' && new Date(c.inicio).getTime() <= agora.getTime()) setBaixa(c);
    else editar(c);
  };

  const abrirDegustacao = (d: Degustacao) => setDegustacaoAberta(d.id);

  /**
   * Mais um cliente na degustação: o compromisso novo já vem nela, com o
   * horário, o meio e o responsável dela (o banco manda nesses campos de
   * qualquer jeito). O buffet é o da degustação, e não o do seletor: o admin
   * em "Todos os buffets" também põe cliente.
   */
  const porNaDegustacao = (d: Degustacao) => setForm({
    aberto: true,
    compromisso: null,
    empresaId: d.empresa_id,
    inicial: {
      tipo: 'degustacao_coletiva', degustacao_id: d.id, inicio: d.inicio, fim: d.fim, meio: d.meio,
      responsavel_usuario_id: d.responsavel_usuario_id,
    },
  });

  async function confirmar(c: Compromisso) {
    // Pedido sem responsável: quem confirma assume. Se quem confirma não é da
    // equipe deste buffet (o admin olhando outro), o formulário pede o nome;
    // confirmado sem responsável sumiria da agenda de todo mundo.
    if (!c.responsavel_usuario_id && !ehDaEquipeComLogin(eu)) {
      toast.info('Escolha quem fica responsável antes de confirmar');
      editar(c);
      return;
    }
    setOcupado(c.id);
    try {
      if (c.responsavel_usuario_id) {
        await mudarStatusCompromisso(c.id, 'confirmado');
      } else {
        await salvarCompromisso({ id: c.id, empresa_id: c.empresa_id, status: 'confirmado', responsavel_usuario_id: eu });
      }
      atualizar();
      const vai = movimentoAoConfirmar(c.tipo, c.lead?.etapa_funil);
      toast.success(
        'Compromisso confirmado',
        vai ? { description: `O negócio foi para ${rotuloDaEtapa(vai)}.` } : undefined,
      );
    } catch (e) {
      // A mensagem vem do banco em português (conflito de horário, por exemplo).
      toast.error('Não foi possível confirmar', { description: (e as Error).message });
    } finally {
      setOcupado(null);
    }
  }

  async function recusarPedido(c: Compromisso) {
    setOcupado(c.id);
    try {
      await mudarStatusCompromisso(c.id, 'cancelado');
      atualizar();
      toast.success('Pedido recusado');
    } catch (e) {
      toast.error('Não foi possível recusar', { description: (e as Error).message });
    } finally {
      setOcupado(null);
    }
  }

  // ── Cabeçalho: filtro de responsável, os da Lista e as ações ──

  const filtroResponsavel = (
    <FiltroDropdown
      opcoes={opcoesResponsavel}
      valores={responsavel}
      onChange={setResponsavel}
      rotuloTodos="Todos"
      icone={UserRound}
      title="Filtrar por responsável"
      className={visao === 'lista' ? 'w-full lg:w-[150px] lg:shrink-0' : 'w-full sm:w-[200px]'}
    />
  );

  const semBuffet = !empresaAlvo;
  // O buffet o seletor já troca; aqui só o filtro passa a ser a pessoa.
  const escolherMembro = useCallback((_empresa: string, usuarioId: string) => setResponsavel([usuarioId]), [setResponsavel]);

  useSetCrmFiltros(
    {
      // Fora da Lista o filtro é um só e cabe ao lado do seletor de buffet.
      compacto: visao !== 'lista',
      // O admin escolhe alguém da equipe no seletor de buffet: a agenda vai
      // para aquele buffet já filtrada pela pessoa.
      onMembro: escolherMembro,
      membroFiltrado: responsavel[0] && responsavel[0] !== MEUS ? responsavel[0] : null,
      filtros: visao === 'lista' ? (
        // Dois por linha no celular, com a busca sozinha embaixo. No computador,
        // tudo numa fileira só, a busca com o que sobra; se sobrar menos que o
        // mínimo dela (nome de buffet comprido no seletor), ela desce inteira,
        // em vez de passar por cima do seletor.
        <div className="grid w-full grid-cols-2 gap-2 lg:flex lg:flex-wrap lg:items-center">
          {!administra && filtroResponsavel}
          <FiltroPeriodo valor={periodo} onChange={setPeriodo} compacto={false} atalhos className="w-full lg:w-auto lg:shrink-0" />
          <FiltroDropdown
            multi tudoEhTodos icone={CircleDot}
            opcoes={OPCOES_STATUS} valores={status} onChange={setStatus}
            rotuloTodos="Status" rotuloOpcaoTodos="Todos os status" title="Filtrar por status"
            className="w-full lg:w-[124px] lg:shrink-0"
          />
          <FiltroDropdown
            multi tudoEhTodos icone={Tag}
            opcoes={OPCOES_TIPO} valores={tipos} onChange={setTipos}
            rotuloTodos="Tipo" rotuloOpcaoTodos="Todos os tipos" title="Filtrar por tipo"
            className="w-full lg:w-[124px] lg:shrink-0"
          />
          <FiltroDropdown
            multi tudoEhTodos icone={ListFilter}
            opcoes={OPCOES_MEIO} valores={meios} onChange={setMeios}
            rotuloTodos="Meio" rotuloOpcaoTodos="Todos os meios" title="Filtrar por meio"
            className="w-full lg:w-[124px] lg:shrink-0"
          />
          <CampoBusca
            value={busca}
            onChange={setBusca}
            placeholder="Buscar cliente ou negócio"
            title="Busca por cliente, negócio, motivo ou local"
            className="col-span-2 lg:min-w-[160px] lg:flex-1"
          />
        </div>
      ) : administra ? null : (
        <div className="flex min-w-0 items-center gap-2">{filtroResponsavel}</div>
      ),
      acao: (
        <>
          {administra && (
            <PessoaPicker
              opcoes={pessoasDoSeletor}
              valor={responsavel[0] ?? null}
              onChange={(v) => setResponsavel(v ? [v] : [])}
              titulo="Agenda de"
            />
          )}
          {/* Como o "Nova reunião ⌄" do Teams (14/10/2026): o botão de marcar e,
              colada nele, a setinha com o resto. Ligar ao celular não grava
              nada: aparece também para quem só vê, num botão de três pontos. A
              degustação coletiva nova, só para quem edita. */}
          {podeEditar && (
            // O title mora no span: botão desligado não recebe o mouse
            // (pointer-events-none), e a explicação sumiria junto.
            <span
              className="inline-flex shrink-0"
              title={semBuffet ? 'Escolha um buffet no seletor para marcar um compromisso' : undefined}
            >
              <Button
                className="h-11 shrink-0 rounded-r-none px-3 sm:px-4 lg:h-10"
                disabled={semBuffet}
                title={semBuffet ? undefined : 'Novo compromisso'}
                aria-label="Novo compromisso"
                onClick={() => novo()}
              >
                <Plus className="h-4 w-4" />
                <span className="hidden sm:inline">Novo compromisso</span>
              </Button>
            </span>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant={podeEditar ? 'default' : 'outline'}
                size="icon"
                className={cn(
                  'h-11 w-11 shrink-0 lg:h-10 lg:w-10',
                  podeEditar && '-ml-2 w-9 rounded-l-none border-l border-primary-foreground/30 lg:w-9',
                )}
                title="Mais opções"
                aria-label="Mais opções da agenda"
              >
                {podeEditar ? <ChevronDown className="h-4 w-4" /> : <MoreVertical className="h-4 w-4" />}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {podeEditar && (
                // O title fica no div: item desligado não recebe o mouse
                // (pointer-events-none), como o botão de Novo compromisso.
                <div title={semBuffet ? 'Escolha um buffet no seletor para marcar um compromisso' : undefined}>
                  <DropdownMenuItem disabled={semBuffet} onSelect={() => setNovaDegustacao(true)}>
                    <CalendarPlus className="mr-2 h-4 w-4" /> Nova degustação coletiva
                  </DropdownMenuItem>
                </div>
              )}
              <DropdownMenuItem onSelect={() => setLigar(true)}>
                <Smartphone className="mr-2 h-4 w-4" /> Ligar ao meu celular
              </DropdownMenuItem>
              {/* Os horários livres de cada um (19/10/2026): a pessoa ajusta a
                  dela; quem administra, também a de quem escolheu no cabeçalho. */}
              {eu && (
                <DropdownMenuItem onSelect={() => abrirDisponibilidade(eu)}>
                  <CalendarClock className="mr-2 h-4 w-4" /> Minha disponibilidade
                </DropdownMenuItem>
              )}
              {pessoaEscolhidaPeloAdmin && (
                <DropdownMenuItem onSelect={() => abrirDisponibilidade(pessoaEscolhidaPeloAdmin)}>
                  <CalendarClock className="mr-2 h-4 w-4" /> Disponibilidade de {primeiroNome(nomePuro(pessoaEscolhidaPeloAdmin)) || 'quem está escolhido'}
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </>
      ),
    },
    [visao, responsavel, opcoesResponsavel, periodo, status, tipos, meios, busca, podeEditar, empresaAlvo, responsavelPadrao, escolherMembro, administra, pessoasDoSeletor, eu, pessoaEscolhidaPeloAdmin, nomePuro],
  );

  const qtdPedidos = grupos.pedidos.length;
  // As abas saíram (pedido do dono, 14/10/2026): tudo se escolhe no seletor da
  // direita da barra, como no Teams. Os modos da grade levam para o
  // Calendário; Hoje, Pedidos da IA e Lista, para a lista de cada um.
  const naGrade = visao === 'semana' || visao === 'mes';
  const valorDoSeletor: VisaoDaAgenda = naGrade ? modo : visao;
  const escolherVisao = (v: VisaoDaAgenda) => {
    if (v === 'hoje' || v === 'pedidos' || v === 'lista') { setVisao(v); return; }
    setModo(v);
    setVisao('semana');
  };
  const seletor = <SeletorDeVisao valor={valorDoSeletor} onEscolher={escolherVisao} pedidos={qtdPedidos} />;
  const barra = (
    <BarraDaAgenda modo={modo} referencia={referencia} onModo={setModo} onReferencia={setReferencia} seletor={seletor} />
  );
  const verTodos = () => setResponsavel([]);
  const filtroLigado = responsavel.length > 0;

  let corpo: ReactNode;
  if (esperandoEu) {
    corpo = <Carregando />;
  } else if ((visao === 'semana' || visao === 'mes') && modo !== 'mes') {
    corpo = (
      <VisaoSemana
        barra={barra}
        dias={diasDoModo(modo, referencia)}
        onVerTodos={verTodos}
        filtro={responsavel}
        eu={eu}
        semLogin={semLogin}
        nomeDoUsuario={nomeDoUsuario}
        onAbrir={abrirNaSemana}
        onAbrirDegustacao={abrirDegustacao}
        onNovo={podeEditar && empresaAlvo
          ? (data, hora) => novo({ inicio: instanteDeBrasilia(data, hora) })
          : undefined}
        disponibilidade={pessoaMostrada && horariosDaPessoa?.length
          ? { nome: nomePuro(pessoaMostrada), horarios: horariosDaPessoa }
          : null}
        semHorarioLivre={!!pessoaMostrada && horariosDaPessoa !== null && horariosDaPessoa.length === 0}
        onDefinirHorario={podeMexerNaDisponibilidade(pessoaMostrada) ? () => abrirDisponibilidade(pessoaMostrada) : undefined}
      />
    );
  } else if (visao === 'semana' || visao === 'mes') {
    corpo = (
      <VisaoMes
        barra={barra}
        mes={primeiroDoMes(referencia)}
        onMudarMes={setReferencia}
        onVerTodos={verTodos}
        filtro={responsavel}
        eu={eu}
        semLogin={semLogin}
        nomeDoUsuario={nomeDoUsuario}
        onAbrir={abrirNaSemana}
        onAbrirDegustacao={abrirDegustacao}
        onNovo={podeEditar && empresaAlvo
          ? (data, hora) => novo({ inicio: instanteDeBrasilia(data, hora) })
          : undefined}
      />
    );
  } else if (visao === 'lista') {
    corpo = (
      <VisaoLista
        periodo={periodo}
        status={status}
        tipos={tipos}
        meios={meios}
        busca={busca}
        filtro={responsavel}
        eu={eu}
        semLogin={semLogin}
        hoje={hoje}
        nomeDoUsuario={nomeDoUsuario}
        buffet={ehMeu ? null : nomeDoBuffet}
        onAbrir={editar}
      />
    );
  } else if (carregandoPendentes || carregandoDegustacoes) {
    // Espera as degustações também: sem elas os clientes da coletiva
    // apareceriam soltos e logo se juntariam, com a tela pulando.
    corpo = <Carregando />;
  } else if (erroPendentes) {
    corpo = <Erro mensagem={(erroPendentes as Error).message} />;
  } else if (visao === 'pedidos') {
    const escondidos = semFiltro.pedidos.length - grupos.pedidos.length;
    corpo = (
      <VisaoPedidos
        pedidos={grupos.pedidos}
        escondidos={filtroLigado ? escondidos : 0}
        onVerTodos={verTodos}
        eu={eu}
        hoje={hoje}
        agora={agora}
        nomeDoUsuario={nomeDoUsuario}
        podeEditar={podeEditar}
        ocupado={ocupado}
        onConfirmar={confirmar}
        onSugerir={editar}
        onRecusar={setRecusar}
      />
    );
  } else {
    corpo = (
      <>
        <ErroDasDegustacoes erro={erroDegustacoes} />
        <VisaoHoje
          grupos={grupos}
          escondidos={filtroLigado ? totalDoDia(semFiltro) - totalDoDia(grupos) : 0}
          onVerTodos={verTodos}
          eu={eu}
          hoje={hoje}
          agora={agora}
          nomeDoUsuario={nomeDoUsuario}
          onAbrir={abrirNoDia}
          onAbrirDegustacao={abrirDegustacao}
          onEditar={podeEditar ? editar : undefined}
          onNovo={podeEditar && empresaAlvo ? () => novo() : undefined}
        />
      </>
    );
  }

  return (
    <div className="space-y-4">
      {/* Nas listas a faixa de cima fica só com o seletor, no mesmo lugar. */}
      {!naGrade && (
        <div className="flex min-h-[44px] items-center justify-end border-b border-border pb-1">{seletor}</div>
      )}

      {corpo}

      <CompromissoForm
        aberto={form.aberto}
        onFechar={() => setForm({ aberto: false, compromisso: null })}
        compromisso={form.compromisso}
        inicial={form.inicial}
        // Compromisso que já existe fica no buffet dele (admin em "Todos"); o
        // cliente posto numa degustação, no buffet da degustação.
        empresaId={form.compromisso?.empresa_id ?? form.empresaId ?? empresaAlvo}
      />

      {/* "Editar compromisso" fecha a baixa e abre o formulário com ele. */}
      <BaixaRapida
        compromisso={baixa}
        onFechar={() => setBaixa(null)}
        nomeDoUsuario={nomeDoUsuario}
        onEditar={(c) => { setBaixa(null); editar(c); }}
      />

      {/* O painel fica aberto por baixo do formulário e da baixa: depois de um
          cliente, a pessoa volta para ele e segue para o próximo. */}
      <DegustacaoPainel
        degustacaoId={degustacaoAberta}
        onFechar={() => setDegustacaoAberta(null)}
        nomeDoUsuario={nomeDoUsuario}
        onAbrirCliente={abrirNaSemana}
        onAdicionarCliente={podeEditar ? porNaDegustacao : undefined}
      />

      <NovaDegustacaoDialog
        aberto={novaDegustacao}
        onFechar={() => setNovaDegustacao(false)}
        empresaId={empresaAlvo}
        onSalva={(d) => {
          // A degustação nova aparece na Semana, no Mês e, a coletiva, em Operações.
          invalidarDaAgenda(qc);
          setNovaDegustacao(false);
          setDegustacaoAberta(d.id);
        }}
      />

      <LigarCelularDialog aberto={ligar} onFechar={() => setLigar(false)} />

      <DisponibilidadeDialog
        usuarioId={disponibilidadeAberta?.usuarioId ?? null}
        nome={disponibilidadeAberta?.nome}
        empresaId={empresaAlvo}
        onFechar={() => setDisponibilidadeAberta(null)}
      />

      <ConfirmDialog
        open={!!recusar}
        onOpenChange={(v) => !v && setRecusar(null)}
        title="Recusar este pedido?"
        description={`O pedido de ${recusar ? comQuemOuMotivo(recusar) : ''} sai da agenda e o horário fica livre.\n\nSe a IA já tinha combinado com o cliente, avise pelo WhatsApp.`}
        confirmLabel="Recusar"
        destrutiva
        onConfirm={() => { if (recusar) recusarPedido(recusar); }}
      />
    </div>
  );
}

// ── Hoje ──────────────────────────────────────────────────────────────────

function VisaoHoje({
  grupos, escondidos, onVerTodos, eu, hoje, agora, nomeDoUsuario, onAbrir, onAbrirDegustacao, onEditar, onNovo,
}: {
  grupos: DiaDeHoje;
  /** Quantos o filtro de responsável está escondendo. */
  escondidos: number;
  onVerTodos: () => void;
  eu: string | null;
  hoje: string;
  agora: Date;
  nomeDoUsuario: (id: string | null) => string;
  onAbrir: (c: Compromisso) => void;
  onAbrirDegustacao: (d: Degustacao) => void;
  onEditar?: (c: Compromisso) => void;
  onNovo?: () => void;
}) {
  const total = totalDoDia(grupos);

  if (!total) {
    return (
      <Vazio
        icone={CalendarCheck}
        titulo="Nada para hoje"
        descricao={escondidos
          ? `Nada neste filtro. O time tem ${escondidos} entre atrasados, de hoje e pedidos.`
          : 'Nenhum compromisso atrasado, marcado para hoje ou esperando confirmação.'}
        acao={escondidos ? (
          <Button variant="outline" onClick={onVerTodos}>Ver os de todos</Button>
        ) : onNovo ? (
          <Button onClick={onNovo}><Plus className="mr-1.5 h-4 w-4" /> Novo compromisso</Button>
        ) : null}
      />
    );
  }

  const linha = (c: Compromisso, extra: { mostrarDia?: boolean; cronometro?: boolean; editavel?: boolean }) => (
    <LinhaDoDia
      key={c.id}
      c={c}
      eu={eu}
      hoje={hoje}
      agora={agora}
      nomeDoUsuario={nomeDoUsuario}
      mostrarDia={extra.mostrarDia}
      cronometro={extra.cronometro}
      onAbrir={() => onAbrir(c)}
      onEditar={extra.editavel && onEditar ? () => onEditar(c) : undefined}
    />
  );

  /** O compromisso solto ou a coletiva inteira, numa linha. */
  const item = (i: ItemDaAgenda, atrasado: boolean) => (i.tipo === 'compromisso'
    ? linha(i.compromisso, { mostrarDia: atrasado, editavel: true })
    : (
      <LinhaDaDegustacao
        key={`deg-${i.degustacao.id}`}
        d={i.degustacao}
        clientes={i.clientes}
        atrasado={atrasado}
        eu={eu}
        hoje={hoje}
        nomeDoUsuario={nomeDoUsuario}
        onAbrir={() => onAbrirDegustacao(i.degustacao)}
      />
    ));

  return (
    <div className="space-y-4">
      {grupos.atrasados.length > 0 && (
        <Bloco
          titulo="Atrasados"
          quantos={grupos.atrasados.length}
          alerta
          dica="Confirmados de dias anteriores que ainda não tiveram baixa. Toque para dizer como foi e marcar o próximo passo."
        >
          {grupos.atrasados.map((i) => item(i, true))}
        </Bloco>
      )}

      <Bloco titulo="Hoje" quantos={grupos.hoje.length}>
        {grupos.hoje.length
          ? grupos.hoje.map((i) => item(i, false))
          : <li className="px-3 py-4 text-[13px] text-muted-foreground">Nada marcado para hoje.</li>}
      </Bloco>

      {grupos.pedidos.length > 0 && (
        <Bloco
          titulo="Pedidos esperando confirmação"
          quantos={grupos.pedidos.length}
          aviso
          dica="Horários que a IA combinou pelo WhatsApp. Toque para conferir, ajustar e confirmar."
        >
          {grupos.pedidos.map((c) => linha(c, { mostrarDia: true, cronometro: true }))}
        </Bloco>
      )}

      {escondidos > 0 && (
        <p className="text-center text-[12.5px] text-muted-foreground">
          O filtro está escondendo {escondidos} do time.{' '}
          <button type="button" onClick={onVerTodos} className="font-semibold text-primary hover:underline">
            Ver os de todos
          </button>
        </p>
      )}
    </div>
  );
}

function Bloco({
  titulo, quantos, dica, alerta = false, aviso = false, children,
}: {
  titulo: string;
  quantos: number;
  dica?: string;
  /** Vermelho: o que já passou da hora. */
  alerta?: boolean;
  /** Terracota: o que espera alguém fazer algo. */
  aviso?: boolean;
  children: ReactNode;
}) {
  return (
    <section
      aria-label={titulo}
      className={cn(
        'overflow-hidden rounded-xl border bg-background',
        alerta ? 'border-destructive/40' : aviso ? 'border-warning/40' : 'border-border',
      )}
    >
      <header
        className={cn(
          'flex items-center gap-2 border-b px-3 py-2',
          alerta ? 'border-destructive/25 bg-destructive/5 text-destructive'
            : aviso ? 'border-warning/25 bg-warning/5 text-warning'
              : 'border-border bg-muted/30 text-foreground',
        )}
      >
        {alerta && <AlarmClock className="h-4 w-4 shrink-0" />}
        {aviso && <Bot className="h-4 w-4 shrink-0" />}
        <h2 className="truncate text-[13px] font-semibold">{titulo}</h2>
        {dica && <InfoDica rotulo={`Sobre: ${titulo}`}>{dica}</InfoDica>}
        <span className="ml-auto shrink-0 rounded-full bg-background/80 px-2 text-[11.5px] font-semibold">{quantos}</span>
      </header>
      <ul className="divide-y divide-border">{children}</ul>
    </section>
  );
}

function LinhaDoDia({
  c, eu, hoje, agora, nomeDoUsuario, mostrarDia = false, cronometro = false, onAbrir, onEditar,
}: {
  c: Compromisso;
  eu: string | null;
  hoje: string;
  agora: Date;
  nomeDoUsuario: (id: string | null) => string;
  mostrarDia?: boolean;
  cronometro?: boolean;
  onAbrir: () => void;
  onEditar?: () => void;
}) {
  const { data, hora } = partesDeBrasilia(c.inicio);
  const tipo = tipoDoCompromisso(c.tipo);
  const responsavel = primeiroNome(nomeDoUsuario(c.responsavel_usuario_id));
  const etapa = c.lead ? rotuloDaEtapa(c.lead.etapa_funil) : null;
  const horas = cronometro ? horasDesde(c.criado_em, agora) : 0;

  return (
    <li className="flex items-stretch" data-compromisso={c.id}>
      <button
        type="button"
        onClick={onAbrir}
        className="flex min-h-[56px] min-w-0 flex-1 items-center gap-3 px-3 py-2.5 text-left transition-colors hover:bg-muted/40"
      >
        <div className="w-14 shrink-0">
          <p className="text-[15px] font-bold tabular-nums leading-tight text-foreground">{horaFalada(hora)}</p>
          {mostrarDia && (
            <p className={cn('text-[11px] leading-tight', data < hoje ? 'font-semibold text-destructive' : 'text-muted-foreground')}>
              {diaFalado(data, hoje)}
            </p>
          )}
        </div>
        <div className="min-w-0 flex-1">
          <p className="flex min-w-0 items-center gap-1.5 text-[12px] text-muted-foreground">
            <span className={cn('h-2 w-2 shrink-0 rounded-full', tipo?.cor ?? 'bg-muted-foreground/45')} />
            <span className="truncate">{nomeDoTipo(c)} · {rotuloMeio(c.meio)}</span>
          </p>
          <p className="truncate text-[14px] font-semibold text-foreground">{comQuemOuMotivo(c)}</p>
          <p className="flex min-w-0 items-center gap-1.5 text-[11.5px] text-muted-foreground">
            <span className="truncate">{[etapa, responsavel || 'Sem responsável'].filter(Boolean).join(' · ')}</span>
            {soParticipa(c, eu) && <SeloParticipante />}
            {cronometro && (
              <span
                className={cn('shrink-0 text-[10.5px] font-semibold', horas > HORAS_ALERTA_PEDIDO ? 'text-destructive' : 'text-warning')}
                title="Tempo desde que o pedido chegou"
              >
                há {tempoEsperando(horas)}
              </span>
            )}
          </p>
        </div>
        <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground/60" />
      </button>
      {onEditar && (
        <button
          type="button"
          onClick={onEditar}
          title="Editar compromisso"
          aria-label="Editar compromisso"
          className="flex w-11 shrink-0 items-center justify-center border-l border-border text-muted-foreground transition-colors hover:bg-muted/40 hover:text-foreground"
        >
          <Pencil className="h-4 w-4" />
        </button>
      )}
    </li>
  );
}

/**
 * A coletiva numa linha do Hoje ("14h · Degustação coletiva · 3 de 8 vagas").
 * Toque abre o painel, onde cada cliente tem a baixa dele. Nos atrasados, em
 * vez das vagas, quantos clientes ainda esperam baixa: é o que falta fazer.
 */
function LinhaDaDegustacao({
  d, clientes, atrasado, eu, hoje, nomeDoUsuario, onAbrir,
}: {
  d: Degustacao;
  clientes: Compromisso[];
  atrasado: boolean;
  eu: string | null;
  hoje: string;
  nomeDoUsuario: (id: string | null) => string;
  onAbrir: () => void;
}) {
  const { data, hora } = partesDeBrasilia(d.inicio);
  const tipo = tipoDoCompromisso(d.tipo);
  const responsavel = primeiroNome(nomeDoUsuario(d.responsavel_usuario_id));
  const participa = !!eu && d.responsavel_usuario_id !== eu && (d.participantes_usuario_ids ?? []).includes(eu);
  const lotada = degustacaoLotada(d);
  const principal = atrasado
    ? `${clientes.length} ${clientes.length === 1 ? 'cliente espera' : 'clientes esperam'} baixa`
    : vagasFaladas(d);

  return (
    <li className="flex items-stretch" data-degustacao={d.id}>
      <button
        type="button"
        onClick={onAbrir}
        className="flex min-h-[56px] min-w-0 flex-1 items-center gap-3 px-3 py-2.5 text-left transition-colors hover:bg-muted/40"
      >
        <div className="w-14 shrink-0">
          <p className="text-[15px] font-bold tabular-nums leading-tight text-foreground">{horaFalada(hora)}</p>
          {atrasado && (
            <p className={cn('text-[11px] leading-tight', data < hoje ? 'font-semibold text-destructive' : 'text-muted-foreground')}>
              {diaFalado(data, hoje)}
            </p>
          )}
        </div>
        <div className="min-w-0 flex-1">
          <p className="flex min-w-0 items-center gap-1.5 text-[12px] text-muted-foreground">
            <span className={cn('h-2 w-2 shrink-0 rounded-full', tipo?.cor ?? 'bg-primary/55')} />
            <span className="truncate">{tipo?.label} · {rotuloMeio(d.meio)}</span>
          </p>
          <p className="flex min-w-0 items-center gap-1.5">
            <span className="truncate text-[14px] font-semibold text-foreground">{principal}</span>
            {!atrasado && lotada && (
              <span className="shrink-0 rounded-full bg-warning/10 px-1.5 py-px text-[10.5px] font-semibold text-warning">
                Lotada
              </span>
            )}
            {!atrasado && d.pedidos > 0 && (
              <span className="shrink-0 rounded-full bg-warning/10 px-1.5 py-px text-[10.5px] font-semibold text-warning">
                {d.pedidos} a confirmar
              </span>
            )}
          </p>
          <p className="flex min-w-0 items-center gap-1.5 text-[11.5px] text-muted-foreground">
            <span className="truncate">{[d.local, responsavel || 'Sem responsável'].filter(Boolean).join(' · ')}</span>
            {participa && <SeloParticipante />}
          </p>
        </div>
        <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground/60" />
      </button>
    </li>
  );
}

// ── Semana ────────────────────────────────────────────────────────────────

/**
 * O período da Semana e do Mês, sem o que foi cancelado, e depois do filtro
 * de responsável. `escondidos` conta itens da agenda: a coletiva escondida
 * conta um, como ela apareceria.
 */
function useAgendaDoPeriodo(
  de: string, ate: string, filtro: string[], eu: string | null, semLogin: ReadonlySet<string>,
) {
  const { data: compromissos, isLoading, error } = useCompromissos(
    instanteDeBrasilia(de, '00:00'), instanteDeBrasilia(ate, '23:59'),
  );
  const {
    data: degustacoes, isLoading: carregandoDegustacoes, error: erroDegustacoes,
  } = useDegustacoes(instanteDeBrasilia(de, '00:00'), instanteDeBrasilia(ate, '23:59'), { soAtivas: true });

  // Cancelado não ocupa horário: na grade ele só atrapalharia a leitura. Vale
  // para a degustação cancelada também (o banco já cancela os clientes dela).
  const ativos = useMemo<AgendaFiltrada>(() => ({
    compromissos: (compromissos ?? []).filter((c) => c.status !== 'cancelado'),
    degustacoes: (degustacoes ?? SEM_DEGUSTACAO).filter((d) => d.status !== 'cancelada'),
  }), [compromissos, degustacoes]);
  const visiveis = useMemo(
    () => filtrarAgenda(ativos.compromissos, ativos.degustacoes, filtro, eu, semLogin),
    [ativos, filtro, eu, semLogin],
  );
  const escondidos = useMemo(() => quantosItens(ativos) - quantosItens(visiveis), [ativos, visiveis]);

  return {
    visiveis, escondidos,
    carregando: isLoading || carregandoDegustacoes,
    error: error as Error | null,
    erroDegustacoes: erroDegustacoes as Error | null,
  };
}

function VisaoSemana({
  barra, dias, onVerTodos, filtro, eu, semLogin, nomeDoUsuario, onAbrir, onAbrirDegustacao, onNovo,
  disponibilidade = null, semHorarioLivre = false, onDefinirHorario,
}: {
  /** A barra de cima (Hoje, setas, período e modo). */
  barra: ReactNode;
  /** As colunas da grade: um dia, cinco ou sete. */
  dias: string[];
  onVerTodos: () => void;
  filtro: string[];
  eu: string | null;
  semLogin: ReadonlySet<string>;
  nomeDoUsuario: (id: string | null) => string;
  onAbrir: (c: Compromisso) => void;
  onAbrirDegustacao: (d: Degustacao) => void;
  onNovo?: (data: string, hora: string) => void;
  /** Os horários livres da UMA pessoa mostrada: o resto da grade fica cinza. */
  disponibilidade?: { nome: string; horarios: PeriodoLivre[] } | null;
  /** A pessoa mostrada não salvou horário livre: a grade fica toda aberta, com o aviso. */
  semHorarioLivre?: boolean;
  /** Abre a disponibilidade da pessoa (só para quem pode mexer nela). */
  onDefinirHorario?: () => void;
}) {
  const de = dias[0];
  const ate = dias[dias.length - 1];
  const { visiveis, escondidos, carregando, error, erroDegustacoes } = useAgendaDoPeriodo(
    de, ate, filtro, eu, semLogin,
  );
  const { data: eventos } = useEventosOperacao(de, ate);

  // A grade fica de pé enquanto o período novo carrega: trocar de semana com um
  // carregando no lugar dela fazia a tela pular a cada clique.
  return (
    <div className="space-y-2">
      {barra}
      {error && <Erro mensagem={error.message} />}
      {carregando && <p className="text-[12px] text-muted-foreground">Carregando…</p>}
      <ErroDasDegustacoes erro={erroDegustacoes} />
      <AvisoDoFiltro escondidos={escondidos} onVerTodos={onVerTodos} />
      {semHorarioLivre && <SemHorarioLivre onDefinir={onDefinirHorario} />}
      <SemanaDaAgenda
        compromissos={visiveis.compromissos}
        degustacoes={visiveis.degustacoes}
        eventos={eventos ?? []}
        dias={dias}
        onAbrir={onAbrir}
        onAbrirDegustacao={onAbrirDegustacao}
        onNovo={onNovo}
        nomeDoUsuario={nomeDoUsuario}
        meuUsuarioId={eu}
        disponibilidade={disponibilidade}
      />
    </div>
  );
}

/**
 * A pessoa da grade não salvou horário livre: nada fica cinza, e o selo
 * avisa, com o atalho para definir (19/10/2026).
 */
function SemHorarioLivre({ onDefinir }: { onDefinir?: () => void }) {
  return (
    <p className="flex flex-wrap items-center gap-1.5 text-[12.5px]">
      <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 font-medium text-muted-foreground" data-testid="sem-horario-livre">
        <CalendarClock className="h-3.5 w-3.5" /> Sem horário livre definido
        <InfoDica compacto rotulo="Sobre o horário livre">
          Com os horários livres salvos, o que fica fora deles aparece trancado em cinza nesta grade. O agente
          sugere horário só dentro deles.
        </InfoDica>
      </span>
      {onDefinir && (
        <button type="button" onClick={onDefinir} className="font-semibold text-primary hover:underline">
          Definir horários livres
        </button>
      )}
    </p>
  );
}

// ── Mês ───────────────────────────────────────────────────────────────────

function VisaoMes({
  barra, mes, onMudarMes, onVerTodos, filtro, eu, semLogin, nomeDoUsuario, onAbrir, onAbrirDegustacao, onNovo,
}: {
  barra: ReactNode;
  mes: string;
  onMudarMes: (m: string) => void;
  onVerTodos: () => void;
  filtro: string[];
  eu: string | null;
  semLogin: ReadonlySet<string>;
  nomeDoUsuario: (id: string | null) => string;
  onAbrir: (c: Compromisso) => void;
  onAbrirDegustacao: (d: Degustacao) => void;
  onNovo?: (data: string, hora: string) => void;
}) {
  // A busca cobre a grade inteira, com os dias dos meses vizinhos que a completam.
  const semanas = useMemo(() => semanasDoMes(mes), [mes]);
  const de = semanas[0][0];
  const ate = semanas[semanas.length - 1][6];
  const { visiveis, escondidos, carregando, error, erroDegustacoes } = useAgendaDoPeriodo(de, ate, filtro, eu, semLogin);
  const { data: eventos } = useEventosOperacao(de, ate);

  // Como na Semana: a grade fica de pé enquanto o mês novo carrega. O aviso vai
  // dentro da navegação, para a grade não mudar de lugar (ela mede a altura).
  return (
    <div className="space-y-2">
      {barra}
      {error && <Erro mensagem={error.message} />}
      <ErroDasDegustacoes erro={erroDegustacoes} />
      <AvisoDoFiltro escondidos={escondidos} onVerTodos={onVerTodos} />
      <MesDaAgenda
        carregando={carregando}
        compromissos={visiveis.compromissos}
        degustacoes={visiveis.degustacoes}
        eventos={eventos ?? []}
        mes={mes}
        onMudarMes={onMudarMes}
        semNavegacao
        onAbrir={onAbrir}
        onAbrirDegustacao={onAbrirDegustacao}
        onNovo={onNovo}
        nomeDoUsuario={nomeDoUsuario}
        meuUsuarioId={eu}
      />
    </div>
  );
}

/** O filtro de responsável escondendo compromissos do time neste período. */
function AvisoDoFiltro({ escondidos, onVerTodos }: { escondidos: number; onVerTodos: () => void }) {
  if (escondidos <= 0) return null;
  return (
    <p className="text-[12.5px] text-muted-foreground">
      O filtro está escondendo {escondidos} {escondidos === 1 ? 'compromisso' : 'compromissos'} do time neste período.{' '}
      <button type="button" onClick={onVerTodos} className="font-semibold text-primary hover:underline">
        Ver os de todos
      </button>
    </p>
  );
}

// ── Pedidos da IA ─────────────────────────────────────────────────────────

function VisaoPedidos({
  pedidos, escondidos, onVerTodos, eu, hoje, agora, nomeDoUsuario, podeEditar, ocupado,
  onConfirmar, onSugerir, onRecusar,
}: {
  pedidos: Compromisso[];
  escondidos: number;
  onVerTodos: () => void;
  eu: string | null;
  hoje: string;
  agora: Date;
  nomeDoUsuario: (id: string | null) => string;
  podeEditar: boolean;
  ocupado: string | null;
  onConfirmar: (c: Compromisso) => void;
  onSugerir: (c: Compromisso) => void;
  onRecusar: (c: Compromisso) => void;
}) {
  if (!pedidos.length) {
    return (
      <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border px-6 py-14 text-center">
        <Bot className="mb-3 h-9 w-9 text-muted-foreground/50" />
        <p className="flex items-center gap-1.5 text-[15px] font-semibold text-foreground">
          Nenhum pedido esperando
          <InfoDica rotulo="Sobre os pedidos da IA">
            Os pedidos chegam quando o agente de WhatsApp ligar o agendamento. Cada horário que a IA combinar com o
            cliente cai aqui como pedido e só entra na agenda depois que alguém da equipe confirmar.
          </InfoDica>
        </p>
        {escondidos > 0 && (
          <Button variant="outline" className="mt-4" onClick={onVerTodos}>
            Ver os {escondidos} do time
          </Button>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <p className="flex items-center gap-1.5 text-[12.5px] text-muted-foreground">
        Do mais antigo para o mais novo
        <InfoDica rotulo="Sobre os pedidos da IA">
          O relógio conta desde que o pedido chegou e fica vermelho depois de {HORAS_ALERTA_PEDIDO} horas: o cliente
          está esperando a resposta. Confirmar põe o compromisso na agenda; degustação ou visita confirmada leva o
          negócio de Qualificado para Degustação ou visita.
        </InfoDica>
      </p>

      <ul className="space-y-2">
        {pedidos.map((c) => {
          const horas = horasDesde(c.criado_em, agora);
          const atrasado = horas > HORAS_ALERTA_PEDIDO;
          const tipo = tipoDoCompromisso(c.tipo);
          const responsavel = primeiroNome(nomeDoUsuario(c.responsavel_usuario_id));
          const trabalhando = ocupado === c.id;
          return (
            <li
              key={c.id}
              data-compromisso={c.id}
              className={cn('rounded-xl border bg-background p-3', atrasado ? 'border-destructive/40' : 'border-border')}
            >
              <div className="flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  <p className="flex min-w-0 items-center gap-1.5 text-[12px] text-muted-foreground">
                    <span className={cn('h-2 w-2 shrink-0 rounded-full', tipo?.cor ?? 'bg-muted-foreground/45')} />
                    <span className="truncate">{nomeDoTipo(c)} · {rotuloMeio(c.meio)}</span>
                  </p>
                  <p className="truncate text-[14.5px] font-semibold text-foreground">{comQuemOuMotivo(c)}</p>
                  <p className="text-[12.5px] text-foreground">
                    <CalendarDays className="mr-1 inline h-3.5 w-3.5 align-[-2px] text-muted-foreground" />
                    {maiuscula(quandoFalado(c.inicio, hoje))}
                  </p>
                  <p className="flex min-w-0 items-center gap-1.5 text-[11.5px] text-muted-foreground">
                    <span className="truncate">
                      {[c.lead ? rotuloDaEtapa(c.lead.etapa_funil) : null, responsavel || 'Sem responsável']
                        .filter(Boolean).join(' · ')}
                    </span>
                    {soParticipa(c, eu) && <SeloParticipante />}
                  </p>
                  {c.motivo && comQuem(c) && (
                    <p className="mt-1 line-clamp-2 text-[12px] text-muted-foreground">{c.motivo}</p>
                  )}
                </div>
                <span
                  className={cn(
                    'inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11.5px] font-semibold tabular-nums',
                    atrasado ? 'bg-destructive/10 text-destructive' : 'bg-warning/10 text-warning',
                  )}
                  title="Tempo desde que o pedido chegou"
                >
                  <AlarmClock className="h-3.5 w-3.5" />
                  {tempoEsperando(horas)}
                </span>
              </div>

              {podeEditar && (
                <div className="mt-3 grid grid-cols-2 gap-2 sm:flex sm:justify-end">
                  <Button
                    className="col-span-2 h-11 sm:order-last sm:h-9"
                    disabled={trabalhando}
                    onClick={() => onConfirmar(c)}
                  >
                    Confirmar
                  </Button>
                  <Button variant="outline" className="h-11 sm:h-9" disabled={trabalhando} onClick={() => onSugerir(c)}>
                    Sugerir outro horário
                  </Button>
                  <Button
                    variant="ghost"
                    className="h-11 text-destructive hover:text-destructive sm:h-9"
                    disabled={trabalhando}
                    onClick={() => onRecusar(c)}
                  >
                    Recusar
                  </Button>
                </div>
              )}
            </li>
          );
        })}
      </ul>

      {escondidos > 0 && (
        <p className="text-center text-[12.5px] text-muted-foreground">
          O filtro está escondendo {escondidos} do time.{' '}
          <button type="button" onClick={onVerTodos} className="font-semibold text-primary hover:underline">
            Ver os de todos
          </button>
        </p>
      )}
    </div>
  );
}

// ── Lista ─────────────────────────────────────────────────────────────────

type CampoDaLista = 'buffet' | 'quando' | 'tipo' | 'comQuem' | 'negocio' | 'responsavel' | 'status';

// A ordem da Lista mora no banco (crm.agenda-lista): a do usuário, senão a que
// o admin escolheu para todos, senão esta, a de antes (o banco já manda os
// compromissos pela hora).
const ORDEM_DA_LISTA: Ordem<CampoDaLista> = { campo: 'quando', asc: true };

/** As colunas da Lista, na ordem da tabela; o menu do celular oferece as mesmas. */
const COLUNAS_DA_LISTA: { id: CampoDaLista; label: string }[] = [
  { id: 'buffet', label: 'Buffet' },
  { id: 'quando', label: 'Quando' },
  { id: 'tipo', label: 'Tipo' },
  { id: 'comQuem', label: 'Com quem' },
  { id: 'negocio', label: 'Negócio' },
  { id: 'responsavel', label: 'Responsável' },
  { id: 'status', label: 'Status' },
];
const CAMPOS_DA_LISTA = COLUNAS_DA_LISTA.map((c) => c.id);
// Quem não vê a coluna "Buffet" não pode ficar preso à ordem do admin por ela.
const CAMPOS_SEM_BUFFET = CAMPOS_DA_LISTA.filter((c) => c !== 'buffet');

// O que o PRÓXIMO clique faz, para o título da coluna.
const DICAS_DA_LISTA: Record<CampoDaLista, [string, string]> = {
  buffet: ['A → Z', 'Z → A'],
  quando: ['mais cedo primeiro', 'mais tarde primeiro'],
  tipo: ['A → Z', 'Z → A'],
  comQuem: ['A → Z', 'Z → A'],
  negocio: ['A → Z', 'Z → A'],
  responsavel: ['A → Z', 'Z → A'],
  status: ['do solicitado ao cancelado', 'do cancelado ao solicitado'],
};

function VisaoLista({
  periodo, status, tipos, meios, busca, filtro, eu, semLogin, hoje, nomeDoUsuario, buffet, onAbrir,
}: {
  periodo: Periodo;
  status: string[];
  tipos: string[];
  meios: string[];
  busca: string;
  filtro: string[];
  eu: string | null;
  semLogin: ReadonlySet<string>;
  hoje: string;
  nomeDoUsuario: (id: string | null) => string;
  /** Nome do buffet de cada linha (admin fora do próprio buffet); null esconde. */
  buffet: ((empresaId: string) => string) | null;
  onAbrir: (c: Compromisso) => void;
}) {
  // Período vazio (Limpar) traz tudo.
  const de = periodo.de ? instanteDeBrasilia(periodo.de, '00:00') : null;
  const ate = periodo.de ? instanteDeBrasilia(periodo.ate || periodo.de, '23:59') : null;
  const { data, isLoading, error } = useCompromissos(de, ate);
  // As degustações do mesmo período, com as canceladas: a Lista mostra o
  // cliente cancelado também, e ele precisa dizer que a coletiva inteira caiu.
  const { data: degustacoes } = useDegustacoes(de, ate);

  /**
   * O tipo do cliente de coletiva na Lista ("Coletiva · 3 de 8"). As vagas são
   * as do bloco da Semana: quem já teve baixa continua na vaga, e a coletiva
   * que já passou não diz "0 de 8".
   */
  const tipoDaColetiva = useMemo(() => new Map((degustacoes ?? SEM_DEGUSTACAO).map((d) => [
    d.id,
    d.status === 'cancelada' ? 'Coletiva cancelada' : `Coletiva · ${vagasCurtas(d)}`,
  ])), [degustacoes]);
  const textoDoTipo = (c: Compromisso) => (ehDaColetiva(c) ? tipoDaColetiva.get(c.degustacao_id as string) : undefined);

  const { ordem, ordenar, personalizada, voltarAoPadrao } = useOrdemTabela<CampoDaLista>(
    'crm.agenda-lista', ORDEM_DA_LISTA, { validas: buffet ? CAMPOS_DA_LISTA : CAMPOS_SEM_BUFFET },
  );

  const lista = useMemo(() => {
    const filtrados = (data ?? []).filter((c) =>
      passaNoFiltro(c, filtro, eu, semLogin)
      && (!status.length || status.includes(c.status))
      && (!tipos.length || tipos.includes(c.tipo))
      && (!meios.length || meios.includes(c.meio))
      && combinaAlgum(
        [comQuem(c), c.lead?.titulo, c.motivo, c.local, nomeDoUsuario(c.responsavel_usuario_id), nomeDoTipo(c)],
        busca,
      ));

    // Vazio vai para o fim nos dois sentidos (compararPor): por isso "Sem
    // cliente", "Sem negócio" e "Sem responsável" entram aqui como nulo, e não
    // pelo texto que a tela mostra. O status segue o ciclo do compromisso.
    const valor: Record<CampoDaLista, (c: Compromisso) => string | number | null> = {
      buffet: (c) => buffet?.(c.empresa_id) || null,
      quando: (c) => Date.parse(c.inicio),
      tipo: (c) => (ehDaColetiva(c) ? tipoDaColetiva.get(c.degustacao_id as string) : undefined) ?? (nomeDoTipo(c) || null),
      comQuem: (c) => comQuem(c) || c.motivo || null,
      negocio: (c) => c.lead?.titulo || null,
      responsavel: (c) => nomeDoUsuario(c.responsavel_usuario_id) || null,
      status: (c) => STATUS_COMPROMISSO.findIndex((s) => s.value === c.status),
    };
    // Empate (mesmo tipo, mesmo responsável...): pela hora, que é a pergunta da agenda.
    const principal = compararPor(valor[ordem.campo], ordem.asc);
    const pelaHora = compararPor<Compromisso>((c) => Date.parse(c.inicio), true);
    return filtrados.sort((a, b) => principal(a, b) || pelaHora(a, b));
  }, [data, filtro, eu, semLogin, status, tipos, meios, busca, nomeDoUsuario, buffet, ordem.campo, ordem.asc, tipoDaColetiva]);

  if (error) return <Erro mensagem={(error as Error).message} />;
  if (isLoading && !data) return <Carregando />;

  if (!lista.length) {
    return (
      <Vazio
        icone={SearchX}
        titulo={data?.length ? 'Nenhum compromisso com esses filtros' : 'Nenhum compromisso no período'}
        descricao={data?.length
          ? 'Ajuste a busca, o responsável, o status, o tipo ou o meio lá em cima.'
          : 'Troque o período lá em cima para ver outras datas.'}
      />
    );
  }

  const ordProps = { ordem, dicas: DICAS_DA_LISTA, onOrdenar: ordenar };
  const colunas = buffet ? COLUNAS_DA_LISTA : COLUNAS_DA_LISTA.filter((c) => c.id !== 'buffet');

  return (
    <>
      {/* Computador: tabela, numa faixa que rola por conta própria se faltar largura. */}
      <div className="hidden overflow-x-auto rounded-xl border border-border md:block">
        <table className="w-full min-w-[760px] text-[13.5px]">
          <thead className="bg-muted/40 text-left text-[12px] uppercase tracking-wide text-muted-foreground">
            <tr>
              {colunas.map((c) => <ThOrd key={c.id} campo={c.id} label={c.label} {...ordProps} />)}
              {/* O "Voltar à ordem padrão" ganha uma coluna só enquanto houver o que voltar. */}
              {personalizada && (
                <th className="w-10 px-1 py-2.5">
                  <div className="flex justify-end">
                    <BotaoOrdemPadrao visivel onClick={voltarAoPadrao} className="-my-1.5" />
                  </div>
                </th>
              )}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {lista.map((c) => (
              <tr
                key={c.id}
                data-compromisso={c.id}
                onClick={() => onAbrir(c)}
                className={cn('cursor-pointer transition-colors hover:bg-muted/30', c.status === 'cancelado' && 'opacity-60')}
              >
                {buffet && (
                  <td className="whitespace-nowrap px-4 py-2.5 text-[12.5px] text-muted-foreground">{buffet(c.empresa_id)}</td>
                )}
                <td className="whitespace-nowrap px-4 py-2.5 font-medium text-foreground">
                  {maiuscula(quandoFalado(c.inicio, hoje))}
                </td>
                <td className="px-4 py-2.5 text-muted-foreground">
                  <span className="flex max-w-[180px]"><TipoComCor c={c} texto={textoDoTipo(c)} /></span>
                </td>
                <td className="px-4 py-2.5 font-medium text-foreground">
                  <span className="block max-w-[200px] truncate">{comQuemOuMotivo(c)}</span>
                </td>
                <td className="px-4 py-2.5">
                  {c.lead ? (
                    <>
                      <span className="block max-w-[220px] truncate text-foreground">{c.lead.titulo || 'Sem título'}</span>
                      <span className="block max-w-[220px] truncate text-[12px] text-muted-foreground">{rotuloDaEtapa(c.lead.etapa_funil)}</span>
                    </>
                  ) : <span className="text-muted-foreground">Sem negócio</span>}
                </td>
                <td className="whitespace-nowrap px-4 py-2.5 text-muted-foreground">
                  {nomeDoUsuario(c.responsavel_usuario_id) || 'Sem responsável'}
                  {soParticipa(c, eu) && <SeloParticipante className="ml-1.5" />}
                </td>
                <td className="px-4 py-2.5"><SeloStatus s={c.status} /></td>
                {personalizada && <td aria-hidden />}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Celular: os cartões não têm cabeçalho para clicar; o "Ordenar" faz
          o papel dele, com as mesmas colunas e a mesma ordem guardada. */}
      <div className="-mb-1 flex items-center justify-end gap-0.5 md:hidden">
        <BotaoOrdemPadrao visivel={personalizada} onClick={voltarAoPadrao} className="h-8 w-8" />
        <OrdenarPorMenu
          colunas={colunas}
          ordenacao={{ colunaId: ordem.campo, direcao: ordem.asc ? 'asc' : 'desc' }}
          onOrdenar={(id) => ordenar(id as CampoDaLista)}
        />
      </div>

      {/* Celular: cartões, um alvo de toque inteiro por compromisso. */}
      <ul className="space-y-2 md:hidden">
        {lista.map((c) => (
          <li key={c.id} data-compromisso={c.id}>
            <button
              type="button"
              onClick={() => onAbrir(c)}
              className={cn(
                'flex min-h-[44px] w-full flex-col gap-0.5 rounded-xl border border-border bg-background p-3 text-left',
                c.status === 'cancelado' && 'opacity-60',
              )}
            >
              {buffet && (
                <span className="truncate text-[10.5px] font-medium uppercase tracking-wide text-muted-foreground">
                  {buffet(c.empresa_id)}
                </span>
              )}
              <span className="flex w-full min-w-0 items-center justify-between gap-2">
                <span className="truncate text-[13px] font-semibold text-foreground">{maiuscula(quandoFalado(c.inicio, hoje))}</span>
                <SeloStatus s={c.status} />
              </span>
              <span className="flex w-full min-w-0 text-[12px] text-muted-foreground"><TipoComCor c={c} texto={textoDoTipo(c)} /></span>
              <span className="w-full truncate text-[14px] font-semibold text-foreground">{comQuemOuMotivo(c)}</span>
              <span className="w-full truncate text-[12px] text-muted-foreground">
                {[
                  c.lead ? `${c.lead.titulo || 'Sem título'} · ${rotuloDaEtapa(c.lead.etapa_funil)}` : null,
                  primeiroNome(nomeDoUsuario(c.responsavel_usuario_id)) || 'Sem responsável',
                ].filter(Boolean).join(' · ')}
              </span>
              {soParticipa(c, eu) && <SeloParticipante className="w-fit" />}
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}

// ── Pedaços comuns ────────────────────────────────────────────────────────

function SeloStatus({ s }: { s: string }) {
  const st = STATUS_COMPROMISSO.find((x) => x.value === s);
  return (
    <span className={cn('inline-flex shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-[11.5px] font-semibold', st?.cor)}>
      {st?.label}
    </span>
  );
}

function TipoComCor({ c, texto }: { c: Compromisso; /** No lugar do nome do tipo (a coletiva com as vagas). */ texto?: string }) {
  return (
    <span className="inline-flex min-w-0 max-w-full items-center gap-1.5">
      <span className={cn('h-2 w-2 shrink-0 rounded-full', tipoDoCompromisso(c.tipo)?.cor ?? 'bg-muted-foreground/45')} />
      <span className="truncate">{texto ?? nomeDoTipo(c)}</span>
    </span>
  );
}

/**
 * As degustações não vieram: a agenda segue com os compromissos (os clientes
 * da coletiva aparecem um por um) e avisa, em vez de sumir com tudo.
 */
function ErroDasDegustacoes({ erro }: { erro: Error | null | undefined }) {
  if (!erro) return null;
  return (
    <p className="rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-[13px] text-destructive">
      Não foi possível ler as degustações: {erro.message}
    </p>
  );
}

function SeloParticipante({ className }: { className?: string }) {
  return (
    <span className={cn('shrink-0 rounded-full bg-primary/10 px-1.5 py-px text-[10.5px] font-semibold text-primary', className)}>
      Participante
    </span>
  );
}

function Carregando() {
  return (
    <div className="flex min-h-[30vh] items-center justify-center">
      <div className="h-6 w-6 animate-spin rounded-full border-4 border-primary border-t-transparent" />
    </div>
  );
}

function Erro({ mensagem }: { mensagem: string }) {
  return (
    <p className="rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-[13px] text-destructive">
      Não foi possível abrir a agenda: {mensagem}
    </p>
  );
}
