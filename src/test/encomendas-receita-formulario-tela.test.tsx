// Nova receita e Editar receita das Encomendas dentro do Regra+ (/encomendas/receitas/nova e /:id/editar): os casos de
// adm/receitas-novas.test.tsx que são do formulário (ingredientes, custo de cada um, total e custo por rendimento, salvar
// e abrir a ficha, a busca em ordem, a lista demorando, insumo desativado, regras recusadas, "3 tomates", unidades da
// mesma medida, editar, a receita da planilha volta para a página dela), com um servidor de mentira (POST
// /api/repositorio, GET /api/regramais/entrada) que devolve a forma real do repositório e os erros reais (400 com
// `acesso: true`). Casos novos do Regra+: salvar relê a receita do servidor e grava por `receitas.salvar`; o aviso de
// sair nos links do app; o papel `leitura` (e o papel ainda não chegado) só vê, sem Salvar.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { Link, MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RECEITAS } from '@/test/fixtures-encomendas/semente';
import { normalizarNome } from '@/encomendas/dominio/custos';
import { comPassosLimpos, ehReceitaNova, validarCategoriaDaReceita, validarReceita } from '@/encomendas/dominio/fichas';
import type { Insumo } from '@/encomendas/dominio/insumos';
import type { Preparo } from '@/encomendas/dominio/estoque';
import type { Receita } from '@/encomendas/dominio/produtos';
import type { TabelaDePrecos } from '@/encomendas/dominio/custos';

vi.setConfig({ testTimeout: 20_000 });

const estado = vi.hoisted(() => ({ token: 'token-da-sessao' as string | null }));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: { auth: { getSession: async () => ({ data: { session: estado.token ? { access_token: estado.token } : null } }) } },
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

const { default: FormularioDaReceitaPage } = await import('@/pages/encomendas/FormularioDaReceitaPage');
const { default: ReceitaPage } = await import('@/pages/encomendas/ReceitaPage');

const TORTA = 'torta-de-limao-e-merengue';

const BASE: Insumo = {
  id: '',
  nome: '',
  categoria: 'Teste',
  unidade: 'kg',
  fc: 1,
  precoPorEmbalagem: 20,
  quantidadeNaEmbalagem: 1,
  alertaQuando: 'atingir',
  saldo: 0,
  precoDefinido: true,
};
/** 100 g de chocolate = R$ 2,00; 500 ml de leite = R$ 3,00; 2 ovos = R$ 2,00; 200 g de creme = R$ 2,00. */
const CHOCOLATE: Insumo = { ...BASE, id: 'i-chocolate', nome: 'Chocolate do teste' };
const LEITE: Insumo = { ...BASE, id: 'i-leite', nome: 'Leite do teste', unidade: 'L', precoPorEmbalagem: 6 };
const OVO: Insumo = { ...BASE, id: 'i-ovo', nome: 'Ovo do teste', unidade: 'und', precoPorEmbalagem: 12, quantidadeNaEmbalagem: 12 };
const TOMATE: Insumo = { ...BASE, id: 'i-tomate', nome: 'Tomate do teste', fc: 1.25, precoPorEmbalagem: 8 };
const CREME: Preparo = { id: 'p-creme', nome: 'Creme do teste', unidade: 'kg', custoUnitario: 10, saldo: 0 };

/** Uma receita nova pronta: 100 g de chocolate, 500 ml de leite e 2 ovos; rende 2 kg; custa R$ 7,00. */
const BRIGADEIRO: Receita = {
  id: 'r-brigadeiro',
  titulo: 'Brigadeiro do teste',
  categoria: 'Sobremesas',
  blocos: [],
  componentes: [
    { tipo: 'insumo', id: CHOCOLATE.id, quantidade: 100, unidade: 'g' },
    { tipo: 'insumo', id: LEITE.id, quantidade: 500, unidade: 'ml' },
    { tipo: 'insumo', id: OVO.id, quantidade: 2, unidade: 'und' },
  ],
  rendimento: { quantidade: 2, unidade: 'kg' },
};

// ---------- o servidor de mentira ----------

const servidor = {
  receitas: [] as Receita[],
  insumos: [] as Insumo[],
  preparos: [] as Preparo[],
  categorias: ['Sobremesas', 'Pratos Principais', 'Acompanhamentos'],
  papel: 'adm' as 'adm' | 'leitura',
  entradaDemora: false,
  listarDemora: 0,
  chamadas: [] as { grupo: string; metodo: string; args: unknown[] }[],
  falhas: new Map<string, { status: number; mensagem: string; acesso?: boolean }>(),
};

const json = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status });
const erro = (mensagem: string, status = 400) => json({ erro: mensagem }, status);
/** Como o servidor devolve um `ErroDeAcesso` do repositório (server/app.ts da origem): 400 com `acesso: true`. */
const erroDeAcesso = (mensagem: string) => json({ erro: mensagem, acesso: true }, 400);
const chamadasDe = (grupo: string, metodo: string) => servidor.chamadas.filter((c) => c.grupo === grupo && c.metodo === metodo);
const cadastroDoServidor = () => ({ insumos: servidor.insumos, preparos: servidor.preparos, receitas: servidor.receitas });
let proximoId = 1;

async function repositorio(grupo: string, metodo: string, args: unknown[]): Promise<Response> {
  servidor.chamadas.push({ grupo, metodo, args });
  const quem = `${grupo}.${metodo}`;
  const falha = servidor.falhas.get(quem);
  if (falha) return falha.acesso ? erroDeAcesso(falha.mensagem) : erro(falha.mensagem, falha.status);
  const resposta = (resultado: unknown) => json(resultado === undefined ? { vazio: true, versao: 1 } : { resultado, versao: 1 });
  if (quem === 'receitas.listar') {
    if (servidor.listarDemora) await new Promise((ok) => setTimeout(ok, servidor.listarDemora));
    return resposta(servidor.receitas);
  }
  if (quem === 'receitas.criar') {
    // como o repositório: id próprio, conferência da categoria e das regras
    const nova = args[0] as Receita;
    const receita: Receita = {
      id: `receita-${proximoId++}`,
      titulo: (nova.titulo ?? '').trim(),
      categoria: (nova.categoria ?? '').trim(),
      blocos: [],
      ...(nova.descricao?.trim() ? { descricao: nova.descricao.trim() } : {}),
      componentes: nova.componentes ?? [],
      ...(nova.rendimento ? { rendimento: nova.rendimento } : {}),
      ...(nova.passos !== undefined ? { passos: nova.passos } : {}),
    };
    const erros = [...validarCategoriaDaReceita(receita.categoria), ...validarReceita(receita, cadastroDoServidor())];
    if (erros.length) return erroDeAcesso(erros.join(' '));
    const guardada = comPassosLimpos(receita);
    servidor.receitas = [...servidor.receitas, guardada];
    return resposta(guardada);
  }
  if (quem === 'receitas.salvar') {
    const r = args[0] as Receita;
    if (ehReceitaNova(r)) {
      const erros = validarReceita(r, cadastroDoServidor());
      if (erros.length) return erroDeAcesso(erros.join(' '));
    }
    servidor.receitas = servidor.receitas.map((x) => (x.id === r.id ? comPassosLimpos(r) : x));
    return resposta(undefined);
  }
  if (quem === 'insumos.listar') return resposta(servidor.insumos);
  if (quem === 'preparos.listar') return resposta(servidor.preparos);
  if (quem === 'categorias.listar') return resposta(servidor.categorias);
  if (quem === 'precos.obter') return resposta({} as TabelaDePrecos);
  if (quem === 'produtos.listar') return resposta([]);
  if (quem === 'compras.listar') return resposta([]);
  return erro(`Método desconhecido: ${quem}`, 404);
}

const fetchFalso = vi.fn(async (url: string, init?: RequestInit) => {
  const caminho = new URL(url).pathname;
  if (caminho === '/api/regramais/entrada') {
    if (servidor.entradaDemora) return new Promise<Response>(() => undefined);
    return json({ loja: { id: 'l1', nome: 'Festa Salva', endereco: 'menu.festasalva.com.br/festa-salva' }, papel: servidor.papel, plataforma: false });
  }
  if (caminho === '/api/repositorio') {
    const { grupo, metodo, args } = JSON.parse(String(init?.body));
    return repositorio(grupo, metodo, args);
  }
  return erro('Não encontrado.', 404);
});

// ---------- montagem e atalhos ----------

function Onde() {
  const { pathname } = useLocation();
  return <p data-testid="onde">{pathname}</p>;
}

function montar(endereco: string) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const tela = render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[endereco]}>
        <Onde />
        <Link to="/encomendas/insumos">Ir para Insumos</Link>
        <Routes>
          <Route path="/encomendas/receitas" element={<p>Lista das receitas</p>} />
          <Route path="/encomendas/insumos" element={<p>Lista dos insumos</p>} />
          <Route path="/encomendas/receitas/nova" element={<FormularioDaReceitaPage />} />
          <Route path="/encomendas/receitas/:id/editar" element={<FormularioDaReceitaPage />} />
          <Route path="/encomendas/receitas/:id" element={<ReceitaPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return { ...tela, qc };
}

const esperarOPapel = (qc: QueryClient) => waitFor(() => expect(qc.getQueryState(['encomendas', 'entrada', 'u1'])?.status).toBe('success'));
const clicar = (el: Element) => fireEvent.click(el);
const digitar = (el: HTMLElement, texto: string) => fireEvent.change(el, { target: { value: texto } });
const abrirMenu = (b: HTMLElement) => fireEvent.keyDown(b, { key: 'Enter' }); // o jsdom não tem PointerEvent de verdade
const onde = () => screen.getByTestId('onde').textContent;

/** Escolhe `nome` numa lista suspensa (FiltroDropdown) pelo nome do campo. */
async function escolherNaLista(rotulo: string, nome: string) {
  abrirMenu(screen.getByLabelText(rotulo));
  clicar(await screen.findByRole('menuitemcheckbox', { name: nome }));
}

/** Busca o item pelo começo do nome, adiciona e preenche a quantidade (e a unidade, quando pedida). */
async function escolher(nome: string, quantidade: string, unidade?: string) {
  digitar(screen.getByRole('searchbox', { name: 'Buscar insumo ou preparo pronto' }), nome.slice(0, 6));
  clicar(await screen.findByRole('button', { name: `Adicionar ${nome}` }));
  digitar(screen.getByRole('textbox', { name: `Quantidade de ${nome}` }), quantidade);
  if (unidade) await escolherNaLista(`Unidade de ${nome}`, unidade);
}

/** Abre o formulário (nova ou editar) e espera os campos e o papel. */
async function abrir(endereco: string) {
  const tela = montar(endereco);
  await screen.findByLabelText('Nome');
  await esperarOPapel(tela.qc);
  if (servidor.papel === 'adm') await screen.findByRole('button', { name: 'Salvar receita' });
  return tela;
}

const linhaDoIngrediente = (nome: string) => within(screen.getByRole('listitem', { name: nome }));
const regiaoDoCusto = () => within(screen.getByRole('region', { name: 'Rendimento e custo' }));

beforeEach(() => {
  servidor.receitas = [...RECEITAS.map((r) => ({ ...r })), { ...BRIGADEIRO }];
  servidor.insumos = [CHOCOLATE, LEITE, OVO, TOMATE].map((i) => ({ ...i }));
  servidor.preparos = [{ ...CREME }];
  servidor.categorias = ['Sobremesas', 'Pratos Principais', 'Acompanhamentos'];
  servidor.papel = 'adm';
  servidor.entradaDemora = false;
  servidor.listarDemora = 0;
  servidor.chamadas = [];
  servidor.falhas = new Map();
  proximoId = 1;
  fetchFalso.mockClear();
  estado.token = 'token-da-sessao';
  vi.stubGlobal('fetch', fetchFalso);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

// ================= Nova receita =================

describe('Nova receita', () => {
  it('vários ingredientes, custo de cada um, total e custo por unidade do rendimento; salva, abre a ficha com "Receita salva" e grava pelo método criar', async () => {
    await abrir('/encomendas/receitas/nova');
    expect(screen.queryByRole('heading', { level: 1 })).toBeNull();
    expect(document.querySelector('.max-w-7xl')).toHaveClass('px-4', 'md:px-8');
    expect(document.querySelector('.max-w-7xl')!.className).not.toContain('mx-auto');

    digitar(screen.getByLabelText('Nome'), 'Brigadeiro novo');
    digitar(screen.getByLabelText('Descrição (opcional)'), 'Enrolar frio');
    await escolherNaLista('Categoria', 'Sobremesas');
    await escolher('Chocolate do teste', '100', 'g');
    await escolher('Leite do teste', '500', 'ml');
    await escolher('Ovo do teste', '2');
    await escolher('Creme do teste', '200', 'g');
    const ingredientes = screen.getByRole('list', { name: 'Ingredientes da receita' });
    expect(within(ingredientes).getAllByRole('listitem')).toHaveLength(4);
    expect(linhaDoIngrediente('Chocolate do teste').getByText('R$ 2,00')).toBeInTheDocument();
    expect(linhaDoIngrediente('Chocolate do teste').getByText('R$ 0,02/g')).toBeInTheDocument();
    expect(linhaDoIngrediente('Leite do teste').getByText('R$ 3,00')).toBeInTheDocument();
    expect(linhaDoIngrediente('Creme do teste').getByText('Preparo pronto')).toBeInTheDocument();

    digitar(screen.getByRole('textbox', { name: 'Quantidade do rendimento' }), '2');
    await escolherNaLista('Unidade do rendimento', 'kg');
    expect(regiaoDoCusto().getByText('R$ 9,00')).toBeInTheDocument();
    expect(regiaoDoCusto().getByText('R$ 4,50/kg')).toBeInTheDocument();

    clicar(screen.getByRole('button', { name: 'Salvar receita' }));
    // a ficha da receita nova abre com o aviso de que foi salva
    expect(await screen.findByText('Receita salva')).toBeInTheDocument();
    expect(onde()).toBe('/encomendas/receitas/receita-1');
    expect(screen.getByText('Enrolar frio')).toBeInTheDocument();
    expect(screen.getByRole('table', { name: 'Ingredientes' })).toBeInTheDocument();

    expect(chamadasDe('receitas', 'criar')).toHaveLength(1);
    expect(chamadasDe('receitas', 'salvar')).toHaveLength(0);
    const guardada = servidor.receitas.find((r) => r.titulo === 'Brigadeiro novo')!;
    expect(guardada.blocos).toEqual([]);
    expect(guardada.descricao).toBe('Enrolar frio');
    expect(guardada.rendimento).toEqual({ quantidade: 2, unidade: 'kg' });
    expect(guardada.componentes?.map((c) => [c.tipo, c.quantidade, c.unidade])).toEqual([
      ['insumo', 100, 'g'],
      ['insumo', 500, 'ml'],
      ['insumo', 2, 'und'],
      ['preparo', 200, 'g'],
    ]);
  });

  it('a busca põe primeiro o nome igual e os que começam pelo termo: "mel" mostra o Mel mesmo com muitos que só têm "mel" no meio (21/10/2026)', async () => {
    const nomes = ['Agua de mel teste', 'Bala de mel teste', 'Blister de mel teste', 'Bolo de mel teste', 'Cafe melado teste', 'Cha de mel teste', 'Doce de mel teste', 'Favo de mel teste', 'Flor de mel teste', 'Geleia de mel teste'];
    servidor.insumos = [...servidor.insumos, ...[...nomes, 'Mel'].map((nome, n) => ({ ...BASE, id: `i-mel-${n}`, nome }))];
    await abrir('/encomendas/receitas/nova');
    digitar(screen.getByRole('searchbox', { name: 'Buscar insumo ou preparo pronto' }), 'mel');
    const achados = within(await screen.findByRole('list', { name: 'Resultado da busca' })).getAllByRole('button');
    expect(achados[0]).toHaveAttribute('aria-label', 'Adicionar Mel');
    expect(achados).toHaveLength(8);
  });

  it('o insumo desativado não é oferecido na busca de ingredientes; sem resultado, avisa', async () => {
    servidor.insumos = servidor.insumos.map((i) => (i.id === LEITE.id ? { ...i, ativo: false } : i));
    await abrir('/encomendas/receitas/nova');
    const busca = screen.getByRole('searchbox', { name: 'Buscar insumo ou preparo pronto' });
    digitar(busca, 'do teste');
    expect(await screen.findByRole('button', { name: 'Adicionar Chocolate do teste' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Adicionar Leite do teste' })).toBeNull();
    digitar(busca, 'zzzz');
    expect(screen.getByText('Nenhum item encontrado.')).toBeInTheDocument();
  });

  it('salvar uma receita nova com a lista demorando para responder (como na internet) abre a receita, nunca "Receita não encontrada" (21/10/2026)', async () => {
    await abrir('/encomendas/receitas/nova');
    digitar(screen.getByLabelText('Nome'), 'Brie do teste');
    await escolherNaLista('Categoria', 'Pratos Principais');
    await escolher('Chocolate do teste', '100', 'g');
    digitar(screen.getByRole('textbox', { name: 'Quantidade do rendimento' }), '1');
    await escolherNaLista('Unidade do rendimento', 'und');
    // daqui em diante, cada leitura da lista de receitas demora
    servidor.listarDemora = 300;
    const visto: string[] = [];
    const observador = new MutationObserver(() => {
      if (document.body.textContent?.includes('Receita não encontrada')) visto.push('não encontrada');
    });
    observador.observe(document.body, { childList: true, subtree: true, characterData: true });
    clicar(screen.getByRole('button', { name: 'Salvar receita' }));
    expect(await screen.findByText('Receita salva', undefined, { timeout: 3000 })).toBeInTheDocument();
    observador.disconnect();
    expect(visto).toEqual([]);
  });

  it('salvar sem preencher mostra as mensagens da regra e não grava nada', async () => {
    await abrir('/encomendas/receitas/nova');
    clicar(screen.getByRole('button', { name: 'Salvar receita' }));
    const aviso = await screen.findByRole('alert');
    expect(within(aviso).getByText('Escolha a categoria.')).toBeInTheDocument();
    expect(within(aviso).getByText('Informe o nome da receita.')).toBeInTheDocument();
    expect(within(aviso).getByText('Escolha pelo menos um insumo ou preparo pronto.')).toBeInTheDocument();
    expect(within(aviso).getByText('Informe a unidade do rendimento (g, kg, ml, L ou und).')).toBeInTheDocument();
    expect(within(aviso).getByText('O rendimento precisa ser maior que zero.')).toBeInTheDocument();
    expect(chamadasDe('receitas', 'criar')).toHaveLength(0);
    expect(chamadasDe('receitas', 'salvar')).toHaveLength(0);
  });

  it('"3 tomates": a linha em und de um insumo por kg pede o peso de 1 unidade uma vez e o custo, o total e o custo por rendimento aparecem na hora', async () => {
    await abrir('/encomendas/receitas/nova');
    digitar(screen.getByLabelText('Nome'), 'Molho do teste');
    await escolherNaLista('Categoria', 'Acompanhamentos');
    await escolher('Tomate do teste', '200', 'g');
    // em g o custo sai na hora: 0,2 kg × R$ 8 × FC 1,25
    expect(linhaDoIngrediente('Tomate do teste').getByText('R$ 2,00')).toBeInTheDocument();
    expect(linhaDoIngrediente('Tomate do teste').queryByLabelText(/Peso de 1 unidade/)).toBeNull();

    digitar(screen.getByRole('textbox', { name: 'Quantidade de Tomate do teste' }), '3');
    await escolherNaLista('Unidade de Tomate do teste', 'und');
    expect(linhaDoIngrediente('Tomate do teste').getByText('Informe o peso de 1 unidade para ver o custo.')).toBeInTheDocument();
    digitar(screen.getByRole('textbox', { name: 'Peso de 1 unidade (g): Tomate do teste' }), '150');
    expect(linhaDoIngrediente('Tomate do teste').getByText('R$ 4,50')).toBeInTheDocument();
    expect(linhaDoIngrediente('Tomate do teste').getByText('R$ 1,50/und')).toBeInTheDocument();

    digitar(screen.getByRole('textbox', { name: 'Quantidade do rendimento' }), '2');
    await escolherNaLista('Unidade do rendimento', 'und');
    expect(regiaoDoCusto().getByText('R$ 4,50')).toBeInTheDocument();
    expect(regiaoDoCusto().getByText('R$ 2,25/und')).toBeInTheDocument();

    clicar(screen.getByRole('button', { name: 'Salvar receita' }));
    expect(await screen.findByText('Receita salva')).toBeInTheDocument();
    const guardada = servidor.receitas.find((r) => r.titulo === 'Molho do teste')!;
    expect(guardada.componentes).toEqual([expect.objectContaining({ quantidade: 3, unidade: 'und', pesoDaUnidade: 150 })]);
  });

  it('passo a passo: um campo por passo, subir, descer e remover; os passos entram na receita salva sem número', async () => {
    await abrir('/encomendas/receitas/nova');
    digitar(screen.getByLabelText('Nome'), 'Com passos');
    await escolherNaLista('Categoria', 'Sobremesas');
    await escolher('Chocolate do teste', '100', 'g');
    digitar(screen.getByRole('textbox', { name: 'Quantidade do rendimento' }), '1');
    await escolherNaLista('Unidade do rendimento', 'kg');
    for (let n = 0; n < 3; n++) clicar(screen.getByRole('button', { name: 'Adicionar passo' }));
    digitar(screen.getByRole('textbox', { name: 'Passo 1' }), 'Derreter');
    digitar(screen.getByRole('textbox', { name: 'Passo 2' }), 'Misturar');
    digitar(screen.getByRole('textbox', { name: 'Passo 3' }), 'Sobra');
    expect(screen.getByRole('button', { name: 'Subir passo 1' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Descer passo 3' })).toBeDisabled();
    clicar(screen.getByRole('button', { name: 'Subir passo 2' }));
    expect(screen.getByRole('textbox', { name: 'Passo 1' })).toHaveValue('Misturar');
    clicar(screen.getByRole('button', { name: 'Remover passo 3' }));
    expect(screen.queryByRole('textbox', { name: 'Passo 3' })).toBeNull();
    clicar(screen.getByRole('button', { name: 'Salvar receita' }));
    expect(await screen.findByText('Receita salva')).toBeInTheDocument();
    expect(servidor.receitas.find((r) => r.titulo === 'Com passos')!.passos).toEqual(['Misturar', 'Derreter']);
  });

  it('o servidor recusa (400 com acesso): mostra o motivo, não abre a ficha e deixa tentar de novo; falha de rede mostra a frase de sempre', async () => {
    await abrir('/encomendas/receitas/nova');
    digitar(screen.getByLabelText('Nome'), 'Recusada');
    await escolherNaLista('Categoria', 'Sobremesas');
    await escolher('Chocolate do teste', '100', 'g');
    digitar(screen.getByRole('textbox', { name: 'Quantidade do rendimento' }), '1');
    await escolherNaLista('Unidade do rendimento', 'kg');
    servidor.falhas.set('receitas.criar', { status: 400, mensagem: 'Já existe uma receita com este nome.', acesso: true });
    clicar(screen.getByRole('button', { name: 'Salvar receita' }));
    expect(await screen.findByText('Já existe uma receita com este nome.')).toBeInTheDocument();
    expect(onde()).toBe('/encomendas/receitas/nova');
    expect(screen.queryByText('Receita salva')).toBeNull();

    servidor.falhas.set('receitas.criar', { status: 500, mensagem: 'erro interno' });
    clicar(screen.getByRole('button', { name: 'Salvar receita' }));
    expect(await screen.findByText('Não foi possível salvar.')).toBeInTheDocument();
    expect(screen.queryByText('Já existe uma receita com este nome.')).toBeNull();
  });
});

// ================= Editar receita =================

describe('Editar receita', () => {
  it('abre com os campos da receita; as unidades oferecidas são só as da mesma medida (e und, com o peso de 1 unidade)', async () => {
    await abrir(`/encomendas/receitas/${BRIGADEIRO.id}/editar`);
    expect(screen.getByLabelText('Nome')).toHaveValue('Brigadeiro do teste');
    expect(screen.getByRole('textbox', { name: 'Quantidade de Chocolate do teste' })).toHaveValue('100');
    abrirMenu(screen.getByLabelText('Unidade de Chocolate do teste'));
    expect((await screen.findAllByRole('menuitemcheckbox')).map((o) => o.textContent)).toEqual(['g', 'kg', 'und']);
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    await waitFor(() => expect(screen.queryAllByRole('menuitemcheckbox')).toHaveLength(0));
    abrirMenu(screen.getByLabelText('Unidade de Ovo do teste'));
    expect((await screen.findAllByRole('menuitemcheckbox')).map((o) => o.textContent)).toEqual(['und']);
  });

  it('troca nome, quantidades e ingredientes; grava por receitas.salvar (não por criar) e abre a ficha', async () => {
    await abrir(`/encomendas/receitas/${BRIGADEIRO.id}/editar`);
    digitar(screen.getByLabelText('Nome'), 'Brigadeiro branco');
    digitar(screen.getByRole('textbox', { name: 'Quantidade de Chocolate do teste' }), '0,2');
    await escolherNaLista('Unidade de Chocolate do teste', 'kg');
    clicar(screen.getByRole('button', { name: 'Remover Ovo do teste' }));
    expect(regiaoDoCusto().getByText('R$ 7,00')).toBeInTheDocument(); // 4,00 + 3,00
    clicar(screen.getByRole('button', { name: 'Salvar receita' }));
    expect(await screen.findByText('Receita salva')).toBeInTheDocument();
    expect(onde()).toBe(`/encomendas/receitas/${BRIGADEIRO.id}`);
    expect(chamadasDe('receitas', 'criar')).toHaveLength(0);
    const guardada = servidor.receitas.find((r) => r.id === BRIGADEIRO.id)!;
    expect(guardada.titulo).toBe('Brigadeiro branco');
    expect(guardada.componentes?.map((c) => [c.quantidade, c.unidade])).toEqual([
      [0.2, 'kg'],
      [500, 'ml'],
    ]);
  });

  it('salvar relê a receita do servidor e grava por cima dela: o que outra pessoa mudou nos campos que a tela não mexe fica', async () => {
    await abrir(`/encomendas/receitas/${BRIGADEIRO.id}/editar`);
    // enquanto a tela está aberta, outra pessoa (no sistema antigo) marca a receita como copiada sozinha
    servidor.receitas = servidor.receitas.map((r) => (r.id === BRIGADEIRO.id ? { ...r, copiadaSozinha: true, origemNoRegra3: 'regra3-1' } : r));
    const leiturasAntes = chamadasDe('receitas', 'listar').length;
    digitar(screen.getByLabelText('Nome'), 'Brigadeiro atualizado');
    clicar(screen.getByRole('button', { name: 'Salvar receita' }));
    expect(await screen.findByText('Receita salva')).toBeInTheDocument();

    const salvar = chamadasDe('receitas', 'salvar');
    expect(salvar).toHaveLength(1);
    expect(salvar[0].args).toEqual([expect.objectContaining({ id: BRIGADEIRO.id, titulo: 'Brigadeiro atualizado', copiadaSozinha: true, origemNoRegra3: 'regra3-1' })]);
    // a leitura do servidor veio antes da gravação
    const ordem = servidor.chamadas.map((c) => `${c.grupo}.${c.metodo}`);
    const aGravacao = ordem.indexOf('receitas.salvar');
    expect(ordem.slice(0, aGravacao).filter((q) => q === 'receitas.listar').length).toBeGreaterThan(leiturasAntes);
    expect(servidor.receitas.find((r) => r.id === BRIGADEIRO.id)).toMatchObject({ titulo: 'Brigadeiro atualizado', copiadaSozinha: true, origemNoRegra3: 'regra3-1' });
  });

  it('editar uma receita que a regra recusa: o erro aparece na linha do ingrediente e no aviso ao salvar, e a tela continua na edição', async () => {
    // o chocolate passa a ser medido em litros no cadastro: a receita, que pede gramas, fica com erro e sem total
    servidor.insumos = servidor.insumos.map((i) => (i.id === CHOCOLATE.id ? { ...i, unidade: 'L' } : i));
    await abrir(`/encomendas/receitas/${BRIGADEIRO.id}/editar`);
    const mensagem = 'Chocolate do teste: a unidade g não combina com a do cadastro (L).';
    expect(await screen.findByText(mensagem)).toBeInTheDocument();
    clicar(screen.getByRole('button', { name: 'Salvar receita' }));
    await waitFor(() => expect(screen.getAllByText(mensagem)).toHaveLength(2)); // na linha do ingrediente e no aviso ao salvar
    expect(chamadasDe('receitas', 'salvar')).toHaveLength(0);
    expect(onde()).toBe(`/encomendas/receitas/${BRIGADEIRO.id}/editar`);
  });

  it('a página de editar de uma receita da planilha volta para a receita, que continua como sempre', async () => {
    montar(`/encomendas/receitas/${TORTA}/editar`);
    await waitFor(() => expect(onde()).toBe(`/encomendas/receitas/${TORTA}`));
    expect(await screen.findAllByRole('heading', { name: 'Torta de limão com merengue tostado' })).not.toHaveLength(0);
    expect(screen.queryByRole('link', { name: 'Editar' })).toBeNull();
  });

  it('receita que não existe e receitas que não carregam mostram a frase de sempre', async () => {
    const tela = montar('/encomendas/receitas/nao-existe/editar');
    expect(await screen.findByText('Receita não encontrada.')).toBeInTheDocument();
    tela.unmount();
    servidor.falhas.set('receitas.listar', { status: 500, mensagem: 'falhou' });
    montar(`/encomendas/receitas/${BRIGADEIRO.id}/editar`);
    expect(await screen.findByText('Não foi possível carregar a receita.')).toBeInTheDocument();
  });
});

// ================= o aviso de sair =================

describe('Aviso de sair sem salvar', () => {
  it('com mudanças, os links do app (Voltar, Cancelar e os do menu) perguntam antes; Continuar editando fica, Sair sem salvar vai', async () => {
    await abrir(`/encomendas/receitas/${BRIGADEIRO.id}/editar`);
    digitar(screen.getByLabelText('Nome'), 'Brigadeiro mudado');

    clicar(screen.getByRole('link', { name: 'Ir para Insumos' }));
    const aviso = await screen.findByRole('alertdialog');
    expect(within(aviso).getByText('Deseja sair sem salvar?')).toBeInTheDocument();
    expect(onde()).toBe(`/encomendas/receitas/${BRIGADEIRO.id}/editar`);
    clicar(within(aviso).getByRole('button', { name: 'Continuar editando' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(screen.getByLabelText('Nome')).toHaveValue('Brigadeiro mudado');

    clicar(screen.getByRole('link', { name: 'Cancelar' }));
    clicar(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Continuar editando' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());

    clicar(screen.getByRole('link', { name: 'Voltar' }));
    clicar(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Sair sem salvar' }));
    await waitFor(() => expect(onde()).toBe(`/encomendas/receitas/${BRIGADEIRO.id}`));
    expect(chamadasDe('receitas', 'salvar')).toHaveLength(0);
  });

  it('sem mudanças, o link leva direto; voltando ao valor de antes também deixa de perguntar', async () => {
    await abrir(`/encomendas/receitas/${BRIGADEIRO.id}/editar`);
    digitar(screen.getByLabelText('Nome'), 'Outro nome');
    digitar(screen.getByLabelText('Nome'), 'Brigadeiro do teste');
    clicar(screen.getByRole('link', { name: 'Ir para Insumos' }));
    await waitFor(() => expect(onde()).toBe('/encomendas/insumos'));
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('salvar não pergunta: depois de gravar abre a ficha mesmo com mudanças', async () => {
    await abrir(`/encomendas/receitas/${BRIGADEIRO.id}/editar`);
    digitar(screen.getByLabelText('Nome'), 'Brigadeiro gravado');
    clicar(screen.getByRole('button', { name: 'Salvar receita' }));
    expect(await screen.findByText('Receita salva')).toBeInTheDocument();
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });
});

// ================= papéis =================

describe('Papel leitura', () => {
  it('abrir o endereço de editar mostra os campos só de leitura, sem Salvar, Cancelar, busca, remover nem passos que gravam', async () => {
    servidor.papel = 'leitura';
    servidor.receitas = servidor.receitas.map((r) => (r.id === BRIGADEIRO.id ? { ...r, passos: ['Derreter', 'Misturar'] } : r));
    await abrir(`/encomendas/receitas/${BRIGADEIRO.id}/editar`);
    expect(screen.getByLabelText('Nome')).toHaveValue('Brigadeiro do teste');
    expect(screen.getByLabelText('Nome')).toBeDisabled();
    expect(screen.getByLabelText('Descrição (opcional)')).toBeDisabled();
    expect(screen.getByLabelText('Categoria')).toBeDisabled();
    expect(screen.getByRole('textbox', { name: 'Quantidade de Chocolate do teste' })).toBeDisabled();
    expect(screen.getByLabelText('Unidade de Chocolate do teste')).toBeDisabled();
    expect(screen.getByRole('textbox', { name: 'Quantidade do rendimento' })).toBeDisabled();
    expect(screen.getByLabelText('Unidade do rendimento')).toBeDisabled();
    expect(screen.getByRole('textbox', { name: 'Passo 1' })).toBeDisabled();
    for (const nome of [/Salvar receita/, /Remover/, /Subir passo/, /Descer passo/, /Adicionar passo/]) expect(screen.queryByRole('button', { name: nome })).toBeNull();
    expect(screen.queryByRole('searchbox')).toBeNull();
    expect(screen.queryByRole('link', { name: 'Cancelar' })).toBeNull();
    // o custo segue à vista
    expect(regiaoDoCusto().getByText('R$ 7,00')).toBeInTheDocument();
    expect(chamadasDe('receitas', 'salvar')).toHaveLength(0);
    expect(chamadasDe('receitas', 'criar')).toHaveLength(0);
  });

  it('com o papel ainda não chegado, nada grava: só leitura até a entrada responder', async () => {
    servidor.entradaDemora = true;
    montar(`/encomendas/receitas/${BRIGADEIRO.id}/editar`);
    await screen.findByLabelText('Nome');
    expect(screen.getByLabelText('Nome')).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Salvar receita' })).toBeNull();
  });

  it('o ADM edita normalmente (campos livres, Salvar e Cancelar à vista)', async () => {
    await abrir(`/encomendas/receitas/${BRIGADEIRO.id}/editar`);
    expect(screen.getByLabelText('Nome')).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Salvar receita' })).toBeEnabled();
    expect(screen.getByRole('link', { name: 'Cancelar' })).toBeInTheDocument();
  });
});
