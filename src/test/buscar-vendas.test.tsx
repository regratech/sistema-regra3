// O botão Atualizar de Configurações, Clientes, e o que ele diz depois de
// buscar (05/10/2026).
//
// O defeito: o aviso dizia "35 venda(s) trazida(s)" em quatro cliques seguidos
// sem nenhuma venda nova, porque contava toda linha que o upsert regravava; e o
// "Total na base" somava todas as situações e as duas plataformas, sem bater com
// as compras aprovadas da lista. O que este teste guarda:
//   1. guru-importar separa venda nova, situação que mudou e regravação igual,
//      lendo o banco ANTES do upsert, e soma as páginas de uma chamada. Venda
//      nova é compra PAGA que não estava aqui como paga: a lista ao lado do
//      botão só mostra compra aprovada, e um pix cancelado novo não é venda;
//   2. importarVendas soma a contagem de todas as chamadas encadeadas;
//   3. com a função antiga publicada (sem a contagem) o aviso não mostra número;
//   4. sem venda nova o aviso diz isso, sempre com "Guru:" na frente.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock('sonner', () => ({ toast }));
const invoke = vi.hoisted(() => vi.fn());
vi.mock('@/integrations/supabase/client', () => ({ supabase: { functions: { invoke } }, cal: () => ({}) }));

import { avisoDaBusca, importarVendas, type ResultadoDaBusca } from '@/lib/guru-admin';
import BotaoBuscarVendas from '@/components/admin/BotaoBuscarVendas';

// ── A Edge Function, rodando aqui dentro ──────────────────────────────────
//
// Mesmo jeito de `guru.test.ts`: o arquivo transpilado, sem os imports `jsr:`,
// com um `Deno` de mentira e um banco falso que anota cada chamada. `fetch` e
// `AbortSignal` entram como parâmetro e cobrem os globais: a função só fala com
// uma API do Guru de mentira, e o jsdom não garante o `AbortSignal.timeout`.

type Linha = Record<string, unknown>;
interface Gravado { vendas: number; compradores: number; novas: number | null; statusMudou: number | null }
interface Importador {
  gravarLote: (admin: unknown, vendas: Linha[], pepper: string, token: string, orcamento: { contatos: number }) => Promise<Gravado>;
  porta: (req: Request) => Promise<Response>;
}

const ENV: Record<string, string> = {
  SUPABASE_URL: 'http://banco', SUPABASE_SERVICE_ROLE_KEY: 'chave-de-teste',
  GURU_PROCESSADOR_SECRET: 'segredo-de-teste', GURU_API_TOKEN: 'token-de-teste',
};

function carregarImportador(cliente: () => unknown, paginas: Array<{ data: Linha[]; next_cursor?: string }> = []): Importador {
  const fonte = readFileSync(join(process.cwd(), 'supabase/functions/guru-importar/index.ts'), 'utf8')
    .replace(/\r\n/g, '\n')
    .replace(/^import .*$/gm, '');
  const js = ts.transpileModule(fonte, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
  }).outputText.replace(/^export \{\};?\s*$/m, '');
  let porta: Importador['porta'] | null = null;
  const deno = {
    env: { get: (nome: string) => ENV[nome] },
    serve: (h: Importador['porta']) => { porta = h; },
  };
  // A página certa pelo cursor da URL: sem cursor é a primeira. O cadastro do
  // contato (data de inscrição) não existe nesta API de mentira.
  const fetchFalso = async (url: unknown) => {
    const u = new URL(String(url));
    if (u.pathname.includes('/contacts/')) return { ok: false, status: 404, json: async () => ({}) };
    const cursor = u.searchParams.get('cursor');
    const i = cursor ? Number(cursor.replace('pagina-', '')) : 0;
    const corpo = paginas[i] ?? { data: [] };
    return { ok: true, status: 200, json: async () => corpo };
  };
  const fabrica = new Function('Deno', 'createClient', 'fetch', 'AbortSignal', `${js}
return { gravarLote };`);
  const r = fabrica(deno, cliente, fetchFalso, { timeout: () => undefined }) as Pick<Importador, 'gravarLote'>;
  if (!porta) throw new Error('a função não registrou a porta');
  return { ...r, porta };
}

interface Chamada { alvo: string; op: string; args: unknown[]; filtros: unknown[][] }

/** `vendas` é o que já está em `guru_vendas`: transação → situação. */
function bancoFalso(inicial: Record<string, string>, opcoes: { leituraFalha?: boolean } = {}) {
  const vendas = new Map(Object.entries(inicial));
  const chamadas: Chamada[] = [];
  const responder = (ch: Chamada) => {
    const temIn = ch.filtros.find((f) => f[0] === 'in');
    switch (`${ch.op} ${ch.alvo}`) {
      case 'select guru_vendas':
        if (temIn) {
          if (opcoes.leituraFalha) return { error: { message: 'sem leitura' } };
          const ids = temIn[2] as string[];
          return { data: ids.filter((id) => vendas.has(id)).map((id) => ({ transacao_id: id, status: vendas.get(id) })) };
        }
        return { count: vendas.size };
      case 'upsert guru_vendas':
        for (const l of ch.args[0] as Linha[]) vendas.set(String(l.transacao_id), String(l.status));
        return {};
      case 'select guru_compradores': return { count: 1 };
      case 'select guru_importacao': return { data: null };
      default: return {};
    }
  };
  const resolver = (ch: Chamada) => {
    chamadas.push(ch);
    return Promise.resolve({ data: null, error: null, count: null, ...responder(ch) });
  };
  const consulta = (alvo: string) => {
    const ch: Chamada = { alvo, op: '', args: [], filtros: [] };
    const q: Record<string, unknown> = {};
    const anota = (nome: string) => (...args: unknown[]) => { ch.filtros.push([nome, ...args]); return q; };
    const operacao = (op: string) => (...args: unknown[]) => { ch.op = op; ch.args = args; return q; };
    Object.assign(q, {
      select: (...args: unknown[]) => { if (!ch.op) { ch.op = 'select'; ch.args = args; } return q; },
      upsert: operacao('upsert'), update: operacao('update'),
      eq: anota('eq'), in: anota('in'), maybeSingle: anota('maybeSingle'),
      then: (ok: (v: unknown) => unknown, falha: (e: unknown) => unknown) => resolver(ch).then(ok, falha),
    });
    return q;
  };
  const admin = {
    schema: () => ({
      from: consulta,
      rpc: (alvo: string, params: unknown) => resolver({ alvo, op: 'rpc', args: [params], filtros: [] }),
    }),
    auth: { getUser: async () => ({ data: { user: null }, error: { message: 'sem token' } }) },
  };
  const posicao = (op: string, alvo: string, comIn?: boolean) => chamadas.findIndex((ch) =>
    ch.op === op && ch.alvo === alvo && (comIn === undefined || comIn === ch.filtros.some((f) => f[0] === 'in')));
  return { admin, chamadas, vendas, posicao };
}

/** Uma transação como a API do Guru devolve. */
const venda = (id: string, status: string): Linha => ({
  id, status,
  contact: { id: `contato-${id}`, email: `${id}@exemplo.com`, name: 'Ana Exemplo' },
  product: { internal_id: 'p-curso', name: 'Curso', offer: { id: 'of-curso', name: 'Curso' } },
  payment: { total: 100, method: 'credit_card' },
  dates: { ordered_at: 1759600000 },
});

// O orçamento de contatos zerado: nada de buscar data de inscrição na API.
const SEM_CONTATOS = () => ({ contatos: 0 });

// Folga no tempo: transpilar a função e montar a tela passam de 1s cada nesta
// máquina, e o limite padrão de 5s já derrubou teste parecido em guru.test.ts.
const FOLGA = { timeout: 20_000 };

describe('guru-importar: o que é venda nova e o que é só regravação', FOLGA, () => {
  it('separa nova, situação que mudou e regravação igual, lendo o banco antes do upsert', async () => {
    const banco = bancoFalso({ 'tx-igual': 'approved', 'tx-mudou': 'approved' });
    const imp = carregarImportador(() => banco.admin);
    const g = await imp.gravarLote(banco.admin, [
      venda('tx-igual', 'approved'), venda('tx-mudou', 'refunded'), venda('tx-nova', 'approved'),
    ], '', 'token', SEM_CONTATOS());

    // `vendas` continua contando tudo o que foi gravado (é o campo antigo);
    // o que mudou de verdade é uma nova e uma com situação atualizada.
    expect(g).toEqual({ vendas: 3, compradores: 3, novas: 1, statusMudou: 1 });
    const leitura = banco.posicao('select', 'guru_vendas', true);
    expect(leitura).toBeGreaterThan(-1);
    expect(leitura).toBeLessThan(banco.posicao('upsert', 'guru_vendas'));
    // Uma consulta só para o lote inteiro.
    expect(banco.chamadas.filter((ch) => ch.op === 'select' && ch.alvo === 'guru_vendas')).toHaveLength(1);
    expect(banco.chamadas[leitura].filtros).toContainEqual(['in', 'transacao_id', ['tx-igual', 'tx-mudou', 'tx-nova']]);
  });

  it('a página inteira já gravada e igual não conta nada, por maior que seja', async () => {
    const ids = Array.from({ length: 35 }, (_, i) => `tx-${i}`);
    const banco = bancoFalso(Object.fromEntries(ids.map((id) => [id, 'approved'])));
    const imp = carregarImportador(() => banco.admin);
    const g = await imp.gravarLote(banco.admin, ids.map((id) => venda(id, 'approved')), '', 'token', SEM_CONTATOS());
    // O caso de 05/10/2026: o aviso antigo diria "35 venda(s) trazida(s)".
    expect(g.vendas).toBe(35);
    expect(g.novas).toBe(0);
    expect(g.statusMudou).toBe(0);
  });

  it('venda nova é compra paga: transação nova sem pagamento não conta, e o boleto que pagou agora conta', async () => {
    const banco = bancoFalso({
      'tx-boleto-pagou': 'waiting_payment', 'tx-reembolso': 'approved', 'tx-pix-expirou': 'canceled',
    });
    const imp = carregarImportador(() => banco.admin);
    const g = await imp.gravarLote(banco.admin, [
      // Novas que não pagaram: não viram linha na lista de compras aprovadas.
      venda('tx-cancelada', 'canceled'), venda('tx-expirada', 'expired'),
      venda('tx-esperando', 'waiting_payment'), venda('tx-abandonada', 'abandoned'),
      // Nova já paga: venda nova.
      venda('tx-nova-paga', 'approved'),
      // Existia sem pagar e pagou: venda nova também, e não "situação atualizada".
      venda('tx-boleto-pagou', 'approved'),
      // Mudanças que não trazem venda: situação atualizada.
      venda('tx-reembolso', 'refunded'), venda('tx-pix-expirou', 'expired'),
    ], '', 'token', SEM_CONTATOS());
    expect(g).toEqual({ vendas: 8, compradores: 8, novas: 2, statusMudou: 2 });
  });

  it('lote com mais de 100 transações confere em blocos de 100 e conta as de todos os blocos', async () => {
    // 150 transações, 120 já gravadas iguais: o .in() vai na URL, e o bloco
    // de 100 UUIDs de 36 caracteres fica em uns 4 KB.
    const ids = Array.from({ length: 150 }, (_, i) => `tx-${String(i).padStart(3, '0')}`);
    const banco = bancoFalso(Object.fromEntries(ids.slice(0, 120).map((id) => [id, 'approved'])));
    const imp = carregarImportador(() => banco.admin);
    const g = await imp.gravarLote(banco.admin, ids.map((id) => venda(id, 'approved')), '', 'token', SEM_CONTATOS());
    expect(g).toMatchObject({ vendas: 150, novas: 30, statusMudou: 0 });
    const leituras = banco.chamadas.filter((ch) => ch.op === 'select' && ch.alvo === 'guru_vendas');
    expect(leituras.map((ch) => (ch.filtros.find((f) => f[0] === 'in')![2] as string[]).length)).toEqual([100, 50]);
  });

  it('a conferência que falha não para a importação: grava e devolve a contagem como desconhecida', async () => {
    const banco = bancoFalso({ 'tx-igual': 'approved' }, { leituraFalha: true });
    const imp = carregarImportador(() => banco.admin);
    const erro = vi.spyOn(console, 'error').mockImplementation(() => {});
    const g = await imp.gravarLote(banco.admin, [venda('tx-igual', 'approved'), venda('tx-nova', 'approved')], '', 'token', SEM_CONTATOS());
    erro.mockRestore();
    expect(g).toEqual({ vendas: 2, compradores: 2, novas: null, statusMudou: null });
    expect(banco.vendas.has('tx-nova')).toBe(true);
  });

  const chamar = (imp: Importador) => imp.porta(new Request('http://banco/functions/v1/guru-importar', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-guru-secret': ENV.GURU_PROCESSADOR_SECRET },
    body: JSON.stringify({ dias: 30, reiniciar: true }),
  }));

  it('a resposta soma as páginas da chamada e mantém os campos antigos', async () => {
    const banco = bancoFalso({ 'tx-igual': 'approved', 'tx-mudou': 'approved' });
    const imp = carregarImportador(() => banco.admin, [
      { data: [venda('tx-nova-1', 'approved'), venda('tx-igual', 'approved')], next_cursor: 'pagina-1' },
      { data: [venda('tx-nova-2', 'approved'), venda('tx-mudou', 'refunded')] },
    ]);
    const corpo = await (await chamar(imp)).json();
    expect(corpo).toMatchObject({
      ok: true, terminou: true,
      importadas_nesta_chamada: 4,
      novas_nesta_chamada: 2,
      status_mudou_nesta_chamada: 1,
      total_vendas: 4,
    });
  });

  it('uma página sem a conferência deixa a contagem da chamada em null, nunca um número menor', async () => {
    const banco = bancoFalso({}, { leituraFalha: true });
    const imp = carregarImportador(() => banco.admin, [{ data: [venda('tx-nova', 'approved')] }]);
    const erro = vi.spyOn(console, 'error').mockImplementation(() => {});
    const corpo = await (await chamar(imp)).json();
    erro.mockRestore();
    expect(corpo.ok).toBe(true);
    expect(corpo.importadas_nesta_chamada).toBe(1);
    expect(corpo.novas_nesta_chamada).toBeNull();
    expect(corpo.status_mudou_nesta_chamada).toBeNull();
  });
});

// ── A tela ────────────────────────────────────────────────────────────────

const resposta = (data: Partial<ResultadoDaBusca>) => ({ data, error: null });

describe('importarVendas: as chamadas encadeadas', () => {
  beforeEach(() => { invoke.mockReset(); });

  it('soma as vendas novas e as situações atualizadas de todas as chamadas', async () => {
    invoke
      .mockResolvedValueOnce(resposta({ ok: true, terminou: false, importadas_nesta_chamada: 30, novas_nesta_chamada: 2, status_mudou_nesta_chamada: 1 }))
      .mockResolvedValueOnce(resposta({ ok: true, terminou: true, importadas_nesta_chamada: 5, novas_nesta_chamada: 1, status_mudou_nesta_chamada: 0 }));
    const r = await importarVendas(30);
    expect(invoke).toHaveBeenCalledTimes(2);
    expect(invoke.mock.calls[0]).toEqual(['guru-importar', { body: { dias: 30, reiniciar: true } }]);
    expect(invoke.mock.calls[1]).toEqual(['guru-importar', { body: { dias: 30 } }]);
    expect(r.ok).toBe(true);
    expect(r.novas).toBe(3);
    expect(r.status_mudou).toBe(1);
    // O campo antigo continua o da última chamada, como antes.
    expect(r.importadas_nesta_chamada).toBe(5);
  });

  it('com a função antiga publicada (sem a contagem), a soma fica indefinida', async () => {
    invoke.mockResolvedValueOnce(resposta({ ok: true, terminou: true, importadas_nesta_chamada: 35, total_vendas: 3463 }));
    const r = await importarVendas(30);
    expect(r.novas).toBeUndefined();
    expect(r.status_mudou).toBeUndefined();
  });

  it('uma chamada sem contagem no meio apaga a soma, em vez de somar só uma parte', async () => {
    invoke
      .mockResolvedValueOnce(resposta({ ok: true, terminou: false, novas_nesta_chamada: 2, status_mudou_nesta_chamada: 0 }))
      .mockResolvedValueOnce(resposta({ ok: true, terminou: true, novas_nesta_chamada: null, status_mudou_nesta_chamada: null }));
    const r = await importarVendas(30);
    expect(r.novas).toBeUndefined();
    expect(r.status_mudou).toBeUndefined();
  });
});

describe('avisoDaBusca: a frase depois de buscar', () => {
  it.each([
    [{ novas: 0, status_mudou: 0 }, 'Guru: nenhuma venda nova nos últimos 30 dias.'],
    [{ novas: 1, status_mudou: 0 }, 'Guru: 1 venda nova.'],
    [{ novas: 2, status_mudou: 0 }, 'Guru: 2 vendas novas.'],
    [{ novas: 1, status_mudou: 3 }, 'Guru: 1 venda nova e 3 com situação atualizada.'],
    [{ novas: 0, status_mudou: 1 }, 'Guru: nenhuma venda nova e 1 com situação atualizada.'],
    [{ novas: undefined, status_mudou: undefined }, 'Guru: busca concluída.'],
  ])('%o vira "%s"', (r, frase) => {
    expect(avisoDaBusca(r, 30)).toBe(frase);
  });

  it('nenhuma frase tem travessão, "(s)" nem total da base', () => {
    const casos = [[0, 0], [1, 0], [5, 2], [0, 4]].map(([n, m]) => avisoDaBusca({ novas: n, status_mudou: m }, 30));
    casos.push(avisoDaBusca({}, 30));
    for (const frase of casos) {
      expect(frase).toMatch(/^Guru: /);
      expect(frase).not.toMatch(/[—–]|\(s\)|base/);
    }
  });
});

describe('o botão Atualizar', FOLGA, () => {
  beforeEach(() => { invoke.mockReset(); toast.success.mockClear(); toast.error.mockClear(); });

  const abrir = () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<QueryClientProvider client={qc}><BotaoBuscarVendas /></QueryClientProvider>);
    return screen.getByRole('button', { name: 'Atualizar' });
  };

  it('sem venda nova diz isso, mesmo com o upsert tendo regravado 35 linhas', async () => {
    invoke.mockResolvedValueOnce(resposta({
      ok: true, terminou: true, importadas_nesta_chamada: 35, total_vendas: 3463,
      novas_nesta_chamada: 0, status_mudou_nesta_chamada: 0,
    }));
    fireEvent.click(abrir());
    await waitFor(() => expect(toast.success).toHaveBeenCalledTimes(1));
    expect(toast.success).toHaveBeenCalledWith('Guru: nenhuma venda nova nos últimos 30 dias.');
  });

  it('com venda nova e situação atualizada, conta as duas', async () => {
    invoke.mockResolvedValueOnce(resposta({
      ok: true, terminou: true, importadas_nesta_chamada: 36, novas_nesta_chamada: 1, status_mudou_nesta_chamada: 3,
    }));
    fireEvent.click(abrir());
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Guru: 1 venda nova e 3 com situação atualizada.'));
  });

  it('com a função antiga publicada, nenhum número enganoso', async () => {
    invoke.mockResolvedValueOnce(resposta({ ok: true, terminou: true, importadas_nesta_chamada: 35, total_vendas: 3463 }));
    fireEvent.click(abrir());
    await waitFor(() => expect(toast.success).toHaveBeenCalledTimes(1));
    expect(toast.success).toHaveBeenCalledWith('Guru: busca concluída.');
  });

  it('o erro do Guru aparece como erro, sem aviso de sucesso', async () => {
    invoke.mockResolvedValueOnce(resposta({ ok: false, erro: 'token recusado pela API do Guru' }));
    fireEvent.click(abrir());
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('token recusado pela API do Guru'));
    expect(toast.success).not.toHaveBeenCalled();
  });

  it('o title diz que a busca é só no Guru e que o Kirvano chega pelo webhook', () => {
    const titulo = abrir().getAttribute('title') ?? '';
    expect(titulo).toContain('Busca só no Guru');
    expect(titulo).toContain('As vendas do Kirvano chegam sozinhas pelo webhook.');
    expect(titulo).not.toMatch(/[—–]/);
  });
});
