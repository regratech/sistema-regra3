// A Caixa de entrada dentro do Regra+ (CaixaDeEntradaPage e o sino): os casos da loja de adm/caixa-de-entrada.test.tsx,
// de `AnexosDoAviso` em adm/anexos-do-aviso.test.tsx e o "Ver produto" do aviso, com um servidor de mentira na forma das
// rotas de server/app.ts e server/caixa-de-entrada.ts. Novo aviso, Novidades e Compartilhar são da Administração geral.
// Casos novos do Regra+: o que é relido, o anexo que não carrega ou vence, a releitura que falha e o papel `leitura`.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { PRODUTOS_DA_PLANILHA, RECEITAS } from '@/test/fixtures-encomendas/semente';
import { ENDERECO_DAS_ENCOMENDAS } from '@/encomendas/dados/api';
import type { AvisoDaPlataforma, ItemDoBuffet } from '@/encomendas/dominio/caixa-de-entrada';
import { emFrase } from '@/encomendas/dominio/titulo';

vi.setConfig({ testTimeout: 20_000 });

vi.mock('@/integrations/supabase/client', () => ({
  supabase: { auth: { getSession: async () => ({ data: { session: { access_token: 'token-da-sessao', user: { id: 'u1' } } } }) } },
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

const { default: CaixaDeEntradaPage } = await import('@/pages/encomendas/CaixaDeEntradaPage');
const { default: SinoDaCaixa } = await import('@/encomendas/telas/caixa/sino-da-caixa');
const { CHAVE_DA_CAIXA, esquecerALojaLigada } = await import('@/encomendas/dados/caixa-de-entrada');

const COPIADO = PRODUTOS_DA_PLANILHA[0];
const RECEITA_COPIADA = RECEITAS[0];
const LOJA_REGRA_3 = '00000000-0000-4000-8000-000000000001';
const SEM_A_COPIA = 'Este item não está mais na sua loja. Para ter a versão do Festa salva, copie de novo em "Modelos festa salva".';
const ATUALIZAR = 'Atualizar com a versão do Festa salva';

// ---------- o servidor de mentira ----------

interface Pedido { caminho: string; metodo: string; corpo?: Record<string, unknown>; keepalive?: boolean }
const inicio = () => ({
  papel: 'adm' as 'adm' | 'leitura',
  plataforma: false,
  lojaId: 'l1',
  /** A entrada só responde quando esta promessa termina. */
  entradaPresa: undefined as Promise<void> | undefined,
  semVinculo: false,
  pedidos: [] as Pedido[],
  avisos: [AVISO] as AvisoDaPlataforma[],
  itens: [ESGOTOU, PEDIDO] as ItemDoBuffet[],
  lidas: new Set<string>(),
  atualizados: new Set<string>(),
  noBuffet: new Set([COPIADO.id, RECEITA_COPIADA.id]),
  caixaFalha: false,
  marcarTodasFalha: false,
  /** Os anexos que a rota não acha mais. */
  anexosApagados: new Set<string>(),
  enderecosDados: 0,
});

const AVISO: AvisoDaPlataforma = { id: 'a1', tipo: 'aviso', titulo: 'Modelos de Natal', texto: 'Chegaram os modelos de Natal.', em: '2026-11-08T12:00:00.000Z' };
const PEDIDO: ItemDoBuffet = { id: 'i1', tipo: 'pedido-novo', em: '2026-11-09T10:00:00.000Z', pedidoId: 'p1', numero: 5401 };
const ESGOTOU: ItemDoBuffet = { id: 'i2', tipo: 'produto-esgotado', em: '2026-11-09T11:00:00.000Z', produtoId: 'beef-wellington', produto: 'Beef Wellington' };
const comModelo = (id: string, tipo: string, item: 'produto' | 'receita', itemId: string): AvisoDaPlataforma => ({
  id,
  tipo,
  titulo: `Novidade ${id}`,
  texto: `Texto ${id}`,
  em: '2026-11-09T09:30:00.000Z',
  acao: { tipo: 'atualizar-modelo', item, id: itemId, nome: itemId },
});
const COM_ANEXOS: AvisoDaPlataforma = {
  id: 'a1',
  tipo: 'aviso',
  titulo: 'Fotos do Natal',
  texto: 'Veja os anexos.',
  em: '2026-11-11T12:00:00.000Z',
  anexos: [
    { id: 'f1', tipo: 'foto', mime: 'image/webp', tamanho: 10, nome: 'Mesa posta' },
    { id: 'v1', tipo: 'video', mime: 'video/mp4', tamanho: 10 },
    { id: 'l1', tipo: 'link', url: 'https://festasalva.com.br/natal', nome: 'Ver no site' },
    { id: 'p1', tipo: 'arquivo', mime: 'application/pdf', tamanho: 10, nome: 'Catálogo.pdf' },
  ],
};
let servidor = inicio();

const json = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status });
const recusa = (erro: string, status = 400) => json({ erro, acesso: true }, status);

const PRODUTOS = [
  { id: 'torta-nova', nome: 'Torta nova', categoria: 'Tortas' },
  { id: COPIADO.id, nome: COPIADO.nome, categoria: 'Tortas' },
];
const RECEITAS_DOS_MODELOS = [
  { id: 'r-creme', titulo: 'Creme', categoria: 'Bases' },
  { id: RECEITA_COPIADA.id, titulo: RECEITA_COPIADA.titulo, categoria: 'Tortas' },
];
const LIDAS = '/api/caixa-de-entrada/lidas';
const GRAVACOES = [LIDAS, '/api/caixa-de-entrada/atualizar', '/api/caixa-de-entrada/copiar', '/api/produtos-festasalva/importar', '/api/nossos-modelos/receitas/copiar'];

async function rota({ caminho, corpo }: Pedido): Promise<Response> {
  if (GRAVACOES.includes(caminho) && servidor.papel !== 'adm') return recusa('Você não tem permissão para isso.', 403);
  const { avisos, itens, lidas, atualizados, noBuffet } = servidor;
  if (caminho === '/api/caixa-de-entrada') {
    if (servidor.caixaFalha) return json({ erro: 'Não foi possível concluir.' }, 500);
    const festaSalva = avisos.map((a) => ({ ...a, lida: lidas.has(a.id), ...(a.acao && { atualizado: atualizados.has(a.id) }) }));
    const meuBuffet = itens.map((i) => ({ ...i, lida: lidas.has(i.id) }));
    return json({ festaSalva, meuBuffet, naoLidas: [...festaSalva, ...meuBuffet].filter((x) => !x.lida).length });
  }
  if (caminho === LIDAS) {
    if (corpo?.todas === true && servidor.marcarTodasFalha) return json({ erro: 'Não foi possível concluir.' }, 500);
    (corpo?.todas === true ? [...avisos, ...itens].map((x) => x.id) : (corpo?.ids as string[])).forEach((id) => lidas.add(id));
    return json({ ok: true });
  }
  if (caminho === '/api/caixa-de-entrada/atualizar') {
    if (corpo?.id === 'sem-copia') return recusa(SEM_A_COPIA);
    atualizados.add(String(corpo?.id));
    lidas.add(String(corpo?.id));
    return json({ ok: true });
  }
  if (caminho === '/api/caixa-de-entrada/copiar') {
    if (corpo?.id === 'fora') return recusa('Esta receita não existe mais no Festa salva.');
    noBuffet.add(String(avisos.find((a) => a.id === corpo?.id)?.acao?.id));
    return json({ ok: true });
  }
  if (caminho === '/api/produtos-festasalva/importar' || caminho === '/api/nossos-modelos/receitas/copiar') {
    (corpo?.ids as string[]).forEach((id) => noBuffet.add(id));
    return json(caminho.includes('receitas') ? { copiadas: { receitas: 1 } } : { importados: { produtos: 1, receitas: 0, insumos: 0 } });
  }
  if (caminho === '/api/nossos-modelos')
    return json({
      regra3: false,
      produtos: PRODUTOS.map((p) => ({ ...p, natal: true, noBuffet: noBuffet.has(p.id) })),
      receitas: RECEITAS_DOS_MODELOS.map((r) => ({ ...r, noBuffet: noBuffet.has(r.id) })),
      eventos: [],
    });
  if (caminho === '/api/nossos-modelos/produtos/torta-nova')
    return json({ produto: { id: 'torta-nova', nome: 'Torta nova', categoria: 'Tortas', descricao: 'Massa amanteigada', unidadeDeVenda: 'unidade', preco: 50, fotos: [], videos: [] } });
  if (caminho === '/api/nossos-modelos/receitas/r-creme')
    return json({ receita: { id: 'r-creme', titulo: 'Creme', categoria: 'Bases', ingredientes: [{ nome: 'Leite', quantidade: 200, unidade: 'ml' }], passos: ['Misture'] } });
  const anexo = /^\/api\/caixa-de-entrada\/anexos\/([^/]+)\/([^/?]+)(\?endereco=1)?$/.exec(caminho);
  if (anexo) {
    if (servidor.anexosApagados.has(anexo[2])) return json({ erro: 'Arquivo não encontrado' }, 404);
    // cada endereço assinado é outro
    return anexo[3] ? json({ url: `https://arquivos.exemplo/${anexo[1]}/${anexo[2]}?t=${++servidor.enderecosDados}` }) : new Response('%PDF');
  }
  if (caminho === '/api/repositorio') {
    const listas: Record<string, unknown> = {
      'produtos.listar': PRODUTOS_DA_PLANILHA,
      'receitas.listar': RECEITAS,
      'embalagens.listar': [{ id: 'embalagem-da-planilha', nome: 'Embalagem da planilha', custo: 10 }],
      'insumos.listar': [],
      'preparos.listar': [],
      'precos.obter': {},
      'categorias.listar': ['Tortas'],
      'configuracao.obter': {},
    };
    const quem = `${corpo?.grupo}.${corpo?.metodo}`;
    return quem in listas ? json({ resultado: listas[quem], versao: 1 }) : json({ erro: `Método desconhecido: ${quem}` }, 404);
  }
  return json({ erro: 'Endereço não encontrado' }, 404);
}

// fica posto no arquivo todo: uma marca mandada ao desmontar nunca sai para a rede de verdade
vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
  expect(url.startsWith(ENDERECO_DAS_ENCOMENDAS)).toBe(true);
  const caminho = url.slice(ENDERECO_DAS_ENCOMENDAS.length);
  if (caminho === '/api/regramais/entrada') {
    await servidor.entradaPresa;
    if (servidor.semVinculo) return json({ erro: 'Sem loja.', motivo: 'sem-vinculo' }, 403);
    return json({ loja: { id: servidor.lojaId, nome: 'Festa Salva', endereco: 'menu.festasalva.com.br/festa-salva' }, papel: servidor.papel, plataforma: servidor.plataforma });
  }
  const pedido: Pedido = { caminho, metodo: init.method ?? 'GET', ...(init.body != null && { corpo: JSON.parse(String(init.body)) }), ...(init.keepalive && { keepalive: true }) };
  servidor.pedidos.push(pedido);
  return rota(pedido);
});

const pedidosDe = (caminho: string) => servidor.pedidos.filter((p) => p.caminho === caminho);
const lidasGravadas = () => pedidosDe(LIDAS).map((p) => p.corpo);

// ---------- montagem e atalhos ----------

const Onde = () => <output data-testid="onde">{useLocation().pathname}</output>;

/** O sino fica fora das rotas, como no cabeçalho do Regra+. */
function montar(inicial = '/encomendas/caixa-de-entrada') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 60_000 } } });
  const tela = render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[inicial]}>
        <SinoDaCaixa className="h-8 w-8" />
        <Onde />
        <Routes>
          <Route path="/encomendas/caixa-de-entrada" element={<CaixaDeEntradaPage />} />
          <Route path="*" element={null} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return { ...tela, qc };
}

const clicar = (el: Element) => fireEvent.click(el);
const onde = () => screen.getByTestId('onde').textContent;
const esperar = (ms: number) => act(() => new Promise<void>((r) => setTimeout(r, ms)));
async function abrirACaixa() {
  const tela = montar();
  await screen.findByRole('tab', { name: /Festa salva/ });
  await waitFor(() => expect(tela.qc.getQueryState(['encomendas', 'entrada', 'u1'])?.status).toBe('success'));
  return tela;
}
/** Abre um aviso e devolve o cartão dele. */
async function abrirAviso(titulo: RegExp) {
  const botao = await screen.findByRole('button', { name: titulo });
  clicar(botao);
  return within(botao.closest('li')!);
}
const janela = async () => within(await screen.findByRole('dialog'));
async function fechar(j: Awaited<ReturnType<typeof janela>>) {
  clicar(j.getAllByRole('button', { name: 'Fechar' })[0]);
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
}

const TELAS_RELIDAS = ['produtos', 'receitas', 'insumos', 'embalagens'];
const lerAsTelas = (qc: QueryClient) => TELAS_RELIDAS.forEach((t) => qc.setQueryData(['encomendas', t], []));
function esperarTudoRelido(qc: QueryClient) {
  for (const t of TELAS_RELIDAS) expect(qc.getQueryState(['encomendas', t])?.isInvalidated, t).toBe(true);
  expect(qc.getQueryState(['encomendas', 'entrada', 'u1'])?.isInvalidated).toBe(false);
}

beforeEach(() => {
  servidor = inicio();
  // a fila das marcas é do módulo: começa vazia em cada teste
  esquecerALojaLigada(new QueryClient());
});
afterEach(async () => {
  cleanup();
  vi.restoreAllMocks();
  await esperar(30); // a gravação de ao sair termina no teste dela
});

// ================= o sino =================

describe('o sino da caixa', () => {
  it('não pede nada à caixa enquanto a entrada não chega; depois mostra quantas faltam ler e leva à caixa', async () => {
    let soltar!: () => void;
    servidor.entradaPresa = new Promise((r) => (soltar = r));
    montar('/encomendas/pedidos');
    await esperar(50);
    expect(servidor.pedidos).toEqual([]);
    expect(screen.queryByRole('link', { name: /Caixa de entrada/ })).toBeNull();
    soltar();
    const sino = await screen.findByRole('link', { name: 'Caixa de entrada, 3 não lidas' });
    expect(sino).toHaveTextContent('3');
    expect(sino).toHaveClass('h-8', 'w-8');
    expect(pedidosDe('/api/caixa-de-entrada')).toHaveLength(1);
    clicar(sino);
    expect(onde()).toBe('/encomendas/caixa-de-entrada');
    expect(await screen.findByRole('tab', { name: 'Festa salva (1)' })).toBeInTheDocument();
  });

  it('uma só: "1 não lida"; tudo lido: sem número; mais de 99: "99+"', async () => {
    servidor.lidas = new Set(['a1', 'i1']);
    const { qc } = montar('/encomendas');
    expect(await screen.findByRole('link', { name: 'Caixa de entrada, 1 não lida' })).toHaveTextContent('1');
    servidor.lidas.add('i2');
    await act(() => qc.invalidateQueries({ queryKey: CHAVE_DA_CAIXA }));
    expect((await screen.findByRole('link', { name: 'Caixa de entrada' })).textContent).toBe('');
    servidor.itens = Array.from({ length: 120 }, (_, i) => ({ ...PEDIDO, id: `novo-${i}` }));
    await act(() => qc.invalidateQueries({ queryKey: CHAVE_DA_CAIXA }));
    expect(await screen.findByRole('link', { name: 'Caixa de entrada, 120 não lidas' })).toHaveTextContent('99+');
  });

  it('a conta sem loja ligada: nem o sino, nem pedido à caixa', async () => {
    servidor.semVinculo = true;
    const { qc } = montar('/encomendas');
    await waitFor(() => expect(qc.getQueryState(['encomendas', 'entrada', 'u1'])?.status).toBe('error'));
    await esperar(30);
    expect(screen.queryByRole('link', { name: /Caixa de entrada/ })).toBeNull();
    expect(servidor.pedidos).toEqual([]);
  });
});

// ================= a página =================

describe('a caixa de entrada da loja', () => {
  it('as duas abas; abrir um aviso marca como lido e mostra o texto; um item da loja leva ao produto ou à encomenda', async () => {
    const { container } = await abrirACaixa();
    const pagina = container.querySelector('.max-w-7xl')!;
    expect(pagina).toHaveClass('px-4', 'md:px-8');
    expect(pagina).not.toHaveClass('mx-auto');
    expect(screen.queryByRole('heading', { level: 1 })).toBeNull();
    expect(screen.getByRole('tab', { name: 'Festa salva (1)' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.queryByText(AVISO.texto)).toBeNull();
    await abrirAviso(/Modelos de Natal/);
    expect(screen.getByText(AVISO.texto)).toBeInTheDocument();
    // já aparece como lido (o sino também); a marca é gravada logo depois, sem precisar sair da caixa
    expect(await screen.findByRole('link', { name: 'Caixa de entrada, 2 não lidas' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Festa salva' })).toHaveAttribute('aria-selected', 'true');
    await waitFor(() => expect(lidasGravadas()).toEqual([{ ids: ['a1'] }]), { timeout: 5000 });

    clicar(screen.getByRole('tab', { name: 'Minha loja (2)' }));
    const lista = within(screen.getByRole('list', { name: 'Minha loja' }));
    expect(lista.getAllByRole('link').map((l) => l.getAttribute('href'))).toEqual(['/encomendas/produtos/beef-wellington', '/encomendas/pedidos/p1']);
    expect(lista.getByRole('link', { name: /Beef Wellington esgotou/ })).toBeInTheDocument();
    clicar(lista.getByRole('link', { name: /Encomenda nova #5401/ }));
    expect(onde()).toBe('/encomendas/pedidos/p1');
    // sair da caixa: a marca aberta por último vai na hora
    await waitFor(() => expect(lidasGravadas()).toEqual([{ ids: ['a1'] }, { ids: ['i1'] }]));
    expect(await screen.findByRole('link', { name: 'Caixa de entrada, 1 não lida' })).toBeInTheDocument();
  });

  it('abre em "Minha loja" quando só ela tem novidade, e ler o último não troca a aba', async () => {
    servidor.lidas = new Set(['a1']);
    servidor.itens = [{ id: 'i3', tipo: 'pedido-cancelado', em: PEDIDO.em, numero: 77 }];
    await abrirACaixa();
    expect(screen.getByRole('tab', { name: 'Minha loja (1)' })).toHaveAttribute('aria-selected', 'true');
    // sem a encomenda, o item não leva a lugar nenhum, mas fica lido
    clicar(screen.getByRole('button', { name: /Encomenda #77 cancelada/ }));
    expect(await screen.findByRole('tab', { name: 'Minha loja' })).toHaveAttribute('aria-selected', 'true');
  });

  it('uma vez lido, nunca volta a não lido: vale numa sessão nova', async () => {
    const tela = await abrirACaixa();
    await abrirAviso(/Modelos de Natal/);
    await waitFor(() => expect(servidor.lidas.has('a1')).toBe(true), { timeout: 5000 });
    tela.unmount();
    esquecerALojaLigada(new QueryClient());
    await abrirACaixa();
    expect(await screen.findByRole('link', { name: 'Caixa de entrada, 2 não lidas' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Festa salva' })).toBeInTheDocument();
    expect(lidasGravadas()).toEqual([{ ids: ['a1'] }]);
  });

  it('fechar a aba manda as marcas na hora, com keepalive, e elas não vão de novo', async () => {
    servidor.avisos = [AVISO, { ...AVISO, id: 'a2', titulo: 'Horário de Natal' }];
    await abrirACaixa();
    await abrirAviso(/Modelos de Natal/);
    await abrirAviso(/Horário de Natal/);
    window.dispatchEvent(new Event('pagehide'));
    const esperado = [{ caminho: LIDAS, metodo: 'POST', corpo: { ids: ['a1', 'a2'] }, keepalive: true }];
    await waitFor(() => expect(pedidosDe(LIDAS)).toEqual(esperado));
    await esperar(2300);
    expect(pedidosDe(LIDAS)).toEqual(esperado);
  });

  it('ir para o fundo (outra aba, minimizar) também manda na hora', async () => {
    await abrirACaixa();
    await abrirAviso(/Modelos de Natal/);
    document.dispatchEvent(new Event('visibilitychange'));
    await esperar(30);
    expect(lidasGravadas()).toEqual([]); // ainda à vista
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    await waitFor(() => expect(pedidosDe(LIDAS)).toEqual([{ caminho: LIDAS, metodo: 'POST', corpo: { ids: ['a1'] }, keepalive: true }]));
  });

  it('"Marcar todas como lidas" marca as duas abas e o sino fica sem número; a aberta há pouco não vai de novo', async () => {
    await abrirACaixa();
    await abrirAviso(/Modelos de Natal/);
    clicar(screen.getByRole('button', { name: 'Marcar todas como lidas' }));
    expect(await screen.findByRole('link', { name: 'Caixa de entrada' })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Marcar todas como lidas' })).toBeDisabled());
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['Festa salva', 'Minha loja']);
    await esperar(30);
    cleanup();
    await esperar(30);
    expect(lidasGravadas()).toEqual([{ todas: true }]);
  });

  it('"Marcar todas" que falha não esquece o aviso aberto há pouco: ele continua lido e a marca dele vai', async () => {
    servidor.marcarTodasFalha = true;
    await abrirACaixa();
    await abrirAviso(/Modelos de Natal/);
    clicar(screen.getByRole('button', { name: 'Marcar todas como lidas' }));
    await waitFor(() => expect(lidasGravadas()).toEqual([{ todas: true }]));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Marcar todas como lidas' })).toBeEnabled());
    expect(screen.getByRole('tab', { name: 'Festa salva' })).toBeInTheDocument();
    await waitFor(() => expect(lidasGravadas()).toEqual([{ todas: true }, { ids: ['a1'] }]), { timeout: 5000 });
    expect(screen.getByRole('link', { name: 'Caixa de entrada, 2 não lidas' })).toBeInTheDocument();
  });

  it('a caixa vazia: "Nenhuma mensagem no momento." nas duas abas', async () => {
    servidor.avisos = [];
    servidor.itens = [];
    await abrirACaixa();
    expect(screen.getByText('Nenhuma mensagem no momento.')).toBeInTheDocument();
    clicar(screen.getByRole('tab', { name: 'Minha loja' }));
    expect(screen.getByText('Nenhuma mensagem no momento.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Marcar todas como lidas' })).toBeDisabled();
  });

  it('a caixa que não carrega mostra o aviso', async () => {
    servidor.caixaFalha = true;
    montar();
    expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível carregar a caixa de entrada.');
  });

  it('a releitura que falha não tira da tela o aviso aberto', async () => {
    const { qc } = await abrirACaixa();
    await abrirAviso(/Modelos de Natal/);
    servidor.caixaFalha = true;
    await act(() => qc.invalidateQueries({ queryKey: CHAVE_DA_CAIXA }));
    expect(qc.getQueryState(CHAVE_DA_CAIXA)?.status).toBe('error');
    expect(screen.getByText(AVISO.texto)).toBeInTheDocument();
  });

  it('a pessoa da plataforma na loja Regra 3: a dica com o link para os Avisos da Administração geral, em outra aba', async () => {
    servidor.plataforma = true;
    servidor.lojaId = LOJA_REGRA_3;
    await abrirACaixa();
    expect(await screen.findByText('Os avisos para as lojas ficam na Administração geral.')).toBeInTheDocument();
    const link = screen.getByRole('link', { name: 'Ir para Avisos' });
    expect(link).toHaveAttribute('href', 'https://menu.festasalva.com.br/adm/geral/avisos');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    expect(screen.queryByRole('list', { name: 'Festa salva' })).toBeNull();
  });

  it.each([
    ['a pessoa da plataforma em outra loja', true, 'l1'],
    ['o ADM da loja Regra 3 que não é da plataforma', false, LOJA_REGRA_3],
  ])('%s vê os avisos', async (_quem, plataforma, lojaId) => {
    Object.assign(servidor, { plataforma, lojaId });
    await abrirACaixa();
    expect(screen.getByRole('list', { name: 'Festa salva' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Ir para Avisos' })).toBeNull();
  });
});

// ================= o aviso com um produto ou uma receita =================

describe('o aviso com um modelo', () => {
  it('a marca "Conteúdo" no que traz um produto ou uma receita; "Aviso" no só de texto', async () => {
    servidor.avisos = [comModelo('n1', 'novidade', 'produto', 'torta-nova'), AVISO];
    await abrirACaixa();
    const [primeiro, segundo] = within(screen.getByRole('list', { name: 'Festa salva' })).getAllByRole('listitem');
    expect(within(primeiro).getByText('Conteúdo')).toBeInTheDocument();
    expect(within(segundo).getByText('Aviso')).toBeInTheDocument();
  });

  it('"Atualizar" troca a cópia, relê as telas e mostra "Atualizado"; o erro aparece no lugar', async () => {
    servidor.avisos = [comModelo('m1', 'modelo-atualizado', 'produto', 'torta-m1'), comModelo('sem-copia', 'modelo-atualizado', 'produto', 'torta-x'), AVISO];
    const { qc } = await abrirACaixa();
    lerAsTelas(qc);
    expect((await abrirAviso(/Modelos de Natal/)).queryByRole('button', { name: ATUALIZAR })).toBeNull();

    const m1 = await abrirAviso(/Novidade m1/);
    clicar(await m1.findByRole('button', { name: ATUALIZAR }));
    expect(await m1.findByText('Atualizado')).toBeInTheDocument();
    expect(pedidosDe('/api/caixa-de-entrada/atualizar').map((p) => p.corpo)).toEqual([{ id: 'm1' }]);
    expect(m1.queryByRole('button', { name: ATUALIZAR })).toBeNull();
    esperarTudoRelido(qc);

    const semCopia = await abrirAviso(/Novidade sem-copia/);
    clicar(await semCopia.findByRole('button', { name: ATUALIZAR }));
    expect(await semCopia.findByRole('alert')).toHaveTextContent(SEM_A_COPIA);
    expect(semCopia.queryByText('Atualizado')).toBeNull();
  });

  it('o que a loja não tem: "Ver em Modelos festa salva", "Ver produto" e "Copiar"; o que ela tem, "Atualizar"; o do sistema, só o texto', async () => {
    const SISTEMA: AvisoDaPlataforma = { ...AVISO, id: 's1', tipo: 'novidade-do-sistema', titulo: 'Novidade do sistema s1', texto: 'Só o texto.' };
    servidor.avisos = [comModelo('n1', 'novidade', 'produto', 'torta-nova'), comModelo('n2', 'novidade', 'produto', COPIADO.id), SISTEMA];
    const { qc } = await abrirACaixa();
    lerAsTelas(qc);
    const n1 = await abrirAviso(/Novidade n1/);
    expect(await n1.findByRole('link', { name: 'Ver em Modelos festa salva' })).toHaveAttribute('href', '/encomendas/modelos?aba=produtos');
    expect(n1.queryByRole('button', { name: ATUALIZAR })).toBeNull();
    clicar(n1.getByRole('button', { name: 'Ver produto' }));
    const j = await janela();
    expect(await j.findByText('Massa amanteigada')).toBeInTheDocument();
    await fechar(j);
    // nada entra sem o clique
    expect(pedidosDe('/api/caixa-de-entrada/copiar')).toEqual([]);
    clicar(n1.getByRole('button', { name: 'Copiar para a minha loja' }));
    expect(await n1.findByText('Já está na sua loja')).toBeInTheDocument();
    expect(pedidosDe('/api/caixa-de-entrada/copiar').map((p) => p.corpo)).toEqual([{ id: 'n1' }]);
    esperarTudoRelido(qc);

    const n2 = await abrirAviso(/Novidade n2/);
    expect(await n2.findByRole('button', { name: ATUALIZAR })).toBeInTheDocument();
    expect(n2.queryByRole('button', { name: 'Copiar para a minha loja' })).toBeNull();

    const s1 = await abrirAviso(/Novidade do sistema s1/);
    expect(s1.getByText('Só o texto.')).toBeInTheDocument();
    expect(s1.queryByRole('link')).toBeNull();
    expect(s1.getAllByRole('button')).toHaveLength(1);
  });

  it('copiar recusado: o texto do servidor, e o botão continua', async () => {
    servidor.avisos = [comModelo('fora', 'novidade', 'receita', 'r-creme')];
    await abrirACaixa();
    const li = await abrirAviso(/Novidade fora/);
    expect(await li.findByRole('link', { name: 'Ver em Modelos festa salva' })).toHaveAttribute('href', '/encomendas/modelos?aba=receitas');
    clicar(li.getByRole('button', { name: 'Copiar para a minha loja' }));
    expect(await li.findByRole('alert')).toHaveTextContent('Esta receita não existe mais no Festa salva.');
    expect(li.getByRole('button', { name: 'Copiar para a minha loja' })).toBeEnabled();
  });

  it('"Ver produto" do que a loja tem abre a cópia dela; "Ver receita" leva à página da receita', async () => {
    servidor.avisos = [comModelo('n1', 'novidade', 'produto', COPIADO.id), comModelo('n2', 'novidade', 'receita', RECEITA_COPIADA.id)];
    await abrirACaixa();
    clicar(await (await abrirAviso(/Novidade n1/)).findByRole('button', { name: 'Ver produto' }));
    const j = await janela();
    expect(await j.findByRole('heading', { name: emFrase(COPIADO.nome) })).toBeInTheDocument();
    expect(j.getByRole('button', { name: 'Salvar' })).toBeInTheDocument();
    await fechar(j);
    clicar(await (await abrirAviso(/Novidade n2/)).findByRole('button', { name: 'Ver receita' }));
    await waitFor(() => expect(onde()).toBe(`/encomendas/receitas/${RECEITA_COPIADA.id}`));
  });

  it('copiar pela janela: ela continua aberta com "Já está na sua loja", sem trocar de janela nem de página', async () => {
    servidor.avisos = [comModelo('n1', 'novidade', 'receita', 'r-creme')];
    await abrirACaixa();
    clicar(await (await abrirAviso(/Novidade n1/)).findByRole('button', { name: 'Ver receita' }));
    const j = await janela();
    await j.findByText('Leite');
    clicar(j.getByRole('button', { name: 'Copiar para a minha loja' }));
    expect(await j.findByText('Já está na sua loja')).toBeInTheDocument();
    await esperar(30);
    expect(j.getByText('Leite')).toBeInTheDocument();
    expect(j.getByText('Já está na sua loja')).toBeInTheDocument();
    expect(onde()).toBe('/encomendas/caixa-de-entrada');
  });
});

// ================= os anexos =================

describe('os anexos do aviso', () => {
  const abrirOsAnexos = async () => within((await abrirAviso(/Fotos do Natal/)).getByRole('group', { name: 'Anexos' }));
  beforeEach(() => {
    servidor.avisos = [COM_ANEXOS];
  });

  it('a foto (abre maior), o vídeo, o link e o PDF para baixar', async () => {
    // o jsdom não tem os dois
    Object.assign(URL, { createObjectURL: () => 'blob:regramais/1', revokeObjectURL: () => undefined });
    await abrirACaixa();
    expect(within(screen.getByRole('button', { name: /Fotos do Natal/ })).getByText('4 anexos')).toBeInTheDocument();
    const anexos = await abrirOsAnexos();
    expect((await anexos.findByRole('img', { name: 'Mesa posta' })).getAttribute('src')).toMatch(/^https:\/\/arquivos\.exemplo\/a1\/f1\?t=/);
    expect((await anexos.findByLabelText('Vídeo')).getAttribute('src')).toMatch(/^https:\/\/arquivos\.exemplo\/a1\/v1\?t=/);
    const link = anexos.getByRole('link', { name: 'Ver no site' });
    expect(link).toHaveAttribute('href', 'https://festasalva.com.br/natal');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');

    const baixados: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { baixados.push(this.download); });
    clicar(anexos.getByRole('button', { name: 'Baixar Catálogo.pdf' }));
    await waitFor(() => expect(baixados).toEqual(['Catálogo.pdf']));
    expect(pedidosDe('/api/caixa-de-entrada/anexos/a1/p1')).toHaveLength(1);

    clicar(anexos.getByRole('button', { name: 'Ver Mesa posta maior' }));
    const maior = within(await screen.findByRole('dialog', { name: 'Mesa posta' }));
    expect(await maior.findByRole('img', { name: 'Mesa posta' })).toHaveAttribute('src');
  });

  it('nomes compridos são cortados em vez de alargar a página (as grades não crescem com o conteúdo)', async () => {
    const link = 'Ver todas as fotos da mesa posta de Natal no site do Festa salva';
    servidor.avisos = [{ ...COM_ANEXOS, anexos: COM_ANEXOS.anexos!.map((a) => (a.id === 'l1' ? { ...a, nome: link } : a)) }];
    await abrirACaixa();
    expect(screen.getByRole('list', { name: 'Festa salva' })).toHaveClass('grid-cols-1');
    const anexos = await abrirOsAnexos();
    expect(screen.getByRole('group', { name: 'Anexos' })).toHaveClass('grid-cols-1');
    expect(anexos.getByRole('link', { name: link })).toHaveClass('max-w-full');
    expect(anexos.getByText(link)).toHaveClass('truncate');
    expect(anexos.getByRole('button', { name: 'Baixar Catálogo.pdf' }).parentElement).toHaveClass('grid-cols-1', 'max-w-full');
  });

  it('a foto, o vídeo e o PDF que não carregam: o resto do aviso continua', async () => {
    servidor.anexosApagados = new Set(['f1', 'v1', 'p1']);
    await abrirACaixa();
    const anexos = await abrirOsAnexos();
    for (const nome of ['Mesa posta', 'Vídeo']) expect(await anexos.findByRole('img', { name: nome })).not.toHaveAttribute('src');
    expect(anexos.queryByRole('button', { name: 'Ver Mesa posta maior' })).toBeNull();
    clicar(anexos.getByRole('button', { name: 'Baixar Catálogo.pdf' }));
    expect(await anexos.findByRole('alert')).toHaveTextContent('Arquivo não encontrado');
    expect(screen.getByText('Veja os anexos.')).toBeInTheDocument();
    expect(anexos.getByRole('link', { name: 'Ver no site' })).toBeInTheDocument();
  });

  it.each([
    ['o vídeo', 'v1', 'Vídeo'],
    ['a foto', 'f1', 'Mesa posta'],
  ])('%s com o endereço vencido pede outro uma vez só; falhou de novo, fica o ícone', async (_o, id, nome) => {
    await abrirACaixa();
    const anexos = await abrirOsAnexos();
    const pedidos = () => pedidosDe(`/api/caixa-de-entrada/anexos/a1/${id}?endereco=1`).length;
    const achar = () => (id === 'v1' ? anexos.findByLabelText(nome) : anexos.findByAltText(nome));
    const antes = await achar();
    const primeiro = antes.getAttribute('src');
    expect(pedidos()).toBe(1);
    if (id === 'v1') (antes as HTMLVideoElement).currentTime = 42;
    fireEvent.error(antes);
    await waitFor(() => expect(pedidos()).toBe(2));
    const depois = await achar();
    expect(depois.getAttribute('src')).not.toBe(primeiro);
    if (id === 'v1') {
      // continua de onde estava
      fireEvent.loadedMetadata(depois);
      expect((depois as HTMLVideoElement).currentTime).toBe(42);
    }
    fireEvent.error(depois);
    await waitFor(() => expect(anexos.getByRole('img', { name: nome })).not.toHaveAttribute('src'));
    await esperar(30);
    expect(pedidos()).toBe(2);
    expect(screen.getByText('Veja os anexos.')).toBeInTheDocument();
  });
});

// ================= o papel `leitura` =================

describe('quem só lê', () => {
  const semNadaQueGrava = () => {
    for (const nome of ['Marcar todas como lidas', /^Copiar/, ATUALIZAR, 'Salvar']) expect(screen.queryByRole('button', { name: nome })).toBeNull();
  };

  it('vê o sino com o número, abre os avisos e os itens, e nada é marcado nem gravado', async () => {
    servidor.papel = 'leitura';
    servidor.avisos = [comModelo('n1', 'novidade', 'produto', 'torta-nova'), comModelo('n2', 'modelo-atualizado', 'produto', COPIADO.id), COM_ANEXOS];
    await abrirACaixa();
    semNadaQueGrava();
    const n1 = await abrirAviso(/Novidade n1/);
    expect(await n1.findByRole('link', { name: 'Ver em Modelos festa salva' })).toBeInTheDocument();
    expect(await (await abrirAviso(/Novidade n2/)).findByRole('button', { name: 'Ver produto' })).toBeInTheDocument();
    await abrirAviso(/Fotos do Natal/);
    expect(await screen.findByRole('img', { name: 'Mesa posta' })).toBeInTheDocument();
    semNadaQueGrava();
    clicar(n1.getByRole('button', { name: 'Ver produto' }));
    const j = await janela();
    expect(await j.findByText('Massa amanteigada')).toBeInTheDocument();
    semNadaQueGrava();
    await fechar(j);
    window.dispatchEvent(new Event('pagehide'));
    clicar(screen.getByRole('tab', { name: 'Minha loja (2)' }));
    clicar(screen.getByRole('link', { name: /Encomenda nova/ }));
    expect(onde()).toBe('/encomendas/pedidos/p1');
    await esperar(2300);
    expect(screen.getByRole('link', { name: 'Caixa de entrada, 5 não lidas' })).toBeInTheDocument();
    expect(servidor.pedidos.filter((p) => GRAVACOES.includes(p.caminho))).toEqual([]);
  });

  it('o aviso que a loja já aplicou mostra "Atualizado"', async () => {
    servidor.papel = 'leitura';
    servidor.avisos = [comModelo('n2', 'modelo-atualizado', 'produto', COPIADO.id)];
    servidor.atualizados = new Set(['n2']);
    await abrirACaixa();
    expect(await (await abrirAviso(/Novidade n2/)).findByText('Atualizado')).toBeInTheDocument();
    semNadaQueGrava();
  });
});
