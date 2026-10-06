// A Edge Function guru-ofertas, rodando aqui dentro (05/10/2026).
//
// Ela faz as ofertas do Guru e do Kirvano aparecerem na aba Ofertas ANTES da
// primeira venda. O que este teste guarda:
//   1. a porta: o agendador entra só pelo segredo do Vault (conferido pelo
//      banco), o botão só com o JWT de um admin;
//   2. a varredura do Guru: paginação de produtos e ofertas, ritmo de no máximo
//      um pedido a cada 250 ms, 429 com Retry-After, um prazo final que nenhum
//      pedido atravessa, e o lote que NUNCA leva grupo nem vencimento;
//   3. o 403 ou 404 nas ofertas de um produto derruba só aquele produto; só o
//      401 (ou a lista de produtos recusada) é token morto;
//   4. a leitura do link do Kirvano: o JSON do checkout, a página pública como
//      plano B e o dono escolhendo o produto quando as duas falham.
//
// Mesmo jeito de buscar-vendas.test.tsx: o arquivo transpilado, sem os imports
// `jsr:`, com `Deno`, `createClient`, `fetch` e `AbortSignal` de mentira. O
// tempo é um relógio de mentira que anda de evento em evento: as esperas não
// demoram de verdade e cada pedido fica anotado com a hora em que saiu.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';

type Linha = Record<string, unknown>;

// ── O relógio de mentira ──────────────────────────────────────────────────
//
// Uma fila de despertadores. A cada volta do laço de eventos (setTimeout 0 de
// verdade, quando todas as promessas já andaram) acorda o mais cedo e põe o
// relógio na hora dele. Com três trabalhadores esperando ao mesmo tempo, o
// tempo anda até o primeiro que acorda, e não a soma das esperas.

const INICIO = Date.UTC(2026, 9, 5, 15, 0, 0);

function relogioFalso(inicio = INICIO) {
  let t = inicio;
  let seq = 0;
  let agendado = false;
  const fila: Array<{ quando: number; seq: number; pronto: () => void }> = [];
  const esperas: number[] = [];
  const andar = () => {
    agendado = false;
    if (!fila.length) return;
    fila.sort((a, b) => a.quando - b.quando || a.seq - b.seq);
    const proximo = fila.shift()!;
    t = Math.max(t, proximo.quando);
    proximo.pronto();
    if (fila.length) agendar();
  };
  const agendar = () => {
    if (agendado) return;
    agendado = true;
    setTimeout(andar, 0);
  };
  return {
    agora: () => t,
    esperar: (ms: number) => {
      esperas.push(ms);
      return new Promise<void>((pronto) => {
        fila.push({ quando: t + Math.max(0, ms), seq: seq++, pronto });
        agendar();
      });
    },
    esperas,
  };
}
type Relogio = ReturnType<typeof relogioFalso>;

// ── A rede de mentira ─────────────────────────────────────────────────────

type RespostaFalsa =
  | 'rede'
  | { status: number; corpo?: unknown; texto?: string; headers?: Record<string, string>; demoraMs?: number };
type Rota = (u: URL, n: number) => RespostaFalsa | undefined;

interface PedidoFeito { url: string; host: string; caminho: string; em: number; timeoutMs: number | null; headers: Record<string, string> }

function redeFalsa(rel: Relogio, rota: Rota) {
  const pedidos: PedidoFeito[] = [];
  const vezes = new Map<string, number>();
  const fetchFalso = async (url: unknown, init?: { headers?: Record<string, string>; signal?: { timeoutMs?: number } }) => {
    const u = new URL(String(url));
    const chave = u.host + u.pathname + u.search;
    const n = (vezes.get(chave) ?? 0) + 1;
    vezes.set(chave, n);
    pedidos.push({
      url: u.toString(), host: u.host, caminho: u.pathname + u.search, em: rel.agora(),
      timeoutMs: init?.signal?.timeoutMs ?? null, headers: init?.headers ?? {},
    });
    const r = rota(u, n) ?? { status: 404, corpo: { message: 'rota sem resposta no teste' } };
    if (r === 'rede') throw new TypeError('falha de rede');
    const limite = init?.signal?.timeoutMs ?? Infinity;
    if (r.demoraMs) {
      // O AbortSignal.timeout de verdade cortaria aqui.
      if (r.demoraMs > limite) {
        await rel.esperar(limite);
        throw new DOMException('O tempo do pedido acabou.', 'TimeoutError');
      }
      await rel.esperar(r.demoraMs);
    }
    const textoDoCorpo = r.texto ?? JSON.stringify(r.corpo ?? {});
    return {
      ok: r.status >= 200 && r.status < 300,
      status: r.status,
      headers: new Headers(r.headers ?? {}),
      json: async () => JSON.parse(textoDoCorpo),
      text: async () => textoDoCorpo,
    };
  };
  return { fetch: fetchFalso, pedidos };
}

// ── O banco de mentira ────────────────────────────────────────────────────

interface Chamada { op: string; alvo: string; args: unknown[]; filtros: unknown[][] }
interface OpcoesDoBanco {
  /** O valor no Vault. null = sem segredo; 'quebrado' = a RPC falha. */
  cofre?: string | null;
  comecar?: { data?: unknown; error?: { code?: string; message: string } };
  sincronizar?: (params: Linha) => { data?: unknown; error?: { code?: string; message: string } };
  admins?: string[];
  vendas?: Array<{ oferta_id: string; origem: string }>;
  cadastradas?: string[];
}

const USUARIOS: Record<string, string> = { 'jwt-admin': 'u-admin', 'jwt-comum': 'u-comum' };
const TOKEN_DA_TRAVA = '11111111-2222-4333-8444-555555555555';
const GRAVADO_PADRAO = {
  produtos_novos: 1, ofertas_inseridas: 2, ofertas_atualizadas: 3, ofertas_novas: 2, ofertas_desativadas: 0,
  ofertas_ignoradas: 1, produtos_ignorados: 0, leitura_completa: true,
  novas: [
    { oferta_id: 'aaaaaaaa-0000-4000-8000-000000000001', nome: 'Oferta nova', produto_nome: 'Curso novo' },
    { oferta_id: 'aaaaaaaa-0000-4000-8000-000000000002', nome: null, produto_nome: 'Curso novo' },
  ],
};

function bancoFalso(op: OpcoesDoBanco = {}) {
  const chamadas: Chamada[] = [];
  const cofre = op.cofre === undefined ? 'segredo-do-cofre' : op.cofre;
  const vendas = op.vendas ?? [];
  const filtrar = <T extends Linha>(linhas: T[], filtros: unknown[][]) => {
    let r = linhas;
    let limite: number | null = null;
    let faixa: [number, number] | null = null;
    for (const f of filtros) {
      if (f[0] === 'eq') r = r.filter((l) => l[f[1] as string] === f[2]);
      else if (f[0] === 'in') r = r.filter((l) => (f[2] as unknown[]).includes(l[f[1] as string]));
      else if (f[0] === 'not') r = r.filter((l) => l[f[1] as string] != null);
      else if (f[0] === 'limit') limite = f[1] as number;
      else if (f[0] === 'range') faixa = [f[1] as number, f[2] as number];
    }
    if (faixa) r = r.slice(faixa[0], faixa[1] + 1);
    if (limite !== null) r = r.slice(0, limite);
    return r;
  };
  const responder = (ch: Chamada): Linha => {
    const params = (ch.args[0] ?? {}) as Linha;
    if (ch.op === 'rpc') {
      switch (ch.alvo) {
        case 'guru_ofertas_segredo_confere':
          if (cofre === 'quebrado') return { error: { message: 'falhou' } };
          if (cofre === null) return { data: 'sem_segredo' };
          return { data: params.p_segredo === cofre ? 'ok' : 'diferente' };
        case 'guru_ofertas_sinc_comecar': return op.comecar ?? { data: TOKEN_DA_TRAVA };
        case 'guru_ofertas_sincronizar': return op.sincronizar ? op.sincronizar(params) : { data: GRAVADO_PADRAO };
        default: return { data: null };
      }
    }
    switch (ch.alvo) {
      case 'user_roles': {
        const uid = ch.filtros.find((f) => f[0] === 'eq' && f[1] === 'user_id')?.[2];
        return { data: (op.admins ?? ['u-admin']).includes(String(uid)) ? [{ role: 'admin' }] : [] };
      }
      case 'guru_vendas': return { data: filtrar(vendas, ch.filtros) };
      case 'guru_ofertas': return { data: filtrar((op.cadastradas ?? []).map((id) => ({ oferta_id: id })), ch.filtros) };
      default: return { data: [] };
    }
  };
  const resolver = (ch: Chamada) => {
    chamadas.push(ch);
    return Promise.resolve({ data: null, error: null, ...responder(ch) });
  };
  const consulta = (alvo: string) => {
    const ch: Chamada = { op: 'select', alvo, args: [], filtros: [] };
    const q: Record<string, unknown> = {};
    const anota = (nome: string) => (...args: unknown[]) => { ch.filtros.push([nome, ...args]); return q; };
    Object.assign(q, {
      select: (...args: unknown[]) => { ch.args = args; return q; },
      eq: anota('eq'), in: anota('in'), not: anota('not'), limit: anota('limit'),
      order: anota('order'), range: anota('range'),
      then: (ok: (v: unknown) => unknown, falha: (e: unknown) => unknown) => resolver(ch).then(ok, falha),
    });
    return q;
  };
  const admin = {
    schema: () => ({
      from: consulta,
      rpc: (alvo: string, params: unknown) => {
        const ch: Chamada = { op: 'rpc', alvo, args: [params], filtros: [] };
        if (alvo === 'guru_ofertas_sincronizar' && op.sincronizar) {
          // Deixa a RPC lançar de verdade (o caso da exceção depois da trava).
          chamadas.push(ch);
          try {
            return Promise.resolve({ data: null, error: null, ...op.sincronizar(params as Linha) });
          } catch (e) {
            return Promise.reject(e);
          }
        }
        return resolver(ch);
      },
    }),
    auth: {
      getUser: async (jwt: string) => {
        chamadas.push({ op: 'auth', alvo: 'getUser', args: [jwt], filtros: [] });
        const id = USUARIOS[jwt];
        return id ? { data: { user: { id } }, error: null } : { data: { user: null }, error: { message: 'jwt inválido' } };
      },
    },
  };
  const rpcs = () => chamadas.filter((c) => c.op === 'rpc');
  const rpc = (nome: string) => chamadas.filter((c) => c.op === 'rpc' && c.alvo === nome).map((c) => c.args[0] as Linha);
  return { admin, chamadas, rpcs, rpc };
}

// ── A função carregada ────────────────────────────────────────────────────

interface Varredura {
  produtos: Linha[]; ofertas: Linha[]; completos: string[];
  produtos_com_falha: number; produtos_sem_tempo: number; produtos_recusados: number;
  ofertas_fora_do_formato: number; chamadas: number; listagem_completa: boolean; completa: boolean;
  erro: null | { codigo: string; mensagem: string };
}
interface Funcao {
  relogio: { agora: () => number; esperar: (ms: number) => Promise<void> };
  INTERVALO_MS: number; PARALELAS: number; ORCAMENTO_MS: number; PRAZO_FINAL_MS: number; RESERVA_MINIMA: number;
  uuidDoLink: (link: unknown) => string | null;
  uuidsDoLink: (link: unknown) => string[];
  produtoDaApi: (p: Linha) => { produto_id: string; nome: string } | null;
  ofertaDaApi: (o: Linha, produtoId: string) => Linha | null;
  ordenarProdutos: (lista: Linha[]) => Linha[];
  varrerGuru: (token: string, prazo: number, prazoFinal: number) => Promise<Varredura>;
  lerKirvano: (uuid: string, prazo?: number) => Promise<Linha>;
  lerEstadoDaPagina: (pagina: string) => Linha | null;
  porta: (req: Request) => Promise<Response>;
}

const ENV_PADRAO: Record<string, string> = {
  SUPABASE_URL: 'https://banco.teste', SUPABASE_SERVICE_ROLE_KEY: 'chave-de-teste',
  GURU_API_TOKEN: 'token-do-guru', GURU_API_BASE: 'https://guru.teste/api/v2',
  KIRVANO_OFERTA_API: 'https://kirvano-api.teste/production/offer/v2/',
};

let jsDaFuncao = '';
beforeAll(() => {
  const fonte = readFileSync(join(process.cwd(), 'supabase/functions/guru-ofertas/index.ts'), 'utf8')
    .replace(/\r\n/g, '\n')
    .replace(/^import .*$/gm, '');
  jsDaFuncao = ts.transpileModule(fonte, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
  }).outputText.replace(/^export \{\};?\s*$/m, '');
});

// Os logs da função (resumo de cada rodada e erros esperados) não poluem a saída.
let logs: Array<ReturnType<typeof vi.spyOn>> = [];
beforeAll(() => {
  logs = [vi.spyOn(console, 'log').mockImplementation(() => {}), vi.spyOn(console, 'error').mockImplementation(() => {})];
});
afterAll(() => { for (const l of logs) l.mockRestore(); });

function montar(op: { banco?: ReturnType<typeof bancoFalso>; rota?: Rota; env?: Record<string, string | undefined> } = {}) {
  const banco = op.banco ?? bancoFalso();
  const rel = relogioFalso();
  const rede = redeFalsa(rel, op.rota ?? (() => undefined));
  const env = { ...ENV_PADRAO, ...op.env };
  let porta: Funcao['porta'] | null = null;
  const deno = { env: { get: (nome: string) => env[nome] }, serve: (h: Funcao['porta']) => { porta = h; } };
  const fabrica = new Function('Deno', 'createClient', 'fetch', 'AbortSignal', `${jsDaFuncao}
return { relogio, INTERVALO_MS, PARALELAS, ORCAMENTO_MS, PRAZO_FINAL_MS, RESERVA_MINIMA, uuidDoLink, uuidsDoLink,
  produtoDaApi, ofertaDaApi, ordenarProdutos, varrerGuru, lerKirvano, lerEstadoDaPagina };`);
  const f = fabrica(deno, () => banco.admin, rede.fetch, { timeout: (ms: number) => ({ timeoutMs: ms }) }) as Funcao;
  if (!porta) throw new Error('a função não registrou a porta');
  f.relogio.agora = rel.agora;
  f.relogio.esperar = rel.esperar;
  return { f: { ...f, porta: porta as Funcao['porta'] }, banco, rel, rede };
}

const pedir = (f: Funcao, corpo: unknown, headers: Record<string, string> = { Authorization: 'Bearer jwt-admin' }) =>
  f.porta(new Request('https://funcoes.teste/functions/v1/guru-ofertas', {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(corpo),
  }));
const AGENDADOR = { 'x-ofertas-secret': 'segredo-do-cofre' };

// ── A API do Guru de mentira ──────────────────────────────────────────────

// Ofertas com prefixo bbbbbbbb, produtos com aaaaaaaa.
const uuid = (n: number, prefixo = 'bbbbbbbb') => `${prefixo}-0000-4000-8000-${String(n).padStart(12, '0')}`;
const idDoProduto = (n: number) => uuid(n, 'aaaaaaaa');
const produto = (n: number, extra: Linha = {}): Linha => ({ id: idDoProduto(n), name: `Produto ${n}`, ...extra });
const oferta = (n: number, extra: Linha = {}): Linha => ({
  id: uuid(n), name: `Oferta ${n}`, value: 100 + n, currency: 'BRL', is_active: 1,
  checkout_url: `https://pay.guru.teste/${n}`, created_at: 1759000000 + n, updated_at: 1759000000 + n, ...extra,
});

/**
 * `produtos`: as páginas da listagem. `ofertas`: as páginas de cada produto
 * (produto ausente responde 404). `extra` responde antes, por URL e vez.
 */
function apiGuru(produtos: Linha[][], ofertas: Record<string, Linha[][]>, extra?: Rota): Rota {
  const pagina = (paginas: Linha[][], u: URL) => {
    const c = u.searchParams.get('cursor');
    const i = c ? Number(c.replace('c', '')) : 0;
    return { status: 200, corpo: { data: paginas[i] ?? [], next_cursor: i + 1 < paginas.length ? `c${i + 1}` : null } };
  };
  return (u, n) => {
    const e = extra?.(u, n);
    if (e) return e;
    if (u.host !== 'guru.teste') return undefined;
    if (u.pathname === '/api/v2/products') return pagina(produtos, u);
    const m = /^\/api\/v2\/products\/([^/]+)\/offers$/.exec(u.pathname);
    if (m && ofertas[decodeURIComponent(m[1])]) return pagina(ofertas[decodeURIComponent(m[1])], u);
    return { status: 404, corpo: { message: 'Not found' } };
  };
}
const ehOfertasDe = (u: URL, n: number) => u.pathname === `/api/v2/products/${idDoProduto(n)}/offers`;

// Vários produtos de uma página só, cada um com uma oferta.
function catalogoSimples(qtd: number) {
  const produtos = Array.from({ length: qtd }, (_, i) => produto(i + 1, { created_at: 1759000000 - i }));
  const ofertas = Object.fromEntries(produtos.map((p, i) => [p.id as string, [[oferta(i + 1)]]]));
  return { produtos: [produtos], ofertas };
}

const FOLGA = { timeout: 30_000 };

// ═════════════════════════════════════════════════════════════════════════
describe('guru-ofertas: a porta', FOLGA, () => {
  it('OPTIONS responde com o CORS do cabeçalho do agendador; GET é recusado', async () => {
    const { f } = montar();
    const op = await f.porta(new Request('https://funcoes.teste/x', { method: 'OPTIONS' }));
    expect(await op.text()).toBe('ok');
    expect(op.headers.get('Access-Control-Allow-Headers')).toContain('x-ofertas-secret');
    const get = await f.porta(new Request('https://funcoes.teste/x', { method: 'GET' }));
    expect(get.status).toBe(405);
    expect(await get.json()).toEqual({ erro: 'Método não suportado.' });
  });

  it('sem cabeçalho e sem JWT: 401 sem perguntar nada ao banco', async () => {
    const { f, banco } = montar();
    const r = await pedir(f, { modo: 'sincronizar' }, {});
    expect(r.status).toBe(401);
    expect(await r.json()).toEqual({ erro: 'Não autorizado.' });
    expect(banco.chamadas).toHaveLength(0);
  });

  it('segredo diferente do Vault: 401; cabeçalho vazio também passa pelo banco e é recusado', async () => {
    const { f, banco } = montar();
    expect((await pedir(f, {}, { 'x-ofertas-secret': 'chute' })).status).toBe(401);
    expect((await pedir(f, {}, { 'x-ofertas-secret': '' })).status).toBe(401);
    expect(banco.rpc('guru_ofertas_segredo_confere')).toEqual([{ p_segredo: 'chute' }, { p_segredo: '' }]);
    expect(banco.rpc('guru_ofertas_sinc_comecar')).toHaveLength(0);
  });

  it('sem segredo no Vault: 503 com a frase do cofre; RPC quebrada: 503 com a frase da conferência', async () => {
    let m = montar({ banco: bancoFalso({ cofre: null }) });
    let r = await pedir(m.f, {}, AGENDADOR);
    expect(r.status).toBe(503);
    expect(await r.json()).toEqual({ erro: 'O segredo do agendador não está no cofre do banco.' });
    m = montar({ banco: bancoFalso({ cofre: 'quebrado' }) });
    r = await pedir(m.f, {}, AGENDADOR);
    expect(r.status).toBe(503);
    expect(await r.json()).toEqual({ erro: 'Não foi possível conferir o segredo do agendador.' });
  });

  it('o cabeçalho manda: com segredo errado, nem o JWT de admin junto abre a porta', async () => {
    const { f, banco } = montar();
    const r = await pedir(f, {}, { 'x-ofertas-secret': 'chute', Authorization: 'Bearer jwt-admin' });
    expect(r.status).toBe(401);
    expect(banco.chamadas.some((c) => c.alvo === 'getUser')).toBe(false);
  });

  it('o agendador só sincroniza: a leitura do Kirvano pede o login de um admin', async () => {
    const { f, rede } = montar();
    const r = await pedir(f, { modo: 'kirvano_ler', link: 'https://pay.kirvano.com/15e703d1-e5f3-4a26-bdc9-7370105d46c8' }, AGENDADOR);
    expect(r.status).toBe(403);
    expect(await r.json()).toEqual({ erro: 'Este modo só aceita o login de um administrador.' });
    expect(rede.pedidos).toHaveLength(0);
  });

  it('o ensaio entra pelo segredo do agendador (o roteiro roda pelo SQL Editor) e não grava nem pega a trava', async () => {
    const cat = catalogoSimples(2);
    const banco = bancoFalso({ vendas: [{ oferta_id: uuid(1), origem: 'guru' }] });
    const { f } = montar({ banco, rota: apiGuru(cat.produtos, cat.ofertas) });
    const r = await pedir(f, { modo: 'sincronizar', ensaio: true, origem: 'agendador' }, AGENDADOR);
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ ok: true, ensaio: true, ofertas_que_casam_com_vendas: 1, gravaria: true });
    expect(banco.rpcs().map((c) => c.alvo)).toEqual(['guru_ofertas_segredo_confere']);
  });

  it('JWT de quem não é admin e JWT inválido: 401', async () => {
    const { f, banco } = montar();
    expect((await pedir(f, {}, { Authorization: 'Bearer jwt-comum' })).status).toBe(401);
    expect((await pedir(f, {}, { Authorization: 'Bearer jwt-falso' })).status).toBe(401);
    expect(banco.rpc('guru_ofertas_sinc_comecar')).toHaveLength(0);
  });

  it('modo desconhecido: 400 com a lista dos modos', async () => {
    const { f } = montar();
    const r = await pedir(f, { modo: 'apagar' });
    expect(r.status).toBe(400);
    expect(await r.json()).toEqual({ erro: 'Modo desconhecido.', modos: ['sincronizar', 'kirvano_ler'] });
  });

  it('segredo certo sincroniza como agendador; admin sem modo sincroniza como admin', async () => {
    const cat = catalogoSimples(1);
    let m = montar({ rota: apiGuru(cat.produtos, cat.ofertas) });
    expect((await (await pedir(m.f, { modo: 'sincronizar', origem: 'agendador' }, AGENDADOR)).json()).ok).toBe(true);
    expect(m.banco.rpc('guru_ofertas_sinc_comecar')).toEqual([{ p_origem: 'agendador' }]);
    m = montar({ rota: apiGuru(cat.produtos, cat.ofertas) });
    expect((await (await pedir(m.f, {})).json()).ok).toBe(true);
    expect(m.banco.rpc('guru_ofertas_sinc_comecar')).toEqual([{ p_origem: 'admin' }]);
    expect(m.banco.rpc('guru_ofertas_sinc_terminar')[0].p_origem).toBe('admin');
  });
});

// ═════════════════════════════════════════════════════════════════════════
describe('guru-ofertas: sincronizar', FOLGA, () => {
  // Produto 1: duas páginas de ofertas. Produto 2: o mais recente, com uma
  // oferta de id fora do formato. Produto 3: id que não é uuid. Produto 4: na
  // segunda página da listagem, sem oferta.
  const P1 = produto(1, { created_at: 1720000000, updated_at: 1720000000 });
  const P2 = produto(2, { created_at: 1730000000 });
  const P3 = { id: 'produto-sem-uuid', name: 'Produto velho' };
  const P4 = produto(4);
  const O1 = oferta(1, { created_at: 1720012772, updated_at: 1759600000, value: '197', currency: 'brl' });
  const O2 = oferta(2, { is_active: 0, currency: 'USD', checkout_url: 'http://inseguro.teste/2' });
  const O3 = oferta(3, { is_active: '1', group_id: 'grupo-que-a-api-nao-manda', data_vencimento: '2027-01-01' });
  const O4 = oferta(4, { id: uuid(4).toUpperCase() });
  const O5 = oferta(5, { is_active: true });
  const API = apiGuru([[P1, P2, P3], [P4]], {
    [idDoProduto(1)]: [[O1, O2], [O3]],
    [idDoProduto(2)]: [[O4, O5]],
    [idDoProduto(4)]: [[]],
  });
  // O1 já vendeu aqui: a trava de ids passa.
  const VENDAS = [{ oferta_id: uuid(1), origem: 'guru' }];

  it('lê as páginas, grava só o que a plataforma informa e devolve os números do banco', async () => {
    const { f, banco, rede } = montar({ banco: bancoFalso({ vendas: VENDAS }), rota: API });
    const r = await pedir(f, { modo: 'sincronizar' });
    expect(r.status).toBe(200);
    const corpo = await r.json();

    // A ordem: trava, gravação, fim.
    expect(banco.rpcs().map((c) => c.alvo)).toEqual(['guru_ofertas_sinc_comecar', 'guru_ofertas_sincronizar', 'guru_ofertas_sinc_terminar']);

    const lote = banco.rpc('guru_ofertas_sincronizar')[0];
    const ofertas = lote.p_ofertas as Linha[];
    // NUNCA grupo, vencimento ou qualquer coisa que dê acesso: só as chaves da plataforma.
    for (const o of ofertas) {
      expect(Object.keys(o).sort()).toEqual(['alterada_em', 'ativa', 'checkout_url', 'criada_em', 'nome', 'oferta_id', 'produto_id', 'valor']);
    }
    expect(JSON.stringify(lote)).not.toMatch(/group_id|data_vencimento|duracao_dias|prioridade|fonte/);
    for (const p of lote.p_produtos as Linha[]) expect(Object.keys(p).sort()).toEqual(['nome', 'produto_id']);

    const porId = new Map(ofertas.map((o) => [o.oferta_id, o]));
    expect(porId.get(uuid(1))).toEqual({
      oferta_id: uuid(1), produto_id: idDoProduto(1), nome: 'Oferta 1', ativa: true,
      criada_em: '2024-07-03T13:19:32.000Z', alterada_em: new Date(1759600000 * 1000).toISOString(),
      valor: 197, checkout_url: 'https://pay.guru.teste/1',
    });
    expect(porId.get(uuid(2))).toMatchObject({ ativa: false, valor: null, checkout_url: null });
    expect(porId.get(uuid(3))).toMatchObject({ ativa: true, produto_id: idDoProduto(1) });
    expect(porId.get(uuid(5))).toMatchObject({ ativa: true, produto_id: idDoProduto(2) });
    // O id em maiúsculas não casaria com a venda: fica fora e é contado.
    expect(porId.has(uuid(4).toUpperCase())).toBe(false);
    expect(ofertas).toHaveLength(4);

    // O produto sem uuid não é consultado nem gravado.
    expect(rede.pedidos.some((p) => p.caminho.includes('produto-sem-uuid'))).toBe(false);
    expect((lote.p_produtos as Linha[]).map((p) => p.produto_id)).toEqual([idDoProduto(2), idDoProduto(1), idDoProduto(4)]);
    // O produto 2 trouxe uma oferta com id fora do formato: fica fora dos
    // completos (o banco não desativa nada nele), sem tirar a varredura de
    // completa (revisão final de 05/10/2026).
    expect([...(lote.p_produtos_completos as string[])].sort()).toEqual([idDoProduto(1), idDoProduto(4)].sort());

    // O mais recente é lido primeiro; a segunda página de produtos e a de ofertas vão com o cursor.
    const caminhos = rede.pedidos.map((p) => p.caminho);
    expect(caminhos[0]).toBe('/api/v2/products');
    expect(caminhos[1]).toBe('/api/v2/products?cursor=c1');
    expect(caminhos[2]).toBe(`/api/v2/products/${idDoProduto(2)}/offers`);
    expect(caminhos).toContain(`/api/v2/products/${idDoProduto(1)}/offers?cursor=c1`);
    expect(rede.pedidos.every((p) => p.headers.Authorization === 'Bearer token-do-guru' && p.headers.Accept === 'application/json')).toBe(true);

    expect(corpo).toMatchObject({
      ok: true, completa: true, parou_pelo_tempo: false,
      produtos_lidos: 3, produtos_completos: 2, produtos_com_falha: 0, produtos_recusados: 0, produtos_sem_tempo: 0,
      produtos_fora_do_formato: 1, ofertas_lidas: 4, ofertas_fora_do_formato: 1, chamadas: 6,
      produtos_novos: 1, ofertas_inseridas: 2, ofertas_atualizadas: 3, ofertas_novas: 2, ofertas_desativadas: 0,
      // O que o banco devolve a mais também vai para a resposta e o resumo.
      ofertas_ignoradas: 1, produtos_ignorados: 0, leitura_completa: true,
      novas: GRAVADO_PADRAO.novas,
    });

    const fim = banco.rpc('guru_ofertas_sinc_terminar')[0];
    expect(fim).toMatchObject({ p_token: TOKEN_DA_TRAVA, p_origem: 'admin', p_completa: true, p_erro: null });
    // O resumo guardado não leva a lista de nomes.
    expect(fim.p_resumo).toMatchObject({ ofertas_novas: 2, ofertas_lidas: 4, ofertas_ignoradas: 1, leitura_completa: true });
    expect(fim.p_resumo).not.toHaveProperty('novas');
  });

  it('a contagem de ofertas novas vem do banco, inclusive zero', async () => {
    const cat = catalogoSimples(2);
    const banco = bancoFalso({
      vendas: [{ oferta_id: uuid(1), origem: 'guru' }],
      sincronizar: () => ({ data: { produtos_novos: 0, ofertas_inseridas: 0, ofertas_atualizadas: 0, ofertas_novas: 0, novas: [], ofertas_desativadas: 0 } }),
    });
    const { f } = montar({ banco, rota: apiGuru(cat.produtos, cat.ofertas) });
    const corpo = await (await pedir(f, {})).json();
    expect(corpo).toMatchObject({ ok: true, ofertas_novas: 0, novas: [] });
  });

  it('os ids da API que não casam com nenhuma venda (com vendas do Guru aqui) não são gravados', async () => {
    const cat = catalogoSimples(3);
    const banco = bancoFalso({ vendas: [{ oferta_id: 'outro-formato-de-id', origem: 'guru' }] });
    const { f } = montar({ banco, rota: apiGuru(cat.produtos, cat.ofertas) });
    const corpo = await (await pedir(f, {})).json();
    expect(corpo).toEqual({ ok: false, codigo: 'erro', erro: 'As ofertas lidas no Guru não casaram com nenhuma venda daqui. Nada foi gravado.' });
    expect(banco.rpc('guru_ofertas_sincronizar')).toHaveLength(0);
    expect(banco.rpc('guru_ofertas_sinc_terminar')[0]).toMatchObject({ p_token: TOKEN_DA_TRAVA, p_erro: corpo.erro });
  });

  it('varredura completa com zero ofertas (o Guru devolvendo listas vazias): nada é gravado', async () => {
    // Revisão final de 05/10/2026: antes a gravação ia com p_ofertas vazio e
    // todos os produtos completos, e o banco desativava todas as ofertas deles.
    const produtos = [produto(1), produto(2)];
    const banco = bancoFalso({ vendas: [{ oferta_id: uuid(1), origem: 'guru' }] });
    const { f } = montar({ banco, rota: apiGuru([produtos], { [idDoProduto(1)]: [[]], [idDoProduto(2)]: [[]] }) });
    const corpo = await (await pedir(f, {})).json();
    expect(corpo).toEqual({ ok: false, codigo: 'erro', erro: 'O Guru não devolveu nenhuma oferta. Nada foi gravado.' });
    expect(banco.rpc('guru_ofertas_sincronizar')).toHaveLength(0);
    expect(banco.rpc('guru_ofertas_sinc_terminar')[0]).toMatchObject({ p_token: TOKEN_DA_TRAVA, p_erro: corpo.erro });
  });

  it('sem nenhuma venda do Guru aqui (sistema novo), grava mesmo sem casar', async () => {
    const cat = catalogoSimples(2);
    const banco = bancoFalso({ vendas: [{ oferta_id: 'kirvano:x', origem: 'kirvano' }] });
    const { f } = montar({ banco, rota: apiGuru(cat.produtos, cat.ofertas) });
    expect((await (await pedir(f, {})).json()).ok).toBe(true);
    expect(banco.rpc('guru_ofertas_sincronizar')).toHaveLength(1);
  });

  it('ensaio: lê tudo, devolve os números e não grava nem pega a trava', async () => {
    const agora = INICIO / 1000;
    const produtos = [produto(1)];
    const ofertas = {
      [idDoProduto(1)]: [[
        oferta(1),
        oferta(2, { created_at: agora - 10 * 86400, updated_at: agora - 10 * 86400 }),
        oferta(3, { created_at: agora - 400 * 86400, updated_at: agora - 400 * 86400, is_active: 0 }),
        oferta(4, { created_at: agora - 400 * 86400, updated_at: agora - 45 * 86400 }),
      ]],
    };
    const banco = bancoFalso({ vendas: [{ oferta_id: uuid(1), origem: 'guru' }, { oferta_id: uuid(1), origem: 'guru' }] });
    const { f } = montar({ banco, rota: apiGuru([produtos], ofertas) });
    const corpo = await (await pedir(f, { modo: 'sincronizar', ensaio: true })).json();
    expect(corpo).toMatchObject({
      ok: true, ensaio: true, completa: true, ofertas_lidas: 4,
      ofertas_ativas: 3, ofertas_inativas: 1,
      ofertas_que_casam_com_vendas: 1, ofertas_sem_venda: 3, sem_venda_ativas: 2,
      // A oferta 4 é antiga mas foi alterada há 45 dias: conta pela alteração.
      sem_venda_por_idade: { ate_30_dias: 1, ate_60_dias: 1, ate_180_dias: 0, ate_365_dias: 0, mais_antigas: 1, sem_data: 0 },
      gravaria: true,
    });
    expect(banco.rpcs()).toHaveLength(0);
  });
});

// ═════════════════════════════════════════════════════════════════════════
describe('guru-ofertas: o ritmo e o 429', FOLGA, () => {
  it('com três trabalhadores, nenhum par de pedidos sai a menos de 250 ms um do outro', async () => {
    const cat = catalogoSimples(9);
    const { f, rede } = montar({ banco: bancoFalso({ vendas: [{ oferta_id: uuid(1), origem: 'guru' }] }), rota: apiGuru(cat.produtos, cat.ofertas) });
    expect(f.PARALELAS).toBe(3);
    expect((await (await pedir(f, {})).json()).ok).toBe(true);
    const horas = rede.pedidos.map((p) => p.em).sort((a, b) => a - b);
    expect(horas).toHaveLength(10);
    for (let i = 1; i < horas.length; i++) expect(horas[i] - horas[i - 1]).toBeGreaterThanOrEqual(f.INTERVALO_MS);
  });

  it('X-RateLimit-Remaining baixo pausa todos até o reset', async () => {
    const cat = catalogoSimples(3);
    const reset = Math.floor((INICIO + 12_000) / 1000);
    const rota = apiGuru(cat.produtos, cat.ofertas, (u) => (u.pathname === '/api/v2/products'
      ? { status: 200, corpo: { data: cat.produtos[0], next_cursor: null }, headers: { 'X-RateLimit-Remaining': '5', 'X-RateLimit-Reset': String(reset) } }
      : undefined));
    const { f, rede } = montar({ banco: bancoFalso({ vendas: [{ oferta_id: uuid(1), origem: 'guru' }] }), rota });
    expect(f.RESERVA_MINIMA).toBe(40);
    await pedir(f, {});
    const ofertas = rede.pedidos.filter((p) => p.caminho.endsWith('/offers'));
    expect(ofertas).toHaveLength(3);
    for (const p of ofertas) expect(p.em).toBeGreaterThanOrEqual(reset * 1000);
  });

  it('a pausa do limite tem teto de 30 s, mesmo com o reset bem depois', async () => {
    const cat = catalogoSimples(1);
    const rota = apiGuru(cat.produtos, cat.ofertas, (u) => (u.pathname === '/api/v2/products'
      ? { status: 200, corpo: { data: cat.produtos[0] }, headers: { 'X-RateLimit-Remaining': '0', 'X-RateLimit-Reset': String(Math.floor(INICIO / 1000) + 600) } }
      : undefined));
    const { f, rede } = montar({ banco: bancoFalso({ vendas: [{ oferta_id: uuid(1), origem: 'guru' }] }), rota });
    await pedir(f, {});
    const p = rede.pedidos.find((x) => x.caminho.endsWith('/offers'))!;
    expect(p.em - INICIO).toBe(30_000);
  });

  it('429 com Retry-After: 2 espera 2 s e repete o MESMO pedido', async () => {
    const cat = catalogoSimples(1);
    const rota = apiGuru(cat.produtos, cat.ofertas, (u, n) => (ehOfertasDe(u, 1) && n === 1
      ? { status: 429, corpo: { message: 'Too Many Attempts.' }, headers: { 'Retry-After': '2' } }
      : undefined));
    const { f, rede, banco } = montar({ banco: bancoFalso({ vendas: [{ oferta_id: uuid(1), origem: 'guru' }] }), rota });
    const corpo = await (await pedir(f, {})).json();
    const repetidos = rede.pedidos.filter((p) => p.caminho === `/api/v2/products/${idDoProduto(1)}/offers`);
    expect(repetidos).toHaveLength(2);
    expect(repetidos[1].em - repetidos[0].em).toBeGreaterThanOrEqual(2000);
    expect(corpo).toMatchObject({ ok: true, completa: true, chamadas: 3 });
    expect(banco.rpc('guru_ofertas_sincronizar')[0].p_produtos_completos).toEqual([idDoProduto(1)]);
  });

  it('429 três vezes seguidas: o produto falha e os outros seguem', async () => {
    const cat = catalogoSimples(3);
    const rota = apiGuru(cat.produtos, cat.ofertas, (u) => (ehOfertasDe(u, 1)
      ? { status: 429, corpo: {}, headers: { 'Retry-After': '1' } }
      : undefined));
    const { f, rede, banco } = montar({ banco: bancoFalso({ vendas: [{ oferta_id: uuid(2), origem: 'guru' }] }), rota });
    const corpo = await (await pedir(f, {})).json();
    expect(rede.pedidos.filter((p) => ehOfertasDe(new URL(p.url), 1))).toHaveLength(3);
    expect(corpo).toMatchObject({ ok: true, completa: false, produtos_com_falha: 1, produtos_sem_tempo: 0, parou_pelo_tempo: false });
    // Varredura incompleta não desativa nada.
    expect(banco.rpc('guru_ofertas_sincronizar')[0].p_produtos_completos).toEqual([]);
  });

  it('429 cuja espera passa do prazo: desiste do produto, os da fila não são consultados', async () => {
    const cat = catalogoSimples(6);
    const rota = apiGuru(cat.produtos, cat.ofertas, (u) => (ehOfertasDe(u, 1)
      ? { status: 429, corpo: {}, headers: { 'Retry-After': '10' } }
      : undefined));
    const { f, rede } = montar({ rota });
    const v = await f.varrerGuru('token', INICIO + 5_000, INICIO + 60_000);
    expect(v.erro).toBeNull();
    expect(v.completa).toBe(false);
    expect(v.completos).not.toContain(idDoProduto(1));
    // Os outros dois trabalhadores já tinham pedido os produtos 2 e 3.
    expect([...v.completos].sort()).toEqual([idDoProduto(2), idDoProduto(3)].sort());
    for (const n of [4, 5, 6]) expect(rede.pedidos.some((p) => ehOfertasDe(new URL(p.url), n))).toBe(false);
    expect(v.produtos_sem_tempo).toBe(4);
    expect(v.produtos_com_falha).toBe(4);
    expect(v.ofertas.map((o) => o.oferta_id).sort()).toEqual([uuid(2), uuid(3)].sort());
  });
});

// ═════════════════════════════════════════════════════════════════════════
describe('guru-ofertas: erros do Guru', FOLGA, () => {
  it('500 numa página de ofertas: uma nova tentativa depois de 1 s; falhou de novo, só aquele produto sai', async () => {
    const cat = catalogoSimples(3);
    const rota = apiGuru(cat.produtos, cat.ofertas, (u) => (ehOfertasDe(u, 1) ? { status: 500, corpo: {} } : undefined));
    const { f, rede, rel, banco } = montar({ banco: bancoFalso({ vendas: [{ oferta_id: uuid(2), origem: 'guru' }] }), rota });
    const corpo = await (await pedir(f, {})).json();
    const tentativas = rede.pedidos.filter((p) => ehOfertasDe(new URL(p.url), 1));
    expect(tentativas).toHaveLength(2);
    expect(tentativas[1].em - tentativas[0].em).toBeGreaterThanOrEqual(1000);
    expect(rel.esperas).toContain(1000);
    expect(corpo).toMatchObject({ ok: true, completa: false, produtos_com_falha: 1, produtos_completos: 2, ofertas_lidas: 2 });
    expect(banco.rpc('guru_ofertas_sincronizar')).toHaveLength(1);
  });

  it('500 e depois 200, ou falha de rede e depois 200: o produto fica completo', async () => {
    for (const primeira of [{ status: 503, corpo: {} }, 'rede'] as RespostaFalsa[]) {
      const cat = catalogoSimples(1);
      const rota = apiGuru(cat.produtos, cat.ofertas, (u, n) => (ehOfertasDe(u, 1) && n === 1 ? primeira : undefined));
      const { f } = montar({ banco: bancoFalso({ vendas: [{ oferta_id: uuid(1), origem: 'guru' }] }), rota });
      expect(await (await pedir(f, {})).json()).toMatchObject({ ok: true, completa: true, produtos_completos: 1 });
    }
  });

  it('401 ou 403 na lista de produtos: guru_recusou, nada gravado, a trava é solta com o erro', async () => {
    for (const status of [401, 403]) {
      const rota: Rota = (u) => (u.host === 'guru.teste' ? { status, corpo: { message: 'Unauthenticated.' } } : undefined);
      const { f, banco } = montar({ rota });
      const corpo = await (await pedir(f, {})).json();
      expect(corpo).toEqual({
        ok: false, codigo: 'guru_recusou',
        erro: 'O Guru recusou o token da API. Gere outro token no Guru e troque o segredo GURU_API_TOKEN.',
      });
      expect(banco.rpc('guru_ofertas_sincronizar')).toHaveLength(0);
      expect(banco.rpc('guru_ofertas_sinc_terminar')).toEqual([{
        p_token: TOKEN_DA_TRAVA, p_origem: 'admin', p_completa: false, p_resumo: null, p_erro: corpo.erro,
      }]);
    }
  });

  it('401 numa página de ofertas é o token morto: para tudo e não grava nada pela metade', async () => {
    const cat = catalogoSimples(5);
    const rota = apiGuru(cat.produtos, cat.ofertas, (u) => (ehOfertasDe(u, 2) ? { status: 401, corpo: {} } : undefined));
    const { f, banco } = montar({ rota });
    const corpo = await (await pedir(f, {})).json();
    expect(corpo.codigo).toBe('guru_recusou');
    expect(banco.rpc('guru_ofertas_sincronizar')).toHaveLength(0);
    expect(banco.rpc('guru_ofertas_sinc_terminar')[0]).toMatchObject({ p_token: TOKEN_DA_TRAVA, p_erro: corpo.erro });
  });

  it('403 nas ofertas de um produto e 404 de um produto que sumiu: só eles ficam de fora e a varredura segue completa', async () => {
    const cat = catalogoSimples(4);
    const rota = apiGuru(cat.produtos, cat.ofertas, (u) => (ehOfertasDe(u, 1)
      ? { status: 403, corpo: { message: 'This action is unauthorized.' } }
      : ehOfertasDe(u, 2) ? { status: 404, corpo: { message: 'Not found' } } : undefined));
    const { f, rede, banco } = montar({ banco: bancoFalso({ vendas: [{ oferta_id: uuid(3), origem: 'guru' }] }), rota });
    const corpo = await (await pedir(f, {})).json();
    expect(corpo).toMatchObject({
      ok: true, completa: true, parou_pelo_tempo: false,
      produtos_recusados: 2, produtos_com_falha: 0, produtos_completos: 2, ofertas_lidas: 2,
    });
    // Recusa não é erro passageiro: nenhuma nova tentativa.
    expect(rede.pedidos.filter((p) => ehOfertasDe(new URL(p.url), 1))).toHaveLength(1);
    const lote = banco.rpc('guru_ofertas_sincronizar')[0];
    expect([...(lote.p_produtos_completos as string[])].sort()).toEqual([idDoProduto(3), idDoProduto(4)].sort());
  });

  it('a lista de produtos falhando duas vezes (500): guru_fora, nada gravado', async () => {
    const rota: Rota = (u) => (u.host === 'guru.teste' ? { status: 502, corpo: {} } : undefined);
    const { f, banco, rede } = montar({ rota });
    const corpo = await (await pedir(f, {})).json();
    expect(corpo).toEqual({
      ok: false, codigo: 'guru_fora',
      erro: 'Não foi possível falar com o Guru agora. As ofertas serão atualizadas sozinhas mais tarde.',
    });
    expect(rede.pedidos).toHaveLength(2);
    expect(banco.rpc('guru_ofertas_sincronizar')).toHaveLength(0);
    expect(banco.rpc('guru_ofertas_sinc_terminar')[0].p_erro).toBe(corpo.erro);
  });
});

// ═════════════════════════════════════════════════════════════════════════
describe('guru-ofertas: o orçamento de tempo', FOLGA, () => {
  it('páginas lentas: depois de 100 s nenhum produto novo começa e a gravação leva o que foi lido', async () => {
    const cat = catalogoSimples(25);
    // Cada página de ofertas leva 15 s (abaixo dos 20 s do tempo do pedido).
    const rota = apiGuru(cat.produtos, cat.ofertas, (u) => {
      if (!u.pathname.endsWith('/offers')) return undefined;
      const r = apiGuru(cat.produtos, cat.ofertas)(u, 1) as Exclude<RespostaFalsa, 'rede'>;
      return { ...r, demoraMs: 15_000 };
    });
    const { f, banco, rel } = montar({ banco: bancoFalso({ vendas: [{ oferta_id: uuid(1), origem: 'guru' }] }), rota });
    expect(f.ORCAMENTO_MS).toBe(100_000);
    const corpo = await (await pedir(f, {})).json();
    expect(corpo).toMatchObject({
      ok: true, completa: false, parou_pelo_tempo: true,
      produtos_completos: 21, produtos_sem_tempo: 4, produtos_com_falha: 4, ofertas_lidas: 21,
    });
    const lote = banco.rpc('guru_ofertas_sincronizar')[0];
    expect(lote.p_ofertas as Linha[]).toHaveLength(21);
    // Rodada parcial não desativa nada.
    expect(lote.p_produtos_completos).toEqual([]);
    expect(rel.agora() - INICIO).toBeLessThanOrEqual(f.PRAZO_FINAL_MS);
  });

  it('lista de produtos lenta: nenhum pedido passa do prazo final e a rodada não grava nada', async () => {
    // 10 páginas de 19 s cada: sem o prazo final seriam 190 s.
    const paginas = Array.from({ length: 10 }, (_, i) => [produto(i + 1)]);
    const rota: Rota = (u) => {
      if (u.pathname !== '/api/v2/products') return undefined;
      const c = u.searchParams.get('cursor');
      const i = c ? Number(c.replace('c', '')) : 0;
      return { status: 200, corpo: { data: paginas[i], next_cursor: `c${i + 1}` }, demoraMs: 19_000 };
    };
    const { f, banco, rede, rel } = montar({ rota });
    expect(f.PRAZO_FINAL_MS).toBe(120_000);
    const corpo = await (await pedir(f, {})).json();
    expect(corpo.codigo).toBe('guru_fora');
    expect(banco.rpc('guru_ofertas_sincronizar')).toHaveLength(0);
    const fim = INICIO + f.PRAZO_FINAL_MS;
    for (const p of rede.pedidos) {
      expect(p.timeoutMs).not.toBeNull();
      // O tempo de cada pedido é cortado pelo que falta até o prazo final.
      expect(p.em + (p.timeoutMs as number)).toBeLessThanOrEqual(fim);
      expect(p.timeoutMs).toBeLessThanOrEqual(20_000);
    }
    expect(rel.agora()).toBeLessThanOrEqual(fim);
  });

  it('uma página que nunca responde: duas tentativas de no máximo 20 s e o produto falha', async () => {
    const cat = catalogoSimples(2);
    const rota = apiGuru(cat.produtos, cat.ofertas, (u) => (ehOfertasDe(u, 1) ? { status: 200, corpo: {}, demoraMs: 600_000 } : undefined));
    const { f, rede, rel } = montar({ banco: bancoFalso({ vendas: [{ oferta_id: uuid(2), origem: 'guru' }] }), rota });
    const corpo = await (await pedir(f, {})).json();
    const lentos = rede.pedidos.filter((p) => ehOfertasDe(new URL(p.url), 1));
    expect(lentos.map((p) => p.timeoutMs)).toEqual([20_000, 20_000]);
    expect(corpo).toMatchObject({ ok: true, completa: false, produtos_com_falha: 1, produtos_completos: 1 });
    expect(rel.agora() - INICIO).toBeLessThan(45_000);
  });
});

// ═════════════════════════════════════════════════════════════════════════
describe('guru-ofertas: trava, banco e exceção', FOLGA, () => {
  it('trava ocupada: ocupado e nenhum pedido ao Guru', async () => {
    const { f, rede } = montar({ banco: bancoFalso({ comecar: { data: null } }) });
    const corpo = await (await pedir(f, {})).json();
    expect(corpo).toEqual({ ok: false, codigo: 'ocupado', erro: 'As ofertas do Guru já estão sendo atualizadas. Tente de novo em 1 minuto.' });
    expect(rede.pedidos).toHaveLength(0);
  });

  it('banco sem a migração (PGRST202): banco_antigo e nenhum pedido ao Guru; outro erro: erro', async () => {
    let m = montar({ banco: bancoFalso({ comecar: { error: { code: 'PGRST202', message: 'Could not find the function' } } }) });
    expect(await (await pedir(m.f, {})).json()).toEqual({ ok: false, codigo: 'banco_antigo', erro: 'Falta aplicar no banco a atualização das ofertas.' });
    expect(m.rede.pedidos).toHaveLength(0);
    m = montar({ banco: bancoFalso({ comecar: { error: { code: '57014', message: 'canceling statement' } } }) });
    expect(await (await pedir(m.f, {})).json()).toEqual({ ok: false, codigo: 'erro', erro: 'Não foi possível começar a atualização das ofertas.' });
  });

  it('sem GURU_API_TOKEN: sem_token, registra a falha sem trava e não chama o Guru', async () => {
    const { f, banco, rede } = montar({ env: { GURU_API_TOKEN: undefined } });
    const corpo = await (await pedir(f, {})).json();
    expect(corpo).toEqual({ ok: false, codigo: 'sem_token', erro: 'O token da API do Guru não está configurado.' });
    expect(banco.rpc('guru_ofertas_sinc_comecar')).toHaveLength(0);
    expect(banco.rpc('guru_ofertas_sinc_terminar')).toEqual([{
      p_token: null, p_origem: 'admin', p_completa: false, p_resumo: null, p_erro: corpo.erro,
    }]);
    expect(rede.pedidos).toHaveLength(0);
  });

  it('a gravação recusada pelo banco: erro e a trava é solta com a frase', async () => {
    const cat = catalogoSimples(1);
    const banco = bancoFalso({ vendas: [{ oferta_id: uuid(1), origem: 'guru' }], sincronizar: () => ({ error: { message: 'violates check constraint' } }) });
    const { f } = montar({ banco, rota: apiGuru(cat.produtos, cat.ofertas) });
    expect(await (await pedir(f, {})).json()).toEqual({ ok: false, codigo: 'erro', erro: 'Não foi possível gravar as ofertas no banco.' });
    expect(banco.rpc('guru_ofertas_sinc_terminar')[0]).toMatchObject({ p_token: TOKEN_DA_TRAVA, p_erro: 'Não foi possível gravar as ofertas no banco.' });
  });

  it('o banco recusando o lote por ids que não casam (22023): a frase diz isso', async () => {
    const cat = catalogoSimples(1);
    const banco = bancoFalso({
      vendas: [{ oferta_id: uuid(1), origem: 'guru' }],
      sincronizar: () => ({ error: { code: '22023', message: 'Nenhuma oferta lida no Guru casou com as vendas: nada foi gravado.' } }),
    });
    const { f } = montar({ banco, rota: apiGuru(cat.produtos, cat.ofertas) });
    expect(await (await pedir(f, {})).json()).toEqual({
      ok: false, codigo: 'erro', erro: 'As ofertas lidas no Guru não casaram com nenhuma venda daqui. Nada foi gravado.',
    });
  });

  it('exceção depois da trava: a trava é solta com o token antes do 500', async () => {
    const cat = catalogoSimples(1);
    const banco = bancoFalso({ vendas: [{ oferta_id: uuid(1), origem: 'guru' }], sincronizar: () => { throw new Error('conexão caiu'); } });
    const { f } = montar({ banco, rota: apiGuru(cat.produtos, cat.ofertas) });
    const r = await pedir(f, {});
    expect(r.status).toBe(500);
    expect(await r.json()).toEqual({ erro: 'Erro interno.' });
    const nomes = banco.rpcs().map((c) => c.alvo);
    expect(nomes).toEqual(['guru_ofertas_sinc_comecar', 'guru_ofertas_sincronizar', 'guru_ofertas_sinc_terminar']);
    expect(banco.rpc('guru_ofertas_sinc_terminar')[0]).toMatchObject({ p_token: TOKEN_DA_TRAVA, p_erro: 'Erro interno.' });
  });
});

// ═════════════════════════════════════════════════════════════════════════
describe('guru-ofertas: o que vem da API, uma peça de cada vez', FOLGA, () => {
  it('produtoDaApi: sem id ou id que não é uuid fica fora', () => {
    const { f } = montar();
    expect(f.produtoDaApi({ id: idDoProduto(1), name: ' Curso ' })).toEqual({ produto_id: idDoProduto(1), nome: 'Curso' });
    expect(f.produtoDaApi({ internal_id: idDoProduto(2) })).toEqual({ produto_id: idDoProduto(2), nome: '' });
    expect(f.produtoDaApi({ name: 'Sem id' })).toBeNull();
    expect(f.produtoDaApi({ id: '12345' })).toBeNull();
  });

  it('ofertaDaApi: data em segundos, ativa, preço só em real e link só com https', () => {
    const { f } = montar();
    expect(f.ofertaDaApi({ id: uuid(9), name: 'X', value: 99.999, currency: 'BRL', is_active: 1, created_at: 1720012772, checkout_url: 'https://a.teste/x' }, 'p')).toEqual({
      oferta_id: uuid(9), produto_id: 'p', nome: 'X', ativa: true, criada_em: '2024-07-03T13:19:32.000Z', alterada_em: null,
      valor: 100, checkout_url: 'https://a.teste/x',
    });
    const o = f.ofertaDaApi({ id: uuid(9), value: -1, is_active: 0, checkout_url: `https://a.teste/${'x'.repeat(500)}` }, 'p')!;
    expect(o).toMatchObject({ nome: '', ativa: false, valor: null, checkout_url: null, criada_em: null });
    expect(f.ofertaDaApi({ id: uuid(9), value: null }, 'p')!.valor).toBeNull();
    expect(f.ofertaDaApi({ name: 'sem id' }, 'p')).toBeNull();
    expect(f.ofertaDaApi({ id: uuid(9).toUpperCase() }, 'p')).toBeNull();
  });

  it('ordenarProdutos: o mais recente entre criação e alteração primeiro; empate fica na ordem da API', () => {
    const { f } = montar();
    const lista = [
      { id: 'a', created_at: 100 }, { id: 'b', created_at: 50, updated_at: 300 },
      { id: 'c' }, { id: 'd', created_at: 100 },
    ];
    expect(f.ordenarProdutos(lista).map((p) => p.id)).toEqual(['b', 'a', 'd', 'c']);
    expect(lista.map((p) => p.id)).toEqual(['a', 'b', 'c', 'd']);
  });
});

// ═════════════════════════════════════════════════════════════════════════
// O Kirvano. Os dados abaixo são recortes das respostas reais de 05/10/2026
// (produtos da própria Regra 3, sem nenhum dado de comprador).

const OFERTA_PRINCIPAL = '15e703d1-e5f3-4a26-bdc9-7370105d46c8';
const OFERTA_COM_BUMP = 'd3fd8939-3151-493c-a95b-18031153232a';
const OFERTA_BUMP = '50db6f54-ca34-4e08-a7e3-ec711236620d';

// O JSON do checkout vem embrulhado: HTTP 200 com o body em texto.
const embrulhado = (statusCode: number, corpo: unknown) =>
  ({ status: 200, corpo: { statusCode, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) } });
const JSON_COM_BUMP = {
  billing_type: 'ONE_TIME', is_free: false,
  order_bumps: [{
    uuid: OFERTA_BUMP, product_name: 'Mesas & Receitas', name: 'Aproveite e compre junto', tag: null,
    anchor_price: 998, price: 239, format: 'community', address_required: false, order: 1, status: true,
  }],
  product: { uuid: '67611187-bf7d-4557-b430-57928b1cf656', name: 'Criação e montagem de mesa para festas e eventos', price: 359, format: 'community' },
};
const JSON_DO_BUMP = {
  billing_type: 'ONE_TIME', order_bumps: [],
  product: { uuid: 'dac882c5-43ed-4bcd-9db3-290c55dee409', name: 'Mesas & Receitas', price: 239, format: 'community' },
};
const NAO_ENCONTRADA = embrulhado(404, { message: 'Registro não encontrado.' });

// Recorte da página pública de https://pay.kirvano.com/15e703d1-... baixada em
// 05/10/2026: o estado serializado da rota, com a marca `$offerUuid` entre
// caracteres NUL. Ficaram de fora o bloco clientInfo (IP e cidade de quem
// abriu a página), os pixels e o id da sessão do checkout.
const PAGINA_REAL = '<!DOCTYPE html><html lang="pt-BR"><head><meta charSet="utf-8"/></head><body>'
  + '<script data-tsr-stream-part="">(self.$R=self.$R||{})["tsr"]=[];'
  + `$R[14]={i:"\u0000$offerUuid\u0000${OFERTA_PRINCIPAL}",u:1791230894233,s:"success",l:$R[15]={offer:$R[16]={billing_type:"ONE_TIME",is_free:!1,back_redirect_url:null,upsell_billing_model:"ACCUMULATED",`
  + 'order_bumps:$R[30]=[],product:$R[31]={uuid:"5ddcf525-5533-4d89-8f33-92c410556f20",name:"Vendendo encomendas de final do ano",description:"Acesso imediato - liberado por 6 meses. De R$ 395 por R$ 197.",price:197,photo:"https://static.kirvano.com/products/5ddcf525-5533-4d89-8f33-92c410556f20/cover-1789756865480.webp",format:"community"},'
  + 'reviews:$R[32]=[],company:$R[33]={fantasy_name:"Regra 3 - Escola de buffet"},customer:null,plans:$R[34]=[],quantity_enabled:!1,min_quantity:1,max_quantity:null}}}'
  + '</script></body></html>';

/** O Kirvano de mentira: `json` por uuid (ou 'rede'), `pagina` por uuid. */
function kirvano(json: Record<string, RespostaFalsa>, pagina: Record<string, RespostaFalsa> = {}): Rota {
  return (u) => {
    if (u.host === 'kirvano-api.teste') return json[u.pathname.split('/').pop()!] ?? NAO_ENCONTRADA;
    if (u.host === 'pay.kirvano.com') return pagina[u.pathname.slice(1)] ?? { status: 404, texto: 'Not Found' };
    return undefined;
  };
}
const ler = (f: Funcao, link: unknown) => pedir(f, { modo: 'kirvano_ler', link }).then((r) => r.json());

describe('guru-ofertas: o link do Kirvano', FOLGA, () => {
  it('uuidDoLink: a tabela do contrato', () => {
    const { f } = montar();
    const U = OFERTA_PRINCIPAL;
    expect(f.uuidDoLink(`https://pay.kirvano.com/${U.toUpperCase()}?x=1`)).toBe(U);
    expect(f.uuidDoLink(`pay.kirvano.com/${U}`)).toBe(U);
    expect(f.uuidDoLink(U)).toBe(U);
    expect(f.uuidDoLink(`kirvano:${U}`)).toBe(U);
    expect(f.uuidDoLink(`  https://pay.kirvano.com/${U}  `)).toBe(U);
    // Só o checkout (revisão final de 05/10/2026): o link do painel traz
    // primeiro o uuid do PRODUTO, que nunca casaria com a venda.
    expect(f.uuidDoLink(`https://kirvano.com/${U}`)).toBeNull();
    expect(f.uuidDoLink(`https://app.kirvano.com/products/${OFERTA_BUMP}/offers/${U}`)).toBeNull();
    // Texto sem endereço só com um uuid.
    expect(f.uuidDoLink(`${U} ${OFERTA_BUMP}`)).toBeNull();
    expect(f.uuidDoLink(`https://evil.com/${U}`)).toBeNull();
    expect(f.uuidDoLink(`https://pay.kirvano.com.evil.com/${U}`)).toBeNull();
    expect(f.uuidDoLink(`https://digitalmanager.guru/${U}`)).toBeNull();
    expect(f.uuidDoLink('https://pay.kirvano.com/sem-codigo')).toBeNull();
    expect(f.uuidDoLink(null)).toBeNull();
    expect(f.uuidDoLink(`https://pay.kirvano.com/${U}?${'a'.repeat(500)}`)).toBeNull();
    // Mais de um uuid: todos, sem repetir, até 3.
    expect(f.uuidsDoLink(`https://pay.kirvano.com/${U}?aff=${OFERTA_BUMP}&x=${U}`)).toEqual([U, OFERTA_BUMP]);
  });

  it('JSON com produto e um order bump: lê o bump no JSON dele e diz o que já está na lista', async () => {
    const banco = bancoFalso({
      cadastradas: [`kirvano:${OFERTA_BUMP}`],
      vendas: [{ oferta_id: `kirvano:${OFERTA_COM_BUMP}`, origem: 'kirvano' }],
    });
    const { f, rede } = montar({
      banco,
      rota: kirvano({ [OFERTA_COM_BUMP]: embrulhado(200, JSON_COM_BUMP), [OFERTA_BUMP]: embrulhado(200, JSON_DO_BUMP) }),
    });
    const corpo = await ler(f, `https://pay.kirvano.com/${OFERTA_COM_BUMP.toUpperCase()}`);
    expect(corpo).toEqual({
      ok: true, lida: true, motivo: null,
      oferta: {
        oferta_uuid: OFERTA_COM_BUMP, oferta_id: `kirvano:${OFERTA_COM_BUMP}`,
        produto_id: 'kirvano:67611187-bf7d-4557-b430-57928b1cf656',
        produto_nome: 'Criação e montagem de mesa para festas e eventos', valor: 359,
        checkout_url: `https://pay.kirvano.com/${OFERTA_COM_BUMP}`, ja_existe: true, tem_vendas: true,
      },
      order_bumps: [{
        oferta_uuid: OFERTA_BUMP, oferta_id: `kirvano:${OFERTA_BUMP}`, nome: 'Aproveite e compre junto',
        produto_id: 'kirvano:dac882c5-43ed-4bcd-9db3-290c55dee409', produto_nome: 'Mesas & Receitas',
        valor: 239, ja_existe: true,
      }],
    });
    // Só o JSON da oferta e o do bump: a página não foi necessária.
    expect(rede.pedidos.map((p) => p.host)).toEqual(['kirvano-api.teste', 'kirvano-api.teste']);
    expect(rede.pedidos[0].headers.Accept).toBe('application/json');
    // Nada gravado: a função só lê.
    expect(banco.rpcs()).toHaveLength(0);
  });

  it('o Kirvano diz que a oferta não existe (statusCode 404): nao_encontrada sem pedir a página', async () => {
    const { f, rede } = montar({ rota: kirvano({}) });
    expect(await ler(f, `https://pay.kirvano.com/${OFERTA_PRINCIPAL}`)).toEqual({
      ok: false, codigo: 'nao_encontrada', erro: 'O Kirvano não encontrou esta oferta. Confira o link do checkout.',
    });
    expect(rede.pedidos.filter((p) => p.host === 'pay.kirvano.com')).toHaveLength(0);
  });

  it('JSON fora do ar e página boa: lê o produto e o preço na página, sem order bumps', async () => {
    const { f, rede } = montar({
      rota: kirvano({ [OFERTA_PRINCIPAL]: 'rede' }, { [OFERTA_PRINCIPAL]: { status: 200, texto: PAGINA_REAL } }),
    });
    const corpo = await ler(f, `https://pay.kirvano.com/${OFERTA_PRINCIPAL}`);
    expect(corpo).toMatchObject({
      ok: true, lida: true, motivo: null, order_bumps: [],
      oferta: {
        oferta_id: `kirvano:${OFERTA_PRINCIPAL}`, produto_id: 'kirvano:5ddcf525-5533-4d89-8f33-92c410556f20',
        produto_nome: 'Vendendo encomendas de final do ano', valor: 197, ja_existe: false, tem_vendas: false,
      },
    });
    const daPagina = rede.pedidos.find((p) => p.host === 'pay.kirvano.com')!;
    expect(daPagina.headers['User-Agent']).toBe('Mozilla/5.0 (compatible; RegraMais/1.0)');
  });

  it('JSON que mudou de formato (sem produto) cai para a página', async () => {
    const { f } = montar({
      rota: kirvano({ [OFERTA_PRINCIPAL]: embrulhado(200, { oferta: { coisa: 'nova' } }) }, { [OFERTA_PRINCIPAL]: { status: 200, texto: PAGINA_REAL } }),
    });
    expect((await ler(f, OFERTA_PRINCIPAL)).oferta.produto_nome).toBe('Vendendo encomendas de final do ano');
  });

  it('JSON e página falhando (página que mudou de formato): lida false com o motivo, para o dono escolher o produto', async () => {
    const paginaNova = PAGINA_REAL.replace('product:$R[31]={uuid:', 'produto:{id:');
    const { f } = montar({
      rota: kirvano({ [OFERTA_PRINCIPAL]: { status: 500, texto: 'erro' } }, { [OFERTA_PRINCIPAL]: { status: 200, texto: paginaNova } }),
    });
    expect(await ler(f, `https://pay.kirvano.com/${OFERTA_PRINCIPAL}`)).toEqual({
      ok: true, lida: false, motivo: 'Não foi possível ler a página do Kirvano. Escolha o produto desta oferta.',
      oferta: {
        oferta_uuid: OFERTA_PRINCIPAL, oferta_id: `kirvano:${OFERTA_PRINCIPAL}`, produto_id: null, produto_nome: null,
        valor: null, checkout_url: `https://pay.kirvano.com/${OFERTA_PRINCIPAL}`, ja_existe: false, tem_vendas: false,
      },
      order_bumps: [],
    });
  });

  it('página de outra oferta (sem o uuid pedido) ou maior que o teto não vale', async () => {
    const outra = PAGINA_REAL.split(OFERTA_PRINCIPAL).join(OFERTA_BUMP);
    let m = montar({ rota: kirvano({ [OFERTA_PRINCIPAL]: 'rede' }, { [OFERTA_PRINCIPAL]: { status: 200, texto: outra } }) });
    expect((await ler(m.f, OFERTA_PRINCIPAL)).lida).toBe(false);
    const enorme = `${'x'.repeat(2_100_000)}${PAGINA_REAL}`;
    m = montar({ rota: kirvano({ [OFERTA_PRINCIPAL]: 'rede' }, { [OFERTA_PRINCIPAL]: { status: 200, texto: enorme } }) });
    expect((await ler(m.f, OFERTA_PRINCIPAL)).lida).toBe(false);
  });

  it('link de outro domínio: link_invalido sem nenhum pedido', async () => {
    const { f, rede } = montar({ rota: kirvano({}) });
    expect(await ler(f, `https://digitalmanager.guru/checkout/${OFERTA_PRINCIPAL}`)).toEqual({
      ok: false, codigo: 'link_invalido', erro: 'Cole o link do checkout do Kirvano, como https://pay.kirvano.com/...',
    });
    expect(await ler(f, '')).toMatchObject({ codigo: 'link_invalido' });
    expect(rede.pedidos).toHaveLength(0);
  });

  it('link com dois uuids: o primeiro que o Kirvano reconhece como oferta é a oferta', async () => {
    const produtoComoOferta = 'dac882c5-43ed-4bcd-9db3-290c55dee409';
    const { f } = montar({ rota: kirvano({ [OFERTA_BUMP]: embrulhado(200, JSON_DO_BUMP) }) });
    const corpo = await ler(f, `https://pay.kirvano.com/${produtoComoOferta}?oferta=${OFERTA_BUMP}`);
    expect(corpo.oferta).toMatchObject({ oferta_id: `kirvano:${OFERTA_BUMP}`, produto_nome: 'Mesas & Receitas' });
  });

  it('link com dois uuids: sem leitura boa, só o primeiro (o do checkout) segue para a escolha do produto', async () => {
    // O primeiro o Kirvano não conhece e o segundo só falhou (rede): não
    // adivinha o segundo, que pode ser de afiliado ou de cupom.
    const outro = 'aaaaaaaa-1111-4111-8111-111111111111';
    let m = montar({ rota: kirvano({ [outro]: 'rede' }) });
    expect(await ler(m.f, `https://pay.kirvano.com/${OFERTA_PRINCIPAL}?aff=${outro}`)).toEqual({
      ok: false, codigo: 'nao_encontrada', erro: 'O Kirvano não encontrou esta oferta. Confira o link do checkout.',
    });
    // O primeiro falhou e o segundo também: segue o primeiro, sem produto.
    m = montar({ rota: kirvano({ [OFERTA_PRINCIPAL]: 'rede', [outro]: 'rede' }) });
    const corpo = await ler(m.f, `https://pay.kirvano.com/${OFERTA_PRINCIPAL}?aff=${outro}`);
    expect(corpo).toMatchObject({ ok: true, lida: false, oferta: { oferta_id: `kirvano:${OFERTA_PRINCIPAL}`, produto_id: null } });
  });

  it('produto sem nome não é leitura: o JSON cai para a página e, sem nome nela também, o dono escolhe', async () => {
    const semNome = { ...JSON_DO_BUMP, product: { ...JSON_DO_BUMP.product, name: '' } };
    let m = montar({
      rota: kirvano({ [OFERTA_PRINCIPAL]: embrulhado(200, semNome) }, { [OFERTA_PRINCIPAL]: { status: 200, texto: PAGINA_REAL } }),
    });
    expect((await ler(m.f, OFERTA_PRINCIPAL)).oferta).toMatchObject({
      produto_id: 'kirvano:5ddcf525-5533-4d89-8f33-92c410556f20', produto_nome: 'Vendendo encomendas de final do ano',
    });
    const paginaSemNome = PAGINA_REAL.replace('name:"Vendendo encomendas de final do ano"', 'name:""');
    m = montar({
      rota: kirvano({ [OFERTA_PRINCIPAL]: embrulhado(200, semNome) }, { [OFERTA_PRINCIPAL]: { status: 200, texto: paginaSemNome } }),
    });
    expect(await ler(m.f, OFERTA_PRINCIPAL)).toMatchObject({ ok: true, lida: false, oferta: { produto_id: null, produto_nome: null } });
    // O bump cujo JSON não traz o nome do produto fica sem produto (travado na tela).
    m = montar({ rota: kirvano({ [OFERTA_COM_BUMP]: embrulhado(200, JSON_COM_BUMP), [OFERTA_BUMP]: embrulhado(200, semNome) }) });
    expect((await ler(m.f, OFERTA_COM_BUMP)).order_bumps[0]).toMatchObject({ produto_id: null, produto_nome: 'Mesas & Receitas' });
  });

  it('bump que não dá para ler fica sem produto, com o nome que veio no item', async () => {
    const { f } = montar({ rota: kirvano({ [OFERTA_COM_BUMP]: embrulhado(200, JSON_COM_BUMP), [OFERTA_BUMP]: 'rede' }) });
    const corpo = await ler(f, OFERTA_COM_BUMP);
    expect(corpo.order_bumps).toEqual([{
      oferta_uuid: OFERTA_BUMP, oferta_id: `kirvano:${OFERTA_BUMP}`, nome: 'Aproveite e compre junto',
      produto_id: null, produto_nome: 'Mesas & Receitas', valor: 239, ja_existe: false,
    }]);
  });

  it('lerEstadoDaPagina desfaz os escapes do nome e acha o preço depois dele', () => {
    const { f } = montar();
    const pagina = 'product:$R[2]={uuid:"5DDCF525-5533-4d89-8f33-92c410556f20",name:"Bolo \\"vulcão\\" \\x3Cb> \\u00e9 \\\\ ok",description:"x",price:49.9,format:"c"}';
    expect(f.lerEstadoDaPagina(pagina)).toEqual({
      produto_uuid: '5ddcf525-5533-4d89-8f33-92c410556f20', produto_nome: 'Bolo "vulcão" <b> é \\ ok', valor: 49.9,
    });
    expect(f.lerEstadoDaPagina('<html>nada aqui</html>')).toBeNull();
  });

  it('nenhuma frase da função tem travessão', () => {
    const fonte = readFileSync(join(process.cwd(), 'supabase/functions/guru-ofertas/index.ts'), 'utf8');
    expect(fonte).not.toContain(String.fromCharCode(0x2014));
    expect(fonte).not.toContain(String.fromCharCode(0x2013));
  });
});
