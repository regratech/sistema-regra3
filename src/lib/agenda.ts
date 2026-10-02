// Agenda comercial: tipos, listas e as contas de data e hora.
//
// Tipo é o porquê do compromisso (degustação, reunião, follow up). Meio é o
// como (ligação, WhatsApp, e-mail, presencial). As mesmas listas estão nos
// checks da migração 20260927140000; o teste agenda-comercial.test.ts confere.
//
// Todo horário é montado e lido no fuso de Brasília (-03:00), como no resto do
// sistema, e nunca pelo fuso do navegador: quem abre de Manaus ou de Portugal
// tem de ver e gravar o mesmo horário que o buffet combinou.
import type { EtapaFunil } from './crm';

export type TipoCompromisso =
  | 'follow_up' | 'degustacao_individual' | 'degustacao_coletiva' | 'visita_espaco'
  | 'visita_tecnica' | 'reuniao' | 'entrega_amostra' | 'prospeccao_parceiro';
export type MeioCompromisso = 'ligacao' | 'whatsapp' | 'email' | 'presencial_buffet' | 'presencial_fora';
export type StatusCompromisso = 'solicitado' | 'confirmado' | 'realizado' | 'nao_compareceu' | 'cancelado';
export type OrigemCompromisso = 'ia' | 'equipe' | 'cadencia';
export type Classificacao = 'quente' | 'morno' | 'frio';
export type SequenciaFollowUp = '1' | '2' | 'final';

export interface Compromisso {
  id: string;
  empresa_id: string;
  inicio: string;
  fim: string;
  tipo: TipoCompromisso;
  meio: MeioCompromisso;
  motivo: string | null;
  local: string | null;
  lead_id: string | null;
  cliente_id: string | null;
  fornecedor_id: string | null;
  responsavel_usuario_id: string | null;
  participantes_usuario_ids: string[];
  pessoas_cliente: number | null;
  quem_decide: string | null;
  decisor_vem: boolean | null;
  restricoes: string[];
  cozinha_precisa: boolean;
  cozinha_o_que: string | null;
  cozinha_pessoas: number | null;
  /** O pacote de ações da degustação ("Degustação coletiva"), o banco preenche. */
  pacote: string | null;
  /**
   * A degustação em que o cliente está (crm_degustacao). Todo compromisso de
   * degustação tem uma; o resto, nunca. Na coletiva, horário, local e
   * responsável vêm dela.
   */
  degustacao_id: string | null;
  origem: OrigemCompromisso;
  status: StatusCompromisso;
  confirmado_em: string | null;
  confirmado_por: string | null;
  resultado: string | null;
  classificacao: Classificacao | null;
  baixa_em: string | null;
  baixa_por: string | null;
  anterior_id: string | null;
  proximo_id: string | null;
  follow_up_seq: SequenciaFollowUp | null;
  rascunho: string | null;
  sequencia: number;
  cancelado_em: string | null;
  criado_por: string | null;
  criado_em: string;
  atualizado_em: string;
  // Vêm junto na leitura, para a agenda dizer "com quem" sem outra consulta.
  cliente?: { nome: string } | null;
  fornecedor?: { nome: string } | null;
  lead?: { titulo: string | null; etapa_funil: EtapaFunil } | null;
}

export type TipoDegustacao = 'degustacao_individual' | 'degustacao_coletiva';

/**
 * Uma degustação (public.crm_degustacao, lida pela view
 * crm_degustacao_com_vagas). A coletiva nasce pela agenda, com vagas; a
 * individual nasce sozinha com o compromisso do cliente. Cada uma abre uma
 * operação em Operações (operacao_id).
 */
export interface Degustacao {
  id: string;
  empresa_id: string;
  tipo: TipoDegustacao;
  inicio: string;
  fim: string;
  meio: MeioCompromisso;
  local: string | null;
  responsavel_usuario_id: string | null;
  participantes_usuario_ids: string[];
  vagas: number;
  status: 'ativa' | 'cancelada';
  cancelado_em: string | null;
  observacoes: string | null;
  sequencia: number;
  operacao_id: string | null;
  criado_por: string | null;
  criado_em: string;
  atualizado_em: string;
  /**
   * Quem ocupa vaga: a confirmar, confirmado e quem já teve baixa nela (veio
   * ou faltou). É a conta do banco para lotar e a do "3 de 8" da agenda. Quem
   * ainda espera baixa é confirmados + pedidos (pendentesDaDegustacao).
   */
  inscritos: number;
  confirmados: number;
  /** Pedidos esperando confirmação (da IA, quase sempre). */
  pedidos: number;
}

/** O que se grava ao criar ou mudar uma degustação. */
export type DegustacaoGravavel = Pick<Degustacao, 'empresa_id'> & Partial<Pick<Degustacao,
  'tipo' | 'inicio' | 'fim' | 'meio' | 'local' | 'responsavel_usuario_id' | 'participantes_usuario_ids'
  | 'vagas' | 'status' | 'observacoes'>>;

/** O próximo compromisso de cada negócio (view crm_proximo_compromisso). */
export interface ProximoCompromisso {
  lead_id: string;
  id: string;
  empresa_id: string;
  inicio: string;
  fim: string;
  tipo: TipoCompromisso;
  meio: MeioCompromisso;
  status: StatusCompromisso;
  responsavel_usuario_id: string | null;
  follow_up_seq: SequenciaFollowUp | null;
}

/** Um evento da Operação no dia (só para a Semana mostrar em cinza). */
export interface EventoDaOperacao {
  id: string;
  empresa_id: string;
  nome: string;
  data: string;
  tipo_key: string | null;
  lead_id: string | null;
  hora_inicio: string | null;
}

/** O próximo passo que a baixa cria. */
export interface ProximaAcao {
  tipo: TipoCompromisso;
  meio: MeioCompromisso;
  inicio: string;
  fim?: string;
  motivo?: string | null;
  responsavel_usuario_id?: string | null;
  follow_up_seq?: SequenciaFollowUp | null;
}

// ── Listas ────────────────────────────────────────────────────────────────

// Cores da paleta R3 (pedido do dono, 28/09/2026), por família: degustação em
// dourado, visita em petróleo, reunião e amostra em terracota, prospecção em
// grafite e o follow up em cinza. A mais clara de cada par é a segunda do tipo.
export const TIPOS_COMPROMISSO: {
  value: TipoCompromisso; label: string; curto: string; cor: string;
  meioPadrao: MeioCompromisso; duracaoMin: number;
}[] = [
  { value: 'follow_up',             label: 'Follow up',             curto: 'Follow up',   cor: 'bg-muted-foreground/45', meioPadrao: 'whatsapp',          duracaoMin: 15 },
  { value: 'degustacao_individual', label: 'Degustação individual', curto: 'Degustação',  cor: 'bg-primary',        meioPadrao: 'presencial_buffet', duracaoMin: 120 },
  { value: 'degustacao_coletiva',   label: 'Degustação coletiva',   curto: 'Coletiva',    cor: 'bg-primary/55',     meioPadrao: 'presencial_buffet', duracaoMin: 120 },
  { value: 'visita_espaco',         label: 'Visita ao espaço',      curto: 'Visita',      cor: 'bg-petrol',         meioPadrao: 'presencial_buffet', duracaoMin: 60 },
  { value: 'visita_tecnica',        label: 'Visita técnica',        curto: 'Visita técnica', cor: 'bg-petrol/55',  meioPadrao: 'presencial_fora',   duracaoMin: 60 },
  { value: 'reuniao',               label: 'Reunião',               curto: 'Reunião',     cor: 'bg-terracota',      meioPadrao: 'presencial_buffet', duracaoMin: 60 },
  { value: 'entrega_amostra',       label: 'Entrega de amostra',    curto: 'Amostra',     cor: 'bg-terracota/55',  meioPadrao: 'presencial_fora',   duracaoMin: 30 },
  { value: 'prospeccao_parceiro',   label: 'Prospecção ou parceiro', curto: 'Prospecção', cor: 'bg-foreground/65',  meioPadrao: 'presencial_fora',   duracaoMin: 60 },
];

export const MEIOS_COMPROMISSO: { value: MeioCompromisso; label: string }[] = [
  { value: 'ligacao',           label: 'Ligação' },
  { value: 'whatsapp',          label: 'WhatsApp' },
  { value: 'email',             label: 'E-mail' },
  { value: 'presencial_buffet', label: 'Presencial no buffet' },
  { value: 'presencial_fora',   label: 'Presencial fora' },
];

export const STATUS_COMPROMISSO: { value: StatusCompromisso; label: string; cor: string }[] = [
  { value: 'solicitado',     label: 'Solicitado',     cor: 'bg-warning/10 text-warning' },
  { value: 'confirmado',     label: 'Confirmado',     cor: 'bg-petrol/10 text-petrol' },
  { value: 'realizado',      label: 'Realizado',      cor: 'bg-success/10 text-success' },
  { value: 'nao_compareceu', label: 'Não compareceu', cor: 'bg-destructive/10 text-destructive' },
  { value: 'cancelado',      label: 'Cancelado',      cor: 'bg-muted text-muted-foreground' },
];

export const ORIGENS_COMPROMISSO: { value: OrigemCompromisso; label: string }[] = [
  { value: 'equipe',   label: 'Equipe' },
  { value: 'ia',       label: 'IA' },
  { value: 'cadencia', label: 'Cadência' },
];

export const CLASSIFICACOES: { value: Classificacao; label: string }[] = [
  { value: 'quente', label: 'Quente' },
  { value: 'morno',  label: 'Morno' },
  { value: 'frio',   label: 'Frio' },
];

export const SEQUENCIAS_FOLLOW_UP: { value: SequenciaFollowUp; label: string }[] = [
  { value: '1',     label: 'Follow up 1' },
  { value: '2',     label: 'Follow up 2' },
  { value: 'final', label: 'Follow up final' },
];

/** Os tipos que, confirmados, levam o negócio de Qualificado para Degustação ou visita. */
export const TIPOS_QUE_MOVEM: TipoCompromisso[] = ['degustacao_individual', 'degustacao_coletiva', 'visita_espaco'];

/**
 * O que fazer quando o negócio vai para Degustação ou visita (arrasto no funil
 * ou a etapa trocada no negócio). Ele só entra lá com a degustação ou a visita
 * marcada:
 *   'mover'   já há uma confirmada que ainda não acabou: só muda a etapa
 *             (a confirmada que ficou para trás sem baixa não conta: é a
 *             visita de antes, não a de agora);
 *   pedido    há um pedido esperando confirmação (da IA, quase sempre): abre
 *             ele para confirmar, em vez de marcar outro por cima;
 *   'marcar'  nada marcado: abre o formulário para marcar.
 */
export function aoIrParaVisita(
  lista: Compromisso[],
  agora: Date = new Date(),
): 'mover' | 'marcar' | { pedido: Compromisso } {
  const visitas = lista.filter((c) => TIPOS_QUE_MOVEM.includes(c.tipo));
  const aindaVem = (c: Compromisso) => new Date(c.fim).getTime() > agora.getTime();
  if (visitas.some((c) => c.status === 'confirmado' && aindaVem(c))) return 'mover';
  const pedido = visitas
    .filter((c) => c.status === 'solicitado')
    .sort((a, b) => new Date(a.inicio).getTime() - new Date(b.inicio).getTime())[0];
  return pedido ? { pedido } : 'marcar';
}

const buscar = <T extends { value: string }>(lista: T[], v: string | null | undefined) =>
  lista.find((x) => x.value === v);

export const tipoDoCompromisso = (t: string | null | undefined) => buscar(TIPOS_COMPROMISSO, t);
export const rotuloTipo = (t: string | null | undefined) => tipoDoCompromisso(t)?.label ?? '';
export const rotuloMeio = (m: string | null | undefined) => buscar(MEIOS_COMPROMISSO, m)?.label ?? '';
export const rotuloStatus = (s: string | null | undefined) => buscar(STATUS_COMPROMISSO, s)?.label ?? '';
export const duracaoPadrao = (t: TipoCompromisso) => tipoDoCompromisso(t)?.duracaoMin ?? 60;
export const meioPadrao = (t: TipoCompromisso) => tipoDoCompromisso(t)?.meioPadrao ?? 'whatsapp';

// ── Regras (as mesmas do banco, para a tela avisar antes) ─────────────────

export const ehPresencial = (meio: MeioCompromisso | string) =>
  meio === 'presencial_buffet' || meio === 'presencial_fora';

/** Ainda por acontecer: é o que ocupa horário e o que conta como próximo passo. */
export const estaPendente = (s: StatusCompromisso) => s === 'solicitado' || s === 'confirmado';

/** Confirmar move o negócio? Só degustação ou visita ao espaço, e só de Qualificado. */
export function movimentoAoConfirmar(tipo: TipoCompromisso, etapa: EtapaFunil | null | undefined): EtapaFunil | null {
  return TIPOS_QUE_MOVEM.includes(tipo) && etapa === 'qualificado' ? 'visita' : null;
}

/** Faltar move o negócio? Só degustação ou visita ao espaço, e só de Degustação ou visita. */
export function movimentoAoFaltar(tipo: TipoCompromisso, etapa: EtapaFunil | null | undefined): EtapaFunil | null {
  return TIPOS_QUE_MOVEM.includes(tipo) && etapa === 'visita' ? 'qualificado' : null;
}

/**
 * A baixa como realizado pede o próximo passo? Não pede quando o compromisso
 * não tem negócio, quando o negócio já fechou ou perdeu, ou quando já existe
 * outro compromisso futuro do mesmo negócio. É a regra de crm_dar_baixa.
 */
export function baixaPedeProximoPasso(
  c: Pick<Compromisso, 'lead_id'>,
  etapa: EtapaFunil | null | undefined,
  temOutroFuturo: boolean,
): boolean {
  return !!c.lead_id && etapa !== 'fechado' && etapa !== 'perdido' && !temOutroFuturo;
}

// ── Data e hora no fuso de Brasília ───────────────────────────────────────

const FUSO = 'America/Sao_Paulo';
const PARTES = new Intl.DateTimeFormat('en-CA', {
  timeZone: FUSO, year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23', weekday: 'short',
});
const DIAS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const DIAS_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** Data (AAAA-MM-DD), hora (HH:MM) e dia da semana (0 = domingo) em Brasília. */
export function partesDeBrasilia(iso: string | Date): { data: string; hora: string; diaSemana: number } {
  const d = typeof iso === 'string' ? new Date(iso) : iso;
  const p = Object.fromEntries(PARTES.formatToParts(d).map((x) => [x.type, x.value]));
  return {
    data: `${p.year}-${p.month}-${p.day}`,
    hora: `${p.hour}:${p.minute}`,
    diaSemana: DIAS_EN.indexOf(p.weekday),
  };
}

/** Hoje em Brasília (AAAA-MM-DD). */
export const hojeEmBrasilia = (agora: Date = new Date()) => partesDeBrasilia(agora).data;

/** Data e hora digitadas (Brasília) viram o instante que se grava. */
export const instanteDeBrasilia = (data: string, hora: string) => `${data}T${hora}:00-03:00`;

export const somarMinutos = (iso: string, minutos: number) =>
  new Date(new Date(iso).getTime() + minutos * 60_000).toISOString();

/** Soma dias a uma data AAAA-MM-DD (sem passar por fuso nenhum). */
export function somarDias(data: string, dias: number): string {
  const [a, m, d] = data.split('-').map(Number);
  const x = new Date(Date.UTC(a, m - 1, d + dias));
  return x.toISOString().slice(0, 10);
}

/** Segunda-feira da semana de uma data AAAA-MM-DD. */
export function segundaDaSemana(data: string): string {
  const [a, m, d] = data.split('-').map(Number);
  const dia = new Date(Date.UTC(a, m - 1, d)).getUTCDay();
  return somarDias(data, dia === 0 ? -6 : 1 - dia);
}

const MESES = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
];

/** O primeiro dia do mês de uma data AAAA-MM-DD. */
export const primeiroDoMes = (data: string) => `${data.slice(0, 7)}-01`;

/** Soma meses a uma data AAAA-MM-DD e devolve o primeiro dia do mês que der. */
export function somarMeses(data: string, meses: number): string {
  const [a, m] = data.split('-').map(Number);
  return new Date(Date.UTC(a, m - 1 + meses, 1)).toISOString().slice(0, 10);
}

/** "Setembro 2026"; curto, "Set". */
export function nomeDoMes(data: string, curto = false): string {
  const nome = MESES[Number(data.slice(5, 7)) - 1] ?? '';
  const maiusculo = nome ? nome[0].toLocaleUpperCase('pt-BR') + nome.slice(1) : nome;
  return curto ? maiusculo.slice(0, 3) : `${maiusculo} ${data.slice(0, 4)}`;
}

/**
 * As semanas da grade do mês, de segunda a domingo como a Semana da agenda:
 * da segunda da semana do dia 1 ao domingo da semana do último dia. Dá de 4 a
 * 6 semanas, e os dias dos meses vizinhos entram para completar a grade.
 */
export function semanasDoMes(data: string): string[][] {
  const inicio = segundaDaSemana(primeiroDoMes(data));
  const ultimo = somarDias(somarMeses(data, 1), -1);
  const fim = somarDias(segundaDaSemana(ultimo), 6);
  const semanas: string[][] = [];
  for (let s = inicio; s <= fim; s = somarDias(s, 7)) {
    semanas.push(Array.from({ length: 7 }, (_, i) => somarDias(s, i)));
  }
  return semanas;
}

/** Duração em minutos entre início e fim. */
export const duracaoMinutos = (inicio: string, fim: string) =>
  Math.round((new Date(fim).getTime() - new Date(inicio).getTime()) / 60_000);

/** 10:00 vira "10h" e 10:30 vira "10h30". */
export function horaFalada(hora: string): string {
  const [h, m] = hora.split(':');
  return `${Number(h)}h${m === '00' ? '' : m}`;
}

/** "hoje", "amanhã", "ontem" ou o dia da semana abreviado com a data (sex 02/10). */
export function diaFalado(data: string, hoje: string = hojeEmBrasilia()): string {
  if (data === hoje) return 'hoje';
  if (data === somarDias(hoje, 1)) return 'amanhã';
  if (data === somarDias(hoje, -1)) return 'ontem';
  const [a, m, d] = data.split('-').map(Number);
  const dia = DIAS[new Date(Date.UTC(a, m - 1, d)).getUTCDay()];
  return `${dia} ${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}`;
}

/** O primeiro nome; um aviso entre parênteses no fim, como "(sem acesso)", vai junto. */
export function primeiroNome(nome: string | null | undefined): string {
  const texto = (nome ?? '').trim();
  const primeiro = texto.split(/\s+/)[0] ?? '';
  const aviso = texto.match(/\s(\([^)]*\))$/)?.[1];
  return aviso ? `${primeiro} ${aviso}` : primeiro;
}

/**
 * A linha do próximo passo no cartão do funil e na agenda:
 * "Follow up 2 · sex 02/10 10h · Carla".
 */
export function rotuloProximoPasso(
  c: Pick<Compromisso, 'tipo' | 'inicio' | 'follow_up_seq'>,
  responsavel?: string | null,
  hoje: string = hojeEmBrasilia(),
): string {
  const tipo = c.tipo === 'follow_up' && c.follow_up_seq
    ? (c.follow_up_seq === 'final' ? 'Follow up final' : `Follow up ${c.follow_up_seq}`)
    : tipoDoCompromisso(c.tipo)?.curto ?? '';
  const { data, hora } = partesDeBrasilia(c.inicio);
  const partes = [tipo, `${diaFalado(data, hoje)} ${horaFalada(hora)}`];
  const nome = primeiroNome(responsavel);
  if (nome) partes.push(nome);
  return partes.join(' · ');
}

/** Com quem é o compromisso: o cliente, o fornecedor ou o título do negócio. */
export const comQuem = (c: Pick<Compromisso, 'cliente' | 'fornecedor' | 'lead'>) =>
  c.cliente?.nome ?? c.fornecedor?.nome ?? c.lead?.titulo ?? '';

/**
 * A tela Hoje: atrasados (confirmados de dias anteriores, do mais antigo),
 * os de hoje pela hora e os pedidos esperando confirmação.
 */
export function agruparDoDia(lista: Compromisso[], agora: Date = new Date()) {
  const hoje = hojeEmBrasilia(agora);
  const pela = (a: Compromisso, b: Compromisso) => a.inicio.localeCompare(b.inicio);
  const atrasados: Compromisso[] = [];
  const doDia: Compromisso[] = [];
  const pedidos: Compromisso[] = [];
  for (const c of lista) {
    if (c.status === 'solicitado') { pedidos.push(c); continue; }
    if (c.status !== 'confirmado') continue;
    const dia = partesDeBrasilia(c.inicio).data;
    if (dia < hoje) atrasados.push(c);
    else if (dia === hoje) doDia.push(c);
  }
  return { atrasados: atrasados.sort(pela), hoje: doDia.sort(pela), pedidos: pedidos.sort((a, b) => a.criado_em.localeCompare(b.criado_em)) };
}

/** O compromisso é da pessoa: ela é a responsável ou participa. */
export const ehDaPessoa = (c: Pick<Compromisso, 'responsavel_usuario_id' | 'participantes_usuario_ids'>, usuarioId: string | null) =>
  !!usuarioId && (c.responsavel_usuario_id === usuarioId || (c.participantes_usuario_ids ?? []).includes(usuarioId));

/** Horas desde que o pedido chegou (para o cronômetro de Pedidos da IA). */
export const horasDesde = (iso: string, agora: Date = new Date()) =>
  Math.max(0, (agora.getTime() - new Date(iso).getTime()) / 3_600_000);

// ── A degustação na agenda ────────────────────────────────────────────────

/**
 * "3 de 8": as vagas ocupadas de quantas há. Ocupa vaga quem está a confirmar,
 * confirmado ou já teve baixa (inscritos), a mesma conta do banco. Todo "X de
 * Y" da agenda e o selo de lotada saem daqui, para nunca discordarem.
 */
export const vagasCurtas = (d: Pick<Degustacao, 'inscritos' | 'vagas'>) => `${d.inscritos} de ${d.vagas}`;

/** "3 de 8 vagas". */
export const vagasFaladas = (d: Pick<Degustacao, 'inscritos' | 'vagas'>) =>
  `${vagasCurtas(d)} ${d.vagas === 1 ? 'vaga' : 'vagas'}`;

export const degustacaoLotada = (d: Pick<Degustacao, 'inscritos' | 'vagas'>) => d.inscritos >= d.vagas;

/** Clientes que ainda esperam baixa (a confirmar ou confirmados). */
export const pendentesDaDegustacao = (d: Pick<Degustacao, 'confirmados' | 'pedidos'>) => d.confirmados + d.pedidos;

/**
 * A degustação já aconteceu: passou do fim ou algum cliente já teve baixa
 * (veio ou faltou), que é inscritos acima dos pendentes. Daí em diante ela não
 * se remarca, não se cancela nem recebe cliente. O painel e o formulário do
 * cliente leem daqui, para nunca discordarem.
 */
export const degustacaoJaAconteceu = (
  d: Pick<Degustacao, 'fim' | 'inscritos' | 'confirmados' | 'pedidos'>, agora: Date = new Date(),
) => new Date(d.fim).getTime() <= agora.getTime() || d.inscritos > pendentesDaDegustacao(d);

/** O cliente está numa coletiva (e segue o horário dela). */
export const ehDaColetiva = (c: Pick<Compromisso, 'tipo' | 'degustacao_id'>) =>
  c.tipo === 'degustacao_coletiva' && !!c.degustacao_id;

/** A pessoa é a responsável pela degustação ou participa dela. */
export const degustacaoEhDaPessoa = (
  d: Pick<Degustacao, 'responsavel_usuario_id' | 'participantes_usuario_ids'>, usuarioId: string | null,
) => !!usuarioId && (d.responsavel_usuario_id === usuarioId || (d.participantes_usuario_ids ?? []).includes(usuarioId));

export type ItemDaAgenda =
  | { tipo: 'compromisso'; compromisso: Compromisso; inicio: string }
  | { tipo: 'degustacao'; degustacao: Degustacao; clientes: Compromisso[]; inicio: string };

/**
 * A lista da agenda com a coletiva num item só: os clientes dela saem da
 * lista e entram no item da degustação, e a coletiva ativa sem cliente também
 * aparece (ela ocupa o horário). Cliente de coletiva cuja degustação não veio
 * na lista fica como compromisso solto, para não sumir. A individual segue
 * como compromisso do cliente. Tudo pelo início.
 *
 * Quem chama já filtrou as duas listas (responsável, cancelados): aqui só se
 * junta.
 */
export function itensDaAgenda(compromissos: Compromisso[], degustacoes: Degustacao[]): ItemDaAgenda[] {
  const coletivas = new Map(degustacoes.filter((d) => d.tipo === 'degustacao_coletiva').map((d) => [d.id, d]));
  const clientes = new Map<string, Compromisso[]>();
  const itens: ItemDaAgenda[] = [];
  for (const c of compromissos) {
    const d = ehDaColetiva(c) ? coletivas.get(c.degustacao_id!) : undefined;
    if (d) {
      const lista = clientes.get(d.id) ?? [];
      lista.push(c);
      clientes.set(d.id, lista);
    } else {
      itens.push({ tipo: 'compromisso', compromisso: c, inicio: c.inicio });
    }
  }
  for (const d of coletivas.values()) {
    const deles = clientes.get(d.id) ?? [];
    if (d.status === 'cancelada' && !deles.length) continue;
    itens.push({ tipo: 'degustacao', degustacao: d, clientes: deles, inicio: d.inicio });
  }
  return itens.sort((a, b) => new Date(a.inicio).getTime() - new Date(b.inicio).getTime());
}
