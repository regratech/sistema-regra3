// A ficha técnica aberta (26/11/2026): o que vai na receita, o modo de preparo e, à direita, o rendimento e o custo,
// com o destaque do custo por convidado. Ficha da biblioteca vista pelo buffet: "da Regra 3" e nada de editar.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { HeaderActionsProvider } from '@/contexts/HeaderActionsContext';
import type { ComponenteDaFicha, FichaTecnica } from '@/itens/dominio/fichas';
import type { ItemComprado, TipoDeItem } from '@/itens/dominio/itens';

vi.setConfig({ testTimeout: 20_000 });

const estado = vi.hoisted(() => ({ isAdmin: false, isMember: false, canEdit: false }));

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() } }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: {}, cal: () => ({}), db: () => ({}) }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));
vi.mock('@/hooks/use-is-admin', () => ({ useIsAdmin: () => ({ isAdmin: estado.isAdmin, loading: false }) }));
vi.mock('@/hooks/use-membership', () => ({
  useMembership: () => ({ isMember: estado.isMember, canEdit: estado.canEdit, loading: false }),
}));
vi.mock('@/lib/produtos-store', () => ({ getMinhaEmpresaProdutos: vi.fn(async () => 'emp1') }));

const item = (p: Partial<ItemComprado>): ItemComprado => ({
  id: 'x', empresa_id: 'emp1', tipo: 'alimento', codigo: null, nome: 'x', categoria: 'Secos', subcategoria: null,
  unidade: 'kg', fc: 1, tipo_embalagem: null, preco_embalagem: null, quantidade_embalagem: 1,
  preco_base_fonte: null, preco_base_data: null, marca: null, codigo_barras: null, observacoes: null, ativo: true,
  versao: 1, origem_id: null, origem_versao: null,
  criado_em: '2026-11-26T12:00:00Z', atualizado_em: '2026-11-26T12:00:00Z', ...p,
});

const ficha = (p: Partial<FichaTecnica>): FichaTecnica => ({
  id: 'f', empresa_id: 'emp1', tipo: 'prato', nome: 'Ficha', categoria: 'Risotos', descricao: null,
  rendimento_quantidade: 1, rendimento_unidade: 'kg', porcao_quantidade: null, fator_correcao: 1, passos: [],
  observacoes: null, estimada: false, ativo: true, custo_informado: null, versao: 1, origem_id: null, origem_versao: null,
  criado_em: '2026-11-26T12:00:00Z', atualizado_em: '2026-11-26T12:00:00Z', ...p,
});

let seq = 0;
const linha = (ficha_id: string, p: Partial<ComponenteDaFicha>): ComponenteDaFicha => ({
  id: `c${++seq}`, ficha_id, ordem: seq, item_id: null, preparo_id: null, quantidade: 1, unidade: 'kg', ...p,
});

const ITENS: ItemComprado[] = [
  item({ id: 'arroz', nome: 'Arroz arbóreo', preco_embalagem: 28.9, fc: 1 }),
  item({ id: 'creme', nome: 'Creme de leite', categoria: 'Laticínios', unidade: 'L', preco_embalagem: 32 }),
  item({ id: 'limao', nome: 'Limão siciliano', categoria: 'Hortifrúti', preco_embalagem: 14.5, fc: 1.35 }),
  item({ id: 'manteiga', nome: 'Manteiga sem sal', categoria: 'Laticínios', preco_embalagem: null }),
  item({ id: 'cenoura', nome: 'Cenoura', categoria: 'Hortifrúti', preco_embalagem: 9.2 }),
];

const FICHAS: FichaTecnica[] = [
  ficha({
    // Como na base migrada: rendimento e porção em g. O custo da planilha antiga difere menos de 1 %: não aparece.
    id: 'risoto', nome: 'Risoto de limão', categoria: 'Risotos', custo_informado: 53.5,
    rendimento_quantidade: 5000, rendimento_unidade: 'g', porcao_quantidade: 180,
    passos: ['Refogue o arroz na manteiga.', 'Acrescente o caldo aos poucos.', 'Finalize com o creme e o limão.'],
  }),
  ficha({
    // Estimada, com um preparo, uma linha sem preço e o custo da planilha antiga bem diferente (mas a conta é parcial).
    id: 'canape', nome: 'Canapé de manteiga', categoria: 'Canapés', estimada: true, custo_informado: 30,
    rendimento_quantidade: 2, rendimento_unidade: 'kg', porcao_quantidade: 0.05,
  }),
  ficha({
    id: 'quebrada', nome: 'Ficha quebrada', categoria: 'Saladas',
    rendimento_quantidade: 1, rendimento_unidade: 'kg', porcao_quantidade: 0.1,
  }),
  ficha({
    // Conta inteira e a planilha antiga bem diferente: aparece.
    id: 'caldo', tipo: 'preparo', nome: 'Caldo de legumes', categoria: 'Caldos e fundos', custo_informado: 25,
    rendimento_quantidade: 4, rendimento_unidade: 'L',
  }),
  // De outro buffet: nunca abre.
  ficha({ id: 'alheia', empresa_id: 'emp2', nome: 'Ficha de outro buffet' }),
  // Da biblioteca (empresa_id nulo).
  ficha({
    id: 'bolo', empresa_id: null, nome: 'Bolo de cenoura', categoria: 'Bolos',
    rendimento_quantidade: 2, rendimento_unidade: 'kg', porcao_quantidade: 0.1,
  }),
];

const COMPONENTES: ComponenteDaFicha[] = [
  linha('risoto', { item_id: 'arroz', quantidade: 1200, unidade: 'g' }),
  linha('risoto', { item_id: 'creme', quantidade: 0.4, unidade: 'L' }),
  linha('risoto', { item_id: 'limao', quantidade: 0.3, unidade: 'kg' }),
  linha('canape', { item_id: 'arroz', quantidade: 0.5, unidade: 'kg' }),
  linha('canape', { preparo_id: 'caldo', quantidade: 1, unidade: 'L' }),
  linha('canape', { item_id: 'manteiga', quantidade: 0.2, unidade: 'kg' }),
  linha('quebrada', { item_id: 'sumiu', quantidade: 0.2, unidade: 'kg' }),
  linha('caldo', { item_id: 'cenoura', quantidade: 2, unidade: 'kg' }),
  linha('bolo', { item_id: 'cenoura', quantidade: 0.5, unidade: 'kg' }),
];

vi.mock('@/itens/dados/store', () => ({
  listarItens: vi.fn(async (tipo: TipoDeItem) => ITENS.filter((i) => i.tipo === tipo)),
  listarLigacoes: vi.fn(async () => []),
  salvarItem: vi.fn(), excluirItem: vi.fn(), ligarFornecedor: vi.fn(), desligarFornecedor: vi.fn(),
  tornarPreferencial: vi.fn(),
}));
vi.mock('@/itens/dados/fichas-store', () => ({
  listarFichas: vi.fn(async () => FICHAS),
  listarComponentes: vi.fn(async () => COMPONENTES),
  salvarFicha: vi.fn(), excluirFicha: vi.fn(),
}));
vi.mock('@/lib/crm-store', () => ({
  getMinhaEmpresa: vi.fn(async () => 'emp1'),
  listarFornecedores: vi.fn(async () => []),
}));

const { default: FichaPage } = await import('@/pages/itens/FichaPage');
const { getPageTitle } = await import('@/lib/page-title');
const ESPERA = { timeout: 8000 };

function abrir(id: string) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <HeaderActionsProvider>
        <MemoryRouter initialEntries={[`/itens/fichas/${id}`]}>
          <Routes>
            <Route path="/itens/fichas" element={<p>lista das fichas</p>} />
            <Route path="/itens/fichas/:id" element={<FichaPage />} />
          </Routes>
        </MemoryRouter>
      </HeaderActionsProvider>
    </QueryClientProvider>,
  );
}

/** Espera o nome da ficha (o título do corpo, um h2). */
const esperarFicha = (nome: string) => screen.findByRole('heading', { level: 2, name: nome }, ESPERA);

/** A linha da tabela "O que vai na receita" com este item. */
const linhaDaReceita = (nome: string) => screen.getByText(nome).closest('tr') as HTMLElement;

/** O par rótulo → valor do bloco "Rendimento e custo". */
const valorDe = (rotulo: string) => screen.getByText(rotulo).parentElement as HTMLElement;

describe('a ficha técnica aberta', () => {
  beforeEach(() => {
    estado.isAdmin = false;
    estado.isMember = false;
    estado.canEdit = false;
  });

  it('o título do cabeçalho é "Ficha técnica"; a lista segue "Fichas técnicas"', () => {
    expect(getPageTitle('/itens/fichas/risoto')).toBe('Ficha técnica');
    expect(getPageTitle('/itens/fichas')).toBe('Fichas técnicas');
  });

  it('o risoto: as 3 linhas, o custo da receita, quantos serve e o custo por convidado em destaque', async () => {
    abrir('risoto');
    await esperarFicha('Risoto de limão');
    expect(screen.queryByRole('heading', { level: 1 })).not.toBeInTheDocument();
    expect(screen.getByText('Risotos')).toBeInTheDocument();

    expect(screen.getAllByRole('row').filter((r) => r.closest('tbody'))).toHaveLength(3);
    const arroz = within(linhaDaReceita('Arroz arbóreo'));
    expect(arroz.getByText('1,2 kg')).toBeInTheDocument(); // 1200 g sobe para kg
    expect(arroz.getByText('R$ 34,68')).toBeInTheDocument();
    expect(within(linhaDaReceita('Creme de leite')).getByText('R$ 12,80')).toBeInTheDocument();
    expect(within(linhaDaReceita('Creme de leite')).getByText('0,4 L')).toBeInTheDocument();
    expect(within(linhaDaReceita('Limão siciliano')).getByText('R$ 5,87')).toBeInTheDocument();

    expect(within(valorDe('Custo da receita')).getByText('R$ 53,35')).toBeInTheDocument();
    expect(screen.queryByText(/sem preço/)).not.toBeInTheDocument();

    expect(within(valorDe('Rende')).getByText('5 kg')).toBeInTheDocument();
    expect(within(valorDe('Porção por convidado')).getByText('180 g')).toBeInTheDocument();
    expect(within(valorDe('Serve')).getByText('≈ 27 convidados')).toBeInTheDocument();
    expect(within(valorDe('Custo por kg')).getByText('R$ 10,67')).toBeInTheDocument();
    expect(within(valorDe('Custo por convidado')).getByText('R$ 1,92')).toBeInTheDocument();

    const preparo = screen.getByRole('heading', { name: 'Modo de preparo' }).parentElement as HTMLElement;
    expect(within(preparo).getAllByRole('listitem').map((l) => l.textContent)).toEqual([
      'Refogue o arroz na manteiga.', 'Acrescente o caldo aos poucos.', 'Finalize com o creme e o limão.',
    ]);
    expect(screen.queryByText('Ficha estimada, ainda não conferida')).not.toBeInTheDocument();
    // A planilha antiga dizia R$ 53,50: menos de 1 % de diferença, não aparece.
    expect(screen.queryByText(/Na planilha antiga/)).not.toBeInTheDocument();
    expect(screen.queryByText(/NaN|Infinity|R\$ 0,00|\/g|\/ml/)).not.toBeInTheDocument();

    // O dono do buffet edita a própria ficha.
    expect(screen.getByRole('button', { name: /Editar ficha/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Duplicar/ })).toBeInTheDocument();
    expect(screen.queryByText('da Regra 3')).not.toBeInTheDocument();
  });

  it('o canapé: o preparo leva a etiqueta e o link, a linha sem preço avisa e o rodapé diz "+ 1 sem preço"', async () => {
    abrir('canape');
    await esperarFicha('Canapé de manteiga');

    const caldo = within(linhaDaReceita('Caldo de legumes'));
    expect(caldo.getByText('preparo')).toBeInTheDocument();
    expect(caldo.getByRole('link', { name: 'Caldo de legumes' })).toHaveAttribute('href', '/itens/fichas/caldo');
    expect(caldo.getByText('R$ 4,60')).toBeInTheDocument();
    expect(within(linhaDaReceita('Arroz arbóreo')).queryByText('preparo')).not.toBeInTheDocument();

    expect(within(linhaDaReceita('Manteiga sem sal')).getByText('sem preço')).toHaveClass('text-warning');
    const total = within(valorDe('Custo da receita'));
    expect(total.getByText('R$ 19,05')).toBeInTheDocument();
    expect(total.getByText('+ 1 sem preço')).toBeInTheDocument();

    // Conta parcial não passa por certa: o custo por kg e por convidado ficam "sem preço".
    expect(within(valorDe('Custo por kg')).getByText('sem preço')).toBeInTheDocument();
    expect(within(valorDe('Custo por convidado')).getByText('sem preço')).toBeInTheDocument();
    expect(within(valorDe('Porção por convidado')).getByText('50 g')).toBeInTheDocument();
    expect(within(valorDe('Serve')).getByText('≈ 40 convidados')).toBeInTheDocument();

    expect(screen.getByText('Ficha estimada, ainda não conferida')).toBeInTheDocument();
    // Conta parcial não se compara com a planilha antiga.
    expect(screen.queryByText(/Na planilha antiga/)).not.toBeInTheDocument();
    // Sem passos, o bloco do modo de preparo some.
    expect(screen.queryByText('Modo de preparo')).not.toBeInTheDocument();
    expect(screen.queryByText(/NaN|Infinity|R\$ 0,00/)).not.toBeInTheDocument();
  });

  it('o link do preparo abre a ficha dele', async () => {
    abrir('canape');
    await esperarFicha('Canapé de manteiga');
    fireEvent.click(screen.getByRole('link', { name: 'Caldo de legumes' }));
    await esperarFicha('Caldo de legumes');
    expect(screen.queryByText('Canapé de manteiga')).not.toBeInTheDocument();
  });

  it('a faixa do cadastro marca Fichas na ficha de prato e Preparos na de preparo', async () => {
    const marcada = () => screen.getAllByRole('link').filter((a) => a.closest('nav')?.getAttribute('aria-label') === 'Partes do cadastro' && a.getAttribute('aria-current') === 'page').map((a) => a.textContent);
    const { unmount } = abrir('canape');
    await esperarFicha('Canapé de manteiga');
    expect(marcada()).toEqual(['Fichas']);
    unmount();
    abrir('caldo');
    await esperarFicha('Caldo de legumes');
    expect(marcada()).toEqual(['Preparos']);
  });

  it('o preparo mostra só Rende e o custo por unidade, sem custo por convidado', async () => {
    abrir('caldo');
    await esperarFicha('Caldo de legumes');
    expect(within(valorDe('Rende')).getByText('4 L')).toBeInTheDocument();
    expect(within(valorDe('Custo por L')).getByText('R$ 4,60')).toBeInTheDocument();
    expect(within(valorDe('Custo da receita')).getByText('R$ 18,40')).toBeInTheDocument();
    expect(screen.queryByText('Custo por convidado')).not.toBeInTheDocument();
    expect(screen.queryByText('Serve')).not.toBeInTheDocument();
    expect(screen.queryByText('Porção por convidado')).not.toBeInTheDocument();
    expect(screen.getByText('Na planilha antiga: R$ 25,00')).toBeInTheDocument();
  });

  it('a linha com item que não existe mais mostra o erro em vermelho embaixo do nome', async () => {
    abrir('quebrada');
    await esperarFicha('Ficha quebrada');
    const quebrada = within(linhaDaReceita('Item não encontrado'));
    expect(quebrada.getByText('Item não encontrado no cadastro.')).toHaveClass('text-destructive');
    // Sem total, o rodapé diz só "sem preço", sem o "+ 1 sem preço" ao lado.
    expect(within(valorDe('Custo da receita')).getByText('sem preço')).toBeInTheDocument();
    expect(screen.queryByText(/\+ \d+ sem preço/)).not.toBeInTheDocument();
    expect(screen.queryByText(/NaN|Infinity|R\$ 0,00/)).not.toBeInTheDocument();
  });

  it('página: a ficha da biblioteca aberta pelo buffet leva "da Regra 3" e não tem "Editar ficha" nem "Duplicar"', async () => {
    abrir('bolo');
    await esperarFicha('Bolo de cenoura');
    expect(screen.getByText('da Regra 3')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Editar ficha/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Duplicar/ })).not.toBeInTheDocument();
  });

  it('página: o admin abre a mesma ficha da biblioteca com "Editar ficha" e "Duplicar"', async () => {
    estado.isAdmin = true;
    abrir('bolo');
    await esperarFicha('Bolo de cenoura');
    expect(screen.getByRole('button', { name: /Editar ficha/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Duplicar/ })).toBeInTheDocument();
    expect(screen.queryByText('da Regra 3')).not.toBeInTheDocument();
  });

  it('o membro sem canEdit vê a ficha do buffet sem os botões', async () => {
    estado.isMember = true;
    estado.canEdit = false;
    abrir('risoto');
    await esperarFicha('Risoto de limão');
    expect(screen.queryByRole('button', { name: /Editar ficha/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Duplicar/ })).not.toBeInTheDocument();
  });

  it('id desconhecido ou ficha de outro buffet: "Ficha não encontrada." com o link para a lista', async () => {
    const { unmount } = abrir('nao-existe');
    expect(await screen.findByText('Ficha não encontrada.', {}, ESPERA)).toBeInTheDocument();
    unmount();

    abrir('alheia');
    expect(await screen.findByText('Ficha não encontrada.', {}, ESPERA)).toBeInTheDocument();
    expect(screen.queryByText('Ficha de outro buffet')).not.toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Partes do cadastro' })).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole('link', { name: /fichas/i }).find((a) => !a.closest('nav'))!);
    expect(await screen.findByText('lista das fichas', {}, ESPERA)).toBeInTheDocument();
  });

  it('o App abre /itens/fichas/:id com a FichaPage, na permissão de Produtos, sem aba própria no menu', () => {
    const app = readFileSync(join(process.cwd(), 'src/App.tsx'), 'utf8');
    expect(app).toMatch(/path="\/itens\/fichas\/:id" element={<ProtectedRoute feature="produtos"><FichaPage /);
    expect(app).toContain('const FichaPage = lazy(() => import("./pages/itens/FichaPage"));');
    const menu = readFileSync(join(process.cwd(), 'src/lib/menu.ts'), 'utf8');
    expect(menu).not.toContain('/itens/fichas/');
  });
});
