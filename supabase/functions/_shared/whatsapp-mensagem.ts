// Central de conversas: as peças puras que leem o que a Evolution API manda.
//
// CÓDIGO PURO DE PROPÓSITO: nada de Deno.*, nada de rede, nada de banco. O
// mesmo arquivo roda na Edge Function whatsapp-entrada (Deno) e no vitest
// (src/test/whatsapp-mensagem.test.ts), sem cópia para manter igual.
//
// DEFENSIVO DE PROPÓSITO: o formato vem de um cliente não oficial do WhatsApp
// (Evolution 2.3.7 sobre o Baileys 7 rc), muda entre versões e qualquer campo
// pode faltar. Nenhuma função daqui lança erro por formato inesperado: o que
// não dá para ler vira `ignorar` com o motivo, ou nulo. Um erro aqui travaria
// a fila inteira do buffet por causa de uma mensagem esquisita.
//
// O formato que o código supõe (Evolution 2.3.7, conferido no código dela; o
// teste com o chip real confirma, ver docs/CENTRAL-DE-CONVERSAS.md):
//   corpo do webhook  { event, instance, data, date_time, sender, ... }
//   MESSAGES_UPSERT   data = { key: { id, remoteJid, remoteJidAlt?, fromMe,
//                     participant? }, pushName, status?, message: {...},
//                     contextInfo?, messageType, messageTimestamp, ... }
//                     A Evolution já troca extendedTextMessage por
//                     conversation e sobe o contextInfo (a citação) para o
//                     topo do item; o código aceita os dois jeitos.
//                     A edição nova chega aqui também, cifrada:
//                     message.secretEncryptedMessage { secretEncType: 2,
//                     targetMessageKey: { id, fromMe, remoteJid }, encPayload,
//                     encIv } (conferido com o chip real em 01/10/2026).
//   MESSAGES_SET      data = lista de itens como acima (a sincronização); a
//                     entrada guarda só a key, o pushName e a hora de cada um
//                     (ver historicoReduzido)
//   MESSAGES_UPDATE   data = { keyId, remoteJid, fromMe, status }; o
//                     remoteJid é o @lid do contato (às vezes com ":NN")
//   MESSAGES_EDITED   data = o protocolMessage { key, type, editedMessage },
//                     com a key do ponto de vista de quem editou. Chega também
//                     para o protocolMessage interno do WhatsApp (chaves do
//                     aparelho, aviso de histórico): é ruído e não é guardado
//                     (ver semRuido).
//   MESSAGES_DELETE   data = a key { id, remoteJid, fromMe } (ou, quando o
//                     apagar vem da API, o registro { id, key, message,
//                     status: 'DELETED' } da Evolution)
//   CONNECTION_UPDATE data = { state, statusReason, wuid?, profileName? }
//   CHATS_SET         data = lista de { remoteJid, name? }; a entrada guarda
//                     só o jid e o nome

// ── Pequenos leitores que nunca lançam ────────────────────────────────────

type Obj = Record<string, unknown>;

const obj = (v: unknown): Obj =>
  v && typeof v === "object" && !Array.isArray(v) ? v as Obj : {};

const texto = (v: unknown): string | null => {
  if (typeof v !== "string") return null;
  const s = v.trim();
  return s ? s : null;
};

/** Número que pode vir como number, string ou Long do protobuf ({ low, high }). */
export function numeroLong(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "string" && /^\s*\d+(\.\d+)?\s*$/.test(v)) return Number(v);
  const o = obj(v);
  if (typeof o.low === "number" && typeof o.high === "number") {
    // O low vem com sinal (int32); o >>> 0 devolve o valor sem sinal.
    return o.high * 4294967296 + (o.low >>> 0);
  }
  return null;
}

// ── O nome do evento ──────────────────────────────────────────────────────

/** "messages.upsert", "MESSAGES_UPSERT" e "messages-upsert" viram
 *  "MESSAGES_UPSERT". A Evolution manda com ponto no corpo do webhook e com
 *  traço no fim da URL (byEvents); a lista de assinatura usa o maiúsculo. */
export function nomeDoEvento(e: unknown): string {
  return String(e ?? "").trim().replace(/[.\-\s]+/g, "_").toUpperCase();
}

// ── A hora da mensagem ────────────────────────────────────────────────────

/** messageTimestamp em segundos (number, string ou Long) vira Date. Nulo
 *  quando não dá para ler. Acima de 10^11 já está em milissegundos. */
export function numeroDoTimestamp(v: unknown): Date | null {
  const n = numeroLong(v);
  if (n == null || n <= 0) return null;
  const ms = n > 1e11 ? n : n * 1000;
  const d = new Date(ms);
  return Number.isNaN(d.getTime()) ? null : d;
}

// ── O conteúdo embrulhado ─────────────────────────────────────────────────

/** Os embrulhos que só carregam outra mensagem dentro, em `.message`. */
const EMBRULHOS = [
  "ephemeralMessage",
  "viewOnceMessage",
  "viewOnceMessageV2",
  "viewOnceMessageV2Extension",
  "documentWithCaptionMessage",
  // Os dois abaixo não estão no contrato: o Baileys usa para a mensagem que o
  // próprio celular do buffet mandou (deviceSentMessage) e para cada foto de
  // um álbum (associatedChildMessage). Tirar o embrulho não custa nada.
  "deviceSentMessage",
  "associatedChildMessage",
];

/** Tira os embrulhos (mensagem temporária, visualização única, documento com
 *  legenda), quantos houver, até achar o conteúdo. Nunca lança. */
export function desembrulhar(message: unknown): Obj {
  let m = obj(message);
  for (let volta = 0; volta < 6; volta++) {
    const chave = EMBRULHOS.find((k) => m[k] && typeof m[k] === "object");
    if (!chave) break;
    const dentro = obj(obj(m[chave]).message);
    if (!Object.keys(dentro).length) break;
    m = dentro;
  }
  return m;
}

// ── O jid ─────────────────────────────────────────────────────────────────

export type TipoDoJid = "contato" | "lid" | "grupo" | "broadcast" | "status" | "newsletter" | "outro";

/** O que é o jid e os dígitos dele (sem o sufixo de aparelho ":12"). */
export function lerJid(jid: unknown): { tipo: TipoDoJid; digitos: string | null } {
  const s = typeof jid === "string" ? jid.trim().toLowerCase() : "";
  const arroba = s.lastIndexOf("@");
  if (arroba < 1) return { tipo: "outro", digitos: null };
  const usuario = s.slice(0, arroba).split(":")[0];
  const dominio = s.slice(arroba + 1);
  const digitos = /^\d+$/.test(usuario) ? usuario : null;
  if (s === "status@broadcast") return { tipo: "status", digitos: null };
  if (dominio === "broadcast") return { tipo: "broadcast", digitos: null };
  if (dominio === "g.us") return { tipo: "grupo", digitos: null };
  if (dominio === "newsletter") return { tipo: "newsletter", digitos: null };
  if (dominio === "lid" || dominio === "hosted.lid") return digitos ? { tipo: "lid", digitos } : { tipo: "outro", digitos: null };
  if (dominio === "s.whatsapp.net" || dominio === "c.us" || dominio === "hosted") {
    return digitos ? { tipo: "contato", digitos } : { tipo: "outro", digitos: null };
  }
  return { tipo: "outro", digitos: null };
}

/** Os dígitos do telefone quando o jid é de contato (com DDI, 8 a 15 dígitos). */
export function telefoneDoJid(jid: unknown): string | null {
  const j = lerJid(jid);
  if (j.tipo !== "contato" || !j.digitos) return null;
  return j.digitos.length >= 8 && j.digitos.length <= 15 ? j.digitos : null;
}

/** Quem é o contato da conversa: o telefone (dígitos) e o lid, o que houver.
 *  Um dos dois pode vir no remoteJidAlt (a Evolution troca o @lid pelo número
 *  quando sabe; às vezes o contrário). Nulo quando não é conversa de contato. */
export function contatoDoJid(remoteJid: unknown, remoteJidAlt?: unknown): { telefone: string | null; lid: string | null } | null {
  const a = lerJid(remoteJid);
  const b = lerJid(remoteJidAlt);
  if (a.tipo !== "contato" && a.tipo !== "lid") return null;
  const telefone = telefoneDoJid(a.tipo === "contato" ? remoteJid : b.tipo === "contato" ? remoteJidAlt : null);
  const lid = a.tipo === "lid" ? a.digitos : b.tipo === "lid" ? b.digitos : null;
  if (!telefone && !lid) return null;
  return { telefone, lid };
}

// ── O telefone ────────────────────────────────────────────────────────────
// Trazido de supabase/functions/agente-whatsapp (apagada em 30/09/2026). A regra
// da chave é a de public.telefone_chave e de chaveDoTelefone em
// src/lib/telefone.ts; cliente-telefone-migracao.test.ts roda esta cópia nos
// mesmos casos da tela.

/** A chave do telefone: só dígitos, com o 55 no nacional de 10 ou 11 dígitos
 *  e sem o DDI dobrado. */
export function chaveDoTelefone(valor: unknown): string | null {
  const bruto = String(valor ?? "").trim();
  let d = bruto.replace(/\D/g, "");
  if (!d) return null;
  // Sem "+" e com 10 ou 11 dígitos é o nacional brasileiro (DDD e número).
  if (!bruto.startsWith("+") && (d.length === 10 || d.length === 11)) d = `55${d}`;
  // O DDI dobrado ("+55" colado num número já digitado com 55). Com 13
  // dígitos é o DDD 55 e fica.
  while (d.startsWith("5555") && d.length > 13) d = d.slice(2);
  return d;
}

/** O telefone como o cadastro grava: E.164 ("+5511987650001"). Número sem DDD
 *  (curto demais), longo demais ou começando em 0: null. */
export function telefoneDoCadastro(valor: unknown): string | null {
  const chave = chaveDoTelefone(valor);
  if (!chave || chave.length < 10 || chave.length > 15 || chave.startsWith("0")) return null;
  return `+${chave}`;
}

/** O número do WhatsApp já vem com o DDI: vira E.164 sem passar pela regra do
 *  nacional brasileiro (um número dos EUA também tem 11 dígitos). */
export const telefoneDoWhatsapp = (digitos: string) => telefoneDoCadastro(`+${digitos}`);

/** As formas do mesmo celular brasileiro, com e sem o nono dígito, a com o 9
 *  primeiro (é a que o cadastro grava), em E.164. O WhatsApp ainda entrega sem
 *  o 9 muitos números de fora de SP, RJ e ES: quem está na tela como
 *  +5531987654321 escreve como 553187654321. Só entra o número de 8 dígitos
 *  começando de 6 a 9 (celular de antes do 9); fixo e número de fora do
 *  Brasil têm uma forma só. */
export function formasDoCelular(telefone: string): string[] {
  const chave = chaveDoTelefone(telefone);
  if (!chave) return [telefone];
  const sem9 = /^55([1-9]{2})([6-9]\d{7})$/.exec(chave);
  if (sem9) return [`+55${sem9[1]}9${sem9[2]}`, `+${chave}`];
  const com9 = /^55([1-9]{2})9([6-9]\d{7})$/.exec(chave);
  if (com9) return [`+${chave}`, `+55${com9[1]}${com9[2]}`];
  return [`+${chave}`];
}

/** As formas em dígitos (como a conversa guarda) de um número que veio do
 *  WhatsApp. O "+" na frente é de propósito: o número do jid já tem o DDI. */
export function formasDoNumero(digitos: string): string[] {
  return formasDoCelular(`+${digitos}`).map((f) => f.replace(/^\+/, ""));
}

/** O mesmo número, com ou sem o nono dígito. */
export function mesmoNumero(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b) return false;
  const formasDeA = formasDoNumero(a.replace(/\D/g, ""));
  return formasDoNumero(b.replace(/\D/g, "")).some((f) => formasDeA.includes(f));
}

/**
 * O número conectado comparado com o gravado. Desde 01/10/2026 (decisão do
 * dono) o buffet troca de número quantas vezes quiser: não há mais trava, o
 * número novo só passa a ser o gravado e a troca vai para o registro.
 *   sem_dado  o evento não disse o número conectado;
 *   primeiro  ainda não havia número gravado;
 *   mesmo     o de sempre (com ou sem o nono dígito);
 *   outro     o buffet trocou de número.
 */
export function compararNumero(
  telefoneDoBanco: string | null | undefined,
  telefoneConectado: string | null | undefined,
): "sem_dado" | "primeiro" | "mesmo" | "outro" {
  if (!telefoneConectado) return "sem_dado";
  if (!telefoneDoBanco) return "primeiro";
  return mesmoNumero(telefoneDoBanco, telefoneConectado) ? "mesmo" : "outro";
}

/** Só os 4 últimos dígitos: é o que o registro guarda de cada número na
 *  troca (o registro é lido pela equipe e não precisa do número inteiro). */
export function finalDoTelefone(telefone: string | null | undefined): string | null {
  const d = String(telefone ?? "").replace(/\D/g, "");
  return d ? d.slice(-4) : null;
}

/**
 * O número do buffet em que a conversa acontece (whatsapp_conversa.
 * telefone_do_buffet): os dígitos do `sender` do corpo, que a Evolution põe
 * em todo evento com o número conectado na hora em que o evento saiu. Assim o
 * evento velho do número anterior (repetido pela fila depois da troca) cai
 * nas conversas do número anterior, e nada se mistura. O mesmo número com ou
 * sem o nono dígito fica na forma gravada. Sem sender, vale o gravado; sem os
 * dois, '' (número não identificado).
 */
export function telefoneDoBuffet(sender: unknown, telefoneGravado: string | null | undefined): string {
  const doEvento = telefoneDoJid(sender);
  if (doEvento && telefoneGravado && mesmoNumero(doEvento, telefoneGravado)) return telefoneGravado;
  return doEvento ?? telefoneGravado ?? "";
}

// ── A mensagem ────────────────────────────────────────────────────────────

export type TipoDaMensagem =
  | "texto" | "audio" | "imagem" | "documento" | "video"
  | "figurinha" | "localizacao" | "contato" | "enquete" | "outro";

export interface MidiaDaMensagem {
  mimetype: string | null;
  nome_arquivo: string | null;
  tamanho: number | null;
  segundos: number | null;
}

export interface MensagemLida {
  waId: string | null;
  fromMe: boolean;
  remoteJid: string | null;
  remoteJidAlt: string | null;
  pushName: string | null;
  enviadaEm: Date | null;
  tipo: TipoDaMensagem;
  texto: string | null;
  midia: MidiaDaMensagem | null;
  respondeA: string | null;
  /** O status que já veio no item (só interessa na mensagem do buffet). */
  statusEnvio: StatusDeEntrega | null;
  reacao: { alvo: string; emoji: string } | null;
  edicao: { alvo: string; texto: string | null } | null;
  /** A edição cifrada (secretEncryptedMessage). O texto novo só sai com o
   *  messageSecret da mensagem original (ver segredo-da-mensagem.ts).
   *  alvoDeMim é do ponto de vista do banco: só o autor edita, então é o
   *  fromMe de quem mandou a edição (o targetMessageKey.fromMe é visto por
   *  quem editou e vem sempre true). encPayload e encIv em base64, ou nulo
   *  quando não vieram. */
  edicaoCifrada: { alvo: string; alvoDeMim: boolean; encPayload: string | null; encIv: string | null } | null;
  apagada: { alvo: string } | null;
  /** O messageSecret da mensagem (32 bytes, em base64), quando veio. É com
   *  ele que se decifra uma edição dela depois. */
  segredo: string | null;
  ignorar: boolean;
  motivoIgnorar: string | null;
}

/** Chaves do objeto `message` que não são conteúdo: vêm junto com o conteúdo
 *  de verdade e, sozinhas, não são mensagem nenhuma. */
const SEM_CONTEUDO = new Set([
  "messageContextInfo", "senderKeyDistributionMessage", "base64", "mediaUrl",
]);

/** Conteúdo que existe mas não vira bolha: voto de enquete, fixar, guardar,
 *  reação cifrada, o cabeçalho do álbum (as fotos chegam uma a uma depois). */
const RUIDO = new Set([
  "pollUpdateMessage", "pinInChatMessage", "keepInChatMessage", "encReactionMessage",
  "albumMessage", "callLogMesssage", "callLogMessage",
]);

/** O que o tipo do protobuf vira aqui. O que não está na lista vira "outro"
 *  (a equipe vê que chegou alguma coisa e olha no celular). */
const TIPO_DO_CONTEUDO: Record<string, TipoDaMensagem> = {
  conversation: "texto",
  extendedTextMessage: "texto",
  imageMessage: "imagem",
  audioMessage: "audio",
  documentMessage: "documento",
  videoMessage: "video",
  ptvMessage: "video",
  stickerMessage: "figurinha",
  locationMessage: "localizacao",
  liveLocationMessage: "localizacao",
  contactMessage: "contato",
  contactsArrayMessage: "contato",
  pollCreationMessage: "enquete",
  pollCreationMessageV2: "enquete",
  pollCreationMessageV3: "enquete",
  pollCreationMessageV4: "enquete",
  pollCreationMessageV5: "enquete",
};

// Os tipos do protocolMessage que interessam (o protobuf manda o número; uma
// serialização com nome manda o texto).
const REVOKE = 0;
const MESSAGE_EDIT = 14;

function tipoDoProtocolo(v: unknown): number | null {
  if (v === "REVOKE") return REVOKE;
  if (v === "MESSAGE_EDIT") return MESSAGE_EDIT;
  return numeroLong(v);
}

// O secretEncType da mensagem cifrada (WAProto, SecretEncryptedMessage.
// SecretEncType). Só a edição de mensagem interessa; a edição de evento e os
// tipos que o Baileys ainda nem conhece (agendada, enquete) ficam de fora.
const CIFRADA_EVENT_EDIT = 1;
const CIFRADA_MESSAGE_EDIT = 2;

function tipoDaCifrada(v: unknown): number | null {
  if (v === "MESSAGE_EDIT") return CIFRADA_MESSAGE_EDIT;
  if (v === "EVENT_EDIT") return CIFRADA_EVENT_EDIT;
  if (v === "UNKNOWN") return 0;
  return numeroLong(v);
}

/** O messageSecret da mensagem: no messageContextInfo do topo do `message`,
 *  ou no do conteúdo de dentro do embrulho. Só os 32 bytes de verdade valem. */
function segredoDaMensagem(message: unknown, conteudo: Obj): string | null {
  for (const lugar of [obj(obj(message).messageContextInfo), obj(conteudo.messageContextInfo)]) {
    const bytes = bytesDoBinario(lugar.messageSecret);
    if (bytes?.length === 32) return bytesParaBase64(bytes);
  }
  return null;
}

/** A chave de conteúdo do objeto `message`: primeiro a que a Evolution disse
 *  (messageType), depois a primeira que não é metadado. */
function chaveDoConteudo(m: Obj, dica: unknown): string | null {
  if (typeof dica === "string" && dica in m && !SEM_CONTEUDO.has(dica)) return dica;
  for (const k of Object.keys(m)) {
    if (SEM_CONTEUDO.has(k)) continue;
    if (m[k] == null) continue;
    return k;
  }
  return null;
}

/** O texto de um conteúdo qualquer: conversa, texto estendido ou legenda. */
function textoDoConteudo(m: Obj): string | null {
  const c = desembrulhar(m);
  return texto(c.conversation)
    ?? texto(obj(c.extendedTextMessage).text)
    ?? texto(obj(c.imageMessage).caption)
    ?? texto(obj(c.videoMessage).caption)
    ?? texto(obj(c.documentMessage).caption);
}

/** Lê o protocolMessage: apagar para todos ou editar. Outro tipo é ruído. */
function lerProtocolo(p: Obj): Pick<MensagemLida, "edicao" | "apagada"> | null {
  const alvo = texto(obj(p.key).id);
  const tipo = tipoDoProtocolo(p.type);
  if (!alvo) return null;
  if (tipo === REVOKE) return { edicao: null, apagada: { alvo } };
  if (tipo === MESSAGE_EDIT || (p.editedMessage && tipo == null)) {
    return { edicao: { alvo, texto: textoDoConteudo(obj(p.editedMessage)) }, apagada: null };
  }
  return null;
}

function vazia(): MensagemLida {
  return {
    waId: null, fromMe: false, remoteJid: null, remoteJidAlt: null, pushName: null,
    enviadaEm: null, tipo: "outro", texto: null, midia: null, respondeA: null,
    statusEnvio: null, reacao: null, edicao: null, edicaoCifrada: null, apagada: null,
    segredo: null, ignorar: false, motivoIgnorar: null,
  };
}

/**
 * Um item de MESSAGES_UPSERT, SEND_MESSAGE ou MESSAGES_SET, lido. Reação,
 * edição (aberta ou cifrada) e apagada voltam com `reacao`, `edicao`,
 * `edicaoCifrada` ou `apagada` preenchidos: não viram bolha nova, mexem na
 * mensagem alvo. Grupo, lista de transmissão,
 * status, canal, aviso do sistema e conteúdo que não se lê voltam com
 * `ignorar` e o motivo.
 */
export function extrairMensagem(raw: unknown): MensagemLida {
  const r = vazia();
  const item = obj(raw);
  const key = obj(item.key);
  r.waId = texto(key.id);
  r.fromMe = key.fromMe === true || key.fromMe === "true";
  r.remoteJid = texto(key.remoteJid);
  // senderPn é o nome antigo do mesmo campo no Baileys 6.
  r.remoteJidAlt = texto(key.remoteJidAlt) ?? texto(key.senderPn);
  r.pushName = texto(item.pushName);
  r.enviadaEm = numeroDoTimestamp(item.messageTimestamp);
  r.statusEnvio = statusDeEntrega(item.status);

  const pare = (motivo: string) => ({ ...r, ignorar: true, motivoIgnorar: motivo });

  if (!r.waId) return pare("sem_id");
  const jid = lerJid(r.remoteJid);
  if (jid.tipo !== "contato" && jid.tipo !== "lid") return pare(jid.tipo);
  if (!contatoDoJid(r.remoteJid, r.remoteJidAlt)) return pare("sem_contato");

  const m = desembrulhar(item.message);
  r.segredo = segredoDaMensagem(item.message, m);
  const chave = chaveDoConteudo(m, item.messageType);
  if (!chave) return pare(item.messageStubType != null ? "aviso_do_sistema" : "sem_conteudo");
  if (RUIDO.has(chave)) return pare(chave);

  const c = obj(m[chave]);

  if (chave === "secretEncryptedMessage") {
    // A edição nova vem cifrada e nunca vira bolha: mexe na mensagem alvo
    // (com o texto novo, se der para decifrar; senão só a marca de editada).
    const tipo = tipoDaCifrada(c.secretEncType);
    if (tipo === CIFRADA_MESSAGE_EDIT) {
      const alvo = texto(obj(c.targetMessageKey).id);
      if (!alvo) return pare("edicao_sem_alvo");
      return {
        ...r,
        edicaoCifrada: {
          alvo,
          alvoDeMim: r.fromMe,
          encPayload: binarioEmBase64(c.encPayload),
          encIv: binarioEmBase64(c.encIv),
        },
      };
    }
    return pare(tipo === CIFRADA_EVENT_EDIT ? "edicao_de_evento" : "cifrada_desconhecida");
  }

  // A citação: a Evolution sobe o contextInfo para o topo do item; o Baileys
  // cru deixa dentro do conteúdo.
  r.respondeA = texto(obj(item.contextInfo).stanzaId) ?? texto(obj(c.contextInfo).stanzaId);

  if (chave === "reactionMessage") {
    const alvo = texto(obj(c.key).id);
    if (!alvo) return pare("reacao_sem_alvo");
    // Emoji vazio é a pessoa tirando a reação.
    return { ...r, reacao: { alvo, emoji: typeof c.text === "string" ? c.text : "" } };
  }

  if (chave === "protocolMessage") {
    const lido = lerProtocolo(c);
    return lido ? { ...r, ...lido } : pare("protocolo");
  }

  if (chave === "editedMessage") {
    // O embrulho da edição: dentro vem um protocolMessage MESSAGE_EDIT.
    const dentro = desembrulhar(obj(c.message));
    const lido = lerProtocolo(obj(dentro.protocolMessage));
    return lido ? { ...r, ...lido } : pare("edicao_sem_alvo");
  }

  const tipo = TIPO_DO_CONTEUDO[chave] ?? "outro";
  r.tipo = tipo;

  switch (chave) {
    case "conversation":
      r.texto = texto(m.conversation);
      break;
    case "extendedTextMessage":
      r.texto = texto(c.text);
      break;
    case "imageMessage":
    case "videoMessage":
    case "ptvMessage":
      r.texto = texto(c.caption);
      break;
    case "documentMessage":
      r.texto = texto(c.caption);
      break;
    case "locationMessage":
    case "liveLocationMessage":
      r.texto = [texto(c.name), texto(c.address)].filter(Boolean).join(", ") || texto(c.caption);
      break;
    case "contactMessage":
    case "contactsArrayMessage":
      r.texto = texto(c.displayName);
      break;
    default:
      if (tipo === "enquete") r.texto = texto(c.name);
      // Resposta de botão ou de lista (conta comercial): o texto escolhido.
      else r.texto = texto(c.selectedDisplayText) ?? texto(c.title) ?? texto(c.text);
  }

  if (tipo === "audio" || tipo === "imagem" || tipo === "documento" || tipo === "video" || tipo === "figurinha") {
    r.midia = {
      mimetype: texto(c.mimetype),
      nome_arquivo: tipo === "documento" ? (texto(c.fileName) ?? texto(c.title)) : null,
      tamanho: numeroLong(c.fileLength),
      segundos: numeroLong(c.seconds),
    };
  }

  if (tipo === "texto" && !r.texto) return pare("texto_vazio");
  return r;
}

/** Os itens de um evento de mensagem: um item, uma lista ou { messages: [...] }. */
export function itensDoEvento(data: unknown): unknown[] {
  if (Array.isArray(data)) return data;
  const o = obj(data);
  if (Array.isArray(o.messages)) return o.messages;
  if (Array.isArray(o.chats)) return o.chats;
  return Object.keys(o).length ? [o] : [];
}

/** true, false ou nulo quando o campo não veio (quem grava decide o que fazer). */
const lado = (v: unknown): boolean | null =>
  v === true || v === "true" ? true : v === false || v === "false" ? false : null;

/**
 * A edição de MESSAGES_EDITED. Dois formatos:
 *   `item`       o item inteiro, com a key de fora (do ponto de vista do
 *                buffet): fromMe e remoteJid dizem quem editou e em que conversa;
 *   `protocolo`  o protocolMessage cru, que é o que a 2.3.7 manda: a key é a
 *                da mensagem editada DO PONTO DE VISTA DE QUEM EDITOU. Na
 *                edição do cliente vem { remoteJid: o número do buffet,
 *                fromMe: true }; na da equipe, { remoteJid: o cliente,
 *                fromMe: true }. Quem grava resolve pelo número do buffet.
 */
export function extrairEdicao(data: unknown): {
  alvo: string; texto: string | null; fromMe: boolean | null; remoteJid: string | null;
  remoteJidAlt: string | null; formato: "item" | "protocolo";
} | null {
  const d = obj(data);
  if (d.message) {
    const m = extrairMensagem(d);
    return m.edicao
      ? { ...m.edicao, fromMe: m.fromMe, remoteJid: m.remoteJid, remoteJidAlt: m.remoteJidAlt, formato: "item" }
      : null;
  }
  const lido = lerProtocolo(d);
  const k = obj(d.key);
  return lido?.edicao
    ? { ...lido.edicao, fromMe: lado(k.fromMe), remoteJid: texto(k.remoteJid), remoteJidAlt: null, formato: "protocolo" }
    : null;
}

/**
 * A apagada de MESSAGES_DELETE e quem apagou, do ponto de vista do buffet
 * (fromMe de quem apagou, que é o autor: só o autor apaga para todos). Três
 * formatos:
 *   a key que o Baileys monta com a conversa e o lado de quem apagou
 *     { id, remoteJid, fromMe } (apagou pelo WhatsApp);
 *   o registro da Evolution { id: <id interno>, key: { id, remoteJid, fromMe },
 *     message: <o original>, status: 'DELETED' } (apagou pela API dela): o
 *     alvo é o key.id, nunca o id interno;
 *   o item inteiro com o protocolMessage REVOKE (o formato do upsert).
 */
export function extrairApagada(data: unknown): {
  alvo: string; fromMe: boolean | null; remoteJid: string | null; remoteJidAlt: string | null;
} | null {
  const d = obj(data);
  if (d.message) {
    const m = extrairMensagem(d);
    if (m.apagada) return { alvo: m.apagada.alvo, fromMe: m.fromMe, remoteJid: m.remoteJid, remoteJidAlt: m.remoteJidAlt };
  }
  const k = obj(d.key);
  if (texto(k.id)) {
    return {
      alvo: texto(k.id)!, fromMe: lado(k.fromMe), remoteJid: texto(k.remoteJid),
      remoteJidAlt: texto(k.remoteJidAlt) ?? texto(k.senderPn),
    };
  }
  const alvo = texto(d.id) ?? texto(d.keyId);
  return alvo
    ? { alvo, fromMe: lado(d.fromMe), remoteJid: texto(d.remoteJid), remoteJidAlt: texto(d.remoteJidAlt) ?? texto(d.senderPn) }
    : null;
}

// ── O status de entrega ───────────────────────────────────────────────────

export type StatusDeEntrega = "pendente" | "servidor" | "entregue" | "lida" | "erro";

/** O status do WhatsApp (texto da Evolution ou número do Baileys). */
export function statusDeEntrega(v: unknown): StatusDeEntrega | null {
  const s = typeof v === "string" ? v.trim().toUpperCase() : v;
  switch (s) {
    case "ERROR": case 0: return "erro";
    case "PENDING": case 1: return "pendente";
    case "SERVER_ACK": case 2: return "servidor";
    case "DELIVERY_ACK": case 3: return "entregue";
    case "READ": case 4: case "PLAYED": case 5: return "lida";
    default: return null;
  }
}

const ORDEM_DO_STATUS: Record<StatusDeEntrega, number> = {
  pendente: 0, erro: 1, servidor: 2, entregue: 3, lida: 4,
};

/** O status só anda para a frente: a confirmação de entrega que chega
 *  atrasada não desfaz o "lida". */
export function statusAvanca(atual: string | null | undefined, novo: StatusDeEntrega | null): boolean {
  if (!novo) return false;
  if (!atual || !(atual in ORDEM_DO_STATUS)) return true;
  return ORDEM_DO_STATUS[novo] > ORDEM_DO_STATUS[atual as StatusDeEntrega];
}

/** MESSAGES_UPDATE: { keyId, remoteJid, fromMe, status }. fromMe nulo quando
 *  não veio (o status só vale para mensagem do buffet; quem grava confere). */
export function extrairAtualizacao(data: unknown): { waId: string; fromMe: boolean | null; status: StatusDeEntrega } | null {
  const d = obj(data);
  const waId = texto(d.keyId) ?? texto(obj(d.key).id) ?? texto(d.messageId);
  const status = statusDeEntrega(d.status ?? obj(d.update).status);
  if (!waId || !status) return null;
  const f = d.fromMe ?? obj(d.key).fromMe;
  return { waId, fromMe: typeof f === "boolean" ? f : null, status };
}

// ── A conexão ─────────────────────────────────────────────────────────────

/** numero_diferente era a trava de número (até 01/10/2026). Fica no tipo e no
 *  check do banco por compatibilidade, mas nada mais grava esse status. */
export type StatusDoNumero =
  | "nao_conectado" | "aguardando_qr" | "conectado" | "desconectado" | "numero_diferente" | "recusado";

/** Os códigos de queda do Baileys (DisconnectReason) que a tela explica. */
const MOTIVO_DA_QUEDA: Record<number, string> = {
  401: "O aparelho foi desconectado pelo celular",
  403: "O WhatsApp recusou a conexão",
  408: "A conexão caiu por falta de resposta",
  411: "O WhatsApp pediu para conectar de novo",
  428: "A conexão foi encerrada",
  440: "O número foi conectado em outro lugar",
  500: "A sessão ficou inválida",
  503: "O WhatsApp ficou fora do ar",
  515: "O WhatsApp pediu para reiniciar",
};

/**
 * O motivo do número pareado que caiu e está voltando sozinho. Na queda que o
 * WhatsApp manda religar (408, 428, 440, 500, 503, 515) a Evolution 2.3.7 não
 * avisa close: abre outro socket, que avisa connecting. Para um número já
 * conectado isso não é "aguardando o QR" (a tela ofereceria QR para um
 * aparelho pareado e o vigia deixaria de religar): o status fica conectado com
 * este motivo até vir o open. A tela (src/lib/conversas.ts) usa o mesmo texto.
 */
export const MOTIVO_RECONECTANDO = "Reconectando";

/** O motivo do número desconectado pela ação trocar_numero da tela. A queda
 *  que vem logo depois (o logout que a própria troca pede) não troca este
 *  motivo pelo da queda. */
export const MOTIVO_TROCA_DE_NUMERO = "Troca de número";

/** O motivo legível de uma queda; código desconhecido vai como número. */
export function motivoDaQueda(codigo: unknown): string | null {
  const n = numeroLong(codigo);
  if (n == null) return null;
  return MOTIVO_DA_QUEDA[n] ?? `Código ${n} do WhatsApp`;
}

/** CONNECTION_UPDATE: o status do banco, o motivo e o número conectado. */
export function extrairConexao(data: unknown): {
  status: StatusDoNumero | null;
  motivo: string | null;
  telefone: string | null;
  nomePerfil: string | null;
} {
  const d = obj(data);
  const state = texto(d.state);
  const status: StatusDoNumero | null = state === "open"
    ? "conectado"
    : state === "connecting"
    ? "aguardando_qr"
    : state === "close"
    ? "desconectado"
    : state === "refused"
    ? "recusado"
    : null;
  const motivo = status === "recusado"
    ? "O QR code venceu sem ser lido"
    : status === "desconectado"
    ? motivoDaQueda(d.statusReason)
    : null;
  return {
    status,
    motivo,
    telefone: telefoneDoJid(d.wuid) ?? telefoneDoJid(d.ownerJid),
    nomePerfil: texto(d.profileName),
  };
}

// ── O autor e a prévia ────────────────────────────────────────────────────

export type Autor = "cliente" | "robo" | "equipe_painel" | "equipe_celular";

/** Quem escreveu: o cliente; o sistema (achado em whatsapp_envio pelo id);
 *  ou a equipe pelo celular, que é toda mensagem do buffet fora do registro. */
export function classificarAutor(p: { fromMe: boolean; noRegistro: "robo" | "painel" | null }): Autor {
  if (!p.fromMe) return "cliente";
  if (p.noRegistro === "robo") return "robo";
  if (p.noRegistro === "painel") return "equipe_painel";
  return "equipe_celular";
}

/** O rótulo de quem não tem texto. O mesmo do gatilho da migração
 *  20260930200000, que é quem grava a prévia de verdade na conversa. */
export const ROTULO_DO_TIPO: Partial<Record<TipoDaMensagem, string>> = {
  audio: "Áudio",
  imagem: "Foto",
  documento: "Documento",
  video: "Vídeo",
  figurinha: "Figurinha",
  localizacao: "Localização",
  contato: "Contato",
  enquete: "Enquete",
};

export const TAMANHO_DA_PREVIA = 140;

/** A prévia da lista: o texto (até 140 caracteres) ou o rótulo do tipo. */
export function previa(tipo: string, textoDaMensagem: string | null | undefined): string | null {
  const t = String(textoDaMensagem ?? "").replace(/\s+/g, " ").trim();
  if (t) return t.length > TAMANHO_DA_PREVIA ? `${t.slice(0, TAMANHO_DA_PREVIA - 1)}…` : t;
  return ROTULO_DO_TIPO[tipo as TipoDaMensagem] ?? null;
}

// ── O arquivo ─────────────────────────────────────────────────────────────

/** 5 MB, o mesmo teto do bucket whatsapp-midia. */
export const TETO_DA_MIDIA = 5 * 1024 * 1024;

/** Os tipos de arquivo que o bucket aceita (allowed_mime_types da migração)
 *  e a extensão de cada um no caminho. */
export const EXTENSAO_DO_MIME: Record<string, string> = {
  "audio/ogg": "ogg",
  "audio/mpeg": "mp3",
  "audio/mp4": "m4a",
  "audio/aac": "aac",
  "audio/amr": "amr",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
};

/** "audio/ogg; codecs=opus" vira "audio/ogg" (o bucket compara sem o parâmetro). */
export function mimeBase(mimetype: string | null | undefined): string | null {
  const base = String(mimetype ?? "").split(";")[0].trim().toLowerCase();
  return base || null;
}

export type StatusDaMidia = "pendente" | "baixada" | "grande_demais" | "nao_baixa" | "falhou";

/**
 * O que fazer com o arquivo da mensagem. Só áudio, foto e documento são
 * baixados; vídeo e figurinha ficam no celular. Arquivo acima de 5 MB fica
 * como grande demais. Formato que o bucket não aceita (planilha, docx) e
 * mensagem da sincronização do histórico também não são baixados: baixar o
 * histórico inteiro de uma vez estouraria o tempo da função.
 */
export function statusDaMidia(
  tipo: TipoDaMensagem,
  midia: MidiaDaMensagem | null,
  opcoes: { historico?: boolean } = {},
): StatusDaMidia | null {
  if (tipo === "video" || tipo === "figurinha") return "nao_baixa";
  if (tipo !== "audio" && tipo !== "imagem" && tipo !== "documento") return null;
  if (midia?.tamanho != null && midia.tamanho > TETO_DA_MIDIA) return "grande_demais";
  if (opcoes.historico) return "nao_baixa";
  const base = mimeBase(midia?.mimetype);
  if (base && !(base in EXTENSAO_DO_MIME)) return "nao_baixa";
  return "pendente";
}

/** O caminho no bucket: <empresa>/<conversa>/<id da mensagem>.<ext>. A primeira
 *  pasta é a empresa porque a policy de leitura do Storage olha só para ela. O
 *  nome é o id da linha (uuid), não o do WhatsApp: a mesma wa_id pode existir
 *  dos dois lados da conversa (a unique é por de_mim) e o saneamento juntaria
 *  "A.B" e "A_B"; com o id, cada arquivo só pode ser o da própria mensagem. */
export function caminhoDaMidia(empresaId: string, conversaId: string, mensagemId: string, mimetype: string): string | null {
  const ext = EXTENSAO_DO_MIME[mimeBase(mimetype) ?? ""];
  if (!ext) return null;
  const nome = mensagemId.replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 100);
  return `${empresaId}/${conversaId}/${nome}.${ext}`;
}

// ── O corpo que vai para a fila ───────────────────────────────────────────

/** Os campos binários do protobuf que nada daqui usa (o arquivo é baixado pelo
 *  id): miniatura, chaves e hashes do arquivo, forma de onda do áudio, o
 *  base64 do arquivo. O messageSecret sai daqui também; o da mensagem nova
 *  volta, em base64, por podarBinarios (é o único lugar em que ele serve). */
const CAMPOS_BINARIOS =
  /^(base64|jpegThumbnail|thumbnail\w*|\w+Thumbnail|mediaKey|fileSha256|fileEncSha256|waveform|streamingSidecar|scansSidecar|midQualityFileSha256|midQualityFileEncSha256|messageSecret)$/;

/**
 * O corpo sem os binários. A Evolution passa a mensagem pelo
 * deserializeMessageBuffers, que troca Buffer por Uint8Array, e no JSON cada
 * Uint8Array vira um objeto com uma chave por byte ({"0":255,"1":216,...}):
 * a miniatura de uma foto fica umas 10 vezes maior que ela. Numa
 * sincronização com centenas de fotos isso dava dezenas de MB na fila e na
 * memória da função. Sai pelo nome do campo e pelo formato (objeto só com
 * chaves numéricas, ou o { type: 'Buffer', data } do Node), em qualquer
 * profundidade. Nunca lança.
 */
export function semBinarios(v: unknown, profundidade = 0): unknown {
  if (profundidade > 24) return null;
  if (Array.isArray(v)) return v.map((x) => semBinarios(x, profundidade + 1));
  if (!v || typeof v !== "object") return v;
  const o = v as Obj;
  const chaves = Object.keys(o);
  if (binarioPeloFormato(o, chaves)) return null;
  const limpo: Obj = {};
  for (const k of chaves) {
    if (CAMPOS_BINARIOS.test(k)) continue;
    limpo[k] = semBinarios(o[k], profundidade + 1);
  }
  return limpo;
}

/** O binário que semBinarios reconhece pelo formato: o Uint8Array passado por
 *  JSON (objeto só com chaves numéricas, 8 ou mais) e o Buffer do Node. */
function binarioPeloFormato(o: Obj, chaves: string[]): boolean {
  if (chaves.length >= 8 && chaves.every((k) => /^\d+$/.test(k))) return true;
  return o.type === "Buffer" && Array.isArray(o.data);
}

// ── Os três binários que servem ───────────────────────────────────────────

/** Até onde um binário é aceito (a edição cifrada tem uns 200 bytes; o
 *  segredo, 32): mais que isso não é o que se procura. */
const TETO_DO_BINARIO = 64 * 1024;

const ehByte = (x: unknown) => typeof x === "number" && Number.isInteger(x) && x >= 0 && x <= 255;

/**
 * Bytes de um campo binário, venha como vier. A Evolution manda o mesmo campo
 * de quatro jeitos: objeto com uma chave por byte ({"0":12,"1":200,...}, o
 * Uint8Array passado por JSON no MESSAGES_UPSERT), { type: 'Buffer', data }
 * (o Buffer do Node), texto base64 (o toJSON do protobuf no MESSAGES_EDITED e
 * o que a fila guarda depois de podarBinarios) ou lista de números. Nulo
 * quando não é binário. Nunca lança.
 */
export function bytesDoBinario(v: unknown): Uint8Array | null {
  if (v instanceof Uint8Array) return v.length <= TETO_DO_BINARIO ? v : null;
  if (typeof v === "string") {
    const limpo = v.replace(/\s+/g, "");
    if (!limpo || limpo.length > TETO_DO_BINARIO * 2 || !/^[A-Za-z0-9+/]*={0,2}$/.test(limpo)) return null;
    return base64ParaBytes(limpo);
  }
  let lista: unknown[] | null = null;
  if (Array.isArray(v)) lista = v;
  else if (v && typeof v === "object") {
    const o = v as Obj;
    if (o.type === "Buffer" && Array.isArray(o.data)) lista = o.data;
    else {
      const chaves = Object.keys(o);
      if (chaves.length && chaves.every((k) => /^\d+$/.test(k))) {
        const n = chaves.length;
        // As chaves têm de ser 0..n-1, sem buraco.
        if (!chaves.every((k) => Number(k) < n)) return null;
        lista = Array.from({ length: n }, (_, i) => o[String(i)]);
      }
    }
  }
  if (!lista || !lista.length || lista.length > TETO_DO_BINARIO || !lista.every(ehByte)) return null;
  return Uint8Array.from(lista as number[]);
}

/** Bytes em base64 (o alfabeto padrão, com o "=" do fim). */
export function bytesParaBase64(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin);
}

/** O campo binário em base64, ou nulo. */
export function binarioEmBase64(v: unknown): string | null {
  const bytes = bytesDoBinario(v);
  return bytes?.length ? bytesParaBase64(bytes) : null;
}

/** A cadeia de embrulhos de um `message` até o conteúdo (os mesmos de
 *  desembrulhar), para achar e devolver um campo no mesmo lugar. */
function embrulhosAte(message: Obj): string[] {
  const caminho: string[] = [];
  let m = message;
  for (let volta = 0; volta < 6; volta++) {
    const chave = EMBRULHOS.find((k) => m[k] && typeof m[k] === "object");
    if (!chave) break;
    const dentro = obj(obj(m[chave]).message);
    if (!Object.keys(dentro).length) break;
    caminho.push(chave);
    m = dentro;
  }
  return caminho;
}

function dentroDe(message: Obj, caminho: string[]): Obj {
  let m = message;
  for (const chave of caminho) m = obj(obj(m[chave]).message);
  return m;
}

/**
 * O item sem os binários, MENOS os três que servem para a edição cifrada, que
 * voltam em base64 no mesmo lugar: o messageSecret da mensagem (é com ele que
 * se decifra uma edição dela depois) e o encPayload e o encIv da própria
 * edição. O resto sai como em semBinarios (miniatura, chaves do arquivo).
 */
function itemComOsUteis(raw: unknown): unknown {
  const item = obj(raw);
  const limpo = semBinarios(raw);
  const message = obj(item.message);
  if (!Object.keys(message).length || !limpo || typeof limpo !== "object" || Array.isArray(limpo)) return limpo;
  const caminho = embrulhosAte(message);
  const destinoTopo = obj((limpo as Obj).message);
  const destinoDentro = dentroDe(destinoTopo, caminho);
  const conteudo = dentroDe(message, caminho);

  // O segredo: no messageContextInfo do topo ou no do conteúdo, no mesmo lugar.
  for (const [origem, destino] of [[message, destinoTopo], [conteudo, destinoDentro]] as Array<[Obj, Obj]>) {
    const segredo = binarioEmBase64(obj(origem.messageContextInfo).messageSecret);
    if (segredo && destino.messageContextInfo && typeof destino.messageContextInfo === "object") {
      (destino.messageContextInfo as Obj).messageSecret = segredo;
      break;
    }
  }
  // O cifrado e o IV da edição.
  const cifrada = obj(conteudo.secretEncryptedMessage);
  const cifradaLimpa = destinoDentro.secretEncryptedMessage;
  if (Object.keys(cifrada).length && cifradaLimpa && typeof cifradaLimpa === "object") {
    (cifradaLimpa as Obj).encPayload = binarioEmBase64(cifrada.encPayload);
    (cifradaLimpa as Obj).encIv = binarioEmBase64(cifrada.encIv);
  }
  return limpo;
}

/** Troca os itens de um evento de mensagem mantendo a forma (um item, uma
 *  lista, { messages } ou { chats }). */
function trocarItens(data: unknown, fn: (itens: unknown[]) => unknown[]): unknown {
  if (Array.isArray(data)) return fn(data);
  const o = obj(data);
  if (Array.isArray(o.messages)) return { ...o, messages: fn(o.messages) };
  if (Array.isArray(o.chats)) return { ...o, chats: fn(o.chats) };
  if (!Object.keys(o).length) return data;
  return fn([o])[0] ?? null;
}

/**
 * O `data` que vai para a fila. Na mensagem nova (MESSAGES_UPSERT e
 * SEND_MESSAGE), o messageSecret, o encPayload e o encIv viram base64 em vez
 * de sumir: sem eles a edição cifrada não se lê. Nos outros eventos tudo sai
 * como em semBinarios. A sincronização do histórico (MESSAGES_SET e
 * CHATS_SET) nem passa por aqui: vai reduzida (ver historicoReduzido).
 */
export function podarBinarios(evento: string, data: unknown): unknown {
  if (evento !== "MESSAGES_UPSERT" && evento !== "SEND_MESSAGE") return semBinarios(data);
  return trocarItens(data, (itens) => itens.map(itemComOsUteis));
}

// ── A sincronização do histórico ──────────────────────────────────────────
// Decisão do dono (05/10/2026): ao conectar, o Regra+ não traz as mensagens
// antigas do celular. O histórico (MESSAGES_SET e CHATS_SET) só diz quem já
// era contato do buffet; a fila guarda só isso: nada do conteúdo das
// mensagens antigas (texto, arquivo, citação, segredo) chega a ser gravado.

/** O item de MESSAGES_SET que a fila guarda: quem é o contato, de que lado
 *  foi a mensagem, o nome que o cliente usa e a hora. Sem o `message`. */
export interface ItemDoHistorico {
  key: { id: string | null; remoteJid: string; remoteJidAlt: string | null; fromMe: boolean };
  pushName: string | null;
  messageTimestamp: number | null;
}

/** O item de CHATS_SET que a fila guarda: o jid da conversa (e o outro jid,
 *  se vier) e o nome. */
export interface ChatDoHistorico {
  remoteJid: string;
  remoteJidAlt: string | null;
  name: string | null;
}

/**
 * Um item de MESSAGES_SET reduzido ao que a entrada usa para anotar o
 * contato. Nulo quando não é conversa de contato (grupo, canal, status):
 * nada a anotar, nem a guardar. O pushName da mensagem do buffet é o nome do
 * próprio buffet ("Você") e só número não é nome: os dois ficam nulos.
 * Reduzir o que já foi reduzido dá o mesmo item (a entrada lê a fila com a
 * mesma função, inclusive a linha inteira de antes da decisão). Nunca lança.
 */
export function itemDoHistorico(raw: unknown): ItemDoHistorico | null {
  const item = obj(raw);
  const key = obj(item.key);
  const remoteJid = texto(key.remoteJid);
  // senderPn é o nome antigo do remoteJidAlt no Baileys 6 (como em extrairMensagem).
  const remoteJidAlt = texto(key.remoteJidAlt) ?? texto(key.senderPn);
  if (!remoteJid || !contatoDoJid(remoteJid, remoteJidAlt)) return null;
  const fromMe = key.fromMe === true || key.fromMe === "true";
  return {
    key: { id: texto(key.id), remoteJid, remoteJidAlt, fromMe },
    pushName: fromMe ? null : nomeDoContato(item.pushName),
    messageTimestamp: numeroLong(item.messageTimestamp),
  };
}

/** Um item de CHATS_SET reduzido ao jid e ao nome (a Evolution manda o id da
 *  conversa em remoteJid; o Baileys cru, em id). Nulo quando não é conversa de
 *  contato. Nunca lança. */
export function chatDoHistorico(raw: unknown): ChatDoHistorico | null {
  const i = obj(raw);
  const remoteJid = texto(i.remoteJid) ?? texto(i.id);
  const remoteJidAlt = texto(i.remoteJidAlt);
  if (!remoteJid || !contatoDoJid(remoteJid, remoteJidAlt)) return null;
  return { remoteJid, remoteJidAlt, name: nomeDoContato(i.name) };
}

/**
 * O `data` da sincronização que vai para a fila: a lista dos itens
 * reduzidos, sem o que não é contato. A forma vira sempre lista (o isLatest e
 * o progress da Evolution não servem para nada aqui). A mesma sincronização
 * repetida dá a mesma lista e os mesmos pedaços na fila.
 */
export function historicoReduzido(evento: string, data: unknown): Array<ItemDoHistorico | ChatDoHistorico> {
  const reduzir: (raw: unknown) => ItemDoHistorico | ChatDoHistorico | null =
    evento === "CHATS_SET" ? chatDoHistorico : itemDoHistorico;
  const itens: Array<ItemDoHistorico | ChatDoHistorico> = [];
  for (const raw of itensDoEvento(data)) {
    const r = reduzir(raw);
    if (r) itens.push(r);
  }
  return itens;
}

// ── O ruído do protocolo do WhatsApp ──────────────────────────────────────

/**
 * Campos do protocolMessage interno do WhatsApp. A Evolution 2.3.7 manda
 * MESSAGES_EDITED para QUALQUER protocolMessage, inclusive estes, e o corpo
 * chega com o conteúdo em texto (base64): appStateSyncKeyShare traz em
 * keyData as chaves de sincronização do aparelho. Nada disso é conversa e
 * nada disso pode ficar guardado.
 */
const PROTOCOLO_INTERNO = new Set([
  "keyData",
  "appStateSyncKeyShare",
  "appStateSyncKeyRequest",
  "appStateFatalExceptionNotification",
  "historySyncNotification",
  "initialSecurityNotificationSettingSync",
  "peerDataOperationRequestMessage",
  "peerDataOperationRequestResponseMessage",
]);

/**
 * Algum campo do protocolo interno, em qualquer profundidade? Nunca lança.
 * Roda no corpo inteiro do webhook, antes de podar e dentro dos 2 s de CPU da
 * função: não entra no que semBinarios tira (o campo binário pelo nome e o
 * binário pelo formato), que nunca chega à fila. Entrar byte a byte nas
 * miniaturas custava mais de 1 s numa sincronização com 500 fotos (medido em
 * 01/10/2026); o nome do campo (keyData, appStateSyncKeyShare...) é conferido
 * antes de pular o valor, então o ruído continua achado.
 */
export function temProtocoloInterno(v: unknown, profundidade = 0): boolean {
  if (profundidade > 24 || !v || typeof v !== "object") return false;
  if (Array.isArray(v)) return v.some((x) => temProtocoloInterno(x, profundidade + 1));
  const o = v as Obj;
  const chaves = Object.keys(o);
  if (binarioPeloFormato(o, chaves)) return false;
  for (const k of chaves) {
    if (PROTOCOLO_INTERNO.has(k)) return true;
    if (CAMPOS_BINARIOS.test(k)) continue;
    if (temProtocoloInterno(o[k], profundidade + 1)) return true;
  }
  return false;
}

/** O item de MESSAGES_EDITED que a central usa: a apagada (REVOKE) ou a
 *  edição (MESSAGE_EDIT), no formato cru (o da 2.3.7) ou no do item inteiro. */
function edicaoQueServe(raw: unknown): boolean {
  const d = obj(raw);
  if (temProtocoloInterno(d)) return false;
  if (d.message) {
    const m = extrairMensagem(d);
    return !!(m.edicao || m.edicaoCifrada || m.apagada);
  }
  return lerProtocolo(d) != null;
}

/** O item de mensagem que não é protocolMessage interno (o resto, até o que
 *  vai ser ignorado depois, como grupo, segue o caminho de sempre). */
function mensagemQueServe(raw: unknown): boolean {
  if (temProtocoloInterno(raw)) return false;
  return extrairMensagem(raw).motivoIgnorar !== "protocolo";
}

/**
 * Tira do evento o protocolMessage interno do WhatsApp, antes de qualquer
 * coisa ir para a fila. `descartar` quando não sobra nada: a entrada responde
 * 200 sem gravar. Na lista de mensagens sai só o item de ruído; nos outros
 * eventos, o corpo com um campo do protocolo interno sai inteiro.
 */
export function semRuido(evento: string, data: unknown): { data: unknown; descartar: boolean } {
  const filtro = evento === "MESSAGES_EDITED"
    ? edicaoQueServe
    : ["MESSAGES_UPSERT", "SEND_MESSAGE", "MESSAGES_SET"].includes(evento)
    ? mensagemQueServe
    : null;
  if (!filtro) return { data, descartar: temProtocoloInterno(data) };
  const itens = itensDoEvento(data);
  if (!itens.length) return { data, descartar: false };
  const ficam = itens.filter(filtro);
  if (!ficam.length) return { data: null, descartar: true };
  if (ficam.length === itens.length) return { data, descartar: false };
  return { data: trocarItens(data, () => ficam), descartar: false };
}

/** O nome que o contato usa no WhatsApp. Só número não é nome: a sincronização
 *  preenche o pushName que falta com os dígitos do jid (ou do lid). */
export function nomeDoContato(v: unknown): string | null {
  const s = texto(v);
  if (!s) return null;
  return /^[\d\s+().-]+$/.test(s) ? null : s;
}

/** Base64 (com ou sem o prefixo data:) em bytes. Nulo quando não é base64. */
export function base64ParaBytes(b64: unknown): Uint8Array | null {
  if (typeof b64 !== "string" || !b64) return null;
  const limpo = b64.replace(/^data:[^,]*,/, "").replace(/\s+/g, "");
  try {
    const bin = atob(limpo);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  } catch {
    return null;
  }
}
