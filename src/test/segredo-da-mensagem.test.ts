// A edição cifrada do WhatsApp (secretEncryptedMessage, MESSAGE_EDIT): o
// decifrar da central de conversas (rodada 2, 01/10/2026).
//
// Dois tipos de prova:
//   . o vetor sintético da pesquisa (scratchpad, vetor-sintetico.mjs), cifrado
//     com o node:crypto (hkdfSync e createCipheriv, como o teste do PR 2743 do
//     Baileys) e conferido aqui com o Web Crypto da função: a chave e o texto
//     batem byte a byte;
//   . ida e volta com o próprio cifrarEdicao, para os casos de borda.
// O vetor público de uma edição real (o do omni, citado em
// docs/CENTRAL-DE-CONVERSAS.md) decifrou na pesquisa com o mesmo algoritmo; ele
// não está aqui porque traz o telefone e o lid reais de quem editou.
//
// A regra que o teste guarda: chave errada, segredo que falta e lixo nunca
// lançam e nunca devolvem texto trocado; voltam com o motivo.
import { createCipheriv, hkdfSync } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  chaveDaEdicao,
  cifrarEdicao,
  decifrarEdicao,
  jidSemAparelho,
  lerProtobuf,
  textoDaEdicao,
} from '../../supabase/functions/_shared/segredo-da-mensagem';

const hex = (s: string) => Uint8Array.from(s.match(/../g)!.map((h) => parseInt(h, 16)));
const b64 = (b: Uint8Array) => Buffer.from(b).toString('base64');

// ── O vetor sintético da pesquisa ──
const SEGREDO = Uint8Array.from({ length: 32 }, (_, i) => i + 1);
const IV = hex('000102030405060708090a0b');
const ID = 'ORIGINAL-MESSAGE-ID';
const AUTOR = '222222222222@lid';
const CHAVE = 'cc3a1bb436f987d690a8237d67f41e7ff07835522d94fc09c0788a422ab357ae';
const ABERTO = hex('62450a290a10343434343434343434343434406c696410011a134f524947494e414c2d4d4553534147452d4944100e720f0a0d746578746f206564697461646f7880c48c909a32');
const CIFRADO = 'IAIQon5YPRS94g1Fs3yMyTSTAEc0gPk3fbrAaq+VzN95BNFfqc6nUuoXHUQTAHwk8e2DPLt0zt9Tvh+ye+uLiYoM54Ph9H8J1e0wQ+WsiGWIrG5ZfFHW';

// ── Um protobuf à mão (o mesmo jeito do vetor) ──
const varint = (n: number) => {
  const o: number[] = [];
  do {
    let b = n % 128;
    n = Math.floor(n / 128);
    if (n) b |= 0x80;
    o.push(b);
  } while (n);
  return o;
};
const enc = (s: string) => [...new TextEncoder().encode(s)];
const ld = (campo: number, bytes: number[]) => [...varint(campo * 8 + 2), ...varint(bytes.length), ...bytes];
const vi = (campo: number, n: number) => [...varint(campo * 8), ...varint(n)];
/** Message { protocolMessage(12) { key(1) { remoteJid, fromMe, id }, type(2), editedMessage(14) } } */
function edicao(alvo: string, editada: number[], tipo = 14) {
  const key = [...ld(1, enc('444444444444@lid')), ...vi(2, 1), ...ld(3, enc(alvo))];
  return Uint8Array.from(ld(12, [...ld(1, key), ...vi(2, tipo), ...ld(14, editada), ...vi(15, 1725000000000)]));
}

describe('o vetor sintético da pesquisa', () => {
  it('a chave do Web Crypto é a mesma do hkdfSync (salt vazio = 32 zeros)', async () => {
    const chave = await chaveDaEdicao(SEGREDO, ID, AUTOR, AUTOR);
    // A chave é só de decifrar e cifrar; conferimos pelo cifrado que ela produz.
    const pelaFuncao = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: IV }, chave, ABERTO));
    const node = Buffer.from(hkdfSync('sha256', Buffer.from(SEGREDO), Buffer.alloc(32), Buffer.from(`${ID}${AUTOR}${AUTOR}Message Edit`), 32));
    expect(node.toString('hex')).toBe(CHAVE);
    const c = createCipheriv('aes-256-gcm', node, Buffer.from(IV));
    const peloNode = Buffer.concat([c.update(Buffer.from(ABERTO)), c.final(), c.getAuthTag()]);
    expect(b64(pelaFuncao)).toBe(peloNode.toString('base64'));
    expect(peloNode.toString('base64')).toBe(CIFRADO);
  });

  it('decifra e tira o texto novo', async () => {
    expect(await decifrarEdicao({ segredo: b64(SEGREDO), alvo: ID, encPayload: CIFRADO, encIv: b64(IV), autores: [AUTOR] }))
      .toEqual({ ok: true, texto: 'texto editado', autor: AUTOR });
  });

  it('o autor pelo telefone não abre (a conversa em modo lid só abre pelo lid)', async () => {
    expect(await decifrarEdicao({ segredo: b64(SEGREDO), alvo: ID, encPayload: CIFRADO, encIv: b64(IV), autores: ['111111111111@s.whatsapp.net'] }))
      .toEqual({ ok: false, motivo: 'chave' });
    // Com os dois candidatos, o lid abre mesmo vindo depois.
    expect(await decifrarEdicao({
      segredo: b64(SEGREDO), alvo: ID, encPayload: CIFRADO, encIv: b64(IV),
      autores: ['111111111111@s.whatsapp.net', '222222222222:7@lid'],
    })).toMatchObject({ ok: true, texto: 'texto editado', autor: AUTOR });
  });

  it('outro id, outro segredo ou outro IV também não abrem', async () => {
    const base = { segredo: b64(SEGREDO), alvo: ID, encPayload: CIFRADO, encIv: b64(IV), autores: [AUTOR] };
    expect(await decifrarEdicao({ ...base, alvo: 'OUTRO-ID' })).toEqual({ ok: false, motivo: 'chave' });
    expect(await decifrarEdicao({ ...base, segredo: b64(new Uint8Array(32)) })).toEqual({ ok: false, motivo: 'chave' });
    expect(await decifrarEdicao({ ...base, encIv: b64(new Uint8Array(12)) })).toEqual({ ok: false, motivo: 'chave' });
    // Um bit trocado no cifrado: a etiqueta do GCM recusa.
    const estragado = Buffer.from(CIFRADO, 'base64');
    estragado[3] ^= 1;
    expect(await decifrarEdicao({ ...base, encPayload: estragado.toString('base64') })).toEqual({ ok: false, motivo: 'chave' });
  });
});

describe('o que falta ou vem estranho', () => {
  it('sem segredo, sem cifrado ou sem IV: o motivo, nunca erro', async () => {
    const base = { segredo: b64(SEGREDO), alvo: ID, encPayload: CIFRADO, encIv: b64(IV), autores: [AUTOR] };
    expect(await decifrarEdicao({ ...base, segredo: null })).toEqual({ ok: false, motivo: 'sem_segredo' });
    expect(await decifrarEdicao({ ...base, segredo: b64(new Uint8Array(16)) })).toEqual({ ok: false, motivo: 'sem_segredo' });
    expect(await decifrarEdicao({ ...base, segredo: '%%%' })).toEqual({ ok: false, motivo: 'sem_segredo' });
    expect(await decifrarEdicao({ ...base, encPayload: null })).toEqual({ ok: false, motivo: 'sem_dados' });
    expect(await decifrarEdicao({ ...base, encIv: b64(new Uint8Array(16)) })).toEqual({ ok: false, motivo: 'sem_dados' });
    expect(await decifrarEdicao({ ...base, encPayload: b64(new Uint8Array(10)) })).toEqual({ ok: false, motivo: 'sem_dados' });
    expect(await decifrarEdicao({ ...base, autores: [] })).toEqual({ ok: false, motivo: 'chave' });
    expect(await decifrarEdicao({ ...base, autores: ['grupo@g.us', 42, null] })).toEqual({ ok: false, motivo: 'chave' });
  });

  it('abre, mas não é a edição da mensagem esperada: formato; sem texto: sem_texto', async () => {
    const ida = async (message: Uint8Array, alvo = 'M1') =>
      decifrarEdicao({
        segredo: SEGREDO, alvo, encIv: IV, autores: [AUTOR],
        encPayload: await cifrarEdicao({ segredo: SEGREDO, alvo, autor: AUTOR, iv: IV, message }),
      });
    // O tipo do protocolMessage não é 14 (é o REVOKE, 0).
    expect(await ida(edicao('M1', ld(1, enc('x')), 0))).toEqual({ ok: false, motivo: 'formato' });
    // A key de dentro aponta outra mensagem.
    expect(await ida(edicao('M2', ld(1, enc('x'))), 'M1')).toEqual({ ok: false, motivo: 'formato' });
    // Não é protobuf.
    expect(await ida(Uint8Array.from([0xff, 0xff, 0xff]))).toEqual({ ok: false, motivo: 'formato' });
    // A edição de uma foto que tirou a legenda.
    expect(await ida(edicao('M1', ld(3, ld(1, enc('image/jpeg')))))).toEqual({ ok: false, motivo: 'sem_texto' });
  });
});

describe('ida e volta', () => {
  it('o texto sai de cada lugar em que o WhatsApp põe texto', async () => {
    const casos: Array<[string, number[]]> = [
      ['conversation', ld(1, enc('Para 120 pessoas'))],
      ['texto estendido', ld(6, ld(1, enc('Para 120 pessoas')))],
      ['legenda da foto', ld(3, [...ld(1, enc('image/jpeg')), ...ld(3, enc('Para 120 pessoas'))])],
      ['legenda do vídeo', ld(9, ld(7, enc('Para 120 pessoas')))],
      ['legenda do documento', ld(7, ld(20, enc('Para 120 pessoas')))],
      ['documento com legenda', ld(53, ld(1, ld(7, ld(20, enc('Para 120 pessoas')))))],
    ];
    const segredo = crypto.getRandomValues(new Uint8Array(32));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    for (const [nome, editada] of casos) {
      const cifrado = await cifrarEdicao({ segredo, alvo: '3EB0ABC', autor: '5511987650001@s.whatsapp.net', iv, message: edicao('3EB0ABC', editada) });
      expect(await decifrarEdicao({ segredo: b64(segredo), alvo: '3EB0ABC', encPayload: b64(cifrado), encIv: b64(iv), autores: ['5511987650001@s.whatsapp.net'] }), nome)
        .toMatchObject({ ok: true, texto: 'Para 120 pessoas' });
    }
  });

  it('acentos e emoji passam inteiros; a edição embrulhada (58) também', async () => {
    const segredo = crypto.getRandomValues(new Uint8Array(32));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const texto = 'Promoção de verão 🎉 até sábado';
    const embrulhada = Uint8Array.from(ld(58, ld(1, [...edicao('X1', ld(1, enc(texto)))])));
    for (const message of [edicao('X1', ld(1, enc(texto))), embrulhada]) {
      const cifrado = await cifrarEdicao({ segredo, alvo: 'X1', autor: AUTOR, iv, message });
      expect(await decifrarEdicao({ segredo, alvo: 'X1', encPayload: cifrado, encIv: iv, autores: [AUTOR] }))
        .toEqual({ ok: true, texto, autor: AUTOR });
    }
  });
});

describe('as peças', () => {
  it('o jid sem aparelho, na forma do HKDF', () => {
    expect(jidSemAparelho('5511987650001:12@s.whatsapp.net')).toBe('5511987650001@s.whatsapp.net');
    expect(jidSemAparelho('5511987650001@c.us')).toBe('5511987650001@s.whatsapp.net');
    expect(jidSemAparelho('5511987650001@hosted')).toBe('5511987650001@s.whatsapp.net');
    expect(jidSemAparelho('123456789012345:68@lid')).toBe('123456789012345@lid');
    expect(jidSemAparelho('123456789012345.1:2@hosted.lid')).toBe('123456789012345@lid');
    expect(jidSemAparelho('120363025246125486@g.us')).toBeNull();
    expect(jidSemAparelho('status@broadcast')).toBeNull();
    expect(jidSemAparelho(null)).toBeNull();
  });

  it('o leitor de protobuf lê o vetor e recusa o que não é protobuf', () => {
    const campos = lerProtobuf(ABERTO);
    expect(campos.map((c) => [c.numero, c.tipo])).toEqual([[12, 2]]);
    expect(textoDaEdicao(ABERTO, ID)).toEqual({ texto: 'texto editado' });
    expect(textoDaEdicao(ABERTO, 'OUTRO')).toEqual({ motivo: 'formato' });
    // varint sem fim, tamanho além do fim, grupo (tipo 3), campo zero.
    for (const lixo of [[0x08, 0xff], [0x0a, 0x05, 0x01], [0x0b], [0x00, 0x01]]) {
      expect(() => lerProtobuf(Uint8Array.from(lixo)), String(lixo)).toThrow();
      expect(textoDaEdicao(Uint8Array.from(lixo), ID)).toEqual({ motivo: 'formato' });
    }
    // Os fixos de 32 e 64 bits são pulados.
    expect(lerProtobuf(Uint8Array.from([0x0d, 1, 2, 3, 4, 0x11, 1, 2, 3, 4, 5, 6, 7, 8, 0x18, 0x96, 0x01])))
      .toEqual([{ numero: 1, tipo: 5 }, { numero: 2, tipo: 1 }, { numero: 3, tipo: 0, valor: 150 }]);
  });
});
