// A aba Receitas (13/10/2026): os itens prontos do cardápio, com a porção por
// convidado. A receita é feita de produtos: o custo sai da ficha técnica, pelo
// preço dos produtos, e não se grava receita sem pelo menos um produto.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { HeaderActionsProvider } from '@/contexts/HeaderActionsContext';
import type { ItemDaFicha, Preco, Produto, Receita } from '@/lib/produtos';

const estado = { isAdmin: false };

vi.mock('@/integrations/supabase/client', () => ({ supabase: {}, cal: () => ({}), db: () => ({}) }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));
vi.mock('@/hooks/use-is-admin', () => ({ useIsAdmin: () => ({ isAdmin: estado.isAdmin, loading: false }) }));
vi.mock('@/hooks/use-membership', () => ({
  useMembership: () => ({ isMember: false, canEdit: false, loading: false }),
}));
vi.mock('@/lib/ordem-tabelas', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/ordem-tabelas')>()),
  lerOrdensDaTabela: vi.fn(async () => ({ minha: null, padrao: null })),
  salvarOrdemTabela: vi.fn(async () => {}),
}));

const receita = (r: Partial<Receita>): Receita => ({
  id: 'x', empresa_id: null, nome: 'x', categoria: 'Risotos', medida: 'g', porcao: 90,
  fator_correcao: 1, rendimento: 1000, custo_medio: null, custo_em: null, observacoes: null,
  ficha_estimada: false,
  ativo: true, criado_em: '2026-10-13T12:00:00Z', atualizado_em: '2026-10-13T12:00:00Z', ...r,
});
const produto = (p: Partial<Produto>): Produto => ({
  id: 'x', empresa_id: null, nome: 'x', categoria: 'Secos', marca: null, medida: 'g',
  embalagem: 1000, fator_correcao: 1, codigo_barras: null, observacoes: null, ativo: true,
  criado_em: '2026-10-13T12:00:00Z', atualizado_em: '2026-10-13T12:00:00Z', ...p,
});
const preco = (produto_id: string, porKg: number, origem: Preco['origem'] = 'manual'): Preco => ({
  id: `p-${produto_id}`, produto_id, empresa_id: 'emp1', preco: porKg, embalagem: 1000, preco_base: porKg / 1000,
  data: '2026-10-10', cidade: 'Campinas', uf: 'SP', mercado: null, origem, criado_em: '2026-10-10T12:00:00Z',
});

const RECEITAS: Receita[] = [
  receita({ id: 'risoto', nome: 'Risoto de limão siciliano e zuccini', custo_medio: 22.71, custo_em: '2026-09-16', ficha_estimada: true }),
  receita({ id: 'penne', nome: 'Penne', categoria: 'Massas', porcao: 100, fator_correcao: 0.5 }),
  receita({ id: 'cafe', nome: 'Café', categoria: 'Mesa de café', porcao: 8, custo_medio: 60, custo_em: '2026-10-05' }),
  receita({ id: 'meu', nome: 'Arroz de forno da casa', categoria: 'Risotos', empresa_id: 'emp1' }),
];
const PRODUTOS: Produto[] = [
  produto({ id: 'arroz', nome: 'Arroz arbóreo' }),
  produto({ id: 'limao', nome: 'Limão siciliano', categoria: 'Hortifrúti', fator_correcao: 2 }),
  produto({ id: 'penne', nome: 'Penne grano duro', categoria: 'Massas' }),
  produto({ id: 'queijo', nome: 'Queijo parmesão', categoria: 'Laticínios' }),
];
// Arroz R$ 20/kg, limão R$ 10/kg (FC 2), queijo R$ 90/kg. O penne não tem preço.
const PRECOS: Preco[] = [preco('arroz', 20), preco('limao', 10, 'estimativa'), preco('queijo', 90)];
const FICHAS: ItemDaFicha[] = [
  // 350 x 0,020 + 100 x 2 x 0,010 = 7,00 + 2,00 = R$ 9,00 por kg.
  { receita_id: 'risoto', produto_id: 'arroz', quantidade: 350, ordem: 1 },
  { receita_id: 'risoto', produto_id: 'limao', quantidade: 100, ordem: 2 },
  { receita_id: 'penne', produto_id: 'penne', quantidade: 1000, ordem: 1 },
  { receita_id: 'meu', produto_id: 'arroz', quantidade: 500, ordem: 1 },
];

const salvarReceita = vi.fn(async (_r: unknown, _itens: unknown) => 'id');
// O produto novo criado de dentro da receita entra na lista, como o banco faria.
const salvarProduto = vi.fn(async (p: Partial<Produto>) => {
  const novo = produto({ ...p, id: 'novo' });
  PRODUTOS.push(novo);
  return novo;
});
vi.mock('@/lib/produtos-store', () => ({
  getMinhaEmpresaProdutos: vi.fn(async () => 'emp1'),
  listarReceitas: vi.fn(async () => RECEITAS),
  listarItensDasFichas: vi.fn(async () => FICHAS),
  listarProdutos: vi.fn(async () => PRODUTOS),
  listarPrecos: vi.fn(async () => PRECOS),
  listarReferencias: vi.fn(async () => []),
  getRegiao: vi.fn(async () => ({ cidade: 'Campinas', uf: 'SP' })),
  salvarRegiao: vi.fn(async () => {}),
  nomesDosBuffets: vi.fn(async () => ({ emp1: 'Buffet da Ana' })),
  salvarReceita: (r: unknown, itens: unknown) => salvarReceita(r, itens),
  salvarProduto: (p: Partial<Produto>) => salvarProduto(p),
  excluirReceita: vi.fn(),
}));

const { default: ReceitasPage } = await import('@/pages/produtos/ReceitasPage');
const ESPERA = { timeout: 8000 };

function abrir() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <HeaderActionsProvider><ReceitasPage /></HeaderActionsProvider>
    </QueryClientProvider>,
  );
}

const linhaDe = async (nome: string) => (await screen.findByText(nome, {}, ESPERA)).closest('tr') as HTMLElement;
/** A lista (Selecao) pelo texto do botão: o combobox não tira o nome do conteúdo. */
const listaCom = (onde: ReturnType<typeof within>, texto: string) => {
  const achada = onde.getAllByRole('combobox').find((b) => b.textContent?.trim() === texto);
  if (!achada) throw new Error(`Lista com "${texto}" não encontrada`);
  return achada;
};
const TUDO_ABERTO = JSON.stringify({ Risotos: true, Massas: true, 'Mesa de café': true });

describe('aba Receitas', { timeout: 20_000 }, () => {
  beforeEach(() => {
    estado.isAdmin = false;
    localStorage.clear();
    sessionStorage.clear();
    salvarReceita.mockClear();
    salvarProduto.mockClear();
  });

  it('nasce recolhida, nas partes do cardápio em ordem, e cada uma abre no título', async () => {
    abrir();
    const risotos = await screen.findByRole('button', { name: /^Risotos/ }, ESPERA);
    const titulos = [...document.querySelectorAll('tbody button[aria-expanded]')].map((b) => b.textContent);
    expect(titulos).toEqual(['Risotos2', 'Massas1', 'Mesa de café1']);
    expect(screen.queryByText('Risoto de limão siciliano e zuccini')).not.toBeInTheDocument();

    fireEvent.click(risotos);
    expect(screen.getByText('Risoto de limão siciliano e zuccini')).toBeInTheDocument();
    expect(screen.queryByText('Penne')).not.toBeInTheDocument();
  });

  it('o custo sai da ficha técnica, pelo preço dos produtos, e mostra o de referência ao lado', async () => {
    sessionStorage.setItem('prod.receitas.abertas', TUDO_ABERTO);
    abrir();
    const risoto = within(await linhaDe('Risoto de limão siciliano e zuccini'));
    expect(risoto.getByText('90 g')).toBeInTheDocument();
    expect(await risoto.findByText(/9,00/, {}, ESPERA)).toBeInTheDocument();
    expect(risoto.getByText('por kg')).toBeInTheDocument();
    // Dois produtos, um deles com preço estimado, e o custo da planilha para comparar.
    expect(risoto.getByText(/^2 produtos, preço estimado · referência/)).toHaveTextContent('22,71');
    expect(risoto.getByText('ficha estimada')).toBeInTheDocument();
  });

  it('o expandir mostra os produtos que a receita leva, com quantidade, preço e custo', async () => {
    sessionStorage.setItem('prod.receitas.abertas', TUDO_ABERTO);
    abrir();
    await linhaDe('Risoto de limão siciliano e zuccini');
    expect(screen.queryByText('Arroz arbóreo')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Ver os produtos de Risoto de limão siciliano e zuccini' }));
    const arroz = screen.getByText('Arroz arbóreo').closest('tr')!;
    // 350 g x R$ 20/kg = R$ 7,00.
    expect(within(arroz).getByText('350 g')).toBeInTheDocument();
    expect(arroz).toHaveTextContent('R$ 20,00 por kg');
    expect(arroz).toHaveTextContent('R$ 7,00');
    // O limão tem FC 2 e preço estimado: 100 x 2 x R$ 0,01 = R$ 2,00.
    const limao = screen.getByText('Limão siciliano').closest('tr')!;
    expect(limao).toHaveTextContent('est.');
    expect(limao).toHaveTextContent('R$ 2,00');
    expect(screen.getByText('Rende 1 kg').closest('tr')).toHaveTextContent('R$ 9,00');
    // Fecha no mesmo botão; receita sem ficha não tem o expandir.
    fireEvent.click(screen.getByRole('button', { name: 'Esconder os produtos de Risoto de limão siciliano e zuccini' }));
    expect(screen.queryByText('Arroz arbóreo')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /os produtos de Café/ })).not.toBeInTheDocument();
  });

  it('faltando o preço de um produto, a receita fica sem custo e diz o que falta', async () => {
    sessionStorage.setItem('prod.receitas.abertas', TUDO_ABERTO);
    abrir();
    const penne = within(await linhaDe('Penne'));
    expect(await penne.findByText('Falta o preço de 1 produto', {}, ESPERA)).toBeInTheDocument();
    expect(penne.getByText('Sem custo')).toBeInTheDocument();
    expect(penne.getByText('FC 0,5')).toBeInTheDocument();
  });

  it('receita que ainda não tem ficha mostra o custo de referência e avisa', async () => {
    sessionStorage.setItem('prod.receitas.abertas', TUDO_ABERTO);
    abrir();
    const cafe = within(await linhaDe('Café'));
    expect(cafe.getByText(/60,00/)).toBeInTheDocument();
    expect(cafe.getByText('Custo de referência de 05/10/2026, sem ficha')).toBeInTheDocument();
  });

  it('o buffet edita só a receita dele; a da base é só de leitura', async () => {
    sessionStorage.setItem('prod.receitas.abertas', TUDO_ABERTO);
    abrir();
    const minha = within(await linhaDe('Arroz de forno da casa'));
    expect(minha.getByText('do seu buffet')).toBeInTheDocument();
    expect(minha.getByRole('button', { name: 'Editar Arroz de forno da casa' })).toBeInTheDocument();
    // 500 g de arroz a R$ 20/kg em 1 kg de receita: R$ 10,00 por kg.
    expect(await minha.findByText(/10,00/, {}, ESPERA)).toBeInTheDocument();
    const daBase = within(await linhaDe('Risoto de limão siciliano e zuccini'));
    expect(daBase.queryByRole('button', { name: /Editar/ })).not.toBeInTheDocument();
    expect(screen.queryByText('Origem')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Importar/ })).not.toBeInTheDocument();
  });

  it('receita nova não é gravada sem produto na ficha', async () => {
    abrir();
    await screen.findByRole('button', { name: /^Risotos/ }, ESPERA);
    fireEvent.click(screen.getAllByRole('button', { name: /Nova receita/ })[0]);
    const dialogo = within(await screen.findByRole('dialog', {}, ESPERA));
    fireEvent.change(dialogo.getByPlaceholderText('Ex.: Risoto de limão siciliano'), { target: { value: 'Risoto de teste' } });
    expect(dialogo.getByText('Coloque os produtos e as quantidades para ver o custo da receita.')).toBeInTheDocument();
    fireEvent.click(dialogo.getByRole('button', { name: 'Salvar' }));
    // Falta a categoria e falta o produto: nada chega ao banco.
    expect(salvarReceita).not.toHaveBeenCalled();
  });

  it('o admin edita a ficha: muda a quantidade, o custo se refaz e a receita vai com os produtos', async () => {
    estado.isAdmin = true;
    sessionStorage.setItem('prod.receitas.abertas', TUDO_ABERTO);
    abrir();
    const risoto = within(await linhaDe('Risoto de limão siciliano e zuccini'));
    expect(risoto.getByText('Regra 3')).toBeInTheDocument();
    fireEvent.click(risoto.getByRole('button', { name: 'Editar Risoto de limão siciliano e zuccini' }));

    const dialogo = within(await screen.findByRole('dialog', {}, ESPERA));
    expect(dialogo.getByText('Editar receita')).toBeInTheDocument();
    const arroz = dialogo.getByLabelText('Quantidade de Arroz arbóreo');
    const limao = dialogo.getByLabelText('Quantidade de Limão siciliano');
    expect(arroz).toHaveValue('350');
    expect(limao).toHaveValue('100');

    // Sem a quantidade de um produto, não grava.
    fireEvent.change(limao, { target: { value: '' } });
    fireEvent.click(dialogo.getByRole('button', { name: 'Salvar' }));
    expect(salvarReceita).not.toHaveBeenCalled();

    // 400 g de arroz e 50 g de limão: 400 x 0,020 + 50 x 2 x 0,010 = R$ 9,00... e o limão a 150 g dá R$ 11,00.
    fireEvent.change(arroz, { target: { value: '400' } });
    fireEvent.change(limao, { target: { value: '150' } });
    expect(dialogo.getByText(/11,00 por kg/)).toBeInTheDocument();
    // A ficha era estimada: conferida, deixa de ser.
    fireEvent.click(dialogo.getByRole('switch', { name: /Ficha conferida/ }));
    fireEvent.click(dialogo.getByRole('button', { name: 'Salvar' }));

    await waitFor(() => expect(salvarReceita).toHaveBeenCalledTimes(1), ESPERA);
    const [gravada, itens] = salvarReceita.mock.calls[0];
    expect(gravada).toMatchObject({
      id: 'risoto', empresa_id: null, rendimento: 1000, porcao: 90, ficha_estimada: false,
      // O custo da planilha segue guardado como referência.
      custo_medio: 22.71, custo_em: '2026-09-16',
    });
    expect(itens).toEqual([
      { produto_id: 'arroz', quantidade: 400 },
      { produto_id: 'limao', quantidade: 150 },
    ]);
  });

  it('"Novo produto" na lista da ficha abre o produto com o nome digitado e já põe ele na linha', async () => {
    abrir();
    await screen.findByRole('button', { name: /^Risotos/ }, ESPERA);
    fireEvent.click(screen.getAllByRole('button', { name: /Nova receita/ })[0]);
    const receitaDlg = within(await screen.findByRole('dialog', {}, ESPERA));

    fireEvent.click(listaCom(receitaDlg, 'Escolha o produto'));
    fireEvent.change(await screen.findByPlaceholderText('Buscar…'), { target: { value: 'Azeite extra' } });
    // Nada com esse nome: a ação continua na lista, com o texto digitado.
    const acao = await screen.findByRole('option', { name: /Novo produto/ });
    expect(acao).toHaveTextContent('"Azeite extra"');
    fireEvent.click(acao);

    const produtoDlg = within(await screen.findByRole('dialog', { name: /Novo produto/ }, ESPERA));
    expect(produtoDlg.getByPlaceholderText('Ex.: Arroz agulhinha')).toHaveValue('Azeite extra');
    fireEvent.click(listaCom(produtoDlg, 'Escolha'));
    fireEvent.click(await screen.findByRole('option', { name: /Secos/ }));
    fireEvent.click(produtoDlg.getByRole('button', { name: 'Salvar' }));

    await waitFor(() => expect(salvarProduto).toHaveBeenCalledTimes(1), ESPERA);
    // O produto nasce no buffet, onde a receita nova mora.
    expect(salvarProduto.mock.calls[0][0]).toMatchObject({ nome: 'Azeite extra', categoria: 'Secos', empresa_id: 'emp1' });
    // A janela do produto fecha, a da receita fica, e a linha já tem o produto novo.
    await waitFor(() => expect(screen.queryByRole('dialog', { name: /Novo produto/ })).not.toBeInTheDocument(), ESPERA);
    await waitFor(() => expect(listaCom(receitaDlg, 'Azeite extra')).toBeInTheDocument(), ESPERA);
    PRODUTOS.pop();
  });
});
