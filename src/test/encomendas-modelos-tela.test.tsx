// "Modelos festa salva" dentro do Regra+ (ModelosPage): os casos da loja da tela de origem (adm/nossos-modelos.test.tsx
// e, de adm/abrir-modelos.test.tsx, os de Modelos), com um servidor de mentira na forma das rotas de server/app.ts. Os do
// Regra 3 (Oferecer, Eventos, Avisar as lojas) são da Administração geral. Casos novos do Regra+: o que é relido depois de
// copiar, o produto que fica por ter encomenda em aberto, a foto que não carrega, o ícone do evento e o papel `leitura`.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useParams } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { PRODUTOS_DA_PLANILHA, RECEITAS } from '@/test/fixtures-encomendas/semente';
import { ENDERECO_DAS_ENCOMENDAS } from '@/encomendas/dados/api';
import type { Produto, Receita } from '@/encomendas/dominio/produtos';
import { emFrase } from '@/encomendas/dominio/titulo';

vi.setConfig({ testTimeout: 20_000 });

vi.mock('@/integrations/supabase/client', () => ({
  supabase: { auth: { getSession: async () => ({ data: { session: { access_token: 'token-da-sessao', user: { id: 'u1' } } } }) } },
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

const { default: ModelosPage } = await import('@/pages/encomendas/ModelosPage');
const { AVISO_DE_ENCOMENDAS_EM_ABERTO, AVISO_DE_EXCLUIR, copiaDaReceita, copiaDoProduto, NENHUM_EVENTO } = await import('@/encomendas/telas/modelos/modelos-regras');

// a cópia antiga (o mesmo id do Regra 3) que a loja já tem
const COPIADO = PRODUTOS_DA_PLANILHA[0];
const RECEITA_COPIADA = RECEITAS[0];
const NOME_DO_COPIADO = emFrase(COPIADO.nome);
const NOME_DA_RECEITA_COPIADA = emFrase(RECEITA_COPIADA.titulo);
const PRODUTO_DESCONHECIDO = 'Um dos produtos escolhidos não existe mais no Festa salva. Atualize a lista e escolha novamente.';

// ---------- o servidor de mentira ----------

interface Pedido { caminho: string; metodo: string; corpo?: { ids?: string[]; grupo?: string; metodo?: string } }
const servidor = {
  papel: 'adm' as 'adm' | 'leitura',
  entradaDemora: false,
  pedidos: [] as Pedido[],
  noBuffet: new Set<string>(),
  comEncomenda: new Set<string>(),
  produtos: [] as Produto[],
  receitas: [] as Receita[],
  eventos: [] as Record<string, unknown>[],
  semMidias: false,
  /** A recusa de uma rota (caminho → resposta). */
  falhas: new Map<string, { status: number; erro: string }>(),
};

const json = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status });
const recusa = (erro: string, status = 400) => json({ erro, acesso: true }, status);

const PRODUTOS = [
  { id: COPIADO.id, nome: COPIADO.nome, categoria: 'Tortas' },
  { id: 'salada', nome: 'Salada de grãos', categoria: 'Saladas' },
  { id: 'bolo', nome: 'Bolo de cenoura', categoria: 'Bolos' },
];
const RECEITAS_DOS_MODELOS = [
  { id: RECEITA_COPIADA.id, titulo: RECEITA_COPIADA.titulo, categoria: 'Tortas' },
  { id: 'r-molho', titulo: 'Molho da salada', categoria: 'Saladas' },
];
const PRODUTO_PARA_VER: Record<string, unknown> = {
  salada: {
    id: 'salada',
    nome: 'Salada de grãos',
    categoria: 'Saladas',
    descricao: 'Grãos com legumes assados',
    unidadeDeVenda: 'bandeja',
    preco: 80,
    servePessoas: 10,
    fotos: [{ id: 'f1', tipo: 'image/png' }],
    videos: [{ id: 'v1', tipo: 'video/mp4' }],
    receita: {
      id: 'r-salada',
      titulo: 'Salada de grãos',
      categoria: 'Saladas',
      preparos: [
        {
          nome: 'Montagem',
          meta: [{ nome: 'Validade', valor: '3 dias' }],
          ingredientes: [{ nome: 'Grão-de-bico', quantidade: 500, unidade: 'g' }],
          passos: ['Cozinhe o grão'],
          observacoes: ['Sirva frio'],
        },
      ],
    },
  },
  bolo: { id: 'bolo', nome: 'Bolo de cenoura', categoria: 'Bolos', unidadeDeVenda: 'unidade', preco: null, fotos: [], videos: [] },
};
const RECEITA_PARA_VER: Record<string, unknown> = {
  'r-molho': {
    id: 'r-molho',
    titulo: 'Molho da salada',
    categoria: 'Saladas',
    rendimento: { quantidade: 1, unidade: 'kg' },
    ingredientes: [{ nome: 'Azeite', quantidade: 200, unidade: 'ml' }],
    passos: ['Misture tudo'],
  },
};

const GRAVACOES = ['/api/produtos-festasalva/importar', '/api/produtos-festasalva/excluir', '/api/nossos-modelos/receitas/copiar'];

async function rota({ caminho, corpo }: Pedido): Promise<Response> {
  const falha = servidor.falhas.get(caminho);
  if (falha) return recusa(falha.erro, falha.status);
  if (GRAVACOES.includes(caminho) && servidor.papel !== 'adm') return recusa('Você não tem permissão para isso.', 403);
  const ids = corpo?.ids ?? [];
  if (caminho === '/api/produtos-festasalva/importar') {
    for (const id of ids) {
      servidor.noBuffet.add(id);
      // a cópia nova: outro id, com a marca do produto do Regra 3
      servidor.produtos = [...servidor.produtos, { ...COPIADO, id: `copia-${id}`, origemNoRegra3: id, nome: PRODUTOS.find((p) => p.id === id)!.nome }];
    }
    return json({ importados: { produtos: ids.length, receitas: 0, insumos: 0 } });
  }
  if (caminho === '/api/produtos-festasalva/excluir') {
    const mantidos = ids.filter((id) => servidor.comEncomenda.has(id));
    const saem = ids.filter((id) => !mantidos.includes(id));
    saem.forEach((id) => servidor.noBuffet.delete(id));
    return json({ excluidos: { produtos: saem.length, receitas: 0, insumos: 0, mantidos } });
  }
  if (caminho === '/api/nossos-modelos/receitas/copiar') {
    for (const id of ids) {
      servidor.noBuffet.add(id);
      servidor.receitas = [...servidor.receitas, { ...RECEITA_COPIADA, id: `copia-${id}`, origemNoRegra3: id }];
    }
    return json({ copiadas: { receitas: ids.length } });
  }
  if (caminho === '/api/nossos-modelos')
    return json({
      regra3: false,
      produtos: PRODUTOS.map((p) => ({ ...p, natal: p.id !== 'bolo', noBuffet: servidor.noBuffet.has(p.id) })),
      receitas: RECEITAS_DOS_MODELOS.map((r) => ({ ...r, noBuffet: servidor.noBuffet.has(r.id) })),
      eventos: servidor.eventos,
    });
  const produto = /^\/api\/nossos-modelos\/produtos\/([^/]+)$/.exec(caminho);
  if (produto) return PRODUTO_PARA_VER[produto[1]] ? json({ produto: PRODUTO_PARA_VER[produto[1]] }) : recusa(PRODUTO_DESCONHECIDO);
  const receita = /^\/api\/nossos-modelos\/receitas\/([^/]+)$/.exec(caminho);
  if (receita && RECEITA_PARA_VER[receita[1]]) return json({ receita: RECEITA_PARA_VER[receita[1]] });
  if (caminho.startsWith('/api/nossos-modelos/midia/'))
    return servidor.semMidias ? json({ erro: 'Arquivo não encontrado' }, 404) : json({ url: `https://arquivos.exemplo${caminho.split('?')[0]}` });
  if (caminho === '/api/repositorio') {
    const listas: Record<string, unknown> = {
      'produtos.listar': servidor.produtos,
      'receitas.listar': servidor.receitas,
      'embalagens.listar': [{ id: 'embalagem-da-planilha', nome: 'Embalagem da planilha', custo: 10 }],
      'insumos.listar': [],
      'preparos.listar': [],
      'precos.obter': {},
      'categorias.listar': ['Tortas', 'Saladas'],
      'configuracao.obter': {},
    };
    const quem = `${corpo?.grupo}.${corpo?.metodo}`;
    return quem in listas ? json({ resultado: listas[quem], versao: 1 }) : json({ erro: `Método desconhecido: ${quem}` }, 404);
  }
  return json({ erro: 'Endereço não encontrado' }, 404);
}

const fetchFalso = vi.fn(async (url: string, init: RequestInit = {}) => {
  expect(url.startsWith(ENDERECO_DAS_ENCOMENDAS)).toBe(true);
  const caminho = url.slice(ENDERECO_DAS_ENCOMENDAS.length);
  if (caminho === '/api/regramais/entrada') {
    if (servidor.entradaDemora) return new Promise<Response>(() => undefined);
    return json({ loja: { id: 'l1', nome: 'Festa Salva', endereco: 'menu.festasalva.com.br/festa-salva' }, papel: servidor.papel, plataforma: false });
  }
  const pedido: Pedido = { caminho, metodo: init.method ?? 'GET', ...(init.body != null && { corpo: JSON.parse(String(init.body)) }) };
  servidor.pedidos.push(pedido);
  return rota(pedido);
});

const corposDe = (caminho: string) => servidor.pedidos.filter((p) => p.caminho === caminho).map((p) => p.corpo);
const gravacoes = () => servidor.pedidos.filter((p) => GRAVACOES.includes(p.caminho));

// ---------- montagem e atalhos ----------

const PaginaDaReceita = () => <p>Página da receita {useParams().id}</p>;

function montar(inicial = '/encomendas/modelos') {
  // o mesmo `staleTime` do App: uma lista lida há pouco não é relida só por abrir a tela
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 60_000 } } });
  const tela = render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[inicial]}>
        <Routes>
          <Route path="/encomendas/modelos" element={<ModelosPage />} />
          <Route path="/encomendas/receitas/:id" element={<PaginaDaReceita />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return { ...tela, qc };
}

const esperarOPapel = (qc: QueryClient) => waitFor(() => expect(qc.getQueryState(['encomendas', 'entrada', 'u1'])?.status).toBe('success'));
const clicar = (el: Element) => fireEvent.click(el);
const digitar = (el: HTMLElement, texto: string) => fireEvent.change(el, { target: { value: texto } });
const painel = () => within(screen.getByRole('tabpanel'));
const linhaDa = (nome: string) => within(painel().getByRole('button', { name: nome }).closest('li')!);
const aba = (nome: string) => screen.getByRole('tab', { name: nome });
const janela = async () => within(await screen.findByRole('dialog'));
async function fechar(j: Awaited<ReturnType<typeof janela>>) {
  clicar(j.getAllByRole('button', { name: 'Fechar' })[0]);
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
}

/** Abre a página e espera a lista e o papel (e, como ADM, as caixinhas). */
async function abrir(inicial?: string) {
  const tela = montar(inicial);
  await waitFor(() => expect(painel().queryByLabelText('Carregando')).toBeNull());
  await esperarOPapel(tela.qc);
  if (servidor.papel === 'adm' && !inicial?.includes('eventos')) await painel().findByLabelText('Marcar todos');
  return tela;
}

const TELAS_RELIDAS = ['produtos', 'receitas', 'insumos', 'embalagens'];
/** As quatro telas lidas antes; depois de copiar, todas têm de ser relidas, e a entrada não. */
const lerAsTelas = (qc: QueryClient) => TELAS_RELIDAS.forEach((t) => qc.setQueryData(['encomendas', t], []));
function esperarTudoRelido(qc: QueryClient) {
  for (const t of TELAS_RELIDAS) expect(qc.getQueryState(['encomendas', t])?.isInvalidated, t).toBe(true);
  expect(qc.getQueryState(['encomendas', 'entrada', 'u1'])?.isInvalidated).toBe(false);
}

beforeEach(() => {
  servidor.papel = 'adm';
  servidor.entradaDemora = false;
  servidor.pedidos = [];
  servidor.noBuffet = new Set([COPIADO.id, RECEITA_COPIADA.id]);
  servidor.comEncomenda = new Set();
  servidor.produtos = PRODUTOS_DA_PLANILHA.map((p) => ({ ...p }));
  servidor.receitas = [...RECEITAS];
  servidor.eventos = [
    { id: 'natal', nome: 'Natal', produtos: [COPIADO.id, 'salada'] },
    { id: 'pascoa', nome: 'Páscoa', inicio: '2027-03-20', fim: '2027-03-28', descricao: 'Ovos e colombas', icone: 'coelho', produtos: ['bolo'] },
  ];
  servidor.semMidias = false;
  servidor.falhas = new Map();
  fetchFalso.mockClear();
  vi.stubGlobal('fetch', fetchFalso);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

// ================= as listas (adm/nossos-modelos.test.tsx) =================

describe('Modelos festa salva: as listas', () => {
  it('as três abas, sem título repetido, com a página encostada na esquerda', async () => {
    const { container } = await abrir();
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['Produtos', 'Receitas', 'Eventos']);
    expect(aba('Produtos')).toHaveAttribute('aria-selected', 'true');
    expect(screen.queryByRole('heading', { level: 1 })).toBeNull();
    const pagina = container.querySelector('.max-w-7xl')!;
    expect(pagina).toHaveClass('px-4', 'md:px-8');
    expect(pagina).not.toHaveClass('mx-auto');
    // a barra acompanha a rolagem logo abaixo do cabeçalho do Regra+ (a barra da marca no celular, o TopBar no computador)
    expect(painel().getByRole('toolbar', { name: 'Produtos' }).parentElement).toHaveClass('sticky', 'top-14', 'lg:top-11');
  });

  it('Produtos: "Já está na sua loja", copia os marcados que faltam e exclui o copiado com o aviso', async () => {
    await abrir();
    expect(linhaDa(NOME_DO_COPIADO).getByText('Já está na sua loja')).toBeInTheDocument();
    expect(linhaDa('Salada de grãos').queryByText('Já está na sua loja')).toBeNull();
    const copiar = painel().getByRole('button', { name: 'Copiar para a minha loja' });
    expect(copiar).toBeDisabled();

    clicar(painel().getByLabelText('Marcar todos'));
    expect(painel().getByText('3 selecionados')).toBeInTheDocument();
    clicar(copiar);
    await waitFor(() => expect(corposDe('/api/produtos-festasalva/importar')).toEqual([{ ids: ['salada', 'bolo'] }]));
    await waitFor(() => expect(linhaDa('Salada de grãos').getByText('Já está na sua loja')).toBeInTheDocument());
    await waitFor(() => expect(painel().getByText('Nenhum selecionado')).toBeInTheDocument());

    clicar(painel().getByLabelText(`${NOME_DO_COPIADO} (Tortas)`));
    clicar(painel().getByRole('button', { name: 'Excluir' }));
    const aviso = within(painel().getByRole('alertdialog', { name: 'Excluir' }));
    expect(aviso.getByText(AVISO_DE_EXCLUIR)).toBeInTheDocument();
    expect(corposDe('/api/produtos-festasalva/excluir')).toEqual([]);
    clicar(aviso.getByRole('button', { name: 'Excluir' }));
    await waitFor(() => expect(corposDe('/api/produtos-festasalva/excluir')).toEqual([{ ids: [COPIADO.id] }]));
    await waitFor(() => expect(linhaDa(NOME_DO_COPIADO).queryByText('Já está na sua loja')).toBeNull());
    await waitFor(() => expect(painel().queryByRole('alertdialog')).toBeNull());
  });

  it('Excluir › Cancelar não manda nada e mantém a marcação', async () => {
    await abrir();
    clicar(painel().getByLabelText(`${NOME_DO_COPIADO} (Tortas)`));
    clicar(painel().getByRole('button', { name: 'Excluir' }));
    clicar(within(painel().getByRole('alertdialog')).getByRole('button', { name: 'Cancelar' }));
    expect(painel().queryByRole('alertdialog')).toBeNull();
    expect(painel().getByText('1 selecionado')).toBeInTheDocument();
    expect(gravacoes()).toEqual([]);
  });

  it('Produtos: por categoria, com a busca e as pílulas; "Marcar todos" marca só os que estão à vista', async () => {
    await abrir();
    expect(within(painel().getByRole('region', { name: 'Tortas' })).getByText(NOME_DO_COPIADO)).toBeInTheDocument();
    expect(within(painel().getByRole('region', { name: 'Saladas' })).getByText('Salada de grãos')).toBeInTheDocument();
    // sem acento e sem caixa
    digitar(painel().getByLabelText('Buscar produto'), 'GRAOS');
    expect(painel().queryByText(NOME_DO_COPIADO)).toBeNull();
    expect(painel().queryByText('Bolo de cenoura')).toBeNull();
    clicar(painel().getByLabelText('Marcar todos'));
    expect(painel().getByText('1 selecionado')).toBeInTheDocument();
    clicar(painel().getByRole('button', { name: 'Copiar para a minha loja' }));
    await waitFor(() => expect(corposDe('/api/produtos-festasalva/importar')).toEqual([{ ids: ['salada'] }]));
    digitar(painel().getByLabelText('Buscar produto'), '');
    clicar(within(painel().getByRole('navigation', { name: 'Categorias' })).getByRole('button', { name: 'Bolos' }));
    expect(painel().getByText('Bolo de cenoura')).toBeInTheDocument();
    expect(painel().queryByText(NOME_DO_COPIADO)).toBeNull();
  });

  it('o marcado que a busca esconde fica de fora de "Copiar" e de "Excluir"', async () => {
    servidor.noBuffet.add('salada');
    await abrir();
    clicar(painel().getByLabelText('Marcar todos'));
    expect(painel().getByText('3 selecionados')).toBeInTheDocument();
    // só a salada à vista (a loja já tem): o bolo, escondido, não é copiado; o outro copiado, escondido, não sai
    digitar(painel().getByLabelText('Buscar produto'), 'salada');
    expect(painel().getByText('1 selecionado')).toBeInTheDocument();
    expect(painel().getByRole('button', { name: 'Copiar para a minha loja' })).toBeDisabled();
    clicar(painel().getByRole('button', { name: 'Excluir' }));
    clicar(within(painel().getByRole('alertdialog')).getByRole('button', { name: 'Excluir' }));
    await waitFor(() => expect(corposDe('/api/produtos-festasalva/excluir')).toEqual([{ ids: ['salada'] }]));
    await waitFor(() => expect(linhaDa('Salada de grãos').queryByText('Já está na sua loja')).toBeNull());
    // agora copiar: a salada e o bolo faltam, e só o que está à vista vai
    await waitFor(() => expect(painel().getByText('Nenhum selecionado')).toBeInTheDocument());
    digitar(painel().getByLabelText('Buscar produto'), '');
    clicar(painel().getByLabelText('Marcar todos'));
    digitar(painel().getByLabelText('Buscar produto'), 'bolo');
    clicar(painel().getByRole('button', { name: 'Copiar para a minha loja' }));
    await waitFor(() => expect(corposDe('/api/produtos-festasalva/importar')).toEqual([{ ids: ['bolo'] }]));
  });

  it('a marca "Já está na sua loja" não é laranja sobre a linha marcada (laranja)', async () => {
    await abrir();
    clicar(painel().getByLabelText(`${NOME_DO_COPIADO} (Tortas)`));
    const marca = linhaDa(NOME_DO_COPIADO).getByText('Já está na sua loja');
    expect(marca).toHaveClass('text-foreground');
    expect(marca).not.toHaveClass('text-success');
  });

  it('Receitas: a busca pelo nome; copia só a receita, sem "Excluir"', async () => {
    await abrir();
    clicar(aba('Receitas'));
    expect(linhaDa(NOME_DA_RECEITA_COPIADA).getByText('Já está na sua loja')).toBeInTheDocument();
    expect(painel().queryByRole('button', { name: 'Excluir' })).toBeNull();
    digitar(painel().getByLabelText('Buscar receita'), 'molho');
    expect(painel().queryByText(NOME_DA_RECEITA_COPIADA)).toBeNull();
    clicar(painel().getByLabelText('Molho da salada (Saladas)'));
    clicar(painel().getByRole('button', { name: 'Copiar para a minha loja' }));
    await waitFor(() => expect(corposDe('/api/nossos-modelos/receitas/copiar')).toEqual([{ ids: ['r-molho'] }]));
    expect(corposDe('/api/produtos-festasalva/importar')).toEqual([]);
    await waitFor(() => expect(linhaDa('Molho da salada').getByText('Já está na sua loja')).toBeInTheDocument());
  });

  it('"?aba=receitas" abre direto na aba Receitas; uma aba que não existe abre em Produtos', async () => {
    await abrir('/encomendas/modelos?aba=receitas');
    expect(aba('Receitas')).toHaveAttribute('aria-selected', 'true');
    cleanup();
    await abrir('/encomendas/modelos?aba=outra');
    expect(aba('Produtos')).toHaveAttribute('aria-selected', 'true');
  });

  it('a lista que não carrega mostra o texto do servidor, com as abas no lugar', async () => {
    servidor.falhas.set('/api/nossos-modelos', { status: 403, erro: 'Você não tem permissão para isso.' });
    montar();
    expect(await screen.findByRole('alert')).toHaveTextContent('Você não tem permissão para isso.');
    expect(screen.getAllByRole('tab')).toHaveLength(3);
  });

  it('a releitura que falha não tira a lista da tela nem o que está marcado', async () => {
    const { qc } = await abrir();
    clicar(painel().getByRole('checkbox', { name: 'Salada de grãos (Saladas)' }));
    servidor.falhas.set('/api/nossos-modelos', { status: 500, erro: 'Erro interno.' });
    await act(async () => { await qc.invalidateQueries({ queryKey: ['encomendas', 'nossos-modelos'] }); });
    await waitFor(() => expect(qc.getQueryState(['encomendas', 'nossos-modelos'])?.status).toBe('error'));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(painel().getByRole('checkbox', { name: 'Salada de grãos (Saladas)' })).toBeChecked();
    expect(painel().getByRole('button', { name: 'Copiar para a minha loja' })).toBeEnabled();
  });
});

describe('Modelos festa salva: os eventos', () => {
  it('a faixa das categorias rola nela mesma, sem alargar a página no celular (a grade não cresce com o conteúdo)', async () => {
    await abrir('/encomendas/modelos?aba=eventos');
    expect(painel().getByRole('region', { name: 'Natal' }).parentElement).toHaveClass('grid', 'grid-cols-1');
  });

  it('um cartão por evento, com quantos itens tem, as datas, a descrição e o ícone; a loja não cria nem muda', async () => {
    await abrir('/encomendas/modelos?aba=eventos');
    const natal = painel().getByRole('region', { name: 'Natal' });
    expect(within(natal).getByText('2')).toBeInTheDocument();
    expect(natal.querySelector('[data-icone-do-evento="calendario"]')).not.toBeNull();
    const pascoa = painel().getByRole('region', { name: 'Páscoa' });
    expect(within(pascoa).getByText('1')).toBeInTheDocument();
    expect(within(pascoa).getByText('De 20/03/2027 a 28/03/2027')).toBeInTheDocument();
    expect(within(pascoa).getByText('Ovos e colombas')).toBeInTheDocument();
    expect(pascoa.querySelector('[data-icone-do-evento="coelho"]')).not.toBeNull();
    for (const nome of ['Novo evento', 'Editar', 'Excluir', 'Avisar as lojas']) expect(screen.queryByRole('button', { name: nome })).toBeNull();
  });

  it('"Adicionar todos à minha loja" copia os do evento que faltam; "Escolher itens" mostra só os do evento', async () => {
    await abrir('/encomendas/modelos?aba=eventos');
    const natal = within(painel().getByRole('region', { name: 'Natal' }));
    clicar(natal.getByRole('button', { name: 'Escolher itens' }));
    expect(natal.getByText('Salada de grãos')).toBeInTheDocument();
    expect(natal.queryByText('Bolo de cenoura')).toBeNull();
    // dentro do cartão a barra não acompanha a rolagem
    expect(natal.getByRole('toolbar', { name: 'Natal' }).parentElement).not.toHaveClass('sticky');
    clicar(natal.getByRole('button', { name: 'Adicionar todos à minha loja' }));
    await waitFor(() => expect(corposDe('/api/produtos-festasalva/importar')).toEqual([{ ids: ['salada'] }]));
    await waitFor(() => expect(natal.getAllByText('Já está na sua loja')).toHaveLength(2));
    expect(natal.getByRole('button', { name: 'Adicionar todos à minha loja' })).toBeDisabled();
    // o outro evento, com o seu item
    const doOutro = within(painel().getByRole('region', { name: 'Páscoa' })).getByRole('button', { name: 'Adicionar todos à minha loja' });
    await waitFor(() => expect(doOutro).toBeEnabled());
    clicar(doOutro);
    await waitFor(() => expect(corposDe('/api/produtos-festasalva/importar').at(-1)).toEqual({ ids: ['bolo'] }));
  });

  it('sem evento nenhum, o texto de sempre', async () => {
    servidor.eventos = [];
    await abrir('/encomendas/modelos?aba=eventos');
    expect(painel().getByText(NENHUM_EVENTO)).toBeInTheDocument();
  });
});

// ================= o que muda depois de gravar (Review Focus 2 e 3) =================

describe('Modelos festa salva: depois de gravar', () => {
  it('copiar relê Produtos, Receitas, Insumos e Embalagens, e não a entrada', async () => {
    const { qc } = await abrir();
    lerAsTelas(qc);
    clicar(painel().getByLabelText('Salada de grãos (Saladas)'));
    clicar(painel().getByRole('button', { name: 'Copiar para a minha loja' }));
    await waitFor(() => expect(linhaDa('Salada de grãos').getByText('Já está na sua loja')).toBeInTheDocument());
    esperarTudoRelido(qc);
  });

  it('copiar pela janela também relê tudo', async () => {
    const { qc } = await abrir('/encomendas/modelos?aba=receitas');
    lerAsTelas(qc);
    clicar(painel().getByRole('button', { name: 'Molho da salada' }));
    const j = await janela();
    await j.findByText('Azeite');
    clicar(j.getByRole('button', { name: 'Copiar para a minha loja' }));
    expect(await j.findByText('Já está na sua loja')).toBeInTheDocument();
    expect(corposDe('/api/nossos-modelos/receitas/copiar')).toEqual([{ ids: ['r-molho'] }]);
    esperarTudoRelido(qc);
  });

  it('a recusa ao copiar pela janela aparece nela, que continua aberta para tentar de novo', async () => {
    servidor.falhas.set('/api/produtos-festasalva/importar', { status: 400, erro: PRODUTO_DESCONHECIDO });
    await abrir();
    clicar(painel().getByRole('button', { name: 'Bolo de cenoura' }));
    const j = await janela();
    await j.findByText('Sem preço de venda');
    clicar(j.getByRole('button', { name: 'Copiar para a minha loja' }));
    expect(await j.findByRole('alert')).toHaveTextContent(PRODUTO_DESCONHECIDO);
    expect(j.queryByText('Já está na sua loja')).toBeNull();
    expect(j.getByRole('button', { name: 'Copiar para a minha loja' })).toBeEnabled();
  });

  it('a receita copiada agora há pouco abre a página da cópia, mesmo com a lista de Receitas lida antes da cópia', async () => {
    const { qc } = await abrir('/encomendas/modelos?aba=receitas');
    qc.setQueryData(['encomendas', 'receitas'], [...RECEITAS]);
    clicar(painel().getByLabelText('Molho da salada (Saladas)'));
    clicar(painel().getByRole('button', { name: 'Copiar para a minha loja' }));
    await waitFor(() => expect(linhaDa('Molho da salada').getByText('Já está na sua loja')).toBeInTheDocument());
    clicar(painel().getByRole('button', { name: 'Molho da salada' }));
    expect(await screen.findByText('Página da receita copia-r-molho')).toBeInTheDocument();
    expect(servidor.pedidos.some((p) => p.caminho === '/api/nossos-modelos/receitas/r-molho')).toBe(false);
  });

  it('o produto com encomenda em aberto fica, com o aviso, e os outros saem', async () => {
    servidor.noBuffet.add('salada');
    servidor.comEncomenda.add('salada');
    await abrir();
    clicar(painel().getByLabelText(`${NOME_DO_COPIADO} (Tortas)`));
    clicar(painel().getByLabelText('Salada de grãos (Saladas)'));
    clicar(painel().getByRole('button', { name: 'Excluir' }));
    clicar(within(painel().getByRole('alertdialog')).getByRole('button', { name: 'Excluir' }));
    expect(await painel().findByText(AVISO_DE_ENCOMENDAS_EM_ABERTO)).toBeInTheDocument();
    expect(corposDe('/api/produtos-festasalva/excluir')).toEqual([{ ids: [COPIADO.id, 'salada'] }]);
    await waitFor(() => expect(linhaDa(NOME_DO_COPIADO).queryByText('Já está na sua loja')).toBeNull());
    expect(linhaDa('Salada de grãos').getByText('Já está na sua loja')).toBeInTheDocument();
  });

  it('a recusa do servidor aparece embaixo da lista, e a marcação continua', async () => {
    servidor.falhas.set('/api/produtos-festasalva/importar', { status: 400, erro: PRODUTO_DESCONHECIDO });
    await abrir();
    clicar(painel().getByLabelText('Bolo de cenoura (Bolos)'));
    clicar(painel().getByRole('button', { name: 'Copiar para a minha loja' }));
    expect(await painel().findByRole('alert')).toHaveTextContent(PRODUTO_DESCONHECIDO);
    expect(painel().getByText('1 selecionado')).toBeInTheDocument();
    expect(linhaDa('Bolo de cenoura').queryByText('Já está na sua loja')).toBeNull();
  });

  it('o produto copiado agora há pouco abre a cópia, mesmo com a lista de Produtos lida antes da cópia', async () => {
    await abrir();
    // abre um que a loja já tem: a lista de Produtos fica lida, sem a salada
    clicar(painel().getByRole('button', { name: NOME_DO_COPIADO }));
    await fechar(await janela());
    clicar(painel().getByLabelText('Salada de grãos (Saladas)'));
    clicar(painel().getByRole('button', { name: 'Copiar para a minha loja' }));
    await waitFor(() => expect(linhaDa('Salada de grãos').getByText('Já está na sua loja')).toBeInTheDocument());
    clicar(painel().getByRole('button', { name: 'Salada de grãos' }));
    expect(await (await janela()).findByRole('button', { name: 'Salvar' })).toBeInTheDocument();
    // nunca a janela de "copie para a sua loja" de um item que ela já tem
    expect(servidor.pedidos.some((p) => p.caminho === '/api/nossos-modelos/produtos/salada')).toBe(false);
  });
});

// ================= abrir ao clicar (adm/abrir-modelos.test.tsx) =================

describe('Modelos festa salva: abrir ao clicar', () => {
  it('o produto que a loja ainda não tem abre inteiro, só para ler, e "Copiar para a minha loja" copia só ele', async () => {
    await abrir();
    clicar(painel().getByRole('button', { name: 'Salada de grãos' }));
    const j = await janela();
    expect(await j.findByRole('heading', { name: 'Salada de grãos' })).toBeInTheDocument();
    expect(j.getByText('Grãos com legumes assados')).toBeInTheDocument();
    expect(j.getByText('R$ 80,00 / bandeja')).toBeInTheDocument();
    expect(j.getByText('10 pessoas')).toBeInTheDocument();
    // a foto e o vídeo, pelo endereço assinado que a ponte devolve
    expect(await j.findByRole('img', { name: 'Salada de grãos: foto 1' })).toHaveAttribute('src', 'https://arquivos.exemplo/api/nossos-modelos/midia/salada/f1');
    const fonte = (await j.findByLabelText('Salada de grãos: vídeo 1')).querySelector('source');
    expect(fonte).toHaveAttribute('src', 'https://arquivos.exemplo/api/nossos-modelos/midia/salada/v1');
    expect(fonte).toHaveAttribute('type', 'video/mp4');
    expect(j.getByText('Grão-de-bico')).toBeInTheDocument();
    expect(j.getByText('500 g')).toBeInTheDocument();
    expect(j.getByText('Cozinhe o grão')).toBeInTheDocument();
    expect(j.getByText('3 dias')).toBeInTheDocument();
    expect(j.getByText('Sirva frio')).toBeInTheDocument();
    // só para ler: nada de Salvar
    expect(j.queryByRole('button', { name: 'Salvar' })).toBeNull();
    clicar(j.getByRole('button', { name: 'Copiar para a minha loja' }));
    await waitFor(() => expect(corposDe('/api/produtos-festasalva/importar')).toEqual([{ ids: ['salada'] }]));
    expect(await j.findByText('Já está na sua loja')).toBeInTheDocument();
    expect(j.queryByRole('button', { name: 'Copiar para a minha loja' })).toBeNull();
  });

  it('a foto e o vídeo que não carregam não derrubam o resto da janela', async () => {
    servidor.semMidias = true;
    await abrir();
    clicar(painel().getByRole('button', { name: 'Salada de grãos' }));
    const j = await janela();
    for (const nome of ['Salada de grãos: foto 1', 'Salada de grãos: vídeo 1']) expect(await j.findByRole('img', { name: nome })).not.toHaveAttribute('src');
    expect(j.getByText('Grãos com legumes assados')).toBeInTheDocument();
    expect(j.getByRole('button', { name: 'Copiar para a minha loja' })).toBeEnabled();
  });

  it('o endereço que o navegador não consegue abrir vira o lugar vazio, sem a imagem quebrada', async () => {
    await abrir();
    clicar(painel().getByRole('button', { name: 'Salada de grãos' }));
    const j = await janela();
    fireEvent.error(await j.findByRole('img', { name: 'Salada de grãos: foto 1' }));
    expect(j.getByRole('img', { name: 'Salada de grãos: foto 1' })).not.toHaveAttribute('src');
    fireEvent.error((await j.findByLabelText('Salada de grãos: vídeo 1')).querySelector('source')!);
    expect(j.getByRole('img', { name: 'Salada de grãos: vídeo 1' })).toBeInTheDocument();
  });

  it('cada item com os seus dados: fechar um e abrir outro não mistura nada', async () => {
    await abrir();
    clicar(painel().getByRole('button', { name: 'Salada de grãos' }));
    const primeira = await janela();
    await primeira.findByText('Grão-de-bico');
    await fechar(primeira);
    clicar(painel().getByRole('button', { name: 'Bolo de cenoura' }));
    const j = await janela();
    expect(await j.findByRole('heading', { name: 'Bolo de cenoura' })).toBeInTheDocument();
    expect(j.getByText('Sem preço de venda')).toBeInTheDocument();
    expect(j.getByText('Sem descrição')).toBeInTheDocument();
    expect(j.queryByText('Grão-de-bico')).toBeNull();
    expect(j.queryByText('Salada de grãos')).toBeNull();
  });

  it('o item que saiu do Festa salva mostra o texto do servidor, sem deixar copiar', async () => {
    servidor.falhas.set('/api/nossos-modelos/produtos/bolo', { status: 400, erro: PRODUTO_DESCONHECIDO });
    await abrir();
    clicar(painel().getByRole('button', { name: 'Bolo de cenoura' }));
    const j = await janela();
    expect(await j.findByRole('alert')).toHaveTextContent(PRODUTO_DESCONHECIDO);
    expect(j.getByRole('button', { name: 'Copiar para a minha loja' })).toBeDisabled();
  });

  it('o produto que a loja já tem abre a cópia dela, na janela de Produtos (com o Salvar)', async () => {
    await abrir();
    clicar(painel().getByRole('button', { name: NOME_DO_COPIADO }));
    const j = await janela();
    expect(await j.findByRole('heading', { name: NOME_DO_COPIADO })).toBeInTheDocument();
    expect(j.getByRole('button', { name: 'Salvar' })).toBeInTheDocument();
    expect(servidor.pedidos.some((p) => p.caminho.startsWith('/api/nossos-modelos/produtos/'))).toBe(false);
  });

  it('dentro de um evento o nome também abre o item', async () => {
    await abrir('/encomendas/modelos?aba=eventos');
    const pascoa = within(painel().getByRole('region', { name: 'Páscoa' }));
    clicar(pascoa.getByRole('button', { name: 'Escolher itens' }));
    clicar(pascoa.getByRole('button', { name: 'Bolo de cenoura' }));
    expect(await (await janela()).findByText('Sem preço de venda')).toBeInTheDocument();
  });

  it('Receitas: a que a loja não tem abre inteira; a que tem abre a página da receita no Regra+', async () => {
    await abrir('/encomendas/modelos?aba=receitas');
    clicar(painel().getByRole('button', { name: 'Molho da salada' }));
    const j = await janela();
    expect(await j.findByText('Azeite')).toBeInTheDocument();
    expect(j.getByText('200 ml')).toBeInTheDocument();
    expect(j.getByText('1 kg')).toBeInTheDocument();
    expect(j.getByText('Misture tudo')).toBeInTheDocument();
    await fechar(j);
    clicar(painel().getByRole('button', { name: NOME_DA_RECEITA_COPIADA }));
    expect(await screen.findByText(`Página da receita ${RECEITA_COPIADA.id}`)).toBeInTheDocument();
  });

  it('a receita copiada com outro id abre pela marca `origemNoRegra3`', async () => {
    servidor.receitas = [{ ...RECEITA_COPIADA, id: 'copia-molho', origemNoRegra3: 'r-molho' }];
    servidor.noBuffet.add('r-molho');
    await abrir('/encomendas/modelos?aba=receitas');
    clicar(painel().getByRole('button', { name: 'Molho da salada' }));
    expect(await screen.findByText('Página da receita copia-molho')).toBeInTheDocument();
  });

  it('a cópia da loja: pela marca; nas antigas, pelo mesmo id; nunca um item criado pela loja', () => {
    type P = Pick<Produto, 'id' | 'origemNoRegra3' | 'criadoNoAdm'>;
    const produto = (lista: P[]) => copiaDoProduto(lista, 'x')?.id;
    expect(produto([{ id: 'x' }, { id: 'c', origemNoRegra3: 'x' }])).toBe('c');
    expect(produto([{ id: 'x' }])).toBe('x');
    expect(produto([{ id: 'x', criadoNoAdm: true }])).toBeUndefined();
    expect(produto([{ id: 'x', origemNoRegra3: 'y' }])).toBeUndefined();
    const receita = (lista: Pick<Receita, 'id' | 'origemNoRegra3'>[]) => copiaDaReceita(lista, 'x')?.id;
    expect(receita([{ id: 'x' }, { id: 'c', origemNoRegra3: 'x' }])).toBe('c');
    expect(receita([{ id: 'x' }])).toBe('x');
    expect(receita([{ id: 'x', origemNoRegra3: 'y' }])).toBeUndefined();
  });
});

// ================= o papel `leitura` =================

describe('Modelos festa salva: quem só lê', () => {
  const semNadaQueGrava = () => {
    expect(screen.queryByRole('checkbox')).toBeNull();
    for (const nome of [/^Copiar/, /^Adicionar todos/, 'Excluir', 'Salvar']) expect(screen.queryByRole('button', { name: nome })).toBeNull();
  };

  it('vê as três abas e filtra, sem nada que grava', async () => {
    servidor.papel = 'leitura';
    await abrir();
    semNadaQueGrava();
    expect(linhaDa(NOME_DO_COPIADO).getByText('Já está na sua loja')).toBeInTheDocument();
    digitar(painel().getByLabelText('Buscar produto'), 'bolo');
    expect(painel().queryByText('Salada de grãos')).toBeNull();
    clicar(aba('Receitas'));
    expect(painel().getByText('Molho da salada')).toBeInTheDocument();
    semNadaQueGrava();
    clicar(aba('Eventos'));
    const natal = within(painel().getByRole('region', { name: 'Natal' }));
    clicar(natal.getByRole('button', { name: 'Escolher itens' }));
    expect(natal.getByText('Salada de grãos')).toBeInTheDocument();
    semNadaQueGrava();
  });

  it('abre o que a loja não tem (sem "Copiar") e a cópia que ela tem (sem "Salvar")', async () => {
    servidor.papel = 'leitura';
    await abrir();
    clicar(painel().getByRole('button', { name: 'Salada de grãos' }));
    const doFestaSalva = await janela();
    expect(await doFestaSalva.findByText('Grão-de-bico')).toBeInTheDocument();
    semNadaQueGrava();
    expect(doFestaSalva.queryByText(/Copie para a sua loja/)).toBeNull();
    await fechar(doFestaSalva);
    clicar(painel().getByRole('button', { name: NOME_DO_COPIADO }));
    const daLoja = await janela();
    expect(await daLoja.findByRole('heading', { name: NOME_DO_COPIADO })).toBeInTheDocument();
    expect(daLoja.queryByRole('button', { name: 'Salvar' })).toBeNull();
    expect(gravacoes()).toEqual([]);
  });

  it('o papel que ainda carrega vale como leitura', async () => {
    servidor.entradaDemora = true;
    montar();
    await screen.findByRole('button', { name: 'Salada de grãos' });
    semNadaQueGrava();
  });
});
