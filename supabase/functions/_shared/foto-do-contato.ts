// Central de conversas: a foto de perfil do contato (rodada 2, 01/10/2026).
//
// Usado pelas duas funções: a whatsapp-entrada busca a foto depois de gravar a
// mensagem nova do cliente, e a whatsapp-instancia (ação fotos) busca as que a
// tela pediu ao mostrar a lista. A regra é uma só, e mora aqui.
//
// DE ONDE VEM: POST /chat/fetchProfilePictureUrl/<instância> { number } na
// Evolution 2.3.7, que devolve { wuid, profilePictureUrl }. Sem foto (o
// contato esconde pela privacidade), instância caída ou tempo esgotado, ela
// devolve profilePictureUrl nulo com 200: nulo não prova privacidade, por isso
// a nova tentativa depois de 24 horas.
//
// A URL É DO WHATSAPP (pps.whatsapp.net) E VENCE: o parâmetro `oe` é o
// vencimento em segundos Unix, em hexadecimal (uns 10 dias depois). A tela usa
// a URL direto, com referrerPolicy no-referrer; vencida, pede de novo.
//
// A FOTO QUE NÃO ABRIU NO NAVEGADOR: a URL pode morrer antes do `oe` (o
// contato trocou ou tirou a foto). Pela regra de sempre ela ainda "vale" e só
// seria buscada de novo depois do vencimento, uns 10 dias com o círculo das
// iniciais. A tela avisa (naoAbriu) e a busca passa a valer uma hora depois da
// última, mesmo com a foto dentro do prazo.
//
// NUNCA ATRASA NEM DERRUBA O QUE IMPORTA: quem chama roda isto depois de
// gravar a mensagem, e qualquer erro vira "falhou" (a busca volta a valer na
// próxima mensagem).
import type { Evo } from "./evolution.ts";

/** Uma busca por conversa a cada 24 horas, com foto ou sem. */
export const PRAZO_ENTRE_BUSCAS_MS = 24 * 60 * 60_000;
/** A foto que não abriu no navegador: uma busca por conversa a cada hora. */
export const PRAZO_SE_NAO_ABRIU_MS = 60 * 60_000;
/** Quanto a foto vale quando a URL não diz (sem o `oe`). */
export const VALIDADE_PADRAO_MS = 7 * 24 * 60 * 60_000;
/** O `oe` que passar disto é desconfiado: vale o padrão. */
const VALIDADE_MAXIMA_MS = 60 * 24 * 60 * 60_000;
/** O Baileys espera até 60 s pela foto; aqui, 10. */
export const TEMPO_DA_BUSCA_MS = 10_000;
/** A URL que cabe no banco (o check de foto_url). */
const TAMANHO_MAXIMO_DA_URL = 2048;

/** As colunas da conversa que a regra lê. */
export const COLUNAS_DA_FOTO = "id, telefone, lid, foto_url, foto_expira_em, foto_buscada_em";

export interface ConversaDaFoto {
  id: string;
  telefone: string | null;
  lid: string | null;
  foto_url: string | null;
  foto_expira_em: string | null;
  foto_buscada_em: string | null;
}

/** O pedaço do cliente do Supabase que isto usa (o mesmo nas duas funções e
 *  no banco falso do teste). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Banco = { from: (tabela: string) => any };

const quando = (v: string | null | undefined) => (v ? Date.parse(v) : NaN);

/** A foto que está lá ainda vale? */
export function fotoValida(c: Pick<ConversaDaFoto, "foto_url" | "foto_expira_em">, agora = new Date()): boolean {
  if (!c.foto_url) return false;
  const vence = quando(c.foto_expira_em);
  return Number.isFinite(vence) && vence > agora.getTime();
}

/** Quem chama diz se a tela viu a foto falhar (ver o começo do arquivo). */
export interface OpcoesDaBusca {
  naoAbriu?: boolean;
}

/** O intervalo mínimo entre duas buscas desta conversa. naoAbriu só vale para
 *  a conversa que tem foto: sem foto não há o que falhar no navegador. */
function prazoDaBusca(c: Pick<ConversaDaFoto, "foto_url">, opcoes: OpcoesDaBusca): number {
  return opcoes.naoAbriu && c.foto_url ? PRAZO_SE_NAO_ABRIU_MS : PRAZO_ENTRE_BUSCAS_MS;
}

/** Precisa buscar: sem foto válida (ou com a foto que não abriu na tela) e sem
 *  busca dentro do prazo (24 horas; uma hora para a que não abriu). */
export function precisaBuscarFoto(
  c: Omit<ConversaDaFoto, "id" | "telefone" | "lid">,
  agora = new Date(),
  opcoes: OpcoesDaBusca = {},
): boolean {
  const naoAbriu = !!opcoes.naoAbriu && !!c.foto_url;
  if (!naoAbriu && fotoValida(c, agora)) return false;
  const buscada = quando(c.foto_buscada_em);
  return !Number.isFinite(buscada) || buscada < agora.getTime() - prazoDaBusca(c, opcoes);
}

/** A URL da foto que a Evolution devolveu, se for uma URL https que caiba no
 *  banco. Qualquer outra coisa conta como sem foto. */
export function urlDaFoto(corpo: unknown): string | null {
  const c = corpo && typeof corpo === "object" && !Array.isArray(corpo) ? corpo as Record<string, unknown> : {};
  const url = typeof c.profilePictureUrl === "string" ? c.profilePictureUrl.trim() : "";
  if (!url || url.length > TAMANHO_MAXIMO_DA_URL || !/^https:\/\/[^\s"'<>]+$/.test(url)) return null;
  try {
    return new URL(url).protocol === "https:" ? url : null;
  } catch {
    return null;
  }
}

/** Quando a foto vence: o `oe` da URL (hexadecimal, em segundos), se for uma
 *  data plausível no futuro; senão daqui a 7 dias. */
export function vencimentoDaFoto(url: string, agora = new Date()): Date {
  let oe: string | null = null;
  try {
    oe = new URL(url).searchParams.get("oe");
  } catch {
    oe = null;
  }
  if (oe && /^[0-9a-f]{1,12}$/i.test(oe)) {
    const ms = parseInt(oe, 16) * 1000;
    if (ms > agora.getTime() && ms <= agora.getTime() + VALIDADE_MAXIMA_MS) return new Date(ms);
  }
  return new Date(agora.getTime() + VALIDADE_PADRAO_MS);
}

/** Para quem se pede a foto: o jid completo (com o domínio, a Evolution não
 *  mexe no número; só os dígitos passariam pela regra do nono dígito dela). */
export function jidDaFoto(c: Pick<ConversaDaFoto, "telefone" | "lid">): string | null {
  if (c.telefone) return `${c.telefone}@s.whatsapp.net`;
  if (c.lid) return `${c.lid}@lid`;
  return null;
}

export type ResultadoDaFoto = "atualizada" | "sem_foto" | "pulada" | "falhou";

/**
 * Busca a foto de uma conversa e grava. Antes, PEGA a busca: grava
 * foto_buscada_em só se ninguém buscou dentro do prazo (duas mensagens do
 * mesmo cliente ao mesmo tempo não buscam duas vezes). Se a busca falhar,
 * devolve o foto_buscada_em de antes, para a próxima mensagem tentar de novo.
 * Nunca lança.
 */
export async function buscarFotoDaConversa(
  svc: Banco,
  evo: Evo,
  instancia: string,
  conversa: ConversaDaFoto,
  agora = new Date(),
  opcoes: OpcoesDaBusca = {},
): Promise<ResultadoDaFoto> {
  try {
    if (!precisaBuscarFoto(conversa, agora, opcoes)) return "pulada";
    const jid = jidDaFoto(conversa);
    if (!jid) return "pulada";
    const marca = agora.toISOString();
    const corte = new Date(agora.getTime() - prazoDaBusca(conversa, opcoes)).toISOString();
    const { data: pega, error: erroPega } = await svc.from("whatsapp_conversa")
      .update({ foto_buscada_em: marca })
      .eq("id", conversa.id)
      .or(`foto_buscada_em.is.null,foto_buscada_em.lt."${corte}"`)
      .select("id");
    if (erroPega || !pega?.length) return "pulada";

    try {
      const r = await evo(`/chat/fetchProfilePictureUrl/${encodeURIComponent(instancia)}`, {
        method: "POST",
        body: JSON.stringify({ number: jid }),
      }, TEMPO_DA_BUSCA_MS);
      if (r.status >= 400) throw new Error(`Evolution API respondeu ${r.status}`);
      const url = urlDaFoto(r.corpo);
      const { error } = await svc.from("whatsapp_conversa").update({
        foto_url: url,
        foto_expira_em: url ? vencimentoDaFoto(url, agora).toISOString() : null,
        foto_buscada_em: marca,
      }).eq("id", conversa.id);
      if (error) throw new Error(String(error.message ?? error));
      return url ? "atualizada" : "sem_foto";
    } catch (e) {
      // A busca não aconteceu de verdade: a vez volta para quem vier depois.
      await svc.from("whatsapp_conversa")
        .update({ foto_buscada_em: conversa.foto_buscada_em })
        .eq("id", conversa.id).eq("foto_buscada_em", marca);
      throw e;
    }
  } catch (e) {
    console.error("foto do contato não buscada:", String(e instanceof Error ? e.message : e).slice(0, 200));
    return "falhou";
  }
}
