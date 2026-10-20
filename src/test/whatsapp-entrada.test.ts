// A Edge Function whatsapp-entrada inteira, rodando aqui dentro (central de
// conversas, marco 1 e rodada 2 de 01/10/2026).
//
// O molde (a função transpilada com Deno, EdgeRuntime e Supabase de mentira e
// as peças de ../_shared de verdade) mora em whatsapp-funcao-falsa.ts, junto
// com o banco em memória que respeita as chaves únicas das migrações. O que se
// confere é o que a função FAZ: o que grava, o que deixa de gravar e o que
// responde à Evolution.
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import * as segredo from '../../supabase/functions/_shared/segredo';
import { cifrarEdicao } from '../../supabase/functions/_shared/segredo-da-mensagem';
import { BancoFalso, carregarFuncao, comTimeoutNoAbortSignal, compilar } from './whatsapp-funcao-falsa';

// ── O cenário ─────────────────────────────────────────────────────────────

const SEGREDO = 'segredo-do-webhook-do-buffet-a';
const EMPRESA = 'empresa-a';
const INSTANCIA = 'r3-numero-a';
const CLIENTE = '5511987650001@s.whatsapp.net';
const ENV = {
  SUPABASE_URL: 'http://banco',
  SUPABASE_SERVICE_ROLE_KEY: 'chave-de-servico',
  WHATSAPP_FILA_SECRET: 'segredo-da-fila',
};

async function cenario(extra: { telefone?: string | null; status?: string; env?: Record<string, string> } = {}) {
  const banco = new BancoFalso();
  banco.linhas('whatsapp_numero').push({
    id: 'numero-a', empresa_id: EMPRESA, instance_name: INSTANCIA, status: extra.status ?? 'conectado',
    status_em: '2026-09-30T10:00:00.000Z', status_motivo: null, telefone: extra.telefone === undefined ? '5511999990000' : extra.telefone,
    checklist_aceito_em: '2026-09-30T09:00:00.000Z', checklist_aceito_por: 'user-admin',
  });
  banco.linhas('whatsapp_numero_segredo').push({ numero_id: 'numero-a', segredo_webhook_hash: await segredo.sha256Hex(SEGREDO) });
  const { porta, esperar } = carregarFuncao('whatsapp-entrada', { ...ENV, ...(extra.env ?? {}) }, banco);
  const chamar = (corpo: unknown, cabecalhos: Record<string, string> = { 'x-r3-segredo': SEGREDO }) =>
    porta(new Request('http://banco/functions/v1/whatsapp-entrada', {
      method: 'POST', headers: { 'Content-Type': 'application/json', ...cabecalhos }, body: JSON.stringify(corpo),
    }));
  return { banco, chamar, esperar };
}

/** O corpo como a Evolution 2.3.7 manda, com o token da instância no apikey. */
const webhook = (event: string, data: unknown) => ({
  event, instance: INSTANCIA, data, destination: 'http://banco/functions/v1/whatsapp-entrada',
  date_time: '2026-09-30T13:00:00.000Z', sender: '5511999990000@s.whatsapp.net',
  server_url: 'https://evolution.exemplo', apikey: 'TOKEN-DA-INSTANCIA-NUNCA-GUARDAR',
});

const texto = (id: string, conversa: string, extra: Record<string, unknown> = {}) => ({
  key: { id, remoteJid: CLIENTE, fromMe: false },
  pushName: 'Ana Souza', status: 'DELIVERY_ACK', message: { conversation: conversa },
  messageType: 'conversation', messageTimestamp: 1790000000, source: 'android',
  ...extra,
});

/** A Evolution de mentira: anota cada chamada e responde pelo caminho. */
function evolucaoFalsa(respostas: Record<string, unknown> = {}) {
  comTimeoutNoAbortSignal();
  const chamadas: Array<{ metodo: string; url: string; corpo: unknown }> = [];
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    chamadas.push({ metodo: init.method ?? 'GET', url, corpo: init.body ? JSON.parse(String(init.body)) : null });
    const chave = Object.keys(respostas).find((k) => url.includes(k));
    const r = chave ? respostas[chave] : {};
    if (r instanceof Response) return r;
    return new Response(JSON.stringify(r), { status: 200 });
  });
  return chamadas;
}

const EVO = { EVOLUTION_API_URL: 'https://evolution.exemplo', EVOLUTION_API_KEY: 'chave-global' };

// Transpilar leva um ou dois segundos: fica fora do tempo de cada teste.
beforeAll(() => { compilar('whatsapp-entrada'); });

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('whatsapp-entrada: a porta da Evolution', () => {
  it('segredo errado, sem segredo ou instância desconhecida: 401 e nada gravado', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { banco, chamar } = await cenario();
    const corpo = webhook('messages.upsert', texto('M1', 'oi'));
    expect((await chamar(corpo, { 'x-r3-segredo': 'outro-segredo' })).status).toBe(401);
    expect((await chamar(corpo, {})).status).toBe(401);
    expect((await chamar({ ...corpo, instance: 'r3-de-outro-buffet' })).status).toBe(401);
    // O segredo de um buffet não abre a instância de outro.
    banco.linhas('whatsapp_numero').push({ id: 'numero-b', empresa_id: 'empresa-b', instance_name: 'r3-numero-b', status: 'conectado' });
    banco.linhas('whatsapp_numero_segredo').push({ numero_id: 'numero-b', segredo_webhook_hash: await segredo.sha256Hex('segredo-b') });
    expect((await chamar({ ...corpo, instance: 'r3-numero-b' })).status).toBe(401);
    expect(banco.linhas('whatsapp_entrada')).toEqual([]);
  });

  it('o segredo anterior vale até o prazo; o recusado vai para o registro, no máximo um por minuto', async () => {
    const { banco, chamar } = await cenario();
    const guardado = banco.linhas('whatsapp_numero_segredo')[0];
    // Um "Conectar" trocou o segredo: o evento emitido antes ainda chega com o velho.
    Object.assign(guardado, {
      segredo_webhook_hash: await segredo.sha256Hex('segredo-novo'),
      segredo_anterior_hash: await segredo.sha256Hex(SEGREDO),
      segredo_anterior_ate: new Date(Date.now() + 10 * 60_000).toISOString(),
    });
    expect((await chamar(webhook('messages.upsert', texto('M1', 'oi')))).status).toBe(200);
    expect((await chamar(webhook('messages.upsert', texto('M2', 'oi')), { 'x-r3-segredo': 'segredo-novo' })).status).toBe(200);
    // Passado o prazo, o velho não entra mais.
    guardado.segredo_anterior_ate = new Date(Date.now() - 1000).toISOString();
    expect((await chamar(webhook('messages.upsert', texto('M3', 'oi')))).status).toBe(401);
    expect((await chamar(webhook('messages.upsert', texto('M4', 'oi')))).status).toBe(401);
    expect(banco.linhas('whatsapp_entrada').map((l) => l.chave)).toEqual(['M1:false', 'M2:false']);
    expect(banco.linhas('whatsapp_registro').filter((r) => r.origem === 'segredo_recusado')).toEqual([
      expect.objectContaining({ tipo: 'erro', numero_id: 'numero-a', empresa_id: EMPRESA }),
    ]);
  });

  it('segredo certo: 200, uma linha na fila sem o apikey e a mensagem do cliente gravada', async () => {
    const { banco, chamar, esperar } = await cenario();
    const r = await chamar(webhook('messages.upsert', texto('M1', 'Oi, queria orçar')));
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ ok: true, duplicado: false });

    const fila = banco.linhas('whatsapp_entrada');
    expect(fila).toHaveLength(1);
    expect(fila[0]).toMatchObject({ numero_id: 'numero-a', instance_name: INSTANCIA, evento: 'MESSAGES_UPSERT', chave: 'M1:false' });
    expect(JSON.stringify(fila[0].corpo)).not.toContain('TOKEN-DA-INSTANCIA');
    expect(Object.keys(fila[0].corpo as object).sort()).toEqual(['data', 'date_time', 'event', 'instance', 'sender']);

    await esperar();
    expect(fila[0]).toMatchObject({ tentativas: 1, erro: null });
    expect(fila[0].processado_em).toBeTruthy();

    const [conversa] = banco.linhas('whatsapp_conversa');
    expect(conversa).toMatchObject({
      numero_id: 'numero-a', empresa_id: EMPRESA, jid: CLIENTE, telefone: '5511987650001', lid: null,
      nome_contato: 'Ana Souza', existia_antes: false, telefone_do_buffet: '5511999990000',
    });
    expect(banco.linhas('whatsapp_mensagem')).toEqual([expect.objectContaining({
      numero_id: 'numero-a', empresa_id: EMPRESA, conversa_id: conversa.id, wa_id: 'M1', de_mim: false,
      autor: 'cliente', tipo: 'texto', texto: 'Oi, queria orçar', status_envio: null,
      enviada_em: new Date(1790000000 * 1000).toISOString(),
    })]);
  });

  it('o mesmo evento duas vezes (a Evolution repete) não duplica a fila nem a mensagem', async () => {
    const { banco, chamar, esperar } = await cenario();
    const corpo = webhook('messages.upsert', texto('M1', 'oi'));
    expect(await (await chamar(corpo)).json()).toEqual({ ok: true, duplicado: false });
    await esperar();
    expect(await (await chamar(corpo)).json()).toEqual({ ok: true, duplicado: true });
    // A mesma mensagem por outro evento (a sincronização) entra na fila, mas não duplica a bolha.
    await chamar(webhook('messages.set', [texto('M1', 'oi')]));
    await esperar();
    expect(banco.linhas('whatsapp_entrada')).toHaveLength(2);
    expect(banco.linhas('whatsapp_mensagem')).toHaveLength(1);
    expect(banco.linhas('whatsapp_conversa')).toHaveLength(1);
  });

  it('mensagem do buffet fora do registro de envios é da equipe pelo celular; no registro, do painel', async () => {
    const { banco, chamar, esperar } = await cenario();
    await chamar(webhook('messages.upsert', texto('M1', 'oi')));
    const doCelular = texto('3EB0CEL', 'Bom dia! Já te mando o cardápio', { key: { id: '3EB0CEL', remoteJid: CLIENTE, fromMe: true }, pushName: 'Você', status: 'SERVER_ACK' });
    await chamar(webhook('messages.upsert', doCelular));
    banco.linhas('whatsapp_envio').push({ id: 'envio-1', numero_id: 'numero-a', wa_id: '3EB0PAINEL', origem: 'painel', usuario_id: 'user-vendedora', estado: 'aceito' });
    await chamar(webhook('send.message', texto('3EB0PAINEL', 'Segue o cardápio', { key: { id: '3EB0PAINEL', remoteJid: CLIENTE, fromMe: true } })));
    await esperar();

    const porId = Object.fromEntries(banco.linhas('whatsapp_mensagem').map((m) => [m.wa_id, m]));
    expect(porId['3EB0CEL']).toMatchObject({ de_mim: true, autor: 'equipe_celular', autor_usuario_id: null, status_envio: 'servidor' });
    expect(porId['3EB0PAINEL']).toMatchObject({ de_mim: true, autor: 'equipe_painel', autor_usuario_id: 'user-vendedora' });
    expect(banco.linhas('whatsapp_envio')[0].estado).toBe('confirmado');
    // O "Você" da mensagem do buffet não vira o nome do cliente.
    expect(banco.linhas('whatsapp_conversa')).toEqual([expect.objectContaining({ nome_contato: 'Ana Souza' })]);
  });

  it('grupo, status e canal não criam conversa; o evento fica processado', async () => {
    const { banco, chamar, esperar } = await cenario();
    await chamar(webhook('messages.upsert', texto('G1', 'oi grupo', { key: { id: 'G1', remoteJid: '120363025246125486@g.us', fromMe: false, participant: CLIENTE } })));
    await chamar(webhook('messages.upsert', texto('S1', 'status', { key: { id: 'S1', remoteJid: 'status@broadcast', fromMe: false } })));
    await chamar(webhook('messages.upsert', texto('N1', 'canal', { key: { id: 'N1', remoteJid: '120363170000000000@newsletter', fromMe: false } })));
    await esperar();
    expect(banco.linhas('whatsapp_conversa')).toEqual([]);
    expect(banco.linhas('whatsapp_mensagem')).toEqual([]);
    expect(banco.linhas('whatsapp_entrada').every((l) => l.processado_em && !l.erro)).toBe(true);
  });
});

describe('whatsapp-entrada: o contato e o cliente', () => {
  it('o celular sem o nono dígito cai na mesma conversa e o lid completa a conversa', async () => {
    const { banco, chamar, esperar } = await cenario();
    await chamar(webhook('messages.upsert', texto('M1', 'oi', { key: { id: 'M1', remoteJid: '5531987654321@s.whatsapp.net', fromMe: false } })));
    await chamar(webhook('messages.upsert', texto('M2', 'sou eu', { key: { id: 'M2', remoteJid: '553187654321@s.whatsapp.net', fromMe: false } })));
    await chamar(webhook('messages.upsert', texto('M3', 'de novo', {
      key: { id: 'M3', remoteJid: '123456789012345@lid', remoteJidAlt: '5531987654321@s.whatsapp.net', fromMe: false },
    })));
    await esperar();
    const conversas = banco.linhas('whatsapp_conversa');
    expect(conversas).toHaveLength(1);
    expect(conversas[0]).toMatchObject({ telefone: '5531987654321', lid: '123456789012345', jid: '123456789012345@lid' });
    expect(banco.linhas('whatsapp_mensagem')).toHaveLength(3);
  });

  it('a conversa nova casa o cliente pelo telefone e o negócio aberto mais recente', async () => {
    const { banco, chamar, esperar } = await cenario();
    const procurados: unknown[] = [];
    banco.rpcs.crm_cliente_com_telefone = (p) => {
      procurados.push(p);
      return p._telefone === '+5531987654321' ? [{ id: 'cliente-bia', nome: 'Beatriz', ativo: true }] : [];
    };
    banco.linhas('fato_lead').push(
      { id: 'lead-velho', empresa_id: EMPRESA, cliente_id: 'cliente-bia', etapa_funil: 'proposta', criado_em: '2026-08-01T00:00:00Z' },
      { id: 'lead-novo', empresa_id: EMPRESA, cliente_id: 'cliente-bia', etapa_funil: 'qualificado', criado_em: '2026-09-01T00:00:00Z' },
      { id: 'lead-fechado', empresa_id: EMPRESA, cliente_id: 'cliente-bia', etapa_funil: 'fechado', criado_em: '2026-09-20T00:00:00Z' },
      { id: 'lead-de-outro-buffet', empresa_id: 'empresa-b', cliente_id: 'cliente-bia', etapa_funil: 'novo', criado_em: '2026-09-25T00:00:00Z' },
    );
    // O WhatsApp entrega sem o 9; o cadastro tem com o 9.
    await chamar(webhook('messages.upsert', texto('M1', 'oi', { key: { id: 'M1', remoteJid: '553187654321@s.whatsapp.net', fromMe: false } })));
    await esperar();
    expect(procurados[0]).toEqual({ _empresa: EMPRESA, _telefone: '+5531987654321', _ignorar: null });
    expect(banco.linhas('whatsapp_conversa')[0]).toMatchObject({ cliente_id: 'cliente-bia', lead_id: 'lead-novo' });
  });

  it('a sincronização só com lid não cria a conversa; a mensagem ao vivo (já trocada para o telefone) cria uma só', async () => {
    const { banco, chamar, esperar } = await cenario();
    const LID = '123456789012345@lid';
    // O histórico chega pelo lid, sem remoteJidAlt, e o pushName é o número.
    await chamar(webhook('chats.set', [{ remoteJid: LID, name: '123456789012345' }]));
    await chamar(webhook('messages.set', [texto('H1', 'Oi, vi o buffet no Instagram', { key: { id: 'H1', remoteJid: LID, fromMe: false }, pushName: '123456789012345' })]));
    await esperar();
    expect(banco.linhas('whatsapp_conversa')).toEqual([]);
    expect(banco.linhas('whatsapp_registro')).toHaveLength(2);
    expect(banco.linhas('whatsapp_registro')).toEqual(expect.arrayContaining([
      expect.objectContaining({ origem: 'historico_so_lid', detalhe: { evento: 'CHATS_SET', puladas: 1 } }),
      expect.objectContaining({ origem: 'historico_so_lid', detalhe: { evento: 'MESSAGES_SET', puladas: 1 } }),
    ]));
    // Ao vivo a Evolution já troca o @lid pelo telefone (remoteJid = remoteJidAlt).
    await chamar(webhook('messages.upsert', texto('V1', 'Quero orçar', { key: { id: 'V1', remoteJid: CLIENTE, remoteJidAlt: CLIENTE, fromMe: false }, pushName: 'Maria' })));
    await esperar();
    expect(banco.linhas('whatsapp_conversa')).toEqual([expect.objectContaining({ telefone: '5511987650001', nome_contato: 'Maria' })]);
  });

  it('a sincronização só com lid marca a conversa que já existe com aquele lid, sem trazer a mensagem', async () => {
    const { banco, chamar, esperar } = await cenario();
    const LID = '123456789012345@lid';
    await chamar(webhook('messages.upsert', texto('V1', 'oi', { key: { id: 'V1', remoteJid: LID, fromMe: false } })));
    await esperar();
    expect(banco.linhas('whatsapp_conversa')).toEqual([expect.objectContaining({ existia_antes: false })]);
    await chamar(webhook('messages.set', [texto('H1', 'antiga', { key: { id: 'H1', remoteJid: LID, fromMe: false } })]));
    await esperar();
    expect(banco.linhas('whatsapp_conversa')).toEqual([expect.objectContaining({ lid: '123456789012345', existia_antes: true })]);
    expect(banco.linhas('whatsapp_mensagem').map((m) => m.wa_id)).toEqual(['V1']);
    // Achou a conversa: nada a contar.
    expect(banco.linhas('whatsapp_registro').filter((r) => r.origem === 'historico_so_lid')).toEqual([]);
  });

  it('o histórico não troca o nome que o cliente usa ao vivo, nem vira número', async () => {
    const { banco, chamar, esperar } = await cenario();
    await chamar(webhook('messages.upsert', texto('V1', 'oi', { pushName: 'Maria' })));
    await esperar();
    await chamar(webhook('messages.set', [
      texto('H1', 'antiga', { pushName: '5511987650001' }),
      texto('H2', 'mais antiga', { pushName: 'Maria noiva 15/03' }),
    ]));
    await esperar();
    expect(banco.linhas('whatsapp_conversa')).toEqual([expect.objectContaining({ nome_contato: 'Maria' })]);
    // Conversa nova que só tem o número como nome fica sem nome (a tela mostra o telefone).
    await chamar(webhook('messages.upsert', texto('N1', 'oi', { key: { id: 'N1', remoteJid: '5521955554444@s.whatsapp.net', fromMe: false }, pushName: '+55 21 95555-4444' })));
    await esperar();
    expect(banco.linhas('whatsapp_conversa').find((c) => c.telefone === '5521955554444')).toMatchObject({ nome_contato: null });
  });
});

describe('whatsapp-entrada: cada número do buffet com as suas conversas', () => {
  it('o mesmo cliente em dois números do buffet são duas conversas, pelo sender de cada evento', async () => {
    const { banco, chamar, esperar } = await cenario();
    await chamar(webhook('messages.upsert', texto('A1', 'Oi, número antigo')));
    await esperar();
    // O buffet trocou de número: os eventos chegam com o sender novo.
    const doNovo = (event: string, data: unknown) => ({ ...webhook(event, data), sender: '5521988887777@s.whatsapp.net' });
    await chamar(doNovo('messages.upsert', texto('N1', 'Oi, número novo')));
    await chamar(doNovo('chats.set', [{ remoteJid: '5531977776666@s.whatsapp.net', name: 'Bia' }]));
    await esperar();
    const conversas = banco.linhas('whatsapp_conversa');
    expect(conversas.map((c) => [c.telefone, c.telefone_do_buffet]).sort()).toEqual([
      ['5511987650001', '5511999990000'],
      ['5511987650001', '5521988887777'],
      ['5531977776666', '5521988887777'],
    ]);
    const porId = Object.fromEntries(banco.linhas('whatsapp_mensagem').map((m) => [m.wa_id, m]));
    expect(porId.A1.conversa_id).not.toBe(porId.N1.conversa_id);
    // A conexão nem foi tocada: a troca é livre.
    expect(banco.linhas('whatsapp_numero')[0]).toMatchObject({ status: 'conectado', telefone: '5511999990000' });
  });

  it('o evento velho do número anterior (repetido pela fila) cai nas conversas do número anterior', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const { banco, chamar } = await cenario({ telefone: '5521988887777' });
    banco.linhas('whatsapp_conversa').push({
      id: 'conv-antiga', numero_id: 'numero-a', empresa_id: EMPRESA, telefone_do_buffet: '5511999990000', jid: CLIENTE,
      telefone: '5511987650001', lid: null, nome_contato: 'Ana Souza', existia_antes: false, criado_em: '2026-09-30T10:00:00Z',
      foto_url: null, foto_expira_em: null, foto_buscada_em: null,
    });
    banco.linhas('whatsapp_entrada').push({
      id: 1, numero_id: 'numero-a', instance_name: INSTANCIA, evento: 'MESSAGES_UPSERT', chave: 'V1:false',
      corpo: webhook('messages.upsert', texto('V1', 'mandei antes da troca')),
      recebido_em: new Date(Date.now() - 5 * 60_000).toISOString(), processado_em: null, tentativas: 1, proxima_em: null, erro: 'caiu',
    });
    await chamar({}, { 'x-fila-secret': 'segredo-da-fila' });
    expect(banco.linhas('whatsapp_conversa')).toHaveLength(1);
    expect(banco.linhas('whatsapp_mensagem')).toEqual([expect.objectContaining({ wa_id: 'V1', conversa_id: 'conv-antiga' })]);
  });

  it('sem sender, vale o número gravado; o mesmo número sem o nono dígito fica na forma gravada', async () => {
    const { banco, chamar, esperar } = await cenario({ telefone: '5531987654321' });
    await chamar({ ...webhook('messages.upsert', texto('S1', 'oi')), sender: undefined });
    await chamar({ ...webhook('messages.upsert', texto('S2', 'oi de novo')), sender: '553187654321@s.whatsapp.net' });
    await esperar();
    expect(banco.linhas('whatsapp_conversa')).toEqual([expect.objectContaining({ telefone_do_buffet: '5531987654321' })]);
    expect(banco.linhas('whatsapp_mensagem')).toHaveLength(2);
  });
});

describe('whatsapp-entrada: status, reação, edição e apagada', () => {
  it('mexem na mensagem alvo, sem bolha nova e o tique só anda para a frente', async () => {
    const { banco, chamar, esperar } = await cenario();
    await chamar(webhook('messages.upsert', texto('3EB0EQ', 'Oi Ana', { key: { id: '3EB0EQ', remoteJid: CLIENTE, fromMe: true }, status: 'SERVER_ACK' })));
    await esperar();
    await chamar(webhook('messages.update', { keyId: '3EB0EQ', remoteJid: CLIENTE, fromMe: true, status: 'READ' }));
    await chamar(webhook('messages.update', { keyId: '3EB0EQ', remoteJid: CLIENTE, fromMe: true, status: 'DELIVERY_ACK' }));
    await chamar(webhook('messages.upsert', texto('R1', '', { message: { reactionMessage: { key: { id: '3EB0EQ', remoteJid: CLIENTE, fromMe: true }, text: '❤️' } }, messageType: 'reactionMessage' })));
    await chamar(webhook('messages.edited', { key: { id: '3EB0EQ', remoteJid: CLIENTE, fromMe: true }, type: 14, editedMessage: { conversation: 'Oi, Ana!' } }));
    await chamar(webhook('messages.delete', { id: '3EB0EQ', remoteJid: CLIENTE, fromMe: true }));
    await esperar();

    const [m] = banco.linhas('whatsapp_mensagem');
    expect(banco.linhas('whatsapp_mensagem')).toHaveLength(1);
    // A edição não apaga o que o Regra+ registrou: o texto de antes fica guardado.
    expect(m).toMatchObject({ status_envio: 'lida', reacoes: { cliente: '❤️' }, texto: 'Oi, Ana!', texto_original: 'Oi Ana' });
    expect(m.editada_em).toBeTruthy();
    expect(m.apagada_em).toBeTruthy();
  });

  it('o cliente não reescreve nem apaga a mensagem da equipe, por evento nenhum', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { banco, chamar, esperar } = await cenario();
    await chamar(webhook('messages.upsert', texto('3EB0ABC', 'Proposta: R$ 12.000', { key: { id: '3EB0ABC', remoteJid: CLIENTE, fromMe: true }, status: 'SERVER_ACK' })));
    await esperar();
    // O cliente (fromMe false) manda um MESSAGE_EDIT e um REVOKE com o id da mensagem da equipe.
    await chamar(webhook('messages.upsert', texto('F1', '', {
      message: { protocolMessage: { key: { id: '3EB0ABC', remoteJid: CLIENTE, fromMe: true }, type: 14, editedMessage: { conversation: 'Proposta: R$ 8.000' } } },
      messageType: 'protocolMessage',
    })));
    await chamar(webhook('messages.upsert', texto('F2', '', {
      message: { protocolMessage: { key: { id: '3EB0ABC', remoteJid: CLIENTE, fromMe: true }, type: 0 } }, messageType: 'protocolMessage',
    })));
    // O MESSAGES_DELETE que o Baileys monta com o lado de quem apagou (o cliente).
    await chamar(webhook('messages.delete', { id: '3EB0ABC', remoteJid: CLIENTE, fromMe: false }));
    // A edição crua do cliente vem com a key vista por ele: remoteJid é o número do buffet.
    await chamar(webhook('messages.edited', { key: { id: '3EB0ABC', remoteJid: '5511999990000@s.whatsapp.net', fromMe: true }, type: 14, editedMessage: { conversation: 'Proposta: R$ 1' } }));
    await esperar();

    const [m] = banco.linhas('whatsapp_mensagem');
    expect(m).toMatchObject({ texto: 'Proposta: R$ 12.000', editada_em: null, apagada_em: null, texto_original: null });
    // Sem o alvo do lado certo, cada evento volta uma vez para a fila (pode ser só atraso).
    expect(banco.linhas('whatsapp_entrada').slice(1).every((l) => !l.processado_em && l.tentativas === 1)).toBe(true);
  });

  it('o cliente edita e apaga a própria mensagem; a reação cai só na conversa de quem reagiu', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { banco, chamar, esperar } = await cenario();
    await chamar(webhook('messages.upsert', texto('C1', 'Para 100 pessoas')));
    await chamar(webhook('messages.upsert', texto('C2', 'Esquece')));
    await chamar(webhook('messages.upsert', texto('B1', 'Oi', { key: { id: 'B1', remoteJid: '5521977776666@s.whatsapp.net', fromMe: false } })));
    await esperar();
    await chamar(webhook('messages.edited', { key: { id: 'C1', remoteJid: '5511999990000@s.whatsapp.net', fromMe: true }, type: 14, editedMessage: { conversation: 'Para 120 pessoas' } }));
    await chamar(webhook('messages.delete', { id: 'C2', remoteJid: CLIENTE, fromMe: false }));
    // O cliente A reage com o id de uma mensagem da conversa de B: não acha.
    await chamar(webhook('messages.upsert', texto('R9', '', { message: { reactionMessage: { key: { id: 'B1' }, text: '👍' } }, messageType: 'reactionMessage' })));
    await esperar();
    const porId = Object.fromEntries(banco.linhas('whatsapp_mensagem').map((m) => [m.wa_id, m]));
    expect(porId.C1).toMatchObject({ texto: 'Para 120 pessoas', texto_original: 'Para 100 pessoas' });
    expect(porId.C2.apagada_em).toBeTruthy();
    expect(porId.B1.reacoes).toEqual({});
  });

  it('reação e apagada antes da mensagem voltam para a fila e o agendador aplica depois', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const { banco, chamar, esperar } = await cenario();
    // A conversa existe, a mensagem ainda não (falhou na hora e está na fila).
    await chamar(webhook('messages.upsert', texto('M0', 'oi')));
    await esperar();
    await chamar(webhook('messages.upsert', texto('R1', '', { message: { reactionMessage: { key: { id: 'M1' }, text: '👍' } }, messageType: 'reactionMessage' })));
    await chamar(webhook('messages.delete', { id: 'M1', remoteJid: CLIENTE, fromMe: false }));
    await esperar();
    const [, reacao, apagada] = banco.linhas('whatsapp_entrada');
    for (const l of [reacao, apagada]) {
      expect(l).toMatchObject({ tentativas: 1, processado_em: null });
      expect(String(l.erro)).toContain('ainda não estava gravada');
    }
    await chamar(webhook('messages.upsert', texto('M1', 'Quero cancelar')));
    await esperar();
    for (const l of [reacao, apagada]) Object.assign(l, { recebido_em: new Date(Date.now() - 5 * 60_000).toISOString(), proxima_em: null });
    await chamar({}, { 'x-fila-secret': 'segredo-da-fila' });
    const m1 = banco.linhas('whatsapp_mensagem').find((m) => m.wa_id === 'M1')!;
    expect(m1.reacoes).toEqual({ cliente: '👍' });
    expect(m1.apagada_em).toBeTruthy();
  });
});

describe('whatsapp-entrada: o tique antes da mensagem', () => {
  it('volta uma vez para a fila e o agendador aplica depois', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const { banco, chamar, esperar } = await cenario();
    await chamar(webhook('messages.update', { keyId: '3EB0X', remoteJid: CLIENTE, fromMe: true, status: 'DELIVERY_ACK' }));
    await esperar();
    const [tique] = banco.linhas('whatsapp_entrada');
    expect(tique).toMatchObject({ tentativas: 1, processado_em: null });
    expect(String(tique.erro)).toContain('ainda não estava gravada');

    // Quem pegou a linha fica com ela até o fim da execução: o agendador não pega antes.
    expect(Date.parse(String(tique.proxima_em))).toBeGreaterThan(Date.now() + 120_000);
    await chamar(webhook('messages.upsert', texto('3EB0X', 'Oi', { key: { id: '3EB0X', remoteJid: CLIENTE, fromMe: true }, status: 'SERVER_ACK' })));
    await esperar();
    tique.recebido_em = new Date(Date.now() - 2 * 60_000).toISOString();
    expect(await (await chamar({}, { 'x-fila-secret': 'segredo-da-fila' })).json()).toMatchObject({ processados: 0 });
    tique.proxima_em = new Date(Date.now() - 1000).toISOString();
    await chamar({}, { 'x-fila-secret': 'segredo-da-fila' });
    expect(tique.processado_em).toBeTruthy();
    expect(banco.linhas('whatsapp_mensagem')[0]).toMatchObject({ status_envio: 'entregue' });
  });
});

describe('whatsapp-entrada: a fila', () => {
  it('a linha que outra execução está processando não é pega de novo', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const { banco, chamar } = await cenario();
    const velho = new Date(Date.now() - 5 * 60_000).toISOString();
    banco.linhas('whatsapp_entrada').push({
      id: 1, numero_id: 'numero-a', instance_name: INSTANCIA, evento: 'MESSAGES_UPSERT', chave: 'P1:false',
      corpo: webhook('messages.upsert', texto('P1', 'rodando')), recebido_em: velho, processado_em: null,
      tentativas: 1, proxima_em: new Date(Date.now() + 60_000).toISOString(), erro: null,
    });
    expect(await (await chamar({}, { 'x-fila-secret': 'segredo-da-fila' })).json()).toMatchObject({ processados: 0, ocupados: 0 });
    expect(banco.linhas('whatsapp_mensagem')).toEqual([]);
  });

  it('a sincronização grande entra em pedaços de 50 (cada um com a sua linha) e só anota os contatos', async () => {
    const { banco, chamar, esperar } = await cenario();
    const lista = Array.from({ length: 120 }, (_, i) =>
      texto(`H${i}`, `antiga ${i}`, { key: { id: `H${i}`, remoteJid: `55119876${String(i).padStart(5, '0')}@s.whatsapp.net`, fromMe: false } }));
    const r = await chamar(webhook('messages.set', { messages: lista, isLatest: true }));
    expect(await r.json()).toEqual({ ok: true, duplicado: false });
    await esperar();
    const fila = banco.linhas('whatsapp_entrada');
    expect(fila.map((l) => ((l.corpo as { data: unknown[] }).data).length)).toEqual([50, 50, 20]);
    expect(new Set(fila.map((l) => l.chave)).size).toBe(3);
    expect(fila.every((l) => l.processado_em && !l.erro)).toBe(true);
    // Nenhuma mensagem antiga entra (decisão de 05/10/2026): cada contato vira
    // uma conversa vazia e marcada, que a lista da tela não mostra.
    expect(banco.linhas('whatsapp_mensagem')).toEqual([]);
    const conversas = banco.linhas('whatsapp_conversa');
    expect(conversas).toHaveLength(120);
    expect(conversas.every((c) => c.existia_antes === true)).toBe(true);
    expect(JSON.stringify(fila.map((l) => l.corpo))).not.toContain('antiga');
    // A mesma sincronização repetida dá os mesmos pedaços: nada duplica.
    expect(await (await chamar(webhook('messages.set', { messages: lista, isLatest: true }))).json()).toEqual({ ok: true, duplicado: true });
  });

  it('a fila não guarda os binários da mensagem (miniatura, chaves do arquivo)', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { banco, chamar, esperar } = await cenario();
    const miniatura = Object.fromEntries(Array.from({ length: 64 }, (_, i) => [String(i), i]));
    await chamar(webhook('messages.upsert', texto('IMG1', '', {
      message: { imageMessage: { mimetype: 'image/jpeg', caption: 'O salão', fileLength: 1000, jpegThumbnail: miniatura, mediaKey: miniatura, fileSha256: 'abc' } },
      messageType: 'imageMessage',
    })));
    await esperar();
    const guardado = JSON.stringify(banco.linhas('whatsapp_entrada')[0].corpo);
    expect(guardado).not.toMatch(/jpegThumbnail|mediaKey|fileSha256|"63":63/);
    expect(guardado).toContain('O salão');
    expect(banco.linhas('whatsapp_mensagem')).toEqual([expect.objectContaining({ tipo: 'imagem', texto: 'O salão' })]);
  });
});

// Decisão do dono (05/10/2026): ao conectar, o Regra+ não traz as mensagens
// antigas do celular. O histórico só anota quem já era contato (existia_antes),
// que é o que o robô vai usar para não responder sozinho quem já conversava
// com o buffet.
describe('whatsapp-entrada: o histórico ao conectar só anota quem já era contato', () => {
  const LID = '123456789012345';
  /** A mensagem antiga com tudo o que a Evolution manda (arquivo, citação,
   *  segredo, miniatura): nada disso pode chegar à fila. */
  const antigaCheia = (id: string, key: Record<string, unknown>, pushName: string) => texto(id, '', {
    key: { id, ...key },
    pushName,
    message: {
      audioMessage: { mimetype: 'audio/ogg; codecs=opus', seconds: 7, fileLength: 4, mediaKey: { 0: 1, 1: 2, 2: 3, 3: 4, 4: 5, 5: 6, 6: 7, 7: 8, 8: 9 } },
      messageContextInfo: { messageSecret: { 0: 9, 1: 9, 2: 9, 3: 9, 4: 9, 5: 9, 6: 9, 7: 9, 8: 9 } },
    },
    messageType: 'audioMessage',
    contextInfo: { stanzaId: 'CITADA', quotedMessage: { conversation: 'Texto citado da conversa antiga' } },
  });

  it('MESSAGES_SET: a conversa nasce vazia e marcada, sem mensagem, arquivo, segredo nem foto', async () => {
    const chamadas = evolucaoFalsa();
    const { banco, chamar, esperar } = await cenario({ env: EVO });
    const r = await chamar(webhook('messages.set', { messages: [
      texto('H1', 'Oi, quero orçar para março', { pushName: 'Ana Souza' }),
      antigaCheia('H2', { remoteJid: `${LID}@lid`, remoteJidAlt: '5521955554444@s.whatsapp.net', fromMe: false }, 'Bia'),
      // A mensagem do buffet: o pushName é o nome do próprio buffet.
      antigaCheia('H3', { remoteJid: '5531977776666@s.whatsapp.net', fromMe: true }, 'Buffet A'),
    ], isLatest: true }));
    expect(await r.json()).toEqual({ ok: true, duplicado: false });
    await esperar();

    expect(banco.linhas('whatsapp_mensagem')).toEqual([]);
    expect(banco.linhas('whatsapp_mensagem_segredo')).toEqual([]);
    expect(banco.uploads).toEqual([]);
    // Nem arquivo nem foto: a Evolution não é chamada.
    expect(chamadas).toEqual([]);
    const porTelefone = Object.fromEntries(banco.linhas('whatsapp_conversa').map((c) => [c.telefone, c]));
    expect(Object.keys(porTelefone).sort()).toEqual(['5511987650001', '5521955554444', '5531977776666']);
    expect(porTelefone['5511987650001']).toMatchObject({ existia_antes: true, nome_contato: 'Ana Souza', lid: null, telefone_do_buffet: '5511999990000' });
    expect(porTelefone['5521955554444']).toMatchObject({ existia_antes: true, nome_contato: 'Bia', lid: LID });
    expect(porTelefone['5531977776666']).toMatchObject({ existia_antes: true, nome_contato: null });
    expect(banco.linhas('whatsapp_entrada')[0]).toMatchObject({ processado_em: expect.any(String), erro: null });
  });

  it('MESSAGES_SET: a fila guarda só a key, o pushName e a hora de cada item', async () => {
    const { banco, chamar, esperar } = await cenario();
    await chamar(webhook('messages.set', [
      texto('H1', 'Oi, quero orçar para março'),
      antigaCheia('H2', { remoteJid: `${LID}@lid`, senderPn: '5521955554444@s.whatsapp.net', fromMe: false }, '+55 21 95555-4444'),
      antigaCheia('H3', { remoteJid: '5531977776666@s.whatsapp.net', fromMe: true }, 'Buffet A'),
    ]));
    await esperar();
    const [linha] = banco.linhas('whatsapp_entrada');
    expect(Object.keys(linha.corpo as object).sort()).toEqual(['data', 'date_time', 'event', 'instance', 'sender']);
    expect((linha.corpo as { data: unknown }).data).toEqual([
      { key: { id: 'H1', remoteJid: CLIENTE, remoteJidAlt: null, fromMe: false }, pushName: 'Ana Souza', messageTimestamp: 1790000000 },
      // O senderPn (o nome antigo do campo) vira o remoteJidAlt; só número não é nome.
      { key: { id: 'H2', remoteJid: `${LID}@lid`, remoteJidAlt: '5521955554444@s.whatsapp.net', fromMe: false }, pushName: null, messageTimestamp: 1790000000 },
      // O nome do próprio buffet não fica.
      { key: { id: 'H3', remoteJid: '5531977776666@s.whatsapp.net', remoteJidAlt: null, fromMe: true }, pushName: null, messageTimestamp: 1790000000 },
    ]);
    const guardado = JSON.stringify(linha.corpo);
    for (const conteudo of ['orçar', 'Texto citado', 'audioMessage', 'messageSecret', 'mediaKey', 'Buffet A', 'TOKEN-DA-INSTANCIA', 'android']) {
      expect(guardado).not.toContain(conteudo);
    }
  });

  it('CHATS_SET: a fila guarda só o jid e o nome; a conversa nasce vazia e marcada', async () => {
    const { banco, chamar, esperar } = await cenario();
    await chamar(webhook('chats.set', [
      { remoteJid: CLIENTE, name: 'Ana Souza', instanceId: 'b5c1d2e3', unreadCount: 2, lastMessage: { message: { conversation: 'Última mensagem antiga' } } },
      // O Baileys cru manda o jid em id; só número não é nome.
      { id: '5521955554444@s.whatsapp.net', name: '5521955554444' },
      { remoteJid: '120363025246125486@g.us', name: 'Grupo da família' },
    ]));
    await esperar();
    const [linha] = banco.linhas('whatsapp_entrada');
    expect((linha.corpo as { data: unknown }).data).toEqual([
      { remoteJid: CLIENTE, remoteJidAlt: null, name: 'Ana Souza' },
      { remoteJid: '5521955554444@s.whatsapp.net', remoteJidAlt: null, name: null },
    ]);
    expect(JSON.stringify(linha.corpo)).not.toMatch(/Última mensagem|Grupo da família|instanceId|unreadCount/);
    expect(banco.linhas('whatsapp_mensagem')).toEqual([]);
    expect(banco.linhas('whatsapp_conversa').map((c) => [c.telefone, c.nome_contato, c.existia_antes]).sort()).toEqual([
      ['5511987650001', 'Ana Souza', true],
      ['5521955554444', null, true],
    ]);
  });

  it('a mensagem nova continua entrando: na conversa marcada e a que chega atrasada depois de uma queda', async () => {
    const { banco, chamar, esperar } = await cenario();
    await chamar(webhook('messages.set', [texto('H1', 'antiga')]));
    await esperar();
    await chamar(webhook('messages.upsert', texto('M1', 'Voltei, ainda tem a data?')));
    // O buffet ficou fora do ar: a mensagem chega horas depois, com a hora de quando foi mandada.
    await chamar(webhook('messages.upsert', texto('M2', 'Oi, vi vocês no Instagram', {
      key: { id: 'M2', remoteJid: '5521955554444@s.whatsapp.net', fromMe: false }, pushName: 'Bia', messageTimestamp: 1789990000,
    })));
    await esperar();
    const porId = Object.fromEntries(banco.linhas('whatsapp_mensagem').map((m) => [m.wa_id, m]));
    expect(Object.keys(porId).sort()).toEqual(['M1', 'M2']);
    expect(porId.M1).toMatchObject({ texto: 'Voltei, ainda tem a data?', do_historico: false });
    expect(porId.M2).toMatchObject({ do_historico: false, enviada_em: new Date(1789990000 * 1000).toISOString() });
    const porTelefone = Object.fromEntries(banco.linhas('whatsapp_conversa').map((c) => [c.telefone, c]));
    // A conversa marcada pelo histórico continua marcada; a do contato novo, não.
    expect(porTelefone['5511987650001']).toMatchObject({ id: porId.M1.conversa_id, existia_antes: true });
    expect(porTelefone['5521955554444']).toMatchObject({ id: porId.M2.conversa_id, existia_antes: false });
  });

  it('a linha do histórico que entrou inteira na fila antes da decisão também só anota o contato', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const { banco, chamar } = await cenario({ env: EVO });
    const chamadas = evolucaoFalsa();
    banco.linhas('whatsapp_entrada').push({
      id: 1, numero_id: 'numero-a', instance_name: INSTANCIA, evento: 'MESSAGES_SET', chave: 'sha-antiga',
      corpo: webhook('messages.set', [antigaCheia('H1', { remoteJid: CLIENTE, fromMe: false }, 'Ana Souza')]),
      recebido_em: new Date(Date.now() - 5 * 60_000).toISOString(), processado_em: null, tentativas: 0, proxima_em: null, erro: null,
    });
    expect(await (await chamar({}, { 'x-fila-secret': 'segredo-da-fila' })).json()).toMatchObject({ processados: 1, falharam: 0 });
    expect(banco.linhas('whatsapp_mensagem')).toEqual([]);
    expect(banco.uploads).toEqual([]);
    expect(chamadas).toEqual([]);
    expect(banco.linhas('whatsapp_conversa')).toEqual([expect.objectContaining({ telefone: '5511987650001', nome_contato: 'Ana Souza', existia_antes: true })]);
  });

  it('a sincronização só de grupo, canal e status não entra na fila', async () => {
    const { banco, chamar, esperar } = await cenario();
    const grupo = texto('G1', 'oi grupo', { key: { id: 'G1', remoteJid: '120363025246125486@g.us', fromMe: false, participant: CLIENTE } });
    const status = texto('S1', 'status', { key: { id: 'S1', remoteJid: 'status@broadcast', fromMe: false } });
    expect(await (await chamar(webhook('messages.set', [grupo, status]))).json()).toEqual({ ok: true, ignorado: true });
    expect(await (await chamar(webhook('chats.set', [{ remoteJid: '120363170000000000@newsletter', name: 'Canal' }]))).json())
      .toEqual({ ok: true, ignorado: true });
    await esperar();
    expect(banco.linhas('whatsapp_entrada')).toEqual([]);
    expect(banco.linhas('whatsapp_conversa')).toEqual([]);
  });

  it('a mensagem do histórico mandada depois da conexão não marca o contato (o cliente novo no meio da sincronização)', async () => {
    const { banco, chamar, esperar } = await cenario();
    // O número conectou às 10:00 (status_em do cenário); a sincronização leva minutos.
    const depois = Date.parse('2026-09-30T10:03:00.000Z') / 1000;
    await chamar(webhook('messages.set', [
      texto('H1', 'antiga'),
      texto('H2', 'Oi, vi vocês no Instagram', {
        key: { id: 'H2', remoteJid: '5521955554444@s.whatsapp.net', fromMe: false }, pushName: 'Bia', messageTimestamp: depois,
      }),
    ]));
    await esperar();
    expect(banco.linhas('whatsapp_conversa')).toEqual([expect.objectContaining({ telefone: '5511987650001', existia_antes: true })]);
    // A mensagem dela entra pelo MESSAGES_UPSERT, numa conversa de cliente novo.
    await chamar(webhook('messages.upsert', texto('H2', 'Oi, vi vocês no Instagram', {
      key: { id: 'H2', remoteJid: '5521955554444@s.whatsapp.net', fromMe: false }, pushName: 'Bia', messageTimestamp: depois,
    })));
    await esperar();
    expect(banco.linhas('whatsapp_conversa').find((c) => c.telefone === '5521955554444')).toMatchObject({ existia_antes: false });
    // Sem a hora da conexão (o número sem status_em), marca como antes.
    const semHora = await cenario();
    semHora.banco.linhas('whatsapp_numero')[0].status_em = null;
    await semHora.chamar(webhook('messages.set', [texto('H3', 'antiga', {
      key: { id: 'H3', remoteJid: '5521955554444@s.whatsapp.net', fromMe: false }, messageTimestamp: depois,
    })]));
    await semHora.esperar();
    expect(semHora.banco.linhas('whatsapp_conversa')).toEqual([expect.objectContaining({ telefone: '5521955554444', existia_antes: true })]);
  });

  it('o mesmo lid repetido no pedaço vai ao banco uma vez só', async () => {
    const { banco, chamar, esperar } = await cenario();
    // A sincronização vem conversa por conversa: 30 itens de um lid e 20 de outro.
    const lista = Array.from({ length: 50 }, (_, i) =>
      texto(`L${i}`, `antiga ${i}`, { key: { id: `L${i}`, remoteJid: `${i < 30 ? '100000000000001' : '100000000000002'}@lid`, fromMe: false } }));
    await chamar(webhook('messages.set', lista));
    await esperar();
    expect(banco.aberturas.whatsapp_conversa).toBe(2);
    expect(banco.linhas('whatsapp_registro').map((r) => r.detalhe)).toEqual([{ evento: 'MESSAGES_SET', puladas: 50 }]);
    // O lid que uma conversa já tem continua marcando, mesmo repetido.
    banco.linhas('whatsapp_conversa').push({
      id: 'conversa-lid', numero_id: 'numero-a', empresa_id: EMPRESA, telefone_do_buffet: '5511999990000', jid: '5511987650001@s.whatsapp.net',
      telefone: '5511987650001', lid: '100000000000001', nome_contato: null, existia_antes: false, criado_em: '2026-09-30T11:00:00.000Z',
    });
    await chamar(webhook('messages.set', lista.slice(0, 3)));
    await esperar();
    expect(banco.linhas('whatsapp_conversa')).toEqual([expect.objectContaining({ id: 'conversa-lid', existia_antes: true })]);
  });

  it('o contato só pelo lid continua contado no registro, um por pedaço da fila', async () => {
    const { banco, chamar, esperar } = await cenario();
    const lista = Array.from({ length: 70 }, (_, i) =>
      texto(`L${i}`, `antiga ${i}`, { key: { id: `L${i}`, remoteJid: `${100000000000000 + i}@lid`, fromMe: false } }));
    await chamar(webhook('messages.set', lista));
    await esperar();
    expect(banco.linhas('whatsapp_entrada').map((l) => ((l.corpo as { data: unknown[] }).data).length)).toEqual([50, 20]);
    expect(banco.linhas('whatsapp_conversa')).toEqual([]);
    expect(banco.linhas('whatsapp_registro').map((r) => r.detalhe)).toEqual([
      { evento: 'MESSAGES_SET', puladas: 50 },
      { evento: 'MESSAGES_SET', puladas: 20 },
    ]);
  });
});

describe('whatsapp-entrada: o arquivo', () => {
  it('áudio é baixado pela Evolution e guardado na pasta do buffet; arquivo grande nem é pedido', async () => {
    if (typeof AbortSignal.timeout !== 'function') {
      Object.assign(AbortSignal, { timeout: () => new AbortController().signal });
    }
    const pedidos: Array<{ url: string; corpo: unknown }> = [];
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      // A foto do contato também passa pela Evolution: aqui só conta o arquivo.
      if (!url.includes('/chat/fetchProfilePictureUrl/')) pedidos.push({ url, corpo: JSON.parse(String(init.body)) });
      return new Response(JSON.stringify({ mediaType: 'audioMessage', mimetype: 'audio/ogg; codecs=opus', base64: 'T2dnUw==' }), { status: 200 });
    });
    const { banco, chamar, esperar } = await cenario({
      env: { EVOLUTION_API_URL: 'https://evolution.exemplo', EVOLUTION_API_KEY: 'chave-global' },
    });
    await chamar(webhook('messages.upsert', texto('AUD1', '', {
      message: { audioMessage: { mimetype: 'audio/ogg; codecs=opus', seconds: 9, ptt: true, fileLength: '4' } }, messageType: 'audioMessage',
    })));
    await chamar(webhook('messages.upsert', texto('DOC1', '', {
      message: { documentMessage: { mimetype: 'application/pdf', fileName: 'Contrato.pdf', fileLength: 9_000_000 } }, messageType: 'documentMessage',
    })));
    await esperar();

    expect(pedidos).toEqual([{
      url: `https://evolution.exemplo/chat/getBase64FromMediaMessage/${INSTANCIA}`,
      corpo: { message: { key: { id: 'AUD1', remoteJid: CLIENTE, fromMe: false } }, convertToMp4: false },
    }]);
    const [conversa] = banco.linhas('whatsapp_conversa');
    const porId = Object.fromEntries(banco.linhas('whatsapp_mensagem').map((m) => [m.wa_id, m]));
    // O nome do arquivo é o id da linha: o mesmo wa_id dos dois lados não troca um arquivo pelo outro.
    const caminho = `${EMPRESA}/${conversa.id}/${porId.AUD1.id}.ogg`;
    expect(banco.uploads).toEqual([caminho]);
    expect(porId.AUD1).toMatchObject({ tipo: 'audio', midia_status: 'baixada', midia: { mimetype: 'audio/ogg; codecs=opus', segundos: 9, caminho } });
    expect(porId.DOC1).toMatchObject({ tipo: 'documento', midia_status: 'grande_demais', midia: { nome_arquivo: 'Contrato.pdf' } });
  });

  it('o arquivo que ficou pendente (a execução morreu no meio) é baixado na repetição', async () => {
    if (typeof AbortSignal.timeout !== 'function') {
      Object.assign(AbortSignal, { timeout: () => new AbortController().signal });
    }
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const pedidos: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => {
      if (!url.includes('/chat/fetchProfilePictureUrl/')) pedidos.push(url);
      return new Response(JSON.stringify({ mimetype: 'audio/ogg', base64: 'T2dnUw==' }), { status: 200 });
    });
    const { banco, chamar } = await cenario({
      env: { EVOLUTION_API_URL: 'https://evolution.exemplo', EVOLUTION_API_KEY: 'chave-global' },
    });
    const corpo = webhook('messages.upsert', texto('AUD2', '', {
      message: { audioMessage: { mimetype: 'audio/ogg; codecs=opus', seconds: 3, fileLength: 4 } }, messageType: 'audioMessage',
    }));
    // A execução anterior gravou a conversa e a mensagem e morreu antes do download.
    banco.linhas('whatsapp_conversa').push({ id: 'conv-x', numero_id: 'numero-a', empresa_id: EMPRESA, jid: CLIENTE, telefone: '5511987650001', lid: null, nome_contato: 'Ana Souza', existia_antes: false, criado_em: '2026-09-30T10:00:00Z' });
    banco.linhas('whatsapp_mensagem').push({ id: 'msg-x', numero_id: 'numero-a', empresa_id: EMPRESA, conversa_id: 'conv-x', wa_id: 'AUD2', de_mim: false, tipo: 'audio', midia: { mimetype: 'audio/ogg; codecs=opus' }, midia_status: 'pendente', reacoes: {} });
    banco.linhas('whatsapp_entrada').push({
      id: 1, numero_id: 'numero-a', instance_name: INSTANCIA, evento: 'MESSAGES_UPSERT', chave: 'AUD2:false', corpo,
      recebido_em: new Date(Date.now() - 5 * 60_000).toISOString(), processado_em: null, tentativas: 1, proxima_em: null, erro: null,
    });
    await chamar({}, { 'x-fila-secret': 'segredo-da-fila' });
    expect(pedidos).toHaveLength(1);
    expect(banco.uploads).toEqual([`${EMPRESA}/conv-x/msg-x.ogg`]);
    expect(banco.linhas('whatsapp_mensagem')).toEqual([expect.objectContaining({ id: 'msg-x', midia_status: 'baixada' })]);
  });
});

describe('whatsapp-entrada: a conexão', () => {
  it('o QR não é guardado; o número passa a aguardar a leitura', async () => {
    const { banco, chamar, esperar } = await cenario({ status: 'desconectado' });
    await chamar(webhook('qrcode.updated', { qrcode: { instance: INSTANCIA, pairingCode: 'ABCD1234', code: '2@QR-SECRETO', base64: 'data:image/png;base64,QR' } }));
    await esperar();
    const guardado = JSON.stringify(banco.linhas('whatsapp_entrada'));
    for (const vazado of ['QR-SECRETO', 'ABCD1234', 'base64,QR']) expect(guardado).not.toContain(vazado);
    expect(banco.linhas('whatsapp_numero')[0]).toMatchObject({ status: 'aguardando_qr' });
  });

  it('outro número conectado sem o botão: vira o número do buffet, sem logout, zera o checklist e a troca vai para o registro mascarada', async () => {
    const chamadas = evolucaoFalsa();
    const { banco, chamar, esperar } = await cenario({ status: 'aguardando_qr', telefone: '5511999990000', env: EVO });
    banco.linhas('whatsapp_numero')[0].status_em = '2026-01-01T00:00:00.000Z';
    await chamar(webhook('connection.update', { instance: INSTANCIA, state: 'open', statusReason: 200, wuid: '5521988887777@s.whatsapp.net', profileName: 'Outro' }));
    await esperar();
    expect(chamadas).toEqual([]);
    // Conectado (nada é derrubado), com o checklist pendente para quem administra.
    expect(banco.linhas('whatsapp_numero')[0]).toMatchObject({
      status: 'conectado', telefone: '5521988887777', nome_perfil: 'Outro', status_motivo: null,
      checklist_aceito_em: null, checklist_aceito_por: null,
    });
    const registros = banco.linhas('whatsapp_registro');
    expect(registros).toEqual([expect.objectContaining({
      tipo: 'acao', origem: 'troca_de_numero', empresa_id: EMPRESA,
      detalhe: { final_anterior: '0000', final_novo: '7777', por: 'conexao', checklist_zerado: true },
    })]);
    // O número inteiro não fica no registro.
    expect(JSON.stringify(registros)).not.toMatch(/5511999990000|5521988887777/);

    // O mesmo open de novo (a Evolution repete) não registra outra troca.
    await chamar(webhook('connection.update', { instance: INSTANCIA, state: 'open', statusReason: 200, wuid: '5521988887777@s.whatsapp.net', extra: 1 }));
    await esperar();
    expect(banco.linhas('whatsapp_registro')).toHaveLength(1);
  });

  it('a troca pelo botão (o trocar_numero é o mais novo) mantém o checklist confirmado; a seguinte sem o botão zera', async () => {
    const { banco, chamar, esperar } = await cenario({ status: 'aguardando_qr', telefone: '5511999990000' });
    banco.linhas('whatsapp_numero')[0].status_em = '2026-01-01T00:00:00.000Z';
    // O botão zerou o checklist e a pessoa confirmou o do número novo antes do QR.
    banco.linhas('whatsapp_registro').push(
      { id: 1, empresa_id: EMPRESA, numero_id: 'numero-a', tipo: 'acao', origem: 'troca_de_numero', criado_em: '2026-09-20T10:00:00.000Z' },
      { id: 2, empresa_id: EMPRESA, numero_id: 'numero-a', tipo: 'acao', origem: 'trocar_numero', criado_em: '2026-09-30T08:00:00.000Z' },
      // De outro buffet, mais novo: não conta.
      { id: 3, empresa_id: 'empresa-b', numero_id: 'numero-b', tipo: 'acao', origem: 'troca_de_numero', criado_em: '2026-09-30T08:30:00.000Z' },
    );
    await chamar(webhook('connection.update', { instance: INSTANCIA, state: 'open', statusReason: 200, wuid: '5521988887777@s.whatsapp.net' }));
    await esperar();
    expect(banco.linhas('whatsapp_numero')[0]).toMatchObject({
      status: 'conectado', telefone: '5521988887777', checklist_aceito_em: '2026-09-30T09:00:00.000Z', checklist_aceito_por: 'user-admin',
    });
    const troca = banco.linhas('whatsapp_registro').at(-1)!;
    expect(troca).toMatchObject({ origem: 'troca_de_numero', detalhe: { final_anterior: '0000', final_novo: '7777', por: 'conexao', checklist_zerado: false } });

    // Mais tarde, outro celular sem o botão: a troca_de_numero acima é a mais nova.
    troca.criado_em = '2026-09-30T09:30:00.000Z';
    Object.assign(banco.linhas('whatsapp_numero')[0], { status: 'aguardando_qr', status_em: '2026-01-01T00:00:00.000Z' });
    await chamar(webhook('connection.update', { instance: INSTANCIA, state: 'open', statusReason: 200, wuid: '5531977776666@s.whatsapp.net', extra: 2 }));
    await esperar();
    expect(banco.linhas('whatsapp_numero')[0]).toMatchObject({ status: 'conectado', telefone: '5531977776666', checklist_aceito_em: null });
    expect(banco.linhas('whatsapp_registro').at(-1)).toMatchObject({
      origem: 'troca_de_numero', detalhe: { final_anterior: '7777', final_novo: '6666', por: 'conexao', checklist_zerado: true },
    });
  });

  it('a reconexão do mesmo número (com e sem o nono dígito) não zera o checklist nem registra nada', async () => {
    const { banco, chamar, esperar } = await cenario({ status: 'desconectado' });
    banco.linhas('whatsapp_numero')[0].status_em = '2026-01-01T00:00:00.000Z';
    // A última troca já fechou: nada de janela do botão aberta.
    banco.linhas('whatsapp_registro').push(
      { id: 1, empresa_id: EMPRESA, numero_id: 'numero-a', tipo: 'acao', origem: 'troca_de_numero', criado_em: '2026-09-20T10:00:00.000Z' },
    );
    for (const wuid of ['5511999990000@s.whatsapp.net', '551199990000@s.whatsapp.net']) {
      await chamar(webhook('connection.update', { instance: INSTANCIA, state: 'open', statusReason: 200, wuid }));
      await esperar();
      expect(banco.linhas('whatsapp_numero')[0]).toMatchObject({
        status: 'conectado', telefone: '5511999990000', checklist_aceito_em: '2026-09-30T09:00:00.000Z', checklist_aceito_por: 'user-admin',
      });
      Object.assign(banco.linhas('whatsapp_numero')[0], { status: 'desconectado', status_em: '2026-01-01T00:00:00.000Z' });
    }
    expect(banco.linhas('whatsapp_registro')).toHaveLength(1);
  });

  it('a troca desistida (o botão e o QR lido pelo mesmo celular) fecha a janela: o outro número depois zera o checklist', async () => {
    const { banco, chamar, esperar } = await cenario({ status: 'aguardando_qr' });
    banco.linhas('whatsapp_numero')[0].status_em = '2026-01-01T00:00:00.000Z';
    // O botão, e a pessoa confirmou o checklist de novo antes do QR.
    banco.linhas('whatsapp_registro').push(
      { id: 1, empresa_id: EMPRESA, numero_id: 'numero-a', tipo: 'acao', origem: 'trocar_numero', criado_em: '2026-09-30T08:00:00.000Z' },
    );
    // Leu o QR com o mesmo celular (sem o nono dígito, como o WhatsApp manda às vezes).
    await chamar(webhook('connection.update', { instance: INSTANCIA, state: 'open', statusReason: 200, wuid: '551199990000@s.whatsapp.net' }));
    await esperar();
    expect(banco.linhas('whatsapp_numero')[0]).toMatchObject({ status: 'conectado', telefone: '5511999990000', checklist_aceito_em: '2026-09-30T09:00:00.000Z' });
    expect(banco.linhas('whatsapp_registro').at(-1)).toMatchObject({
      tipo: 'acao', origem: 'troca_desfeita', empresa_id: EMPRESA, detalhe: { final: '0000', por: 'conexao' },
    });
    // O open repetido não grava outra: a janela já fechou.
    await chamar(webhook('connection.update', { instance: INSTANCIA, state: 'open', statusReason: 200, wuid: '5511999990000@s.whatsapp.net' }));
    await esperar();
    expect(banco.linhas('whatsapp_registro')).toHaveLength(2);

    // Semanas depois: desconectou e outro celular leu o QR, sem o botão.
    Object.assign(banco.linhas('whatsapp_numero')[0], { status: 'aguardando_qr', status_em: '2026-01-01T00:00:00.000Z' });
    await chamar(webhook('connection.update', { instance: INSTANCIA, state: 'open', statusReason: 200, wuid: '5521988887777@s.whatsapp.net' }));
    await esperar();
    expect(banco.linhas('whatsapp_numero')[0]).toMatchObject({ telefone: '5521988887777', checklist_aceito_em: null, checklist_aceito_por: null });
    expect(banco.linhas('whatsapp_registro').at(-1)).toMatchObject({
      origem: 'troca_de_numero', detalhe: { final_anterior: '0000', final_novo: '7777', por: 'conexao', checklist_zerado: true },
    });
  });

  it('o open que chegou antes do botão (repetido pela fila) não fecha a janela', async () => {
    const { banco, chamar, esperar } = await cenario({ status: 'aguardando_qr' });
    banco.linhas('whatsapp_numero')[0].status_em = '2026-01-01T00:00:00.000Z';
    // O trocar_numero é mais novo que o evento (a hora de chegada dele aqui).
    const depoisDoEvento = new Date(Date.now() + 60 * 60_000).toISOString();
    banco.linhas('whatsapp_registro').push(
      { id: 1, empresa_id: EMPRESA, numero_id: 'numero-a', tipo: 'acao', origem: 'trocar_numero', criado_em: depoisDoEvento },
    );
    await chamar(webhook('connection.update', { instance: INSTANCIA, state: 'open', statusReason: 200, wuid: '5511999990000@s.whatsapp.net' }));
    await esperar();
    expect(banco.linhas('whatsapp_registro').map((l) => l.origem)).toEqual(['trocar_numero']);
  });

  it('sem conseguir ler o registro, a troca conta como sem o botão e zera o checklist', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { banco, chamar, esperar } = await cenario({ status: 'aguardando_qr' });
    banco.linhas('whatsapp_numero')[0].status_em = '2026-01-01T00:00:00.000Z';
    banco.linhas('whatsapp_registro').push(
      { id: 1, empresa_id: EMPRESA, numero_id: 'numero-a', tipo: 'acao', origem: 'trocar_numero', criado_em: '2026-09-30T08:00:00.000Z' },
    );
    banco.leituraFalha.add('whatsapp_registro');
    await chamar(webhook('connection.update', { instance: INSTANCIA, state: 'open', statusReason: 200, wuid: '5521988887777@s.whatsapp.net' }));
    await esperar();
    expect(banco.linhas('whatsapp_numero')[0]).toMatchObject({ status: 'conectado', telefone: '5521988887777', checklist_aceito_em: null });
    expect(banco.linhas('whatsapp_registro').at(-1)).toMatchObject({ origem: 'troca_de_numero', detalhe: { checklist_zerado: true } });
  });

  it('a troca com o checklist já pendente diz isso no registro (não parece a do botão)', async () => {
    const { banco, chamar, esperar } = await cenario({ status: 'aguardando_qr' });
    Object.assign(banco.linhas('whatsapp_numero')[0], { status_em: '2026-01-01T00:00:00.000Z', checklist_aceito_em: null, checklist_aceito_por: null });
    await chamar(webhook('connection.update', { instance: INSTANCIA, state: 'open', statusReason: 200, wuid: '5521988887777@s.whatsapp.net' }));
    await esperar();
    expect(banco.linhas('whatsapp_registro')).toEqual([expect.objectContaining({
      origem: 'troca_de_numero',
      detalhe: { final_anterior: '0000', final_novo: '7777', por: 'conexao', checklist_zerado: false, checklist_ja_pendente: true },
    })]);
  });

  it('a queda que a troca de número pede não troca o motivo "Troca de número"', async () => {
    const { banco, chamar, esperar } = await cenario({ status: 'desconectado' });
    Object.assign(banco.linhas('whatsapp_numero')[0], { status_motivo: 'Troca de número', status_em: '2026-01-01T00:00:00.000Z' });
    await chamar(webhook('connection.update', { instance: INSTANCIA, state: 'close', statusReason: 401 }));
    await esperar();
    expect(banco.linhas('whatsapp_numero')[0]).toMatchObject({ status: 'desconectado', status_motivo: 'Troca de número' });
  });

  it('o número pareado que está religando continua conectado (sem pedir QR)', async () => {
    const { banco, chamar, esperar } = await cenario({ status: 'conectado' });
    banco.linhas('whatsapp_numero')[0].status_em = '2026-01-01T00:00:00.000Z';
    await chamar(webhook('connection.update', { instance: INSTANCIA, state: 'connecting', statusReason: 200 }));
    await esperar();
    expect(banco.linhas('whatsapp_numero')[0]).toMatchObject({ status: 'conectado', status_motivo: 'Reconectando' });
    await chamar(webhook('connection.update', { instance: INSTANCIA, state: 'open', statusReason: 200, wuid: '5511999990000@s.whatsapp.net' }));
    await esperar();
    expect(banco.linhas('whatsapp_numero')[0]).toMatchObject({ status: 'conectado', status_motivo: null });
    // O número que nunca conectou continua indo para "aguardando o QR".
    const outro = await cenario({ status: 'desconectado' });
    outro.banco.linhas('whatsapp_numero')[0].status_em = '2026-01-01T00:00:00.000Z';
    await outro.chamar(webhook('connection.update', { instance: INSTANCIA, state: 'connecting', statusReason: 200 }));
    await outro.esperar();
    expect(outro.banco.linhas('whatsapp_numero')[0]).toMatchObject({ status: 'aguardando_qr' });
  });

  it('o primeiro número conectado fica gravado', async () => {
    const { banco, chamar, esperar } = await cenario({ status: 'aguardando_qr', telefone: null });
    await chamar(webhook('connection.update', { instance: INSTANCIA, state: 'open', statusReason: 200, wuid: '5511999990000@s.whatsapp.net', profileName: 'Buffet A' }));
    await esperar();
    expect(banco.linhas('whatsapp_numero')[0]).toMatchObject({ status: 'conectado', telefone: '5511999990000', nome_perfil: 'Buffet A' });
  });
});

describe('whatsapp-entrada: o agendador', () => {
  it('só entra com o segredo da fila e processa o que ficou pendente há mais de 1 minuto', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const { banco, chamar } = await cenario();
    const velho = new Date(Date.now() - 5 * 60_000).toISOString();
    const novo = new Date().toISOString();
    banco.linhas('whatsapp_entrada').push(
      { id: 1, numero_id: 'numero-a', instance_name: INSTANCIA, evento: 'MESSAGES_UPSERT', chave: 'P1:false', corpo: webhook('messages.upsert', texto('P1', 'ficou na fila')), recebido_em: velho, processado_em: null, tentativas: 2, erro: 'caiu' },
      { id: 2, numero_id: 'numero-a', instance_name: INSTANCIA, evento: 'MESSAGES_UPSERT', chave: 'P2:false', corpo: webhook('messages.upsert', texto('P2', 'acabou de chegar')), recebido_em: novo, processado_em: null, tentativas: 0, erro: null },
      { id: 3, numero_id: 'numero-a', instance_name: INSTANCIA, evento: 'MESSAGES_UPSERT', chave: 'P3:false', corpo: webhook('messages.upsert', texto('P3', 'desistiu')), recebido_em: velho, processado_em: null, tentativas: 8, erro: 'caiu' },
    );
    expect((await chamar({}, { 'x-fila-secret': 'errado' })).status).toBe(401);
    const r = await chamar({}, { 'x-fila-secret': 'segredo-da-fila' });
    expect(await r.json()).toEqual({ ok: true, processados: 1, falharam: 0, ocupados: 0, adiados: 0 });
    const [p1, p2, p3] = banco.linhas('whatsapp_entrada');
    expect(p1).toMatchObject({ tentativas: 3, erro: null });
    expect(p1.processado_em).toBeTruthy();
    expect(p2.processado_em).toBeNull();
    expect(p3.processado_em).toBeNull();
    expect(banco.linhas('whatsapp_mensagem').map((m) => m.wa_id)).toEqual(['P1']);
  });
});

describe('whatsapp-entrada: o ruído do protocolo do WhatsApp', () => {
  it('o MESSAGES_EDITED interno (chaves do aparelho, aviso de histórico) recebe 200 e não é gravado', async () => {
    const { banco, chamar, esperar } = await cenario();
    const internos = [
      { type: 'APP_STATE_SYNC_KEY_SHARE', appStateSyncKeyShare: { keys: [{ keyId: { keyId: 'AAAA' }, keyData: { keyData: 'Q0hBVkUtRE8tQVBBUkVMSE8tTlVOQ0EtR1VBUkRBUg==' } }] } },
      { type: 'HISTORY_SYNC_NOTIFICATION', historySyncNotification: { directPath: '/v/t62/xyz', fileLength: '123' } },
      { type: 'INITIAL_SECURITY_NOTIFICATION_SETTING_SYNC', initialSecurityNotificationSettingSync: { securityNotificationEnabled: true } },
      { type: 'PEER_DATA_OPERATION_REQUEST_RESPONSE_MESSAGE', peerDataOperationRequestResponseMessage: { stanzaId: 'X' } },
      { type: 'EPHEMERAL_SETTING', ephemeralExpiration: 0 },
    ];
    for (const data of internos) {
      const r = await chamar(webhook('messages.edited', data));
      expect(r.status).toBe(200);
      expect(await r.json()).toEqual({ ok: true, ignorado: true });
    }
    // O keyData em qualquer evento também não entra.
    expect(await (await chamar(webhook('contacts.update', { keyData: 'AAAA' }))).json()).toEqual({ ok: true, ignorado: true });
    await esperar();
    expect(banco.linhas('whatsapp_entrada')).toEqual([]);
  });

  it('a edição e a apagada de verdade continuam entrando', async () => {
    // A mensagem alvo não existe aqui: a edição volta para a fila (e loga).
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { banco, chamar, esperar } = await cenario();
    await chamar(webhook('messages.edited', { key: { id: 'E1', remoteJid: CLIENTE, fromMe: true }, type: 'MESSAGE_EDIT', editedMessage: { conversation: 'novo' } }));
    await chamar(webhook('messages.edited', { key: { id: 'R1', remoteJid: '111111111111111@lid', fromMe: true }, type: 'REVOKE' }));
    await esperar();
    expect(banco.linhas('whatsapp_entrada').map((l) => l.evento)).toEqual(['MESSAGES_EDITED', 'MESSAGES_EDITED']);
  });

  it('na lista de mensagens sai só o item de protocolo; o contato do lado fica anotado', async () => {
    const { banco, chamar, esperar } = await cenario();
    await chamar(webhook('messages.set', [
      texto('H1', 'antiga'),
      texto('P1', '', { message: { protocolMessage: { type: 'APP_STATE_SYNC_KEY_SHARE', appStateSyncKeyShare: { keys: [] } } }, messageType: 'protocolMessage' }),
    ]));
    await esperar();
    const [linha] = banco.linhas('whatsapp_entrada');
    expect(JSON.stringify(linha.corpo)).not.toContain('appStateSyncKeyShare');
    expect((linha.corpo as { data: Array<{ key: { id: string } }> }).data.map((i) => i.key.id)).toEqual(['H1']);
    expect(banco.linhas('whatsapp_mensagem')).toEqual([]);
    expect(banco.linhas('whatsapp_conversa')).toEqual([expect.objectContaining({ telefone: '5511987650001', existia_antes: true })]);
    // Só protocolo interno: nada gravado.
    expect(await (await chamar(webhook('messages.upsert', texto('P2', '', {
      message: { protocolMessage: { type: 'HISTORY_SYNC_NOTIFICATION', historySyncNotification: {} } }, messageType: 'protocolMessage',
    })))).json()).toEqual({ ok: true, ignorado: true });
  });
});

// ── A edição cifrada (secretEncryptedMessage) ──

const bytes = (n: number, base = 0) => Uint8Array.from({ length: n }, (_, i) => (i + base) % 256);
/** Uint8Array passado por JSON, como a Evolution manda no MESSAGES_UPSERT. */
const comoNaEvolution = (b: Uint8Array) => Object.fromEntries([...b].map((x, i) => [String(i), x]));
const b64 = (b: Uint8Array) => Buffer.from(b).toString('base64');

/** O Message que o WhatsApp cifra na edição: protocolMessage tipo 14 com o
 *  texto novo (protobuf à mão, como no teste do decifrar). */
function mensagemDaEdicao(alvo: string, novo: string) {
  const enc = (s: string) => [...new TextEncoder().encode(s)];
  const v = (n: number) => {
    const o: number[] = [];
    do {
      let b = n % 128;
      n = Math.floor(n / 128);
      if (n) b |= 0x80;
      o.push(b);
    } while (n);
    return o;
  };
  const ld = (c: number, b: number[]) => [...v(c * 8 + 2), ...v(b.length), ...b];
  const key = [...ld(1, enc('999999999999999@lid')), ...v(2 * 8), ...v(1), ...ld(3, enc(alvo))];
  return Uint8Array.from(ld(12, [...ld(1, key), ...v(2 * 8), ...v(14), ...ld(14, ld(1, enc(novo)))]));
}

/** O item de MESSAGES_UPSERT da edição, como chegou do chip real (01/10/2026). */
async function edicaoCifrada(p: { id: string; alvo: string; segredo: Uint8Array; autor: string; novo: string; fromMe?: boolean; semCifrado?: boolean }) {
  const iv = bytes(12, 7);
  const cifrado = await cifrarEdicao({ segredo: p.segredo, alvo: p.alvo, autor: p.autor, iv, message: mensagemDaEdicao(p.alvo, p.novo) });
  return texto(p.id, '', {
    key: { id: p.id, remoteJid: CLIENTE, remoteJidAlt: CLIENTE, fromMe: p.fromMe ?? false, addressingMode: 'lid', participant: '' },
    message: {
      messageContextInfo: { deviceListMetadata: {}, deviceListMetadataVersion: 2, threadId: [] },
      secretEncryptedMessage: {
        secretEncType: 2,
        targetMessageKey: { fromMe: true, id: p.alvo, remoteJid: '888888888888888@lid' },
        encPayload: p.semCifrado ? null : comoNaEvolution(cifrado),
        encIv: p.semCifrado ? null : comoNaEvolution(iv),
      },
    },
    messageType: 'secretEncryptedMessage',
  });
}

describe('whatsapp-entrada: a edição cifrada', () => {
  const LID = '123456789012345';
  const SEGREDO_DA_ORIGINAL = bytes(32, 1);

  /** A mensagem original do cliente, com o messageSecret como a Evolution manda. */
  const original = (id: string, conversa: string) => texto(id, conversa, {
    message: { conversation: conversa, messageContextInfo: { deviceListMetadataVersion: 2, messageSecret: comoNaEvolution(SEGREDO_DA_ORIGINAL) } },
  });

  it('a mensagem nova guarda o messageSecret (em base64, na fila e na tabela só do servidor)', async () => {
    const { banco, chamar, esperar } = await cenario();
    await chamar(webhook('messages.upsert', original('C1', 'Para 100 pessoas')));
    await esperar();
    const [msg] = banco.linhas('whatsapp_mensagem');
    expect(banco.linhas('whatsapp_mensagem_segredo')).toEqual([
      expect.objectContaining({ mensagem_id: msg.id, empresa_id: EMPRESA, segredo: b64(SEGREDO_DA_ORIGINAL) }),
    ]);
    const corpo = JSON.stringify(banco.linhas('whatsapp_entrada')[0].corpo);
    expect(corpo).toContain(`"messageSecret":"${b64(SEGREDO_DA_ORIGINAL)}"`);
    // O da sincronização (mensagem antiga, não se edita mais) não é guardado.
    await chamar(webhook('messages.set', [original('H1', 'antiga')]));
    await esperar();
    expect(banco.linhas('whatsapp_mensagem_segredo')).toHaveLength(1);
    expect(JSON.stringify(banco.linhas('whatsapp_entrada')[1].corpo)).not.toContain('messageSecret');
  });

  it('o cliente edita: com o @lid aprendido pelo tique, o texto novo entra e o de antes fica guardado', async () => {
    const { banco, chamar, esperar } = await cenario();
    await chamar(webhook('messages.upsert', original('C1', 'Para 100 pessoas')));
    await chamar(webhook('messages.upsert', texto('3EB0EQ', 'Anotado!', { key: { id: '3EB0EQ', remoteJid: CLIENTE, fromMe: true }, status: 'SERVER_ACK' })));
    await esperar();
    // O tique da mensagem da equipe chega pelo @lid do cliente (com o aparelho).
    await chamar(webhook('messages.update', { keyId: '3EB0EQ', remoteJid: `${LID}:68@lid`, fromMe: true, status: 'DELIVERY_ACK', messageId: 'x', instanceId: 'y' }));
    await esperar();
    expect(banco.linhas('whatsapp_conversa')[0]).toMatchObject({ lid: LID });

    await chamar(webhook('messages.upsert', await edicaoCifrada({ id: 'ED1', alvo: 'C1', segredo: SEGREDO_DA_ORIGINAL, autor: `${LID}@lid`, novo: 'Para 120 pessoas' })));
    await esperar();
    const porId = Object.fromEntries(banco.linhas('whatsapp_mensagem').map((m) => [m.wa_id, m]));
    // A edição não vira bolha.
    expect(Object.keys(porId).sort()).toEqual(['3EB0EQ', 'C1']);
    expect(porId.C1).toMatchObject({ texto: 'Para 120 pessoas', texto_original: 'Para 100 pessoas', editada_sem_texto: false });
    expect(porId.C1.editada_em).toBeTruthy();
    expect(banco.linhas('whatsapp_registro').filter((r) => r.origem === 'edicao_sem_texto')).toEqual([]);
  });

  it('sem o segredo da original: editada sem texto, o texto de antes fica e o registro não leva conteúdo', async () => {
    const { banco, chamar, esperar } = await cenario();
    await chamar(webhook('messages.upsert', texto('C1', 'Para 100 pessoas')));
    await esperar();
    await chamar(webhook('messages.upsert', await edicaoCifrada({ id: 'ED1', alvo: 'C1', segredo: SEGREDO_DA_ORIGINAL, autor: `${LID}@lid`, novo: 'Para 120 pessoas' })));
    await esperar();
    expect(banco.linhas('whatsapp_mensagem')).toEqual([expect.objectContaining({
      wa_id: 'C1', texto: 'Para 100 pessoas', texto_original: null, editada_sem_texto: true, tipo: 'texto',
    })]);
    const [registro] = banco.linhas('whatsapp_registro');
    expect(registro).toMatchObject({ tipo: 'acao', origem: 'edicao_sem_texto', detalhe: { motivo: 'sem_segredo', de_mim: false } });
    expect(JSON.stringify(registro)).not.toContain('Para 1');
    expect(banco.linhas('whatsapp_entrada').every((l) => l.processado_em && !l.erro)).toBe(true);
  });

  it('sem o @lid do cliente (ninguém o ensinou ainda), o telefone não abre: editada sem texto', async () => {
    const { banco, chamar, esperar } = await cenario();
    await chamar(webhook('messages.upsert', original('C1', 'Para 100 pessoas')));
    await esperar();
    await chamar(webhook('messages.upsert', await edicaoCifrada({ id: 'ED1', alvo: 'C1', segredo: SEGREDO_DA_ORIGINAL, autor: `${LID}@lid`, novo: 'Para 120 pessoas' })));
    await esperar();
    expect(banco.linhas('whatsapp_mensagem')[0]).toMatchObject({ texto: 'Para 100 pessoas', editada_sem_texto: true });
    expect(banco.linhas('whatsapp_registro')[0]).toMatchObject({ origem: 'edicao_sem_texto', detalhe: { motivo: 'chave' } });
  });

  it('o aviso de leitura do buffet (abriu no celular e não respondeu) ensina o @lid; sem a mensagem, não volta para a fila', async () => {
    const { banco, chamar, esperar } = await cenario();
    await chamar(webhook('messages.upsert', original('C1', 'Para 100 pessoas')));
    await esperar();
    const statusAntes = banco.linhas('whatsapp_mensagem')[0].status_envio;
    // Como chegou do chip real: a mensagem do cliente, lida pelo buffet, pelo @lid do cliente.
    await chamar(webhook('messages.update', { keyId: 'C1', remoteJid: `${LID}@lid`, fromMe: false, status: 'READ', messageId: 'x1', instanceId: 'y' }));
    await chamar(webhook('messages.update', { keyId: 'NAO-GRAVADA', remoteJid: `${LID}@lid`, fromMe: false, status: 'READ', messageId: 'x2', instanceId: 'y' }));
    await esperar();
    expect(banco.linhas('whatsapp_conversa')[0]).toMatchObject({ lid: LID });
    // O aviso não mexe no status da mensagem do cliente e nada fica pendente.
    expect(banco.linhas('whatsapp_mensagem')[0].status_envio).toBe(statusAntes);
    expect(banco.linhas('whatsapp_entrada').every((l) => l.processado_em && !l.erro)).toBe(true);

    await chamar(webhook('messages.upsert', await edicaoCifrada({ id: 'ED1', alvo: 'C1', segredo: SEGREDO_DA_ORIGINAL, autor: `${LID}@lid`, novo: 'Para 120 pessoas' })));
    await esperar();
    expect(banco.linhas('whatsapp_mensagem').find((m) => m.wa_id === 'C1')).toMatchObject({ texto: 'Para 120 pessoas', editada_sem_texto: false });
  });

  it('a conversa nova depois da troca de número usa o @lid que a do número anterior já aprendeu', async () => {
    const { banco, chamar, esperar } = await cenario();
    // A conversa do mesmo cliente com o número anterior do buffet, com o lid.
    banco.linhas('whatsapp_conversa').push({
      id: 'conv-anterior', numero_id: 'numero-a', empresa_id: EMPRESA, jid: CLIENTE, telefone: '5511987650001', lid: LID,
      telefone_do_buffet: '5511888880000', nome_contato: 'Ana Souza', existia_antes: false, criado_em: '2026-09-01T10:00:00Z',
    });
    await chamar(webhook('messages.upsert', original('C1', 'Para 100 pessoas')));
    await esperar();
    const nova = banco.linhas('whatsapp_conversa').find((c) => c.id !== 'conv-anterior')!;
    expect(nova).toMatchObject({ telefone_do_buffet: '5511999990000', lid: null });
    await chamar(webhook('messages.upsert', await edicaoCifrada({ id: 'ED1', alvo: 'C1', segredo: SEGREDO_DA_ORIGINAL, autor: `${LID}@lid`, novo: 'Para 120 pessoas' })));
    await esperar();
    expect(banco.linhas('whatsapp_mensagem').find((m) => m.wa_id === 'C1')).toMatchObject({ conversa_id: nova.id, texto: 'Para 120 pessoas' });
    // Só serviu para decifrar: quem grava o lid na conversa é o tique, a leitura ou a apagada.
    expect(nova.lid).toBeNull();
  });

  it('a apagada pelo MESSAGES_DELETE também ensina o @lid (remoteJid com o remoteJidAlt)', async () => {
    const { banco, chamar, esperar } = await cenario();
    await chamar(webhook('messages.upsert', texto('C1', 'oi')));
    await chamar(webhook('messages.upsert', original('C2', 'Para 100 pessoas')));
    await esperar();
    await chamar(webhook('messages.delete', { id: 'C1', remoteJid: `${LID}@lid`, remoteJidAlt: CLIENTE, fromMe: false, participant: '', status: 'DELETED', addressingMode: 'lid' }));
    await esperar();
    expect(banco.linhas('whatsapp_conversa')[0]).toMatchObject({ lid: LID });
    await chamar(webhook('messages.upsert', await edicaoCifrada({ id: 'ED2', alvo: 'C2', segredo: SEGREDO_DA_ORIGINAL, autor: `${LID}@lid`, novo: 'Para 150 pessoas' })));
    await esperar();
    expect(banco.linhas('whatsapp_mensagem').find((m) => m.wa_id === 'C2')).toMatchObject({ texto: 'Para 150 pessoas' });
  });

  it('a edição que chegou sem o cifrado e a do celular do buffet ficam sem texto; nunca viram bolha', async () => {
    const { banco, chamar, esperar } = await cenario();
    await chamar(webhook('messages.upsert', original('C1', 'Para 100 pessoas')));
    await chamar(webhook('messages.upsert', texto('3EB0EQ', 'Proposta: R$ 12.000', { key: { id: '3EB0EQ', remoteJid: CLIENTE, fromMe: true }, status: 'SERVER_ACK' })));
    await esperar();
    await chamar(webhook('messages.upsert', await edicaoCifrada({ id: 'ED1', alvo: 'C1', segredo: SEGREDO_DA_ORIGINAL, autor: `${LID}@lid`, novo: 'x', semCifrado: true })));
    // A equipe editou no celular: a mensagem dela chegou sem segredo (Evolution 2.3.7).
    await chamar(webhook('messages.upsert', await edicaoCifrada({ id: 'ED2', alvo: '3EB0EQ', segredo: bytes(32), autor: '5511999990000@s.whatsapp.net', novo: 'y', fromMe: true })));
    await esperar();
    const porId = Object.fromEntries(banco.linhas('whatsapp_mensagem').map((m) => [m.wa_id, m]));
    expect(Object.keys(porId).sort()).toEqual(['3EB0EQ', 'C1']);
    expect(porId.C1).toMatchObject({ texto: 'Para 100 pessoas', editada_sem_texto: true });
    expect(porId['3EB0EQ']).toMatchObject({ texto: 'Proposta: R$ 12.000', editada_sem_texto: true });
    expect(banco.linhas('whatsapp_registro').map((r) => (r.detalhe as { motivo: string }).motivo).sort()).toEqual(['sem_dados', 'sem_segredo']);
  });

  it('a edição no formato antigo (MESSAGES_EDITED) do cliente em modo lid: o @lid do buffet não é conversa', async () => {
    const { banco, chamar, esperar } = await cenario();
    await chamar(webhook('messages.upsert', texto('C1', 'Para 100 pessoas')));
    await esperar();
    // A key vista pelo cliente: remoteJid é o @lid do próprio buffet.
    await chamar(webhook('messages.edited', { key: { id: 'C1', remoteJid: '888888888888888@lid', fromMe: true }, type: 'MESSAGE_EDIT', editedMessage: { conversation: 'Para 120 pessoas' } }));
    await esperar();
    expect(banco.linhas('whatsapp_mensagem')[0]).toMatchObject({ texto: 'Para 120 pessoas', texto_original: 'Para 100 pessoas', editada_sem_texto: false });
    // Com a conversa que tem aquele lid, é a equipe editando a própria mensagem.
    banco.linhas('whatsapp_conversa')[0].lid = LID;
    await chamar(webhook('messages.upsert', texto('3EB0EQ', 'Anotado', { key: { id: '3EB0EQ', remoteJid: CLIENTE, fromMe: true }, status: 'SERVER_ACK' })));
    await esperar();
    await chamar(webhook('messages.edited', { key: { id: '3EB0EQ', remoteJid: `${LID}@lid`, fromMe: true }, type: 14, editedMessage: { conversation: 'Anotado!' } }));
    await esperar();
    expect(banco.linhas('whatsapp_mensagem').find((m) => m.wa_id === '3EB0EQ')).toMatchObject({ texto: 'Anotado!' });
  });

  it('o cliente não edita a mensagem da equipe pela edição cifrada', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { banco, chamar, esperar } = await cenario();
    await chamar(webhook('messages.upsert', texto('3EB0EQ', 'Proposta: R$ 12.000', { key: { id: '3EB0EQ', remoteJid: CLIENTE, fromMe: true }, status: 'SERVER_ACK' })));
    await esperar();
    await chamar(webhook('messages.upsert', await edicaoCifrada({ id: 'ED1', alvo: '3EB0EQ', segredo: bytes(32), autor: `${LID}@lid`, novo: 'R$ 1' })));
    await esperar();
    expect(banco.linhas('whatsapp_mensagem')[0]).toMatchObject({ texto: 'Proposta: R$ 12.000', editada_em: null, editada_sem_texto: false });
  });
});

describe('whatsapp-entrada: a foto do contato', () => {
  // O oe (segundos em hexadecimal) fica 3 dias à frente de agora: com uma data fixa,
  // ele vence e a função cai nos 7 dias padrão.
  const OE = Math.floor(Date.now() / 1000) + 3 * 24 * 60 * 60;
  const URL_DA_FOTO = `https://pps.whatsapp.net/v/t61.24694-24/1_n.jpg?ccb=11-4&oh=01_Q5&oe=${OE.toString(16).toUpperCase()}&_nc_sid=5e03e0&_nc_cat=1`;

  it('depois da mensagem nova do cliente, busca uma vez e grava a URL com o vencimento do oe', async () => {
    const chamadas = evolucaoFalsa({ '/chat/fetchProfilePictureUrl/': { wuid: CLIENTE, profilePictureUrl: URL_DA_FOTO } });
    const { banco, chamar, esperar } = await cenario({ env: EVO });
    await chamar(webhook('messages.upsert', texto('M1', 'oi')));
    await esperar();
    expect(chamadas).toEqual([{
      metodo: 'POST', url: `https://evolution.exemplo/chat/fetchProfilePictureUrl/${INSTANCIA}`, corpo: { number: CLIENTE },
    }]);
    const [conversa] = banco.linhas('whatsapp_conversa');
    expect(conversa).toMatchObject({ foto_url: URL_DA_FOTO, foto_expira_em: new Date(OE * 1000).toISOString() });
    expect(conversa.foto_buscada_em).toBeTruthy();
    // A mensagem foi gravada e marcada antes da busca.
    expect(banco.linhas('whatsapp_entrada')[0].processado_em).toBeTruthy();

    // Com a foto válida, a próxima mensagem não busca de novo; a do buffet e a do histórico nunca buscam.
    await chamar(webhook('messages.upsert', texto('M2', 'de novo')));
    await chamar(webhook('messages.upsert', texto('3EB0', 'oi', { key: { id: '3EB0', remoteJid: '5521955554444@s.whatsapp.net', fromMe: true } })));
    await chamar(webhook('messages.set', [texto('H1', 'antiga', { key: { id: 'H1', remoteJid: '5531955554444@s.whatsapp.net', fromMe: false } })]));
    await esperar();
    expect(chamadas).toHaveLength(1);
  });

  it('sem foto (privacidade): grava a busca e só tenta de novo depois de 24 horas', async () => {
    const chamadas = evolucaoFalsa({ '/chat/fetchProfilePictureUrl/': { wuid: CLIENTE, profilePictureUrl: null } });
    const { banco, chamar, esperar } = await cenario({ env: EVO });
    await chamar(webhook('messages.upsert', texto('M1', 'oi')));
    await esperar();
    await chamar(webhook('messages.upsert', texto('M2', 'oi de novo')));
    await esperar();
    expect(chamadas).toHaveLength(1);
    const [conversa] = banco.linhas('whatsapp_conversa');
    expect(conversa).toMatchObject({ foto_url: null, foto_expira_em: null });
    expect(conversa.foto_buscada_em).toBeTruthy();
    conversa.foto_buscada_em = new Date(Date.now() - 25 * 60 * 60_000).toISOString();
    await chamar(webhook('messages.upsert', texto('M3', 'e agora')));
    await esperar();
    expect(chamadas).toHaveLength(2);
  });

  it('a Evolution fora do ar: a mensagem entra e a busca volta a valer na próxima', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const chamadas = evolucaoFalsa({ '/chat/fetchProfilePictureUrl/': new Response('{"message":"caiu"}', { status: 500 }) });
    const { banco, chamar, esperar } = await cenario({ env: EVO });
    await chamar(webhook('messages.upsert', texto('M1', 'oi')));
    await esperar();
    expect(banco.linhas('whatsapp_mensagem')).toHaveLength(1);
    expect(banco.linhas('whatsapp_entrada')[0]).toMatchObject({ erro: null });
    expect(banco.linhas('whatsapp_conversa')[0]).toMatchObject({ foto_url: null, foto_buscada_em: null });
    expect(chamadas).toHaveLength(1);
  });

  it('URL que não é https não é gravada', async () => {
    evolucaoFalsa({ '/chat/fetchProfilePictureUrl/': { profilePictureUrl: 'javascript:alert(1)' } });
    const { banco, chamar, esperar } = await cenario({ env: EVO });
    await chamar(webhook('messages.upsert', texto('M1', 'oi')));
    await esperar();
    expect(banco.linhas('whatsapp_conversa')[0]).toMatchObject({ foto_url: null });
  });
});
