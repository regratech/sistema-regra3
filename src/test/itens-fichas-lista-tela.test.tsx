// As listas de Fichas técnicas e Preparos (26/11/2026): separadas por categoria, com o custo por convidado (prato)
// ou por unidade (preparo), os filtros de busca, categoria e situação, e o "Usado em N fichas" no item comprado.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within, waitFor } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { MemoryRouter, Route, Routes, useParams } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { HeaderActionsProvider } from '@/contexts/HeaderActionsContext';
import type { ComponenteDaFicha, FichaTecnica } from '@/itens/dominio/fichas';
import type { ItemComprado, TipoDeItem } from '@/itens/dominio/itens';

vi.setConfig({ testTimeout: 20_000 });

const estado = vi.hoisted(() => ({ isAdmin: false, isMember: false, canEdit: false, comBiblioteca: false }));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() }));
const m = vi.hoisted(() => ({ excluirItem: vi.fn() }));

vi.mock('sonner', () => ({ toast }));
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
  item({ id: 'arroz', nome: 'Arroz arbóreo', categoria: 'Secos', preco_embalagem: 28.9, fc: 1 }),
  item({ id: 'creme', nome: 'Creme de leite', categoria: 'Laticínios', unidade: 'L', preco_embalagem: 32 }),
  item({ id: 'limao', nome: 'Limão siciliano', categoria: 'Hortifrúti', preco_embalagem: 14.5, fc: 1.35 }),
  item({ id: 'manteiga', nome: 'Manteiga sem sal', categoria: 'Laticínios', preco_embalagem: null }),
  item({ id: 'cenoura', nome: 'Cenoura', categoria: 'Hortifrúti', preco_embalagem: 9.2 }),
];

/** Um item da biblioteca que chega ao buffet: nunca editável por ele. */
const SAL_DA_BIBLIOTECA = item({ id: 'sal', empresa_id: null, nome: 'Sal refinado', preco_embalagem: 2 });

const FICHAS: FichaTecnica[] = [
  ficha({
    // Como na base migrada: rendimento e porção em g (5000 g aparece como "rende 5 kg").
    id: 'risoto', nome: 'Risoto de limão', categoria: 'Risotos',
    rendimento_quantidade: 5000, rendimento_unidade: 'g', porcao_quantidade: 180,
  }),
  ficha({
    id: 'canape', nome: 'Canapé de manteiga', categoria: 'Canapés', estimada: true,
    rendimento_quantidade: 2, rendimento_unidade: 'kg', porcao_quantidade: 0.05,
  }),
  ficha({
    id: 'salada', nome: 'Salada verde', categoria: 'Saladas', estimada: true,
    rendimento_quantidade: 3, rendimento_unidade: 'kg', porcao_quantidade: 0.1,
  }),
  ficha({
    id: 'caldo', tipo: 'preparo', nome: 'Caldo de legumes', categoria: 'Caldos e fundos',
    rendimento_quantidade: 4, rendimento_unidade: 'L',
  }),
  ficha({
    id: 'pure', tipo: 'preparo', nome: 'Purê base', categoria: 'Massas e bases',
    rendimento_quantidade: 4000, rendimento_unidade: 'g',
  }),
];

/** A ficha da biblioteca vista pelo buffet (empresa_id nulo). */
const FICHA_DA_BIBLIOTECA = ficha({
  id: 'bolo', empresa_id: null, nome: 'Bolo de cenoura', categoria: 'Bolos',
  rendimento_quantidade: 2, rendimento_unidade: 'kg', porcao_quantidade: 0.1,
});

const COMPONENTES: ComponenteDaFicha[] = [
  linha('risoto', { item_id: 'arroz', quantidade: 1.2, unidade: 'kg' }),
  linha('risoto', { item_id: 'creme', quantidade: 0.4, unidade: 'L' }),
  linha('risoto', { item_id: 'limao', quantidade: 0.3, unidade: 'kg' }),
  linha('canape', { item_id: 'arroz', quantidade: 0.5, unidade: 'kg' }),
  linha('canape', { item_id: 'manteiga', quantidade: 0.2, unidade: 'kg' }),
  linha('salada', { item_id: 'limao', quantidade: 0.2, unidade: 'kg' }),
  linha('caldo', { item_id: 'cenoura', quantidade: 2, unidade: 'kg' }),
  linha('pure', { item_id: 'cenoura', quantidade: 2000, unidade: 'g' }),
  linha('bolo', { item_id: 'cenoura', quantidade: 0.5, unidade: 'kg' }),
];

vi.mock('@/itens/dados/store', () => ({
  listarItens: vi.fn(async (tipo: TipoDeItem) =>
    [...ITENS, ...(estado.comBiblioteca ? [SAL_DA_BIBLIOTECA] : [])].filter((i) => i.tipo === tipo)),
  listarLigacoes: vi.fn(async () => []),
  salvarItem: vi.fn(), excluirItem: m.excluirItem, ligarFornecedor: vi.fn(), desligarFornecedor: vi.fn(),
  tornarPreferencial: vi.fn(),
}));
vi.mock('@/itens/dados/fichas-store', () => ({
  listarFichas: vi.fn(async () => [...FICHAS, ...(estado.comBiblioteca ? [FICHA_DA_BIBLIOTECA] : [])]),
  listarComponentes: vi.fn(async () => COMPONENTES),
  salvarFicha: vi.fn(), excluirFicha: vi.fn(),
}));
vi.mock('@/lib/crm-store', () => ({
  getMinhaEmpresa: vi.fn(async () => 'emp1'),
  listarFornecedores: vi.fn(async () => []),
}));

const { default: FichasPage } = await import('@/pages/itens/FichasPage');
const { default: ItensCompradosPage } = await import('@/pages/itens/ItensCompradosPage');
const { getPageTitle } = await import('@/lib/page-title');
const ESPERA = { timeout: 8000 };

function FichaAberta() {
  const { id } = useParams();
  return <p>ficha aberta: {id}</p>;
}

function abrir(rota = '/itens/fichas') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <HeaderActionsProvider>
        <MemoryRouter initialEntries={[rota]}>
          <Routes>
            <Route path="/itens/fichas" element={<FichasPage key="prato" tipo="prato" />} />
            <Route path="/itens/preparos" element={<FichasPage key="preparo" tipo="preparo" />} />
            <Route path="/itens/fichas/:id" element={<FichaAberta />} />
            <Route path="/itens/alimentos" element={<ItensCompradosPage key="alimento" tipo="alimento" />} />
          </Routes>
        </MemoryRouter>
      </HeaderActionsProvider>
    </QueryClientProvider>,
  );
}

const linhaDe = async (nome: string) =>
  (await screen.findByText(nome, {}, ESPERA)).closest('[data-linha]') as HTMLElement;

/** Escolhe a opção de um `FiltroDropdown` pelo teclado (o jsdom não tem PointerEvent). */
function escolher(titulo: string, opcao: string) {
  fireEvent.keyDown(screen.getByTitle(titulo), { key: 'Enter' });
  fireEvent.click(screen.getByRole('menuitemcheckbox', { name: opcao }));
}

describe('lista de fichas técnicas e preparos', () => {
  beforeEach(() => {
    estado.isAdmin = false;
    estado.isMember = false;
    estado.canEdit = false;
    estado.comBiblioteca = false;
    m.excluirItem.mockReset();
    toast.error.mockReset();
    toast.success.mockReset();
    localStorage.clear();
    sessionStorage.clear();
  });

  it('os títulos de /itens/fichas e /itens/preparos', () => {
    expect(getPageTitle('/itens/fichas')).toBe('Fichas técnicas');
    expect(getPageTitle('/itens/preparos')).toBe('Preparos');
  });

  it('os grupos em ordem; o risoto mostra "R$ 1,92" por convidado, "rende 5 kg" e "180 g por convidado"', async () => {
    abrir();
    const risoto = within(await linhaDe('Risoto de limão'));
    const grupos = screen.getAllByRole('heading', { level: 3 }).map((g) => g.textContent);
    expect(grupos).toHaveLength(3);
    expect(grupos[0]).toMatch(/^Canapés\s*1$/);
    expect(grupos[1]).toMatch(/^Risotos\s*1$/);
    expect(grupos[2]).toMatch(/^Saladas\s*1$/);
    expect(risoto.getByText('R$ 1,92')).toBeInTheDocument();
    expect(risoto.getByText('rende 5 kg')).toBeInTheDocument();
    expect(risoto.getByText('180 g por convidado')).toBeInTheDocument();
    expect(risoto.queryByText('estimada')).not.toBeInTheDocument();
    // O preparo não entra na lista de pratos.
    expect(screen.queryByText('Caldo de legumes')).not.toBeInTheDocument();
  });

  it('a porção em kg menor que 1 aparece em g: 0,05 kg → "50 g por convidado"', async () => {
    abrir();
    const canape = within(await linhaDe('Canapé de manteiga'));
    expect(canape.getByText('50 g por convidado')).toBeInTheDocument();
    expect(screen.queryByText(/0,05 kg/)).not.toBeInTheDocument();
  });

  it('a ficha com componente sem preço mostra "sem preço" e entra na etiqueta "1 sem preço"', async () => {
    abrir();
    const canape = within(await linhaDe('Canapé de manteiga'));
    expect(canape.getByText('sem preço')).toHaveClass('text-warning');
    expect(canape.getByText('estimada')).toBeInTheDocument();
    expect(canape.queryByText(/NaN|Infinity|R\$ 0,00|R\$/)).not.toBeInTheDocument();
    const etiqueta = screen.getByRole('button', { name: '1 sem preço' });
    fireEvent.click(etiqueta);
    await waitFor(() => expect(screen.queryByText('Risoto de limão')).not.toBeInTheDocument(), ESPERA);
    expect(screen.getByText('Canapé de manteiga')).toBeInTheDocument();
    expect(screen.queryByText('Salada verde')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '1 sem preço' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('busca "risoto" deixa só ele; Situação "Estimada" deixa só as estimadas', async () => {
    abrir();
    await linhaDe('Risoto de limão');
    fireEvent.change(screen.getByPlaceholderText('Buscar ficha'), { target: { value: 'risoto' } });
    await waitFor(() => expect(screen.queryByText('Salada verde')).not.toBeInTheDocument(), ESPERA);
    expect(screen.getByText('Risoto de limão')).toBeInTheDocument();
    expect(screen.queryByText('Canapé de manteiga')).not.toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText('Buscar ficha'), { target: { value: '' } });
    await linhaDe('Salada verde');
    escolher('Filtrar pela situação da ficha', 'Estimada');
    await waitFor(() => expect(screen.queryByText('Risoto de limão')).not.toBeInTheDocument(), ESPERA);
    expect(screen.getByText('Canapé de manteiga')).toBeInTheDocument();
    expect(screen.getByText('Salada verde')).toBeInTheDocument();
  });

  it('em /itens/preparos só aparecem os preparos, com o custo por unidade ("R$ 4,60/L")', async () => {
    estado.isMember = false;
    abrir('/itens/preparos');
    const caldo = within(await linhaDe('Caldo de legumes'));
    expect(caldo.getByText('R$ 4,60/L')).toBeInTheDocument();
    expect(caldo.getByText('rende 4 L')).toBeInTheDocument();
    // Rendimento em g: o custo é por kg (nunca "R$ 0,00/g") e o rendimento sobe para kg.
    const pure = within(await linhaDe('Purê base'));
    expect(pure.getByText('R$ 4,60/kg')).toBeInTheDocument();
    expect(pure.getByText('rende 4 kg')).toBeInTheDocument();
    expect(screen.queryByText(/\/g$|\/ml$|R\$ 0,00/)).not.toBeInTheDocument();
    expect(caldo.queryByText(/por convidado/)).not.toBeInTheDocument();
    expect(screen.queryByText('Risoto de limão')).not.toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /Novo preparo/ }).length).toBeGreaterThan(0);
  });

  it('clicar na linha abre /itens/fichas/:id', async () => {
    abrir();
    fireEvent.click(await linhaDe('Risoto de limão'));
    expect(await screen.findByText('ficha aberta: risoto', {}, ESPERA)).toBeInTheDocument();
  });

  it('o dono do buffet vê "Nova ficha"; o membro sem canEdit, não', async () => {
    const { unmount } = abrir();
    await linhaDe('Risoto de limão');
    expect(screen.getAllByRole('button', { name: /Nova ficha/ }).length).toBeGreaterThan(0);
    unmount();

    estado.isMember = true;
    estado.canEdit = false;
    abrir();
    await linhaDe('Risoto de limão');
    expect(screen.queryByRole('button', { name: /Nova ficha/ })).not.toBeInTheDocument();
  });

  it('página: a ficha da biblioteca vista pelo buffet leva "da Regra 3", sem nada de editar, e abre', async () => {
    estado.comBiblioteca = true;
    abrir();
    const bolo = await linhaDe('Bolo de cenoura');
    expect(within(bolo).getByText('da Regra 3')).toBeInTheDocument();
    expect(within(await linhaDe('Risoto de limão')).queryByText('da Regra 3')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Editar/ })).not.toBeInTheDocument();
    fireEvent.click(bolo);
    expect(await screen.findByText('ficha aberta: bolo', {}, ESPERA)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Editar/ })).not.toBeInTheDocument();
  });

  it('página: o item da biblioteca visto pelo buffet abre o painel sem "Editar"', async () => {
    estado.comBiblioteca = true;
    abrir('/itens/alimentos');
    fireEvent.click(await linhaDe('Sal refinado'));
    expect(await screen.findByText('da Regra 3', {}, ESPERA)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Editar' })).not.toBeInTheDocument();
  });

  it('o painel do item usado em 2 fichas diz "Usado em 2 fichas"; o que não é usado, nada', async () => {
    abrir('/itens/alimentos');
    fireEvent.click(await linhaDe('Limão siciliano'));
    expect(await screen.findByText('Usado em 2 fichas', {}, ESPERA)).toBeInTheDocument();
    fireEvent.click(await linhaDe('Creme de leite'));
    expect(await screen.findByText('Usado em 1 ficha', {}, ESPERA)).toBeInTheDocument();
    expect(screen.queryByText('Usado em 2 fichas')).not.toBeInTheDocument();
  });

  it('excluir o item usado em 2 fichas: o banco recusa (23503) e o toast diz em quantas, sem a mensagem crua', async () => {
    m.excluirItem.mockRejectedValue({
      code: '23503', message: 'update or delete on table "cad_item" violates foreign key constraint',
    });
    abrir('/itens/alimentos');
    fireEvent.click(await linhaDe('Limão siciliano'));
    await screen.findByText('Usado em 2 fichas', {}, ESPERA);
    fireEvent.click(await screen.findByRole('button', { name: 'Editar' }, ESPERA));
    await screen.findByRole('dialog', { name: /^Editar alimento/ }, ESPERA);
    fireEvent.click(screen.getByRole('button', { name: 'Excluir' }));
    const confirma = await screen.findByRole('dialog', { name: 'Excluir "Limão siciliano"?' }, ESPERA);
    fireEvent.click(within(confirma).getByRole('button', { name: 'Excluir' }));
    await waitFor(() => expect(toast.error).toHaveBeenCalled(), ESPERA);
    expect(toast.error).toHaveBeenCalledWith('Este item está em 2 fichas. Tire ele das fichas antes de excluir.');
    expect(JSON.stringify(toast.error.mock.calls)).not.toContain('foreign key');
    expect(toast.success).not.toHaveBeenCalled();
    // Tentar de novo não adianta: a confirmação fecha.
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Excluir "Limão siciliano"?' })).not.toBeInTheDocument(), ESPERA);
  });

  it('o App dá uma key a cada rota das fichas e elas ficam fora do menu', () => {
    const app = readFileSync(join(process.cwd(), 'src/App.tsx'), 'utf8');
    expect(app).toContain('<FichasPage key="prato" tipo="prato" />');
    expect(app).toContain('<FichasPage key="preparo" tipo="preparo" />');
    expect(app).toMatch(/path="\/itens\/fichas" element={<ProtectedRoute feature="produtos">/);
    expect(app).toMatch(/path="\/itens\/preparos" element={<ProtectedRoute feature="produtos">/);
    const menu = readFileSync(join(process.cwd(), 'src/lib/menu.ts'), 'utf8');
    expect(menu).toMatch(/href: '\/itens\/fichas',\s+icon: \w+,\s+feature: 'produtos', ligadaDePadrao: false/);
    expect(menu).toMatch(/href: '\/itens\/preparos',\s+icon: \w+,\s+feature: 'produtos', ligadaDePadrao: false/);
  });
});
