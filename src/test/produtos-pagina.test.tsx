// A aba Produtos na tela (13/10/2026): a lista separada por categoria, o preço
// de referência de cada produto e quem pode mexer em quê.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { HeaderActionsProvider } from '@/contexts/HeaderActionsContext';
import type { Preco, Produto, Referencia } from '@/lib/produtos';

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

const produto = (p: Partial<Produto>): Produto => ({
  id: 'x', empresa_id: null, nome: 'x', categoria: 'Secos', marca: null, medida: 'g',
  embalagem: 1000, fator_correcao: 1, codigo_barras: null, observacoes: null, ativo: true,
  criado_em: '2026-10-01T12:00:00Z', atualizado_em: '2026-10-01T12:00:00Z', ...p,
});

const PRODUTOS: Produto[] = [
  produto({ id: 'leite', nome: 'Leite condensado', marca: 'Moça', embalagem: 395 }),
  produto({ id: 'file', nome: 'Filé mignon', categoria: 'Bovinos', fator_correcao: 1.25 }),
  produto({ id: 'alface', nome: 'Alface crespa', categoria: 'Hortifrúti', medida: 'un', embalagem: 1 }),
  produto({ id: 'molho', nome: 'Molho da casa', categoria: 'Secos', empresa_id: 'emp1', medida: 'ml', embalagem: 500 }),
];

const PRECOS: Preco[] = [{
  id: 'p1', produto_id: 'leite', empresa_id: 'emp1', preco: 8.49, embalagem: 395, preco_base: 8.49 / 395,
  data: '2026-10-05', cidade: 'Campinas', uf: 'SP', mercado: 'Atacadão', origem: 'manual',
  criado_em: '2026-10-05T12:00:00Z',
}];

const REFERENCIAS: Referencia[] = [
  { produto_id: 'leite', cidade_preco: 0.02, cidade_n: 4, uf_preco: 0.021, uf_n: 9, geral_preco: 0.022, geral_n: 30 },
  { produto_id: 'file', cidade_preco: 0.0899, cidade_n: 3, uf_preco: 0.085, uf_n: 9, geral_preco: 0.08, geral_n: 30 },
];

const registrarPreco = vi.fn(async (p: unknown) => p);
const listarPrecos = vi.fn(async (_empresa: string | null) => PRECOS);
const getMinhaEmpresaProdutos = vi.fn(async () => 'emp1');
vi.mock('@/lib/produtos-store', () => ({
  getMinhaEmpresaProdutos: () => getMinhaEmpresaProdutos(),
  listarProdutos: vi.fn(async () => PRODUTOS),
  listarPrecos: (e: string | null) => listarPrecos(e),
  listarReferencias: vi.fn(async () => REFERENCIAS),
  getRegiao: vi.fn(async () => ({ cidade: 'Campinas', uf: 'SP' })),
  salvarRegiao: vi.fn(async () => {}),
  nomesDosBuffets: vi.fn(async () => ({ emp1: 'Buffet da Ana' })),
  registrarPreco: (p: unknown) => registrarPreco(p),
  excluirPreco: vi.fn(), salvarProduto: vi.fn(), excluirProduto: vi.fn(), importarProdutos: vi.fn(),
}));

const { default: ProdutosPage } = await import('@/pages/produtos/ProdutosPage');
const ESPERA = { timeout: 8000 };

function abrir() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <HeaderActionsProvider><ProdutosPage /></HeaderActionsProvider>
    </QueryClientProvider>,
  );
}

const linhaDe = async (nome: string) => (await screen.findByText(nome, {}, ESPERA)).closest('tr') as HTMLElement;

describe('aba Produtos', { timeout: 20_000 }, () => {
  beforeEach(() => {
    estado.isAdmin = false;
    localStorage.clear();
    sessionStorage.clear();
    // A lista nasce recolhida; os testes das linhas começam com tudo aberto.
    sessionStorage.setItem('prod.produtos.abertas', JSON.stringify({ Bovinos: true, 'Hortifrúti': true, Secos: true }));
    registrarPreco.mockClear();
    listarPrecos.mockClear();
    getMinhaEmpresaProdutos.mockClear();
  });

  it('separa a lista por categoria, na ordem da lista de compras, com o nome em ordem dentro de cada bloco', async () => {
    abrir();
    await linhaDe('Leite condensado');
    const linhas = [...document.querySelectorAll('tbody tr')].map((tr) => tr.textContent ?? '');
    const blocos = linhas.filter((t) => /^(Hortifrúti|Bovinos|Secos)\d+$/.test(t));
    expect(blocos).toEqual(['Hortifrúti1', 'Bovinos1', 'Secos2']);
    const depoisDeSecos = linhas.slice(linhas.indexOf('Secos2') + 1);
    expect(depoisDeSecos[0]).toContain('Leite condensado');
    expect(depoisDeSecos[1]).toContain('Molho da casa');
    // Mercadoria não tem porção por pessoa: essa coluna é da receita.
    expect(screen.queryByText('Porção')).not.toBeInTheDocument();
  });

  it('a lista nasce recolhida: cada categoria abre no título, e a busca abre o que encontra', async () => {
    sessionStorage.clear();
    abrir();
    const titulo = (nome: string) => screen.findByRole('button', { name: new RegExp(`^${nome}`) }, ESPERA);
    const carnes = await titulo('Bovinos');
    expect(carnes).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText('Filé mignon')).not.toBeInTheDocument();
    expect(screen.queryByText('Leite condensado')).not.toBeInTheDocument();

    // Abre só a categoria clicada; clicar de novo recolhe.
    fireEvent.click(carnes);
    expect(carnes).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('Filé mignon')).toBeInTheDocument();
    expect(screen.queryByText('Leite condensado')).not.toBeInTheDocument();
    fireEvent.click(carnes);
    expect(screen.queryByText('Filé mignon')).not.toBeInTheDocument();

    // O botão do cabeçalho abre e recolhe todas de uma vez.
    fireEvent.click(screen.getByRole('button', { name: 'Expandir todas as categorias' }));
    expect(screen.getByText('Filé mignon')).toBeInTheDocument();
    expect(screen.getByText('Leite condensado')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Recolher todas as categorias' }));
    expect(screen.queryByText('Leite condensado')).not.toBeInTheDocument();

    // Com busca o bloco abre à força, senão o resultado ficaria escondido.
    fireEvent.change(screen.getByPlaceholderText('Buscar por nome, marca ou código de barras'), { target: { value: 'leite' } });
    expect(await screen.findByText('Leite condensado', {}, ESPERA)).toBeInTheDocument();
    expect(screen.queryByText('Filé mignon')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /todas as categorias/ })).not.toBeInTheDocument();
  });

  it('o preço do buffet vem antes da mediana da cidade; sem preço nenhum, não inventa', async () => {
    abrir();
    const leite = within(await linhaDe('Leite condensado'));
    expect(leite.getByText(/21,49/)).toBeInTheDocument();
    expect(leite.getByText('por kg')).toBeInTheDocument();
    expect(leite.getByText('Seu preço de 05/10/2026')).toBeInTheDocument();

    const file = within(await linhaDe('Filé mignon'));
    expect(file.getByText(/89,90/)).toBeInTheDocument();
    expect(file.getByText('Campinas, 3 preços')).toBeInTheDocument();
    expect(file.getByText('FC 1,25')).toBeInTheDocument();

    expect(within(await linhaDe('Alface crespa')).getByText('Sem preço')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Campinas, SP/ })).toBeInTheDocument();
  });

  it('o buffet edita só o produto dele; na base ele só registra preço', async () => {
    abrir();
    const molho = within(await linhaDe('Molho da casa'));
    expect(molho.getByText('do seu buffet')).toBeInTheDocument();
    expect(molho.getByRole('button', { name: 'Editar Molho da casa' })).toBeInTheDocument();
    expect(molho.getByRole('button', { name: 'Excluir Molho da casa' })).toBeInTheDocument();

    const leite = within(await linhaDe('Leite condensado'));
    expect(leite.queryByRole('button', { name: 'Editar Leite condensado' })).not.toBeInTheDocument();
    expect(leite.queryByRole('button', { name: 'Excluir Leite condensado' })).not.toBeInTheDocument();
    expect(leite.getByRole('button', { name: 'Registrar preço de Leite condensado' })).toBeInTheDocument();
    // A coluna Origem é só do admin.
    expect(screen.queryByText('Origem')).not.toBeInTheDocument();
  });

  it('registrar preço grava com a empresa do buffet, a embalagem do cadastro e a região dele', async () => {
    abrir();
    const file = within(await linhaDe('Filé mignon'));
    fireEvent.click(file.getByRole('button', { name: 'Registrar preço de Filé mignon' }));

    const dialogo = within(await screen.findByRole('dialog', {}, ESPERA));
    expect(dialogo.getByText('Preço de Filé mignon')).toBeInTheDocument();
    expect(dialogo.getByText('Nenhum preço registrado para este produto.')).toBeInTheDocument();
    // O obrigatório ainda vazio vem com a borda vermelha; preenchido, ela sai.
    const campoDoPreco = dialogo.getByText(/Preço pago/).closest('label') as HTMLElement;
    expect(campoDoPreco).toHaveAttribute('data-falta', 'true');
    expect(dialogo.getByText('Cidade *').closest('label')).not.toHaveAttribute('data-falta');
    fireEvent.change(dialogo.getByLabelText(/Preço pago/), { target: { value: '8990' } });
    expect(campoDoPreco).not.toHaveAttribute('data-falta');
    expect(dialogo.getByText(/89,90 por kg/)).toBeInTheDocument();
    fireEvent.click(dialogo.getByRole('button', { name: 'Registrar preço' }));

    await waitFor(() => expect(registrarPreco).toHaveBeenCalledTimes(1), ESPERA);
    expect(registrarPreco.mock.calls[0][0]).toMatchObject({
      produto_id: 'file', empresa_id: 'emp1', preco: 89.9, embalagem: 1000, cidade: 'Campinas', uf: 'SP',
    });
  });

  it('o admin cuida da base: edita qualquer produto, vê a origem e não abre empresa para si', async () => {
    estado.isAdmin = true;
    abrir();
    const leite = within(await linhaDe('Leite condensado'));
    expect(leite.getByRole('button', { name: 'Editar Leite condensado' })).toBeInTheDocument();
    expect(leite.getByText('Regra 3')).toBeInTheDocument();
    expect(await within(await linhaDe('Molho da casa')).findByText('Buffet da Ana', {}, ESPERA)).toBeInTheDocument();
    expect(screen.getByText('Origem')).toBeInTheDocument();
    // Os preços que valem como "meus" para o admin são os da Regra 3.
    expect(listarPrecos).toHaveBeenCalledWith(null);
    expect(getMinhaEmpresaProdutos).not.toHaveBeenCalled();
  });

  it('produto novo: nome e categoria vazios vêm com a borda vermelha; o que já vem preenchido, não', async () => {
    estado.isAdmin = true;
    abrir();
    await linhaDe('Leite condensado');
    fireEvent.click(screen.getAllByRole('button', { name: /Novo produto/ })[0]);
    const dialogo = within(await screen.findByRole('dialog', {}, ESPERA));
    const campo = (rotulo: string | RegExp) => dialogo.getByText(rotulo).closest('label') as HTMLElement;
    expect(campo('Nome *')).toHaveAttribute('data-falta', 'true');
    expect(campo('Categoria *')).toHaveAttribute('data-falta', 'true');
    expect(campo(/Tamanho da embalagem/)).not.toHaveAttribute('data-falta');
    expect(campo('Fator de correção *')).not.toHaveAttribute('data-falta');
    expect(campo('Marca')).not.toHaveAttribute('data-falta');
    expect(dialogo.queryByText(/Porção por pessoa/)).not.toBeInTheDocument();

    fireEvent.change(dialogo.getByPlaceholderText('Ex.: Arroz agulhinha'), { target: { value: 'Feijão carioca' } });
    expect(campo('Nome *')).not.toHaveAttribute('data-falta');
  });

  it('o admin registra o preço geral da Regra 3 sem cidade nem estado', async () => {
    estado.isAdmin = true;
    abrir();
    fireEvent.click(within(await linhaDe('Alface crespa')).getByRole('button', { name: 'Registrar preço de Alface crespa' }));
    const dialogo = within(await screen.findByRole('dialog', {}, ESPERA));
    fireEvent.change(dialogo.getByLabelText(/Preço pago/), { target: { value: '450' } });
    fireEvent.click(dialogo.getByRole('button', { name: 'Registrar preço' }));
    await waitFor(() => expect(registrarPreco).toHaveBeenCalledTimes(1), ESPERA);
    expect(registrarPreco.mock.calls[0][0]).toMatchObject({
      produto_id: 'alface', empresa_id: null, preco: 4.5, embalagem: 1, cidade: null, uf: null,
    });
  });
});
