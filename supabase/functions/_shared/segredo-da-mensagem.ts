// Central de conversas: o texto novo da edição que o WhatsApp manda cifrada.
//
// CÓDIGO PURO: só Web Crypto, TextEncoder e TextDecoder, que existem no Deno e
// no Node 20+. Roda na whatsapp-entrada e no vitest
// (src/test/segredo-da-mensagem.test.ts) sem cópia e sem dependência.
//
// POR QUE EXISTE: desde 2026 o WhatsApp manda a edição como
// secretEncryptedMessage (secretEncType 2, MESSAGE_EDIT): o texto novo vem
// cifrado com uma chave que sai do messageSecret da mensagem ORIGINAL. O
// Baileys da Evolution 2.3.7 não decifra (o PR 2743 do Baileys, que decifra,
// ainda não entrou), então a central decifra aqui, com o segredo que a
// whatsapp-entrada guardou quando a mensagem original chegou
// (whatsapp_mensagem_segredo).
//
// O ALGORITMO (o do whatsmeow, msgsecret.go, generateMsgSecretKey e
// DecryptSecretEncryptedMessage; conferido contra um vetor público de uma
// edição real, ver docs/CENTRAL-DE-CONVERSAS.md):
//   info = id da original || jid do autor || jid de quem editou || "Message Edit"
//          (texto puro, sem separador; os jids sem aparelho)
//   chave = HKDF-SHA256(messageSecret da original, salt vazio, info, 32 bytes)
//   Message = AES-256-GCM(chave, encIv, sem AAD).decrypt(encPayload)
// O resultado é um Message do protobuf com protocolMessage { key, type: 14,
// editedMessage }: o texto sai do editedMessage, com o leitor mínimo de
// protobuf daqui de baixo (só o que precisa; nada de dependência).
//
// QUEM É O AUTOR: só o autor edita, então o autor e quem editou são a mesma
// pessoa, mas o jid pode ser o @lid ou o telefone. A conversa em modo lid só
// abre com o @lid. Quem chama passa os candidatos e daqui se tenta cada um: a
// etiqueta do GCM recusa a chave errada (não sai texto trocado).
//
// NUNCA LANÇA: chave errada, segredo que falta e formato estranho voltam como
// `{ ok: false, motivo }`. Quem chama marca a mensagem como editada sem o texto.

export type MotivoSemTexto =
  /** Não há o messageSecret da mensagem original (chegou antes de guardar o
   *  segredo, ou foi mandada pela Evolution, que não gera segredo). */
  | "sem_segredo"
  /** A edição chegou sem o cifrado ou o IV. */
  | "sem_dados"
  /** Nenhum autor candidato abriu o cifrado (o @lid do contato ainda não é
   *  conhecido, na maioria das vezes). */
  | "chave"
  /** Abriu, mas não é uma edição da mensagem esperada. */
  | "formato"
  /** Abriu e é a edição certa, mas sem texto (a legenda foi apagada, ou outro
   *  tipo de conteúdo). */
  | "sem_texto";

export type EdicaoDecifrada =
  | { ok: true; texto: string; autor: string }
  | { ok: false; motivo: MotivoSemTexto };

/** O "caso de uso" do HKDF para a edição de mensagem. */
const USO_DA_EDICAO = "Message Edit";
/** No protocolMessage, MESSAGE_EDIT é o tipo 14. */
const TIPO_MESSAGE_EDIT = 14;
/** Até quantos autores candidatos se tentam (cada par custa um HKDF e um AES). */
const MAX_CANDIDATOS = 4;

// ── Bytes ─────────────────────────────────────────────────────────────────

/** Bytes de base64 ou de um Uint8Array; nulo se não der. */
function bytesDe(v: unknown): Uint8Array | null {
  if (v instanceof Uint8Array) return v;
  if (typeof v !== "string") return null;
  const limpo = v.replace(/\s+/g, "");
  if (!limpo || !/^[A-Za-z0-9+/]*={0,2}$/.test(limpo)) return null;
  try {
    const bin = atob(limpo);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  } catch {
    return null;
  }
}

/** Uma cópia num ArrayBuffer próprio: o Web Crypto do Node recusa a vista de
 *  um Uint8Array de outro contexto (o jsdom do vitest) e a de um pedaço. */
const buffer = (b: Uint8Array): ArrayBuffer => {
  const copia = new ArrayBuffer(b.length);
  new Uint8Array(copia).set(b);
  return copia;
};

// ── O jid ─────────────────────────────────────────────────────────────────

/**
 * O jid na forma que entra no HKDF: "<dígitos>@lid" ou
 * "<dígitos>@s.whatsapp.net", sem o aparelho (":12") nem o agente (".1").
 * hosted.lid vira lid; hosted e c.us viram s.whatsapp.net (o ToNonAD do
 * whatsmeow). Nulo quando não é jid de pessoa.
 */
export function jidSemAparelho(jid: unknown): string | null {
  const s = typeof jid === "string" ? jid.trim().toLowerCase() : "";
  const arroba = s.lastIndexOf("@");
  if (arroba < 1) return null;
  const usuario = /^(\d+)/.exec(s.slice(0, arroba))?.[1];
  if (!usuario) return null;
  const dominio = s.slice(arroba + 1);
  if (dominio === "lid" || dominio === "hosted.lid") return `${usuario}@lid`;
  if (dominio === "s.whatsapp.net" || dominio === "c.us" || dominio === "hosted") return `${usuario}@s.whatsapp.net`;
  return null;
}

// ── A chave e o cifrado ───────────────────────────────────────────────────

/** A chave AES da edição (HKDF-SHA256 com salt vazio, 32 bytes). */
export async function chaveDaEdicao(segredo: Uint8Array, idOriginal: string, autor: string, editor: string): Promise<CryptoKey> {
  const info = new TextEncoder().encode(`${idOriginal}${autor}${editor}${USO_DA_EDICAO}`);
  const base = await crypto.subtle.importKey("raw", buffer(segredo), "HKDF", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "HKDF", hash: "SHA-256", salt: new ArrayBuffer(0), info: buffer(info) },
    base,
    256,
  );
  return await crypto.subtle.importKey("raw", bits, "AES-GCM", false, ["decrypt", "encrypt"]);
}

/** Abre o cifrado com a chave; nulo quando a etiqueta do GCM recusa. */
async function abrir(chave: CryptoKey, iv: Uint8Array, cifrado: Uint8Array): Promise<Uint8Array | null> {
  try {
    const aberto = await crypto.subtle.decrypt({ name: "AES-GCM", iv: buffer(iv), tagLength: 128 }, chave, buffer(cifrado));
    return new Uint8Array(aberto);
  } catch {
    return null;
  }
}

// ── O leitor mínimo de protobuf ───────────────────────────────────────────

export interface CampoProtobuf {
  numero: number;
  /** 0 varint, 1 fixo de 64 bits, 2 com tamanho, 5 fixo de 32 bits. */
  tipo: 0 | 1 | 2 | 5;
  /** O varint, como número (os maiores que 2^53 perdem precisão; aqui só se
   *  comparam o tipo e o tamanho). */
  valor?: number;
  bytes?: Uint8Array;
}

/**
 * Os campos de uma mensagem protobuf, no primeiro nível. LANÇA quando os bytes
 * não são protobuf (varint sem fim, tamanho além do fim, grupo, que o WAProto
 * não usa): quem chama trata como "formato".
 */
export function lerProtobuf(b: Uint8Array): CampoProtobuf[] {
  const campos: CampoProtobuf[] = [];
  let i = 0;
  const varint = (): number => {
    let valor = 0;
    let peso = 1;
    for (let n = 0; n < 10; n++) {
      if (i >= b.length) throw new Error("varint cortado");
      const c = b[i++];
      valor += (c & 0x7f) * peso;
      if (!(c & 0x80)) return valor;
      peso *= 128;
    }
    throw new Error("varint longo demais");
  };
  while (i < b.length) {
    const etiqueta = varint();
    const numero = Math.floor(etiqueta / 8);
    const tipo = etiqueta % 8;
    if (numero < 1) throw new Error("campo zero");
    if (tipo === 0) campos.push({ numero, tipo, valor: varint() });
    else if (tipo === 2) {
      const n = varint();
      if (i + n > b.length) throw new Error("tamanho além do fim");
      campos.push({ numero, tipo, bytes: b.subarray(i, i + n) });
      i += n;
    } else if (tipo === 1 || tipo === 5) {
      const n = tipo === 1 ? 8 : 4;
      if (i + n > b.length) throw new Error("fixo além do fim");
      campos.push({ numero, tipo });
      i += n;
    } else throw new Error(`tipo de campo ${tipo}`);
  }
  return campos;
}

/** Os bytes do primeiro campo com tamanho no caminho (12 → 14 → 1, por
 *  exemplo); nulo quando falta um pedaço. Lança como lerProtobuf. */
function noCaminho(b: Uint8Array, caminho: number[]): Uint8Array | null {
  let atual: Uint8Array | null = b;
  for (const numero of caminho) {
    if (!atual) return null;
    atual = lerProtobuf(atual).find((c) => c.numero === numero && c.tipo === 2)?.bytes ?? null;
  }
  return atual;
}

/** Onde mora o texto dentro do editedMessage (um Message), na ordem: texto
 *  simples (conversation 1), texto estendido (6.text 1), legenda da foto
 *  (3.caption 3), do vídeo (9.caption 7), do documento (7.caption 20) e do
 *  documento com legenda (53.message 1 → 7.caption 20). Números conferidos no
 *  WAProto do Baileys e no do whatsmeow. */
const CAMINHOS_DO_TEXTO = [[1], [6, 1], [3, 3], [9, 7], [7, 20], [53, 1, 7, 20]];

/**
 * O texto novo de uma edição já decifrada. Confere que é mesmo a edição da
 * mensagem esperada (protocolMessage do tipo 14, com a key apontando o alvo).
 * Nunca lança.
 */
export function textoDaEdicao(message: Uint8Array, alvo: string): { texto: string } | { motivo: "formato" | "sem_texto" } {
  try {
    let m = message;
    // Defesa: a edição embrulhada em editedMessage (58, FutureProofMessage).
    const embrulho = noCaminho(m, [58, 1]);
    if (embrulho) m = embrulho;
    const protocolo = noCaminho(m, [12]);
    if (!protocolo) return { motivo: "formato" };
    const campos = lerProtobuf(protocolo);
    const tipo = campos.find((c) => c.numero === 2 && c.tipo === 0)?.valor;
    if (tipo !== TIPO_MESSAGE_EDIT) return { motivo: "formato" };
    const idDaKey = noCaminho(protocolo, [1, 3]);
    if (idDaKey && new TextDecoder().decode(idDaKey) !== alvo) return { motivo: "formato" };
    const editada = campos.find((c) => c.numero === 14 && c.tipo === 2)?.bytes;
    if (!editada) return { motivo: "sem_texto" };
    const leitor = new TextDecoder("utf-8");
    for (const caminho of CAMINHOS_DO_TEXTO) {
      let bytes: Uint8Array | null = null;
      try {
        bytes = noCaminho(editada, caminho);
      } catch {
        bytes = null;
      }
      const texto = bytes ? leitor.decode(bytes).trim() : "";
      if (texto) return { texto };
    }
    return { motivo: "sem_texto" };
  } catch {
    return { motivo: "formato" };
  }
}

// ── A edição inteira ──────────────────────────────────────────────────────

/** Os pares (autor, quem editou) a tentar: primeiro o mesmo jid dos dois lados
 *  (só o autor edita), depois as misturas (o lado guardado pode estar em outra
 *  forma, o whatsmeow também tenta). */
function paresDeAutores(autores: unknown[]): Array<[string, string]> {
  const unicos = [...new Set(autores.map(jidSemAparelho).filter((j): j is string => !!j))].slice(0, MAX_CANDIDATOS);
  const pares: Array<[string, string]> = unicos.map((a) => [a, a]);
  for (const a of unicos) for (const e of unicos) if (a !== e) pares.push([a, e]);
  return pares;
}

/**
 * Decifra a edição e devolve o texto novo. `segredo` é o messageSecret da
 * mensagem original (base64 ou bytes, 32), `alvo` é o id dela, `encPayload` e
 * `encIv` vêm da edição (base64 ou bytes) e `autores` são os jids candidatos
 * de quem escreveu a original (o @lid primeiro). Nunca lança.
 */
export async function decifrarEdicao(p: {
  segredo: unknown;
  alvo: string;
  encPayload: unknown;
  encIv: unknown;
  autores: unknown[];
}): Promise<EdicaoDecifrada> {
  try {
    const segredo = bytesDe(p.segredo);
    if (!segredo || segredo.length !== 32) return { ok: false, motivo: "sem_segredo" };
    const cifrado = bytesDe(p.encPayload);
    const iv = bytesDe(p.encIv);
    // O GCM do WhatsApp usa IV de 12 bytes e a etiqueta de 16 no fim do cifrado.
    if (!cifrado || cifrado.length <= 16 || !iv || iv.length !== 12 || !p.alvo) return { ok: false, motivo: "sem_dados" };
    for (const [autor, editor] of paresDeAutores(p.autores)) {
      const chave = await chaveDaEdicao(segredo, p.alvo, autor, editor);
      const aberto = await abrir(chave, iv, cifrado);
      if (!aberto) continue;
      const lido = textoDaEdicao(aberto, p.alvo);
      return "texto" in lido ? { ok: true, texto: lido.texto, autor } : { ok: false, motivo: lido.motivo };
    }
    return { ok: false, motivo: "chave" };
  } catch {
    return { ok: false, motivo: "formato" };
  }
}

/** Para o teste e para quem precisar montar o vetor: cifra como o WhatsApp
 *  cifra (o caminho de volta do decifrarEdicao). */
export async function cifrarEdicao(p: {
  segredo: Uint8Array;
  alvo: string;
  autor: string;
  editor?: string;
  iv: Uint8Array;
  message: Uint8Array;
}): Promise<Uint8Array> {
  const chave = await chaveDaEdicao(p.segredo, p.alvo, p.autor, p.editor ?? p.autor);
  const cifrado = await crypto.subtle.encrypt({ name: "AES-GCM", iv: buffer(p.iv), tagLength: 128 }, chave, buffer(p.message));
  return new Uint8Array(cifrado);
}
