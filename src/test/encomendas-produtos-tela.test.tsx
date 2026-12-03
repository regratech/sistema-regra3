// A lista de Produtos das Encomendas dentro do Regra+ (/encomendas/produtos): os casos da lista da tela de origem
// (adm/produtos.test.tsx, produtos-busca-e-selecao, produtos-na-vitrine, produtos-salvar-novos-esgotados, os de
// Produtos de produtos-festasalva e de festa-salva-lote-e-categorias, e janela-das-categorias), com um servidor de
// mentira no lugar do repositório local. Ficaram para a tarefa 6 os casos da janela e da página do produto (as seções
// da planilha, o salvar manual, o aviso de sair, a embalagem na janela). Casos novos do Regra+: o papel `leitura`, o
// "Importar planilha" (botão que abre a janela da importação) e o "Ver em Modelos festa salva" como link para /encomendas/modelos, a loja Regra 3 pelo id da
// entrada, as estrelas de destaque e as fotos que chegam com o endereço completo da loja.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { PRODUTOS_DA_PLANILHA, RECEITAS } from '@/test/fixtures-encomendas/semente';
import { ENDERECO_DAS_ENCOMENDAS } from '@/encomendas/dados/api';
import { chavesDasEncomendas } from '@/encomendas/dados/repositorio';
import { apareceNaLoja, disponibilidadeDe, type Embalagem, type Produto } from '@/encomendas/dominio/produtos';

vi.setConfig({ testTimeout: 20_000 });

const estado = vi.hoisted(() => ({ token: 'token-da-sessao' as string | null }));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: { auth: { getSession: async () => ({ data: { session: estado.token ? { access_token: estado.token, user: { id: 'u1' } } : null } }) } },
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

const { default: ProdutosPage } = await import('@/pages/encomendas/ProdutosPage');
const { ListaDeProdutos } = await import('@/encomendas/telas/produtos/lista-de-produtos');

const TORTA = 'torta-mousse-de-alho-poro';
const NOME = 'Torta Mousse de Alho Poró';
const REGRA_3 = '00000000-0000-4000-8000-000000000001';
const CATEGORIAS = ['Tortas', 'Saladas', 'Pratos Principais', 'Acompanhamentos', 'Sobremesas'];
const PLANILHA: Embalagem = { id: 'embalagem-da-planilha', nome: 'Embalagem da planilha', custo: 10 };

// ---------- o servidor de mentira (POST /api/repositorio, GET /api/regramais/entrada) ----------

const servidor = {
  produtos: [] as Produto[],
  embalagens: [] as Embalagem[],
  categorias: [] as string[],
  icones: {} as Record<string, string>,
  configuracao: {} as Record<string, unknown>,
  papel: 'adm' as 'adm' | 'leitura',
  lojaId: 'l1',
  chamadas: [] as { grupo: string; metodo: string; args: unknown[] }[],
  falhas: new Map<string, { status: number; mensagem: string }>(),
};

const json = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status });
const erro = (mensagem: string, status = 400) => json({ erro: mensagem }, status);
const chamadasDe = (grupo: string, metodo: string) => servidor.chamadas.filter((c) => c.grupo === grupo && c.metodo === metodo);
const guardado = (id = TORTA) => servidor.produtos.find((p) => p.id === id);
const semAcento = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const chave = (t: string) => semAcento(t).trim();

async function repositorio(grupo: string, metodo: string, args: unknown[]): Promise<Response> {
  servidor.chamadas.push({ grupo, metodo, args });
  const falha = servidor.falhas.get(`${grupo}.${metodo}`);
  if (falha) return erro(falha.mensagem, falha.status);
  const resposta = (resultado: unknown) => json(resultado === undefined ? { vazio: true, versao: 1 } : { resultado, versao: 1 });
  const quem = `${grupo}.${metodo}`;
  if (quem === 'produtos.listar') return resposta(servidor.produtos);
  if (quem === 'produtos.salvar') {
    const p = args[0] as Produto;
    servidor.produtos = servidor.produtos.map((x) => (x.id === p.id ? p : x));
    return resposta(undefined);
  }
  if (quem === 'produtos.criar') {
    const dados = args[0] as Partial<Produto>;
    const novo = { ...dados, id: `novo-${servidor.produtos.length + 1}`, criadoNoAdm: true } as Produto;
    servidor.produtos = [...servidor.produtos, novo];
    return resposta(novo);
  }
  if (quem === 'embalagens.listar') return resposta(servidor.embalagens);
  if (quem === 'receitas.listar') return resposta(RECEITAS);
  if (quem === 'precos.obter') return resposta({});
  if (quem === 'insumos.listar' || quem === 'preparos.listar') return resposta([]);
  if (quem === 'configuracao.obter') return resposta(servidor.configuracao);
  if (quem === 'configuracao.salvar') {
    servidor.configuracao = args[0] as Record<string, unknown>;
    return resposta(undefined);
  }
  if (quem === 'categorias.listar') return resposta(servidor.categorias);
  if (quem === 'categorias.icones') return resposta(servidor.icones);
  if (quem === 'categorias.definirIcone') {
    const [nome, icone] = args as [string, string | null];
    if (icone) servidor.icones = { ...servidor.icones, [nome]: icone };
    else delete servidor.icones[nome];
    return resposta(undefined);
  }
  if (quem === 'categorias.criar') {
    const nome = String(args[0] ?? '').trim();
    if (!nome) return erro('Dê um nome à categoria.');
    if (servidor.categorias.some((c) => chave(c) === chave(nome))) return erro('Já existe uma categoria com esse nome.');
    servidor.categorias = [...servidor.categorias, nome];
    return resposta(undefined);
  }
  if (quem === 'categorias.mover') {
    const [nome, sentido] = args as [string, 'acima' | 'abaixo'];
    const i = servidor.categorias.indexOf(nome);
    const j = sentido === 'acima' ? i - 1 : i + 1;
    if (i >= 0 && j >= 0 && j < servidor.categorias.length) {
      const lista = [...servidor.categorias];
      [lista[i], lista[j]] = [lista[j], lista[i]];
      servidor.categorias = lista;
    }
    return resposta(undefined);
  }
  if (quem === 'categorias.renomear') {
    const [nome, novo] = args as [string, string];
    if (!String(novo).trim()) return erro('Dê um nome à categoria.');
    servidor.categorias = servidor.categorias.map((c) => (c === nome ? novo : c));
    servidor.produtos = servidor.produtos.map((p) => (p.categoria === nome ? { ...p, categoria: novo } : p));
    return resposta(undefined);
  }
  if (quem === 'categorias.excluir') {
    const [nome, destino] = args as [string, string | undefined];
    if (servidor.categorias.length <= 1) return erro('A loja precisa ter pelo menos uma categoria.');
    const emUso = servidor.produtos.some((p) => p.categoria === nome);
    if (emUso && !destino) return erro('Escolha para qual categoria os produtos vão.');
    servidor.categorias = servidor.categorias.filter((c) => c !== nome);
    if (destino) servidor.produtos = servidor.produtos.map((p) => (p.categoria === nome ? { ...p, categoria: destino } : p));
    return resposta(undefined);
  }
  return erro(`Método desconhecido: ${quem}`, 404);
}

const fetchFalso = vi.fn(async (url: string, init?: RequestInit) => {
  const caminho = new URL(url).pathname;
  if (caminho === '/api/regramais/entrada') {
    return json({ loja: { id: servidor.lojaId, nome: 'Festa Salva', endereco: 'menu.festasalva.com.br/festa-salva' }, papel: servidor.papel, plataforma: false });
  }
  if (caminho === '/api/repositorio') {
    const { grupo, metodo, args } = JSON.parse(String(init?.body));
    return repositorio(grupo, metodo, args);
  }
  return erro('Não encontrado.', 404);
});

// ---------- montagem e atalhos ----------

function montar(opcoes: { aoAbrir?: (id: string) => void } = {}) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const tela = render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/encomendas/produtos']}>
        <Routes>
          <Route path="/encomendas/produtos" element={opcoes.aoAbrir ? <ListaDeProdutos aoAbrir={opcoes.aoAbrir} /> : <ProdutosPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return { ...tela, qc };
}

const esperarOPapel = (qc: QueryClient) => waitFor(() => expect(qc.getQueryState(['encomendas', 'entrada', 'u1'])?.status).toBe('success'));
const abrirMenu = (botao: HTMLElement) => fireEvent.keyDown(botao, { key: 'Enter' }); // o jsdom não tem PointerEvent de verdade
const clicar = (el: Element) => fireEvent.click(el);
const digitar = (el: HTMLElement, texto: string) => fireEvent.change(el, { target: { value: texto } });
/** O nome do produto no começo e, para não pegar o controle de disponibilidade (que termina em ": disponibilidade"), sem esse fim. */
const regexDe = (nome: string) => new RegExp(`^${nome.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?!.*: disponibilidade$)`, 'i');
const linhaDe = (nome: string) => screen.getByRole('button', { name: regexDe(nome) });
const itemDe = (nome: string) => linhaDe(nome).closest('li')!;
const disponibilidadeDaLinha = (nome: string) => within(itemDe(nome)).getByRole('button', { name: `${nome}: disponibilidade` });
const texto = (el: Element) => el.textContent!.replace(/\s/g, ' ');
const abaDe = (nome: string) => screen.getByRole('tab', { name: nome });
const lote = () => within(screen.getByRole('group', { name: 'Ações em lote' }));
const pilulas = () => within(screen.getByRole('navigation', { name: 'Categorias' }));
const linhas = () => screen.queryAllByRole('button', { name: /: disponibilidade$/ });

/** Abre a tela e espera a lista (e, como ADM, o botão que grava, que só existe com o papel). */
async function abrir(opcoes: { aoAbrir?: (id: string) => void; esperarATorta?: boolean } = {}) {
  const t = montar({ aoAbrir: opcoes.aoAbrir });
  await esperarOPapel(t.qc);
  if (opcoes.esperarATorta === false) {
    await screen.findAllByRole('tab');
    return t;
  }
  await screen.findByRole('button', { name: regexDe(NOME) });
  if (servidor.papel === 'adm') await screen.findByLabelText(`Selecionar ${NOME}`);
  return t;
}

beforeEach(() => {
  servidor.produtos = PRODUTOS_DA_PLANILHA.map((p) => ({ ...p }));
  servidor.embalagens = [{ ...PLANILHA }];
  servidor.categorias = [...CATEGORIAS];
  servidor.icones = {};
  servidor.configuracao = {};
  servidor.papel = 'adm';
  servidor.lojaId = 'l1';
  servidor.chamadas = [];
  servidor.falhas = new Map();
  estado.token = 'token-da-sessao';
  fetchFalso.mockClear();
  vi.stubGlobal('fetch', fetchFalso);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

// ================= a lista (adm/produtos.test.tsx) =================

describe('Produtos: a lista', () => {
  it('mostra, por categoria, o nome e só a venda de cada produto (sem custo), sem campos de texto; página encostada na esquerda, sem título repetido', async () => {
    await abrir();
    const tortas = screen.getByRole('region', { name: 'Tortas' });
    expect(within(tortas).getByRole('heading', { name: 'Tortas' })).toBeInTheDocument();
    const torta = within(tortas).getByRole('button', { name: regexDe(NOME) });
    expect(texto(torta)).not.toContain('Custo');
    expect(texto(torta)).not.toContain('30,88');
    expect(texto(torta)).toContain('R$ 164,40');
    // só a busca é campo de texto (a caixa da busca é "searchbox"); nada de números editáveis na lista
    expect(screen.queryAllByRole('textbox')).toEqual([]);
    expect(screen.queryAllByRole('spinbutton')).toHaveLength(0);
    // um controle por produto: a disponibilidade (À venda, Esgotado visível, Fora da vitrine)
    expect(linhas()).toHaveLength(14);
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: regexDe(NOME) })).not.toBeInTheDocument();
    expect(document.querySelector('select')).toBeNull();
    expect(screen.queryByRole('heading', { level: 1 })).toBeNull();
    const pagina = document.querySelector('.max-w-7xl')!;
    expect(pagina).toHaveClass('px-4', 'md:px-8');
    expect(pagina).not.toHaveClass('mx-auto');
  });

  it('um produto sem preço de venda mostra "Sem preço de venda"', async () => {
    servidor.produtos = servidor.produtos.map((p) => (p.id === TORTA ? { ...p, modoDePreco: 'informado' as const, precoInformado: undefined } : p));
    await abrir();
    expect(texto(linhaDe(NOME))).toContain('Sem preço de venda');
  });

  it('a página Produtos não mostra o PAX (pedido da dona de 04/11/2026); os dados ficam', async () => {
    await abrir();
    expect(screen.queryByLabelText('PAX (pessoas)')).toBeNull();
    expect(screen.queryByRole('button', { name: /^Ingredientes para/ })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Planejar Evento' })).toBeNull();
    expect(guardado()).toMatchObject({ porPax: 1, custo: 30.88 });
  });

  it('um clique na linha chama o ponto único aoAbrir(id); também pelo teclado (a linha é um botão)', async () => {
    const aoAbrir = vi.fn();
    await abrir({ aoAbrir });
    const botao = linhaDe(NOME);
    clicar(botao); // abre também a janela do produto, que esconde o resto da tela
    expect(aoAbrir).toHaveBeenCalledTimes(1);
    expect(aoAbrir).toHaveBeenCalledWith(TORTA);
    expect(botao.tagName).toBe('BUTTON');
    expect(botao).toHaveAttribute('type', 'button');
  });

  it('abre em "Meus produtos"; as abas em outro buffet são três; a página não tem janela aberta', async () => {
    await abrir();
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['Na vitrine', 'Meus produtos', 'Produtos Festa salva']);
    expect(abaDe('Meus produtos')).toHaveAttribute('aria-selected', 'true');
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

// ================= "Na vitrine" e "Meus produtos" (adm/produtos-na-vitrine.test.tsx) =================

describe('Produtos: "Na vitrine" e "Meus produtos"', () => {
  it('"Tirar da vitrine" esconde do cliente sem apagar; "Pôr na vitrine" volta', async () => {
    await abrir();
    const total = servidor.produtos.length;

    clicar(within(itemDe(NOME)).getByRole('button', { name: 'Tirar da vitrine' }));
    await waitFor(() => expect(disponibilidadeDe(guardado()!)).toBe('oculto'));
    expect(servidor.produtos.length).toBe(total);
    // continua em Meus produtos, agora com "Pôr na vitrine"
    expect(await within(itemDe(NOME)).findByRole('button', { name: 'Pôr na vitrine' })).toBeInTheDocument();

    // em Na vitrine, não aparece
    clicar(abaDe('Na vitrine'));
    expect(screen.queryByRole('button', { name: regexDe(NOME) })).toBeNull();
    expect(screen.getAllByRole('button', { name: 'Tirar da vitrine' }).length).toBe(total - 1);
    expect(screen.queryByRole('button', { name: 'Pôr na vitrine' })).toBeNull();

    clicar(abaDe('Meus produtos'));
    clicar(within(itemDe(NOME)).getByRole('button', { name: 'Pôr na vitrine' }));
    await waitFor(() => expect(disponibilidadeDe(guardado()!)).toBe('a-venda'));
    clicar(abaDe('Na vitrine'));
    expect(await screen.findByRole('button', { name: regexDe(NOME) })).toBeInTheDocument();
  });

  it('o produto "À venda" sem preço de venda não está em "Na vitrine" e o "Pôr na vitrine" dele fica desativado', async () => {
    servidor.produtos = servidor.produtos.map((p) => (p.id === TORTA ? { ...p, modoDePreco: 'informado' as const, disponibilidade: 'a-venda' as const, precoInformado: undefined } : p));
    await abrir();
    expect(within(itemDe(NOME)).getByRole('button', { name: 'Pôr na vitrine' })).toBeDisabled();
    expect(within(itemDe(NOME)).queryByRole('button', { name: 'Tirar da vitrine' })).toBeNull();
    clicar(abaDe('Na vitrine'));
    expect(screen.queryByRole('button', { name: regexDe(NOME) })).toBeNull();
  });

  it('a disponibilidade da lista grava na hora, sem mexer no resto do produto', async () => {
    await abrir();
    expect(disponibilidadeDaLinha(NOME)).toHaveTextContent('À venda');
    abrirMenu(disponibilidadeDaLinha(NOME));
    expect(await screen.findByRole('menuitemcheckbox', { name: 'Esgotado visível' })).toBeInTheDocument();
    clicar(screen.getByRole('menuitemcheckbox', { name: 'Fora da vitrine' }));
    await waitFor(() => expect(guardado()?.disponibilidade).toBe('oculto'));
    const p = guardado()!;
    expect([p.custo, p.percentualVenda, p.porPax]).toEqual([30.88, 80, 1]);
    await waitFor(() => expect(disponibilidadeDaLinha(NOME)).toHaveTextContent('Fora da vitrine'));
    expect(chamadasDe('produtos', 'salvar')).toHaveLength(1);
  });

  it("sem preço de venda, \"À venda\" e \"Esgotado visível\" ficam apagadas e escolher não grava; \"Fora da vitrine\" continua livre", async () => {
    servidor.produtos = servidor.produtos.map((p) => (p.id === TORTA ? { ...p, modoDePreco: "informado" as const, precoInformado: undefined, disponibilidade: "oculto" as const } : p));
    await abrir();
    abrirMenu(disponibilidadeDaLinha(NOME));
    const venda = await screen.findByRole("menuitemcheckbox", { name: "À venda" });
    const esgotado = screen.getByRole("menuitemcheckbox", { name: "Esgotado visível" });
    expect(venda).toHaveAttribute("aria-disabled", "true");
    expect(esgotado).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByRole("menuitemcheckbox", { name: "Fora da vitrine" })).not.toHaveAttribute("aria-disabled", "true");
    clicar(venda);
    clicar(esgotado);
    expect(chamadasDe("produtos", "salvar")).toHaveLength(0);
    expect(disponibilidadeDe(guardado()!)).toBe("oculto");
  });

  it('produto guardado sem `ativo` continua à venda', async () => {
    await abrir();
    expect(disponibilidadeDaLinha(NOME)).toHaveTextContent('À venda');
    expect(apareceNaLoja(guardado()!)).toBe(true);
  });
});

// ================= busca e seleção (adm/produtos-busca-e-selecao.test.tsx) =================

describe('Produtos: busca e seleção', () => {
  it('"Categorias" aparece só na aba "Na vitrine"', async () => {
    await abrir();
    expect(screen.queryByRole('button', { name: 'Categorias' })).toBeNull();
    clicar(abaDe('Na vitrine'));
    expect(screen.getByRole('button', { name: 'Categorias' })).toBeInTheDocument();
    clicar(abaDe('Meus produtos'));
    expect(screen.queryByRole('button', { name: 'Categorias' })).toBeNull();
  });

  it('a busca filtra as linhas da aba pelo nome, sem acento e sem maiúscula', async () => {
    await abrir();
    const esperados = servidor.produtos.filter((p) => semAcento(p.nome).includes('torta'));
    expect(esperados.length).toBeGreaterThan(0);
    expect(esperados.length).toBeLessThan(servidor.produtos.length);
    digitar(screen.getByRole('searchbox', { name: 'Buscar produto' }), 'TORTA');
    expect(linhas()).toHaveLength(esperados.length);
    digitar(screen.getByRole('searchbox', { name: 'Buscar produto' }), 'poro');
    expect(linhas()).toHaveLength(servidor.produtos.filter((p) => semAcento(p.nome).includes('poro')).length);
  });

  it('com a seleção, "Tirar da vitrine" e "Pôr na vitrine" valem para todos os selecionados', async () => {
    await abrir();
    const [a, b] = servidor.produtos.filter(apareceNaLoja);
    const naVitrine = servidor.produtos.filter(apareceNaLoja);
    clicar(abaDe('Na vitrine'));
    expect(linhas()).toHaveLength(naVitrine.length);
    expect(screen.getByText('Nenhum selecionado')).toBeInTheDocument();
    clicar(screen.getByLabelText(`Selecionar ${a.nome}`));
    clicar(screen.getByLabelText(`Selecionar ${b.nome}`));
    expect(screen.getByText('2 selecionados')).toBeInTheDocument();
    clicar(lote().getByRole('button', { name: 'Tirar da vitrine' }));
    await waitFor(() => expect(linhas()).toHaveLength(naVitrine.length - 2), { timeout: 5000 });
    expect(servidor.produtos.filter((p) => p.id === a.id || p.id === b.id).some(apareceNaLoja)).toBe(false);
    expect(screen.getByText('Nenhum selecionado')).toBeInTheDocument();

    clicar(abaDe('Meus produtos'));
    clicar(screen.getByLabelText(`Selecionar ${a.nome}`));
    clicar(screen.getByLabelText(`Selecionar ${b.nome}`));
    clicar(lote().getByRole('button', { name: 'Pôr na vitrine' }));
    await waitFor(() => expect(servidor.produtos.filter((p) => p.id === a.id || p.id === b.id).every(apareceNaLoja)).toBe(true), { timeout: 5000 });
  });

  it('"Pôr na vitrine" em lote pula o que não tem preço de venda', async () => {
    servidor.produtos = servidor.produtos.map((p) =>
      p.id === TORTA ? { ...p, modoDePreco: 'informado' as const, precoInformado: undefined, disponibilidade: 'oculto' as const } : p,
    );
    await abrir();
    clicar(screen.getByLabelText(`Selecionar ${NOME}`));
    clicar(lote().getByRole('button', { name: 'Pôr na vitrine' }));
    await waitFor(() => expect(screen.getByText('Nenhum selecionado')).toBeInTheDocument());
    expect(disponibilidadeDe(guardado()!)).toBe('oculto');
    expect(chamadasDe('produtos', 'salvar')).toHaveLength(0);
  });

  it('"Selecionar todos os visíveis" marca só as linhas que a busca deixou', async () => {
    await abrir();
    digitar(screen.getByRole('searchbox', { name: 'Buscar produto' }), 'torta');
    const visiveis = linhas().length;
    clicar(screen.getByLabelText('Selecionar todos os visíveis'));
    expect(screen.getByText(visiveis === 1 ? '1 selecionado' : `${visiveis} selecionados`)).toBeInTheDocument();
  });

  it('as pílulas: "Todas" e uma por categoria da aba; filtra a lista; ao trocar de aba volta a "Todas"', async () => {
    await abrir();
    const categorias = [...new Set(servidor.produtos.map((p) => p.categoria))];
    expect(categorias.length).toBeGreaterThan(1);
    const nomes = pilulas().getAllByRole('button').map((b) => b.textContent);
    expect(nomes[0]).toBe('Todas');
    expect([...nomes.slice(1)].sort()).toEqual([...categorias].sort());
    expect(pilulas().getByRole('button', { name: 'Todas' })).toHaveAttribute('aria-pressed', 'true');

    const [primeira, segunda] = categorias;
    clicar(pilulas().getByRole('button', { name: primeira }));
    expect(screen.getByRole('region', { name: primeira })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: segunda })).toBeNull();

    clicar(abaDe('Na vitrine'));
    expect(pilulas().getByRole('button', { name: 'Todas' })).toHaveAttribute('aria-pressed', 'true');
  });
});

// ================= "Produtos Festa salva" e a loja Regra 3 =================

describe('Produtos: "Produtos Festa salva" e a loja Regra 3', () => {
  it('no Regra 3 (a loja da entrada tem o id dele) não há a aba "Produtos Festa salva"', async () => {
    servidor.lojaId = REGRA_3;
    await abrir();
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['Na vitrine', 'Meus produtos']);
    expect(screen.queryByRole('tab', { name: 'Produtos Festa salva' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Novo produto' })).toBeInTheDocument();
  });

  it('em outro buffet, a aba lista só os copiados, como as outras abas, e leva a "Modelos festa salva" para copiar outros', async () => {
    servidor.produtos = servidor.produtos.map((p) => (p.id === TORTA ? { ...p, origemNoRegra3: 'torta' } : p));
    await abrir({ esperarATorta: false });
    // "Meus produtos" deixa de listar o copiado
    expect(screen.queryByRole('button', { name: regexDe(NOME) })).toBeNull();
    clicar(abaDe('Produtos Festa salva'));
    const painel = screen.getByRole('tabpanel');
    const ver = within(painel).getByRole('link', { name: 'Ver em Modelos festa salva' });
    expect(ver).toHaveAttribute('href', '/encomendas/modelos?aba=produtos');
    expect(ver).not.toHaveAttribute('target');
    const linha = within(painel).getByText(regexDe(NOME)).closest('li')!;
    expect(within(linha).getByRole('button', { name: `${NOME}: disponibilidade` })).toBeInTheDocument();
    expect(within(painel).getAllByRole('listitem')).toHaveLength(1);
    expect(within(painel).queryByRole('button', { name: 'Importar' })).toBeNull();
    digitar(within(painel).getByRole('searchbox', { name: 'Buscar produto' }), 'nada assim');
    expect(within(painel).queryByText(regexDe(NOME))).toBeNull();
  });

  it('"Ver em Modelos festa salva" só aparece na aba "Produtos Festa salva"', async () => {
    await abrir();
    expect(screen.queryByRole('link', { name: 'Ver em Modelos festa salva' })).toBeNull();
    clicar(abaDe('Produtos Festa salva'));
    expect(screen.getByRole('link', { name: 'Ver em Modelos festa salva' })).toBeInTheDocument();
  });

  it('"Novo produto" só na aba "Meus produtos" (pedido da dona de 11/11/2026)', async () => {
    await abrir();
    expect(screen.getByRole('button', { name: 'Novo produto' })).toBeInTheDocument();
    clicar(abaDe('Na vitrine'));
    expect(screen.queryByRole('button', { name: 'Novo produto' })).toBeNull();
    clicar(abaDe('Produtos Festa salva'));
    expect(screen.queryByRole('button', { name: 'Novo produto' })).toBeNull();
    clicar(abaDe('Meus produtos'));
    expect(screen.getByRole('button', { name: 'Novo produto' })).toBeInTheDocument();
  });

  it('a linha da cópia também chama o ponto único aoAbrir(id)', async () => {
    servidor.produtos = servidor.produtos.map((p) => (p.id === TORTA ? { ...p, origemNoRegra3: 'torta' } : p));
    const aoAbrir = vi.fn();
    await abrir({ aoAbrir, esperarATorta: false });
    clicar(abaDe('Produtos Festa salva'));
    clicar(await screen.findByRole('button', { name: regexDe(NOME) }));
    expect(aoAbrir).toHaveBeenCalledWith(TORTA);
  });
});

// ================= "Importar planilha" =================

describe('Produtos: "Importar planilha"', () => {
  it('é um botão que abre a janela da importação (só com a aba Produtos)', async () => {
    await abrir();
    expect(screen.queryByRole('link', { name: 'Importar planilha' })).toBeNull();
    clicar(screen.getByRole('button', { name: 'Importar planilha' }));
    const janela = await screen.findByRole('dialog', { name: 'Importar planilha' }, { timeout: 10_000 });
    expect(within(janela).queryByRole('button', { name: 'Insumos' })).toBeNull();
  });
});

// ================= as estrelas de destaque =================

describe('Produtos: as estrelas de destaque', () => {
  it('só na aba "Na vitrine" e com "Ver todas"; a estrela grava os destaques relendo a configuração', async () => {
    servidor.configuracao = { chavePix: 'pix', whatsapp: '11', nomeDoBuffet: 'Loja' };
    await abrir();
    expect(screen.queryAllByRole('button', { name: 'Destaque na categoria' })).toHaveLength(0);
    clicar(abaDe('Na vitrine'));
    const estrelas = await screen.findAllByRole('button', { name: 'Destaque na categoria' });
    expect(estrelas).toHaveLength(14);
    const estrela = within(itemDe(NOME)).getByRole('button', { name: 'Destaque na categoria' });
    expect(estrela).toHaveAttribute('aria-pressed', 'false');
    clicar(estrela);
    await waitFor(() => expect(servidor.configuracao.destaquesNaCategoria).toEqual([TORTA]));
    // a parte que já estava guardada segue como está
    expect(servidor.configuracao).toMatchObject({ chavePix: 'pix', whatsapp: '11', nomeDoBuffet: 'Loja' });
    expect(chamadasDe('configuracao', 'obter').length).toBeGreaterThan(0);
    await waitFor(() => expect(within(itemDe(NOME)).getByRole('button', { name: 'Destaque na categoria' })).toHaveAttribute('aria-pressed', 'true'));
    expect(screen.getAllByText('1 de 4').length).toBe(1);
  });

  it('sem estrelas quando a loja mostra "Todas" de outro jeito', async () => {
    servidor.configuracao = { comoMostrarTodas: 'cardapio-completo' };
    await abrir();
    clicar(abaDe('Na vitrine'));
    await waitFor(() => expect(chamadasDe('configuracao', 'obter').length).toBeGreaterThan(0));
    expect(screen.queryAllByRole('button', { name: 'Destaque na categoria' })).toHaveLength(0);
  });
});

// ================= fotos pela ponte =================

describe('Produtos: as fotos dos produtos', () => {
  it('chegam como o servidor guarda ({ id, tipo, miniatura }) e a janela as mostra pelo endereço completo da loja, sem token', async () => {
    servidor.produtos = servidor.produtos.map((p) => (p.id === TORTA ? { ...p, fotos: [{ id: 'f1', tipo: 'image/webp', miniatura: 'f1-pequena' }] } : p));
    const { qc } = await abrir();
    const produtos = qc.getQueryData<Produto[]>(chavesDasEncomendas.produtos)!;
    expect(produtos.find((p) => p.id === TORTA)?.fotos).toEqual([{ id: 'f1', tipo: 'image/webp', miniatura: 'f1-pequena' }]);
    // a lista não mostra fotos (como a origem); a janela do produto, sim
    expect(screen.queryAllByRole('img', { name: /^Foto/ })).toHaveLength(0);
    clicar(screen.getByRole('button', { name: regexDe(NOME) }));
    const janela = await screen.findByRole('dialog', { name: NOME });
    expect(await within(janela).findByRole('img', { name: `Foto 1 de ${NOME}` })).toHaveAttribute('src', `${ENDERECO_DAS_ENCOMENDAS}/festa-salva/api/midia/f1`);
  });
});

// ================= "Novo produto" =================

describe('Produtos: "Novo produto"', () => {
  it('abre o cadastro (decisão da dona na etapa 2), na primeira categoria da lista, com a escolha da embalagem', async () => {
    await abrir();
    clicar(screen.getByRole('button', { name: 'Novo produto' }));
    const janela = await screen.findByRole('dialog', { name: 'Novo produto' });
    expect(within(janela).getByLabelText('Nome')).toBeInTheDocument();
    expect(within(janela).getByLabelText('Categoria')).toHaveTextContent('Tortas');
    expect(within(janela).getByRole('button', { name: 'Escolher embalagem' })).toBeInTheDocument();
    expect(within(janela).getByRole('button', { name: 'Salvar' })).toBeInTheDocument();
  });

  it('Salvar sem nome nem preço mostra os erros e não grava; com os dados, cria o produto e fecha', async () => {
    await abrir();
    clicar(screen.getByRole('button', { name: 'Novo produto' }));
    const janela = await screen.findByRole('dialog', { name: 'Novo produto' });
    clicar(within(janela).getByRole('button', { name: 'Salvar' }));
    expect(await within(janela).findByText('Informe o nome do produto.')).toBeInTheDocument();
    expect(within(janela).getByText('Informe o preço de venda, maior que zero.')).toBeInTheDocument();
    expect(within(janela).getByText('Confira os campos marcados.')).toBeInTheDocument();
    expect(chamadasDe('produtos', 'criar')).toHaveLength(0);

    digitar(within(janela).getByLabelText('Nome'), 'Pavê de teste');
    digitar(within(janela).getByLabelText('Preço de venda (R$)'), '45,50');
    clicar(within(janela).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(chamadasDe('produtos', 'criar')).toHaveLength(1));
    const enviado = chamadasDe('produtos', 'criar')[0].args[0] as Record<string, unknown>;
    expect(enviado).toMatchObject({ nome: 'Pavê de teste', categoria: 'Tortas', disponibilidade: 'a-venda', modoDePreco: 'informado', precoInformado: 45.5, embalagemId: '' });
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Novo produto' })).toBeNull());
    expect(await screen.findByRole('button', { name: regexDe('Pavê de teste') })).toBeInTheDocument();
  });

  it('a recusa do servidor aparece na janela, que continua aberta', async () => {
    servidor.falhas.set('produtos.criar', { status: 400, mensagem: 'A categoria não existe na lista da loja.' });
    await abrir();
    clicar(screen.getByRole('button', { name: 'Novo produto' }));
    const janela = await screen.findByRole('dialog', { name: 'Novo produto' });
    digitar(within(janela).getByLabelText('Nome'), 'Pavê de teste');
    digitar(within(janela).getByLabelText('Preço de venda (R$)'), '45');
    clicar(within(janela).getByRole('button', { name: 'Salvar' }));
    expect(await within(janela).findByText('A categoria não existe na lista da loja.')).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Novo produto' })).toBeInTheDocument();
  });

  it('Cancelar fecha a janela sem gravar', async () => {
    await abrir();
    clicar(screen.getByRole('button', { name: 'Novo produto' }));
    const janela = await screen.findByRole('dialog', { name: 'Novo produto' });
    clicar(within(janela).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(chamadasDe('produtos', 'criar')).toHaveLength(0);
  });

  it('o Preço calculado pede a receita e mostra a conta; o Preço informado esconde a conta', async () => {
    await abrir();
    clicar(screen.getByRole('button', { name: 'Novo produto' }));
    const janela = await screen.findByRole('dialog', { name: 'Novo produto' });
    clicar(within(janela).getByRole('radio', { name: /Preço calculado/ }));
    expect(within(janela).getByLabelText('% de venda')).toBeInTheDocument();
    expect(within(janela).getByText('Escolha a receita para ver o custo e o preço.')).toBeInTheDocument();
    expect(within(janela).queryByLabelText('Preço de venda (R$)')).toBeNull();
    clicar(within(janela).getByRole('radio', { name: /Preço informado/ }));
    expect(within(janela).getByLabelText('Preço de venda (R$)')).toBeInTheDocument();
  });

  it('o link de vídeo fora do YouTube e do Vimeo é recusado ao salvar', async () => {
    await abrir();
    clicar(screen.getByRole('button', { name: 'Novo produto' }));
    const janela = await screen.findByRole('dialog', { name: 'Novo produto' });
    digitar(within(janela).getByLabelText('Nome'), 'Pavê de teste');
    digitar(within(janela).getByLabelText('Preço de venda (R$)'), '45');
    digitar(within(janela).getByLabelText('Ou o link do vídeo (YouTube ou Vimeo)'), 'https://exemplo.com/video');
    clicar(within(janela).getByRole('button', { name: 'Salvar' }));
    expect(await within(janela).findByText('Link de vídeo não reconhecido. Use um link do YouTube ou do Vimeo.')).toBeInTheDocument();
    expect(chamadasDe('produtos', 'criar')).toHaveLength(0);
  });
});

// ================= a janela Categorias da vitrine (adm/janela-das-categorias.test.tsx) =================

describe('Produtos: janela Categorias da vitrine', () => {
  async function abrirCategorias() {
    await abrir();
    clicar(abaDe('Na vitrine'));
    clicar(await screen.findByRole('button', { name: 'Categorias' }));
    const janela = await screen.findByRole('dialog', { name: 'Categorias da vitrine' });
    await within(janela).findAllByRole('button', { name: /^Subir / });
    return janela;
  }
  const nomes = (janela: HTMLElement) => within(janela).getAllByRole('listitem').map((li) => li.querySelector('span.truncate')?.textContent);

  it('lista as categorias na ordem e cria uma nova', async () => {
    const janela = await abrirCategorias();
    expect(nomes(janela)).toEqual(CATEGORIAS);
    clicar(within(janela).getByRole('button', { name: 'Nova categoria' }));
    digitar(within(janela).getByLabelText('Nome da categoria'), 'Bebidas');
    clicar(within(janela).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(nomes(janela)).toContain('Bebidas'));
    expect(servidor.categorias).toContain('Bebidas');
  });

  it('Renomear e Excluir são ícones (lápis e lixeira) com o nome no aria-label e no title, só à vista com o mouse ou o foco na linha; sem a contagem', async () => {
    const janela = await abrirCategorias();
    const linha = (nome: string) => within(janela).getByText(nome, { selector: 'span' }).closest('li')!;
    const renomear = within(janela).getByRole('button', { name: 'Renomear Tortas' });
    const excluir = within(janela).getByRole('button', { name: 'Excluir Tortas' });
    expect(renomear).toHaveAttribute('title', 'Renomear');
    expect(excluir).toHaveAttribute('title', 'Excluir');
    expect(renomear.textContent).toBe('');
    expect(excluir.textContent).toBe('');
    expect(renomear.querySelector('svg')).not.toBeNull();
    const acoes = renomear.parentElement!;
    expect(acoes.className).toMatch(/(^| )opacity-0( |$)/);
    expect(acoes.className).toContain('group-hover/linha:opacity-100');
    expect(acoes.className).toContain('group-focus-within/linha:opacity-100');
    expect(acoes.className).toContain('[@media(hover:none)]:opacity-100');
    expect(within(linha('Pratos Principais')).queryByText('1')).toBeNull();
    clicar(renomear);
    const campo = within(janela).getByLabelText('Nome da categoria');
    expect(campo.closest('li')).toBe(within(janela).getByRole('button', { name: 'Subir Tortas' }).closest('li'));
    expect(within(campo.closest('li')!).getByRole('button', { name: 'Salvar' })).toBeInTheDocument();
  });

  it('renomeia uma categoria e o nome muda nos produtos', async () => {
    const janela = await abrirCategorias();
    clicar(within(janela).getByRole('button', { name: 'Renomear Tortas' }));
    digitar(within(janela).getByLabelText('Nome da categoria'), 'Tortas Salgadas');
    clicar(within(janela).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(nomes(janela)[0]).toBe('Tortas Salgadas'));
    expect(servidor.produtos.some((p) => p.categoria === 'Tortas Salgadas')).toBe(true);
    expect(await screen.findByRole('region', { name: 'Tortas Salgadas', hidden: true })).toBeInTheDocument();
  });

  it('sobe e desce, com a primeira sem Subir e a última sem Descer', async () => {
    const janela = await abrirCategorias();
    expect(within(janela).getByRole('button', { name: 'Subir Tortas' })).toBeDisabled();
    expect(within(janela).getByRole('button', { name: 'Descer Sobremesas' })).toBeDisabled();
    clicar(within(janela).getByRole('button', { name: 'Descer Tortas' }));
    await waitFor(() => expect(nomes(janela).slice(0, 2)).toEqual(['Saladas', 'Tortas']));
    clicar(within(janela).getByRole('button', { name: 'Subir Tortas' }));
    await waitFor(() => expect(nomes(janela).slice(0, 2)).toEqual(['Tortas', 'Saladas']));
    expect(servidor.categorias.slice(0, 2)).toEqual(['Tortas', 'Saladas']);
  });

  it('exclui uma categoria sem produtos depois de confirmar', async () => {
    servidor.categorias = [...CATEGORIAS, 'Vazia'];
    const janela = await abrirCategorias();
    clicar(within(janela).getByRole('button', { name: 'Excluir Vazia' }));
    expect(within(janela).getByText('Excluir a categoria Vazia?')).toBeInTheDocument();
    expect(within(janela).queryByText(/produtos estão nela/)).toBeNull();
    clicar(within(janela).getByRole('button', { name: 'Excluir' }));
    await waitFor(() => expect(nomes(janela)).not.toContain('Vazia'));
    expect(servidor.categorias).not.toContain('Vazia');
  });

  it('exclui uma categoria com produtos escolhendo para onde eles vão', async () => {
    const janela = await abrirCategorias();
    clicar(within(janela).getByRole('button', { name: 'Excluir Pratos Principais' }));
    expect(within(janela).getByText('Excluir a categoria Pratos Principais?')).toBeInTheDocument();
    expect(within(janela).getByText('1 produtos estão nela. Para qual categoria eles vão?')).toBeInTheDocument();
    // sem escolher, o servidor recusa e a recusa aparece junto da ação
    clicar(within(janela).getByRole('button', { name: 'Mover e excluir' }));
    expect(await within(janela).findByText('Escolha para qual categoria os produtos vão.')).toBeInTheDocument();
    abrirMenu(within(janela).getByLabelText(/Para qual categoria/));
    clicar(await screen.findByRole('menuitemcheckbox', { name: 'Sobremesas' }));
    clicar(within(janela).getByRole('button', { name: 'Mover e excluir' }));
    await waitFor(() => expect(nomes(janela)).not.toContain('Pratos Principais'));
    expect(servidor.produtos.find((p) => p.nome === 'Beef Wellington')?.categoria).toBe('Sobremesas');
  });

  it('mostra as recusas: nome repetido e nome vazio', async () => {
    const janela = await abrirCategorias();
    clicar(within(janela).getByRole('button', { name: 'Nova categoria' }));
    digitar(within(janela).getByLabelText('Nome da categoria'), 'tortas');
    clicar(within(janela).getByRole('button', { name: 'Salvar' }));
    expect(await within(janela).findByText('Já existe uma categoria com esse nome.')).toBeInTheDocument();
    digitar(within(janela).getByLabelText('Nome da categoria'), '');
    clicar(within(janela).getByRole('button', { name: 'Salvar' }));
    expect(await within(janela).findByText('Dê um nome à categoria.')).toBeInTheDocument();
    clicar(within(janela).getByRole('button', { name: 'Cancelar' }));
    expect(within(janela).queryByText('Dê um nome à categoria.')).toBeNull();
    expect(within(janela).queryByText('Já existe uma categoria com esse nome.')).toBeNull();
  });

  it('as setas não fecham o painel aberto nem apagam o que foi digitado', async () => {
    const janela = await abrirCategorias();
    clicar(within(janela).getByRole('button', { name: 'Nova categoria' }));
    digitar(within(janela).getByLabelText('Nome da categoria'), 'Bebi');
    clicar(within(janela).getByRole('button', { name: 'Descer Tortas' }));
    await waitFor(() => expect(nomes(janela).slice(0, 2)).toEqual(['Saladas', 'Tortas']));
    expect(within(janela).getByLabelText('Nome da categoria')).toHaveValue('Bebi');
  });

  it('recusa excluir a última categoria', async () => {
    servidor.categorias = ['Pratos Principais'];
    const janela = await abrirCategorias();
    expect(nomes(janela)).toEqual(['Pratos Principais']);
    clicar(within(janela).getByRole('button', { name: 'Excluir Pratos Principais' }));
    clicar(within(janela).getByRole('button', { name: 'Mover e excluir' }));
    expect(await within(janela).findByText('A loja precisa ter pelo menos uma categoria.')).toBeInTheDocument();
  });

  it('o ícone da categoria: abre a escolha, grava e "Sem ícone" tira', async () => {
    const janela = await abrirCategorias();
    clicar(within(janela).getByRole('button', { name: 'Ícone da categoria Tortas' }));
    const escolha = await screen.findByRole('group', { name: 'Ícone da categoria Tortas' });
    const primeiro = within(escolha).getAllByRole('button').find((b) => b.hasAttribute('aria-pressed'))!;
    clicar(primeiro);
    await waitFor(() => expect(chamadasDe('categorias', 'definirIcone')).toHaveLength(1));
    expect(Object.keys(servidor.icones)).toEqual(['Tortas']);
  });
});

// ================= o papel leitura =================

describe('Produtos: papel leitura', () => {
  it('vê tudo e não vê nada que grava: sem caixas, ações em lote, estrelas, Categorias, Novo produto, disponibilidade, Importar planilha', async () => {
    servidor.papel = 'leitura';
    const { qc } = await abrir();
    expect(qc.getQueryData<{ papel: string }>(['encomendas', 'entrada', 'u1'])?.papel).toBe('leitura');
    // a lista e o preço aparecem
    expect(texto(linhaDe(NOME))).toContain('R$ 164,40');
    expect(screen.queryAllByRole('checkbox')).toHaveLength(0);
    expect(screen.queryByText('Selecionar todos os visíveis')).toBeNull();
    expect(screen.queryByRole('group', { name: 'Ações em lote' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Novo produto' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Importar planilha' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Pôr na vitrine' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Tirar da vitrine' })).toBeNull();
    expect(screen.queryAllByRole('button', { name: /: disponibilidade$/ })).toHaveLength(0);
    expect(within(itemDe(NOME)).getByText('À venda')).toBeInTheDocument();
    clicar(abaDe('Na vitrine'));
    await waitFor(() => expect(chamadasDe("configuracao", "obter").length).toBeGreaterThan(0));
    clicar(abaDe('Produtos Festa salva'));
    // quem só lê também vê os modelos
    expect(screen.getByRole('link', { name: 'Ver em Modelos festa salva' })).toHaveAttribute('href', '/encomendas/modelos?aba=produtos');
    clicar(abaDe('Na vitrine'));
    expect(screen.queryByRole('button', { name: 'Categorias' })).toBeNull();
    expect(screen.queryAllByRole('button', { name: 'Destaque na categoria' })).toHaveLength(0);
    expect(chamadasDe('produtos', 'salvar')).toHaveLength(0);
  });

  it('ainda abre o produto pela linha (a janela é só leitura na tarefa 6)', async () => {
    servidor.papel = 'leitura';
    const aoAbrir = vi.fn();
    await abrir({ aoAbrir });
    clicar(linhaDe(NOME));
    expect(aoAbrir).toHaveBeenCalledWith(TORTA);
  });
});

// ================= a lista não carrega =================

describe('Produtos: erro ao carregar', () => {
  it('mostra o aviso quando os produtos não vêm', async () => {
    servidor.falhas.set('produtos.listar', { status: 500, mensagem: 'x' });
    const { qc } = montar();
    await esperarOPapel(qc);
    expect(await screen.findByText('Não foi possível carregar os produtos.')).toBeInTheDocument();
  });
});
