// A lista dos itens comprados (24/11/2026): Alimentos, Bebidas e Suprimentos,
// separados por categoria, com o preço por unidade, o fornecedor preferido e
// os filtros de busca, categoria e preço.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within, waitFor } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { MemoryRouter, Link, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { HeaderActionsProvider } from '@/contexts/HeaderActionsContext';
import type { ItemComprado, TipoDeItem } from '@/itens/dominio/itens';
import type { LigacaoComFornecedor } from '@/itens/dados/store';

vi.setConfig({ testTimeout: 20_000 });

const estado = vi.hoisted(() => ({ isAdmin: false, isMember: false, canEdit: false }));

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
  criado_em: '2026-11-24T12:00:00Z', atualizado_em: '2026-11-24T12:00:00Z', ...p,
});

const ITENS: ItemComprado[] = [
  item({ id: 'manteiga', nome: 'Manteiga sem sal', codigo: 'LAT004', categoria: 'Laticínios', fc: 1.256 }),
  item({
    id: 'limao', nome: 'Limão siciliano', codigo: 'HF002', categoria: 'Hortifrúti', fc: 1.35,
    preco_embalagem: 14.5, quantidade_embalagem: 1, preco_base_fonte: 'Regra 3', preco_base_data: '2026-11-01',
  }),
  item({
    id: 'cebola', nome: 'Cebola', codigo: 'HF001', categoria: 'Hortifrúti', fc: 1.1,
    tipo_embalagem: 'saco', preco_embalagem: 138, quantidade_embalagem: 20,
  }),
  item({
    id: 'guardanapo', tipo: 'suprimento', nome: 'Guardanapo', codigo: 'DESC01', categoria: 'Descartáveis',
    unidade: 'und', fc: null, tipo_embalagem: 'pacote', preco_embalagem: 5, quantidade_embalagem: 50,
  }),
  item({
    id: 'copo', tipo: 'suprimento', nome: 'Copo de papel', codigo: 'DESC02', categoria: 'Descartáveis',
    unidade: 'und', fc: null, preco_embalagem: 10, quantidade_embalagem: 100, ativo: false,
  }),
];

const LIGACOES: LigacaoComFornecedor[] = [
  { id: 'l1', item_id: 'cebola', fornecedor_id: 'f1', preco: null, unidade: null, preferencial: true, atualizado_em: '' },
  { id: 'l2', item_id: 'limao', fornecedor_id: 'f2', preco: null, unidade: null, preferencial: false, atualizado_em: '' },
];

vi.mock('@/itens/dados/store', () => ({
  listarItens: vi.fn(async (tipo: TipoDeItem) => ITENS.filter((i) => i.tipo === tipo)),
  listarLigacoes: vi.fn(async () => LIGACOES),
  salvarItem: vi.fn(), excluirItem: vi.fn(), ligarFornecedor: vi.fn(), desligarFornecedor: vi.fn(),
  tornarPreferencial: vi.fn(),
}));
vi.mock('@/lib/crm-store', () => ({
  getMinhaEmpresa: vi.fn(async () => 'emp1'),
  listarFornecedores: vi.fn(async () => [
    { id: 'f1', nome: 'Ceasa — Box 12' },
    { id: 'f2', nome: 'Hortifruti do Zé' },
  ]),
}));

const { default: ItensCompradosPage } = await import('@/pages/itens/ItensCompradosPage');
const { getPageTitle } = await import('@/lib/page-title');
const ESPERA = { timeout: 8000 };

function abrir(tipo: TipoDeItem = 'alimento') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter><HeaderActionsProvider><ItensCompradosPage tipo={tipo} /></HeaderActionsProvider></MemoryRouter>
    </QueryClientProvider>,
  );
}

const linhaDe = async (nome: string) =>
  (await screen.findByText(nome, {}, ESPERA)).closest('[data-linha]') as HTMLElement;

describe('lista de itens comprados', () => {
  beforeEach(() => {
    estado.isAdmin = false;
    estado.isMember = false;
    estado.canEdit = false;
    localStorage.clear();
    sessionStorage.clear();
  });

  it('os títulos de /itens/alimentos, /itens/bebidas e /itens/suprimentos', () => {
    expect(getPageTitle('/itens/alimentos')).toBe('Alimentos');
    expect(getPageTitle('/itens/bebidas')).toBe('Bebidas');
    expect(getPageTitle('/itens/suprimentos')).toBe('Suprimentos');
  });

  it('separa por categoria, Hortifrúti antes de Laticínios e o nome em ordem dentro do grupo', async () => {
    abrir();
    await linhaDe('Cebola');
    const texto = document.body.textContent ?? '';
    const grupos = screen.getAllByRole('heading', { level: 3 }).map((g) => g.textContent);
    expect(grupos[0]).toMatch(/^Hortifrúti\s*2$/);
    expect(grupos[1]).toMatch(/^Laticínios\s*1$/);
    expect(texto.indexOf('Hortifrúti')).toBeLessThan(texto.indexOf('Laticínios'));
    expect(texto.indexOf('Cebola')).toBeLessThan(texto.indexOf('Limão siciliano'));
    // Nome com o código embaixo, a unidade e o FC.
    const cebola = within(await linhaDe('Cebola'));
    expect(cebola.getByText('HF001')).toBeInTheDocument();
    expect(cebola.getByText('kg')).toBeInTheDocument();
    expect(cebola.getByText('FC 1,10')).toBeInTheDocument();
    // O FC tem no máximo duas casas: 1,256 aparece arredondado.
    expect(within(await linhaDe('Manteiga sem sal')).getByText('FC 1,26')).toBeInTheDocument();
  });

  it('mostra o preço por unidade com o detalhe, "preço de base", "sem preço" e o fornecedor preferido', async () => {
    abrir();
    const cebola = within(await linhaDe('Cebola'));
    expect(cebola.getByText('R$ 6,90/kg')).toBeInTheDocument();
    expect(cebola.getByText('saco de 20 kg')).toBeInTheDocument();
    expect(await cebola.findByText('Ceasa — Box 12', {}, ESPERA)).toBeInTheDocument();

    const limao = within(await linhaDe('Limão siciliano'));
    expect(limao.getByText('R$ 14,50/kg')).toBeInTheDocument();
    expect(limao.getByText('preço de base')).toBeInTheDocument();
    // A ligação do limão não é a preferida: a coluna fica com o traço.
    expect(limao.getByText('—')).toBeInTheDocument();

    const manteiga = within(await linhaDe('Manteiga sem sal'));
    const semPreco = manteiga.getByText('sem preço');
    expect(semPreco).toHaveClass('text-warning');
    expect(manteiga.queryByText(/NaN|Infinity|R\$ 0,00/)).not.toBeInTheDocument();
  });

  it('a busca ignora acento e maiúscula: "limao" deixa só o Limão siciliano', async () => {
    abrir();
    await linhaDe('Cebola');
    fireEvent.change(screen.getByPlaceholderText('Buscar por nome ou código'), { target: { value: 'limao' } });
    await waitFor(() => expect(screen.queryByText('Cebola')).not.toBeInTheDocument(), ESPERA);
    expect(screen.getByText('Limão siciliano')).toBeInTheDocument();
    expect(screen.queryByText('Manteiga sem sal')).not.toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText('Buscar por nome ou código'), { target: { value: 'xyz' } });
    expect(await screen.findByText('Nenhum item encontrado.', {}, ESPERA)).toBeInTheDocument();
  });

  it('a etiqueta "1 sem preço" liga o filtro e deixa só o item sem preço', async () => {
    abrir();
    await linhaDe('Cebola');
    const etiqueta = screen.getByRole('button', { name: '1 sem preço' });
    expect(etiqueta).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(etiqueta);
    await waitFor(() => expect(screen.queryByText('Cebola')).not.toBeInTheDocument(), ESPERA);
    expect(screen.queryByText('Limão siciliano')).not.toBeInTheDocument();
    expect(screen.getByText('Manteiga sem sal')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '1 sem preço' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('clicar numa linha marca a linha e abre o painel do item', async () => {
    abrir();
    const cebola = await linhaDe('Cebola');
    expect(cebola).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(cebola);
    expect(cebola).toHaveAttribute('aria-pressed', 'true');
    expect(cebola).toHaveClass('bg-primary/10');
    // O nome aparece duas vezes: na linha e no título do painel.
    expect(screen.getAllByText('Cebola')).toHaveLength(2);
    expect(screen.getByRole('heading', { level: 2, name: 'Cebola' })).toBeInTheDocument();
    expect(document.querySelectorAll('[data-linha][aria-pressed="true"]')).toHaveLength(1);
  });

  it('o dono do buffet vê "Novo alimento"; o membro só de leitura, não', async () => {
    const { unmount } = abrir();
    await linhaDe('Cebola');
    expect(screen.getAllByRole('button', { name: /Novo alimento/ }).length).toBeGreaterThan(0);
    unmount();

    estado.isMember = true;
    estado.canEdit = false;
    abrir();
    await linhaDe('Cebola');
    expect(screen.queryByRole('button', { name: /Novo alimento/ })).not.toBeInTheDocument();
  });

  it('suprimento não tem a coluna de FC', async () => {
    abrir('suprimento');
    const guardanapo = within(await linhaDe('Guardanapo'));
    expect(guardanapo.getByText('R$ 0,10/und')).toBeInTheDocument();
    expect(screen.queryByText(/^FC\b/)).not.toBeInTheDocument();
    expect(screen.queryByText('sem FC')).not.toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /Novo suprimento/ }).length).toBeGreaterThan(0);
  });

  it('item inativo leva a etiqueta "Inativo", além de ficar apagado', async () => {
    abrir('suprimento');
    const copo = await linhaDe('Copo de papel');
    expect(within(copo).getByText('Inativo')).toBeInTheDocument();
    expect(copo).toHaveClass('opacity-50');
    expect(within(await linhaDe('Guardanapo')).queryByText('Inativo')).not.toBeInTheDocument();
  });

  it('lista vazia: "Nenhum item cadastrado."', async () => {
    abrir('bebida');
    expect(await screen.findByText('Nenhum item cadastrado.', {}, ESPERA)).toBeInTheDocument();
  });

  it('trocar de tipo pela rota não leva a busca junto (cada rota tem a sua key)', async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <HeaderActionsProvider>
          <MemoryRouter initialEntries={['/itens/alimentos']}>
            <Link to="/itens/bebidas">ir para bebidas</Link>
            <Routes>
              <Route path="/itens/alimentos" element={<ItensCompradosPage key="alimento" tipo="alimento" />} />
              <Route path="/itens/bebidas" element={<ItensCompradosPage key="bebida" tipo="bebida" />} />
            </Routes>
          </MemoryRouter>
        </HeaderActionsProvider>
      </QueryClientProvider>,
    );
    await linhaDe('Manteiga sem sal');
    fireEvent.change(screen.getByPlaceholderText('Buscar por nome ou código'), { target: { value: 'manteiga' } });
    expect(screen.getByPlaceholderText('Buscar por nome ou código')).toHaveValue('manteiga');
    fireEvent.click(screen.getByText('ir para bebidas'));
    await waitFor(() => expect(screen.getByPlaceholderText('Buscar por nome ou código')).toHaveValue(''));
  });

  it('o App dá uma key a cada rota de itens, senão o estado de uma sobra na outra', () => {
    const app = readFileSync(join(process.cwd(), 'src/App.tsx'), 'utf8');
    for (const tipo of ['alimento', 'bebida', 'suprimento']) {
      expect(app).toContain(`<ItensCompradosPage key="${tipo}" tipo="${tipo}" />`);
    }
  });
});
