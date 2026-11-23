// As fotos e os vídeos dos produtos pela ponte: o arquivo novo (data URL) sobe direto para o armazenamento antes da
// chamada do repositório (POST /api/envios com o token + PUT no endereço assinado, sem o token) e os endereços
// /api/midia/... da resposta passam a ser os da loja (o servidor acha a loja pelo caminho, sem token). A imagem da
// embalagem e o comprovante são protegidos: vêm pela ponte, com o token, como blob.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';

const estado = vi.hoisted(() => ({ token: 'token-da-sessao' as string | null }));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: { auth: { getSession: async () => ({ data: { session: estado.token ? { access_token: estado.token } : null } }) } },
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));

/** Os módulos de novo a cada teste: a loja lembrada da entrada começa vazia. */
async function carregar() {
  vi.resetModules();
  const api = await import('@/encomendas/dados/api');
  const midias = await import('@/encomendas/dados/midias');
  const repositorio = await import('@/encomendas/dados/repositorio');
  return { ...api, ...midias, ...repositorio };
}

const json = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status });
const fetchFalso = vi.fn();
let endereco = 'menu.festasalva.com.br/festa-salva';
let respostaDoRepositorio: unknown = { resultado: null };
let respostaDoPut: () => Promise<Response> = async () => new Response(null, { status: 200 });
let destinoDoEnvio: unknown = { referencia: 'envio:id-1', metodo: 'PUT', url: 'https://armazenamento.exemplo/assinado?t=1', cabecalhos: { 'Content-Type': 'image/png', 'x-upsert': 'false' } };

const chamadasA = (caminho: string) => fetchFalso.mock.calls.filter(([url]) => String(url).endsWith(caminho));
const falhou = async (p: Promise<unknown>) => (await p.then(() => null, (e: unknown) => e)) as Error & { status?: number };

beforeEach(() => {
  estado.token = 'token-da-sessao';
  endereco = 'menu.festasalva.com.br/festa-salva';
  respostaDoRepositorio = { resultado: null };
  respostaDoPut = async () => new Response(null, { status: 200 });
  destinoDoEnvio = { referencia: 'envio:id-1', metodo: 'PUT', url: 'https://armazenamento.exemplo/assinado?t=1', cabecalhos: { 'Content-Type': 'image/png', 'x-upsert': 'false' } };
  fetchFalso.mockReset();
  fetchFalso.mockImplementation(async (url: string, init: RequestInit = {}) => {
    if (url.endsWith('/api/regramais/entrada')) return json({ loja: { id: 'l1', nome: 'Festa Salva', endereco }, papel: 'adm', plataforma: false });
    if (url.endsWith('/api/envios') && init.method === 'POST') return json(destinoDoEnvio);
    if (init.method === 'PUT') return respostaDoPut();
    if (url.endsWith('/api/repositorio')) return json(respostaDoRepositorio);
    if (url.includes('/api/midia/')) return new Response(new Blob(['bytes'], { type: 'image/png' }), { status: 200 });
    return json({ erro: 'não esperado' }, 500);
  });
  vi.stubGlobal('fetch', fetchFalso);
});
afterEach(() => vi.unstubAllGlobals());

describe('caminhoDaLojaDe', () => {
  it('é o que vem depois da primeira barra, com ou sem o protocolo', async () => {
    const { caminhoDaLojaDe } = await carregar();
    expect(caminhoDaLojaDe('menu.festasalva.com.br/festa-salva')).toBe('festa-salva');
    expect(caminhoDaLojaDe('https://menu.festasalva.com.br/festa-salva')).toBe('festa-salva');
    expect(caminhoDaLojaDe('http://localhost:3000/festa-salva/')).toBe('festa-salva');
    expect(caminhoDaLojaDe('https://menu.festasalva.com.br/')).toBe('');
    expect(caminhoDaLojaDe('menu.festasalva.com.br')).toBe('');
  });
});

describe('enderecoDaMidia', () => {
  it('depois da entrada: o endereço completo da loja', async () => {
    const m = await carregar();
    await m.buscarEntrada();
    expect(m.enderecoDaMidia('/api/midia/abc')).toBe(`${m.ENDERECO_DAS_ENCOMENDAS}/festa-salva/api/midia/abc`);
    expect(m.ENDERECO_DAS_ENCOMENDAS).toBe('https://menu.festasalva.com.br');
  });

  it('a entrada com o protocolo dá o mesmo endereço', async () => {
    endereco = 'https://menu.festasalva.com.br/festa-salva';
    const m = await carregar();
    await m.buscarEntrada();
    expect(m.enderecoDaMidia('/api/midia/abc')).toBe('https://menu.festasalva.com.br/festa-salva/api/midia/abc');
  });

  it('antes da entrada (ou depois de uma recusa) o caminho fica como veio: nunca o endereço de outra loja', async () => {
    const m = await carregar();
    expect(m.enderecoDaMidia('/api/midia/abc')).toBe('/api/midia/abc');
    await m.buscarEntrada();
    fetchFalso.mockImplementationOnce(async () => json({ erro: 'Sem vínculo.', motivo: 'sem-vinculo' }, 404));
    await m.buscarEntrada().catch(() => undefined);
    expect(m.enderecoDaMidia('/api/midia/abc')).toBe('/api/midia/abc');
  });
});

describe('chamarRepositorio: os arquivos novos sobem antes', () => {
  const FOTO = 'data:image/png;base64,AAAA'; // 3 bytes

  it('a data URL dentro de um objeto aninhado vira envio:<id>; o PUT vai sem o token', async () => {
    const m = await carregar();
    await m.chamarRepositorio('produtos', 'salvar', { id: 'p1', fotos: [{ id: 'f1', conteudo: FOTO }], nome: 'Torta' });
    const [[, envio]] = chamadasA('/api/envios');
    expect(envio.method).toBe('POST');
    expect(JSON.parse(envio.body)).toEqual({ tipo: 'image/png', tamanho: 3 });
    expect(envio.headers.Authorization).toBe('Bearer token-da-sessao');
    const put = fetchFalso.mock.calls.find(([, init]) => init?.method === 'PUT')!;
    expect(put[0]).toBe('https://armazenamento.exemplo/assinado?t=1');
    expect(put[1].headers).toEqual({ 'Content-Type': 'image/png', 'x-upsert': 'false' });
    expect(put[1].headers).not.toHaveProperty('Authorization');
    expect(put[1].credentials).toBe('omit');
    expect(Array.from(put[1].body as Uint8Array)).toEqual([0, 0, 0]);
    const [[, repo]] = chamadasA('/api/repositorio');
    expect(JSON.parse(repo.body).args).toEqual([{ id: 'p1', fotos: [{ id: 'f1', conteudo: 'envio:id-1' }], nome: 'Torta' }]);
  });

  it('o PUT que falha: MENSAGEM_ENVIO_FALHOU e o repositório nem é chamado', async () => {
    const m = await carregar();
    respostaDoPut = async () => new Response('não', { status: 403 });
    const erro = await falhou(m.chamarRepositorio('produtos', 'salvar', { fotos: [{ conteudo: FOTO }] }));
    expect(erro).toBeInstanceOf(m.ErroDasEncomendas);
    expect(erro.message).toBe(m.MENSAGEM_ENVIO_FALHOU);
    expect(m.MENSAGEM_ENVIO_FALHOU).toBe('Não foi possível enviar o arquivo. Tente novamente.');
    expect(chamadasA('/api/repositorio')).toHaveLength(0);
  });

  it('a rede fora do ar no PUT, ou o servidor sem endereço: a mesma mensagem, nada gravado', async () => {
    const m = await carregar();
    respostaDoPut = async () => { throw new TypeError('Failed to fetch'); };
    expect((await falhou(m.chamarRepositorio('embalagens', 'salvar', { imagem: FOTO }))).message).toBe(m.MENSAGEM_ENVIO_FALHOU);
    destinoDoEnvio = { metodo: 'PUT' };
    expect((await falhou(m.chamarRepositorio('embalagens', 'salvar', { imagem: FOTO }))).message).toBe(m.MENSAGEM_ENVIO_FALHOU);
    expect(chamadasA('/api/repositorio')).toHaveLength(0);
  });

  it('a recusa do envio (tipo ou tamanho) traz o texto do servidor', async () => {
    const m = await carregar();
    destinoDoEnvio = undefined;
    fetchFalso.mockImplementationOnce(async () => json({ erro: 'Arquivo grande demais.', acesso: true }, 400));
    const erro = await falhou(m.chamarRepositorio('produtos', 'salvar', { fotos: [{ conteudo: FOTO }] }));
    expect(erro.message).toBe('Arquivo grande demais.');
    expect(chamadasA('/api/repositorio')).toHaveLength(0);
  });

  it('sem o armazenamento (servidor local): o PUT vai à própria API, pela ponte, com o token', async () => {
    const m = await carregar();
    const id = '0f0f0f0f-0f0f-0f0f-0f0f-0f0f0f0f0f0f';
    destinoDoEnvio = { referencia: `envio:${id}`, metodo: 'PUT', url: `/api/envios/${id}`, cabecalhos: { 'Content-Type': 'image/png' } };
    respostaDoPut = async () => new Response(null, { status: 204 });
    await m.chamarRepositorio('produtos', 'salvar', { fotos: [{ conteudo: FOTO }] });
    const put = fetchFalso.mock.calls.find(([, init]) => init?.method === 'PUT')!;
    expect(put[0]).toBe(`${m.ENDERECO_DAS_ENCOMENDAS}/api/envios/${id}`);
    expect(put[1].headers).toEqual({ 'Content-Type': 'image/png', Authorization: 'Bearer token-da-sessao' });
    expect(JSON.parse(chamadasA('/api/repositorio')[0][1].body).args).toEqual([{ fotos: [{ conteudo: `envio:${id}` }] }]);
  });

  it('o texto comum e os outros argumentos não sobem nada', async () => {
    const m = await carregar();
    await m.chamarRepositorio('produtos', 'salvar', { nome: 'data: não é arquivo', n: 2, ok: true, nada: null });
    expect(chamadasA('/api/envios')).toHaveLength(0);
  });
});

describe('chamarRepositorio: os endereços das mídias na resposta', () => {
  const RESPOSTA = {
    resultado: [
      {
        id: 'p1',
        fotos: [{ id: 'abc', url: '/api/midia/abc' }],
        embalagem: { imagem: '/api/midia/embalagem/x' },
        comprovante: '/api/midia/comprovante/pd1',
        outro: '/api/outra-coisa',
      },
    ],
  };

  it('/api/midia/abc vira o endereço completo da loja; a embalagem e o comprovante não mudam', async () => {
    const m = await carregar();
    await m.buscarEntrada();
    respostaDoRepositorio = RESPOSTA;
    const r = await m.chamarRepositorio<{ fotos: { url: string }[]; embalagem: { imagem: string }; comprovante: string; outro: string }[]>('produtos', 'listar');
    expect(r[0].fotos[0].url).toBe('https://menu.festasalva.com.br/festa-salva/api/midia/abc');
    expect(r[0].embalagem.imagem).toBe('/api/midia/embalagem/x');
    expect(r[0].comprovante).toBe('/api/midia/comprovante/pd1');
    expect(r[0].outro).toBe('/api/outra-coisa');
  });

  it('a resposta com mídia antes da entrada: lê a entrada primeiro e só então reescreve', async () => {
    const m = await carregar();
    respostaDoRepositorio = RESPOSTA;
    const r = await m.chamarRepositorio<{ fotos: { url: string }[] }[]>('produtos', 'listar');
    expect(chamadasA('/api/regramais/entrada')).toHaveLength(1);
    expect(r[0].fotos[0].url).toBe('https://menu.festasalva.com.br/festa-salva/api/midia/abc');
  });

  it('a resposta sem mídia não pede a entrada', async () => {
    const m = await carregar();
    respostaDoRepositorio = { resultado: [{ id: 'p1', nome: 'Torta' }] };
    expect(await m.chamarRepositorio('produtos', 'listar')).toEqual([{ id: 'p1', nome: 'Torta' }]);
    expect(chamadasA('/api/regramais/entrada')).toHaveLength(0);
  });
});

describe('useImagemProtegida', () => {
  let criados: Blob[];
  let liberados: string[];
  beforeEach(() => {
    criados = [];
    liberados = [];
    vi.stubGlobal('URL', Object.assign(URL, {
      createObjectURL: (b: Blob) => { criados.push(b); return `blob:regramais/${criados.length}`; },
      revokeObjectURL: (u: string) => void liberados.push(u),
    }));
  });

  it('busca com o token pela ponte, devolve um blob: e o libera ao desmontar', async () => {
    const m = await carregar();
    const { result, unmount } = renderHook(() => m.useImagemProtegida('/api/midia/embalagem/x'));
    await waitFor(() => expect(result.current).toBe('blob:regramais/1'));
    const [[url, init]] = chamadasA('/api/midia/embalagem/x');
    expect(url).toBe(`${m.ENDERECO_DAS_ENCOMENDAS}/api/midia/embalagem/x`);
    expect(init.headers.Authorization).toBe('Bearer token-da-sessao');
    expect(init.credentials).toBe('omit');
    unmount();
    expect(liberados).toEqual(['blob:regramais/1']);
  });

  it('sem caminho, nada; a imagem recém-escolhida (data URL) aparece como está, sem buscar', async () => {
    const m = await carregar();
    expect(renderHook(() => m.useImagemProtegida(undefined)).result.current).toBeUndefined();
    expect(renderHook(() => m.useImagemProtegida('data:image/png;base64,AAAA')).result.current).toBe('data:image/png;base64,AAAA');
    expect(fetchFalso).not.toHaveBeenCalled();
  });

  it('a recusa do servidor (quem não é da loja) não mostra imagem', async () => {
    const m = await carregar();
    fetchFalso.mockImplementation(async () => json({ erro: 'Sem permissão.' }, 403));
    const { result } = renderHook(() => m.useImagemProtegida('/api/midia/embalagem/x'));
    await waitFor(() => expect(fetchFalso).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 10));
    expect(result.current).toBeUndefined();
    expect(criados).toHaveLength(0);
  });
});
