// Agenda no celular: as chamadas das RPCs e a montagem dos links.
//
// Dois caminhos, os dois só de ida (do Regra+ para a agenda do celular):
//   · ASSINAR (LigarCelularDialog): um link secreto por pessoa, que a agenda do
//     iPhone, do Google ou do Outlook busca de tempos em tempos na Edge Function
//     agenda-feed. Remarcou aqui, o celular vê na próxima busca.
//   · COPIAR UM (PorNaMinhaAgenda): um compromisso só, pelo link modelo do
//     Google Agenda ou por um arquivo .ics. É cópia: remarcar não atualiza.
//     Do cliente de uma coletiva, a cópia é da DEGUSTAÇÃO inteira (com quantos
//     clientes): quem copia de três clientes não ganha três eventos.
//
// O arquivo .ics vem de supabase/functions/_shared/ics.ts, o MESMO código que a
// Edge Function usa (é puro, sem nada do Deno, e o Vite importa por caminho
// relativo). Não há cópia para manter igual.
//
// O token aparece uma vez só, na volta de crm_agenda_link_gerar: o banco guarda
// só o hash. Por isso a tela mostra o link na hora e depois não tem como
// mostrar de novo; para outro aparelho, gera-se outro link.
import { db } from '@/integrations/supabase/client';
import {
  ALARME_MINUTOS, LINK_DA_AGENDA, NOME_DO_CALENDARIO, dataUtc, eventoAvulso, idDaDegustacaoNoIcs,
  linhaDosClientes, tituloDaColetiva, tokenTemFormato,
} from '../../supabase/functions/_shared/ics';
import {
  comQuem, diaFalado, hojeEmBrasilia, partesDeBrasilia, rotuloMeio, rotuloTipo, type Compromisso, type Degustacao,
} from '@/lib/agenda';

export type DetalheDoLink = 'reservado' | 'completo';

export const DETALHES_DO_LINK: { value: DetalheDoLink; label: string; exemplo: string }[] = [
  { value: 'reservado', label: 'Só o tipo e o primeiro nome', exemplo: 'Degustação · Maria S.' },
  { value: 'completo', label: 'Com nome e telefone do cliente', exemplo: 'Degustação · Maria Souza, com telefone e local' },
];

export interface SituacaoDoLink {
  ligado: boolean;
  criado_em: string | null;
  ultimo_acesso_em: string | null;
  detalhe: DetalheDoLink | null;
  incluir_follow_up: boolean | null;
}

// ── Os endereços ──────────────────────────────────────────────────────────

const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL as string | undefined) ?? '';

/** O endereço que a agenda assina: https://<projeto>.supabase.co/functions/v1/agenda-feed/<token>.ics */
export function urlDoFeed(token: string, base: string = SUPABASE_URL): string {
  return `${base.replace(/\/+$/, '')}/functions/v1/agenda-feed/${token}.ics`;
}

/** iPhone e Mac abrem o aplicativo Calendário com webcal:// e perguntam se quer assinar. */
export const linkWebcal = (url: string) => url.replace(/^https?:\/\//i, 'webcal://');

/** A página do Google Agenda para adicionar por URL (só no navegador do computador). */
export const linkGoogleAssinar = 'https://calendar.google.com/calendar/u/0/r/settings/addbyurl';

/** Outlook na web (conta pessoal: outlook.com, hotmail). */
export const linkOutlookAssinar = (url: string) =>
  `https://outlook.live.com/calendar/0/addfromweb?url=${encodeURIComponent(url)}&name=${encodeURIComponent(NOME_DO_CALENDARIO)}`;

/** Outlook na web de conta de trabalho ou escola (Microsoft 365). */
export const linkOutlookTrabalhoAssinar = (url: string) =>
  `https://outlook.office.com/calendar/0/addfromweb?url=${encodeURIComponent(url)}&name=${encodeURIComponent(NOME_DO_CALENDARIO)}`;

/**
 * O link modelo do Google Agenda para um compromisso só: abre a tela de novo
 * evento já preenchida. As datas vão em UTC com Z; ctz só diz ao Google em que
 * fuso mostrar.
 */
export function linkGoogleModelo(
  c: Pick<Compromisso, 'inicio' | 'fim' | 'local'>,
  titulo: string,
  detalhes?: string | null,
): string {
  const e = encodeURIComponent;
  const partes = [
    'action=TEMPLATE',
    `text=${e(titulo)}`,
    `dates=${dataUtc(c.inicio)}/${dataUtc(c.fim)}`,
  ];
  if (detalhes?.trim()) partes.push(`details=${e(detalhes.trim())}`);
  if (c.local?.trim()) partes.push(`location=${e(c.local.trim())}`);
  partes.push('ctz=America/Sao_Paulo');
  return `https://calendar.google.com/calendar/render?${partes.join('&')}`;
}

// ── Um compromisso só (a cópia) ───────────────────────────────────────────

/** "Degustação individual · presencial no buffet": o tipo e o meio (minúsculo, menos a marca). */
function linhaDoTipo(tipo: string, meioChave: string | null | undefined): string {
  const meio = rotuloMeio(meioChave);
  return meio ? `${rotuloTipo(tipo)} · ${meio === 'WhatsApp' ? meio : meio.toLowerCase()}` : rotuloTipo(tipo);
}

/** O fim de toda cópia: quando foi feita, que ela não acompanha e onde conferir. */
function rodapeDaCopia(oQue: string, agora: Date): string[] {
  const { data } = partesDeBrasilia(agora);
  return [
    '',
    `Cópia feita em ${data.slice(8, 10)}/${data.slice(5, 7)}: se ${oQue} mudar no Regra+, esta cópia não muda.`,
    LINK_DA_AGENDA,
  ];
}

/** A descrição da cópia: o que é, com quem e onde conferir. Sem restrições nem valores. */
export function descricaoDaCopia(
  c: Pick<Compromisso, 'tipo' | 'meio' | 'cliente' | 'fornecedor' | 'lead'>,
  agora: Date = new Date(),
): string {
  const linhas = [linhaDoTipo(c.tipo, c.meio)];
  const quem = comQuem(c);
  if (quem) linhas.push(`Com: ${quem}`);
  linhas.push(...rodapeDaCopia('o compromisso', agora));
  return linhas.join('\n');
}

/**
 * O .ics de um compromisso só. O UID leva "-copia": se a pessoa também assina
 * a agenda, a cópia não briga com o evento assinado; e baixar de novo depois de
 * remarcar atualiza a mesma cópia (mesmo UID, SEQUENCE maior) em vez de duplicar.
 */
export function arquivoIcsDeUm(
  c: Pick<Compromisso, 'id' | 'inicio' | 'fim' | 'local' | 'tipo' | 'meio' | 'status' | 'sequencia' | 'atualizado_em' | 'cliente' | 'fornecedor' | 'lead'>,
  titulo: string,
  agora: Date = new Date(),
): string {
  return eventoAvulso({
    id: `${c.id}-copia`,
    inicio: c.inicio,
    fim: c.fim,
    titulo,
    descricao: descricaoDaCopia(c, agora),
    local: c.local,
    status: c.status === 'cancelado' ? 'CANCELLED' : c.status === 'solicitado' ? 'TENTATIVE' : 'CONFIRMED',
    sequencia: c.sequencia,
    atualizadoEm: c.atualizado_em,
    alarmeMinutos: ALARME_MINUTOS,
    url: LINK_DA_AGENDA,
  }, agora);
}

/**
 * Nome do arquivo baixado: regra-compromisso-2026-09-30-1400.ics (horário de
 * Brasília). A coletiva sai como regra-degustacao-coletiva-2026-10-03-1400.ics.
 */
export function nomeDoArquivoIcs(
  c: Pick<Compromisso, 'inicio'>,
  oQue: 'compromisso' | 'degustacao-coletiva' = 'compromisso',
): string {
  const { data, hora } = partesDeBrasilia(c.inicio);
  return `regra-${oQue}-${data}-${hora.replace(':', '')}.ics`;
}

// ── A degustação coletiva (a cópia é dela, não do cliente) ────────────────

export type DegustacaoDaCopia = Pick<
  Degustacao, 'id' | 'inicio' | 'fim' | 'meio' | 'local' | 'status' | 'sequencia' | 'atualizado_em' | 'inscritos'
>;

/**
 * "Degustação coletiva · 5 clientes", o mesmo título do celular. Conta quem
 * ocupa vaga (a confirmar, confirmado ou já com baixa), que é o que a agenda
 * mostra em "5 de 8 vagas" e o que o feed conta. Nome de cliente não vai: a
 * cópia é do horário da degustação.
 */
export const tituloDaCopiaDaDegustacao = (d: Pick<Degustacao, 'inscritos' | 'status'>) =>
  tituloDaColetiva(d.inscritos, d.status === 'cancelada');

/** A descrição da cópia da coletiva: o que é, quantos clientes e onde conferir. */
export function descricaoDaCopiaDaDegustacao(
  d: Pick<Degustacao, 'meio' | 'status' | 'inscritos'>,
  agora: Date = new Date(),
): string {
  const linhas = [linhaDoTipo('degustacao_coletiva', d.meio)];
  if (d.status === 'cancelada') linhas.push('Cancelada.');
  const quantos = linhaDosClientes(d.inscritos, d.status === 'cancelada');
  if (quantos) linhas.push(quantos);
  linhas.push(...rodapeDaCopia('a degustação', agora));
  return linhas.join('\n');
}

/**
 * O .ics da coletiva inteira. O UID é o da degustação com "-copia"
 * (degustacao-<id>-copia): não briga com o evento assinado, e copiar de novo,
 * de qualquer cliente dela, atualiza a mesma cópia em vez de somar outra.
 */
export function arquivoIcsDaDegustacao(d: DegustacaoDaCopia, agora: Date = new Date()): string {
  return eventoAvulso({
    id: `${idDaDegustacaoNoIcs(d.id)}-copia`,
    inicio: d.inicio,
    fim: d.fim,
    titulo: tituloDaCopiaDaDegustacao(d),
    descricao: descricaoDaCopiaDaDegustacao(d, agora),
    local: d.local,
    status: d.status === 'cancelada' ? 'CANCELLED' : 'CONFIRMED',
    sequencia: d.sequencia,
    atualizadoEm: d.atualizado_em,
    alarmeMinutos: ALARME_MINUTOS,
    url: LINK_DA_AGENDA,
  }, agora);
}

/** Baixa o texto como arquivo .ics (o iPhone e o Outlook abrem e oferecem adicionar). */
export function baixarIcs(texto: string, nome: string): void {
  const blob = new Blob([texto], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nome;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  // No iPhone o Safari pergunta se quer baixar e só lê o arquivo depois do
  // toque: revogar cedo faz o download falhar. Um minuto dá folga de sobra.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

// ── As RPCs (migração 20260927150000_agenda_no_celular.sql) ───────────────

/**
 * Gera o link novo (o anterior para de funcionar na mesma hora) e devolve o
 * endereço completo. A mensagem do banco sobe como está (vem em português).
 */
export async function gerarLink(detalhe: DetalheDoLink, incluirFollowUp: boolean): Promise<string> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (db() as any).rpc('crm_agenda_link_gerar', {
    _detalhe: detalhe,
    _incluir_follow_up: incluirFollowUp,
  });
  if (error) throw error;
  if (typeof data !== 'string' || !tokenTemFormato(data)) {
    throw new Error('O link não voltou do servidor. Tente de novo.');
  }
  return urlDoFeed(data);
}

/** Desliga o link ativo: o celular recebe a agenda vazia na próxima busca. */
export async function desligarLink(): Promise<void> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { error } = await (db() as any).rpc('crm_agenda_link_desligar');
  if (error) throw error;
}

export async function situacaoDoLink(): Promise<SituacaoDoLink> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (db() as any).rpc('crm_agenda_link_situacao');
  if (error) throw error;
  const linha = (Array.isArray(data) ? data[0] : data) as Partial<SituacaoDoLink> | null | undefined;
  return {
    ligado: !!linha?.ligado,
    criado_em: linha?.criado_em ?? null,
    ultimo_acesso_em: linha?.ultimo_acesso_em ?? null,
    detalhe: linha?.detalhe ?? null,
    incluir_follow_up: linha?.incluir_follow_up ?? null,
  };
}

// ── Textos da tela ────────────────────────────────────────────────────────

const ddmm = (data: string) => `${data.slice(8, 10)}/${data.slice(5, 7)}`;

/** "Ligado desde 27/09 · última leitura hoje 14:20", sempre no horário de Brasília. */
export function rotuloDaSituacao(s: SituacaoDoLink, agora: Date = new Date()): string {
  if (!s.ligado || !s.criado_em) return 'Desligado';
  const partes = [`Ligado desde ${ddmm(partesDeBrasilia(s.criado_em).data)}`];
  if (s.ultimo_acesso_em) {
    const { data, hora } = partesDeBrasilia(s.ultimo_acesso_em);
    partes.push(`última leitura ${diaFalado(data, hojeEmBrasilia(agora))} ${hora}`);
  } else {
    partes.push('nenhuma leitura ainda');
  }
  return partes.join(' · ');
}

/** "Só o tipo e o primeiro nome · com follow ups". */
export function rotuloDoModo(s: Pick<SituacaoDoLink, 'detalhe' | 'incluir_follow_up'>): string {
  const detalhe = DETALHES_DO_LINK.find((d) => d.value === (s.detalhe ?? 'reservado'))?.label ?? '';
  return `${detalhe} · ${s.incluir_follow_up === false ? 'sem follow ups' : 'com follow ups'}`;
}
