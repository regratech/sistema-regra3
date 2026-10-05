// A Edge Function whatsapp-instancia rodando aqui dentro (central de
// conversas, rodada 2 de 01/10/2026): a troca de número livre e a foto dos
// contatos.
//
// O molde é o de whatsapp-entrada.test.ts (whatsapp-funcao-falsa.ts): a função
// transpilada, as peças de ../_shared de verdade, o banco em memória e uma
// Evolution de mentira que anota cada chamada. O acesso de quem chama vem da
// RPC whatsapp_meu_acesso, que aqui responde o que o cenário mandar.
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { BancoFalso, carregarFuncao, comTimeoutNoAbortSignal, compilar } from './whatsapp-funcao-falsa';

const EMPRESA = 'empresa-a';
const INSTANCIA = 'r3-numero-a';
const JWT = 'jwt-da-pessoa';
const ENV = {
  SUPABASE_URL: 'http://banco',
  SUPABASE_ANON_KEY: 'anon',
  SUPABASE_SERVICE_ROLE_KEY: 'chave-de-servico',
  EVOLUTION_API_URL: 'https://evolution.exemplo',
  EVOLUTION_API_KEY: 'chave-global',
  WHATSAPP_FILA_SECRET: 'segredo-da-fila',
};

type Rota = { status?: number; corpo?: unknown };

/** A Evolution de mentira: responde pela primeira rota cujo trecho está na URL. */
function evolucaoFalsa(rotas: Record<string, Rota> = {}) {
  comTimeoutNoAbortSignal();
  const chamadas: Array<{ metodo: string; url: string; corpo: unknown }> = [];
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    const metodo = init.method ?? 'GET';
    chamadas.push({ metodo, url, corpo: init.body ? JSON.parse(String(init.body)) : null });
    const chave = Object.keys(rotas).find((k) => `${metodo} ${url}`.includes(k));
    const r = chave ? rotas[chave] : {};
    return new Response(JSON.stringify(r.corpo ?? {}), { status: r.status ?? 200 });
  });
  return chamadas;
}

function cenario(extra: { nivel?: string; telefone?: string | null; status?: string; checklist?: string | null } = {}) {
  const banco = new BancoFalso();
  banco.usuarios[JWT] = 'user-admin';
  banco.rpcs.whatsapp_meu_acesso = () => ({
    nivel: extra.nivel ?? 'administra', empresa_id: (extra.nivel ?? 'administra') === 'nao_ve' ? null : EMPRESA, perfil: 'dono', eh_dono: true,
  });
  banco.linhas('whatsapp_numero').push({
    id: 'numero-a', empresa_id: EMPRESA, instance_name: INSTANCIA, status: extra.status ?? 'conectado',
    telefone: extra.telefone === undefined ? '5511999990000' : extra.telefone, nome_perfil: 'Buffet A',
    status_em: '2026-09-30T10:00:00.000Z', status_motivo: null,
    checklist_aceito_em: extra.checklist === undefined ? '2026-09-30T09:00:00.000Z' : extra.checklist,
    checklist_aceito_por: extra.checklist === null ? null : 'user-antigo',
  });
  const { porta } = carregarFuncao('whatsapp-instancia', ENV, banco);
  const chamar = (corpo: unknown, cabecalhos: Record<string, string> = { Authorization: `Bearer ${JWT}` }) =>
    porta(new Request('http://banco/functions/v1/whatsapp-instancia', {
      method: 'POST', headers: { 'Content-Type': 'application/json', ...cabecalhos }, body: JSON.stringify(corpo),
    }));
  return { banco, chamar };
}

/** A Evolution com o outro celular já conectado na instância (o banco dela já
 *  gravou a conexão: connectionStatus open). */
const OUTRO_CELULAR = (telefone: string, connectionStatus = 'open') => ({
  '/instance/connectionState/': { corpo: { instance: { state: 'open' } } },
  '/instance/fetchInstances': { corpo: [{ name: INSTANCIA, ownerJid: `${telefone}@s.whatsapp.net`, profileName: 'Buffet Novo', connectionStatus }] },
});

beforeAll(() => { compilar('whatsapp-instancia'); });

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('whatsapp-instancia: trocar de número', () => {
  it('sai da sessão, fica desconectado com o motivo, zera o checklist e registra só o final do número', async () => {
    const chamadas = evolucaoFalsa();
    const { banco, chamar } = cenario();
    const r = await chamar({ acao: 'trocar_numero' });
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({
      existe: true, status: 'desconectado', status_motivo: 'Troca de número', telefone: '5511999990000', checklist_aceito_em: null,
    });
    expect(chamadas.map((c) => `${c.metodo} ${c.url}`)).toEqual([`DELETE https://evolution.exemplo/instance/logout/${INSTANCIA}`]);
    // O número gravado só muda quando o outro celular conectar; o checklist
    // é do número novo e fica para confirmar de novo.
    expect(banco.linhas('whatsapp_numero')[0]).toMatchObject({
      status: 'desconectado', status_motivo: 'Troca de número', telefone: '5511999990000',
      checklist_aceito_em: null, checklist_aceito_por: null,
    });
    const registros = banco.linhas('whatsapp_registro');
    expect(registros).toEqual([expect.objectContaining({
      tipo: 'acao', origem: 'trocar_numero', usuario_id: 'user-admin', empresa_id: EMPRESA,
      detalhe: { final_anterior: '0000', checklist_zerado: true },
    })]);
    expect(JSON.stringify(registros)).not.toContain('5511999990000');
  });

  it('pelo botão: trocar, o conectar recusa sem o checklist, aceitar e o outro celular conectado fica com o checklist novo', async () => {
    const chamadas = evolucaoFalsa(OUTRO_CELULAR('5521988887777'));
    const { banco, chamar } = cenario();
    expect((await chamar({ acao: 'trocar_numero' })).status).toBe(200);
    // Sem o checklist do número novo, nada de QR (e nada na Evolution).
    const recusado = await chamar({ acao: 'conectar' });
    expect(recusado.status).toBe(409);
    expect(await recusado.json()).toEqual({ erro: 'Aceite o checklist antes de conectar.' });
    expect(chamadas.map((c) => c.url)).toEqual([`https://evolution.exemplo/instance/logout/${INSTANCIA}`]);
    expect((await chamar({ acao: 'aceitar_checklist' })).status).toBe(200);
    const aceito = banco.linhas('whatsapp_numero')[0].checklist_aceito_em;
    expect(aceito).toEqual(expect.any(String));

    // O outro celular leu o QR: a troca é a do botão e o checklist confirmado fica.
    const r = await chamar({ acao: 'status' });
    expect(await r.json()).toMatchObject({ status: 'conectado', telefone: '5521988887777', checklist_aceito_em: aceito });
    expect(banco.linhas('whatsapp_numero')[0]).toMatchObject({ telefone: '5521988887777', checklist_aceito_em: aceito, checklist_aceito_por: 'user-admin' });
    expect(banco.linhas('whatsapp_registro').map((l) => [l.origem, l.detalhe])).toEqual([
      ['trocar_numero', { final_anterior: '0000', checklist_zerado: true }],
      ['aceitar_checklist', {}],
      ['troca_de_numero', { final_anterior: '0000', final_novo: '7777', por: 'tela', checklist_zerado: false }],
    ]);
  });

  it('o outro celular conectado sem o botão: o status grava o número novo, sem logout, zera o checklist e registra', async () => {
    const chamadas = evolucaoFalsa(OUTRO_CELULAR('5521988887777'));
    const { banco, chamar } = cenario({ status: 'desconectado' });
    const r = await chamar({ acao: 'status' });
    // Não derruba nada: o número fica conectado, com o checklist pendente.
    expect(await r.json()).toMatchObject({
      status: 'conectado', telefone: '5521988887777', nome_perfil: 'Buffet Novo', status_motivo: null, checklist_aceito_em: null,
    });
    expect(chamadas.some((c) => c.url.includes('/logout/'))).toBe(false);
    expect(banco.linhas('whatsapp_numero')[0]).toMatchObject({
      status: 'conectado', telefone: '5521988887777', checklist_aceito_em: null, checklist_aceito_por: null,
    });
    expect(banco.linhas('whatsapp_registro')).toEqual([expect.objectContaining({
      origem: 'troca_de_numero', detalhe: { final_anterior: '0000', final_novo: '7777', por: 'tela', checklist_zerado: true },
    })]);
    // De novo, com o mesmo número: nada a registrar.
    await chamar({ acao: 'status' });
    expect(banco.linhas('whatsapp_registro')).toHaveLength(1);
  });

  it('depois de uma troca pelo botão, a troca seguinte sem o botão zera de novo (o vigia também)', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    evolucaoFalsa(OUTRO_CELULAR('5531977776666'));
    const { banco, chamar } = cenario({ status: 'desconectado' });
    // A troca pelo botão já aconteceu (o trocar_numero e a troca_de_numero do celular novo).
    banco.linhas('whatsapp_registro').push(
      { id: 1, empresa_id: EMPRESA, numero_id: 'numero-a', tipo: 'acao', origem: 'trocar_numero', criado_em: '2026-09-29T10:00:00.000Z' },
      { id: 2, empresa_id: EMPRESA, numero_id: 'numero-a', tipo: 'acao', origem: 'troca_de_numero', criado_em: '2026-09-29T10:05:00.000Z' },
    );
    const r = await chamar({ acao: 'vigiar' }, { 'x-fila-secret': 'segredo-da-fila' });
    expect(await r.json()).toMatchObject({ ok: true, verificados: 1 });
    expect(banco.linhas('whatsapp_numero')[0]).toMatchObject({ status: 'conectado', telefone: '5531977776666', checklist_aceito_em: null });
    expect(banco.linhas('whatsapp_registro').at(-1)).toMatchObject({
      origem: 'troca_de_numero', usuario_id: null,
      detalhe: { final_anterior: '0000', final_novo: '6666', por: 'vigia', checklist_zerado: true },
    });
  });

  it('a reconexão do mesmo número sem o nono dígito não zera o checklist nem registra nada', async () => {
    evolucaoFalsa(OUTRO_CELULAR('551199990000'));
    const { banco, chamar } = cenario({ status: 'desconectado' });
    const r = await chamar({ acao: 'status' });
    expect(await r.json()).toMatchObject({ status: 'conectado', telefone: '5511999990000', checklist_aceito_em: '2026-09-30T09:00:00.000Z' });
    expect(banco.linhas('whatsapp_numero')[0]).toMatchObject({ telefone: '5511999990000', checklist_aceito_por: 'user-antigo' });
    expect(banco.linhas('whatsapp_registro')).toEqual([]);
  });

  it('a troca desistida (botão, checklist e o QR lido pelo mesmo celular) fecha a janela: o outro número depois zera', async () => {
    evolucaoFalsa(OUTRO_CELULAR('5511999990000'));
    const { banco, chamar } = cenario();
    expect((await chamar({ acao: 'trocar_numero' })).status).toBe(200);
    expect((await chamar({ acao: 'aceitar_checklist' })).status).toBe(200);
    // O mesmo celular leu o QR: a janela do botão fecha no registro.
    expect(await (await chamar({ acao: 'status' })).json()).toMatchObject({ status: 'conectado', telefone: '5511999990000' });
    expect(banco.linhas('whatsapp_registro').map((l) => [l.origem, l.detalhe])).toEqual([
      ['trocar_numero', { final_anterior: '0000', checklist_zerado: true }],
      ['aceitar_checklist', {}],
      ['troca_desfeita', { final: '0000', por: 'tela' }],
    ]);
    // A conferência seguinte com o mesmo número não grava outra.
    await chamar({ acao: 'status' });
    expect(banco.linhas('whatsapp_registro')).toHaveLength(3);

    // Semanas depois, outro celular conectado sem o botão: o checklist zera.
    const aceito = banco.linhas('whatsapp_numero')[0].checklist_aceito_em;
    expect(aceito).toEqual(expect.any(String));
    vi.unstubAllGlobals();
    evolucaoFalsa(OUTRO_CELULAR('5521988887777'));
    Object.assign(banco.linhas('whatsapp_numero')[0], { status: 'desconectado' });
    expect(await (await chamar({ acao: 'status' })).json()).toMatchObject({ status: 'conectado', telefone: '5521988887777', checklist_aceito_em: null });
    expect(banco.linhas('whatsapp_registro').at(-1)).toMatchObject({
      origem: 'troca_de_numero', detalhe: { final_anterior: '0000', final_novo: '7777', por: 'tela', checklist_zerado: true },
    });
  });

  it('logo depois do QR (a Evolution ainda sem o número novo no banco) o "mesmo" não fecha a janela do botão', async () => {
    evolucaoFalsa(OUTRO_CELULAR('5511999990000'));
    const { banco, chamar } = cenario();
    expect((await chamar({ acao: 'trocar_numero' })).status).toBe(200);
    expect((await chamar({ acao: 'aceitar_checklist' })).status).toBe(200);
    const aceito = banco.linhas('whatsapp_numero')[0].checklist_aceito_em;
    // O celular novo leu o QR: o connectionState já diz open, mas o
    // fetchInstances ainda traz o número anterior, com o connectionStatus do QR.
    vi.unstubAllGlobals();
    evolucaoFalsa(OUTRO_CELULAR('5511999990000', 'connecting'));
    await chamar({ acao: 'status' });
    expect(banco.linhas('whatsapp_registro').map((l) => l.origem)).toEqual(['trocar_numero', 'aceitar_checklist']);
    // Na conferência seguinte, o número novo: é a troca pelo botão e o checklist fica.
    vi.unstubAllGlobals();
    evolucaoFalsa(OUTRO_CELULAR('5521988887777'));
    expect(await (await chamar({ acao: 'status' })).json()).toMatchObject({ telefone: '5521988887777', checklist_aceito_em: aceito });
    expect(banco.linhas('whatsapp_registro').at(-1)).toMatchObject({ origem: 'troca_de_numero', detalhe: { checklist_zerado: false } });
  });

  it('sem conseguir ler o registro, a troca conta como sem o botão e zera; com o checklist já pendente, o registro diz', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    evolucaoFalsa(OUTRO_CELULAR('5521988887777'));
    const { banco, chamar } = cenario({ status: 'desconectado' });
    banco.linhas('whatsapp_registro').push(
      { id: 1, empresa_id: EMPRESA, numero_id: 'numero-a', tipo: 'acao', origem: 'trocar_numero', criado_em: '2026-09-30T08:00:00.000Z' },
    );
    banco.leituraFalha.add('whatsapp_registro');
    await chamar({ acao: 'status' });
    expect(banco.linhas('whatsapp_numero')[0]).toMatchObject({ telefone: '5521988887777', checklist_aceito_em: null, checklist_aceito_por: null });
    expect(banco.linhas('whatsapp_registro').at(-1)).toMatchObject({ origem: 'troca_de_numero', detalhe: { checklist_zerado: true } });

    const pendente = cenario({ status: 'desconectado', checklist: null });
    await pendente.chamar({ acao: 'status' });
    expect(pendente.banco.linhas('whatsapp_registro')).toEqual([expect.objectContaining({
      origem: 'troca_de_numero',
      detalhe: { final_anterior: '0000', final_novo: '7777', por: 'tela', checklist_zerado: false, checklist_ja_pendente: true },
    })]);
  });

  it('o ownerJid em @lid não é telefone: o número gravado e o checklist ficam', async () => {
    evolucaoFalsa({
      '/instance/connectionState/': { corpo: { instance: { state: 'open' } } },
      '/instance/fetchInstances': { corpo: [{ name: INSTANCIA, ownerJid: '123456789012345@lid', profileName: 'Buffet A' }] },
    });
    const { banco, chamar } = cenario({ status: 'desconectado' });
    expect(await (await chamar({ acao: 'status' })).json()).toMatchObject({
      status: 'conectado', telefone: '5511999990000', checklist_aceito_em: '2026-09-30T09:00:00.000Z',
    });
    expect(banco.linhas('whatsapp_registro')).toEqual([]);
  });

  it('aceitar o checklist com o número conectado confirma a pendência sem mexer na conexão', async () => {
    const chamadas = evolucaoFalsa();
    const { banco, chamar } = cenario({ checklist: null });
    const r = await chamar({ acao: 'aceitar_checklist' });
    expect(r.status).toBe(200);
    const corpo = await r.json();
    expect(corpo).toMatchObject({ status: 'conectado', telefone: '5511999990000', checklist_aceito_em: expect.any(String) });
    expect(chamadas).toEqual([]);
    expect(banco.linhas('whatsapp_numero')).toHaveLength(1);
    expect(banco.linhas('whatsapp_numero')[0]).toMatchObject({
      status: 'conectado', checklist_aceito_em: corpo.checklist_aceito_em, checklist_aceito_por: 'user-admin',
    });
    expect(banco.linhas('whatsapp_registro')).toEqual([expect.objectContaining({
      origem: 'aceitar_checklist', usuario_id: 'user-admin', detalhe: { numero_conectado: true },
    })]);
    // Só quem administra confirma.
    const quemVe = cenario({ nivel: 've', checklist: null });
    expect((await quemVe.chamar({ acao: 'aceitar_checklist' })).status).toBe(403);
    expect(quemVe.banco.linhas('whatsapp_numero')[0]).toMatchObject({ checklist_aceito_em: null });
  });

  it('com a sessão já fechada, a troca segue (o logout recusado não é erro)', async () => {
    const chamadas = evolucaoFalsa({
      'DELETE https://evolution.exemplo/instance/logout/': { status: 400, corpo: { message: 'The instance is not connected' } },
      '/instance/connectionState/': { corpo: { instance: { state: 'close' } } },
    });
    const { banco, chamar } = cenario({ status: 'desconectado' });
    expect((await chamar({ acao: 'trocar_numero' })).status).toBe(200);
    expect(chamadas).toHaveLength(2);
    expect(banco.linhas('whatsapp_numero')[0]).toMatchObject({ status: 'desconectado', status_motivo: 'Troca de número' });
  });

  it('só quem administra troca o número', async () => {
    const chamadas = evolucaoFalsa();
    const { banco, chamar } = cenario({ nivel: 've' });
    const r = await chamar({ acao: 'trocar_numero' });
    expect(r.status).toBe(403);
    expect(chamadas).toEqual([]);
    expect(banco.linhas('whatsapp_numero')[0]).toMatchObject({ status: 'conectado' });
  });

  it('apagar a conexão registra só o final do número, como a troca', async () => {
    evolucaoFalsa();
    const { banco, chamar } = cenario();
    const r = await chamar({ acao: 'apagar' });
    expect(r.status).toBe(200);
    expect(banco.linhas('whatsapp_numero')).toEqual([]);
    const registros = banco.linhas('whatsapp_registro');
    expect(registros).toEqual([expect.objectContaining({
      tipo: 'acao', origem: 'apagar', detalhe: { instance_name: INSTANCIA, final: '0000', arquivos: 0 },
    })]);
    expect(JSON.stringify(registros)).not.toContain('5511999990000');
  });

  it('o código de pareamento aceita qualquer número', async () => {
    const chamadas = evolucaoFalsa({ '/instance/connect/': { corpo: { pairingCode: 'ABCD1234' } } });
    const { chamar } = cenario({ status: 'desconectado' });
    const r = await chamar({ acao: 'codigo_pareamento', telefone: '+55 21 98888-7777' });
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ codigo: 'ABCD1234' });
    expect(chamadas.map((c) => c.url)).toEqual([`https://evolution.exemplo/instance/connect/${INSTANCIA}?number=5521988887777`]);
  });
});

describe('whatsapp-instancia: a foto dos contatos', () => {
  const URL_DA_FOTO = 'https://pps.whatsapp.net/v/t61.24694-24/1_n.jpg?ccb=11-4&oh=01_Q5&oe=6ACB9610&_nc_sid=5e03e0';
  const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
  /** A conexão aberta de verdade na Evolution (conferida antes da primeira busca). */
  const ABERTA = { '/instance/connectionState/': { corpo: { instance: { state: 'open' } } } };
  /** Só as buscas de foto (o corpo de cada uma), sem a conferência da conexão. */
  const buscas = (chamadas: Array<{ url: string; corpo: unknown }>) =>
    chamadas.filter((c) => c.url.includes('/chat/fetchProfilePictureUrl/')).map((c) => c.corpo);
  const conversa = (n: number, extra: Record<string, unknown> = {}) => ({
    id: uuid(n), numero_id: 'numero-a', empresa_id: EMPRESA, telefone: `55119876500${String(n).padStart(2, '0')}`, lid: null,
    telefone_do_buffet: '5511999990000', foto_url: null, foto_expira_em: null, foto_buscada_em: null, ...extra,
  });

  it('busca uma de cada vez só as que precisam e só do buffet de quem chamou', async () => {
    const chamadas = evolucaoFalsa({
      ...ABERTA,
      '/chat/fetchProfilePictureUrl/': { corpo: { profilePictureUrl: URL_DA_FOTO } },
    });
    const { banco, chamar } = cenario();
    const ontem = new Date(Date.now() - 2 * 60 * 60_000).toISOString();
    const semana = new Date(Date.now() + 7 * 24 * 60 * 60_000).toISOString();
    banco.linhas('whatsapp_conversa').push(
      conversa(1),
      conversa(2, { foto_url: URL_DA_FOTO, foto_expira_em: semana }), // foto válida
      conversa(3, { foto_buscada_em: ontem }), // buscada há 2 horas
      conversa(4, { empresa_id: 'empresa-b', numero_id: 'numero-b' }), // de outro buffet
      conversa(5, { telefone: null, lid: '123456789012345' }),
    );
    const r = await chamar({ acao: 'fotos', conversas: [uuid(1), uuid(2), uuid(3), uuid(4), uuid(5), uuid(1), 'nao-e-uuid'] });
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ atualizadas: 2, sem_foto: 0, falharam: 0, puladas: 3 });
    expect(buscas(chamadas)).toEqual([{ number: '5511987650001@s.whatsapp.net' }, { number: '123456789012345@lid' }]);
    const porId = Object.fromEntries(banco.linhas('whatsapp_conversa').map((c) => [c.id, c]));
    expect(porId[uuid(1)]).toMatchObject({ foto_url: URL_DA_FOTO });
    expect(porId[uuid(4)]).toMatchObject({ foto_url: null, foto_buscada_em: null });
  });

  it('sem foto (privacidade) conta como sem_foto; mais de 30 ids, só os 30 primeiros', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const chamadas = evolucaoFalsa({ ...ABERTA, '/chat/fetchProfilePictureUrl/': { corpo: { wuid: 'x', profilePictureUrl: null } } });
    const { banco, chamar } = cenario();
    banco.linhas('whatsapp_conversa').push(conversa(1));
    const ids = [uuid(1), ...Array.from({ length: 40 }, (_, i) => uuid(100 + i))];
    expect(await (await chamar({ acao: 'fotos', conversas: ids })).json()).toEqual({ atualizadas: 0, sem_foto: 1, falharam: 0, puladas: 29 });
    expect(buscas(chamadas)).toHaveLength(1);
  });

  it('a foto que não abriu na tela (nao_abriu) é buscada mesmo no prazo, no máximo uma vez por hora', async () => {
    const NOVA = 'https://pps.whatsapp.net/v/t61.24694-24/2_n.jpg?ccb=11-4&oh=01_Q6&oe=6ACB9610&_nc_sid=5e03e0';
    const chamadas = evolucaoFalsa({ ...ABERTA, '/chat/fetchProfilePictureUrl/': { corpo: { profilePictureUrl: NOVA } } });
    const { banco, chamar } = cenario();
    const noPrazo = new Date(Date.now() + 5 * 24 * 60 * 60_000).toISOString();
    const haDuasHoras = new Date(Date.now() - 2 * 60 * 60_000).toISOString();
    const haDezMinutos = new Date(Date.now() - 10 * 60_000).toISOString();
    banco.linhas('whatsapp_conversa').push(
      conversa(1, { foto_url: URL_DA_FOTO, foto_expira_em: noPrazo, foto_buscada_em: haDuasHoras }),
      conversa(2, { foto_url: URL_DA_FOTO, foto_expira_em: noPrazo, foto_buscada_em: haDezMinutos }),
      // Sem foto e buscada há duas horas (privacidade): o aviso não muda nada.
      conversa(3, { foto_buscada_em: haDuasHoras }),
    );
    // Sem o aviso, a regra de sempre: as três estão dentro do prazo.
    expect(await (await chamar({ acao: 'fotos', conversas: [uuid(1), uuid(2), uuid(3)] })).json())
      .toEqual({ atualizadas: 0, sem_foto: 0, falharam: 0, puladas: 3 });
    expect(chamadas).toEqual([]);
    // Com o aviso: só a que tem foto e não foi buscada na última hora.
    expect(await (await chamar({ acao: 'fotos', conversas: [uuid(1), uuid(2), uuid(3)], nao_abriu: true })).json())
      .toEqual({ atualizadas: 1, sem_foto: 0, falharam: 0, puladas: 2 });
    expect(buscas(chamadas)).toEqual([{ number: '5511987650001@s.whatsapp.net' }]);
    const porId = Object.fromEntries(banco.linhas('whatsapp_conversa').map((c) => [c.id, c]));
    expect(porId[uuid(1)]).toMatchObject({ foto_url: NOVA });
    expect(Date.parse(String(porId[uuid(1)].foto_buscada_em))).toBeGreaterThan(Date.now() - 60_000);
    expect(porId[uuid(2)]).toMatchObject({ foto_url: URL_DA_FOTO, foto_buscada_em: haDezMinutos });
    // De novo logo depois: a busca acabou de acontecer.
    expect(await (await chamar({ acao: 'fotos', conversas: [uuid(1)], nao_abriu: true })).json())
      .toEqual({ atualizadas: 0, sem_foto: 0, falharam: 0, puladas: 1 });
    expect(buscas(chamadas)).toHaveLength(1);
  });

  it('religando ou com a Evolution fechada não busca nem grava "sem foto" (ela responde nulo para todas)', async () => {
    // Com o socket fechado a Evolution devolve 200 e profilePictureUrl nulo.
    const fechada = evolucaoFalsa({
      '/instance/connectionState/': { corpo: { instance: { state: 'connecting' } } },
      '/chat/fetchProfilePictureUrl/': { corpo: { wuid: 'x', profilePictureUrl: null } },
    });
    // O banco diz conectado (o aviso da queda se perdeu): a Evolution confere antes.
    const { banco, chamar } = cenario();
    banco.linhas('whatsapp_conversa').push(conversa(1), conversa(2));
    expect(await (await chamar({ acao: 'fotos', conversas: [uuid(1), uuid(2)] })).json())
      .toEqual({ atualizadas: 0, sem_foto: 0, falharam: 0, puladas: 2 });
    expect(buscas(fechada)).toEqual([]);
    expect(banco.linhas('whatsapp_conversa').map((c) => c.foto_buscada_em)).toEqual([null, null]);

    // Conectado com o motivo "Reconectando": nem pergunta à Evolution.
    const religando = evolucaoFalsa({ ...ABERTA, '/chat/fetchProfilePictureUrl/': { corpo: { profilePictureUrl: URL_DA_FOTO } } });
    const outro = cenario();
    outro.banco.linhas('whatsapp_numero')[0].status_motivo = 'Reconectando';
    outro.banco.linhas('whatsapp_conversa').push(conversa(1));
    expect(await (await outro.chamar({ acao: 'fotos', conversas: [uuid(1)] })).json())
      .toEqual({ atualizadas: 0, sem_foto: 0, falharam: 0, puladas: 1 });
    expect(religando).toEqual([]);
    expect(outro.banco.linhas('whatsapp_conversa')[0]).toMatchObject({ foto_url: null, foto_buscada_em: null });
  });

  it('com o número desconectado não busca nada; sem nível, 403', async () => {
    const chamadas = evolucaoFalsa();
    const { banco, chamar } = cenario({ status: 'desconectado' });
    banco.linhas('whatsapp_conversa').push(conversa(1));
    expect(await (await chamar({ acao: 'fotos', conversas: [uuid(1)] })).json()).toEqual({ atualizadas: 0, sem_foto: 0, falharam: 0, puladas: 1 });
    expect(chamadas).toEqual([]);
    const sem = cenario({ nivel: 'nao_ve' });
    expect((await sem.chamar({ acao: 'fotos', conversas: [uuid(1)] })).status).toBe(403);
  });
});
