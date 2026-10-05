// O leitor das mensagens da Evolution API (central de conversas, marco 1).
//
// Os exemplos abaixo seguem o formato da Evolution 2.3.7 conferido no código
// dela (o corpo do webhook { event, instance, data, date_time } e o item de
// MESSAGES_UPSERT já passado pelo prepareMessage: extendedTextMessage virado
// conversation, contextInfo no topo, messageTimestamp em segundos). O teste
// com o chip real confirma; se o formato mudar, é aqui que se acrescenta o
// caso novo antes de mexer no leitor.
//
// A regra que o teste guarda: formato inesperado nunca lança. Vira `ignorar`
// com o motivo, ou nulo, porque um erro no leitor trava a fila do buffet.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  base64ParaBytes,
  binarioEmBase64,
  bytesDoBinario,
  caminhoDaMidia,
  chatDoHistorico,
  classificarAutor,
  compararNumero,
  contatoDoJid,
  desembrulhar,
  extrairApagada,
  extrairAtualizacao,
  extrairConexao,
  extrairEdicao,
  extrairMensagem,
  finalDoTelefone,
  formasDoCelular,
  formasDoNumero,
  historicoReduzido,
  itemDoHistorico,
  itensDoEvento,
  lerJid,
  mesmoNumero,
  nomeDoContato,
  nomeDoEvento,
  numeroDoTimestamp,
  podarBinarios,
  previa,
  semBinarios,
  semRuido,
  statusAvanca,
  statusDaMidia,
  statusDeEntrega,
  telefoneDoBuffet,
  telefoneDoJid,
  temProtocoloInterno,
} from '../../supabase/functions/_shared/whatsapp-mensagem';

const ler = (c: string) => readFileSync(join(process.cwd(), c), 'utf8');
const TRAVESSAO = String.fromCharCode(0x2014);

const CLIENTE = '5511987650001@s.whatsapp.net';
const TS = 1790000000; // 21/09/2026, em segundos

/** Um item de MESSAGES_UPSERT como a Evolution 2.3.7 manda. */
const item = (message: Record<string, unknown>, extra: Record<string, unknown> = {}) => ({
  key: { id: '3EB0A1B2C3D4E5F6A7B8', remoteJid: CLIENTE, fromMe: false },
  pushName: 'Ana Souza',
  status: 'DELIVERY_ACK',
  message,
  messageType: Object.keys(message)[0],
  messageTimestamp: TS,
  instanceId: 'b5c1d2e3-0000-4000-8000-000000000001',
  source: 'android',
  ...extra,
});

describe('o nome do evento', () => {
  it('ponto, traço e maiúsculo viram a forma canônica', () => {
    expect(nomeDoEvento('messages.upsert')).toBe('MESSAGES_UPSERT');
    expect(nomeDoEvento('MESSAGES_UPSERT')).toBe('MESSAGES_UPSERT');
    expect(nomeDoEvento('messages-upsert')).toBe('MESSAGES_UPSERT');
    expect(nomeDoEvento('connection.update')).toBe('CONNECTION_UPDATE');
    expect(nomeDoEvento('qrcode.updated')).toBe('QRCODE_UPDATED');
    expect(nomeDoEvento('send.message')).toBe('SEND_MESSAGE');
    expect(nomeDoEvento(undefined)).toBe('');
    expect(nomeDoEvento(42)).toBe('42');
  });
});

describe('a hora da mensagem', () => {
  it('number, string e Long do protobuf dão a mesma data', () => {
    const esperado = new Date(TS * 1000).toISOString();
    expect(numeroDoTimestamp(TS)?.toISOString()).toBe(esperado);
    expect(numeroDoTimestamp(String(TS))?.toISOString()).toBe(esperado);
    expect(numeroDoTimestamp({ low: TS, high: 0, unsigned: true })?.toISOString()).toBe(esperado);
  });

  it('o low com sinal do Long (acima de 2^31) é lido sem sinal', () => {
    const segundos = 2 ** 31 + 10; // 2038
    expect(numeroDoTimestamp({ low: segundos | 0, high: 0 })?.getTime()).toBe(segundos * 1000);
  });

  it('já em milissegundos não multiplica de novo; lixo vira nulo', () => {
    expect(numeroDoTimestamp(TS * 1000)?.getTime()).toBe(TS * 1000);
    for (const v of [null, undefined, '', 'amanhã', 0, -5, {}, [], NaN]) expect(numeroDoTimestamp(v)).toBeNull();
  });
});

describe('o jid', () => {
  it('cada tipo', () => {
    expect(lerJid(CLIENTE)).toEqual({ tipo: 'contato', digitos: '5511987650001' });
    expect(lerJid('5511987650001@c.us')).toEqual({ tipo: 'contato', digitos: '5511987650001' });
    expect(lerJid('5511987650001:12@s.whatsapp.net')).toEqual({ tipo: 'contato', digitos: '5511987650001' });
    expect(lerJid('123456789012345@lid')).toEqual({ tipo: 'lid', digitos: '123456789012345' });
    expect(lerJid('120363025246125486@g.us').tipo).toBe('grupo');
    expect(lerJid('status@broadcast').tipo).toBe('status');
    expect(lerJid('1234567890@broadcast').tipo).toBe('broadcast');
    expect(lerJid('120363170000000000@newsletter').tipo).toBe('newsletter');
    for (const v of ['', 'sem-arroba', '@s.whatsapp.net', 'abc@s.whatsapp.net', null, 5, {}]) {
      expect(lerJid(v).tipo, JSON.stringify(v)).toBe('outro');
    }
  });

  it('o telefone só sai de jid de contato', () => {
    expect(telefoneDoJid(CLIENTE)).toBe('5511987650001');
    expect(telefoneDoJid('123456789012345@lid')).toBeNull();
    expect(telefoneDoJid('120363025246125486@g.us')).toBeNull();
  });

  it('o contato junta o telefone e o lid, venha cada um de que lado vier', () => {
    expect(contatoDoJid(CLIENTE)).toEqual({ telefone: '5511987650001', lid: null });
    expect(contatoDoJid('123456789012345@lid', CLIENTE)).toEqual({ telefone: '5511987650001', lid: '123456789012345' });
    expect(contatoDoJid(CLIENTE, '123456789012345@lid')).toEqual({ telefone: '5511987650001', lid: '123456789012345' });
    expect(contatoDoJid('123456789012345@lid')).toEqual({ telefone: null, lid: '123456789012345' });
    expect(contatoDoJid('120363025246125486@g.us', CLIENTE)).toBeNull();
  });
});

describe('o embrulho', () => {
  it('tira temporária, visualização única e documento com legenda, um dentro do outro', () => {
    const dentro = { conversation: 'oi' };
    expect(desembrulhar({ ephemeralMessage: { message: dentro } })).toEqual(dentro);
    expect(desembrulhar({ viewOnceMessageV2: { message: { imageMessage: { caption: 'x' } } } })).toEqual({ imageMessage: { caption: 'x' } });
    expect(desembrulhar({ ephemeralMessage: { message: { viewOnceMessage: { message: dentro } } } })).toEqual(dentro);
    expect(desembrulhar({ documentWithCaptionMessage: { message: { documentMessage: { fileName: 'a.pdf' } } } }))
      .toEqual({ documentMessage: { fileName: 'a.pdf' } });
    expect(desembrulhar(null)).toEqual({});
    expect(desembrulhar({ ephemeralMessage: {} })).toEqual({ ephemeralMessage: {} });
  });
});

describe('a mensagem', () => {
  it('texto simples', () => {
    const m = extrairMensagem(item({ conversation: 'Oi, queria orçar uma festa' }));
    expect(m).toMatchObject({
      waId: '3EB0A1B2C3D4E5F6A7B8', fromMe: false, remoteJid: CLIENTE, pushName: 'Ana Souza',
      tipo: 'texto', texto: 'Oi, queria orçar uma festa', midia: null, respondeA: null,
      reacao: null, edicao: null, apagada: null, ignorar: false,
    });
    expect(m.enviadaEm?.getTime()).toBe(TS * 1000);
  });

  it('texto com citação: a Evolution sobe o contextInfo; o Baileys cru deixa dentro', () => {
    const daEvolution = extrairMensagem(item(
      { conversation: 'Pode ser sábado' },
      { contextInfo: { stanzaId: 'BAE5ABC', participant: CLIENTE, quotedMessage: { conversation: 'Qual dia?' } } },
    ));
    expect(daEvolution).toMatchObject({ tipo: 'texto', texto: 'Pode ser sábado', respondeA: 'BAE5ABC' });

    const cru = extrairMensagem(item({
      extendedTextMessage: { text: 'Pode ser sábado', contextInfo: { stanzaId: 'BAE5DEF', quotedMessage: {} } },
    }));
    expect(cru).toMatchObject({ tipo: 'texto', texto: 'Pode ser sábado', respondeA: 'BAE5DEF' });
  });

  it('imagem com legenda, com o tamanho em Long', () => {
    const m = extrairMensagem(item({
      imageMessage: { url: 'https://mmg.whatsapp.net/x', mimetype: 'image/jpeg', caption: 'O salão', fileLength: { low: 245678, high: 0, unsigned: true } },
      messageContextInfo: { deviceListMetadata: {} },
    }));
    expect(m).toMatchObject({ tipo: 'imagem', texto: 'O salão' });
    expect(m.midia).toEqual({ mimetype: 'image/jpeg', nome_arquivo: null, tamanho: 245678, segundos: null });
  });

  it('áudio de voz (ptt), com o tamanho em texto', () => {
    const m = extrairMensagem(item({ audioMessage: { mimetype: 'audio/ogg; codecs=opus', seconds: 14, ptt: true, fileLength: '23456' } }));
    expect(m).toMatchObject({ tipo: 'audio', texto: null });
    expect(m.midia).toEqual({ mimetype: 'audio/ogg; codecs=opus', nome_arquivo: null, tamanho: 23456, segundos: 14 });
  });

  it('documento (com legenda no embrulho próprio)', () => {
    const m = extrairMensagem(item({
      documentWithCaptionMessage: { message: { documentMessage: { fileName: 'Cardápio.pdf', caption: 'Segue', mimetype: 'application/pdf', fileLength: 102400 } } },
    }));
    expect(m).toMatchObject({ tipo: 'documento', texto: 'Segue' });
    expect(m.midia).toEqual({ mimetype: 'application/pdf', nome_arquivo: 'Cardápio.pdf', tamanho: 102400, segundos: null });
  });

  it('vídeo, figurinha, localização, contato e enquete', () => {
    expect(extrairMensagem(item({ videoMessage: { mimetype: 'video/mp4', seconds: 30, caption: 'Olha' } }))).toMatchObject({ tipo: 'video', texto: 'Olha' });
    expect(extrairMensagem(item({ stickerMessage: { mimetype: 'image/webp' } })).tipo).toBe('figurinha');
    expect(extrairMensagem(item({ locationMessage: { degreesLatitude: -23.5, degreesLongitude: -46.6, name: 'Buffet', address: 'Rua A, 10' } })))
      .toMatchObject({ tipo: 'localizacao', texto: 'Buffet, Rua A, 10' });
    expect(extrairMensagem(item({ contactMessage: { displayName: 'Carlos', vcard: 'BEGIN:VCARD' } }))).toMatchObject({ tipo: 'contato', texto: 'Carlos' });
    expect(extrairMensagem(item({ pollCreationMessageV3: { name: 'Qual sabor?', options: [] } }))).toMatchObject({ tipo: 'enquete', texto: 'Qual sabor?' });
  });

  it('reação não vira bolha: aponta a mensagem alvo; emoji vazio é tirar a reação', () => {
    const r = extrairMensagem(item({ reactionMessage: { key: { id: 'ALVO1', remoteJid: CLIENTE, fromMe: true }, text: '👍', senderTimestampMs: '1790000000000' } }));
    expect(r).toMatchObject({ ignorar: false, reacao: { alvo: 'ALVO1', emoji: '👍' } });
    const tirou = extrairMensagem(item({ reactionMessage: { key: { id: 'ALVO1' }, text: '' } }));
    expect(tirou.reacao).toEqual({ alvo: 'ALVO1', emoji: '' });
  });

  it('apagar para todos (REVOKE, número ou nome) marca a apagada', () => {
    for (const type of [0, 'REVOKE']) {
      const m = extrairMensagem(item({ protocolMessage: { key: { id: 'ALVO2', remoteJid: CLIENTE, fromMe: false }, type } }));
      expect(m, String(type)).toMatchObject({ ignorar: false, apagada: { alvo: 'ALVO2' }, edicao: null });
    }
  });

  it('edição (MESSAGE_EDIT) traz o texto novo; editedMessage embrulhado também', () => {
    const m = extrairMensagem(item({
      protocolMessage: { key: { id: 'ALVO3' }, type: 14, editedMessage: { conversation: 'Sábado às 19h' }, timestampMs: '1790000100000' },
    }));
    expect(m).toMatchObject({ edicao: { alvo: 'ALVO3', texto: 'Sábado às 19h' }, apagada: null });

    const embrulhada = extrairMensagem(item({
      editedMessage: { message: { protocolMessage: { key: { id: 'ALVO4' }, type: 'MESSAGE_EDIT', editedMessage: { extendedTextMessage: { text: 'Corrigido' } } } } },
    }));
    expect(embrulhada.edicao).toEqual({ alvo: 'ALVO4', texto: 'Corrigido' });
  });

  it('temporária embrulhando texto e visualização única', () => {
    expect(extrairMensagem(item({ ephemeralMessage: { message: { extendedTextMessage: { text: 'some em 7 dias' } } } })))
      .toMatchObject({ tipo: 'texto', texto: 'some em 7 dias', ignorar: false });
    expect(extrairMensagem(item({ viewOnceMessageV2: { message: { imageMessage: { mimetype: 'image/jpeg', caption: 'uma vez' } } } })))
      .toMatchObject({ tipo: 'imagem', texto: 'uma vez' });
  });

  it('grupo, status, lista de transmissão e canal são ignorados com o motivo', () => {
    const de = (remoteJid: string) => extrairMensagem(item({ conversation: 'oi' }, { key: { id: 'X1', remoteJid, fromMe: false } }));
    expect(de('120363025246125486@g.us')).toMatchObject({ ignorar: true, motivoIgnorar: 'grupo' });
    expect(de('status@broadcast')).toMatchObject({ ignorar: true, motivoIgnorar: 'status' });
    expect(de('1234567890@broadcast')).toMatchObject({ ignorar: true, motivoIgnorar: 'broadcast' });
    expect(de('120363170000000000@newsletter')).toMatchObject({ ignorar: true, motivoIgnorar: 'newsletter' });
  });

  it('contato que só tem lid, com o telefone no remoteJidAlt', () => {
    const m = extrairMensagem(item({ conversation: 'oi' }, {
      key: { id: 'L1', remoteJid: '123456789012345@lid', remoteJidAlt: CLIENTE, fromMe: false, addressingMode: 'lid' },
    }));
    expect(m).toMatchObject({ ignorar: false, remoteJid: '123456789012345@lid', remoteJidAlt: CLIENTE });
    expect(contatoDoJid(m.remoteJid, m.remoteJidAlt)).toEqual({ telefone: '5511987650001', lid: '123456789012345' });
  });

  it('mensagem do buffet (fromMe) vem com o status', () => {
    const m = extrairMensagem(item({ conversation: 'Bom dia!' }, {
      key: { id: '3EB0FF', remoteJid: CLIENTE, fromMe: true }, pushName: 'Você', status: 'SERVER_ACK',
    }));
    expect(m).toMatchObject({ fromMe: true, statusEnvio: 'servidor', ignorar: false });
  });

  it('o que não é mensagem é ignorado e nada disso lança', () => {
    const casos: Array<[unknown, string]> = [
      [item({ pollUpdateMessage: { pollCreationMessageKey: { id: 'P' } } }), 'pollUpdateMessage'],
      [item({ senderKeyDistributionMessage: { groupId: 'g' } }), 'sem_conteudo'],
      [item({ messageContextInfo: { deviceListMetadata: {} } }), 'sem_conteudo'],
      [item({ protocolMessage: { key: { id: 'Z' }, type: 3 } }), 'protocolo'],
      [item({ conversation: '   ' }), 'texto_vazio'],
      [{ key: { id: 'S', remoteJid: CLIENTE }, messageStubType: 2, messageTimestamp: TS }, 'aviso_do_sistema'],
      [{ key: { remoteJid: CLIENTE }, message: { conversation: 'sem id' } }, 'sem_id'],
    ];
    for (const [raw, motivo] of casos) {
      expect(extrairMensagem(raw), motivo).toMatchObject({ ignorar: true, motivoIgnorar: motivo });
    }
    for (const lixo of [null, undefined, 42, 'texto', [], {}, { key: null, message: 'x' }, { key: { id: 5 } }]) {
      expect(() => extrairMensagem(lixo)).not.toThrow();
      expect(extrairMensagem(lixo).ignorar).toBe(true);
    }
  });

  it('conteúdo desconhecido não se perde: vira "outro"', () => {
    expect(extrairMensagem(item({ eventMessage: { name: 'Festa' } }))).toMatchObject({ tipo: 'outro', ignorar: false });
  });
});

describe('os itens de um evento', () => {
  it('um item, uma lista ou { messages }', () => {
    const um = item({ conversation: 'a' });
    expect(itensDoEvento(um)).toEqual([um]);
    expect(itensDoEvento([um, um])).toHaveLength(2);
    expect(itensDoEvento({ messages: [um] })).toEqual([um]);
    expect(itensDoEvento(null)).toEqual([]);
    expect(itensDoEvento({})).toEqual([]);
  });
});

describe('edição, apagada e status fora do MESSAGES_UPSERT', () => {
  it('MESSAGES_EDITED manda o protocolMessage cru, com a key vista por quem editou', () => {
    expect(extrairEdicao({ key: { id: 'E1', remoteJid: CLIENTE, fromMe: true }, type: 14, editedMessage: { conversation: 'novo' } }))
      .toEqual({ alvo: 'E1', texto: 'novo', fromMe: true, remoteJid: CLIENTE, remoteJidAlt: null, formato: 'protocolo' });
    // O item inteiro traz a key de fora (a do buffet): é ela que diz quem editou.
    expect(extrairEdicao(item({ protocolMessage: { key: { id: 'E2', fromMe: true }, type: 14, editedMessage: { conversation: 'x' } } })))
      .toEqual({ alvo: 'E2', texto: 'x', fromMe: false, remoteJid: CLIENTE, remoteJidAlt: null, formato: 'item' });
    expect(extrairEdicao({})).toBeNull();
  });

  it('MESSAGES_DELETE: a key com o lado de quem apagou; o registro da Evolution mira o key.id', () => {
    expect(extrairApagada({ id: 'D1', remoteJid: CLIENTE, fromMe: false }))
      .toEqual({ alvo: 'D1', fromMe: false, remoteJid: CLIENTE, remoteJidAlt: null });
    expect(extrairApagada({ key: { id: 'D2' } })).toEqual({ alvo: 'D2', fromMe: null, remoteJid: null, remoteJidAlt: null });
    // Apagar pela API: { id interno, key, message original, status DELETED }.
    expect(extrairApagada({
      id: 'cm1interno', key: { id: '3EB0D3', remoteJid: CLIENTE, fromMe: true }, message: { conversation: 'Oi' }, status: 'DELETED',
    })).toEqual({ alvo: '3EB0D3', fromMe: true, remoteJid: CLIENTE, remoteJidAlt: null });
    // O item com o protocolMessage REVOKE: quem apagou é a key de fora.
    expect(extrairApagada(item({ protocolMessage: { key: { id: 'D4' }, type: 0 } })))
      .toEqual({ alvo: 'D4', fromMe: false, remoteJid: CLIENTE, remoteJidAlt: null });
    expect(extrairApagada({})).toBeNull();
  });

  it('MESSAGES_UPDATE: o status em texto ou número, só para a frente', () => {
    expect(extrairAtualizacao({ keyId: 'U1', remoteJid: CLIENTE, fromMe: true, status: 'READ' }))
      .toEqual({ waId: 'U1', fromMe: true, status: 'lida' });
    expect(extrairAtualizacao({ keyId: 'U1', status: 3 })).toEqual({ waId: 'U1', fromMe: null, status: 'entregue' });
    expect(extrairAtualizacao({ keyId: 'U1', status: 'QUALQUER' })).toBeNull();
    expect(statusDeEntrega('PLAYED')).toBe('lida');
    expect(statusDeEntrega('PENDING')).toBe('pendente');
    expect(statusDeEntrega('ERROR')).toBe('erro');
    expect(statusAvanca('entregue', 'lida')).toBe(true);
    expect(statusAvanca('lida', 'entregue')).toBe(false);
    expect(statusAvanca(null, 'servidor')).toBe(true);
    expect(statusAvanca('servidor', 'servidor')).toBe(false);
    expect(statusAvanca('pendente', 'erro')).toBe(true);
    expect(statusAvanca('entregue', 'erro')).toBe(false);
  });
});

describe('a conexão', () => {
  it('cada estado vira o status do banco', () => {
    expect(extrairConexao({ instance: 'r3-x', state: 'open', statusReason: 200, wuid: '5511999990000@s.whatsapp.net', profileName: 'Buffet Alegria' }))
      .toEqual({ status: 'conectado', motivo: null, telefone: '5511999990000', nomePerfil: 'Buffet Alegria' });
    expect(extrairConexao({ state: 'connecting' }).status).toBe('aguardando_qr');
    expect(extrairConexao({ state: 'close', statusReason: 401 })).toMatchObject({ status: 'desconectado', motivo: 'O aparelho foi desconectado pelo celular' });
    expect(extrairConexao({ state: 'close', statusReason: 999 }).motivo).toBe('Código 999 do WhatsApp');
    expect(extrairConexao({ state: 'refused' })).toMatchObject({ status: 'recusado', motivo: 'O QR code venceu sem ser lido' });
    expect(extrairConexao({}).status).toBeNull();
  });

  it('a troca de número: o mesmo celular com e sem o nono dígito é o mesmo; outro é a troca', () => {
    expect(compararNumero(null, '5531987654321')).toBe('primeiro');
    expect(compararNumero('5531987654321', '553187654321')).toBe('mesmo');
    expect(compararNumero('5531987654321', '5531987654321')).toBe('mesmo');
    expect(compararNumero('5531987654321', '5511987650001')).toBe('outro');
    expect(compararNumero('5531987654321', null)).toBe('sem_dado');
    expect(mesmoNumero('14155550123', '14155550123')).toBe(true);
    // O registro da troca guarda só o final do número.
    expect(finalDoTelefone('5531987654321')).toBe('4321');
    expect(finalDoTelefone(null)).toBeNull();
  });

  it('o número do buffet da conversa: o sender do evento, na forma gravada; sem sender, o gravado', () => {
    expect(telefoneDoBuffet('5511999990000@s.whatsapp.net', '5511999990000')).toBe('5511999990000');
    // O evento do número anterior fica no número anterior.
    expect(telefoneDoBuffet('5511999990000@s.whatsapp.net', '5521988887777')).toBe('5511999990000');
    // Com e sem o nono dígito é o mesmo número: vale a forma gravada.
    expect(telefoneDoBuffet('553187654321@s.whatsapp.net', '5531987654321')).toBe('5531987654321');
    expect(telefoneDoBuffet(null, '5531987654321')).toBe('5531987654321');
    expect(telefoneDoBuffet('123456789012345@lid', '5531987654321')).toBe('5531987654321');
    expect(telefoneDoBuffet(undefined, null)).toBe('');
  });
});

describe('o telefone', () => {
  it('formasDoCelular: com e sem o nono dígito, a com o 9 primeiro', () => {
    expect(formasDoCelular('+553187654321')).toEqual(['+5531987654321', '+553187654321']);
    expect(formasDoCelular('+5531987654321')).toEqual(['+5531987654321', '+553187654321']);
    expect(formasDoCelular('+553132951717')).toEqual(['+553132951717']);
    expect(formasDoCelular('+14155550123')).toEqual(['+14155550123']);
  });

  it('formasDoNumero: os dígitos do jid, com o DDI que veio (o número dos EUA não ganha 55)', () => {
    expect(formasDoNumero('553187654321')).toEqual(['5531987654321', '553187654321']);
    expect(formasDoNumero('5511987650001')).toEqual(['5511987650001', '551187650001']);
    expect(formasDoNumero('14155550123')).toEqual(['14155550123']);
  });
});

describe('o autor', () => {
  it('cliente, robô, equipe pelo painel e equipe pelo celular', () => {
    expect(classificarAutor({ fromMe: false, noRegistro: null })).toBe('cliente');
    // Mensagem do cliente nunca vira do buffet, nem com um registro esquisito.
    expect(classificarAutor({ fromMe: false, noRegistro: 'robo' })).toBe('cliente');
    expect(classificarAutor({ fromMe: true, noRegistro: 'robo' })).toBe('robo');
    expect(classificarAutor({ fromMe: true, noRegistro: 'painel' })).toBe('equipe_painel');
    expect(classificarAutor({ fromMe: true, noRegistro: null })).toBe('equipe_celular');
  });
});

describe('a prévia e o arquivo', () => {
  it('o texto até 140 caracteres, ou o rótulo do tipo', () => {
    expect(previa('texto', '  Oi,\n tudo bem? ')).toBe('Oi, tudo bem?');
    const longa = previa('texto', 'a'.repeat(300));
    expect(longa).toHaveLength(140);
    expect(longa?.endsWith('…')).toBe(true);
    expect(previa('audio', null)).toBe('Áudio');
    expect(previa('imagem', '')).toBe('Foto');
    expect(previa('imagem', 'O salão')).toBe('O salão');
    expect(previa('documento', null)).toBe('Documento');
    expect(previa('localizacao', null)).toBe('Localização');
    expect(previa('outro', null)).toBeNull();
  });

  it('só áudio, foto e documento são baixados, até 5 MB e nunca da sincronização', () => {
    const midia = (mimetype: string, tamanho: number | null) => ({ mimetype, nome_arquivo: null, tamanho, segundos: null });
    expect(statusDaMidia('audio', midia('audio/ogg; codecs=opus', 20_000))).toBe('pendente');
    expect(statusDaMidia('imagem', midia('image/jpeg', null))).toBe('pendente');
    expect(statusDaMidia('documento', midia('application/pdf', 6 * 1024 * 1024))).toBe('grande_demais');
    expect(statusDaMidia('documento', midia('application/vnd.openxmlformats-officedocument.wordprocessingml.document', 1000))).toBe('nao_baixa');
    expect(statusDaMidia('audio', midia('audio/ogg', 1000), { historico: true })).toBe('nao_baixa');
    expect(statusDaMidia('video', midia('video/mp4', 1000))).toBe('nao_baixa');
    expect(statusDaMidia('figurinha', midia('image/webp', 1000))).toBe('nao_baixa');
    expect(statusDaMidia('texto', null)).toBeNull();
  });

  it('o caminho começa pela empresa (é o que a policy do Storage olha) e o nome é o id da linha', () => {
    const id = '0b6f1c2e-5a7d-4e3b-9c1a-2f8e7d6c5b4a';
    expect(caminhoDaMidia('emp', 'conv', id, 'audio/ogg; codecs=opus')).toBe(`emp/conv/${id}.ogg`);
    expect(caminhoDaMidia('emp', 'conv', '../x/y', 'application/pdf')).toBe('emp/conv/___x_y.pdf');
    expect(caminhoDaMidia('emp', 'conv', id, 'video/mp4')).toBeNull();
  });

  it('a fila fica sem os binários: pelo nome do campo e pelo formato, em qualquer profundidade', () => {
    const bytes = Object.fromEntries(Array.from({ length: 16 }, (_, i) => [String(i), 255 - i]));
    const antes = {
      key: { id: 'X' },
      message: {
        imageMessage: { mimetype: 'image/jpeg', caption: 'O salão', jpegThumbnail: bytes, mediaKey: 'abc', fileSha256: bytes, fileLength: 10 },
        base64: 'AAAA',
      },
      contextInfo: { stanzaId: 'Q1', quotedMessage: { imageMessage: { jpegThumbnail: 'AAAA', caption: 'citada' } } },
      buffer: { type: 'Buffer', data: [1, 2, 3] },
      estranho: bytes,
      poucos: { 0: 'a', 1: 'b' },
    };
    expect(semBinarios(antes)).toEqual({
      key: { id: 'X' },
      message: { imageMessage: { mimetype: 'image/jpeg', caption: 'O salão', fileLength: 10 } },
      contextInfo: { stanzaId: 'Q1', quotedMessage: { imageMessage: { caption: 'citada' } } },
      buffer: null,
      estranho: null,
      poucos: { 0: 'a', 1: 'b' },
    });
    expect(semBinarios([antes.key, null, 'x'])).toEqual([{ id: 'X' }, null, 'x']);
    // O que o leitor usa continua lendo igual depois da poda.
    const lida = extrairMensagem(semBinarios(item({ imageMessage: { mimetype: 'image/jpeg', caption: 'Oi', jpegThumbnail: bytes, fileLength: 99 } })));
    expect(lida).toMatchObject({ tipo: 'imagem', texto: 'Oi', midia: { mimetype: 'image/jpeg', tamanho: 99 } });
  });

  it('nome do contato: só número não é nome', () => {
    expect(nomeDoContato(' Maria ')).toBe('Maria');
    expect(nomeDoContato('5511987650001')).toBeNull();
    expect(nomeDoContato('+55 (11) 98765-0001')).toBeNull();
    expect(nomeDoContato('Buffet 2026')).toBe('Buffet 2026');
    expect(nomeDoContato('')).toBeNull();
    expect(nomeDoContato(null)).toBeNull();
  });

  it('base64 com ou sem o prefixo data:', () => {
    expect([...(base64ParaBytes('data:audio/ogg;base64,T2k=') ?? [])]).toEqual([79, 105]);
    expect([...(base64ParaBytes('T2k=') ?? [])]).toEqual([79, 105]);
    expect(base64ParaBytes('%%%')).toBeNull();
    expect(base64ParaBytes(null)).toBeNull();
  });
});

describe('o arquivo segue as regras de escrita', () => {
  it('sem travessão nos textos que chegam à tela', () => {
    expect(ler('supabase/functions/_shared/whatsapp-mensagem.ts')).not.toContain(TRAVESSAO);
    expect(ler('supabase/functions/_shared/evolution.ts')).not.toContain(TRAVESSAO);
    expect(ler('supabase/functions/_shared/segredo-da-mensagem.ts')).not.toContain(TRAVESSAO);
    expect(ler('supabase/functions/_shared/foto-do-contato.ts')).not.toContain(TRAVESSAO);
    expect(ler('supabase/functions/whatsapp-instancia/index.ts')).not.toContain(TRAVESSAO);
    expect(ler('supabase/functions/whatsapp-entrada/index.ts')).not.toContain(TRAVESSAO);
  });
});

describe('a edição cifrada (secretEncryptedMessage)', () => {
  /** Uint8Array passado por JSON, como a Evolution manda. */
  const comoNaEvolution = (n: number, base = 0) => Object.fromEntries(Array.from({ length: n }, (_, i) => [String(i), (i + base) % 256]));
  const b64 = (n: number, base = 0) => Buffer.from(Array.from({ length: n }, (_, i) => (i + base) % 256)).toString('base64');

  /** O item como chegou do chip real em 01/10/2026 (o cliente editou). */
  const cifrada = (sec: Record<string, unknown>, extra: Record<string, unknown> = {}) => item({
    messageContextInfo: { deviceListMetadata: {}, deviceListMetadataVersion: 2 },
    secretEncryptedMessage: {
      targetMessageKey: { fromMe: true, id: 'A1B2C3D4E5F60718293A4B5C6D7E8F90', remoteJid: '888888888888888@lid' },
      encPayload: comoNaEvolution(40), encIv: comoNaEvolution(12, 7), ...sec,
    },
  }, { messageType: 'secretEncryptedMessage', key: { id: 'ED1', remoteJid: CLIENTE, remoteJidAlt: CLIENTE, fromMe: false, addressingMode: 'lid' }, ...extra });

  it('MESSAGE_EDIT (2 ou o nome) vira edicaoCifrada do lado de quem mandou, nunca bolha', () => {
    for (const tipo of [2, 'MESSAGE_EDIT', '2']) {
      const m = extrairMensagem(cifrada({ secretEncType: tipo }));
      expect(m, String(tipo)).toMatchObject({
        ignorar: false, tipo: 'outro', texto: null,
        edicaoCifrada: { alvo: 'A1B2C3D4E5F60718293A4B5C6D7E8F90', alvoDeMim: false, encPayload: b64(40), encIv: b64(12, 7) },
      });
    }
    // A equipe editou pelo celular: o alvo é do buffet.
    const daEquipe = extrairMensagem(cifrada({ secretEncType: 2 }, { key: { id: 'ED2', remoteJid: CLIENTE, fromMe: true } }));
    expect(daEquipe.edicaoCifrada).toMatchObject({ alvoDeMim: true });
    // O cifrado que já chega em base64 (o que a fila guarda) também é lido.
    expect(extrairMensagem(cifrada({ secretEncType: 2, encPayload: b64(40), encIv: b64(12, 7) })).edicaoCifrada)
      .toMatchObject({ encPayload: b64(40), encIv: b64(12, 7) });
    // Sem o cifrado (a fila de antes desta rodada): continua edição, sem os dados.
    expect(extrairMensagem(cifrada({ secretEncType: 2, encPayload: null, encIv: null })).edicaoCifrada)
      .toMatchObject({ encPayload: null, encIv: null });
  });

  it('edição de evento, tipo desconhecido e edição sem alvo são ignorados com o motivo', () => {
    expect(extrairMensagem(cifrada({ secretEncType: 1 }))).toMatchObject({ ignorar: true, motivoIgnorar: 'edicao_de_evento', edicaoCifrada: null });
    expect(extrairMensagem(cifrada({ secretEncType: 'EVENT_EDIT' }))).toMatchObject({ ignorar: true, motivoIgnorar: 'edicao_de_evento' });
    for (const tipo of [0, 3, 4, 5, 'POLL_EDIT', null]) {
      expect(extrairMensagem(cifrada({ secretEncType: tipo })), String(tipo)).toMatchObject({ ignorar: true, motivoIgnorar: 'cifrada_desconhecida' });
    }
    expect(extrairMensagem(cifrada({ secretEncType: 2, targetMessageKey: {} }))).toMatchObject({ ignorar: true, motivoIgnorar: 'edicao_sem_alvo' });
  });

  it('o messageSecret da mensagem: 32 bytes em base64, de qualquer formato; outro tamanho não vale', () => {
    const comSegredo = (segredo: unknown) => extrairMensagem(item({ conversation: 'Oi', messageContextInfo: { messageSecret: segredo } })).segredo;
    expect(comSegredo(comoNaEvolution(32, 1))).toBe(b64(32, 1));
    expect(comSegredo({ type: 'Buffer', data: Array.from({ length: 32 }, (_, i) => i + 1) })).toBe(b64(32, 1));
    expect(comSegredo(b64(32, 1))).toBe(b64(32, 1));
    expect(comSegredo(comoNaEvolution(16))).toBeNull();
    expect(comSegredo(null)).toBeNull();
    expect(extrairMensagem(item({ conversation: 'Oi' })).segredo).toBeNull();
    // Dentro do embrulho da mensagem temporária também.
    expect(extrairMensagem(item({ ephemeralMessage: { message: { conversation: 'Oi', messageContextInfo: { messageSecret: comoNaEvolution(32, 1) } } } })).segredo)
      .toBe(b64(32, 1));
  });
});

describe('os binários e o ruído antes da fila', () => {
  const bytes = (n: number) => Object.fromEntries(Array.from({ length: n }, (_, i) => [String(i), (i * 7) % 256]));

  it('bytesDoBinario aceita os quatro formatos e recusa o resto', () => {
    const esperado = [1, 2, 3];
    expect([...(bytesDoBinario({ 0: 1, 1: 2, 2: 3 }) ?? [])]).toEqual(esperado);
    expect([...(bytesDoBinario({ type: 'Buffer', data: [1, 2, 3] }) ?? [])]).toEqual(esperado);
    expect([...(bytesDoBinario('AQID') ?? [])]).toEqual(esperado);
    expect([...(bytesDoBinario([1, 2, 3]) ?? [])]).toEqual(esperado);
    expect([...(bytesDoBinario(Uint8Array.from(esperado)) ?? [])]).toEqual(esperado);
    for (const lixo of [null, 5, '', 'não é base64!', { 0: 1, 2: 3 }, { 0: 300 }, [1, 'a'], { a: 1 }, []]) {
      expect(bytesDoBinario(lixo), JSON.stringify(lixo)).toBeNull();
    }
    expect(binarioEmBase64({ 0: 1, 1: 2, 2: 3 })).toBe('AQID');
  });

  it('podarBinarios: na mensagem nova, segredo, cifrado e IV ficam em base64; o resto sai', () => {
    const raw = item({
      messageContextInfo: { deviceListMetadataVersion: 2, messageSecret: bytes(32) },
      secretEncryptedMessage: { secretEncType: 2, targetMessageKey: { id: 'A1' }, encPayload: bytes(40), encIv: bytes(12) },
    }, { contextInfo: { quotedMessage: { imageMessage: { jpegThumbnail: bytes(64), messageContextInfo: { messageSecret: bytes(32) } } } } });
    type Podado = { message: Record<string, unknown>; contextInfo: unknown };
    const podado = podarBinarios('MESSAGES_UPSERT', raw) as Podado;
    expect(podado.message.messageContextInfo).toEqual({ deviceListMetadataVersion: 2, messageSecret: binarioEmBase64(bytes(32)) });
    expect(podado.message.secretEncryptedMessage).toEqual({
      secretEncType: 2, targetMessageKey: { id: 'A1' }, encPayload: binarioEmBase64(bytes(40)), encIv: binarioEmBase64(bytes(12)),
    });
    // O segredo da mensagem citada e a miniatura saem.
    expect(JSON.stringify(podado.contextInfo)).not.toMatch(/messageSecret|jpegThumbnail/);
    // A lista mantém a forma.
    expect((podarBinarios('MESSAGES_UPSERT', [raw]) as Podado[])[0].message.messageContextInfo).toMatchObject({ messageSecret: binarioEmBase64(bytes(32)) });
    // Na sincronização, nada de segredo.
    expect(JSON.stringify(podarBinarios('MESSAGES_SET', [raw]))).not.toContain('messageSecret');
    // O que o leitor tira continua igual depois da poda.
    expect(extrairMensagem(podado).edicaoCifrada).toEqual(extrairMensagem(raw).edicaoCifrada);
  });

  it('semRuido: protocolo interno sai; edição, apagada e mensagem ficam', () => {
    const chaves = { type: 'APP_STATE_SYNC_KEY_SHARE', appStateSyncKeyShare: { keys: [{ keyData: { keyData: 'QUFBQQ==' } }] } };
    expect(semRuido('MESSAGES_EDITED', chaves)).toEqual({ data: null, descartar: true });
    expect(semRuido('MESSAGES_EDITED', { type: 'HISTORY_SYNC_NOTIFICATION', historySyncNotification: {} }).descartar).toBe(true);
    expect(semRuido('MESSAGES_EDITED', { type: 'EPHEMERAL_SETTING' }).descartar).toBe(true);
    const edicao = { key: { id: 'E1', fromMe: true }, type: 'MESSAGE_EDIT', editedMessage: { conversation: 'x' } };
    const revoke = { key: { id: 'R1', fromMe: true }, type: 'REVOKE' };
    expect(semRuido('MESSAGES_EDITED', edicao)).toEqual({ data: edicao, descartar: false });
    expect(semRuido('MESSAGES_EDITED', revoke)).toEqual({ data: revoke, descartar: false });
    expect(semRuido('MESSAGES_EDITED', { key: { id: 'E2' }, type: 14, editedMessage: {} }).descartar).toBe(false);
    // A edição com keyData dentro (nunca visto, mas não fica).
    expect(semRuido('MESSAGES_EDITED', { ...edicao, keyData: 'x' }).descartar).toBe(true);

    const texto = item({ conversation: 'Oi' });
    const protocolo = item({ protocolMessage: { type: 3 } });
    expect(semRuido('MESSAGES_SET', [texto, protocolo])).toEqual({ data: [texto], descartar: false });
    expect(semRuido('MESSAGES_SET', { messages: [protocolo], isLatest: true })).toEqual({ data: null, descartar: true });
    expect(semRuido('MESSAGES_UPSERT', texto)).toEqual({ data: texto, descartar: false });
    // O grupo não é ruído de protocolo: segue o caminho de sempre (ignorado depois).
    const grupo = item({ conversation: 'oi' }, { key: { id: 'G', remoteJid: '1203@g.us' } });
    expect(semRuido('MESSAGES_UPSERT', grupo).descartar).toBe(false);
    // Os outros eventos só caem com o protocolo interno.
    expect(semRuido('CONNECTION_UPDATE', { state: 'open' }).descartar).toBe(false);
    expect(semRuido('CONTACTS_UPDATE', [{ keyData: 'x' }]).descartar).toBe(true);
    expect(semRuido('MESSAGES_UPSERT', {})).toEqual({ data: {}, descartar: false });
  });

  it('temProtocoloInterno não lê os binários byte a byte e continua achando o keyData do lado deles', () => {
    // O binário vigiado conta cada byte lido (o Object.entries lia todos).
    let lidos = 0;
    const vigiado = () => new Proxy(bytes(64), {
      get(alvo, k, r) {
        if (typeof k === 'string' && /^\d+$/.test(k)) lidos++;
        return Reflect.get(alvo, k, r);
      },
    });
    const foto = (extra: Record<string, unknown> = {}) => item({
      imageMessage: { mimetype: 'image/jpeg', jpegThumbnail: vigiado(), mediaKey: vigiado(), campoNovo: vigiado(), ...extra },
    });
    const sincronizacao = Array.from({ length: 5 }, () => foto());
    expect(semRuido('MESSAGES_SET', sincronizacao).descartar).toBe(false);
    expect(semRuido('CONTACTS_UPDATE', sincronizacao).descartar).toBe(false);
    expect(lidos).toBe(0);
    // O nome do campo é conferido antes de pular o valor.
    expect(temProtocoloInterno(foto({ keyData: vigiado() }))).toBe(true);
    expect(temProtocoloInterno({ data: [foto(), { appStateSyncKeyShare: { keys: [] } }] })).toBe(true);
    expect(lidos).toBe(0);
  });

  it('a sincronização com 500 fotos de 8 KB passa pelo filtro do ruído bem longe dos 2 s de CPU', () => {
    // Medido em 01/10/2026 no Node 24: entrando byte a byte eram 1,1 s; pulando, uns 5 ms.
    const miniatura = bytes(8000);
    const chave = bytes(32);
    const fotos = Array.from({ length: 500 }, (_, i) => item(
      { imageMessage: { mimetype: 'image/jpeg', jpegThumbnail: miniatura, mediaKey: chave, fileSha256: chave, fileEncSha256: chave } },
      { key: { id: `F${i}`, remoteJid: CLIENTE, fromMe: false } },
    ));
    const inicio = performance.now();
    const r = semRuido('MESSAGES_SET', fotos);
    expect(performance.now() - inicio).toBeLessThan(250);
    expect(r.descartar).toBe(false);
  });
});

describe('a sincronização do histórico (decisão de 05/10/2026: só quem já era contato)', () => {
  const LID = '123456789012345@lid';
  /** O Uint8Array passado por JSON, como a Evolution manda. */
  const bytes = (n: number) => Object.fromEntries(Array.from({ length: n }, (_, i) => [String(i), i % 256]));

  it('itemDoHistorico guarda só a key, o pushName e a hora, sem o message', () => {
    const cheio = item(
      { audioMessage: { mimetype: 'audio/ogg', mediaKey: bytes(32) }, messageContextInfo: { messageSecret: bytes(32) } },
      { contextInfo: { stanzaId: 'X', quotedMessage: { conversation: 'citada' } } },
    );
    const reduzido = itemDoHistorico(cheio);
    expect(reduzido).toEqual({
      key: { id: '3EB0A1B2C3D4E5F6A7B8', remoteJid: CLIENTE, remoteJidAlt: null, fromMe: false },
      pushName: 'Ana Souza',
      messageTimestamp: TS,
    });
    // Reduzir o reduzido dá o mesmo (a entrada lê a fila com a mesma função).
    expect(itemDoHistorico(reduzido)).toEqual(reduzido);
  });

  it('itemDoHistorico: o nome do buffet e o número não são nome; senderPn e Long são lidos', () => {
    const doBuffet = item({ conversation: 'oi' }, { key: { id: 'B1', remoteJid: CLIENTE, fromMe: true }, pushName: 'Buffet A' });
    expect(itemDoHistorico(doBuffet)).toMatchObject({ key: { fromMe: true }, pushName: null });
    const soNumero = item({ conversation: 'oi' }, {
      key: { id: 'L1', remoteJid: LID, senderPn: CLIENTE, fromMe: 'false' }, pushName: '123456789012345', messageTimestamp: { low: TS, high: 0 },
    });
    expect(itemDoHistorico(soNumero)).toEqual({
      key: { id: 'L1', remoteJid: LID, remoteJidAlt: CLIENTE, fromMe: false }, pushName: null, messageTimestamp: TS,
    });
    // Sem o id e sem a hora ainda é um contato.
    expect(itemDoHistorico({ key: { remoteJid: CLIENTE } })).toEqual({
      key: { id: null, remoteJid: CLIENTE, remoteJidAlt: null, fromMe: false }, pushName: null, messageTimestamp: null,
    });
  });

  it('itemDoHistorico e chatDoHistorico: o que não é contato vira nulo e nada lança', () => {
    for (const jid of ['120363025246125486@g.us', 'status@broadcast', '120363170000000000@newsletter', '123@broadcast', 'lixo']) {
      expect(itemDoHistorico(item({ conversation: 'oi' }, { key: { id: 'G', remoteJid: jid } })), jid).toBeNull();
      expect(chatDoHistorico({ remoteJid: jid, name: 'Grupo' }), jid).toBeNull();
    }
    for (const lixo of [null, undefined, 5, 'texto', [], {}, { key: null }, { key: { remoteJid: 5 } }]) {
      expect(itemDoHistorico(lixo), JSON.stringify(lixo)).toBeNull();
      expect(chatDoHistorico(lixo), JSON.stringify(lixo)).toBeNull();
    }
  });

  it('chatDoHistorico guarda só o jid e o nome', () => {
    expect(chatDoHistorico({ remoteJid: CLIENTE, name: 'Ana Souza', instanceId: 'x', lastMessage: { conversation: 'oi' } }))
      .toEqual({ remoteJid: CLIENTE, remoteJidAlt: null, name: 'Ana Souza' });
    expect(chatDoHistorico({ id: LID, name: '123456789012345' })).toEqual({ remoteJid: LID, remoteJidAlt: null, name: null });
    expect(chatDoHistorico({ remoteJid: LID, remoteJidAlt: CLIENTE })).toEqual({ remoteJid: LID, remoteJidAlt: CLIENTE, name: null });
  });

  it('historicoReduzido devolve a lista dos contatos, em qualquer forma que o data venha', () => {
    const contato = item({ conversation: 'oi' });
    const grupo = item({ conversation: 'oi' }, { key: { id: 'G', remoteJid: '1203@g.us' } });
    const esperado = [itemDoHistorico(contato)];
    expect(historicoReduzido('MESSAGES_SET', [contato, grupo])).toEqual(esperado);
    expect(historicoReduzido('MESSAGES_SET', { messages: [grupo, contato], isLatest: true, progress: 100 })).toEqual(esperado);
    expect(historicoReduzido('CHATS_SET', [{ remoteJid: CLIENTE, name: 'Ana' }, { remoteJid: '1203@g.us' }]))
      .toEqual([{ remoteJid: CLIENTE, remoteJidAlt: null, name: 'Ana' }]);
    expect(historicoReduzido('CHATS_SET', { chats: [{ remoteJid: CLIENTE }] })).toEqual([{ remoteJid: CLIENTE, remoteJidAlt: null, name: null }]);
    for (const vazio of [null, undefined, [], {}, { messages: [], isLatest: true }, 'lixo']) {
      expect(historicoReduzido('MESSAGES_SET', vazio), JSON.stringify(vazio)).toEqual([]);
    }
    // A mesma sincronização dá a mesma lista (as mesmas chaves na fila).
    expect(JSON.stringify(historicoReduzido('MESSAGES_SET', [contato]))).toBe(JSON.stringify(historicoReduzido('MESSAGES_SET', [contato])));
  });
});
