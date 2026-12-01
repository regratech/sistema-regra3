// A lista de Receitas das Encomendas dentro do Regra+ (/encomendas/receitas): os casos da lista da tela de origem
// (adm/receitas.test.tsx: a busca, as pílulas e o custo na linha; receitas-excluir-e-categoria.test.tsx: excluir a
// receita sozinha e a categoria na lista; os de Receitas de produtos-festasalva.test.tsx e de
// festa-salva-lote-e-categorias.test.tsx: as abas, a seleção e as ações em lote), com um servidor de mentira no lugar do
// repositório local. A página da receita (escala, passos, preço/kg) é da tarefa 4. Casos novos do Regra+: o papel
// `leitura`, o "Importar planilha" (link para o sistema de sempre e o ponto `aoImportar`), o "Ver em Modelos festa
// salva" como link para o sistema de sempre, a loja Regra 3 pelo id da entrada, a recusa do servidor no lote e o
// `ExcluirReceita` da página da receita.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useParams } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { PRODUTOS_DA_PLANILHA, RECEITAS } from '@/test/fixtures-encomendas/semente';
import { ENDERECO_DAS_ENCOMENDAS } from '@/encomendas/dados/api';
import { mensagemDaReceitaEmUso } from '@/encomendas/dominio/fichas';
import type { Insumo } from '@/encomendas/dominio/insumos';
import type { Preparo } from '@/encomendas/dominio/estoque';
import type { Produto, Receita } from '@/encomendas/dominio/produtos';

vi.setConfig({ testTimeout: 20_000 });

const estado = vi.hoisted(() => ({ token: 'token-da-sessao' as string | null }));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: { auth: { getSession: async () => ({ data: { session: estado.token ? { access_token: estado.token } : null } }) } },
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

const { default: ReceitasPage } = await import('@/pages/encomendas/ReceitasPage');
const { ListaDeReceitas } = await import('@/encomendas/telas/receitas/lista-de-receitas');
const { ExcluirReceita } = await import('@/encomendas/telas/receitas/excluir-receita');

const REGRA_3 = '00000000-0000-4000-8000-000000000001';
const CATEGORIAS = ['Tortas', 'Saladas', 'Pratos Principais', 'Acompanhamentos', 'Sobremesas'];
const ID_DA_TORTA_DO_PRODUTO = 'torta-de-limao-com-merengue-tostado-20cm';

const CHOCOLATE: Insumo = {
  id: 'i-chocolate',
  nome: 'Chocolate do teste',
  categoria: 'Teste',
  unidade: 'kg',
  fc: 1,
  precoPorEmbalagem: 20,
  quantidadeNaEmbalagem: 1,
  alertaQuando: 'atingir',
  saldo: 0,
  precoDefinido: true,
};

/** Uma receita nova pronta (100 g de chocolate, rende 1 kg), sem nada ligado a ela. */
const receitaNova = (id: string, titulo: string, categoria = 'Sobremesas', extra: Partial<Receita> = {}): Receita => ({
  id,
  titulo,
  categoria,
  blocos: [],
  componentes: [{ tipo: 'insumo', id: CHOCOLATE.id, quantidade: 100, unidade: 'g' }],
  rendimento: { quantidade: 1, unidade: 'kg' },
  ...extra,
});

// ---------- o servidor de mentira (POST /api/repositorio, GET /api/regramais/entrada) ----------

const servidor = {
  receitas: [] as Receita[],
  produtos: [] as Produto[],
  insumos: [] as Insumo[],
  preparos: [] as Preparo[],
  categorias: [] as string[],
  papel: 'adm' as 'adm' | 'leitura',
  lojaId: 'l1',
  entradaDemora: false,
  chamadas: [] as { grupo: string; metodo: string; args: unknown[] }[],
  falhas: new Map<string, { status: number; mensagem: string; acesso?: boolean }>(),
};

const json = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status });
const erro = (mensagem: string, status = 400) => json({ erro: mensagem }, status);
/** Como o servidor devolve um `ErroDeAcesso` do repositório (server/app.ts da origem): 400 com `acesso: true`. */
const erroDeAcesso = (mensagem: string) => json({ erro: mensagem, acesso: true }, 400);
const chamadasDe = (grupo: string, metodo: string) => servidor.chamadas.filter((c) => c.grupo === grupo && c.metodo === metodo);
const guardada = (id: string) => servidor.receitas.find((r) => r.id === id);

async function repositorio(grupo: string, metodo: string, args: unknown[]): Promise<Response> {
  servidor.chamadas.push({ grupo, metodo, args });
  const quem = `${grupo}.${metodo}`;
  const falha = servidor.falhas.get(quem);
  if (falha) return falha.acesso ? erroDeAcesso(falha.mensagem) : erro(falha.mensagem, falha.status);
  const resposta = (resultado: unknown) => json(resultado === undefined ? { vazio: true, versao: 1 } : { resultado, versao: 1 });
  if (quem === 'receitas.listar') return resposta(servidor.receitas);
  if (quem === 'receitas.salvar') {
    const r = args[0] as Receita;
    servidor.receitas = servidor.receitas.map((x) => (x.id === r.id ? r : x));
    return resposta(undefined);
  }
  if (quem === 'receitas.excluir') {
    // a regra do servidor (a mesma de `repos.receitas.excluir` da origem): a receita ligada a um produto ou a um preparo pronto não sai
    const id = String(args[0]);
    if (!guardada(id)) return erroDeAcesso('Receita não encontrada.');
    const usos = [
      ...servidor.produtos.filter((p) => p.receitaId === id).map((p) => `${p.nome} (produto)`),
      ...servidor.preparos.filter((p) => p.receitaId === id).map((p) => `${p.nome} (preparo pronto)`),
    ];
    if (usos.length) return erroDeAcesso(mensagemDaReceitaEmUso(usos));
    servidor.receitas = servidor.receitas.filter((r) => r.id !== id);
    return resposta(undefined);
  }
  if (quem === 'produtos.listar') return resposta(servidor.produtos);
  if (quem === 'insumos.listar') return resposta(servidor.insumos);
  if (quem === 'preparos.listar') return resposta(servidor.preparos);
  if (quem === 'precos.obter') return resposta({});
  if (quem === 'categorias.listar') return resposta(servidor.categorias);
  return erro(`Método desconhecido: ${quem}`, 404);
}

const fetchFalso = vi.fn(async (url: string, init?: RequestInit) => {
  const caminho = new URL(url).pathname;
  if (caminho === '/api/regramais/entrada') {
    if (servidor.entradaDemora) return new Promise<Response>(() => undefined);
    return json({ loja: { id: servidor.lojaId, nome: 'Festa Salva', endereco: 'menu.festasalva.com.br/festa-salva' }, papel: servidor.papel, plataforma: false });
  }
  if (caminho === '/api/repositorio') {
    const { grupo, metodo, args } = JSON.parse(String(init?.body));
    return repositorio(grupo, metodo, args);
  }
  return erro('Não encontrado.', 404);
});

// ---------- montagem e atalhos ----------

function montar(opcoes: { aoImportar?: () => void; inicial?: string } = {}) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const tela = render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[opcoes.inicial ?? '/encomendas/receitas']}>
        <Routes>
          <Route path="/encomendas/receitas" element={opcoes.aoImportar ? <ListaDeReceitas aoImportar={opcoes.aoImportar} /> : <ReceitasPage />} />
          <Route path="/encomendas/receitas/:id" element={<PaginaDaReceita />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return { ...tela, qc };
}

/** A página da receita é da tarefa 4: aqui só o botão "Excluir receita" que ela vai ter. */
function PaginaDaReceita() {
  const r = guardada(useParams().id ?? '')!;
  return <ExcluirReceita receita={{ id: r.id, titulo: r.titulo }} />;
}

const montarNaReceita = (id: string) => montar({ inicial: `/encomendas/receitas/${id}` });

const esperarOPapel = (qc: QueryClient) => waitFor(() => expect(qc.getQueryState(['encomendas', 'entrada', 'u1'])?.status).toBe('success'));
const clicar = (el: Element) => fireEvent.click(el);
const digitar = (el: HTMLElement, texto: string) => fireEvent.change(el, { target: { value: texto } });
const abrirMenu = (botao: HTMLElement) => fireEvent.keyDown(botao, { key: 'Enter' }); // o jsdom não tem PointerEvent de verdade
const abaDe = (nome: string) => screen.getByRole('tab', { name: nome });
const lote = () => within(screen.getByRole('group', { name: 'Ações em lote' }));
const pilulas = () => within(screen.getByRole('navigation', { name: 'Categorias' }));
const link = (nome: RegExp | string) => screen.getByRole('link', { name: nome });
const semLink = (nome: RegExp | string) => screen.queryByRole('link', { name: nome });
const buscar = (texto: string) => digitar(screen.getByRole('searchbox', { name: 'Buscar receita' }), texto);

/** Abre a lista (como ADM, sem nada marcado) e espera as receitas aparecerem. */
async function abrir() {
  const tela = montar();
  await screen.findByRole('link', { name: /Torta de frango/ });
  await esperarOPapel(tela.qc);
  return tela;
}

beforeEach(() => {
  servidor.receitas = [
    ...RECEITAS,
    receitaNova('r-brigadeiro', 'Brigadeiro do teste'),
    receitaNova('r-beijinho', 'Beijinho do teste'),
  ];
  servidor.produtos = PRODUTOS_DA_PLANILHA.map((p) => ({ ...p }));
  servidor.insumos = [CHOCOLATE];
  servidor.preparos = [];
  servidor.categorias = [...CATEGORIAS];
  servidor.papel = 'adm';
  servidor.lojaId = 'l1';
  servidor.entradaDemora = false;
  servidor.chamadas = [];
  servidor.falhas = new Map();
  fetchFalso.mockClear();
  estado.token = 'token-da-sessao';
  vi.stubGlobal('fetch', fetchFalso);
  // o endereço das Encomendas é o do ambiente de teste
  expect(ENDERECO_DAS_ENCOMENDAS).toBeTruthy();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

// ================= a lista (adm/receitas.test.tsx) =================

describe('Receitas: a lista', () => {
  it('a busca por ingrediente acha a receita, sem se importar com acento ou caixa', async () => {
    await abrir();
    buscar('DAMASCO');
    expect(link(/Couscous marroquino com frutas secas/)).toBeInTheDocument();
    expect(semLink(/Torta de frango/)).toBeNull();
    buscar('zzzz');
    expect(screen.getByText('Nenhuma receita encontrada.')).toBeInTheDocument();
  });

  it('a busca também acha pelo nome da receita e pelo ingrediente de uma receita nova', async () => {
    await abrir();
    buscar('brigadeiro');
    expect(link(/Brigadeiro do teste/)).toBeInTheDocument();
    expect(semLink(/Torta de frango/)).toBeNull();
    buscar('CHOCOLATE');
    expect(link(/Brigadeiro do teste/)).toBeInTheDocument();
    expect(link(/Beijinho do teste/)).toBeInTheDocument();
  });

  it('os atalhos de categoria filtram a lista', async () => {
    await abrir();
    clicar(pilulas().getByRole('button', { name: 'Saladas' }));
    expect(link(/Couscous marroquino com frutas secas/)).toBeInTheDocument();
    expect(semLink(/Torta de frango/)).toBeNull();
    clicar(pilulas().getByRole('button', { name: 'Todas' }));
    expect(link(/Torta de frango/)).toBeInTheDocument();
  });

  it('a lista mostra o custo total calculado da receita, e cada linha leva à página dela', async () => {
    await abrir();
    const torta = link(/Torta de limão com merengue tostado/);
    expect(within(torta).getByText('R$ 31,38')).toBeInTheDocument();
    expect(within(torta).getByText('4 preparos')).toBeInTheDocument();
    expect(torta).toHaveAttribute('href', '/encomendas/receitas/torta-de-limao-e-merengue');
    // as receitas se agrupam por categoria, com a contagem
    const sobremesas = screen.getByRole('region', { name: 'Sobremesas' });
    expect(within(sobremesas).getByRole('link', { name: /Torta de limão com merengue tostado/ })).toBeInTheDocument();
  });

  it('a receita nova mostra os ingredientes, o custo e o custo por unidade do rendimento', async () => {
    await abrir();
    const brigadeiro = link(/Brigadeiro do teste/);
    expect(within(brigadeiro).getByText('1 ingrediente')).toBeInTheDocument();
    expect(within(brigadeiro).getByText('R$ 2,00')).toBeInTheDocument();
    expect(within(brigadeiro).getByText('R$ 2,00/kg')).toBeInTheDocument();
    expect(brigadeiro).toHaveAttribute('href', '/encomendas/receitas/r-brigadeiro');
  });

  it('a receita salva antes sem categoria aparece no grupo e na pílula "Sem categoria"', async () => {
    servidor.receitas = servidor.receitas.map((r) => (r.id === 'r-brigadeiro' ? { ...r, categoria: '' } : r));
    await abrir();
    const grupo = screen.getByRole('region', { name: 'Sem categoria' });
    expect(within(grupo).getByRole('link', { name: /Brigadeiro do teste/ })).toBeInTheDocument();
    clicar(pilulas().getByRole('button', { name: 'Sem categoria' }));
    expect(link(/Brigadeiro do teste/)).toBeInTheDocument();
    expect(semLink(/Torta de frango/)).toBeNull();
  });

  it('a categoria de uma receita nova aparece no grupo e no filtro da categoria', async () => {
    await abrir();
    const sobremesas = screen.getByRole('region', { name: 'Sobremesas' });
    expect(within(sobremesas).getByRole('link', { name: /Brigadeiro do teste/ })).toBeInTheDocument();
    clicar(pilulas().getByRole('button', { name: 'Saladas' }));
    expect(semLink(/Brigadeiro do teste/)).toBeNull();
    clicar(pilulas().getByRole('button', { name: 'Sobremesas' }));
    expect(link(/Brigadeiro do teste/)).toBeInTheDocument();
  });

  it('a lista que não carrega mostra o aviso; "Nova receita" e "Importar planilha" ficam no topo, como na origem', async () => {
    servidor.falhas.set('receitas.listar', { status: 500, mensagem: 'falhou' });
    const tela = montar();
    expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível carregar as receitas.');
    await esperarOPapel(tela.qc);
    expect(await screen.findByRole('link', { name: 'Nova receita' })).toBeInTheDocument();
    expect(link('Importar planilha')).toBeInTheDocument();
    expect(screen.queryByRole('tab')).toBeNull();
  });

  it('depois de excluir pela página da receita, a lista abre com o aviso "Receita excluída."', async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={[{ pathname: '/encomendas/receitas', state: { excluida: true } }]}>
          <Routes>
            <Route path="/encomendas/receitas" element={<ReceitasPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
    await screen.findByRole('link', { name: /Torta de frango/ });
    expect(screen.getByText('Receita excluída.')).toBeInTheDocument();
  });
});

// ================= as abas, "Nova receita", "Importar planilha" (produtos-festasalva.test.tsx) =================

describe('Receitas: as abas e os botões', () => {
  it('"Minhas receitas" e "Receitas Festa salva"; no Regra 3, só "Minhas receitas"', async () => {
    await abrir();
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['Minhas receitas', 'Receitas Festa salva']);
    cleanup();
    servidor.lojaId = REGRA_3;
    const regra3 = montar();
    await screen.findByRole('link', { name: /Torta de frango/ });
    await esperarOPapel(regra3.qc);
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['Minhas receitas']);
  });

  it('"Nova receita" só na aba "Minhas receitas" e leva a /encomendas/receitas/nova', async () => {
    await abrir();
    expect(link('Nova receita')).toHaveAttribute('href', '/encomendas/receitas/nova');
    clicar(abaDe('Receitas Festa salva'));
    expect(semLink('Nova receita')).toBeNull();
    clicar(abaDe('Minhas receitas'));
    expect(link('Nova receita')).toBeInTheDocument();
  });

  it('a aba "Receitas Festa salva" lista só as copiadas e leva a Nossos modelos para copiar outras', async () => {
    servidor.receitas = servidor.receitas.map((r) => (r.id === 'r-beijinho' ? { ...r, origemNoRegra3: 'r-x' } : r));
    await abrir();
    // as copiadas não ficam em "Minhas receitas"
    expect(semLink(/Beijinho do teste/)).toBeNull();
    clicar(abaDe('Receitas Festa salva'));
    const painel = screen.getByRole('tabpanel');
    const ver = within(painel).getByRole('link', { name: 'Ver em Modelos festa salva' });
    expect(ver).toHaveAttribute('href', 'https://menu.festasalva.com.br/adm/nossos-modelos?aba=receitas');
    expect(ver).toHaveAttribute('target', '_blank');
    expect(within(painel).getAllByRole('link', { name: /preparo|ingrediente/ })).toHaveLength(1);
    expect(within(painel).getByRole('link', { name: /Beijinho do teste/ })).toHaveAttribute('href', '/encomendas/receitas/r-beijinho');
    expect(within(painel).getByLabelText('Selecionar Beijinho do teste')).toBeInTheDocument();
    expect(within(painel).queryByRole('button', { name: 'Copiar para a minha loja' })).toBeNull();
    // as pílulas e a busca valem dentro da aba
    buscar('nada assim');
    expect(screen.getByText('Nenhuma receita encontrada.')).toBeInTheDocument();
  });

  it('no Regra 3, a receita com origem no Regra 3 fica em "Minhas receitas"', async () => {
    servidor.lojaId = REGRA_3;
    servidor.receitas = servidor.receitas.map((r) => (r.id === 'r-beijinho' ? { ...r, origemNoRegra3: 'r-x' } : r));
    const tela = montar();
    await esperarOPapel(tela.qc);
    expect(await screen.findByRole('link', { name: /Beijinho do teste/ })).toBeInTheDocument();
  });

  it('ao trocar de aba, as pílulas voltam a "Todas" e a seleção se desfaz', async () => {
    servidor.receitas = servidor.receitas.map((r) => (r.id === 'r-beijinho' ? { ...r, origemNoRegra3: 'r-x' } : r));
    await abrir();
    clicar(pilulas().getByRole('button', { name: 'Saladas' }));
    clicar(screen.getByLabelText('Selecionar Couscous marroquino com frutas secas'));
    expect(screen.getByText('1 selecionado')).toBeInTheDocument();
    clicar(abaDe('Receitas Festa salva'));
    expect(pilulas().getByRole('button', { name: 'Todas' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('Nenhum selecionado')).toBeInTheDocument();
    clicar(abaDe('Minhas receitas'));
    expect(screen.getByText('Nenhum selecionado')).toBeInTheDocument();
  });

  it('"Importar planilha" abre o sistema de sempre em outra aba enquanto a importação não vem', async () => {
    await abrir();
    const importar = link('Importar planilha');
    expect(importar).toHaveAttribute('href', 'https://menu.festasalva.com.br/adm/receitas');
    expect(importar).toHaveAttribute('target', '_blank');
  });

  it('com `aoImportar`, "Importar planilha" é um botão que chama o ponto único', async () => {
    const aoImportar = vi.fn();
    montar({ aoImportar });
    clicar(await screen.findByRole('button', { name: 'Importar planilha' }));
    expect(aoImportar).toHaveBeenCalledTimes(1);
    expect(semLink('Importar planilha')).toBeNull();
  });
});

// ================= a seleção e as ações em lote (festa-salva-lote-e-categorias.test.tsx) =================

describe('Receitas: a seleção e as ações em lote', () => {
  it('a barra da seleção: "Selecionar todos os visíveis", a contagem e "Limpar seleção"', async () => {
    await abrir();
    expect(screen.getByText('Nenhum selecionado')).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Ações em lote' })).toBeNull();
    buscar('torta de limao');
    clicar(screen.getByLabelText('Selecionar todos os visíveis'));
    const marcadas = screen.getAllByRole('checkbox', { name: /^Selecionar (?!todos)/ }).filter((c) => c.getAttribute('aria-checked') === 'true');
    expect(marcadas.length).toBeGreaterThan(0);
    expect(screen.getByText(marcadas.length === 1 ? '1 selecionado' : `${marcadas.length} selecionados`)).toBeInTheDocument();
    clicar(lote().getByRole('button', { name: 'Limpar seleção' }));
    expect(screen.getByText('Nenhum selecionado')).toBeInTheDocument();
  });

  it('só contam as receitas à vista: a busca esconde as marcadas e elas saem da conta', async () => {
    await abrir();
    clicar(screen.getByLabelText('Selecionar Brigadeiro do teste'));
    expect(screen.getByText('1 selecionado')).toBeInTheDocument();
    buscar('beijinho');
    expect(screen.getByText('Nenhum selecionado')).toBeInTheDocument();
  });

  it('"Excluir": pergunta antes; a receita ligada a um produto fica, com o motivo de sempre; a outra sai', async () => {
    const torta = servidor.produtos.find((p) => p.id === ID_DA_TORTA_DO_PRODUTO)!;
    servidor.produtos = servidor.produtos.map((p) => (p.id === torta.id ? { ...p, receitaId: 'r-beijinho' } : p));
    await abrir();
    clicar(screen.getByLabelText('Selecionar Brigadeiro do teste'));
    clicar(screen.getByLabelText('Selecionar Beijinho do teste'));
    clicar(lote().getByRole('button', { name: 'Excluir' }));

    let janela = await screen.findByRole('dialog', { name: 'Excluir as receitas selecionadas?' });
    const motivo = mensagemDaReceitaEmUso([`${torta.nome} (produto)`]);
    expect(await within(janela).findByText(motivo)).toBeInTheDocument();
    expect(within(janela).getByText('Esta ação não pode ser desfeita.')).toBeInTheDocument();
    // cancelar não apaga nada
    clicar(within(janela).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(chamadasDe('receitas', 'excluir')).toHaveLength(0);
    expect(guardada('r-brigadeiro')).toBeDefined();

    clicar(lote().getByRole('button', { name: 'Excluir' }));
    janela = await screen.findByRole('dialog', { name: 'Excluir as receitas selecionadas?' });
    const excluir = within(janela).getByRole('button', { name: 'Excluir' });
    await waitFor(() => expect(excluir).toBeEnabled());
    clicar(excluir);
    janela = await screen.findByRole('dialog', { name: 'Resultado' });
    expect(within(within(janela).getByText('Brigadeiro do teste').closest('li')!).getByText('Receita excluída.')).toBeInTheDocument();
    expect(within(within(janela).getByText('Beijinho do teste').closest('li')!).getByText(motivo)).toBeInTheDocument();
    // só a livre foi ao servidor, e só ela saiu
    expect(chamadasDe('receitas', 'excluir').map((c) => c.args)).toEqual([['r-brigadeiro']]);
    expect(guardada('r-brigadeiro')).toBeUndefined();
    expect(guardada('r-beijinho')).toBeDefined();
    clicar(within(janela).getByRole('button', { name: 'Concluir' }));
    await waitFor(() => expect(semLink(/Brigadeiro do teste/)).toBeNull());
    expect(link(/Beijinho do teste/)).toBeInTheDocument();
    expect(screen.getByText('Nenhum selecionado')).toBeInTheDocument();
  });

  it('só receitas ligadas: a janela mostra onde estão ligadas, sem o botão "Excluir", e nada é apagado', async () => {
    servidor.preparos = [{ id: 'p1', nome: 'Brigadeiro pronto', unidade: 'kg', custoUnitario: 10, receitaId: 'r-brigadeiro', saldo: 0 } as unknown as Preparo];
    await abrir();
    clicar(screen.getByLabelText('Selecionar Brigadeiro do teste'));
    clicar(lote().getByRole('button', { name: 'Excluir' }));
    const janela = await screen.findByRole('dialog', { name: 'Excluir a receita Brigadeiro do teste?' });
    expect(await within(janela).findByText(mensagemDaReceitaEmUso(['Brigadeiro pronto (preparo pronto)']))).toBeInTheDocument();
    expect(within(janela).queryByRole('button', { name: 'Excluir' })).toBeNull();
    expect(chamadasDe('receitas', 'excluir')).toHaveLength(0);
  });

  it('a recusa do servidor numa receita (a tarefa aberta da cozinha, que só ele confere) aparece nela e a outra sai', async () => {
    await abrir();
    clicar(screen.getByLabelText('Selecionar Brigadeiro do teste'));
    clicar(screen.getByLabelText('Selecionar Beijinho do teste'));
    clicar(lote().getByRole('button', { name: 'Excluir' }));
    const janela = await screen.findByRole('dialog', { name: 'Excluir as receitas selecionadas?' });
    const excluir = within(janela).getByRole('button', { name: 'Excluir' });
    await waitFor(() => expect(excluir).toBeEnabled());
    // só o servidor sabe da tarefa: a recusa dele chega pela mensagem de sempre
    const tarefa = 'Esta receita não pode ser excluída: está ligada a pedido #0012 (tarefa da cozinha).';
    const original = fetchFalso.getMockImplementation()!;
    fetchFalso.mockImplementation(async (url: string, init?: RequestInit) => {
      const corpo = init?.body ? JSON.parse(String(init.body)) : {};
      if (corpo.grupo === 'receitas' && corpo.metodo === 'excluir' && corpo.args[0] === 'r-beijinho') return erroDeAcesso(tarefa);
      return original(url, init);
    });
    clicar(excluir);
    const resultado = await screen.findByRole('dialog', { name: 'Resultado' });
    expect(within(within(resultado).getByText('Beijinho do teste').closest('li')!).getByText(tarefa)).toBeInTheDocument();
    expect(within(within(resultado).getByText('Brigadeiro do teste').closest('li')!).getByText('Receita excluída.')).toBeInTheDocument();
    expect(guardada('r-brigadeiro')).toBeUndefined();
    expect(guardada('r-beijinho')).toBeDefined();
    fetchFalso.mockImplementation(original);
  });

  it('com uma só, a janela pergunta como a receita sozinha', async () => {
    await abrir();
    clicar(screen.getByLabelText('Selecionar Brigadeiro do teste'));
    clicar(lote().getByRole('button', { name: 'Excluir' }));
    expect(await screen.findByRole('dialog', { name: 'Excluir a receita Brigadeiro do teste?' })).toBeInTheDocument();
  });

  it('o que sai do servidor sai da lista e do custo dos produtos: receitas e produtos são relidos', async () => {
    const { qc } = await abrir();
    clicar(screen.getByLabelText('Selecionar Brigadeiro do teste'));
    clicar(lote().getByRole('button', { name: 'Excluir' }));
    const janela = await screen.findByRole('dialog');
    const excluir = within(janela).getByRole('button', { name: 'Excluir' });
    await waitFor(() => expect(excluir).toBeEnabled());
    const antes = { receitas: chamadasDe('receitas', 'listar').length, produtos: chamadasDe('produtos', 'listar').length };
    clicar(excluir);
    await screen.findByRole('dialog', { name: 'Resultado' });
    await waitFor(() => expect(chamadasDe('receitas', 'listar').length).toBeGreaterThan(antes.receitas));
    await waitFor(() => expect(chamadasDe('produtos', 'listar').length).toBeGreaterThan(antes.produtos));
    expect(qc.getQueryState(['encomendas', 'receitas'])?.isInvalidated).toBe(false);
  });

  it('"Trocar categoria": escolhe uma das categorias e vale para todas as selecionadas', async () => {
    await abrir();
    clicar(screen.getByLabelText('Selecionar Brigadeiro do teste'));
    clicar(screen.getByLabelText('Selecionar Beijinho do teste'));
    clicar(lote().getByRole('button', { name: 'Trocar categoria' }));
    const janela = await screen.findByRole('dialog', { name: 'Trocar categoria' });
    expect(within(janela).getByText('2 selecionados')).toBeInTheDocument();
    const salvar = within(janela).getByRole('button', { name: 'Salvar' });
    expect(salvar).toBeDisabled();
    abrirMenu(within(within(janela).getByRole('group', { name: 'Categoria' })).getByRole('button'));
    // as categorias chegam do servidor depois de a janela abrir
    await waitFor(() => expect(screen.getAllByRole('menuitemcheckbox').map((o) => o.textContent)).toEqual(['Escolha a categoria', ...CATEGORIAS]));
    clicar(screen.getByRole('menuitemcheckbox', { name: 'Saladas' }));
    expect(salvar).toBeEnabled();
    clicar(salvar);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    // grava a receita inteira, com a categoria nova, uma depois da outra
    const gravadas = chamadasDe('receitas', 'salvar').map((c) => c.args[0] as Receita);
    expect(gravadas.map((r) => [r.id, r.categoria])).toEqual([
      ['r-brigadeiro', 'Saladas'],
      ['r-beijinho', 'Saladas'],
    ]);
    expect(gravadas[0]).toMatchObject({ titulo: 'Brigadeiro do teste', componentes: [{ id: 'i-chocolate' }] });
    expect(guardada('r-brigadeiro')!.categoria).toBe('Saladas');
    expect(within(await screen.findByRole('region', { name: 'Saladas' })).getByRole('link', { name: /Brigadeiro do teste/ })).toBeInTheDocument();
    expect(screen.getByText('Nenhum selecionado')).toBeInTheDocument();
  });

  it('"Trocar categoria": a receita que já está na categoria escolhida não é gravada de novo', async () => {
    await abrir();
    clicar(screen.getByLabelText('Selecionar Brigadeiro do teste'));
    clicar(lote().getByRole('button', { name: 'Trocar categoria' }));
    const janela = await screen.findByRole('dialog', { name: 'Trocar categoria' });
    abrirMenu(within(within(janela).getByRole('group', { name: 'Categoria' })).getByRole('button'));
    clicar(await screen.findByRole('menuitemcheckbox', { name: 'Sobremesas' }));
    clicar(within(janela).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(chamadasDe('receitas', 'salvar')).toHaveLength(0);
  });

  it('"Trocar categoria": se uma gravação falha, a janela fica com o aviso', async () => {
    servidor.falhas.set('receitas.salvar', { status: 500, mensagem: 'falhou' });
    await abrir();
    clicar(screen.getByLabelText('Selecionar Brigadeiro do teste'));
    clicar(lote().getByRole('button', { name: 'Trocar categoria' }));
    const janela = await screen.findByRole('dialog', { name: 'Trocar categoria' });
    abrirMenu(within(within(janela).getByRole('group', { name: 'Categoria' })).getByRole('button'));
    clicar(await screen.findByRole('menuitemcheckbox', { name: 'Saladas' }));
    clicar(within(janela).getByRole('button', { name: 'Salvar' }));
    expect(await within(janela).findByRole('alert')).toHaveTextContent('Não foi possível salvar.');
  });
});

// ================= excluir a receita sozinha (receitas-excluir-e-categoria.test.tsx) =================

describe('ExcluirReceita: a receita sozinha', () => {
  it('a receita sem uso: pergunta antes, exclui de vez e volta à lista já sem ela, com o aviso', async () => {
    montarNaReceita('r-brigadeiro');
    // cancelar não apaga nada
    clicar(await screen.findByRole('button', { name: 'Excluir receita' }));
    let janela = await screen.findByRole('dialog', { name: 'Excluir a receita Brigadeiro do teste?' });
    expect(within(janela).getByText('Esta ação não pode ser desfeita.')).toBeInTheDocument();
    clicar(within(janela).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(guardada('r-brigadeiro')).toBeDefined();

    clicar(screen.getByRole('button', { name: 'Excluir receita' }));
    janela = await screen.findByRole('dialog', { name: 'Excluir a receita Brigadeiro do teste?' });
    const excluir = within(janela).getByRole('button', { name: 'Excluir' });
    await waitFor(() => expect(excluir).toBeEnabled()); // espera conferir os produtos e os preparos
    clicar(excluir);

    expect(await screen.findByRole('link', { name: /Torta de limão com merengue tostado/ })).toBeInTheDocument();
    expect(screen.getByText('Receita excluída.')).toBeInTheDocument();
    expect(semLink(/Brigadeiro do teste/)).toBeNull();
    expect(guardada('r-brigadeiro')).toBeUndefined();
    expect(chamadasDe('receitas', 'excluir').map((c) => c.args)).toEqual([['r-brigadeiro']]);
  });

  it('a receita ligada a um produto: a janela diz onde ela está ligada, sem o botão de excluir, e nada é apagado', async () => {
    const torta = servidor.produtos.find((p) => p.id === ID_DA_TORTA_DO_PRODUTO)!;
    servidor.produtos = servidor.produtos.map((p) => (p.id === torta.id ? { ...p, receitaId: 'r-brigadeiro' } : p));
    montarNaReceita('r-brigadeiro');
    clicar(await screen.findByRole('button', { name: 'Excluir receita' }));
    const janela = await screen.findByRole('dialog', { name: 'Excluir a receita Brigadeiro do teste?' });
    expect(await within(janela).findByText(`Esta receita não pode ser excluída: está ligada a ${torta.nome} (produto).`)).toBeInTheDocument();
    expect(within(janela).queryByRole('button', { name: 'Excluir' })).toBeNull();
    expect(within(janela).getByRole('button', { name: 'Cancelar' })).toBeInTheDocument();
    expect(chamadasDe('receitas', 'excluir')).toHaveLength(0);
    expect(guardada('r-brigadeiro')).toBeDefined();
  });

  it('a recusa do servidor (a tarefa aberta da cozinha) aparece na janela e some o botão "Excluir"', async () => {
    servidor.falhas.set('receitas.excluir', { status: 400, acesso: true, mensagem: 'Esta receita não pode ser excluída: está ligada a pedido #0012 (tarefa da cozinha).' });
    montarNaReceita('r-brigadeiro');
    clicar(await screen.findByRole('button', { name: 'Excluir receita' }));
    const janela = await screen.findByRole('dialog');
    const excluir = within(janela).getByRole('button', { name: 'Excluir' });
    await waitFor(() => expect(excluir).toBeEnabled());
    clicar(excluir);
    expect(await within(janela).findByText('Esta receita não pode ser excluída: está ligada a pedido #0012 (tarefa da cozinha).')).toBeInTheDocument();
    expect(within(janela).queryByRole('button', { name: 'Excluir' })).toBeNull();
    expect(guardada('r-brigadeiro')).toBeDefined();
  });

  it('a falha de rede ou do servidor diz "Não foi possível excluir." e deixa tentar de novo', async () => {
    servidor.falhas.set('receitas.excluir', { status: 500, mensagem: 'falhou' });
    montarNaReceita('r-brigadeiro');
    clicar(await screen.findByRole('button', { name: 'Excluir receita' }));
    const janela = await screen.findByRole('dialog');
    const excluir = within(janela).getByRole('button', { name: 'Excluir' });
    await waitFor(() => expect(excluir).toBeEnabled());
    clicar(excluir);
    expect(await within(janela).findByText('Não foi possível excluir.')).toBeInTheDocument();
    expect(within(janela).getByRole('button', { name: 'Excluir' })).toBeEnabled();
  });
});

// ================= o papel `leitura` =================

describe('Receitas: quem só lê', () => {
  beforeEach(() => {
    servidor.papel = 'leitura';
  });

  it('vê a lista, a busca e as pílulas, sem caixas, ações em lote, Nova receita nem Importar planilha', async () => {
    const tela = montar();
    await screen.findByRole('link', { name: /Torta de frango/ });
    await esperarOPapel(tela.qc);
    expect(tela.qc.getQueryData(['encomendas', 'entrada', 'u1'])).toMatchObject({ papel: 'leitura' });
    expect(screen.queryAllByRole('checkbox')).toHaveLength(0);
    expect(screen.queryByText('Selecionar todos os visíveis')).toBeNull();
    expect(screen.queryByRole('group', { name: 'Ações em lote' })).toBeNull();
    expect(semLink('Nova receita')).toBeNull();
    expect(semLink('Importar planilha')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Importar planilha' })).toBeNull();
    // o que lê continua: a busca, as pílulas e o link da receita
    buscar('damasco');
    expect(link(/Couscous marroquino com frutas secas/)).toHaveAttribute('href', '/encomendas/receitas/couscous-marroquino-fruta-seca');
    clicar(abaDe('Receitas Festa salva'));
    expect(semLink('Ver em Modelos festa salva')).toBeNull();
  });

  it('enquanto o papel não chega (a entrada ainda não respondeu), nada que grava aparece', async () => {
    servidor.papel = 'adm';
    servidor.entradaDemora = true;
    montar();
    await screen.findByRole('link', { name: /Torta de frango/ });
    expect(screen.queryAllByRole('checkbox')).toHaveLength(0);
    expect(semLink('Nova receita')).toBeNull();
    expect(semLink('Importar planilha')).toBeNull();
  });
});
