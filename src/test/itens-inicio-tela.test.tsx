// A tela Início do cadastro de itens (30/11/2026): o aviso "A Regra 3 atualizou N itens que você copiou", os cartões
// por tipo com a contagem e as pendências, o "Copiar da biblioteca →" nos vazios e o cartão da Biblioteca. Fora do menu.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { HeaderActionsProvider } from '@/contexts/HeaderActionsContext';
import { getPageTitle } from '@/lib/page-title';
import type { ItemDeAcervo } from '@/itens/dominio/acervo';
import type { FichaTecnica } from '@/itens/dominio/fichas';
import type { ItemComprado, TipoDeItem } from '@/itens/dominio/itens';

vi.setConfig({ testTimeout: 30_000 });

const estado = vi.hoisted(() => ({
  isAdmin: false, isMember: false, canEdit: false,
  /** A biblioteca da Regra 3 não vem (erro). */
  bibliotecaFalha: false,
  /** Segura a biblioteca da Regra 3 até soltar. */
  soltarBiblioteca: null as null | (() => void),
}));

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() } }));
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
const material = (p: Partial<ItemDeAcervo>): ItemDeAcervo => ({
  id: 'a', empresa_id: null, nome: 'Material', subcategoria: 'Pratos', preco_compra: 20, fator_locacao_pct: 12,
  cor: null, material: null, medidas: null, diametro_cm: null, volume_l: null, quantidade: null, foto_caminho: null,
  preco_base_fonte: 'Regra 3', preco_base_data: '2026-11-30', observacoes: null, ativo: true,
  versao: 1, origem_id: null, origem_versao: null, criado_em: DATA, atualizado_em: DATA, ...p,
});

// A biblioteca da Regra 3: três registros já na versão 2.
const BIBLIOTECA = {
  itens: [
    item({ id: 'b-arroz', nome: 'Arroz', marca: 'Tio João', versao: 2 }),
    item({ id: 'b-feijao', nome: 'Feijão' }),
    item({ id: 'b-suco', tipo: 'bebida', nome: 'Suco' }),
  ],
  fichas: [ficha({ id: 'b-risoto', versao: 2 }), ficha({ id: 'b-caldo', tipo: 'preparo' })],
  acervo: [material({ id: 'b-prato', versao: 2 }), material({ id: 'b-taca' })],
};

// O buffet: 3 atualizados (arroz, risoto, prato), 1 alimento sem preço, 1 inativo (não conta), 2 preparos estimados.
const BUFFET = {
  itens: [
    item({ id: 'arroz', empresa_id: 'emp1', nome: 'Arroz', origem_id: 'b-arroz', origem_versao: 1 }),
    item({ id: 'feijao', empresa_id: 'emp1', nome: 'Feijão', origem_id: 'b-feijao', origem_versao: 1 }),
    item({ id: 'macarrao', empresa_id: 'emp1', nome: 'Macarrão', preco_embalagem: null, preco_base_fonte: null }),
    item({ id: 'velho', empresa_id: 'emp1', nome: 'Velho', ativo: false }),
  ],
  fichas: [
    ficha({ id: 'risoto', empresa_id: 'emp1', nome: 'Risoto', origem_id: 'b-risoto', origem_versao: 1 }),
    ficha({ id: 'lasanha', empresa_id: 'emp1', nome: 'Lasanha' }),
    ficha({ id: 'p1', empresa_id: 'emp1', tipo: 'preparo', estimada: true }),
    ficha({ id: 'p2', empresa_id: 'emp1', tipo: 'preparo', estimada: true }),
  ],
  acervo: [
    material({ id: 'prato', empresa_id: 'emp1', nome: 'Prato raso', origem_id: 'b-prato', origem_versao: 1 }),
    material({ id: 'jarra', empresa_id: 'emp1', nome: 'Jarra', preco_compra: null }),
  ],
};

vi.mock('@/itens/dados/store', () => ({
  listarItens: vi.fn(async (tipo: TipoDeItem, empresaId: string | null) =>
    (empresaId ? BUFFET : BIBLIOTECA).itens.filter((i) => i.tipo === tipo)),
  listarLigacoes: vi.fn(async () => []),
  salvarItem: vi.fn(), excluirItem: vi.fn(), ligarFornecedor: vi.fn(), desligarFornecedor: vi.fn(), tornarPreferencial: vi.fn(),
}));
vi.mock('@/itens/dados/fichas-store', async (original) => ({
  ...(await original<typeof import('@/itens/dados/fichas-store')>()),
  listarFichas: vi.fn(async (empresaId: string | null) => {
    if (empresaId) return BUFFET.fichas;
    if (estado.bibliotecaFalha) throw new Error('sem rede');
    if (estado.soltarBiblioteca) await new Promise<void>((resolve) => { estado.soltarBiblioteca = resolve; });
    return BIBLIOTECA.fichas;
  }),
  listarComponentes: vi.fn(async () => []),
}));
vi.mock('@/itens/dados/acervo-store', async (original) => ({
  ...(await original<typeof import('@/itens/dados/acervo-store')>()),
  listarAcervo: vi.fn(async (empresaId: string | null) => (empresaId ? BUFFET : BIBLIOTECA).acervo),
  urlsDasFotos: vi.fn(async () => new Map()),
}));

const { default: InicioDosItensPage } = await import('@/pages/itens/InicioDosItensPage');
const { default: ItensCompradosPage } = await import('@/pages/itens/ItensCompradosPage');
const { default: FichasPage } = await import('@/pages/itens/FichasPage');
const { default: AcervoPage } = await import('@/pages/itens/AcervoPage');
const ESPERA = { timeout: 15_000 };

function Endereco() {
  const { pathname, search } = useLocation();
  return <output data-testid="endereco">{pathname + search}</output>;
}

function abrir(rota = '/itens') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[rota]}>
        <HeaderActionsProvider>
          <Routes>
            <Route path="/itens" element={<><InicioDosItensPage /><Endereco /></>} />
            <Route path="/itens/alimentos" element={<ItensCompradosPage tipo="alimento" />} />
            <Route path="/itens/fichas" element={<FichasPage tipo="prato" />} />
            <Route path="/itens/acervo" element={<AcervoPage />} />
            <Route path="*" element={<Endereco />} />
          </Routes>
        </HeaderActionsProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const cartao = async (nome: string) =>
  (await screen.findByRole('link', { name: nome }, ESPERA)).closest('[data-cartao]') as HTMLElement;

beforeEach(() => {
  estado.isAdmin = false;
  estado.isMember = false;
  estado.canEdit = false;
  estado.bibliotecaFalha = false;
  estado.soltarBiblioteca = null;
});

describe('a rota', () => {
  it('título, rota com permissão de Produtos e a aba que nasce desligada', () => {
    expect(getPageTitle('/itens')).toBe('Itens do buffet');
    const app = readFileSync(join(process.cwd(), 'src/App.tsx'), 'utf8');
    expect(app).toContain('<Route path="/itens" element={<ProtectedRoute feature="produtos"><InicioDosItensPage /></ProtectedRoute>} />');
    const menu = readFileSync(join(process.cwd(), 'src/lib/menu.ts'), 'utf8');
    expect(menu).toMatch(/label: 'Cadastro de itens', href: '\/itens',\s+icon: \w+,\s+feature: 'produtos', ligadaDePadrao: false/);
    expect(menu).not.toMatch(/href: '\/itens',[^}]*exato/);
  });
});

describe('o buffet', () => {
  it('avisa quantos itens a Regra 3 atualizou, com link para a lista filtrada', async () => {
    abrir();
    const aviso = await screen.findByText('A Regra 3 atualizou 3 itens que você copiou', {}, ESPERA);
    const link = within(aviso.closest('[data-aviso]') as HTMLElement).getByRole('link');
    expect(link.getAttribute('href')).toBe('/itens/alimentos?atualizados=1');
  });

  it('as duas seções com os cartões, a contagem de ativos e as pendências', async () => {
    abrir();
    await screen.findByText('O que você compra', {}, ESPERA);
    expect(screen.getByText('O que você tem e o que você prepara')).toBeTruthy();

    const alimentos = await cartao('Alimentos');
    expect(within(alimentos).getByText('3')).toBeTruthy(); // o inativo não conta
    expect(within(alimentos).getByText('1 sem preço')).toBeTruthy();
    expect(within(alimentos).getByText('1 atualizado na Regra 3')).toBeTruthy();

    const preparos = await cartao('Preparos');
    expect(within(preparos).getByText('2')).toBeTruthy();
    expect(within(preparos).getByText('2 estimadas')).toBeTruthy();

    const acervo = await cartao('Acervo de materiais');
    expect(within(acervo).getByText('1 sem preço')).toBeTruthy();
    const fichas = await cartao('Fichas técnicas');
    expect(within(fichas).queryByText(/estimadas|sem preço/)).toBeNull(); // só quando > 0
    expect(within(fichas).getByText('1 atualizada na Regra 3')).toBeTruthy(); // as fichas, como na lista delas
  });

  it('singular e plural: "1 estimada", "2 atualizados na Regra 3"', async () => {
    BUFFET.fichas[3].estimada = false;
    BUFFET.itens[1].origem_versao = null; // o feijão (cópia antiga, sem versão) também está atrás
    BIBLIOTECA.itens[1].marca = 'Camil';
    try {
      abrir();
      const preparos = await cartao('Preparos');
      expect(within(preparos).getByText('1 estimada')).toBeTruthy();
      expect(within(await cartao('Alimentos')).getByText('2 atualizados na Regra 3')).toBeTruthy();
    } finally {
      BUFFET.fichas[3].estimada = true;
      BUFFET.itens[1].origem_versao = 1;
      BIBLIOTECA.itens[1].marca = null;
    }
  });

  it('o aviso só aparece com a biblioteca lida: junto com os cartões, sem pular depois', async () => {
    estado.soltarBiblioteca = () => {};
    abrir();
    const { listarFichas } = await import('@/itens/dados/fichas-store');
    await waitFor(() => expect(listarFichas).toHaveBeenCalledWith(null), ESPERA);
    expect(screen.queryByText('O que você compra')).toBeNull();
    expect(screen.queryByText(/A Regra 3 atualizou/)).toBeNull();
    estado.soltarBiblioteca!();
    await screen.findByText('A Regra 3 atualizou 3 itens que você copiou', {}, ESPERA);
    expect(screen.getByText('O que você compra')).toBeTruthy();
  });

  it('a biblioteca não veio: uma linha discreta no lugar do aviso, e os cartões aparecem', async () => {
    estado.bibliotecaFalha = true;
    abrir();
    await screen.findByText('Não deu para ver as novidades da Regra 3.', {}, ESPERA);
    expect(screen.queryByText(/A Regra 3 atualizou/)).toBeNull();
    expect(screen.queryByText(/atualizad[oa]s? na Regra 3/)).toBeNull();
    expect(within(await cartao('Alimentos')).getByText('3')).toBeTruthy();
  });

  it('cada cartão leva à rota dele', async () => {
    abrir();
    const rotas: [string, string][] = [
      ['Alimentos', '/itens/alimentos'], ['Bebidas', '/itens/bebidas'], ['Suprimentos', '/itens/suprimentos'],
      ['Acervo de materiais', '/itens/acervo'], ['Preparos', '/itens/preparos'], ['Fichas técnicas', '/itens/fichas'],
      ['Biblioteca da Regra 3', '/itens/biblioteca'],
    ];
    for (const [nome, rota] of rotas) {
      expect((await screen.findByRole('link', { name: nome }, ESPERA)).getAttribute('href')).toBe(rota);
    }
  });

  it('cartão vazio ganha "Copiar da biblioteca →" do tipo; o cheio não', async () => {
    abrir();
    const bebidas = await cartao('Bebidas');
    expect(within(bebidas).getByRole('link', { name: /Copiar da biblioteca/ }).getAttribute('href'))
      .toBe('/itens/biblioteca?tipo=bebida');
    const suprimentos = await cartao('Suprimentos');
    expect(within(suprimentos).getByRole('link', { name: /Copiar da biblioteca/ }).getAttribute('href'))
      .toBe('/itens/biblioteca?tipo=suprimento');
    expect(within(await cartao('Alimentos')).queryByRole('link', { name: /Copiar da biblioteca/ })).toBeNull();
  });

  it('os atualizados de cada cartão levam à lista com o filtro ligado', async () => {
    abrir();
    const fichas = await cartao('Fichas técnicas');
    expect(within(fichas).getByRole('link', { name: '1 atualizada na Regra 3' }).getAttribute('href'))
      .toBe('/itens/fichas?atualizados=1');
  });

  it('sem nenhum atualizado o aviso some', async () => {
    BUFFET.itens[0].origem_versao = 2;
    BUFFET.fichas[0].origem_versao = 2;
    BUFFET.acervo[0].origem_versao = 2;
    try {
      abrir();
      await cartao('Alimentos');
      expect(screen.queryByText(/A Regra 3 atualizou/)).toBeNull();
      expect(screen.queryByText(/atualizad[oa]s? na Regra 3/)).toBeNull();
    } finally {
      BUFFET.itens[0].origem_versao = 1;
      BUFFET.fichas[0].origem_versao = 1;
      BUFFET.acervo[0].origem_versao = 1;
    }
  });

  it('quem só lê vê o aviso e as contagens, sem "Copiar da biblioteca"', async () => {
    estado.isMember = true;
    estado.canEdit = false;
    abrir();
    await screen.findByText('A Regra 3 atualizou 3 itens que você copiou', {}, ESPERA);
    await cartao('Bebidas');
    expect(screen.queryByRole('link', { name: /Copiar da biblioteca/ })).toBeNull();
  });
});

describe('o que os cartões contam', () => {
  it('as categorias saem do campo certo: categoria nos itens e fichas, subcategoria no acervo', async () => {
    abrir();
    expect(within(await cartao('Alimentos')).getByText('Grãos')).toBeTruthy();
    expect(within(await cartao('Fichas técnicas')).getByText('Risotos')).toBeTruthy();
    expect(within(await cartao('Acervo de materiais')).getByText('Pratos')).toBeTruthy();
  });

  it('a Biblioteca diz quanto há para copiar, sem o que a Regra 3 desativou', async () => {
    BIBLIOTECA.acervo[1].ativo = false;
    try {
      abrir();
      expect(within(await cartao('Biblioteca da Regra 3')).getByText('3 itens, 2 fichas e 1 material para copiar')).toBeTruthy();
    } finally {
      BIBLIOTECA.acervo[1].ativo = true;
    }
  });

  it('sem a biblioteca: o cartão dela não dá números e nenhum outro afirma "Tudo em dia"', async () => {
    estado.bibliotecaFalha = true;
    abrir();
    expect(within(await cartao('Biblioteca da Regra 3')).getByText('Itens, fichas e materiais para copiar')).toBeTruthy();
    expect(screen.queryByText('Tudo em dia')).toBeNull(); // as fichas técnicas não têm pendência própria
  });

  it('o número grande não rouba o clique do cartão', async () => {
    abrir();
    expect(within(await cartao('Alimentos')).getByText('3').className).toContain('pointer-events-none');
  });
});

describe('ir pelo cartão e voltar pela setinha', () => {
  it.each(['Alimentos', 'Fichas técnicas', 'Acervo de materiais'])('%s', async (nome) => {
    abrir();
    fireEvent.click(await screen.findByRole('link', { name: nome }, ESPERA));
    const setinha = await screen.findByRole('link', { name: 'Voltar para o cadastro de itens' }, ESPERA);
    expect(screen.queryByText('O que você compra')).toBeNull();
    fireEvent.click(setinha);
    await screen.findByText('O que você compra', {}, ESPERA);
    expect(screen.queryByRole('link', { name: 'Voltar para o cadastro de itens' })).toBeNull();
  });
});

describe('o admin', () => {
  it('vê os cartões com a contagem da biblioteca, sem aviso, sem Biblioteca e sem "Copiar"', async () => {
    estado.isAdmin = true;
    abrir();
    const alimentos = await cartao('Alimentos');
    expect(within(alimentos).getByText('2')).toBeTruthy();
    expect(screen.queryByText(/A Regra 3 atualizou/)).toBeNull();
    expect(screen.queryByText(/atualizad[oa]s? na Regra 3/)).toBeNull();
    expect(screen.queryByRole('link', { name: /^Biblioteca da Regra 3/ })).toBeNull();
    expect(screen.queryByRole('link', { name: /Copiar da biblioteca/ })).toBeNull();
  });
});

describe('o endereço ?atualizados=1 nas listas', () => {
  it('Alimentos abre só com os atualizados', async () => {
    abrir('/itens/alimentos?atualizados=1');
    await screen.findByText('Arroz', {}, ESPERA);
    expect(screen.queryByText('Feijão')).toBeNull();
    expect(screen.queryByText('Macarrão')).toBeNull();
  });
  it('Fichas abre só com as atualizadas', async () => {
    abrir('/itens/fichas?atualizados=1');
    await screen.findByText('Risoto', {}, ESPERA);
    expect(screen.queryByText('Lasanha')).toBeNull();
  });
  it('Acervo abre só com os atualizados', async () => {
    abrir('/itens/acervo?atualizados=1');
    await screen.findByText('Prato raso', {}, ESPERA);
    expect(screen.queryByText('Jarra')).toBeNull();
  });
});
