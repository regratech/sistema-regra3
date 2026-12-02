// Os avisos da biblioteca da Regra 3 nas telas do buffet (30/11/2026): a etiqueta "N atualizados na Regra 3"
// que filtra a lista, a marca da linha, o bloco "A Regra 3 atualizou…" dos painéis (com o custo próprio à parte),
// "Trazer todas" / "Manter todas" e o caminho para "Copiar da biblioteca". O admin não vê nada disso.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, within, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { HeaderActionsProvider } from '@/contexts/HeaderActionsContext';
import type { ItemDeAcervo } from '@/itens/dominio/acervo';
import type { ComponenteDaFicha, FichaTecnica } from '@/itens/dominio/fichas';
import type { ItemComprado, TipoDeItem } from '@/itens/dominio/itens';

vi.setConfig({ testTimeout: 30_000 });

const estado = vi.hoisted(() => ({ isAdmin: false, isMember: false, canEdit: false }));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() }));
const m = vi.hoisted(() => ({ trazer: vi.fn(), manter: vi.fn() }));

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
  id: 'x', empresa_id: 'emp1', tipo: 'alimento', codigo: null, nome: 'x', categoria: 'Secos', subcategoria: null,
  unidade: 'kg', fc: 1, tipo_embalagem: null, preco_embalagem: null, quantidade_embalagem: 1,
  preco_base_fonte: null, preco_base_data: null, marca: null, codigo_barras: null, observacoes: null, ativo: true,
  versao: 1, origem_id: null, origem_versao: null, criado_em: DATA, atualizado_em: DATA, ...p,
});
const daRegra3 = (p: Partial<ItemComprado>) => item({ empresa_id: null, ...p });

const ficha = (p: Partial<FichaTecnica>): FichaTecnica => ({
  id: 'f', empresa_id: 'emp1', tipo: 'prato', nome: 'Ficha', categoria: 'Risotos', descricao: null,
  rendimento_quantidade: 2, rendimento_unidade: 'kg', porcao_quantidade: 0.2, fator_correcao: 1, passos: [],
  observacoes: null, estimada: false, ativo: true, custo_informado: null, versao: 1, origem_id: null, origem_versao: null,
  criado_em: DATA, atualizado_em: DATA, ...p,
});

let seq = 0;
const linha = (ficha_id: string, p: Partial<ComponenteDaFicha>): ComponenteDaFicha => ({
  id: `c${++seq}`, ficha_id, ordem: seq, item_id: null, preparo_id: null, quantidade: 1, unidade: 'kg', ...p,
});

const material = (p: Partial<ItemDeAcervo>): ItemDeAcervo => ({
  id: 'a', empresa_id: 'emp1', nome: 'Material', subcategoria: 'Pratos', preco_compra: null, fator_locacao_pct: 12,
  cor: null, material: null, medidas: null, diametro_cm: null, volume_l: null, quantidade: null, foto_caminho: null,
  preco_base_fonte: null, preco_base_data: null, observacoes: null, ativo: true,
  versao: 1, origem_id: null, origem_versao: null, criado_em: DATA, atualizado_em: DATA, ...p,
});

// ── A biblioteca da Regra 3 ───────────────────────────────────────────────────
const BIBLIOTECA: ItemComprado[] = [
  daRegra3({
    id: 'b-leite', nome: 'Leite integral', categoria: 'Laticínios', unidade: 'L', marca: 'Italac', versao: 2,
    preco_embalagem: 6.5, preco_base_fonte: 'Regra 3', preco_base_data: '2026-11-30',
  }),
  daRegra3({ id: 'b-arroz', nome: 'Arroz agulhinha', versao: 1 }),
  daRegra3({
    id: 'b-acucar', nome: 'Açúcar cristal', versao: 3, tipo_embalagem: 'caixa', quantidade_embalagem: 1,
    preco_embalagem: 12.9, preco_base_fonte: 'Regra 3', preco_base_data: '2026-11-30',
  }),
  daRegra3({
    id: 'b-farinha', nome: 'Farinha de trigo', marca: 'Dona Benta', versao: 2, tipo_embalagem: 'pacote',
    quantidade_embalagem: 1, preco_embalagem: 9.5, preco_base_fonte: 'Regra 3', preco_base_data: '2026-11-30',
  }),
  daRegra3({ id: 'b-oleo', nome: 'Óleo de soja', unidade: 'L', preco_embalagem: null, versao: 2 }),
  // A versão subiu, mas nada do que "Trazer" traz mudou (só as observações).
  daRegra3({ id: 'b-sal', nome: 'Sal refinado', observacoes: 'Nota nova da Regra 3', versao: 2 }),
  daRegra3({ id: 'b-suco', tipo: 'bebida', nome: 'Suco de uva', categoria: 'Sucos', unidade: 'L', marca: 'Del Valle', versao: 2 }),
  daRegra3({ id: 'b-agua', tipo: 'bebida', nome: 'Água mineral', categoria: 'Águas', unidade: 'L', versao: 1 }),
];

// ── O que o buffet tem ───────────────────────────────────────────────────────
const DO_BUFFET: ItemComprado[] = [
  // Atrás da Regra 3, sem custo próprio (preço de base): a mudança de preço vem junto.
  item({
    id: 'leite', nome: 'Leite integral', categoria: 'Laticínios', unidade: 'L', marca: 'Nestlé',
    preco_embalagem: 6, preco_base_fonte: 'Regra 3', preco_base_data: '2026-11-01', origem_id: 'b-leite', origem_versao: 1,
  }),
  // Em dia.
  item({ id: 'arroz', nome: 'Arroz agulhinha', origem_id: 'b-arroz', origem_versao: 1 }),
  // Custo próprio e só o custo mudou na Regra 3.
  item({
    id: 'acucar', nome: 'Açúcar cristal', tipo_embalagem: 'pacote', quantidade_embalagem: 5, preco_embalagem: 10,
    origem_id: 'b-acucar', origem_versao: 2,
  }),
  // Custo próprio e mudou o custo e a marca.
  item({
    id: 'farinha', nome: 'Farinha de trigo', marca: 'Anaconda', tipo_embalagem: 'pacote', quantidade_embalagem: 2,
    preco_embalagem: 8, origem_id: 'b-farinha', origem_versao: 1,
  }),
  // Custo próprio e a Regra 3 está sem preço: nada para trocar, só dispensar.
  item({ id: 'oleo', nome: 'Óleo de soja', unidade: 'L', preco_embalagem: 9, origem_id: 'b-oleo', origem_versao: 1 }),
  // Atrás da Regra 3, mas sem nenhuma diferença que "Trazer" traga: não conta como atualizado.
  item({ id: 'sal', nome: 'Sal refinado', origem_id: 'b-sal', origem_versao: 1 }),
  // Do buffet (não veio da biblioteca).
  item({ id: 'feijao', nome: 'Feijão carioca' }),
  item({ id: 'suco', tipo: 'bebida', nome: 'Suco de uva', categoria: 'Sucos', unidade: 'L', marca: 'Maguary', origem_id: 'b-suco', origem_versao: 1 }),
  item({ id: 'agua', tipo: 'bebida', nome: 'Água mineral', categoria: 'Águas', unidade: 'L', origem_id: 'b-agua', origem_versao: 1 }),
];

const FICHAS_DA_BIBLIOTECA: FichaTecnica[] = [
  ficha({ id: 'b-risoto', empresa_id: null, nome: 'Risoto de limão', descricao: 'Cremoso', versao: 2 }),
];
const FICHAS_DO_BUFFET: FichaTecnica[] = [
  ficha({ id: 'risoto', nome: 'Risoto de limão', origem_id: 'b-risoto', origem_versao: 1 }),
  ficha({ id: 'bolo', nome: 'Bolo de cenoura', categoria: 'Bolos' }),
];
const COMPONENTES_DA_BIBLIOTECA: ComponenteDaFicha[] = [
  linha('b-risoto', { item_id: 'b-arroz', quantidade: 1.2 }),
  linha('b-risoto', { item_id: 'b-leite', quantidade: 0.5, unidade: 'L' }),
];
const COMPONENTES_DO_BUFFET: ComponenteDaFicha[] = [
  linha('risoto', { item_id: 'arroz', quantidade: 1 }),
  linha('risoto', { item_id: 'feijao', quantidade: 0.3 }),
];

const ACERVO_DA_BIBLIOTECA: ItemDeAcervo[] = [
  material({
    id: 'b-prato', empresa_id: null, nome: 'Prato raso branco', preco_compra: 25, preco_base_fonte: 'Regra 3',
    preco_base_data: '2026-11-30', foto_caminho: 'regra3/prato-novo.jpg', versao: 2,
  }),
  // A Regra 3 está sem preço e mudou o nome: o custo próprio do buffet não tem o que decidir (entra no lote).
  material({ id: 'b-bule', empresa_id: null, nome: 'Bule de inox', preco_compra: null, versao: 2 }),
  // Mudaram só a quantidade e o fator de locação, que "Trazer" nunca traz.
  material({ id: 'b-copo', empresa_id: null, nome: 'Copo americano', fator_locacao_pct: 20, quantidade: 50, versao: 2 }),
  // Mudou só a foto, e o buffet subiu a dele: nunca trocada.
  material({ id: 'b-jarra', empresa_id: null, nome: 'Jarra de vidro', foto_caminho: 'regra3/jarra-nova.jpg', versao: 2 }),
];
const ACERVO_DO_BUFFET: ItemDeAcervo[] = [
  material({
    id: 'prato', nome: 'Prato raso', preco_compra: 20, foto_caminho: 'emp1/r3-prato.jpg', origem_id: 'b-prato', origem_versao: 1,
  }),
  material({ id: 'bule', nome: 'Bule', preco_compra: 30, origem_id: 'b-bule', origem_versao: 1 }),
  material({ id: 'copo', nome: 'Copo americano', origem_id: 'b-copo', origem_versao: 1 }),
  material({
    id: 'jarra', nome: 'Jarra de vidro', foto_caminho: 'emp1/minha-jarra.jpg', origem_id: 'b-jarra', origem_versao: 1,
  }),
];

vi.mock('@/itens/dados/store', () => ({
  listarItens: vi.fn(async (tipo: TipoDeItem, empresaId: string | null) =>
    (empresaId ? DO_BUFFET : BIBLIOTECA).filter((i) => i.tipo === tipo)),
  listarLigacoes: vi.fn(async () => []),
  salvarItem: vi.fn(), excluirItem: vi.fn(), ligarFornecedor: vi.fn(), desligarFornecedor: vi.fn(), tornarPreferencial: vi.fn(),
}));
vi.mock('@/itens/dados/fichas-store', async (original) => ({
  ...(await original<typeof import('@/itens/dados/fichas-store')>()),
  listarFichas: vi.fn(async (empresaId: string | null) => (empresaId ? FICHAS_DO_BUFFET : FICHAS_DA_BIBLIOTECA)),
  listarComponentes: vi.fn(async (empresaId: string | null) => (empresaId ? COMPONENTES_DO_BUFFET : COMPONENTES_DA_BIBLIOTECA)),
}));
vi.mock('@/itens/dados/acervo-store', async (original) => ({
  ...(await original<typeof import('@/itens/dados/acervo-store')>()),
  listarAcervo: vi.fn(async (empresaId: string | null) => (empresaId ? ACERVO_DO_BUFFET : ACERVO_DA_BIBLIOTECA)),
  urlsDasFotos: vi.fn(async (caminhos: string[]) => new Map(caminhos.map((c) => [c, `https://fotos.test/${c}`]))),
}));
vi.mock('@/itens/dados/biblioteca-store', async (original) => ({
  ...(await original<typeof import('@/itens/dados/biblioteca-store')>()),
  trazerMudanca: m.trazer,
  manterOMeu: m.manter,
}));

const { default: ItensCompradosPage } = await import('@/pages/itens/ItensCompradosPage');
const { default: FichasPage } = await import('@/pages/itens/FichasPage');
const { default: FichaPage } = await import('@/pages/itens/FichaPage');
const { default: AcervoPage } = await import('@/pages/itens/AcervoPage');
const { rotuloDoCustoDoItem } = await import('@/itens/telas/avisos-da-regra3');
const ESPERA = { timeout: 15_000 };

function abrir(tela: ReactNode, rota = '/', caminho = '/') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[rota]}>
        <HeaderActionsProvider>
          <Routes><Route path={caminho} element={tela} /></Routes>
        </HeaderActionsProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const abrirItens = (tipo: TipoDeItem) => abrir(<ItensCompradosPage tipo={tipo} />);

const linhaDe = async (nome: string) =>
  (await screen.findByText(nome, { selector: '[data-linha] span' }, ESPERA)).closest('[data-linha]') as HTMLElement;

/** O bloco "A Regra 3 atualizou…" do painel aberto. */
const bloco = (titulo: RegExp) => screen.findByRole('region', { name: titulo }, ESPERA);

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
  Object.values(toast).forEach((f) => f.mockReset());
  m.trazer.mockReset();
  m.manter.mockReset();
  m.trazer.mockResolvedValue({ fotoFalhou: false });
  m.manter.mockImplementation(async (_tipo: string, ids: string[]) => ids.length);
  telaDeComputador(true);
});
afterEach(() => telaDeComputador(false));

describe('a etiqueta e a marca dos atualizados', () => {
  it('2 bebidas copiadas, 1 atualizada: "1 atualizado na Regra 3", a marca na linha e o filtro', async () => {
    abrirItens('bebida');
    const etiqueta = await screen.findByRole('button', { name: /1 atualizado na Regra 3/ }, ESPERA);
    const suco = await linhaDe('Suco de uva');
    const agua = await linhaDe('Água mineral');
    expect(suco.querySelector('[data-atualizado]')).not.toBeNull();
    expect(agua.querySelector('[data-atualizado]')).toBeNull();

    fireEvent.click(etiqueta);
    expect(etiqueta).toHaveAttribute('aria-pressed', 'true');
    await waitFor(() => expect(screen.queryByText('Água mineral')).toBeNull(), ESPERA);
    expect(screen.getByText('Suco de uva')).toBeInTheDocument();
  });

  it('o admin não vê etiqueta, marca, aviso nem "Copiar da biblioteca"', async () => {
    estado.isAdmin = true;
    abrirItens('bebida');
    fireEvent.click(await linhaDe('Suco de uva'));
    await screen.findByRole('heading', { name: 'Suco de uva' }, ESPERA);
    expect(screen.queryByText(/atualizad[oa]s? na Regra 3/)).toBeNull();
    expect(document.querySelector('[data-atualizado]')).toBeNull();
    expect(screen.queryByText(/A Regra 3 atualizou/)).toBeNull();
    expect(screen.queryByRole('link', { name: /Copiar da biblioteca/ })).toBeNull();
  });

  it('o membro só de leitura vê a etiqueta, a marca e o aviso, mas sem os botões', async () => {
    estado.isMember = true;
    abrirItens('bebida');
    await screen.findByRole('button', { name: /1 atualizado na Regra 3/ }, ESPERA);
    const suco = await linhaDe('Suco de uva');
    expect(suco.querySelector('[data-atualizado]')).not.toBeNull();
    fireEvent.click(suco);
    const aviso = await bloco(/A Regra 3 atualizou este item/);
    expect(within(aviso).getByText('Marca: Maguary → Del Valle')).toBeInTheDocument();
    expect(within(aviso).queryByRole('button')).toBeNull();
    expect(screen.queryByRole('link', { name: /Copiar da biblioteca/ })).toBeNull();
  });
});

describe('o aviso no painel do item', () => {
  it('mostra o antes → depois e "Trazer a mudança" / "Manter o meu"', async () => {
    abrirItens('alimento');
    fireEvent.click(await linhaDe('Leite integral'));
    const aviso = await bloco(/A Regra 3 atualizou este item/);
    expect(within(aviso).getByText('Marca: Nestlé → Italac')).toBeInTheDocument();
    // Sem custo próprio (preço de base), o preço vem junto, na mesma lista.
    expect(within(aviso).getByText('Preço da embalagem: R$ 6,00 → R$ 6,50')).toBeInTheDocument();
    expect(within(aviso).queryByRole('button', { name: 'Usar o da Regra 3' })).toBeNull();
    expect(within(aviso).queryByText('Trazer a mudança mantém o seu custo.')).toBeNull(); // o custo vem junto

    fireEvent.click(within(aviso).getByRole('button', { name: 'Trazer a mudança' }));
    await waitFor(() => expect(m.trazer).toHaveBeenCalledWith('emp1', 'item', 'leite', false), ESPERA);
    await waitFor(() => expect(toast.success).toHaveBeenCalled(), ESPERA);

    fireEvent.click(within(aviso).getByRole('button', { name: 'Manter o meu' }));
    await waitFor(() => expect(m.manter).toHaveBeenCalledWith('item', ['leite']), ESPERA);
  });

  it('custo próprio e só o custo mudou: "A Regra 3 tem outro custo", "Usar o da Regra 3" e "Dispensar"', async () => {
    abrirItens('alimento');
    fireEvent.click(await linhaDe('Açúcar cristal'));
    const aviso = await bloco(/A Regra 3 atualizou este item/);
    expect(within(aviso).getByText('A Regra 3 tem outro custo: R$ 12,90 a caixa de 1 kg')).toBeInTheDocument();
    expect(within(aviso).queryByText(/Preço da embalagem:/)).toBeNull();
    expect(within(aviso).queryByRole('button', { name: 'Trazer a mudança' })).toBeNull();
    expect(within(aviso).queryByText('Trazer a mudança mantém o seu custo.')).toBeNull(); // só custo: sem "Trazer"

    fireEvent.click(within(aviso).getByRole('button', { name: 'Usar o da Regra 3' }));
    await waitFor(() => expect(m.trazer).toHaveBeenCalledWith('emp1', 'item', 'acucar', true), ESPERA);

    fireEvent.click(within(aviso).getByRole('button', { name: 'Dispensar' }));
    await waitFor(() => expect(m.manter).toHaveBeenCalledWith('item', ['acucar']), ESPERA);
  });

  it('custo próprio e mudou mais coisa: "Trazer a mudança" mantém o custo; "Usar o da Regra 3" traz o custo', async () => {
    abrirItens('alimento');
    fireEvent.click(await linhaDe('Farinha de trigo'));
    const aviso = await bloco(/A Regra 3 atualizou este item/);
    expect(within(aviso).getByText('Marca: Anaconda → Dona Benta')).toBeInTheDocument();
    expect(within(aviso).getByText('A Regra 3 tem outro custo: R$ 9,50 o pacote de 1 kg')).toBeInTheDocument();
    expect(within(aviso).queryByText(/Preço da embalagem:/)).toBeNull();
    // O custo à parte, ao lado de outras mudanças: a dica de que "Trazer" não mexe no custo.
    expect(within(aviso).getByText('Trazer a mudança mantém o seu custo.')).toBeInTheDocument();

    fireEvent.click(within(aviso).getByRole('button', { name: 'Trazer a mudança' }));
    await waitFor(() => expect(m.trazer).toHaveBeenCalledWith('emp1', 'item', 'farinha', false), ESPERA);
    expect(m.trazer).not.toHaveBeenCalledWith('emp1', 'item', 'farinha', true);

    fireEvent.click(within(aviso).getByRole('button', { name: 'Usar o da Regra 3' }));
    await waitFor(() => expect(m.trazer).toHaveBeenCalledWith('emp1', 'item', 'farinha', true), ESPERA);

    fireEvent.click(within(aviso).getByRole('button', { name: 'Manter o meu' }));
    await waitFor(() => expect(m.manter).toHaveBeenCalledWith('item', ['farinha']), ESPERA);
  });

  it('a Regra 3 sem preço e o buffet com o dele: só "Dispensar", nunca apagar o preço', async () => {
    abrirItens('alimento');
    fireEvent.click(await linhaDe('Óleo de soja'));
    const aviso = await bloco(/A Regra 3 atualizou este item/);
    expect(within(aviso).getByText('A Regra 3 está sem preço para este item.')).toBeInTheDocument();
    expect(within(aviso).queryByText(/outro custo/)).toBeNull();
    expect(within(aviso).queryByRole('button', { name: 'Usar o da Regra 3' })).toBeNull();
    expect(within(aviso).queryByRole('button', { name: 'Trazer a mudança' })).toBeNull();
    fireEvent.click(within(aviso).getByRole('button', { name: 'Dispensar' }));
    await waitFor(() => expect(m.manter).toHaveBeenCalledWith('item', ['oleo']), ESPERA);
    expect(m.trazer).not.toHaveBeenCalled();
  });

  it('o erro do banco vira um aviso de erro com a mensagem dele', async () => {
    m.trazer.mockRejectedValue(new Error('Este registro não veio da biblioteca.'));
    abrirItens('alimento');
    fireEvent.click(await linhaDe('Leite integral'));
    const aviso = await bloco(/A Regra 3 atualizou este item/);
    fireEvent.click(within(aviso).getByRole('button', { name: 'Trazer a mudança' }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(
      expect.any(String), expect.objectContaining({ description: 'Este registro não veio da biblioteca.' }),
    ), ESPERA);
  });

  it('"Manter o meu" que o banco não marcou (0) é erro, não sucesso', async () => {
    m.manter.mockResolvedValue(0);
    abrirItens('alimento');
    fireEvent.click(await linhaDe('Leite integral'));
    const aviso = await bloco(/A Regra 3 atualizou este item/);
    fireEvent.click(within(aviso).getByRole('button', { name: 'Manter o meu' }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Não deu para dispensar o aviso.'), ESPERA);
    expect(toast.success).not.toHaveBeenCalled();
  });

  it('atrás da Regra 3 sem diferença nenhuma: nem marca, nem conta, nem aviso', async () => {
    abrirItens('alimento');
    await screen.findByRole('button', { name: /4 atualizados na Regra 3/ }, ESPERA);
    const sal = await linhaDe('Sal refinado');
    expect(sal.querySelector('[data-atualizado]')).toBeNull();
    fireEvent.click(sal);
    await screen.findByRole('heading', { name: 'Sal refinado' }, ESPERA);
    expect(screen.queryByText(/A Regra 3 atualizou/)).toBeNull();
  });

  it('item em dia ou do próprio buffet: sem aviso', async () => {
    abrirItens('alimento');
    fireEvent.click(await linhaDe('Arroz agulhinha'));
    await screen.findByRole('heading', { name: 'Arroz agulhinha' }, ESPERA);
    expect(screen.queryByText(/A Regra 3 atualizou/)).toBeNull();
  });
});

describe('"Trazer todas" e "Manter todas"', () => {
  async function filtrarAtualizados() {
    abrirItens('alimento');
    fireEvent.click(await screen.findByRole('button', { name: /4 atualizados na Regra 3/ }, ESPERA));
    await waitFor(() => expect(screen.queryByText('Feijão carioca')).toBeNull(), ESPERA);
  }

  it('fora do filtro não aparecem', async () => {
    abrirItens('alimento');
    await screen.findByRole('button', { name: /4 atualizados na Regra 3/ }, ESPERA);
    expect(screen.queryByRole('button', { name: 'Trazer todas' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Manter todas' })).toBeNull();
  });

  it('"Trazer todas" deixa de fora o custo próprio que a Regra 3 mudou e nunca usa o custo da Regra 3', async () => {
    await filtrarAtualizados();
    fireEvent.click(screen.getByRole('button', { name: 'Trazer todas' }));
    // Açúcar e farinha têm custo próprio e a Regra 3 tem outro custo: ficam para um por um. O óleo tem custo
    // próprio, mas a Regra 3 está sem preço: não há o que decidir, entra no lote (e o custo dele fica).
    const pergunta = await screen.findByRole('dialog', { name: /Trazer a mudança da Regra 3 em 2 itens\?/ }, ESPERA);
    expect(within(pergunta).getByText('2 ficam para você decidir o custo um por um.')).toBeInTheDocument();
    expect(m.trazer).not.toHaveBeenCalled();
    fireEvent.click(within(pergunta).getByRole('button', { name: 'Trazer todas' }));

    await waitFor(() => expect(m.trazer).toHaveBeenCalledTimes(2), ESPERA);
    await waitFor(() => expect(toast.success).toHaveBeenCalled(), ESPERA);
    expect(m.trazer).toHaveBeenCalledTimes(2);
    const ids = m.trazer.mock.calls.map((c) => c[2]).sort();
    expect(ids).toEqual(['leite', 'oleo']);
    for (const c of m.trazer.mock.calls) {
      expect(c[0]).toBe('emp1');
      expect(c[1]).toBe('item');
      expect(c[3]).not.toBe(true);
    }
  });

  it('"Manter todas" confirma com a contagem e manda todos os da lista filtrada', async () => {
    await filtrarAtualizados();
    fireEvent.click(screen.getByRole('button', { name: 'Manter todas' }));
    const pergunta = await screen.findByRole('dialog', { name: /Manter o seu em 4 itens\?/ }, ESPERA);
    // Açúcar e farinha têm outro custo na Regra 3: a pergunta diz que essa oferta também sai.
    expect(within(pergunta).getByText(
      'A Regra 3 para de avisar destas mudanças. Os outros custos da Regra 3 em 2 itens também são dispensados.',
    )).toBeInTheDocument();
    expect(m.manter).not.toHaveBeenCalled();
    fireEvent.click(within(pergunta).getByRole('button', { name: 'Manter todas' }));
    await waitFor(() => expect(m.manter).toHaveBeenCalledTimes(1), ESPERA);
    expect(m.manter.mock.calls[0][0]).toBe('item');
    expect([...m.manter.mock.calls[0][1]].sort()).toEqual(['acucar', 'farinha', 'leite', 'oleo']);
  });
});

describe('o custo por extenso', () => {
  const custo = (p: Partial<ItemComprado>) =>
    rotuloDoCustoDoItem(item({ preco_embalagem: 12.9, quantidade_embalagem: 1, ...p }));
  it('sem tipo de embalagem: "a embalagem"', () => {
    expect(custo({ tipo_embalagem: null })).toBe('R$ 12,90 a embalagem de 1 kg');
  });
  it('o artigo pela palavra', () => {
    expect(custo({ tipo_embalagem: 'caixa' })).toBe('R$ 12,90 a caixa de 1 kg');
    expect(custo({ tipo_embalagem: 'lata' })).toBe('R$ 12,90 a lata de 1 kg');
    expect(custo({ tipo_embalagem: 'porção' })).toBe('R$ 12,90 a porção de 1 kg');
    expect(custo({ tipo_embalagem: 'unidade' })).toBe('R$ 12,90 a unidade de 1 kg');
    expect(custo({ tipo_embalagem: 'pacote' })).toBe('R$ 12,90 o pacote de 1 kg');
    expect(custo({ tipo_embalagem: 'saco' })).toBe('R$ 12,90 o saco de 1 kg');
    expect(custo({ tipo_embalagem: 'fardo' })).toBe('R$ 12,90 o fardo de 1 kg');
    expect(custo({ tipo_embalagem: 'galão' })).toBe('R$ 12,90 o galão de 1 kg');
    expect(custo({ tipo_embalagem: 'maço' })).toBe('R$ 12,90 o maço de 1 kg');
  });
});

describe('a ficha atualizada', () => {
  it('a lista das fichas tem a etiqueta e a marca', async () => {
    abrir(<FichasPage tipo="prato" />);
    await screen.findByRole('button', { name: /1 atualizada na Regra 3/ }, ESPERA);
    const risoto = await linhaDe('Risoto de limão');
    expect(risoto.querySelector('[data-atualizado]')).not.toBeNull();
    expect((await linhaDe('Bolo de cenoura')).querySelector('[data-atualizado]')).toBeNull();
  });

  it('a ficha aberta mostra "Os ingredientes mudaram" com o que entra, sai e muda', async () => {
    abrir(<FichaPage />, '/itens/fichas/risoto', '/itens/fichas/:id');
    const aviso = await bloco(/A Regra 3 atualizou esta ficha/);
    expect(within(aviso).getByText('Descrição: — → Cremoso')).toBeInTheDocument();
    expect(within(aviso).getByText('Os ingredientes mudaram')).toBeInTheDocument();
    expect(within(aviso).getByText('Entram: Leite integral')).toBeInTheDocument();
    expect(within(aviso).getByText('Saem: Feijão carioca')).toBeInTheDocument();
    expect(within(aviso).getByText('Muda a quantidade: Arroz agulhinha')).toBeInTheDocument();

    fireEvent.click(within(aviso).getByRole('button', { name: 'Trazer a mudança' }));
    await waitFor(() => expect(m.trazer).toHaveBeenCalledWith('emp1', 'ficha', 'risoto', false), ESPERA);
  });
});

describe('o material atualizado', () => {
  it('"Usar o da Regra 3" com a foto que não veio avisa para enviar pelo material', async () => {
    m.trazer.mockResolvedValue({ fotoFalhou: true });
    abrir(<AcervoPage />);
    await screen.findByRole('button', { name: /2 atualizados na Regra 3/ }, ESPERA);
    fireEvent.click(await linhaDe('Prato raso'));
    const aviso = await bloco(/A Regra 3 atualizou este material/);
    expect(within(aviso).getByText('Nome: Prato raso → Prato raso branco')).toBeInTheDocument();
    expect(within(aviso).getByText('A Regra 3 tem outro custo: R$ 25,00')).toBeInTheDocument();

    fireEvent.click(within(aviso).getByRole('button', { name: 'Usar o da Regra 3' }));
    await waitFor(() => expect(m.trazer).toHaveBeenCalledWith('emp1', 'acervo', 'prato', true), ESPERA);
    await waitFor(
      () => expect(toast.warning).toHaveBeenCalledWith('A foto nova não veio; dá para enviar pelo material.'), ESPERA,
    );
  });
});

describe('o material atrás da Regra 3', () => {
  it('só a quantidade, o fator de locação ou a foto que o buffet subiu: nem marca, nem conta', async () => {
    abrir(<AcervoPage />);
    await screen.findByRole('button', { name: /2 atualizados na Regra 3/ }, ESPERA); // prato e bule
    expect((await linhaDe('Prato raso')).querySelector('[data-atualizado]')).not.toBeNull();
    expect((await linhaDe('Copo americano')).querySelector('[data-atualizado]')).toBeNull();
    expect((await linhaDe('Jarra de vidro')).querySelector('[data-atualizado]')).toBeNull();
    fireEvent.click(await linhaDe('Copo americano'));
    await screen.findByRole('heading', { name: 'Copo americano' }, ESPERA);
    expect(screen.queryByText(/A Regra 3 atualizou/)).toBeNull();
  });

  it('"Trazer todas": a Regra 3 sem preço não deixa o custo próprio de fora', async () => {
    abrir(<AcervoPage />);
    fireEvent.click(await screen.findByRole('button', { name: /2 atualizados na Regra 3/ }, ESPERA));
    await waitFor(() => expect(screen.queryByText('Copo americano')).toBeNull(), ESPERA);
    fireEvent.click(screen.getByRole('button', { name: 'Trazer todas' }));
    // O prato tem outro custo na Regra 3 (fica de fora); o bule, com a Regra 3 sem preço, entra.
    const pergunta = await screen.findByRole('dialog', { name: /Trazer a mudança da Regra 3 em 1 material\?/ }, ESPERA);
    expect(within(pergunta).getByText('1 fica para você decidir o custo um por um.')).toBeInTheDocument();
    fireEvent.click(within(pergunta).getByRole('button', { name: 'Trazer todas' }));
    await waitFor(() => expect(m.trazer).toHaveBeenCalledTimes(1), ESPERA);
    expect(m.trazer).toHaveBeenCalledWith('emp1', 'acervo', 'bule', false);
  });
});

describe('"Copiar da biblioteca"', () => {
  it('lista vazia do buffet: "Copiar da biblioteca →" para a biblioteca do tipo; o cabeçalho também', async () => {
    abrirItens('suprimento');
    await screen.findByText('Nenhum item cadastrado.', {}, ESPERA);
    expect(screen.getByRole('link', { name: 'Copiar da biblioteca →' })).toHaveAttribute(
      'href', '/itens/biblioteca?tipo=suprimento',
    );
    const doCabecalho = screen.getAllByRole('link', { name: 'Copiar da biblioteca' });
    expect(doCabecalho[0]).toHaveAttribute('href', '/itens/biblioteca?tipo=suprimento');
  });

  it.each([
    ['as fichas', () => <FichasPage tipo="prato" />, 'prato'],
    ['os preparos', () => <FichasPage tipo="preparo" />, 'preparo'],
    ['o acervo', () => <AcervoPage />, 'acervo'],
  ])('o cabeçalho de %s leva para a biblioteca do tipo', async (_tela, tela, tipo) => {
    abrir(tela());
    const links = await screen.findAllByRole('link', { name: 'Copiar da biblioteca' }, ESPERA);
    expect(links[0]).toHaveAttribute('href', `/itens/biblioteca?tipo=${tipo}`);
  });

  it('o admin, com a biblioteca vazia, não tem o caminho', async () => {
    estado.isAdmin = true;
    abrirItens('suprimento');
    await screen.findByText('Nenhum item cadastrado.', {}, ESPERA);
    expect(screen.queryByRole('link', { name: /Copiar da biblioteca/ })).toBeNull();
  });
});
