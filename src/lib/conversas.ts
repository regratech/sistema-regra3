// Central de conversas, marco 1: o espelho do WhatsApp do buffet.
//
// O buffet conecta o próprio número lendo o QR e passa a ver aqui as conversas
// chegando ao vivo, inclusive o que a equipe responde pelo celular. Responder
// pelo Regra+, o robô e a IA vêm depois; os campos deles já existem no banco
// (estado, robo_ligado, autor 'robo' e 'equipe_painel') e a tela já sabe
// mostrá-los.
//
// Rodada 2 (01/10/2026): o buffet troca de número quantas vezes quiser. Cada
// conversa guarda o número do buffet em que aconteceu (telefone_do_buffet); a
// lista mostra as do número atual e as dos anteriores ficam num filtro. A
// conversa ganhou a foto do contato e a mensagem, a edição sem texto.
//
// O navegador SÓ LÊ. Quem escreve nas tabelas whatsapp_* é o servidor: a
// Edge Function whatsapp-entrada (o que a Evolution API manda) e a
// whatsapp-instancia (conectar, desconectar, apagar). As únicas escritas que
// saem daqui passam por RPC, que confere o buffet e o nível de quem chama.
//
// O buffet de cada linha vem da RLS: `empresa_id = private.empresa_conversas()`.
// Por isso nenhuma consulta abaixo filtra por empresa, e o admin da Regra 3 NÃO
// tem caminho especial (não existe "todos os buffets" aqui, de propósito: é
// conversa de cliente). As tabelas não estão nos types gerados; o acesso vai
// pelo handle destipado db(), no padrão do CRM.
import type { InfiniteData, QueryClient } from '@tanstack/react-query';
import {
  differenceInCalendarDays, format, isSameDay, isSameYear, subDays,
} from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { db, supabase } from '@/integrations/supabase/client';
import { formatarTelefone, soDigitos } from '@/lib/telefone';

// ── Tipos ───────────────────────────────────────────────────────────────────

/** O que a pessoa pode na central (calendario.members.permissions->>'conversas'). */
export type NivelConversas = 'nao_ve' | 've' | 'responde' | 'administra';

/** Do menor para o maior poder. */
export const NIVEIS: NivelConversas[] = ['nao_ve', 've', 'responde', 'administra'];

export const ROTULO_NIVEL: Record<NivelConversas, string> = {
  nao_ve: 'Não vê',
  ve: 'Vê',
  responde: 'Vê e responde',
  administra: 'Administra',
};

/** Resposta de public.whatsapp_meu_acesso(). */
export interface AcessoConversas {
  nivel: NivelConversas;
  /** Só vem quando o nível é diferente de 'nao_ve'. */
  empresa_id: string | null;
  perfil: string | null;
  eh_dono: boolean;
}

/**
 * `numero_diferente` era a trava de número (outro celular lido no QR) e saiu
 * em 01/10/2026: o buffet troca de número quantas vezes quiser. Continua no
 * tipo porque continua no check do banco; a tela mostra como desconectado.
 */
export type StatusNumero =
  | 'nao_conectado' | 'aguardando_qr' | 'conectado' | 'desconectado' | 'numero_diferente' | 'recusado';

/** O número do buffet (public.whatsapp_numero). Um por buffet por enquanto. */
export interface NumeroWhatsApp {
  id: string;
  empresa_id: string;
  /** Dígitos com DDI do celular conectado agora (muda quando o buffet troca de número). */
  telefone: string | null;
  nome_perfil: string | null;
  status: StatusNumero;
  status_em: string | null;
  status_motivo: string | null;
  robo_ligado: boolean;
  checklist_aceito_em: string | null;
  criado_em: string;
  atualizado_em: string;
}

export type EstadoConversa = 'robo' | 'aguardando_equipe' | 'equipe';

/** Uma conversa por contato por número; ela também é o "contato". */
export interface Conversa {
  id: string;
  empresa_id: string;
  numero_id: string;
  jid: string;
  telefone: string | null;
  lid: string | null;
  nome_contato: string | null;
  cliente_id: string | null;
  lead_id: string | null;
  estado: EstadoConversa;
  assumida_por: string | null;
  assumida_em: string | null;
  ultima_mensagem_em: string | null;
  ultima_mensagem_previa: string | null;
  ultima_do_cliente_em: string | null;
  /** Quando a última mensagem do cliente chegou ao Regra+ (relógio do banco, o mesmo da leitura). */
  ultima_do_cliente_recebida_em?: string | null;
  ultima_da_equipe_em: string | null;
  existia_antes: boolean;
  ignorada: boolean;
  criado_em: string;
  // As quatro abaixo vêm da migração 20261001150000. São opcionais porque a
  // tela pode chegar antes dela ao banco: aí a consulta sai sem elas
  // (selecionarComReserva) e elas ficam undefined, que é diferente de null.
  /**
   * Dígitos do número do buffet em que a conversa aconteceu. Cada número tem
   * as suas conversas: o mesmo cliente que escreveu para o número antigo e
   * para o novo tem duas, e nada se mistura.
   */
  telefone_do_buffet?: string | null;
  /** A foto de perfil do contato: endereço do próprio WhatsApp, que vence. */
  foto_url?: string | null;
  foto_expira_em?: string | null;
  /** A última vez que o servidor procurou a foto, achando ou não (o contato pode escondê-la). */
  foto_buscada_em?: string | null;
}

/** Um número que o buffet já usou (public.whatsapp_numeros_do_buffet()). */
export interface NumeroDoBuffet {
  telefone: string;
  /** O conectado agora (ou o último, se caiu). */
  atual: boolean;
  conversas: number;
  ultima_mensagem_em: string | null;
}

/** A conversa com até onde a pessoa logada leu (whatsapp_leitura). */
export type ConversaComLeitura = Conversa & {
  lida_ate: string | null;
  /**
   * Quantas mensagens do cliente chegaram depois da leitura da pessoa (a RPC
   * whatsapp_contar_nao_lidas, que conta até 100). Ausente quando a função
   * ainda não existe no banco ou falhou: aí a tela mostra só o círculo, sem
   * número.
   */
  nao_lidas?: number;
};

export type AutorMensagem = 'cliente' | 'robo' | 'equipe_painel' | 'equipe_celular' | 'automacao' | 'sistema';
export type TipoMensagem =
  | 'texto' | 'audio' | 'imagem' | 'documento' | 'video' | 'figurinha'
  | 'localizacao' | 'contato' | 'enquete' | 'outro';
export type StatusDaMidia = 'pendente' | 'baixada' | 'grande_demais' | 'nao_baixa' | 'falhou';
export type StatusDeEnvio = 'pendente' | 'servidor' | 'entregue' | 'lida' | 'erro';

export interface MidiaDaMensagem {
  mimetype?: string | null;
  nome_arquivo?: string | null;
  tamanho?: number | null;
  segundos?: number | null;
  /** Caminho no bucket whatsapp-midia: `<empresa>/<conversa>/<id da mensagem>.<ext>`. */
  caminho?: string | null;
}

export interface Mensagem {
  id: string;
  conversa_id: string;
  wa_id: string;
  de_mim: boolean;
  autor: AutorMensagem;
  autor_usuario_id: string | null;
  tipo: TipoMensagem;
  texto: string | null;
  /** O texto de antes da primeira edição (nulo quando nunca foi editada). */
  texto_original?: string | null;
  midia: MidiaDaMensagem | null;
  midia_status: StatusDaMidia | null;
  /** wa_id da mensagem citada. */
  responde_a: string | null;
  /** `{"cliente": "👍", "equipe": "❤️"}`. */
  reacoes: Record<string, string> | null;
  editada_em: string | null;
  /**
   * O cliente (ou a equipe) editou pelo celular e o texto novo não chegou: o
   * WhatsApp manda a edição cifrada e o servidor não conseguiu abrir. A bolha
   * continua com o texto que havia e avisa. Opcional: só existe depois da
   * migração 20261001150000.
   */
  editada_sem_texto?: boolean;
  apagada_em: string | null;
  status_envio: StatusDeEnvio | null;
  enviada_em: string;
  /** Quando chegou ao Regra+: desempata a ordem das mensagens do mesmo segundo. */
  recebida_em?: string;
}

export type FiltroConversas = 'todas' | 'nao_lidas' | 'aguardando_equipe' | 'robo' | 'equipe';

/** O nível de cada pessoa da equipe, para Minha equipe. */
export interface NivelDaPessoa {
  member_id: string;
  nome: string;
  nivel: NivelConversas;
  tem_login: boolean;
}

// ── Chaves do React Query ───────────────────────────────────────────────────
// Tudo mora debaixo de ['conversas']. As chaves de dado levam o buffet: o
// cache não é limpo no logout, e a próxima conta a entrar na mesma aba não
// pode ver a lista da anterior nem por um instante. O acesso leva o usuário
// pelo mesmo motivo.

export const chavesConversas = {
  tudo: ['conversas'] as const,
  acesso: (usuario: string | null | undefined) => ['conversas', 'acesso', usuario ?? null] as const,
  niveis: (usuario: string | null | undefined) => ['conversas', 'niveis', usuario ?? null] as const,
  doBuffet: (empresa: string | null | undefined) => ['conversas', empresa ?? null] as const,
  numero: (empresa: string | null | undefined) => ['conversas', empresa ?? null, 'numero'] as const,
  /** Os números que o buffet já usou (o filtro de número da lista). */
  numeros: (empresa: string | null | undefined) => ['conversas', empresa ?? null, 'numeros'] as const,
  /** Prefixo de todas as listas (qualquer número, filtro e busca). */
  listas: (empresa: string | null | undefined) => ['conversas', empresa ?? null, 'lista'] as const,
  lista: (
    empresa: string | null | undefined, filtro: FiltroConversas, busca: string,
    telefoneDoBuffet: string | null = null,
  ) => ['conversas', empresa ?? null, 'lista', telefoneDoBuffet, filtro, busca] as const,
  conversa: (empresa: string | null | undefined, id: string | null | undefined) =>
    ['conversas', empresa ?? null, 'conversa', id ?? null] as const,
  mensagens: (empresa: string | null | undefined, conversa: string | null | undefined) =>
    ['conversas', empresa ?? null, 'mensagens', conversa ?? null] as const,
  nomes: (empresa: string | null | undefined) => ['conversas', empresa ?? null, 'nomes'] as const,
  midia: (caminho: string) => ['conversas', 'midia', caminho] as const,
  /**
   * O cadastro do cliente ligado à conversa (painel do contato). Debaixo do
   * buffet, como o resto: o cache não pode servir o cliente de outra conta.
   */
  cliente: (empresa: string | null | undefined, clienteId: string | null | undefined) =>
    ['conversas', empresa ?? null, 'cliente', clienteId ?? null] as const,
  /** Os negócios (fato_lead) do cliente ligado à conversa. */
  negocios: (empresa: string | null | undefined, clienteId: string | null | undefined) =>
    ['conversas', empresa ?? null, 'negocios', clienteId ?? null] as const,
};

// ── Erros ───────────────────────────────────────────────────────────────────

/**
 * A central ainda não existe neste banco: tabela ou função que o PostgREST não
 * conhece. É o estado de antes de a migração ser aplicada, e a tela mostra um
 * aviso em vez de quebrar.
 */
export function centralIndisponivel(erro: unknown): boolean {
  const codigo = (erro as { code?: string } | null)?.code;
  return codigo === 'PGRST205' || codigo === 'PGRST202' || codigo === '42P01' || codigo === '42883';
}

/** Os códigos das nossas RPCs e gatilhos: o texto deles já é de tela, em português. */
const ERROS_COM_TEXTO_NOSSO = new Set(['42501', 'P0002', '22023']);

/** A falha de rede: o postgrest-js monta `${nome}: ${mensagem}` sem código. */
function erroDeRede(e: { code?: unknown; message?: unknown; name?: unknown }): boolean {
  if (e.code) return false;
  const texto = String(e.message ?? '');
  return e.name === 'TypeError' || e.name === 'FetchError'
    || /^(TypeError|FetchError|AbortError)\b/.test(texto)
    || /failed to fetch|load failed|networkerror|network request failed/i.test(texto);
}

/**
 * Mensagem que pode ir para a tela. Só passa o texto das nossas RPCs (já em
 * português, para a pessoa); o resto vira texto fixo. O erro cru do banco ou
 * da rede ("TypeError: Load failed", "invalid input syntax for type uuid",
 * "permission denied for table") não diz nada para quem usa e fere as regras
 * de escrita da tela.
 */
export function mensagemDoErro(erro: unknown, padrao = 'Não foi possível carregar as conversas.'): string {
  if (centralIndisponivel(erro)) return 'A central de conversas ainda não está disponível.';
  const e = (erro && typeof erro === 'object' ? erro : {}) as { code?: unknown; message?: unknown; name?: unknown };
  if (erroDeRede(e)) return 'Sem conexão com a internet. Tente de novo.';
  const codigo = String(e.code ?? '');
  // Id de conversa que não é uuid (link cortado ou digitado).
  if (codigo === '22P02') return 'Conversa não encontrada.';
  const texto = String(e.message ?? '').trim();
  if (ERROS_COM_TEXTO_NOSSO.has(codigo) && texto) {
    // O Postgres também usa 42501 para a tabela sem permissão, com o texto em inglês.
    return /^permission denied/i.test(texto) ? 'Sem acesso às conversas do buffet.' : texto;
  }
  return padrao;
}

// ── Leitura ─────────────────────────────────────────────────────────────────
// Colunas listadas uma a uma: o grant de select do número é por coluna, e
// `select=*` quebraria no dia em que entrar uma coluna sem grant.

const COLUNAS_NUMERO =
  'id, empresa_id, telefone, nome_perfil, status, status_em, status_motivo, robo_ligado, '
  + 'checklist_aceito_em, criado_em, atualizado_em';

const COLUNAS_CONVERSA =
  'id, empresa_id, numero_id, jid, telefone, lid, nome_contato, cliente_id, lead_id, estado, '
  + 'assumida_por, assumida_em, ultima_mensagem_em, ultima_mensagem_previa, ultima_do_cliente_em, '
  + 'ultima_do_cliente_recebida_em, ultima_da_equipe_em, existia_antes, ignorada, criado_em';

const COLUNAS_MENSAGEM =
  'id, conversa_id, wa_id, de_mim, autor, autor_usuario_id, tipo, texto, texto_original, midia, midia_status, '
  + 'responde_a, reacoes, editada_em, apagada_em, status_envio, enviada_em, recebida_em';

// As colunas da rodada 2 (migração 20261001150000: número do buffet, foto do
// contato, edição sem texto). Ficam à parte por causa da reserva abaixo.
const NOVAS_DA_CONVERSA = ['telefone_do_buffet', 'foto_url', 'foto_expira_em', 'foto_buscada_em'];
const NOVAS_DA_MENSAGEM = ['editada_sem_texto'];

/**
 * A tela pode chegar ao banco antes da migração 20261001150000 (o dono abre a
 * tela nova com o banco ainda na rodada 1). O PostgREST recusa a coluna que
 * não existe e a lista inteira cairia junto. Então: pede com as colunas
 * novas; se a recusa for por uma delas, pede de novo sem elas e sem o filtro
 * que depende delas, e a sessão lembra para não pagar a recusa a cada página.
 * Sem as colunas o banco tem um número só, então tirar o filtro de número não
 * mistura nada. Depois de a migração estar no ar, a reserva pode sair.
 */
const semAsNovas = { conversa: false, mensagem: false };

/** Esquece o que a sessão aprendeu sobre as colunas novas (para os testes). */
export function esquecerColunasNovas() {
  semAsNovas.conversa = false;
  semAsNovas.mensagem = false;
}

/** A recusa é por uma das colunas novas? 42703 vem do Postgres; PGRST204 do cache do PostgREST. */
function faltaColunaNova(erro: unknown, novas: string[]): boolean {
  const e = (erro ?? {}) as { code?: unknown; message?: unknown };
  if (e.code !== '42703' && e.code !== 'PGRST204') return false;
  const texto = String(e.message ?? '');
  return novas.some((c) => texto.includes(c));
}

type Resposta = { data: unknown; error: unknown };

async function selecionarComReserva(
  tabela: keyof typeof semAsNovas,
  base: string,
  novas: string[],
  consultar: (colunas: string, comAsNovas: boolean) => PromiseLike<Resposta>,
): Promise<unknown> {
  if (!semAsNovas[tabela]) {
    const r = await consultar(`${base}, ${novas.join(', ')}`, true);
    if (!r.error) return r.data;
    if (!faltaColunaNova(r.error, novas)) throw r.error;
    semAsNovas[tabela] = true;
  }
  const r = await consultar(base, false);
  if (r.error) throw r.error;
  return r.data;
}

export const LIMITE_CONVERSAS = 40;
export const LIMITE_MENSAGENS = 50;
/** O máximo de conversas por pedido de fotos (a função busca uma a uma, com intervalo). */
export const LIMITE_FOTOS = 30;

/** O nível da pessoa logada e o buffet dela na central. */
export async function meuAcessoConversas(): Promise<AcessoConversas> {
  const { data, error } = await db().rpc('whatsapp_meu_acesso');
  if (error) throw error;
  const bruto = (data ?? {}) as Partial<AcessoConversas>;
  const nivel = NIVEIS.includes(bruto.nivel as NivelConversas) ? (bruto.nivel as NivelConversas) : 'nao_ve';
  return {
    nivel,
    // Sem nível não há buffet: a tela não deve nem tentar buscar.
    empresa_id: nivel === 'nao_ve' ? null : (bruto.empresa_id ?? null),
    perfil: bruto.perfil ?? null,
    eh_dono: !!bruto.eh_dono,
  };
}

/** O número do buffet, ou null quando ninguém começou a conectar. */
export async function buscarNumero(): Promise<NumeroWhatsApp | null> {
  const { data, error } = await db().from('whatsapp_numero').select(COLUNAS_NUMERO).maybeSingle();
  if (error) throw error;
  return (data ?? null) as NumeroWhatsApp | null;
}

/**
 * Os números que o buffet já usou: o atual e os anteriores que têm conversa.
 * O atual vem primeiro e os anteriores do mais recente para o mais antigo.
 * Quem chama trata o erro como "um número só" (a função pode ainda não existir
 * no banco): a lista segue no número atual, sem o filtro.
 */
export async function numerosDoBuffet(): Promise<NumeroDoBuffet[]> {
  const { data, error } = await db().rpc('whatsapp_numeros_do_buffet');
  if (error) throw error;
  const linhas = (Array.isArray(data) ? data : []) as Array<Partial<NumeroDoBuffet>>;
  return linhas
    // Sem os dígitos não há como filtrar a lista por ele.
    .filter((n) => typeof n.telefone === 'string' && n.telefone.trim() !== '')
    .map((n) => ({
      telefone: String(n.telefone),
      atual: !!n.atual,
      conversas: Number(n.conversas ?? 0) || 0,
      ultima_mensagem_em: n.ultima_mensagem_em ?? null,
    }))
    .sort((a, b) => {
      if (a.atual !== b.atual) return a.atual ? -1 : 1;
      return Date.parse(b.ultima_mensagem_em ?? '') - Date.parse(a.ultima_mensagem_em ?? '') || 0;
    });
}

/**
 * Tira da busca o que o filtro `or` do PostgREST entende como sintaxe (vírgula,
 * parênteses, aspas) e os curingas: "ana (tia)" viraria filtro quebrado.
 */
export function termoDaBusca(busca: string): string {
  return busca.replace(/[,()"'\\*%:]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
}

/**
 * O cursor da lista: a última conversa da página. A hora sozinha não basta:
 * duas conversas com a última mensagem no mesmo instante, bem na borda da
 * página, fariam a segunda cair no vão (a página seguinte pede "antes deste
 * instante"). O id desempata, na mesma ordem do índice.
 */
export interface CursorDeConversas {
  em: string;
  id: string;
}

/**
 * O cursor das mensagens. A hora do WhatsApp vem em segundos: uma rajada ou
 * um álbum cai no mesmo segundo. recebida_em (a ordem em que chegaram) e o id
 * desempatam, na mesma ordem do índice idx_whatsapp_mensagem_conversa.
 */
export interface CursorDeMensagens {
  em: string;
  recebida: string;
  id: string;
}

export interface OpcoesDaLista {
  /**
   * Só as conversas deste número do buffet. A tela passa o número atual por
   * padrão, ou o anterior escolhido no filtro. Null: sem filtro (o número
   * ainda não tem telefone gravado).
   */
  telefoneDoBuffet?: string | null;
  filtro?: FiltroConversas;
  busca?: string;
  /** Cursor: só as conversas que vêm DEPOIS desta na ordem da lista. */
  antesDe?: CursorDeConversas | null;
  limite?: number;
}

/** O valor entre aspas no filtro `or` do PostgREST: a hora tem ":" e ".". */
const valor = (v: string) => `"${v.replace(/"/g, '')}"`;

/**
 * Uma página da lista, da conversa mais recente para a mais antiga.
 *
 * Conversa sem nenhuma mensagem (a sincronização cria a conversa vazia só para
 * marcar que ela já existia no celular) fica de fora: seria uma linha sem
 * prévia e sem hora. "Não lidas" só pré-filtra aqui (tem de ter mensagem do
 * cliente); comparar com a leitura da pessoa é conta da tela, porque o
 * PostgREST não compara duas colunas.
 */
export async function listarConversas({
  telefoneDoBuffet = null, filtro = 'todas', busca = '', antesDe = null, limite = LIMITE_CONVERSAS,
}: OpcoesDaLista = {}): Promise<Conversa[]> {
  const termo = termoDaBusca(busca);
  const data = await selecionarComReserva('conversa', COLUNAS_CONVERSA, NOVAS_DA_CONVERSA, (colunas, comAsNovas) => {
    let q = db().from('whatsapp_conversa').select(colunas)
      .not('ultima_mensagem_em', 'is', null);
    // Cada número tem as suas conversas. Sem a coluna (banco antes da
    // migração) só existe um número, e o filtro sai junto com ela.
    if (comAsNovas && telefoneDoBuffet) q = q.eq('telefone_do_buffet', telefoneDoBuffet);
    if (filtro === 'aguardando_equipe' || filtro === 'robo' || filtro === 'equipe') q = q.eq('estado', filtro);
    if (filtro === 'nao_lidas') q = q.not('ultima_do_cliente_recebida_em', 'is', null);
    if (termo) {
      const condicoes = [`nome_contato.ilike.*${termo}*`];
      // O telefone é gravado só em dígitos: "(11) 98765" procura "1198765".
      const digitos = soDigitos(termo);
      if (digitos.length >= 3) condicoes.push(`telefone.ilike.*${digitos}*`);
      q = q.or(condicoes.join(','));
    }
    // O PostgREST junta com "e" os dois `or` (o da busca e o do cursor).
    if (antesDe) {
      q = q.or(`ultima_mensagem_em.lt.${valor(antesDe.em)},`
        + `and(ultima_mensagem_em.eq.${valor(antesDe.em)},id.lt.${valor(antesDe.id)})`);
    }
    // nullsFirst: false é o "desc nulls last" do índice da lista: o desc puro
    // do Postgres põe os nulos primeiro e não usaria o índice (os nulos já
    // estão fora pelo filtro acima, então a ordem não muda).
    return q
      .order('ultima_mensagem_em', { ascending: false, nullsFirst: false })
      .order('id', { ascending: false })
      .limit(limite);
  });
  return (data ?? []) as Conversa[];
}

/** Até onde a pessoa logada leu cada conversa. A RLS só devolve as linhas dela. */
export async function minhasLeituras(ids: string[]): Promise<Record<string, string>> {
  if (!ids.length) return {};
  const { data, error } = await db().from('whatsapp_leitura')
    .select('conversa_id, lida_ate').in('conversa_id', ids);
  if (error) throw error;
  const mapa: Record<string, string> = {};
  ((data ?? []) as Array<{ conversa_id: string; lida_ate: string }>)
    .forEach((l) => { mapa[l.conversa_id] = l.lida_ate; });
  return mapa;
}

/** No máximo de ids por chamada da contagem (o mesmo limite da RPC). */
export const LIMITE_CONTAGEM = 200;

/**
 * A RPC da contagem ainda não existe neste banco (a migração 20261014120000
 * não foi aplicada): a sessão lembra para não pagar a recusa a cada página.
 */
let semContagem = false;

/** Esquece o que a sessão aprendeu sobre a contagem (para os testes). */
export function esquecerContagem() {
  semContagem = false;
}

/**
 * Quantas mensagens não lidas cada conversa tem, para a pessoa logada: uma
 * chamada para a página inteira, nunca uma por linha. A RPC só devolve as
 * conversas do buffet de quem chama e conta até 100 por conversa.
 *
 * Nunca derruba a lista: a função que não existe (o banco antes da migração)
 * ou que falha devolve null, e a tela fica como antes (o círculo sem número).
 */
export async function contarNaoLidas(ids: string[]): Promise<Record<string, number> | null> {
  if (!ids.length || semContagem) return null;
  try {
    const { data, error } = await db().rpc('whatsapp_contar_nao_lidas', { p_conversas: ids.slice(0, LIMITE_CONTAGEM) });
    if (error) {
      if (centralIndisponivel(error)) semContagem = true;
      return null;
    }
    const mapa: Record<string, number> = {};
    ((Array.isArray(data) ? data : []) as Array<{ conversa_id?: unknown; qtd?: unknown }>).forEach((l) => {
      const n = Number(l.qtd);
      if (typeof l.conversa_id === 'string' && Number.isFinite(n) && n >= 0) mapa[l.conversa_id] = n;
    });
    return mapa;
  } catch {
    return null;
  }
}

/**
 * Uma página da lista já com a leitura de cada conversa e quantas mensagens
 * ela tem sem ler: é o que a tela mostra. A leitura e a contagem saem juntas,
 * uma chamada de cada por página. O tempo real busca a página de novo quando
 * chega mensagem, e a contagem vem junto.
 */
export async function paginaDeConversas(opcoes: OpcoesDaLista = {}): Promise<ConversaComLeitura[]> {
  const conversas = await listarConversas(opcoes);
  const ids = conversas.map((c) => c.id);
  const [lidas, contagem] = await Promise.all([minhasLeituras(ids), contarNaoLidas(ids)]);
  return conversas.map((c) => {
    const linha: ConversaComLeitura = { ...c, lida_ate: lidas[c.id] ?? null };
    // Conversa que a RPC não devolveu fica sem número (não é zero).
    if (contagem && contagem[c.id] !== undefined) linha.nao_lidas = contagem[c.id];
    return linha;
  });
}

/** O cursor da próxima página, ou undefined quando a última veio incompleta. */
export function proximaPaginaDeConversas(ultima: Conversa[], limite = LIMITE_CONVERSAS): CursorDeConversas | undefined {
  if (ultima.length < limite) return undefined;
  const c = ultima[ultima.length - 1];
  return c?.ultima_mensagem_em ? { em: c.ultima_mensagem_em, id: c.id } : undefined;
}

export async function buscarConversa(id: string): Promise<Conversa | null> {
  const data = await selecionarComReserva('conversa', COLUNAS_CONVERSA, NOVAS_DA_CONVERSA, (colunas) =>
    db().from('whatsapp_conversa').select(colunas).eq('id', id).maybeSingle());
  return (data ?? null) as Conversa | null;
}

/** Da mais nova para a mais antiga (a tela inverte para ler de cima para baixo). */
export async function listarMensagens(
  conversaId: string,
  { antesDe = null, limite = LIMITE_MENSAGENS }: { antesDe?: CursorDeMensagens | null; limite?: number } = {},
): Promise<Mensagem[]> {
  const data = await selecionarComReserva('mensagem', COLUNAS_MENSAGEM, NOVAS_DA_MENSAGEM, (colunas) => {
    let q = db().from('whatsapp_mensagem').select(colunas).eq('conversa_id', conversaId);
    if (antesDe) {
      const em = valor(antesDe.em);
      const recebida = valor(antesDe.recebida);
      q = q.or(`enviada_em.lt.${em},`
        + `and(enviada_em.eq.${em},recebida_em.lt.${recebida}),`
        + `and(enviada_em.eq.${em},recebida_em.eq.${recebida},id.lt.${valor(antesDe.id)})`);
    }
    return q
      .order('enviada_em', { ascending: false })
      .order('recebida_em', { ascending: false })
      .order('id', { ascending: false })
      .limit(limite);
  });
  return (data ?? []) as Mensagem[];
}

export function proximaPaginaDeMensagens(ultima: Mensagem[], limite = LIMITE_MENSAGENS): CursorDeMensagens | undefined {
  if (ultima.length < limite) return undefined;
  const m = ultima[ultima.length - 1];
  return m ? { em: m.enviada_em, recebida: m.recebida_em ?? m.enviada_em, id: m.id } : undefined;
}

/**
 * Nome de quem respondeu pelo Regra+ (autor_usuario_id é o id do login).
 * Falhar aqui não pode derrubar a conversa: a bolha cai em "Equipe".
 */
export async function nomesDaEquipe(): Promise<Record<string, string>> {
  const { data, error } = await db().from('usuario')
    .select('auth_user_id, nome').not('auth_user_id', 'is', null);
  if (error) return {};
  const mapa: Record<string, string> = {};
  ((data ?? []) as Array<{ auth_user_id: string; nome: string }>)
    .forEach((u) => { mapa[u.auth_user_id] = u.nome; });
  return mapa;
}

/** Endereço do arquivo da mensagem, válido por 5 minutos (o bucket é fechado). */
export async function urlDaMidia(caminho: string): Promise<string> {
  const { data, error } = await supabase.storage.from('whatsapp-midia').createSignedUrl(caminho, 300);
  if (error || !data?.signedUrl) throw error ?? new Error('Arquivo indisponível');
  return data.signedUrl;
}

// ── Escrita (sempre por RPC ou Edge Function) ───────────────────────────────

export async function marcarLida(conversaId: string): Promise<void> {
  const { error } = await db().rpc('whatsapp_marcar_lida', { p_conversa: conversaId });
  if (error) throw error;
}

/**
 * A conversa aberta sai de "não lida" na lista sem esperar outra busca. O
 * instante é o maior entre o relógio do aparelho e a chegada da última
 * mensagem do cliente: com o relógio atrasado, o ponto continuaria aceso.
 */
export function marcarLidaNoCache(qc: QueryClient, empresa: string | null | undefined, conversaId: string) {
  qc.setQueriesData<InfiniteData<ConversaComLeitura[]>>(
    { queryKey: chavesConversas.listas(empresa) },
    (velho) => {
      if (!velho) return velho;
      return {
        ...velho,
        pages: velho.pages.map((pagina) => pagina.map((c) => {
          if (c.id !== conversaId) return c;
          const agora = new Date().toISOString();
          const chegou = c.ultima_do_cliente_recebida_em ?? c.ultima_do_cliente_em;
          const ate = chegou && Date.parse(chegou) > Date.parse(agora) ? chegou : agora;
          // Lida: o número do círculo zera junto (sem número, segue sem).
          return c.nao_lidas === undefined ? { ...c, lida_ate: ate } : { ...c, lida_ate: ate, nao_lidas: 0 };
        })),
      };
    },
  );
}

export async function definirNivel(memberId: string, nivel: NivelConversas): Promise<void> {
  const { error } = await db().rpc('whatsapp_definir_nivel', { p_member: memberId, p_nivel: nivel });
  if (error) throw error;
}

export async function niveisDaEquipe(): Promise<NivelDaPessoa[]> {
  const { data, error } = await db().rpc('whatsapp_niveis_da_equipe');
  if (error) throw error;
  return ((data ?? []) as NivelDaPessoa[]).map((p) => ({
    ...p,
    nivel: NIVEIS.includes(p.nivel) ? p.nivel : 'nao_ve',
    tem_login: !!p.tem_login,
  }));
}

export type AcaoDoNumero =
  | 'status' | 'aceitar_checklist' | 'conectar' | 'codigo_pareamento' | 'desconectar' | 'apagar'
  | 'trocar_numero' | 'fotos';

/** Resposta de `status` (e o formato geral do número vindo da função). */
export interface RespostaDoStatus {
  existe: boolean;
  status?: StatusNumero;
  telefone?: string | null;
  nome_perfil?: string | null;
  status_em?: string | null;
  status_motivo?: string | null;
  checklist_aceito_em?: string | null;
}

/** Resposta de `conectar`: o QR (quando ainda não conectou) ou já conectado. */
export interface RespostaDoConectar {
  status: StatusNumero;
  qr_base64?: string | null;
  qr_texto?: string | null;
}

/**
 * Chama a Edge Function do número. O buffet nunca vai no corpo: a função usa o
 * de quem chamou. O erro que ela devolve (`{ erro }`) chega legível à tela.
 */
export async function invocarNumero<T = Record<string, unknown>>(
  acao: AcaoDoNumero, extra: Record<string, unknown> = {},
): Promise<T> {
  const { data, error } = await supabase.functions.invoke('whatsapp-instancia', { body: { acao, ...extra } });
  if (error) {
    let mensagem = '';
    const contexto = (error as { context?: unknown }).context as Response | undefined;
    if (contexto && typeof contexto.json === 'function') {
      try {
        const corpo = await contexto.clone().json();
        mensagem = corpo?.erro ?? corpo?.error ?? '';
      } catch { /* corpo que não é JSON: fica a mensagem padrão */ }
      if (!mensagem && contexto.status === 404) mensagem = 'A conexão com o WhatsApp ainda não está disponível.';
    }
    if (!mensagem && error.name === 'FunctionsFetchError') {
      mensagem = 'Não foi possível falar com o servidor do WhatsApp. Tente de novo em instantes.';
    }
    throw new Error(mensagem || error.message || 'Falha na operação');
  }
  const corpo = data as { erro?: string } | null;
  if (corpo?.erro) throw new Error(corpo.erro);
  return data as T;
}

/**
 * Solta o celular conectado para ler o QR com outro. As conversas do número
 * que sai ficam guardadas (cada conversa leva o número do buffet em que
 * aconteceu) e aparecem no filtro de número. A função zera o checklist
 * (decisão do dono, 01/10/2026: cada número novo passa por ele inteiro):
 * depois a tela mostra o checklist e só então chama o `conectar` para o QR.
 */
export async function trocarNumero(): Promise<void> {
  await invocarNumero('trocar_numero');
}

/** Resposta da ação `fotos`. */
export interface RespostaDasFotos {
  atualizadas: number;
  sem_foto: number;
}

/**
 * Pede ao servidor a foto de perfil destas conversas (até 30 por vez; a
 * função confere o buffet de cada uma e busca só as que precisam).
 *
 * `naoAbriu`: a foto guardada não carregou no navegador. A URL do WhatsApp
 * morre antes do vencimento quando o contato troca a foto, e pela regra de
 * sempre o servidor só buscaria outra depois dele (uns 10 dias). Com o aviso,
 * ele busca mesmo com a foto no prazo (no máximo uma vez por hora).
 */
export async function buscarFotos(ids: string[], { naoAbriu = false }: { naoAbriu?: boolean } = {}): Promise<RespostaDasFotos> {
  const conversas = [...new Set(ids)].slice(0, LIMITE_FOTOS);
  if (!conversas.length) return { atualizadas: 0, sem_foto: 0 };
  const r = await invocarNumero<Partial<RespostaDasFotos>>('fotos', naoAbriu ? { conversas, nao_abriu: true } : { conversas });
  return { atualizadas: Number(r?.atualizadas ?? 0) || 0, sem_foto: Number(r?.sem_foto ?? 0) || 0 };
}

// ── Apresentação (puro, testável) ───────────────────────────────────────────

/**
 * A conversa tem mensagem do cliente depois do que a pessoa leu. Compara a
 * CHEGADA ao Regra+ com a leitura, as duas no relógio do banco: a mensagem que
 * o cliente mandou às 10:10 e só chegou às 11:00 (a VPS caiu) acende o ponto
 * de quem abriu a conversa às 10:30. A hora do WhatsApp fica só de reserva.
 */
export function naoLida(c: {
  ultima_do_cliente_em: string | null;
  ultima_do_cliente_recebida_em?: string | null;
  lida_ate?: string | null;
}): boolean {
  const chegou = c.ultima_do_cliente_recebida_em ?? c.ultima_do_cliente_em;
  if (!chegou) return false;
  if (!c.lida_ate) return true;
  return Date.parse(chegou) > Date.parse(c.lida_ate);
}

/** Dígitos gravados (com DDI) no formato de tela: `(11) 98765-4321`. */
export function telefoneNaTela(digitos: string | null | undefined): string {
  const d = soDigitos(digitos ?? '');
  if (!d) return '';
  return formatarTelefone(`+${d}`) || d;
}

/** O nome que o WhatsApp mandou, ou o telefone, ou um rótulo neutro (contato só com LID). */
export function nomeDaConversa(c: Pick<Conversa, 'nome_contato' | 'telefone'>): string {
  return c.nome_contato?.trim() || telefoneNaTela(c.telefone) || 'Contato sem número';
}

/**
 * O que vai no círculo quando não há foto: as iniciais do nome (a primeira e a
 * última palavra que começam com letra: "Ana Souza" vira "AS"), ou os dois
 * últimos dígitos do telefone, ou nada (a tela põe o ícone de pessoa).
 */
export function iniciaisDoContato(
  nomeContato: string | null | undefined,
  telefone: string | null | undefined,
): string | null {
  const palavras = (nomeContato ?? '').trim().split(/\s+/)
    .map((p) => p.replace(/[^\p{L}\p{N}]/gu, ''))
    .filter((p) => /^\p{L}/u.test(p));
  if (palavras.length) {
    const ultima = palavras.length > 1 ? palavras[palavras.length - 1].charAt(0) : '';
    return (palavras[0].charAt(0) + ultima).toLocaleUpperCase('pt-BR');
  }
  const d = soDigitos(telefone ?? '');
  return d.length >= 2 ? d.slice(-2) : null;
}

const UM_DIA_MS = 24 * 60 * 60 * 1000;

/**
 * A foto guardada ainda vale. O endereço do WhatsApp vence (o servidor grava
 * quando, pelo próprio endereço); vencida ela nem é pedida ao navegador.
 */
export function fotoValida(
  c: Pick<Conversa, 'foto_url' | 'foto_expira_em'>,
  agora: number = Date.now(),
): boolean {
  if (!c.foto_url) return false;
  if (!c.foto_expira_em) return true;
  const vence = Date.parse(c.foto_expira_em);
  return Number.isNaN(vence) || vence > agora;
}

/**
 * A conversa precisa que o servidor procure a foto: não tem uma que valha e
 * ninguém procurou nas últimas 24 horas (o contato que esconde a foto não é
 * perguntado de novo a cada tela). Sem a coluna (banco antes da migração,
 * foto_buscada_em undefined) nunca: o servidor não teria onde gravar.
 */
export function precisaDeFoto(
  c: Pick<Conversa, 'foto_url' | 'foto_expira_em' | 'foto_buscada_em'>,
  agora: number = Date.now(),
): boolean {
  if (c.foto_buscada_em === undefined) return false;
  if (fotoValida(c, agora)) return false;
  if (!c.foto_buscada_em) return true;
  const buscada = Date.parse(c.foto_buscada_em);
  return Number.isNaN(buscada) || agora - buscada > UM_DIA_MS;
}

/** O filtro de número: só existe quando o buffet já usou mais de um. */
export interface FiltroDeNumero {
  /** Os dígitos do número atual: é o padrão da lista (o "todos" do FiltroDropdown). */
  atual: string | null;
  rotuloAtual: string;
  anteriores: Array<{ value: string; label: string }>;
}

/**
 * As opções do filtro de número. Com um número só (ou sem a função no banco)
 * não há filtro: a lista é a do número atual e pronto.
 */
export function filtroDeNumero(
  numeros: NumeroDoBuffet[] | null | undefined,
  telefoneAtual: string | null | undefined,
): FiltroDeNumero | null {
  // O número da linha do whatsapp_numero manda: logo depois de uma troca, a
  // lista dos números pode ainda estar velha (com o anterior marcado como
  // atual) e a tela não pode mostrar as conversas dele como se fossem do novo.
  const atual = telefoneAtual || numeros?.find((n) => n.atual)?.telefone || null;
  const anteriores = (numeros ?? []).filter((n) => n.telefone !== atual);
  if (!anteriores.length) return null;
  const tel = telefoneNaTela(atual);
  return {
    atual,
    rotuloAtual: tel ? `Número atual · ${tel}` : 'Número atual',
    anteriores: anteriores.map((n) => ({
      value: n.telefone,
      label: `${telefoneNaTela(n.telefone) || n.telefone} · anterior`,
    })),
  };
}

/**
 * De qual número do buffet a lista mostra as conversas: o anterior escolhido
 * no filtro (se ele ainda está entre as opções) ou o atual.
 */
export function telefoneDaLista(
  filtro: FiltroDeNumero | null,
  escolhido: string | null | undefined,
  telefoneAtual: string | null | undefined,
): string | null {
  if (filtro && escolhido && filtro.anteriores.some((o) => o.value === escolhido)) return escolhido;
  return filtro?.atual ?? telefoneAtual ?? null;
}

/** A conversa aconteceu num número que o buffet não usa mais. */
export function doNumeroAnterior(
  c: Pick<Conversa, 'telefone_do_buffet'> | null | undefined,
  telefoneAtual: string | null | undefined,
): boolean {
  return !!c?.telefone_do_buffet && !!telefoneAtual && c.telefone_do_buffet !== telefoneAtual;
}

/** O mesmo rótulo que o gatilho do banco grava na prévia quando não há texto. */
export const ROTULO_DO_TIPO: Record<TipoMensagem, string> = {
  texto: 'Mensagem',
  audio: 'Áudio',
  imagem: 'Foto',
  documento: 'Documento',
  video: 'Vídeo',
  figurinha: 'Figurinha',
  localizacao: 'Localização',
  contato: 'Contato',
  enquete: 'Enquete',
  outro: 'Mensagem',
};

/** A prévia é só o rótulo de um tipo ("Áudio")? Então a lista põe o ícone dele. */
export function tipoDaPrevia(previa: string | null | undefined): TipoMensagem | null {
  if (!previa) return null;
  const achado = (Object.entries(ROTULO_DO_TIPO) as Array<[TipoMensagem, string]>)
    .find(([tipo, rotulo]) => tipo !== 'texto' && tipo !== 'outro' && rotulo === previa.trim());
  return achado ? achado[0] : null;
}

const primeiraMaiuscula = (s: string) => s.charAt(0).toLocaleUpperCase('pt-BR') + s.slice(1);

// À mão: o formato curto do date-fns em português tira o acento ("sab").
const DIA_DA_SEMANA_CURTO = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

/**
 * Hora curta da lista: "14:32" hoje, "Ontem", o dia da semana até seis dias
 * atrás ("Seg") e a data depois disso.
 */
export function horaCurta(iso: string | null | undefined, agora: Date = new Date()): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  if (isSameDay(d, agora)) return format(d, 'HH:mm');
  if (isSameDay(d, subDays(agora, 1))) return 'Ontem';
  const dias = differenceInCalendarDays(agora, d);
  if (dias > 1 && dias < 7) return DIA_DA_SEMANA_CURTO[d.getDay()];
  return format(d, isSameYear(d, agora) ? 'dd/MM' : 'dd/MM/yy');
}

/** O separador de dia dentro da conversa: "Hoje", "Ontem", "Segunda-feira", "29 de setembro". */
export function rotuloDoDia(iso: string, agora: Date = new Date()): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  if (isSameDay(d, agora)) return 'Hoje';
  if (isSameDay(d, subDays(agora, 1))) return 'Ontem';
  const dias = differenceInCalendarDays(agora, d);
  if (dias > 1 && dias < 7) return primeiraMaiuscula(format(d, 'EEEE', { locale: ptBR }));
  return format(d, isSameYear(d, agora) ? "d 'de' MMMM" : "d 'de' MMMM 'de' yyyy", { locale: ptBR });
}

/** Chave do dia no fuso do aparelho, para agrupar as bolhas. */
export const chaveDoDia = (iso: string) => format(new Date(iso), 'yyyy-MM-dd');

/**
 * O rótulo pequeno de quem escreveu, nas bolhas da direita. Cliente e sistema
 * não têm: o lado da bolha (ou o aviso centralizado) já diz.
 */
export function rotuloDoAutor(
  m: Pick<Mensagem, 'autor' | 'autor_usuario_id'>,
  nomeDe?: (usuarioId: string) => string | null | undefined,
): string | null {
  switch (m.autor) {
    case 'robo': return 'Robô';
    case 'equipe_celular': return 'Pelo celular';
    case 'equipe_painel': return (m.autor_usuario_id && nomeDe?.(m.autor_usuario_id)) || 'Equipe';
    case 'automacao': return 'Automação';
    default: return null;
  }
}

/**
 * O motivo que o servidor grava no número pareado que caiu e está voltando
 * sozinho: o status continua conectado (não é caso de ler o QR de novo). O
 * mesmo texto de MOTIVO_RECONECTANDO em supabase/functions/_shared/whatsapp-mensagem.ts.
 */
export const MOTIVO_RECONECTANDO = 'Reconectando';

/** O número conectado que está religando sozinho. */
export const reconectando = (numero: Pick<NumeroWhatsApp, 'status'> & { status_motivo?: string | null } | null | undefined) =>
  numero?.status === 'conectado' && numero.status_motivo === MOTIVO_RECONECTANDO;

/**
 * O número conectado sem o checklist aceito: outro celular foi conectado sem
 * passar por "Trocar de número" e o servidor zerou o aceite ao achar a troca
 * (o checklist vale para cada número novo). O número continua recebendo; só
 * quem administra vê a pendência e confirma o checklist dele.
 */
export const checklistPendente = (
  numero: (Pick<NumeroWhatsApp, 'status'> & { checklist_aceito_em?: string | null }) | null | undefined,
) => !!numero && statusNaTela(numero.status) === 'conectado' && !numero.checklist_aceito_em;

/**
 * O status como a tela mostra. A trava de número saiu: a linha que ainda
 * estiver `numero_diferente` (a migração 20261001150000 converte) é só um
 * número desconectado.
 */
export function statusNaTela(status: StatusNumero | null | undefined): StatusNumero {
  if (!status) return 'nao_conectado';
  return status === 'numero_diferente' ? 'desconectado' : status;
}

/** O texto do chip de status do número, no topo da lista. */
export function rotuloDoStatus(
  numero: (Pick<NumeroWhatsApp, 'status' | 'telefone'> & { status_motivo?: string | null }) | null | undefined,
): string {
  switch (statusNaTela(numero?.status)) {
    case 'conectado': {
      if (reconectando(numero)) return 'Reconectando';
      const tel = telefoneNaTela(numero.telefone);
      return tel ? `Conectado · ${tel}` : 'Conectado';
    }
    case 'aguardando_qr': return 'Aguardando QR';
    case 'desconectado': return 'Desconectado';
    case 'recusado': return 'Conexão recusada';
    default: return 'Não conectado';
  }
}

/** As opções do filtro. As do robô só existem com o robô ligado no número. */
export function opcoesDoFiltro(roboLigado: boolean): Array<{ value: FiltroConversas; label: string }> {
  const opcoes: Array<{ value: FiltroConversas; label: string }> = [{ value: 'nao_lidas', label: 'Não lidas' }];
  // Sem robô toda conversa está "com a equipe": as três opções de estado
  // mostrariam exatamente a lista inteira.
  if (roboLigado) {
    opcoes.push(
      { value: 'aguardando_equipe', label: 'Aguardando a equipe' },
      { value: 'robo', label: 'Com o robô' },
      { value: 'equipe', label: 'Com a equipe' },
    );
  }
  return opcoes;
}

// ── Caixa de entrada (abas, linha da lista e painel do contato) ─────────────

/** Todas as abas da lista, na ordem: "Todas" primeiro, depois as do filtro. */
export function abasDaLista(roboLigado: boolean): FiltroConversas[] {
  return ['todas', ...opcoesDoFiltro(roboLigado).map((o) => o.value)];
}

/** O rótulo curto da aba (o completo, de opcoesDoFiltro, vai no title). */
export const ROTULO_CURTO_DO_FILTRO: Record<FiltroConversas, string> = {
  todas: 'Todas',
  nao_lidas: 'Não lidas',
  aguardando_equipe: 'Aguardando',
  robo: 'Robô',
  equipe: 'Equipe',
};

/** Uma lista já carregada: as linhas e se o banco tem mais páginas dela. */
export interface ListaCarregada {
  conversas: ConversaComLeitura[];
  temMais: boolean;
}

/** A conversa entra nesta aba? (o mesmo corte do banco mais a conta da não lida). */
function entraNaAba(c: ConversaComLeitura, filtro: FiltroConversas): boolean {
  if (filtro === 'todas') return true;
  if (filtro === 'nao_lidas') return naoLida(c);
  return c.estado === filtro;
}

/** "12", "40+" ou nada. Mais que 99 vira "99+". */
function numeroDaAba(n: number, temMais: boolean): string | undefined {
  if (temMais && n === 0) return undefined;
  if (n > 99) return '99+';
  return temMais ? `${n}+` : String(n);
}

/** O número do círculo da conversa: "1" a "99", ou "99+". */
export function numeroDoCirculo(n: number): string {
  return n > 99 ? '99+' : String(n);
}

/**
 * O número da aba "Não lidas". Com a contagem de todas as não lidas da lista
 * (a RPC no ar), é a SOMA das mensagens não lidas; a conversa que bateu o teto
 * da RPC (100) vira "pelo menos". Sem a contagem de alguma, volta a ser o
 * número de conversas não lidas, como antes.
 */
function numeroDasNaoLidas(lista: ListaCarregada): string | undefined {
  const naoLidas = lista.conversas.filter(naoLida);
  const comNumero = naoLidas.filter((c) => typeof c.nao_lidas === 'number' && c.nao_lidas > 0);
  if (!naoLidas.length || comNumero.length !== naoLidas.length) return numeroDaAba(naoLidas.length, lista.temMais);
  const soma = comNumero.reduce((total, c) => total + (c.nao_lidas as number), 0);
  const noTeto = comNumero.some((c) => (c.nao_lidas as number) >= 100);
  return numeroDaAba(soma, lista.temMais || noTeto);
}

/**
 * O número de cada aba, só com o que já está carregado: a lista NÃO faz
 * consulta a mais para contar. A aba aberta conta as linhas dela ("40+"
 * quando há mais páginas). A aba de outra lista já carregada (e ainda em dia
 * no cache) conta a dela. Sem isso, as abas saem da lista "Todas" carregada:
 * completa, o número é exato; pela metade, é "pelo menos" ("3+"), e zero pela
 * metade fica sem número (pode haver mais para trás).
 */
export function contagemDasAbas(
  filtro: FiltroConversas,
  aberta: ListaCarregada,
  outras: Partial<Record<FiltroConversas, ListaCarregada>> = {},
): Partial<Record<FiltroConversas, string>> {
  const listas: Partial<Record<FiltroConversas, ListaCarregada>> = { ...outras, [filtro]: aberta };
  const todas = listas.todas;
  const contagem: Partial<Record<FiltroConversas, string>> = {};
  (['todas', 'nao_lidas', 'aguardando_equipe', 'robo', 'equipe'] as FiltroConversas[]).forEach((f) => {
    const fonte = listas[f] ?? todas;
    const valor = !fonte
      ? undefined
      : f === 'nao_lidas'
        ? numeroDasNaoLidas(fonte)
        : numeroDaAba(fonte.conversas.filter((c) => entraNaAba(c, f)).length, fonte.temMais);
    if (valor !== undefined) contagem[f] = valor;
  });
  return contagem;
}

/** Iguais no relógio, mesmo que o texto venha com outro formato (Z ou +00:00). */
const mesmoInstante = (a: string | null | undefined, b: string | null | undefined) =>
  !!a && !!b && Date.parse(a) === Date.parse(b);

/**
 * Quem mandou a última mensagem, para o ícone da linha. A conversa guarda a
 * hora da última de cada lado (o gatilho do banco): a última mensagem é do
 * cliente quando a hora dela é a última do cliente, e da equipe quando é a
 * última da equipe. O resto só pode ser robô quando o robô está ligado e
 * atendendo; fora disso (mensagem da sincronização, aviso, automação) não dá
 * para dizer, e a linha fica sem ícone em vez de chutar.
 */
export function quemMandouAUltima(
  c: Pick<Conversa, 'ultima_mensagem_em' | 'ultima_do_cliente_em' | 'ultima_da_equipe_em' | 'estado'>,
  roboLigado: boolean,
): 'cliente' | 'equipe' | 'robo' | null {
  if (!c.ultima_mensagem_em) return null;
  if (mesmoInstante(c.ultima_mensagem_em, c.ultima_do_cliente_em)) return 'cliente';
  if (mesmoInstante(c.ultima_mensagem_em, c.ultima_da_equipe_em)) return 'equipe';
  return roboLigado && c.estado === 'robo' ? 'robo' : null;
}

/** Quem está com a conversa (só faz sentido com o robô ligado no número). */
export const ROTULO_DO_ESTADO: Record<EstadoConversa, string> = {
  robo: 'Com o robô',
  aguardando_equipe: 'Aguardando a equipe',
  equipe: 'Com a equipe',
};

/** "Hoje, 14:32", "Ontem, 09:10", "29 de setembro, 18:00" (o dia como no separador da conversa). */
export function diaEHora(iso: string | null | undefined, agora: Date = new Date()): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${rotuloDoDia(iso, agora)}, ${format(d, 'HH:mm')}`;
}

/** O QR vem ora em base64 puro, ora já com o prefixo data-URI. */
export function srcDoQr(base64: string | null | undefined): string | null {
  if (!base64) return null;
  return base64.startsWith('data:') ? base64 : `data:image/png;base64,${base64}`;
}
