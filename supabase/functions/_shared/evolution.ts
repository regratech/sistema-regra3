// Cliente da Evolution API (versão 2.3.7, fixada) para a central de conversas.
//
// Trazido da whatsapp-instancia antiga e usado pelas duas funções da central:
// a whatsapp-instancia (criar, conectar, QR, status, desconectar, trocar de
// número, apagar, vigiar, fotos dos contatos) e a whatsapp-entrada (baixar o
// arquivo de uma mensagem e buscar a foto do contato, ver foto-do-contato.ts).
//
// SÓ SERVIDOR: a chave global (EVOLUTION_API_KEY) vai só no cabeçalho `apikey`,
// nunca em log, nunca em resposta para a tela. O fetchInstances devolve o
// token de cada instância no corpo: quem lê esse corpo aqui pega só o número
// e o nome do perfil.
//
// Sem Deno.* aqui: a função lê os segredos e passa para clienteEvolution.
import { telefoneDoJid } from "./whatsapp-mensagem.ts";

type Obj = Record<string, unknown>;

/** Objeto ou {} (lista, texto e nulo viram {}): ler o corpo nunca lança. */
const obj = (v: unknown): Obj =>
  v && typeof v === "object" && !Array.isArray(v) ? v as Obj : {};

/** O corpo vem como a Evolution mandou: só as funções abaixo o leem. */
export type RespostaEvo = { status: number; corpo: unknown };

/** Client mínimo da Evolution. A apikey vai só no header. */
export function clienteEvolution(base: string, chave: string) {
  const raiz = base.replace(/\/+$/, "");
  return async function evo(caminho: string, init: RequestInit = {}, tempoMs = 20_000): Promise<RespostaEvo> {
    const resp = await fetch(`${raiz}${caminho}`, {
      ...init,
      headers: { apikey: chave, "Content-Type": "application/json", ...(init.headers ?? {}) },
      // Criar instância e gerar QR podem demorar; mais que isso é problema na VPS.
      signal: AbortSignal.timeout(tempoMs),
    });
    const texto = await resp.text();
    let corpo: unknown = {};
    try {
      corpo = texto ? JSON.parse(texto) : {};
    } catch {
      corpo = { message: texto.slice(0, 300) };
    }
    return { status: resp.status, corpo };
  };
}

export type Evo = ReturnType<typeof clienteEvolution>;

/** Mensagem legível a partir do corpo de erro da Evolution (o formato varia
 *  entre versões: { message }, { error }, { response: { message: [...] } }). */
export function mensagemEvolution(r: RespostaEvo): string {
  const c = obj(r.corpo);
  const m = obj(c.response).message ?? c.message ?? c.error;
  const texto = Array.isArray(m) ? m.map(String).join("; ") : m ? String(m) : "";
  return `Evolution API respondeu ${r.status}${texto ? `: ${texto.slice(0, 300)}` : ""}`;
}

export type StatusDaEvolution = "conectado" | "aguardando_qr" | "recusado" | "desconectado";

/** O estado da Evolution no status do banco: open é conectado, connecting é
 *  aguardando o QR, refused é o limite de QR estourado, resto é desconectado. */
export function mapearStatus(state: unknown): StatusDaEvolution {
  if (state === "open") return "conectado";
  if (state === "connecting") return "aguardando_qr";
  if (state === "refused") return "recusado";
  return "desconectado";
}

/** O estado do connectionState (v2: { instance: { state } }; antigas: { state }). */
export function estadoDaConexao(corpo: unknown): string | null {
  const c = obj(corpo);
  const s = obj(c.instance).state ?? c.state;
  return typeof s === "string" ? s : null;
}

/** O número e o nome do perfil de uma instância, a partir do fetchInstances.
 *  v2: campos no topo (name, ownerJid, profileName, connectionStatus);
 *  versões antigas: dentro de `instance`. O resto do item (inclusive o token)
 *  não sai daqui.
 *    `aberta`: o banco da Evolution já gravou a conexão aberta. Na 2.3.7 o
 *  connectionState vira open ANTES de o ownerJid novo ir para o banco (no
 *  meio vem a busca da foto do perfil); nesse intervalo o fetchInstances
 *  ainda devolve o número da conexão anterior, com connectionStatus
 *  "connecting" (o do QR). Só com `aberta` o número é o desta conexão. */
export function extrairInstancia(
  corpo: unknown,
  nome: string,
): { telefone: string | null; nomePerfil: string | null; aberta: boolean } {
  const lista = Array.isArray(corpo) ? corpo : [];
  for (const item of lista) {
    const plano = obj(item);
    const aninhado = obj(plano.instance);
    const nomeItem = plano.name ?? plano.instanceName ?? aninhado.instanceName;
    if (nomeItem !== nome) continue;
    const jid = plano.ownerJid ?? aninhado.ownerJid ?? aninhado.owner;
    // Só jid de telefone vale, com a mesma leitura do CONNECTION_UPDATE na
    // whatsapp-entrada (telefoneDoJid): os dígitos de um ownerJid em @lid
    // virariam "outro número", o checklist zeraria e o número gravado ficaria
    // indo e voltando entre as duas funções. Sem telefone, quem confere a troca
    // é o evento de conexão.
    const telefone = telefoneDoJid(jid);
    const perfil = plano.profileName ?? aninhado.profileName;
    const aberta = (plano.connectionStatus ?? aninhado.connectionStatus ?? aninhado.status) === "open";
    return { telefone, nomePerfil: typeof perfil === "string" && perfil.trim() ? perfil.trim() : null, aberta };
  }
  return { telefone: null, nomePerfil: null, aberta: false };
}

/** Só o número conectado (dígitos), a partir do fetchInstances. */
export function extrairTelefone(corpo: unknown, nome: string): string | null {
  return extrairInstancia(corpo, nome).telefone;
}

/** O QR (a imagem em base64 com o prefixo data: e o texto) e o código de
 *  pareamento que o connect e o create devolvem (v2 no topo; algumas builds
 *  embrulham em `qrcode`). */
export function qrDaConexao(corpo: unknown): { base64: string | null; texto: string | null; codigo: string | null } {
  const c = obj(corpo);
  const q = obj(c.qrcode);
  const s = (v: unknown) => (typeof v === "string" && v ? v : null);
  return {
    base64: s(c.base64) ?? s(q.base64),
    texto: s(c.code) ?? s(q.code),
    codigo: s(c.pairingCode) ?? s(q.pairingCode),
  };
}

/** O token da instância que o create devolve em `hash` (v2: texto; v1: { apikey }). */
export function tokenDaCriacao(corpo: unknown): string | null {
  const h = obj(corpo).hash;
  if (typeof h === "string" && h) return h;
  const apikey = obj(h).apikey;
  if (typeof apikey === "string" && apikey) return apikey;
  return null;
}

// ── A configuração de cada instância ──────────────────────────────────────

/** Os eventos que a central assina. Nada de presença, contatos, grupos nem
 *  chamadas: só o que o espelho usa. */
export const EVENTOS_DO_WEBHOOK = [
  "MESSAGES_UPSERT",
  "MESSAGES_SET",
  "MESSAGES_UPDATE",
  "MESSAGES_EDITED",
  "MESSAGES_DELETE",
  "SEND_MESSAGE",
  "CONNECTION_UPDATE",
  "QRCODE_UPDATED",
  "CHATS_SET",
];

/**
 * As configurações da instância (parecer de 29/09/2026):
 *   alwaysOnline false  senão o celular do buffet para de receber notificação,
 *                       e a equipe responde pelo celular;
 *   readMessages false  senão tudo vira lido no celular sozinho;
 *   groupsIgnore true   grupo não é conversa de cliente;
 *   syncFullHistory false  o histórico completo derruba a VPS na conexão.
 */
export const CONFIGURACOES_DA_INSTANCIA = {
  rejectCall: false,
  msgCall: "",
  groupsIgnore: true,
  alwaysOnline: false,
  readMessages: false,
  readStatus: false,
  syncFullHistory: false,
};

/** O webhook da instância: aponta para a whatsapp-entrada com o segredo no
 *  cabeçalho x-r3-segredo. Sem base64 (o arquivo é baixado à parte) e sem
 *  byEvents (uma URL só). */
export function webhookDaInstancia(urlDaEntrada: string, segredo: string) {
  return {
    enabled: true,
    url: urlDaEntrada,
    headers: { "x-r3-segredo": segredo },
    byEvents: false,
    base64: false,
    events: EVENTOS_DO_WEBHOOK,
  };
}

/** O corpo do POST /instance/create. */
export function corpoDaCriacao(instanceName: string, urlDaEntrada: string, segredo: string) {
  return {
    instanceName,
    integration: "WHATSAPP-BAILEYS",
    qrcode: true,
    ...CONFIGURACOES_DA_INSTANCIA,
    webhook: webhookDaInstancia(urlDaEntrada, segredo),
  };
}
