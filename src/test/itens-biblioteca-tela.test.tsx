// A Biblioteca da Regra 3 para o buffet (30/11/2026): as listas da biblioteca, só leitura, com o filtro por tipo
// no endereço (`?tipo=…`), a marca "Já está no seu cadastro", a seleção de vários, "Selecionar todos" respeitando
// a busca, "Copiar N", a confirmação do que vem junto com a ficha e os avisos depois de copiar. O admin vê só o
// recado de que a biblioteca é o cadastro dele, e a rota fica fora do menu.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, within, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { HeaderActionsProvider } from '@/contexts/HeaderActionsContext';
import { getPageTitle } from '@/lib/page-title';
import type { ItemDeAcervo } from '@/itens/dominio/acervo';
import type { ComponenteDaFicha, FichaTecnica } from '@/itens/dominio/fichas';
import type { ItemComprado, TipoDeItem } from '@/itens/dominio/itens';

vi.setConfig({ testTimeout: 30_000 });

const estado = vi.hoisted(() => ({
  isAdmin: false, isMember: false, canEdit: false,
  /** Segura as listas do próprio buffet (para ver a tela antes de saber o que ele já tem). */
  soltarBuffet: null as null | (() => void),
}));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() }));
const m = vi.hoisted(() => ({ copiar: vi.fn(), listarItens: vi.fn() }));

vi.mock('sonner', () => ({ toast }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: {}, cal: () => ({}), db: () => ({}) }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));
vi.mock('@/hooks/use-is-admin', () => ({ useIsAdmin: () => ({ isAdmin: estado.isAdmin, loading: false }) }));
vi.mock('@/hooks/use-membership', () => ({
  useMembership: () => ({ isMember: estado.isMember, canEdit: estado.canEdit, loading: false }),
}));
vi.mock('@/lib/produtos-store', () => ({ getMinhaEmpresaProdutos: vi.fn(async () => 'emp1') }));
vi.mock('@/lib/crm-store', () => ({ getMinhaEmpresa: vi.fn(async () => 'emp1'), listarFornecedores: vi.fn(async () => []) }));

const DATA = '2026-11-30T12:00:00Z';

const item = (p: Partial<ItemComprado>): ItemComprado => ({
  id: 'x', empresa_id: null, tipo: 'alimento', codigo: null, nome: 'x', categoria: 'Grãos', subcategoria: null,
  unidade: 'kg', fc: 1, tipo_embalagem: null, preco_embalagem: 10, quantidade_embalagem: 1,
  preco_base_fonte: 'Regra 3', preco_base_data: '2026-11-30', marca: null, codigo_barras: null, observacoes: null,
  ativo: true, versao: 1, origem_id: null, origem_versao: null, criado_em: DATA, atualizado_em: DATA, ...p,
});

const ficha = (p: Partial<FichaTecnica>): FichaTecnica => ({
  id: 'f', empresa_id: null, tipo: 'prato', nome: 'Ficha', categoria: 'Risotos', descricao: null,
  rendimento_quantidade: 2, rendimento_unidade: 'kg', porcao_quantidade: 0.2, fator_correcao: 1, passos: [],
  observacoes: null, estimada: false, ativo: true, custo_informado: null, versao: 1, origem_id: null, origem_versao: null,
  criado_em: DATA, atualizado_em: DATA, ...p,
});

let seq = 0;
const linha = (ficha_id: string, p: Partial<ComponenteDaFicha>): ComponenteDaFicha => ({
  id: `c${++seq}`, ficha_id, ordem: seq, item_id: null, preparo_id: null, quantidade: 1, unidade: 'kg', ...p,
});

const material = (p: Partial<ItemDeAcervo>): ItemDeAcervo => ({
  id: 'a', empresa_id: null, nome: 'Material', subcategoria: 'Pratos', preco_compra: 20, fator_locacao_pct: 12,
  cor: null, material: null, medidas: null, diametro_cm: null, volume_l: null, quantidade: null, foto_caminho: null,
  preco_base_fonte: 'Regra 3', preco_base_data: '2026-11-30', observacoes: null, ativo: true,
  versao: 1, origem_id: null, origem_versao: null, criado_em: DATA, atualizado_em: DATA, ...p,
});

// ── A biblioteca da Regra 3 ───────────────────────────────────────────────────
const BIBLIOTECA: ItemComprado[] = [
  item({ id: 'b-arroz', nome: 'Arroz agulhinha' }),
  item({ id: 'b-feijao', nome: 'Feijão carioca' }),
  item({ id: 'b-leite', nome: 'Leite integral', categoria: 'Laticínios', unidade: 'L' }),
  item({ id: 'b-cebola', nome: 'Cebola', categoria: 'Hortifruti' }),
  item({ id: 'b-sal', nome: 'Sal refinado', categoria: 'Temperos' }),
  item({ id: 'b-suco', tipo: 'bebida', nome: 'Suco de uva', categoria: 'Sucos', unidade: 'L' }),
  // A Regra 3 aposentou: não aparece para o buffet.
  item({ id: 'b-banha', nome: 'Banha de porco', categoria: 'Gorduras', ativo: false }),
];
const FICHAS_DA_BIBLIOTECA: FichaTecnica[] = [
  ficha({ id: 'b-risoto', nome: 'Risoto de limão' }),
  ficha({ id: 'b-caldo', tipo: 'preparo', nome: 'Caldo de legumes', categoria: 'Caldos' }),
  ficha({ id: 'b-pudim', nome: 'Pudim antigo', categoria: 'Doces', ativo: false }),
];
const COMPONENTES_DA_BIBLIOTECA: ComponenteDaFicha[] = [
  linha('b-risoto', { item_id: 'b-arroz', quantidade: 1.2 }), // o buffet já tem: não conta
  linha('b-risoto', { item_id: 'b-leite', quantidade: 0.5, unidade: 'L' }),
  linha('b-risoto', { preparo_id: 'b-caldo', quantidade: 0.5 }),
  linha('b-caldo', { item_id: 'b-cebola', quantidade: 0.3 }),
];
const ACERVO_DA_BIBLIOTECA: ItemDeAcervo[] = [
  material({ id: 'b-prato', nome: 'Prato raso branco', foto_caminho: 'regra3/prato.jpg' }),
  material({ id: 'b-taca', nome: 'Taça de vinho', subcategoria: 'Copos e taças' }),
  material({ id: 'b-bandeja', nome: 'Bandeja velha', subcategoria: 'Bandejas', ativo: false }),
];

// ── O que o buffet já tem ────────────────────────────────────────────────────
const DO_BUFFET: ItemComprado[] = [
  item({ id: 'arroz', empresa_id: 'emp1', nome: 'Arroz agulhinha', origem_id: 'b-arroz', origem_versao: 1 }),
  item({ id: 'macarrao', empresa_id: 'emp1', nome: 'Macarrão' }),
];

const segurar = <T,>(valor: T): Promise<T> => {
  if (!estado.soltarBuffet) return Promise.resolve(valor);
  return new Promise<T>((resolve) => {
    const antes = estado.soltarBuffet!;
    estado.soltarBuffet = () => { antes(); resolve(valor); };
  });
};

vi.mock('@/itens/dados/store', () => ({
  listarItens: m.listarItens,
  listarLigacoes: vi.fn(async () => []),
  salvarItem: vi.fn(), excluirItem: vi.fn(), ligarFornecedor: vi.fn(), desligarFornecedor: vi.fn(), tornarPreferencial: vi.fn(),
}));
vi.mock('@/itens/dados/fichas-store', async (original) => ({
  ...(await original<typeof import('@/itens/dados/fichas-store')>()),
  listarFichas: vi.fn(async (empresaId: string | null) => (empresaId ? segurar([]) : FICHAS_DA_BIBLIOTECA)),
  listarComponentes: vi.fn(async (empresaId: string | null) => (empresaId ? [] : COMPONENTES_DA_BIBLIOTECA)),
}));
vi.mock('@/itens/dados/acervo-store', async (original) => ({
  ...(await original<typeof import('@/itens/dados/acervo-store')>()),
  listarAcervo: vi.fn(async (empresaId: string | null) => (empresaId ? segurar([]) : ACERVO_DA_BIBLIOTECA)),
  urlsDasFotos: vi.fn(async (caminhos: string[]) => new Map(caminhos.map((c) => [c, `https://fotos.test/${c}`]))),
}));
vi.mock('@/itens/dados/biblioteca-store', async (original) => ({
  ...(await original<typeof import('@/itens/dados/biblioteca-store')>()),
  copiarDaBiblioteca: m.copiar,
}));

const { default: BibliotecaPage } = await import('@/pages/itens/BibliotecaPage');
const ESPERA = { timeout: 15_000 };

function Endereco() {
  const { search } = useLocation();
  return <output data-testid="endereco">{search}</output>;
}

function abrir(rota = '/itens/biblioteca') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[rota]}>
        <HeaderActionsProvider>
          <Routes>
            <Route path="/itens/biblioteca" element={<><BibliotecaPage /><Endereco /></>} />
          </Routes>
        </HeaderActionsProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const linhaDe = async (nome: string) =>
  (await screen.findByText(nome, { selector: '[data-linha] span' }, ESPERA)).closest('[data-linha]') as HTMLElement;

const caixa = (nome: string) => screen.queryByRole('checkbox', { name: `Selecionar ${nome}` });
const marcar = async (nome: string) => {
  await linhaDe(nome);
  fireEvent.click(caixa(nome)!);
};

function escolher(titulo: string, opcao: string) {
  fireEvent.keyDown(screen.getByTitle(titulo), { key: 'Enter' });
  fireEvent.click(screen.getByRole('menuitemcheckbox', { name: opcao }));
}

function telaDeComputador(largo: boolean) {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    configurable: true,
    value: (query: string) => ({
      matches: largo && query.includes('min-width: 1024px'),
      media: query, onchange: null,
      addListener: () => {}, removeListener: () => {}, addEventListener: () => {}, removeEventListener: () => {},
      dispatchEvent: () => false,
    }),
  });
}

beforeEach(() => {
  estado.isAdmin = false;
  estado.isMember = false;
  estado.canEdit = false;
  estado.soltarBuffet = null;
  Object.values(toast).forEach((f) => f.mockReset());
  m.copiar.mockReset();
  m.copiar.mockResolvedValue({ copiados: 2, ja_tinha: 0, junto: 0, fotosQueFalharam: 0 });
  m.listarItens.mockReset();
  m.listarItens.mockImplementation(async (tipo: TipoDeItem, empresaId: string | null) => (empresaId
    ? segurar(DO_BUFFET.filter((i) => i.tipo === tipo))
    : BIBLIOTECA.filter((i) => i.tipo === tipo)));
  telaDeComputador(true);
});
afterEach(() => telaDeComputador(false));

describe('a rota', () => {
  it('o título, a rota com permissão de Produtos e fora do menu (a Biblioteca não é aba)', () => {
    expect(getPageTitle('/itens/biblioteca')).toBe('Biblioteca da Regra 3');
    const app = readFileSync(join(process.cwd(), 'src/App.tsx'), 'utf8');
    expect(app).toContain('<Route path="/itens/biblioteca" element={<ProtectedRoute feature="produtos"><BibliotecaPage /></ProtectedRoute>} />');
    const menu = readFileSync(join(process.cwd(), 'src/lib/menu.ts'), 'utf8');
    expect(menu).not.toContain('/itens/biblioteca');
  });
});

describe('o tipo, a busca e os filtros', () => {
  it('sem tipo abre os alimentos', async () => {
    abrir();
    await linhaDe('Feijão carioca');
    expect(screen.queryByText('Suco de uva')).toBeNull();
    expect(screen.getByRole('link', { name: 'Voltar para o cadastro de itens' })).toHaveAttribute('href', '/itens');
  });

  it('?tipo=bebida abre as bebidas', async () => {
    abrir('/itens/biblioteca?tipo=bebida');
    await linhaDe('Suco de uva');
    expect(screen.queryByText('Feijão carioca')).toBeNull();
  });

  it('trocar o tipo troca a lista e o endereço', async () => {
    abrir();
    await linhaDe('Feijão carioca');
    escolher('Escolher o tipo', 'Acervo');
    await linhaDe('Prato raso branco');
    expect(screen.queryByText('Feijão carioca')).toBeNull();
    expect(screen.getByTestId('endereco').textContent).toBe('?tipo=acervo');
  });

  it('a busca e a categoria filtram como nas listas', async () => {
    abrir();
    await linhaDe('Feijão carioca');
    fireEvent.change(screen.getByPlaceholderText('Buscar por nome ou código'), { target: { value: 'feij' } });
    await waitFor(() => expect(screen.queryByText('Leite integral')).toBeNull(), ESPERA);
    expect(screen.getByText('Feijão carioca')).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText('Buscar por nome ou código'), { target: { value: '' } });
    escolher('Filtrar por categoria', 'Laticínios');
    await waitFor(() => expect(screen.queryByText('Feijão carioca')).toBeNull(), ESPERA);
    expect(screen.getByText('Leite integral')).toBeInTheDocument();
  });

  it('a linha abre o painel do item, só leitura', async () => {
    abrir();
    fireEvent.click(await linhaDe('Feijão carioca'));
    await screen.findByRole('heading', { name: 'Feijão carioca' }, ESPERA);
    expect(screen.queryByRole('button', { name: 'Editar' })).toBeNull();
  });

  it('a ficha abre no lugar da lista, com o caminho de volta', async () => {
    abrir('/itens/biblioteca?tipo=prato');
    fireEvent.click(await linhaDe('Risoto de limão'));
    await screen.findByRole('heading', { name: 'Risoto de limão' }, ESPERA);
    expect(screen.queryByRole('button', { name: /Editar ficha/ })).toBeNull();
    expect(screen.getByRole('link', { name: 'Caldo de legumes' })).toHaveAttribute(
      'href', '/itens/biblioteca?tipo=preparo&ficha=b-caldo',
    );
    fireEvent.click(screen.getByRole('link', { name: /Fichas/ }));
    await linhaDe('Risoto de limão');
  });
});

describe('o que o buffet já tem', () => {
  it('"Já está no seu cadastro" e sem a caixa de seleção', async () => {
    abrir();
    const arroz = await linhaDe('Arroz agulhinha');
    expect(within(arroz).getByText('Já está no seu cadastro')).toBeInTheDocument();
    expect(caixa('Arroz agulhinha')).toBeNull();
    expect(caixa('Feijão carioca')).not.toBeNull();
  });

  it('antes de saber o que o buffet tem, nada de seleção nem "Copiar"', async () => {
    estado.soltarBuffet = () => {};
    abrir();
    // A biblioteca chegou, mas as listas do buffet não: a tela segue carregando.
    await waitFor(() => expect(m.listarItens).toHaveBeenCalledWith('alimento', null), ESPERA);
    await waitFor(() => expect(m.listarItens).toHaveBeenCalledWith('alimento', 'emp1'), ESPERA);
    await new Promise((r) => setTimeout(r, 100)); // a biblioteca já respondeu
    expect(screen.queryByText('Feijão carioca')).toBeNull();
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(screen.queryByRole('button', { name: /^Copiar/ })).toBeNull();

    const soltar = estado.soltarBuffet!;
    estado.soltarBuffet = null; // o que vier depois (a releitura) não fica preso
    soltar();
    await linhaDe('Feijão carioca');
    expect(caixa('Arroz agulhinha')).toBeNull();
    expect(caixa('Feijão carioca')).not.toBeNull();
  });
});

describe('selecionar e copiar', () => {
  it('selecionar 2 e "Copiar 2" copia os dois e limpa a seleção', async () => {
    abrir();
    await marcar('Feijão carioca');
    await marcar('Leite integral');
    fireEvent.click(screen.getByRole('button', { name: 'Copiar 2' }));
    await waitFor(() => expect(m.copiar).toHaveBeenCalledWith('emp1', {
      itens: ['b-feijao', 'b-leite'], fichas: [], acervo: [],
    }), ESPERA);
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Copiados: 2'), ESPERA);
    await waitFor(() => expect(caixa('Feijão carioca')).toHaveAttribute('aria-checked', 'false'), ESPERA);
    expect(screen.getByRole('button', { name: 'Copiar' })).toBeDisabled();
  });

  it('"Selecionar todos" pega só o que dá para copiar e respeita a busca', async () => {
    abrir();
    await linhaDe('Feijão carioca');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Selecionar todos' }));
    // Arroz já está no cadastro: ficam feijão, leite, cebola e sal.
    expect(screen.getByRole('button', { name: 'Copiar 4' })).toBeEnabled();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Selecionar todos' }));
    expect(screen.getByRole('button', { name: 'Copiar' })).toBeDisabled();

    fireEvent.change(screen.getByPlaceholderText('Buscar por nome ou código'), { target: { value: 'leite' } });
    await waitFor(() => expect(screen.queryByText('Feijão carioca')).toBeNull(), ESPERA);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Selecionar todos' }));
    fireEvent.click(screen.getByRole('button', { name: 'Copiar 1' }));
    await waitFor(() => expect(m.copiar).toHaveBeenCalledWith('emp1', { itens: ['b-leite'], fichas: [], acervo: [] }), ESPERA);
  });

  it('a ficha pergunta antes o que vem junto, contando só o que o buffet não tem', async () => {
    m.copiar.mockResolvedValue({ copiados: 3, ja_tinha: 0, junto: 2, fotosQueFalharam: 0 });
    abrir('/itens/biblioteca?tipo=prato');
    await marcar('Risoto de limão');
    fireEvent.click(screen.getByRole('button', { name: 'Copiar 1' }));
    const pergunta = await screen.findByRole('dialog', {}, ESPERA);
    // Arroz o buffet já tem; vêm leite e cebola (a cebola, do caldo) e o caldo.
    expect(within(pergunta).getByText(/e mais 2 itens e 1 preparo que ela usa/)).toBeInTheDocument();
    expect(m.copiar).not.toHaveBeenCalled();

    fireEvent.click(within(pergunta).getByRole('button', { name: 'Copiar' }));
    await waitFor(() => expect(m.copiar).toHaveBeenCalledWith('emp1', { itens: [], fichas: ['b-risoto'], acervo: [] }), ESPERA);
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Copiados: 3 (2 que vieram junto)'), ESPERA);
  });

  it('foto que não veio vira aviso', async () => {
    m.copiar.mockResolvedValue({ copiados: 2, ja_tinha: 0, junto: 0, fotosQueFalharam: 2 });
    abrir('/itens/biblioteca?tipo=acervo');
    await marcar('Prato raso branco');
    await marcar('Taça de vinho');
    fireEvent.click(screen.getByRole('button', { name: 'Copiar 2' }));
    await waitFor(() => expect(m.copiar).toHaveBeenCalledWith('emp1', {
      itens: [], fichas: [], acervo: ['b-prato', 'b-taca'],
    }), ESPERA);
    await waitFor(() => expect(toast.warning).toHaveBeenCalledWith('2 fotos não vieram; dá para enviar pelo material.'), ESPERA);
  });

  it('o erro do banco vira aviso de erro, e a seleção fica', async () => {
    m.copiar.mockRejectedValue(new Error('Só um buffet copia da biblioteca.'));
    abrir();
    await marcar('Feijão carioca');
    fireEvent.click(screen.getByRole('button', { name: 'Copiar 1' }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(
      'Não foi possível copiar', { description: 'Só um buffet copia da biblioteca.' },
    ), ESPERA);
    expect(caixa('Feijão carioca')).toHaveAttribute('aria-checked', 'true');
  });
});

describe('a faixa dos escolhidos', () => {
  const faixa = () => screen.getByRole('region', { name: 'Escolhidos para copiar' });

  it('fica à vista com o tipo vazio, por tipo, e "Limpar" solta tudo', async () => {
    abrir();
    await marcar('Feijão carioca');
    await marcar('Leite integral');
    escolher('Escolher o tipo', 'Fichas');
    await marcar('Risoto de limão');
    escolher('Escolher o tipo', 'Suprimentos'); // a biblioteca não tem suprimentos
    await screen.findByText('A biblioteca ainda não tem nada aqui.', {}, ESPERA);
    expect(within(faixa()).getByText('2 alimentos, 1 ficha')).toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: 'Selecionar todos' })).toBeNull();

    fireEvent.click(within(faixa()).getByRole('button', { name: 'Limpar' }));
    expect(screen.queryByRole('region', { name: 'Escolhidos para copiar' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Copiar' })).toBeDisabled();
  });

  it('fica à vista com a ficha aberta', async () => {
    abrir('/itens/biblioteca?tipo=prato');
    await marcar('Risoto de limão');
    fireEvent.click(await linhaDe('Risoto de limão'));
    await screen.findByRole('heading', { name: 'Risoto de limão' }, ESPERA);
    expect(within(faixa()).getByText('1 ficha')).toBeInTheDocument();
    expect(within(faixa()).getByRole('button', { name: 'Limpar' })).toBeInTheDocument();
  });
});

describe('copiar o que está aberto', () => {
  it('o item aberto tem "Copiar", que copia só ele e não mexe na seleção', async () => {
    abrir();
    await marcar('Leite integral');
    fireEvent.click(await linhaDe('Feijão carioca'));
    fireEvent.click(await screen.findByRole('button', { name: 'Copiar Feijão carioca' }, ESPERA));
    await waitFor(() => expect(m.copiar).toHaveBeenCalledWith('emp1', { itens: ['b-feijao'], fichas: [], acervo: [] }), ESPERA);
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Copiados: 2'), ESPERA);
    expect(caixa('Leite integral')).toHaveAttribute('aria-checked', 'true');
  });

  it('o que o buffet já tem mostra a marca no painel, sem "Copiar"', async () => {
    abrir();
    fireEvent.click(await linhaDe('Arroz agulhinha'));
    const titulo = await screen.findByRole('heading', { name: 'Arroz agulhinha' }, ESPERA);
    const painel = titulo.closest('.relative') as HTMLElement;
    expect(within(painel).getByText('Já está no seu cadastro')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Copiar Arroz agulhinha' })).toBeNull();
  });

  it('o material aberto tem "Copiar"', async () => {
    abrir('/itens/biblioteca?tipo=acervo');
    fireEvent.click(await linhaDe('Taça de vinho'));
    fireEvent.click(await screen.findByRole('button', { name: 'Copiar Taça de vinho' }, ESPERA));
    await waitFor(() => expect(m.copiar).toHaveBeenCalledWith('emp1', { itens: [], fichas: [], acervo: ['b-taca'] }), ESPERA);
  });

  it('a ficha aberta pergunta o que vem junto antes de copiar', async () => {
    m.copiar.mockResolvedValue({ copiados: 3, ja_tinha: 0, junto: 2, fotosQueFalharam: 0 });
    abrir('/itens/biblioteca?tipo=prato&ficha=b-risoto');
    fireEvent.click(await screen.findByRole('button', { name: 'Copiar Risoto de limão' }, ESPERA));
    const pergunta = await screen.findByRole('dialog', {}, ESPERA);
    expect(within(pergunta).getByText(/"Risoto de limão" e mais 2 itens e 1 preparo que ela usa/)).toBeInTheDocument();
    fireEvent.click(within(pergunta).getByRole('button', { name: 'Copiar' }));
    await waitFor(() => expect(m.copiar).toHaveBeenCalledWith('emp1', { itens: [], fichas: ['b-risoto'], acervo: [] }), ESPERA);
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Copiados: 3 (2 que vieram junto)'), ESPERA);
  });

  it('o que veio junto com a ficha sai da seleção (o buffet já tem)', async () => {
    const leite = item({ id: 'leite', empresa_id: 'emp1', nome: 'Leite integral', origem_id: 'b-leite', origem_versao: 1 });
    // O banco copiou a ficha e, junto, o leite que estava escolhido.
    m.copiar.mockImplementation(async () => {
      DO_BUFFET.push(leite);
      return { copiados: 3, ja_tinha: 0, junto: 2, fotosQueFalharam: 0 };
    });
    try {
      abrir();
      await marcar('Leite integral');
      escolher('Escolher o tipo', 'Fichas');
      fireEvent.click(await linhaDe('Risoto de limão'));
      fireEvent.click(await screen.findByRole('button', { name: 'Copiar Risoto de limão' }, ESPERA));
      fireEvent.click(within(await screen.findByRole('dialog', {}, ESPERA)).getByRole('button', { name: 'Copiar' }));
      await waitFor(() => expect(m.copiar).toHaveBeenCalledWith('emp1', { itens: [], fichas: ['b-risoto'], acervo: [] }), ESPERA);
      await waitFor(() => expect(screen.getByRole('button', { name: 'Copiar' })).toBeDisabled(), ESPERA);
      expect(screen.queryByRole('region', { name: 'Escolhidos para copiar' })).toBeNull();
    } finally {
      DO_BUFFET.splice(DO_BUFFET.indexOf(leite), 1);
    }
  });
});

describe('o que a Regra 3 aposentou', () => {
  it('item, ficha e material inativos não aparecem nem entram no "Selecionar todos"', async () => {
    abrir();
    await linhaDe('Feijão carioca');
    expect(screen.queryByText('Banha de porco')).toBeNull();
    expect(screen.queryByRole('heading', { name: /Gorduras/ })).toBeNull();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Selecionar todos' }));
    expect(screen.getByRole('button', { name: 'Copiar 4' })).toBeEnabled();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Selecionar todos' }));

    escolher('Escolher o tipo', 'Fichas');
    await linhaDe('Risoto de limão');
    expect(screen.queryByText('Pudim antigo')).toBeNull();

    escolher('Escolher o tipo', 'Acervo');
    await linhaDe('Taça de vinho');
    expect(screen.queryByText('Bandeja velha')).toBeNull();
  });

  it('a categoria só dos inativos não vira opção do filtro', async () => {
    abrir();
    await linhaDe('Feijão carioca');
    fireEvent.keyDown(screen.getByTitle('Filtrar por categoria'), { key: 'Enter' });
    expect(screen.queryByRole('menuitemcheckbox', { name: 'Gorduras' })).toBeNull();
    expect(screen.getByRole('menuitemcheckbox', { name: 'Laticínios' })).toBeInTheDocument();
  });
});

describe('quem não copia', () => {
  it('o membro só de leitura vê a biblioteca e as marcas, sem seleção nem "Copiar"', async () => {
    estado.isMember = true;
    abrir();
    const arroz = await linhaDe('Arroz agulhinha');
    expect(within(arroz).getByText('Já está no seu cadastro')).toBeInTheDocument();
    fireEvent.click(await linhaDe('Feijão carioca'));
    await screen.findByRole('heading', { name: 'Feijão carioca' }, ESPERA);
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(screen.queryByRole('button', { name: /^Copiar/ })).toBeNull();
  });

  it('o admin vê que a biblioteca é o cadastro dele, com os caminhos, e nada é lido', async () => {
    estado.isAdmin = true;
    abrir();
    await screen.findByText('A biblioteca é o seu cadastro.', {}, ESPERA);
    expect(screen.getByRole('link', { name: 'Alimentos' })).toHaveAttribute('href', '/itens/alimentos');
    expect(screen.getByRole('link', { name: 'Acervo' })).toHaveAttribute('href', '/itens/acervo');
    expect(screen.getByRole('link', { name: 'Fichas técnicas' })).toHaveAttribute('href', '/itens/fichas');
    expect(screen.queryByRole('button', { name: /^Copiar/ })).toBeNull();
    expect(m.listarItens).not.toHaveBeenCalled();
  });
});
