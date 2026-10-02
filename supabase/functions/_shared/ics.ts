// Agenda no celular: o arquivo iCalendar (RFC 5545) e as peças puras da Edge
// Function agenda-feed.
//
// CÓDIGO PURO DE PROPÓSITO: nada de Deno.*, nada de import remoto, nada do
// cliente do Supabase. Assim o mesmo arquivo roda na Edge Function (Deno), na
// tela (o botão "Pôr na minha agenda" importa daqui, por caminho relativo) e no
// vitest (src/test/agenda-celular.test.ts), sem cópia para manter igual.
//
// O que o arquivo garante, e o teste confere:
//   · linhas terminadas em CRLF e dobradas em 75 octetos contando UTF-8 (um
//     "ç" são dois octetos; a dobra nunca corta um caractere no meio);
//   · texto escapado: barra invertida, ponto e vírgula, vírgula e quebra de linha;
//   · todo horário em UTC com Z (DTSTART, DTEND, DTSTAMP, LAST-MODIFIED), então
//     nenhum VTIMEZONE é preciso e o celular mostra no fuso dele;
//   · UID fixo por compromisso (<id>@regramais.regra3.com.br) e SEQUENCE
//     vindo da coluna `sequencia`, que o banco sobe a cada mudança: é o que faz
//     o celular ATUALIZAR o evento em vez de duplicar;
//   · a degustação coletiva é UM evento só, com UID próprio
//     (degustacao-<id>@regramais.regra3.com.br) e o SEQUENCE da degustação, que
//     o banco sobe quando entra ou sai cliente. Oito clientes às 14h não viram
//     oito eventos iguais no celular de quem conduz.
//
// PRIVACIDADE: no modo reservado o título leva só o tipo e o primeiro nome com
// a inicial ("Degustação · Maria S."), sem local e sem telefone. No completo,
// o nome inteiro, o telefone na descrição e o local. A coletiva nunca leva nome
// no título, só quantos clientes; os nomes vão na descrição e só no completo,
// sem telefone. Nunca vão valores, restrições, observações nem o motivo: a
// agenda do celular mora no Google, na Apple ou na Microsoft, fora do Regra+.

export const SITE = 'https://regramais.regra3.com.br';
export const LINK_DA_AGENDA = `${SITE}/comercial/agenda`;
export const DOMINIO_DO_UID = 'regramais.regra3.com.br';
export const NOME_DO_CALENDARIO = 'Regra+ agenda comercial';
export const ALARME_MINUTOS = 30;
const PRODID = '-//Regra 3//Regra+ agenda comercial//PT-BR';

export type StatusIcs = 'CONFIRMED' | 'TENTATIVE' | 'CANCELLED';

/** Um evento pronto para o arquivo: título e descrição já montados. */
export interface EventoIcs {
  /** Vira o UID: `${id}@regramais.regra3.com.br`. */
  id: string;
  inicio: string | Date;
  fim: string | Date;
  titulo: string;
  descricao?: string | null;
  local?: string | null;
  status?: StatusIcs;
  sequencia?: number | null;
  atualizadoEm?: string | Date | null;
  /** Minutos antes para o aviso na tela do celular; nulo ou zero, sem aviso. */
  alarmeMinutos?: number | null;
  url?: string | null;
}

// ── Os nomes (espelho de TIPOS_COMPROMISSO e MEIOS_COMPROMISSO de src/lib/agenda.ts) ──
// A Edge Function não enxerga src/, então os nomes moram aqui também. O teste
// confere que as chaves e os nomes longos são os mesmos da tela.

/** Nome longo do tipo, o mesmo `label` da tela. Vai na descrição. */
export const NOME_DO_TIPO: Record<string, string> = {
  follow_up: 'Follow up',
  degustacao_individual: 'Degustação individual',
  degustacao_coletiva: 'Degustação coletiva',
  visita_espaco: 'Visita ao espaço',
  visita_tecnica: 'Visita técnica',
  reuniao: 'Reunião',
  entrega_amostra: 'Entrega de amostra',
  prospeccao_parceiro: 'Prospecção ou parceiro',
};

/** Nome do tipo no título do evento, que precisa caber na tela do celular. */
export const TITULO_DO_TIPO: Record<string, string> = {
  follow_up: 'Follow up',
  degustacao_individual: 'Degustação',
  degustacao_coletiva: 'Degustação coletiva',
  visita_espaco: 'Visita ao espaço',
  visita_tecnica: 'Visita técnica',
  reuniao: 'Reunião',
  entrega_amostra: 'Entrega de amostra',
  prospeccao_parceiro: 'Prospecção',
};

/** O meio no meio da frase (minúsculo, menos a marca). */
export const NOME_DO_MEIO: Record<string, string> = {
  ligacao: 'ligação',
  whatsapp: 'WhatsApp',
  email: 'e-mail',
  presencial_buffet: 'presencial no buffet',
  presencial_fora: 'presencial fora',
};

// ── Peças do formato ──────────────────────────────────────────────────────

/** Escape de valor TEXT (RFC 5545, 3.3.11). A barra invertida vem primeiro. */
export function escaparTexto(s: string): string {
  return s
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r\n|\r|\n/g, '\\n');
}

const octetos = (cp: number) => (cp < 0x80 ? 1 : cp < 0x800 ? 2 : cp < 0x10000 ? 3 : 4);

/**
 * Dobra de linha (RFC 5545, 3.1): no máximo 75 octetos por linha, sem contar o
 * CRLF. A continuação começa com um espaço, que conta nos 75. Anda por
 * caractere (código Unicode inteiro), então nunca parte um "ã" ao meio.
 */
export function dobrarLinha(linha: string): string {
  let saida = '';
  let usados = 0;
  for (const ch of linha) {
    const n = octetos(ch.codePointAt(0) ?? 0);
    if (usados + n > 75) {
      saida += '\r\n ';
      usados = 1;
    }
    saida += ch;
    usados += n;
  }
  return saida;
}

/** Instante em UTC no formato básico com Z: 20260930T170000Z. */
export function dataUtc(d: string | Date): string {
  const x = typeof d === 'string' ? new Date(d) : d;
  return x.toISOString().replace(/\.\d{3}Z$/, 'Z').replace(/[-:]/g, '');
}

export const uid = (id: string) => `${id}@${DOMINIO_DO_UID}`;

/**
 * O id do evento da degustação coletiva, que vira o UID
 * degustacao-<id>@regramais.regra3.com.br. O prefixo separa do UID dos
 * compromissos (que continua o de sempre): o id da degustação é de outra
 * tabela, e o celular nunca pode confundir um com o outro.
 */
export const idDaDegustacaoNoIcs = (id: string) => `degustacao-${id}`;

function linhasDoEvento(ev: EventoIcs, agora: Date): string[] {
  const l = ['BEGIN:VEVENT', `UID:${uid(ev.id)}`, `DTSTAMP:${dataUtc(agora)}`];
  if (ev.atualizadoEm) l.push(`LAST-MODIFIED:${dataUtc(ev.atualizadoEm)}`);
  l.push(`SEQUENCE:${Math.max(0, Math.trunc(Number(ev.sequencia) || 0))}`);
  l.push(`DTSTART:${dataUtc(ev.inicio)}`, `DTEND:${dataUtc(ev.fim)}`);
  l.push(`SUMMARY:${escaparTexto(ev.titulo)}`);
  const local = ev.local?.trim();
  if (local) l.push(`LOCATION:${escaparTexto(local)}`);
  const descricao = ev.descricao?.trim();
  if (descricao) l.push(`DESCRIPTION:${escaparTexto(descricao)}`);
  if (ev.url) l.push(`URL:${ev.url}`);
  const status = ev.status ?? 'CONFIRMED';
  l.push(`STATUS:${status}`);
  // Cancelado não ocupa o horário na agenda do celular.
  if (status === 'CANCELLED') l.push('TRANSP:TRANSPARENT');
  if (ev.alarmeMinutos && ev.alarmeMinutos > 0 && status !== 'CANCELLED') {
    l.push(
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      `DESCRIPTION:${escaparTexto(ev.titulo)}`,
      `TRIGGER:-PT${Math.trunc(ev.alarmeMinutos)}M`,
      'END:VALARM',
    );
  }
  l.push('END:VEVENT');
  return l;
}

const juntar = (linhas: string[]) => linhas.map(dobrarLinha).join('\r\n') + '\r\n';

/**
 * O calendário assinado (o arquivo que o celular busca de tempos em tempos).
 * REFRESH-INTERVAL e X-PUBLISHED-TTL pedem uma busca por hora; cada agenda
 * decide se obedece (o Google não obedece e busca quando quer).
 */
/**
 * O fuso de Brasília, fixo em -03:00 (sem horário de verão desde 2019). Os
 * horários do arquivo vão em UTC com Z e não dependem dele: ele está aqui
 * porque a RFC 5545 (3.6) exige pelo menos um componente no calendário, e o
 * calendário vazio é justamente o que limpa o celular (link desligado ou sem
 * acesso). Leitor estrito recusaria um VCALENDAR sem nada dentro.
 */
const FUSO_DE_BRASILIA = [
  'BEGIN:VTIMEZONE',
  'TZID:America/Sao_Paulo',
  'BEGIN:STANDARD',
  'DTSTART:19700101T000000',
  'TZOFFSETFROM:-0300',
  'TZOFFSETTO:-0300',
  'TZNAME:-03',
  'END:STANDARD',
  'END:VTIMEZONE',
];

export function montarCalendario({
  nome = NOME_DO_CALENDARIO, eventos, agora = new Date(),
}: {
  nome?: string;
  eventos: EventoIcs[];
  agora?: Date;
}): string {
  return juntar([
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    `PRODID:${PRODID}`,
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escaparTexto(nome)}`,
    'X-WR-TIMEZONE:America/Sao_Paulo',
    'REFRESH-INTERVAL;VALUE=DURATION:PT1H',
    'X-PUBLISHED-TTL:PT1H',
    ...FUSO_DE_BRASILIA,
    ...eventos.flatMap((ev) => linhasDoEvento(ev, agora)),
    'END:VCALENDAR',
  ]);
}

/**
 * Um compromisso só, para baixar e abrir (Apple ou Outlook). Sem nome de
 * calendário e sem intervalo de atualização: é uma cópia, que ninguém busca de
 * novo.
 */
export function eventoAvulso(ev: EventoIcs, agora: Date = new Date()): string {
  return juntar([
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    `PRODID:${PRODID}`,
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    ...linhasDoEvento(ev, agora),
    'END:VCALENDAR',
  ]);
}

// ── O que o banco devolve e como vira evento ──────────────────────────────

export type SituacaoDoFeed = 'desconhecido' | 'revogado' | 'sem_acesso' | 'ok';
export type DetalheDoFeed = 'reservado' | 'completo';

/**
 * Uma linha de public.crm_agenda_feed_ler (migração 20260927150000, com as duas
 * colunas da coletiva na 20260928120000).
 *
 * A coletiva vem numa linha só: id da degustação, degustacao_id preenchido,
 * status 'confirmado' ou 'cancelado', a sequencia da degustação, `nome` com os
 * nomes dos clientes separados por vírgula (nulo no reservado) e `clientes`
 * com quantos são. Nas outras linhas as duas colunas vêm nulas.
 */
export interface LinhaDoFeed {
  situacao: SituacaoDoFeed;
  detalhe: DetalheDoFeed | null;
  id: string | null;
  inicio: string | null;
  fim: string | null;
  tipo: string | null;
  meio: string | null;
  status: string | null;
  sequencia: number | null;
  atualizado_em: string | null;
  local: string | null;
  lead_id: string | null;
  responsavel: boolean | null;
  nome: string | null;
  telefone: string | null;
  // Opcionais: a função de antes (ainda no ar até a migração nova subir) não
  // manda as duas, e aí cada cliente da coletiva segue como compromisso solto.
  degustacao_id?: string | null;
  clientes?: number | null;
}

/** A linha é a degustação coletiva inteira (e não o compromisso de um cliente). */
export const ehColetivaDoFeed = (l: Pick<LinhaDoFeed, 'tipo' | 'degustacao_id'>) =>
  l.tipo === 'degustacao_coletiva' && !!l.degustacao_id;

const quantidade = (n: number | null | undefined) => Math.max(0, Math.trunc(Number(n) || 0));

/** "5 clientes", "1 cliente" ou "sem clientes ainda": o tamanho da coletiva, sem nome nenhum. */
export function clientesFalados(n: number | null | undefined): string {
  const q = quantidade(n);
  if (!q) return 'sem clientes ainda';
  return `${q} ${q === 1 ? 'cliente' : 'clientes'}`;
}

/**
 * O título da coletiva, sem prefixo: "Degustação coletiva · 5 clientes". Serve
 * ao celular e à cópia da tela. Cancelada, o banco cancela os clientes junto e
 * a conta zera: "sem clientes ainda" daria a entender que ainda vem gente.
 */
export function tituloDaColetiva(clientes: number | null | undefined, cancelada = false): string {
  const tipo = TITULO_DO_TIPO.degustacao_coletiva;
  if (cancelada && !quantidade(clientes)) return tipo;
  return `${tipo} · ${clientesFalados(clientes)}`;
}

/** A linha da quantidade na descrição ("5 clientes"); nula na cancelada que ficou sem ninguém. */
export function linhaDosClientes(clientes: number | null | undefined, cancelada = false): string | null {
  if (cancelada && !quantidade(clientes)) return null;
  const texto = clientesFalados(clientes);
  return texto.charAt(0).toLocaleUpperCase('pt-BR') + texto.slice(1);
}

const PARTICULAS = new Set(['da', 'das', 'de', 'do', 'dos', 'e', 'di', 'du', 'del', 'van', 'von']);

/** "Maria da Silva Souza" vira "Maria S.": o primeiro nome e a inicial do sobrenome. */
export function nomeReservado(nome: string | null | undefined): string {
  const partes = (nome ?? '').trim().split(/\s+/).filter(Boolean);
  if (!partes.length) return '';
  const [primeiro, ...resto] = partes;
  const sobrenome = resto.find((p) => !PARTICULAS.has(p.toLowerCase()) && /\p{L}/u.test(p));
  const inicial = sobrenome?.match(/\p{L}/u)?.[0];
  return inicial ? `${primeiro} ${inicial.toLocaleUpperCase('pt-BR')}.` : primeiro;
}

/**
 * O título no celular. Base: "<Tipo> · <nome>" (reservado: "Degustação · Maria S.");
 * na coletiva, "Degustação coletiva · 5 clientes", nos dois modos.
 * Prefixos, nesta ordem: "A confirmar: " (solicitado) ou "Cancelado: ", e
 * "Participante: " quando a pessoa do link não é a responsável.
 */
export function tituloDoFeed(
  l: Pick<LinhaDoFeed, 'tipo' | 'status' | 'responsavel' | 'nome' | 'degustacao_id' | 'clientes'>,
  detalhe: DetalheDoFeed,
): string {
  let titulo: string;
  if (ehColetivaDoFeed(l)) {
    titulo = tituloDaColetiva(l.clientes, l.status === 'cancelado');
  } else {
    const tipo = TITULO_DO_TIPO[l.tipo ?? ''] ?? 'Compromisso';
    const nome = detalhe === 'completo' ? (l.nome ?? '').trim() : nomeReservado(l.nome);
    titulo = nome ? `${tipo} · ${nome}` : tipo;
  }
  if (l.responsavel === false) titulo = `Participante: ${titulo}`;
  if (l.status === 'solicitado') titulo = `A confirmar: ${titulo}`;
  else if (l.status === 'cancelado') titulo = `Cancelado: ${titulo}`;
  return titulo;
}

const SITUACAO_NA_DESCRICAO: Record<string, string> = {
  solicitado: 'Ainda não confirmado.',
  cancelado: 'Cancelado.',
  realizado: 'Realizado.',
  nao_compareceu: 'O cliente não compareceu.',
};

export function statusIcs(status: string | null | undefined): StatusIcs {
  if (status === 'solicitado') return 'TENTATIVE';
  if (status === 'cancelado') return 'CANCELLED';
  return 'CONFIRMED';
}

/**
 * Uma linha do banco vira evento do arquivo. A coletiva sai com o UID da
 * degustação, a quantidade de clientes e, no completo, os nomes deles na
 * descrição; telefone nunca (são vários clientes, e o de cada um está no
 * Regra+).
 */
export function eventoDoFeed(l: LinhaDoFeed): EventoIcs {
  const detalhe: DetalheDoFeed = l.detalhe === 'completo' ? 'completo' : 'reservado';
  const coletiva = ehColetivaDoFeed(l);
  const tipoLongo = NOME_DO_TIPO[l.tipo ?? ''] ?? 'Compromisso';
  const meio = NOME_DO_MEIO[l.meio ?? ''];
  const linhas = [meio ? `${tipoLongo} · ${meio}` : tipoLongo];
  const situacao = SITUACAO_NA_DESCRICAO[l.status ?? ''];
  if (situacao) linhas.push(situacao);
  if (l.responsavel === false) linhas.push('Você participa. Quem conduz é outra pessoa da equipe.');
  if (coletiva) {
    const quantos = linhaDosClientes(l.clientes, l.status === 'cancelado');
    if (quantos) linhas.push(quantos);
    if (detalhe === 'completo' && l.nome?.trim()) linhas.push(`Clientes: ${l.nome.trim()}`);
  } else if (detalhe === 'completo') {
    if (l.nome?.trim()) linhas.push(`Com: ${l.nome.trim()}`);
    if (l.telefone?.trim()) linhas.push(`Telefone: ${l.telefone.trim()}`);
  }
  linhas.push('', 'Horário e detalhes podem mudar: confira no Regra+.', LINK_DA_AGENDA);
  const pendente = l.status === 'solicitado' || l.status === 'confirmado';
  return {
    id: coletiva && l.id ? idDaDegustacaoNoIcs(l.id) : l.id ?? '',
    inicio: l.inicio ?? '',
    fim: l.fim ?? '',
    titulo: tituloDoFeed(l, detalhe),
    descricao: linhas.join('\n'),
    local: detalhe === 'completo' ? l.local : null,
    status: statusIcs(l.status),
    sequencia: l.sequencia ?? 0,
    atualizadoEm: l.atualizado_em,
    alarmeMinutos: pendente ? ALARME_MINUTOS : null,
    url: LINK_DA_AGENDA,
  };
}

/**
 * As linhas da RPC viram a resposta. A primeira linha diz a situação; em "ok"
 * só as linhas com id são eventos, compromisso ou coletiva (sem nada vem uma
 * linha de id nulo). Nenhuma linha é tratada como link desconhecido.
 */
export function calendarioDoFeed(
  linhas: LinhaDoFeed[],
  agora: Date = new Date(),
  nome: string = NOME_DO_CALENDARIO,
): { situacao: SituacaoDoFeed; eventos: number; texto: string } {
  const situacao: SituacaoDoFeed = linhas[0]?.situacao ?? 'desconhecido';
  const eventos = situacao === 'ok'
    ? linhas.filter((l) => l.id && l.inicio && l.fim).map(eventoDoFeed)
    : [];
  return { situacao, eventos: eventos.length, texto: montarCalendario({ nome, eventos, agora }) };
}

// ── O pedido do celular ───────────────────────────────────────────────────

/** 32 bytes em base64url sem "=": 43 caracteres. */
export const tokenTemFormato = (token: string) => /^[A-Za-z0-9_-]{43}$/.test(token);

/** O token é o último pedaço do caminho, sem o ".ics" do fim. */
export function tokenDoCaminho(caminho: string): string {
  const ultimo = caminho.split('/').filter(Boolean).pop() ?? '';
  let texto = ultimo;
  try {
    texto = decodeURIComponent(ultimo);
  } catch {
    // Caminho malformado: fica como veio, e o formato recusa.
  }
  return texto.replace(/\.ics$/i, '');
}

/** sha256 em hex minúsculo, o mesmo de encode(extensions.digest(x, 'sha256'), 'hex'). */
export async function sha256Hex(texto: string): Promise<string> {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texto));
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * O arquivo sem as linhas DTSTAMP, que mudam a cada busca. É sobre isto que se
 * calcula o ETag: sem esta limpeza o ETag mudaria sempre e o 304 nunca sairia.
 */
export const semCarimbo = (texto: string) => texto.replace(/^DTSTAMP:[^\r\n]*\r\n/gm, '');

/** If-None-Match confere com o ETag? Aceita lista, "*" e o prefixo W/. */
export function etagConfere(cabecalho: string | null | undefined, etag: string): boolean {
  if (!cabecalho) return false;
  const limpo = (t: string) => t.trim().replace(/^W\//, '');
  const alvo = limpo(etag);
  return cabecalho.split(',').some((t) => {
    const x = limpo(t);
    return x === '*' || x === alvo;
  });
}
