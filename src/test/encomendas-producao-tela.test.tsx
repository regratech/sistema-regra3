// A Ordem de produção das Encomendas dentro do Regra+ (/encomendas/producao): os mesmos casos das telas de origem
// (os `describe` "ADM: Produção" e "ADM: Ordem de produção 'Por item'" de adm/producao-comanda-relatorio.test.tsx), com
// um servidor de mentira no lugar do repositório local. Só muda a montagem. Ficaram de fora os casos da comanda e do
// Relatório (outras telas). Casos novos do Regra+: o papel `leitura` e os links para as outras telas.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { PRODUTOS_DA_PLANILHA, RECEITAS } from '@/test/fixtures-encomendas/semente';
import { adicionarNaLista, chaveDoIngrediente, porFalta, tirarFalta, tirarOrigem, type FaltasDaProducao, type ItemDaLista } from '@/encomendas/dominio/compras';
import { itensDaComanda } from '@/encomendas/dominio/comandas';
import type { ComandaDaCozinha } from '@/encomendas/dominio/cozinha';
import type { NovoPedido, Pedido } from '@/encomendas/dominio/pedidos';

// Telas pesadas (janelas, tabelas de ingredientes): com a suíte inteira rodando junto, 5 s não bastam.
vi.setConfig({ testTimeout: 20_000 });

const estado = vi.hoisted(() => ({ token: 'token-da-sessao' as string | null }));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: { auth: { getSession: async () => ({ data: { session: estado.token ? { access_token: estado.token } : null } }) } },
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

const { default: ProducaoPage } = await import('@/pages/encomendas/ProducaoPage');

const LIMAO = { produtoId: 'torta-de-limao-com-merengue-tostado-20cm', nome: 'Torta de Limão com Merengue Tostado - 20cm' };
const ALHO = { produtoId: 'torta-mousse-de-alho-poro', nome: 'Torta Mousse de Alho Poró' };
const COMPROVANTE = { nomeDoArquivo: 'comprovante.png', tipo: 'image/png', conteudo: '/api/midia/comprovante/p-1', enviadoEm: '2026-10-06T12:00:00.000Z' };

// ---------- o servidor de mentira (POST /api/repositorio, GET /api/regramais/entrada) ----------

const servidor = {
  pedidos: [] as Pedido[],
  lista: [] as ItemDaLista[],
  faltas: {} as FaltasDaProducao,
  papel: 'adm' as 'adm' | 'leitura',
  chamadas: [] as { grupo: string; metodo: string; args: unknown[] }[],
  falhas: new Map<string, { status: number; mensagem: string }>(),
  /** Quem responde por cada etapa nas comandas (pelo nome da etapa), como o servidor preenche. */
  responsaveis: {} as Record<string, { id: string; nome: string; funcao: string }>,
  /** `compras.adicionar` só termina quando o teste manda. */
  segurarAdicionar: null as null | { liberar: () => void },
};

const json = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status });
const erro = (mensagem: string, status = 400) => json({ erro: mensagem }, status);

function novo(extra: Partial<NovoPedido> = {}): NovoPedido {
  return {
    contaId: 'conta-ana',
    itens: [{ ...LIMAO, modo: 'unidades', quantidade: 1, precoAplicado: 100, valor: 100 }],
    subtotal: 100,
    total: 100,
    formaDePagamento: 'pix',
    comprovante: COMPROVANTE,
    situacaoDoPagamento: 'Confirmado',
    situacaoDaEntrega: 'A preparar',
    dados: { nomeCompleto: 'Ana Souza', email: 'ana@ex.com', whatsapp: '(11) 98765-4321' },
    endereco: { cep: '01234-567', logradouro: 'Rua A', numero: '10', complemento: '', bairro: 'Centro', cidade: 'São Paulo', uf: 'SP' },
    entrega: { tipo: 'entrega', data: '2026-12-24', horario: '10:00–12:00' },
    ...extra,
  };
}
function criar(extra: Partial<NovoPedido> = {}): Pedido {
  const n = servidor.pedidos.length;
  const p: Pedido = { ...novo(extra), id: `p-${n + 1}`, numero: 5400 + n, criadoEm: new Date(Date.UTC(2026, 9, 1 + n, 12)).toISOString() };
  servidor.pedidos.push(p);
  return p;
}

/** As comandas como o servidor as monta: o pedido inteiro, com as etapas das receitas (nenhuma tarefa começou). */
function comandas(): ComandaDaCozinha[] {
  return servidor.pedidos.map((p) => ({
    pedidoId: p.id,
    numero: p.numero,
    cliente: 'Ana',
    situacao: 'em-producao',
    situacaoDaEntrega: p.situacaoDaEntrega,
    itens: itensDaComanda(p, PRODUTOS_DA_PLANILHA, RECEITAS, [], []).map((i) => ({
      ...i,
      etapas: i.etapas.map((e) => (servidor.responsaveis[e.nome] ? { ...e, responsavel: servidor.responsaveis[e.nome] } : e)),
    })),
    pronta: false,
  }));
}

const chamadasDe = (metodo: string) => servidor.chamadas.filter((c) => c.metodo === metodo);

async function repositorio(grupo: string, metodo: string, args: unknown[]): Promise<Response> {
  servidor.chamadas.push({ grupo, metodo, args });
  const falha = servidor.falhas.get(`${grupo}.${metodo}`);
  if (falha) return erro(falha.mensagem, falha.status);
  const resposta = (resultado: unknown) => json(resultado === undefined ? { vazio: true, versao: 1 } : { resultado, versao: 1 });
  if (grupo === 'pedidos' && metodo === 'listar') return resposta(servidor.pedidos);
  if (grupo === 'produtos' && metodo === 'listar') return resposta(PRODUTOS_DA_PLANILHA);
  if (grupo === 'receitas' && metodo === 'listar') return resposta(RECEITAS);
  if (grupo === 'precos' && metodo === 'obter') return resposta({});
  if (grupo === 'tarefas' && metodo === 'comandas') return resposta(comandas());
  if (grupo === 'compras') {
    if (metodo === 'listar') return resposta(servidor.lista);
    if (metodo === 'faltas') return resposta(servidor.faltas);
    if (metodo === 'adicionar') {
      const [ingrediente, origem] = args as [{ nome: string; unidade: string; quantidade: number }, string];
      if (servidor.segurarAdicionar) await new Promise<void>((ok) => (servidor.segurarAdicionar!.liberar = ok));
      servidor.lista = adicionarNaLista(servidor.lista, ingrediente, origem);
      servidor.faltas = porFalta(servidor.faltas, origem, chaveDoIngrediente(ingrediente.nome, ingrediente.unidade));
      return resposta(undefined);
    }
    if (metodo === 'removerOrigem') {
      const [chave, origem, unidade] = args as [string, string, string | undefined];
      servidor.lista = tirarOrigem(servidor.lista, chave, origem, unidade);
      const linhas = (servidor.faltas[origem] ?? []).filter((c) => (unidade === undefined ? c.split('|')[0] === chave : c === chaveDoIngrediente(chave, unidade)));
      servidor.faltas = linhas.reduce((f, c) => tirarFalta(f, origem, c), servidor.faltas);
      return resposta(undefined);
    }
  }
  return erro(`Método desconhecido: ${grupo}.${metodo}`, 404);
}

const fetchFalso = vi.fn(async (url: string, init?: RequestInit) => {
  const caminho = new URL(url).pathname;
  if (caminho === '/api/regramais/entrada') {
    return json({ loja: { id: 'l1', nome: 'Festa Salva', endereco: 'menu.festasalva.com.br/festa-salva' }, papel: servidor.papel, plataforma: false });
  }
  if (caminho === '/api/repositorio') {
    const { grupo, metodo, args } = JSON.parse(String(init?.body));
    return repositorio(grupo, metodo, args);
  }
  return erro('Não encontrado.', 404);
});

// ---------- montagem e atalhos ----------

function LocalAtual() {
  const { pathname, search } = useLocation();
  return <p data-testid="local">{pathname + search}</p>;
}

function montar(inicial = '/encomendas/producao') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const tela = render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[inicial]}>
        <Routes>
          <Route path="/encomendas/producao" element={<><LocalAtual /><ProducaoPage /></>} />
          <Route path="/encomendas/cozinha" element={<><LocalAtual /><p>COZINHA</p></>} />
          <Route path="/encomendas/compras" element={<><LocalAtual /><p>COMPRAS</p></>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return { ...tela, qc };
}

/** O papel da entrada já aplicado (sem isso, "sem botão" também é verdade enquanto o papel carrega). */
async function esperarOPapel(qc: QueryClient, papel: 'adm' | 'leitura') {
  await waitFor(() => expect(qc.getQueryState(['encomendas', 'entrada', 'u1'])?.status).toBe('success'));
  expect(qc.getQueryData<{ papel: string }>(['encomendas', 'entrada', 'u1'])?.papel).toBe(papel);
}

beforeEach(() => {
  servidor.pedidos = [];
  servidor.lista = [];
  servidor.faltas = {};
  servidor.papel = 'adm';
  servidor.chamadas = [];
  servidor.falhas = new Map();
  servidor.segurarAdicionar = null;
  servidor.responsaveis = {};
  estado.token = 'token-da-sessao';
  fetchFalso.mockClear();
  vi.stubGlobal('fetch', fetchFalso);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const rotuloDoNumero = (n: number) => `#${String(n).padStart(4, '0')}`;
/** O pedido na Ordem de Produção. */
const pedidoNaLista = async (numero: number) => within(await screen.findByRole('list', { name: 'Pedidos em produção' })).getByRole('listitem', { name: `Pedido ${rotuloDoNumero(numero)}` });
/** Clicar no pedido abre a janela dele; devolve a tabela de ingredientes da janela. */
async function abrirPedido(numero: number) {
  fireEvent.click(within(await pedidoNaLista(numero)).getByRole('button'));
  return within(await screen.findByRole('dialog')).getAllByRole('table', { name: /^Ingredientes e materiais: / })[0];
}
const clicar = (el: Element) => fireEvent.click(el);

// ================= "ADM: Produção" =================

describe('Produção', () => {
  it('lista os pedidos com pagamento confirmado não entregues; cada um abre com os ingredientes dele; sem título repetido, sem <select>', async () => {
    const a = criar();
    const b = criar({ itens: [{ ...LIMAO, modo: 'unidades', quantidade: 2, precoAplicado: 100, valor: 200 }] });
    const c = criar({ itens: [{ ...ALHO, modo: 'unidades', quantidade: 3, precoAplicado: 100, valor: 300 }], entrega: { tipo: 'entrega', data: '2026-12-31' } });
    const d = criar({ entrega: undefined, situacaoDaEntrega: 'Pronto' });
    const entregue = criar({ situacaoDaEntrega: 'Entregue' });
    // pagamento ainda não confirmado (comprovante enviado ou em análise): fica fora
    const enviado = criar({ situacaoDoPagamento: 'Comprovante enviado' });
    const excluido = criar({ excluidoEm: '2026-12-02T00:00:00.000Z' });
    montar();

    expect(await screen.findByRole('list', { name: 'Pedidos em produção' })).toBeInTheDocument();
    // a página não centraliza e o título mora no cabeçalho do Regra+
    const pagina = document.querySelector('.max-w-7xl')!;
    expect(pagina).toHaveClass('px-4', 'md:px-8');
    expect(pagina).not.toHaveClass('mx-auto');
    expect(screen.queryByRole('heading', { level: 1 })).toBeNull();
    expect(document.querySelector('select')).toBeNull();

    expect(screen.getByText('Entram na produção os pedidos com pagamento confirmado. Cada pedido vai inteiro para a cozinha.')).toBeInTheDocument();
    const numeros = within(screen.getByRole('list', { name: 'Pedidos em produção' })).getAllByRole('listitem').map((l) => l.getAttribute('aria-label'));
    expect(numeros).toEqual([a, b, c, d].map((p) => `Pedido ${rotuloDoNumero(p.numero)}`));
    for (const fora of [entregue, enviado, excluido]) expect(numeros).not.toContain(`Pedido ${rotuloDoNumero(fora.numero)}`);
    expect(await pedidoNaLista(b.numero)).toHaveTextContent('2 unidades · Torta de Limão');
    expect(await pedidoNaLista(b.numero)).toHaveTextContent('Entrega · qui, 24/12 · 10:00–12:00');

    // a janela do pedido: 2 tortas de 1.050 g de uma receita de 1.800 g: açúcar 560 g, claras 140 g
    expect(screen.queryByRole('table', { name: /Ingredientes e materiais/ })).not.toBeInTheDocument();
    const ingredientes = await abrirPedido(b.numero);
    expect(within(screen.getByRole('dialog')).getByRole('heading', { name: `Produto: ${LIMAO.nome} 2 unidades` })).toBeInTheDocument();
    expect(within(within(ingredientes).getByRole('row', { name: /Açúcar refinado/ })).getByText('560 g')).toBeInTheDocument();
    expect(within(within(ingredientes).getByRole('row', { name: /Claras/ })).getByText('140 g')).toBeInTheDocument();
    expect(within(screen.getByRole('dialog')).getByText(/Custo estimado do pedido:/)).toBeInTheDocument();

    const fechar = within(screen.getByRole('dialog')).getAllByRole('button', { name: 'Fechar' });
    clicar(fechar[fechar.length - 1]);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'Imprimir' })).toBeInTheDocument();
  });

  it('pedido antigo por pessoa fica fora da lista de compras e leva o aviso', async () => {
    const p = criar({
      itens: [
        { ...LIMAO, modo: 'unidades', quantidade: 2, precoAplicado: 100, valor: 200 },
        { ...LIMAO, modo: 'pessoas', quantidade: 20, precoAplicado: 10, valor: 200 },
      ],
    });
    montar();
    expect(await pedidoNaLista(p.numero)).toHaveTextContent('20 pessoas');
    // só as 2 unidades entram: açúcar 560 g
    const ingredientes = await abrirPedido(p.numero);
    expect(within(screen.getByRole('dialog')).getByText('Pedido antigo por pessoa: fica fora da lista de compras.')).toBeInTheDocument();
    expect(within(within(ingredientes).getByRole('row', { name: /Açúcar refinado/ })).getByText('560 g')).toBeInTheDocument();
  });

  it('um bloco por produto ("Produto: …"): ingredientes, quantidades e etapas de cada um, sem misturar; o ingrediente comum não é contado duas vezes na Lista de compras', async () => {
    const p = criar({
      itens: [
        { ...LIMAO, modo: 'unidades', quantidade: 2, precoAplicado: 100, valor: 200 },
        { ...ALHO, modo: 'unidades', quantidade: 1, precoAplicado: 100, valor: 100 },
      ],
    });
    montar();
    await abrirPedido(p.numero);
    const janela = within(await screen.findByRole('dialog'));
    // um bloco por produto, na ordem do pedido, cada um com o seu título
    expect(janela.getAllByRole('region', { name: /^Produto: / }).map((b) => b.querySelector('h3')!.textContent)).toEqual([`Produto: ${LIMAO.nome}2 unidades`, `Produto: ${ALHO.nome}1 unidade`]);
    const limao = within(janela.getByRole('table', { name: `Ingredientes e materiais: ${LIMAO.nome}` }));
    const alho = within(janela.getByRole('table', { name: `Ingredientes e materiais: ${ALHO.nome}` }));
    // cada bloco só com o que é dele: as claras só no limão
    expect(within(limao.getByRole('row', { name: /Claras/ })).getByText('140 g')).toBeInTheDocument();
    expect(alho.queryByRole('row', { name: /Claras/ })).toBeNull();
    // a manteiga aparece nos dois, cada um com a sua quantidade (116,7 g e 147 g), nunca a soma
    expect(within(limao.getByRole('row', { name: /Manteiga sem sal/i })).getByText('116,7 g')).toBeInTheDocument();
    expect(within(alho.getByRole('row', { name: /manteiga sem sal/i })).getByText('147 g')).toBeInTheDocument();
    // as etapas de cada produto ficam no bloco dele
    expect(janela.getByRole('list', { name: `Etapas de produção: ${LIMAO.nome}` })).toBeInTheDocument();
    expect(janela.getByRole('list', { name: `Etapas de produção: ${ALHO.nome}` })).toBeInTheDocument();

    // marcar a manteiga num bloco marca nos dois e vai uma vez só para a lista (com a soma do pedido)
    clicar(limao.getByRole('checkbox', { name: /^Falta: manteiga sem sal$/i }));
    await waitFor(() => expect(alho.getByRole('checkbox', { name: /^Falta: manteiga sem sal$/i })).toBeChecked());
    const manteiga = servidor.lista.filter((i) => i.chave === 'manteiga sem sal');
    expect(manteiga).toHaveLength(1);
    expect(manteiga[0].partes).toHaveLength(1);
    expect(manteiga[0].partes[0].quantidade).toBeCloseTo(116.6667 + 147, 0);
    expect(chamadasDe('adicionar')).toHaveLength(1);
  });

  it('sem pedido para produzir (só na lixeira ou já entregue), avisa', async () => {
    criar({ situacaoDaEntrega: 'Entregue' });
    criar({ entrega: undefined, excluidoEm: '2026-12-02T00:00:00.000Z' });
    montar();
    expect(await screen.findByText('Nenhum pedido para produzir.')).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Pedidos em produção' })).not.toBeInTheDocument();
  });

  it('"Ver a comanda" leva à cozinha com o pedido; "Ver lista de compras" leva à lista de compras', async () => {
    const p = criar();
    montar();
    await abrirPedido(p.numero);
    const janela = within(await screen.findByRole('dialog'));
    expect(janela.getByRole('link', { name: 'Ver a comanda' })).toHaveAttribute('href', `/encomendas/cozinha?pedido=${p.id}`);
    expect(janela.getByRole('link', { name: 'Ver lista de compras' })).toHaveAttribute('href', '/encomendas/compras');
    clicar(janela.getByRole('link', { name: 'Ver a comanda' }));
    expect(await screen.findByText('COZINHA')).toBeInTheDocument();
    expect(screen.getByTestId('local')).toHaveTextContent(`/encomendas/cozinha?pedido=${p.id}`);
  });

  it('o aviso de falha ao carregar, quando a lista de pedidos não chega', async () => {
    criar();
    servidor.falhas.set('pedidos.listar', { status: 500, mensagem: 'Sem conexão.' });
    montar();
    expect(await screen.findByText('Não foi possível carregar a produção.')).toBeInTheDocument();
  });

  it('marcar e desmarcar todos como faltando, na janela do pedido, vai pelos mesmos métodos da origem', async () => {
    const p = criar();
    montar();
    await abrirPedido(p.numero);
    clicar(await screen.findByRole('button', { name: 'Marcar todos como faltando' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Desmarcar todos' })).toBeInTheDocument());
    expect(chamadasDe('adicionar').length).toBeGreaterThan(1);
    expect(chamadasDe('adicionar')[0].args[1]).toBe(`pedido:${p.id}`);
    clicar(screen.getByRole('button', { name: 'Desmarcar todos' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Desmarcar todos' })).toBeNull());
    expect(servidor.lista).toEqual([]);
    expect(chamadasDe('removerOrigem')[0].args[1]).toBe(`pedido:${p.id}`);
  });
});

// ================= "ADM: Ordem de produção 'Por item'" =================

describe('Ordem de produção "Por item" (pedido da dona de 16/10/2026)', () => {
  const visoes = () => within(screen.getByRole('group', { name: 'Ver a produção' }));
  const itemNaLista = async (nome: string) => within(await screen.findByRole('list', { name: 'Produtos em produção' })).getByRole('listitem', { name: nome });

  it('"Por pedido" (como hoje) e "Por item": agrupa os pedidos confirmados por produto, soma as unidades, diz quais pedidos e mostra os ingredientes do total', async () => {
    const a = criar({
      itens: [
        { ...LIMAO, modo: 'unidades', quantidade: 1, precoAplicado: 100, valor: 100 },
        { ...ALHO, modo: 'unidades', quantidade: 1, precoAplicado: 100, valor: 100 },
      ],
    });
    const b = criar();
    // sem pagamento confirmado fica fora, como no "Por Pedido"
    criar({ itens: [{ ...LIMAO, modo: 'unidades', quantidade: 5, precoAplicado: 100, valor: 500 }], situacaoDoPagamento: 'Comprovante enviado' });
    montar();
    await screen.findByRole('list', { name: 'Pedidos em produção' });
    // a escolha fica no alto; começa em "Por Pedido"
    expect(visoes().getAllByRole('button').map((x) => [x.textContent, x.getAttribute('aria-pressed')])).toEqual([
      ['Por pedido', 'true'],
      ['Por item', 'false'],
    ]);

    clicar(visoes().getByRole('button', { name: 'Por item' }));
    expect(visoes().getByRole('button', { name: 'Por item' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByRole('list', { name: 'Pedidos em produção' })).toBeNull();
    const nomes = within(screen.getByRole('list', { name: 'Produtos em produção' })).getAllByRole('listitem').map((l) => l.getAttribute('aria-label'));
    expect(nomes).toEqual([LIMAO.nome, ALHO.nome].sort((x, y) => x.localeCompare(y, 'pt-BR')));
    // a Torta de Limão: 1 unidade em cada pedido = 2 unidades, com os dois pedidos
    const limao = within(await itemNaLista(LIMAO.nome));
    expect(limao.getByRole('heading', { name: `${LIMAO.nome} · 2 unidades` })).toBeInTheDocument();
    expect(limao.getByText(`Pedidos: ${rotuloDoNumero(a.numero)} (1), ${rotuloDoNumero(b.numero)} (1)`)).toBeInTheDocument();
    // os ingredientes do total (2 tortas): açúcar 560 g, claras 140 g (a mesma conta do pedido de 2 tortas)
    const tabela = within(limao.getByRole('table', { name: `Ingredientes e materiais: ${LIMAO.nome}` }));
    expect(within(tabela.getByRole('row', { name: /Açúcar refinado/ })).getByText('560 g')).toBeInTheDocument();
    expect(within(tabela.getByRole('row', { name: /Claras/ })).getByText('140 g')).toBeInTheDocument();
    expect(within(await itemNaLista(ALHO.nome)).getByRole('heading', { name: `${ALHO.nome} · 1 unidade` })).toBeInTheDocument();
  });

  it('a Falta "Por item" vai para a Lista de compras com a origem do produto, sem repetir o que um pedido já mandou; a visão fica no endereço (?visao=item)', async () => {
    const a = criar();
    const b = criar();
    // "Por Pedido", o pedido A já mandou o açúcar (280 g) e os dois já mandaram as claras
    servidor.lista = adicionarNaLista(servidor.lista, { nome: 'Açúcar refinado', unidade: 'g', quantidade: 280 }, `pedido:${a.id}`);
    servidor.faltas = porFalta(servidor.faltas, `pedido:${a.id}`, chaveDoIngrediente('Açúcar refinado', 'g'));
    for (const p of [a, b]) {
      servidor.lista = adicionarNaLista(servidor.lista, { nome: 'Claras', unidade: 'g', quantidade: 70 }, `pedido:${p.id}`);
      servidor.faltas = porFalta(servidor.faltas, `pedido:${p.id}`, chaveDoIngrediente('Claras', 'g'));
    }
    montar('/encomendas/producao?visao=item');
    const limao = within(await itemNaLista(LIMAO.nome));
    expect(visoes().getByRole('button', { name: 'Por item' })).toHaveAttribute('aria-pressed', 'true');

    // as claras já foram pelos dois pedidos: aparecem marcadas, e é "Por Pedido" que se desfaz
    const claras = await limao.findByRole('checkbox', { name: 'Falta: Claras' });
    expect(claras).toBeChecked();
    expect(claras).toBeDisabled();

    // o açúcar: só a parte do pedido B (280 g) entra, com a origem do produto
    clicar(limao.getByRole('checkbox', { name: 'Falta: Açúcar refinado' }));
    await waitFor(() => expect(limao.getByRole('checkbox', { name: 'Falta: Açúcar refinado' })).toBeChecked());
    await waitFor(() => expect(limao.getByRole('checkbox', { name: 'Falta: Açúcar refinado' })).not.toHaveAttribute('aria-busy'));
    const acucar = servidor.lista.find((i) => i.chave === 'acucar refinado')!;
    expect(acucar.partes.map((p) => [p.origem, p.quantidade])).toEqual([
      [`pedido:${a.id}`, 280],
      [`produto:${LIMAO.produtoId}`, 280],
    ]);
    // desmarcar tira só a origem do produto
    clicar(limao.getByRole('checkbox', { name: 'Falta: Açúcar refinado' }));
    await waitFor(() => expect(limao.getByRole('checkbox', { name: 'Falta: Açúcar refinado' })).not.toBeChecked());
    expect(servidor.lista.find((i) => i.chave === 'acucar refinado')!.partes.map((p) => p.origem)).toEqual([`pedido:${a.id}`]);

    // voltar para "Por Pedido" mostra os pedidos de novo
    clicar(visoes().getByRole('button', { name: 'Por pedido' }));
    expect(await screen.findByRole('list', { name: 'Pedidos em produção' })).toBeInTheDocument();
    expect(screen.getByTestId('local')).toHaveTextContent('/encomendas/producao');
    expect(screen.getByTestId('local')).not.toHaveTextContent('visao');
  });

  it('"Por item": a caixa clicada já fica marcada enquanto grava e as outras não apagam (a "piscada" de 16/10/2026)', async () => {
    criar();
    // a gravação demora (como na internet): só termina quando o teste soltar
    servidor.segurarAdicionar = { liberar: () => undefined };
    montar('/encomendas/producao?visao=item');
    const limao = within(await itemNaLista(LIMAO.nome));
    const acucar = await limao.findByRole('checkbox', { name: 'Falta: Açúcar refinado' });
    clicar(acucar);
    // gravando: já marcada, e as outras continuam livres
    expect(acucar).toBeChecked();
    expect(limao.getByRole('checkbox', { name: 'Falta: Claras' })).toBeEnabled();
    // clicar de novo enquanto grava não desfaz
    clicar(acucar);
    expect(acucar).toBeChecked();
    await waitFor(() => expect(chamadasDe('adicionar')).toHaveLength(1));
    servidor.segurarAdicionar.liberar();
    await waitFor(() => expect(acucar).not.toHaveAttribute('aria-busy'));
    expect(limao.getByRole('checkbox', { name: 'Falta: Açúcar refinado' })).toBeChecked();
    expect(chamadasDe('adicionar')).toHaveLength(1);
  });

  it('"Por item": se não grava, avisa e a caixa volta ao que o servidor tem', async () => {
    criar();
    servidor.falhas.set('compras.adicionar', { status: 500, mensagem: 'Falhou.' });
    montar('/encomendas/producao?visao=item');
    const limao = within(await itemNaLista(LIMAO.nome));
    clicar(await limao.findByRole('checkbox', { name: 'Falta: Açúcar refinado' }));
    expect(await screen.findByText('Não foi possível salvar.')).toBeInTheDocument();
    await waitFor(() => expect(limao.getByRole('checkbox', { name: 'Falta: Açúcar refinado' })).not.toBeChecked());
  });
});

// ================= o responsável de cada etapa =================

describe('Produção: o responsável das etapas', () => {
  // copiado de adm/cozinha.test.tsx das Encomendas (o responsável vem nas comandas do servidor)
  const BASE = 'Base doce assada 25cm';
  const MONTAGEM = 'Torta de limão com merengue tostado';

  it('a Ordem de produção mostra, no bloco de cada produto, as etapas com o responsável de cada uma', async () => {
    servidor.responsaveis = { [BASE]: { id: 'm-bia', nome: 'Bia Lima', funcao: 'Confeiteira' } };
    const p = criar();
    montar();
    await abrirPedido(p.numero);
    const bloco = within(await screen.findByRole('region', { name: `Produto: ${LIMAO.nome} 1 unidade` }));
    const etapas = within(bloco.getByRole('list', { name: `Etapas de produção: ${LIMAO.nome}` }));
    expect(etapas.getAllByRole('listitem').map((l) => l.getAttribute('aria-label'))).toEqual([BASE, 'Creme de limão', 'Merengue', MONTAGEM]);
    expect(etapas.getByRole('listitem', { name: BASE })).toHaveTextContent('Responsável: Bia Lima');
    expect(etapas.getByRole('listitem', { name: 'Merengue' })).toHaveTextContent('Sem responsável');
  });
});

// ================= o papel "leitura" =================

describe('Produção: leitura', () => {
  it('vê os pedidos, os ingredientes e as etapas, mas não tem caixas de falta nem botões que gravam', async () => {
    servidor.papel = 'leitura';
    const p = criar();
    const { qc } = montar();
    await abrirPedido(p.numero);
    const janela = within(await screen.findByRole('dialog'));
    await esperarOPapel(qc, 'leitura');
    expect(janela.getAllByRole('table', { name: /^Ingredientes e materiais: / }).length).toBeGreaterThan(0);
    expect(janela.getByText(/Custo estimado do pedido:/)).toBeInTheDocument();
    expect(janela.getByRole('list', { name: `Etapas de produção: ${LIMAO.nome}` })).toBeInTheDocument();
    expect(janela.queryByRole('checkbox')).toBeNull();
    expect(janela.queryByRole('button', { name: 'Marcar todos como faltando' })).toBeNull();
    expect(janela.queryByRole('button', { name: 'Desmarcar todos' })).toBeNull();
    // ver a comanda e a lista de compras continuam: são só links
    expect(janela.getByRole('link', { name: 'Ver a comanda' })).toBeInTheDocument();
    expect(janela.getByRole('link', { name: 'Ver lista de compras' })).toBeInTheDocument();
    expect(chamadasDe('adicionar')).toHaveLength(0);
  });

  it('"Por item" também sem caixas de falta', async () => {
    servidor.papel = 'leitura';
    criar();
    const { qc } = montar('/encomendas/producao?visao=item');
    const limao = within(await screen.findByRole('listitem', { name: LIMAO.nome }));
    await esperarOPapel(qc, 'leitura');
    expect(limao.getByRole('table', { name: `Ingredientes e materiais: ${LIMAO.nome}` })).toBeInTheDocument();
    expect(limao.getAllByText('Disponível').length).toBeGreaterThan(0);
    expect(screen.queryByRole('checkbox')).toBeNull();
  });
});

// ================= a impressão =================

describe('Produção: impressão', () => {
  it('na impressão sai o título "Ordem de produção" (um h2 que só aparece no papel; o da tela fica no cabeçalho do Regra+)', async () => {
    criar();
    montar();
    await screen.findByRole('list', { name: 'Pedidos em produção' });
    const titulo = screen.getByRole('heading', { level: 2, name: 'Ordem de produção' });
    expect(titulo).toHaveClass('hidden', 'print:block');
    expect(screen.queryByRole('heading', { level: 1 })).toBeNull();
  });

  it('a visão escolhida tem a letra legível: nunca o laranja do texto sobre o laranja do fundo', async () => {
    criar();
    montar();
    const escolhida = await screen.findByRole('button', { name: 'Por pedido', pressed: true });
    expect(escolhida).toHaveClass('bg-accent', 'text-accent-foreground');
    expect(escolhida).not.toHaveClass('text-primary');
  });

  it('o botão Imprimir chama a impressão; o que sai tem um bloco por pedido, com os ingredientes de cada produto e o estado de cada um', async () => {
    const imprimir = vi.fn();
    vi.stubGlobal('print', imprimir);
    const p = criar({ itens: [{ ...LIMAO, modo: 'unidades', quantidade: 2, precoAplicado: 100, valor: 200 }] });
    montar();
    await screen.findByRole('list', { name: 'Pedidos em produção' });
    clicar(screen.getByRole('button', { name: 'Imprimir' }));
    expect(imprimir).toHaveBeenCalledTimes(1);
    const folha = screen.getByTestId('producao-impressa');
    expect(folha).toHaveClass('hidden', 'print:block');
    expect(within(folha).getByRole('heading', { name: new RegExp(`^Pedido ${rotuloDoNumero(p.numero)}`) })).toBeInTheDocument();
    const tabela = within(folha).getByRole('table', { name: `Ingredientes do pedido ${rotuloDoNumero(p.numero)}: ${LIMAO.nome}` });
    expect(within(within(tabela).getByRole('row', { name: /Açúcar refinado/ })).getByText('Disponível')).toBeInTheDocument();
    // a lista da tela e a escolha de visão não saem na impressão
    expect(screen.getByRole('list', { name: 'Pedidos em produção' })).toHaveClass('print:hidden');
    expect(screen.getByRole('group', { name: 'Ver a produção' }).parentElement).toHaveClass('print:hidden');
  });
});

