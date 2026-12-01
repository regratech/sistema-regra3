// O painel do item e o formulário de cadastro (24/11/2026): clicar na linha abre
// o painel; "Novo …" e "Editar" abrem o formulário, que grava pelo store.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, within, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { HeaderActionsProvider } from '@/contexts/HeaderActionsContext';
import type { ItemComprado, TipoDeItem } from '@/itens/dominio/itens';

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
];

/** A biblioteca da Regra 3 (sem empresa): o que o admin vê. */
const BIBLIOTECA: ItemComprado[] = [
  item({
    id: 'arroz', empresa_id: null, nome: 'Arroz arbóreo', codigo: 'MPAV014', categoria: 'Secos',
    preco_embalagem: 28.9, quantidade_embalagem: 1, preco_base_fonte: 'Regra 3', preco_base_data: '2026-10-01',
  }),
];

const m = vi.hoisted(() => ({
  salvarItem: vi.fn(),
  excluirItem: vi.fn(),
}));

vi.mock('@/itens/dados/store', () => ({
  listarItens: vi.fn(async (tipo: TipoDeItem, empresaId: string | null) =>
    (empresaId ? ITENS : BIBLIOTECA).filter((i) => i.tipo === tipo)),
  listarLigacoes: vi.fn(async () => []),
  salvarItem: m.salvarItem,
  excluirItem: m.excluirItem,
  ligarFornecedor: vi.fn(), desligarFornecedor: vi.fn(), tornarPreferencial: vi.fn(),
}));
vi.mock('@/lib/crm-store', () => ({
  getMinhaEmpresa: vi.fn(async () => 'emp1'),
  listarFornecedores: vi.fn(async () => []),
}));

const { default: ItensCompradosPage } = await import('@/pages/itens/ItensCompradosPage');
const { PainelDoItem } = await import('@/itens/telas/painel-do-item');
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

/** O campo de texto do `Campo` com este rótulo. */
const entrada = (rotulo: string) =>
  screen.getByText(rotulo, { selector: 'span' }).closest('label')!.querySelector('input, textarea') as HTMLInputElement;

const digitar = (rotulo: string, valor: string) => fireEvent.change(entrada(rotulo), { target: { value: valor } });

/** Escolhe a opção de um `FiltroDropdown` pelo teclado (o jsdom não tem PointerEvent). */
function escolher(titulo: string, opcao: string) {
  fireEvent.keyDown(screen.getByTitle(titulo), { key: 'Enter' });
  fireEvent.click(screen.getByRole('menuitemcheckbox', { name: opcao }));
}

async function abrirNovo(rotulo: string) {
  await screen.findAllByRole('button', { name: new RegExp(rotulo) }, ESPERA);
  fireEvent.click(screen.getAllByRole('button', { name: new RegExp(rotulo) })[0]);
  return screen.findByRole('dialog', { name: new RegExp(`^${rotulo}`) }, ESPERA);
}

const gravado = () => m.salvarItem.mock.calls[0][0];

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

describe('formulário do item', () => {
  beforeEach(() => {
    estado.isAdmin = false;
    estado.isMember = false;
    estado.canEdit = false;
    m.salvarItem.mockReset();
    m.excluirItem.mockReset();
    m.salvarItem.mockImplementation(async (d) => item({ ...d, id: d.id ?? 'novo' }));
    m.excluirItem.mockResolvedValue(undefined);
    telaDeComputador(false);
  });
  afterEach(() => telaDeComputador(false));

  it('"Novo alimento" grava Cebola com o preço digitado e os campos vazios como null', async () => {
    abrir();
    await linhaDe('Cebola');
    await abrirNovo('Novo alimento');
    digitar('Nome *', 'Cebola');
    escolher('Escolher a categoria', 'Hortifrúti');
    escolher('Escolher a unidade', 'kg');
    digitar('Quantidade na embalagem *', '20');
    digitar('Preço da embalagem', '138,00');
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));

    await waitFor(() => expect(m.salvarItem).toHaveBeenCalledTimes(1), ESPERA);
    expect(gravado()).toMatchObject({
      nome: 'Cebola', tipo: 'alimento', unidade: 'kg', quantidade_embalagem: 20, preco_embalagem: 138,
      preco_base_fonte: null,
    });
    // O resto: do buffet, sem FC, e nada de texto vazio gravado.
    expect(gravado()).toMatchObject({
      empresa_id: 'emp1', categoria: 'Hortifrúti', fc: null, preco_base_data: null, ativo: true,
      codigo: null, subcategoria: null, tipo_embalagem: null, marca: null, codigo_barras: null, observacoes: null,
    });
    expect(gravado().id).toBeUndefined();
    await waitFor(() => expect(screen.queryByRole('dialog', { name: /^Novo alimento/ })).not.toBeInTheDocument(), ESPERA);
  });

  it('quantidade "0" mostra a mensagem no campo e não grava', async () => {
    abrir();
    await linhaDe('Cebola');
    await abrirNovo('Novo alimento');
    digitar('Nome *', 'Cebola');
    escolher('Escolher a categoria', 'Hortifrúti');
    escolher('Escolher a unidade', 'kg');
    digitar('Quantidade na embalagem *', '0');
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));

    const msg = await screen.findByText('A quantidade na embalagem precisa ser maior que zero.', {}, ESPERA);
    // A mensagem fica no próprio campo, que ganha a borda vermelha.
    const campo = msg.closest('label') as HTMLElement;
    expect(campo.querySelector('input')).toHaveValue('0');
    expect(campo).toHaveAttribute('data-falta', 'true');
    expect(m.salvarItem).not.toHaveBeenCalled();
  });

  it('"1,35" no FC e "R$ 14,50" no preço gravam 1.35 e 14.5', async () => {
    abrir();
    await linhaDe('Cebola');
    await abrirNovo('Novo alimento');
    digitar('Nome *', 'Limão taiti');
    escolher('Escolher a categoria', 'Hortifrúti');
    escolher('Escolher a unidade', 'kg');
    digitar('Fator de correção', '1,35');
    digitar('Quantidade na embalagem *', '1');
    digitar('Preço da embalagem', 'R$ 14,50');
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(m.salvarItem).toHaveBeenCalledTimes(1), ESPERA);
    expect(gravado()).toMatchObject({ fc: 1.35, preco_embalagem: 14.5 });
  });

  it('editar o limão (preço de base) e trocar o preço apaga a fonte e a data do preço de base', async () => {
    abrir();
    fireEvent.click(await linhaDe('Limão siciliano'));
    fireEvent.click(await screen.findByRole('button', { name: 'Editar' }, ESPERA));
    await screen.findByRole('dialog', { name: /^Editar alimento/ }, ESPERA);
    expect(entrada('Nome *').value).toBe('Limão siciliano');
    expect(entrada('Preço da embalagem').value).toBe('14,50');
    digitar('Preço da embalagem', '15,90');
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));

    await waitFor(() => expect(m.salvarItem).toHaveBeenCalledTimes(1), ESPERA);
    expect(gravado()).toMatchObject({
      id: 'limao', empresa_id: 'emp1', preco_embalagem: 15.9, preco_base_fonte: null, preco_base_data: null, fc: 1.35,
    });
  });

  it('editar o limão sem mexer no preço mantém o preço de base', async () => {
    abrir();
    fireEvent.click(await linhaDe('Limão siciliano'));
    fireEvent.click(await screen.findByRole('button', { name: 'Editar' }, ESPERA));
    await screen.findByRole('dialog', { name: /^Editar alimento/ }, ESPERA);
    digitar('Marca', 'Sítio Bom');
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));

    await waitFor(() => expect(m.salvarItem).toHaveBeenCalledTimes(1), ESPERA);
    expect(gravado()).toMatchObject({
      id: 'limao', marca: 'Sítio Bom', preco_embalagem: 14.5, preco_base_fonte: 'Regra 3', preco_base_data: '2026-11-01',
    });
  });

  // O custo que o buffet digitou vale sempre: preço, embalagem e unidade andam juntos.
  it.each([
    ['a quantidade na embalagem', () => digitar('Quantidade na embalagem *', '2')],
    ['o tipo de embalagem', () => digitar('Tipo de embalagem', 'caixa')],
    ['a unidade', () => escolher('Escolher a unidade', 'g')],
  ])('no buffet, trocar %s com o mesmo preço tira a fonte e a data do preço de base', async (_campo, mexer) => {
    abrir();
    fireEvent.click(await linhaDe('Limão siciliano'));
    fireEvent.click(await screen.findByRole('button', { name: 'Editar' }, ESPERA));
    await screen.findByRole('dialog', { name: /^Editar alimento/ }, ESPERA);
    mexer();
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));

    await waitFor(() => expect(m.salvarItem).toHaveBeenCalledTimes(1), ESPERA);
    expect(gravado()).toMatchObject({ id: 'limao', preco_embalagem: 14.5, preco_base_fonte: null, preco_base_data: null });
  });

  it('"Outra…" na categoria abre um campo de texto e grava a categoria digitada', async () => {
    abrir();
    await linhaDe('Cebola');
    await abrirNovo('Novo alimento');
    digitar('Nome *', 'Trufa');
    escolher('Escolher a categoria', 'Outra…');
    fireEvent.change(screen.getByPlaceholderText('Nome da categoria'), { target: { value: 'Importados' } });
    escolher('Escolher a unidade', 'g');
    digitar('Quantidade na embalagem *', '100');
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(m.salvarItem).toHaveBeenCalledTimes(1), ESPERA);
    expect(gravado()).toMatchObject({ categoria: 'Importados', unidade: 'g', preco_embalagem: null });
  });

  it('no formulário de suprimento, o campo "Fator de correção" não existe', async () => {
    abrir('suprimento');
    await linhaDe('Guardanapo');
    await abrirNovo('Novo suprimento');
    expect(screen.getByText('Nome *', { selector: 'span' })).toBeInTheDocument();
    expect(screen.queryByText('Fator de correção')).not.toBeInTheDocument();
  });

  it('excluir passa pela confirmação e chama excluirItem', async () => {
    abrir();
    fireEvent.click(await linhaDe('Cebola'));
    fireEvent.click(await screen.findByRole('button', { name: 'Editar' }, ESPERA));
    await screen.findByRole('dialog', { name: /^Editar alimento/ }, ESPERA);
    fireEvent.click(screen.getByRole('button', { name: 'Excluir' }));
    const confirma = await screen.findByRole('dialog', { name: 'Excluir "Cebola"?' }, ESPERA);
    expect(m.excluirItem).not.toHaveBeenCalled();
    fireEvent.click(within(confirma).getByRole('button', { name: 'Excluir' }));
    await waitFor(() => expect(m.excluirItem).toHaveBeenCalledWith('cebola'), ESPERA);
  });

  it('no buffet, item novo com preço não ganha fonte nem data de preço de base', async () => {
    abrir();
    await linhaDe('Cebola');
    await abrirNovo('Novo alimento');
    digitar('Nome *', 'Alho');
    escolher('Escolher a categoria', 'Hortifrúti');
    escolher('Escolher a unidade', 'kg');
    digitar('Quantidade na embalagem *', '1');
    digitar('Preço da embalagem', '30');
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(m.salvarItem).toHaveBeenCalledTimes(1), ESPERA);
    expect(gravado()).toMatchObject({ empresa_id: 'emp1', preco_embalagem: 30, preco_base_fonte: null, preco_base_data: null });
  });
});

describe('formulário do item na biblioteca (admin)', () => {
  beforeEach(() => {
    estado.isAdmin = true;
    estado.isMember = false;
    estado.canEdit = false;
    m.salvarItem.mockReset();
    m.salvarItem.mockImplementation(async (d) => item({ ...d, id: d.id ?? 'novo' }));
    telaDeComputador(false);
    // Só a data é falsa: os temporizadores de verdade seguem para o waitFor.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 10, 24, 10, 0));
  });
  afterEach(() => {
    vi.useRealTimers();
    estado.isAdmin = false;
  });

  async function editarArroz() {
    abrir();
    fireEvent.click(await linhaDe('Arroz arbóreo'));
    fireEvent.click(await screen.findByRole('button', { name: 'Editar' }, ESPERA));
    await screen.findByRole('dialog', { name: /^Editar alimento/ }, ESPERA);
  }

  it('item novo com preço nasce na biblioteca com o preço de base da Regra 3 e a data de hoje', async () => {
    abrir();
    await linhaDe('Arroz arbóreo');
    await abrirNovo('Novo alimento');
    digitar('Nome *', 'Feijão preto');
    escolher('Escolher a categoria', 'Secos');
    escolher('Escolher a unidade', 'kg');
    digitar('Quantidade na embalagem *', '1');
    digitar('Preço da embalagem', '9,90');
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(m.salvarItem).toHaveBeenCalledTimes(1), ESPERA);
    expect(gravado()).toMatchObject({
      empresa_id: null, preco_embalagem: 9.9, preco_base_fonte: 'Regra 3', preco_base_data: '2026-11-24',
    });
  });

  it('item novo sem preço: fonte e data nulas', async () => {
    abrir();
    await linhaDe('Arroz arbóreo');
    await abrirNovo('Novo alimento');
    digitar('Nome *', 'Lentilha');
    escolher('Escolher a categoria', 'Secos');
    escolher('Escolher a unidade', 'kg');
    digitar('Quantidade na embalagem *', '1');
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(m.salvarItem).toHaveBeenCalledTimes(1), ESPERA);
    expect(gravado()).toMatchObject({ preco_embalagem: null, preco_base_fonte: null, preco_base_data: null });
  });

  it('trocar o preço de um item da biblioteca renova a fonte e a data', async () => {
    await editarArroz();
    digitar('Preço da embalagem', '31,50');
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(m.salvarItem).toHaveBeenCalledTimes(1), ESPERA);
    expect(gravado()).toMatchObject({
      id: 'arroz', empresa_id: null, preco_embalagem: 31.5, preco_base_fonte: 'Regra 3', preco_base_data: '2026-11-24',
    });
  });

  it('sem mexer no preço, a fonte e a data ficam como estavam', async () => {
    await editarArroz();
    digitar('Marca', 'Ferrarini');
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(m.salvarItem).toHaveBeenCalledTimes(1), ESPERA);
    expect(gravado()).toMatchObject({ preco_embalagem: 28.9, preco_base_fonte: 'Regra 3', preco_base_data: '2026-10-01' });
  });

  it('na biblioteca, trocar a embalagem sem mexer no preço mantém a fonte e a data', async () => {
    await editarArroz();
    digitar('Quantidade na embalagem *', '5');
    digitar('Tipo de embalagem', 'saco');
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(m.salvarItem).toHaveBeenCalledTimes(1), ESPERA);
    expect(gravado()).toMatchObject({
      quantidade_embalagem: 5, preco_embalagem: 28.9, preco_base_fonte: 'Regra 3', preco_base_data: '2026-10-01',
    });
  });

  it('apagar o preço deixa preço, fonte e data nulos', async () => {
    await editarArroz();
    digitar('Preço da embalagem', '');
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(m.salvarItem).toHaveBeenCalledTimes(1), ESPERA);
    expect(gravado()).toMatchObject({ preco_embalagem: null, preco_base_fonte: null, preco_base_data: null });
  });
});

describe('painel do item', () => {
  beforeEach(() => {
    estado.isAdmin = false;
    estado.isMember = false;
    estado.canEdit = false;
    telaDeComputador(false);
  });
  afterEach(() => telaDeComputador(false));

  it('clicar numa linha da lista abre o painel com o nome do item', async () => {
    abrir();
    fireEvent.click(await linhaDe('Cebola'));
    // No celular, o painel sobe de baixo (Sheet).
    const painel = await screen.findByRole('dialog', { name: 'Cebola' }, ESPERA);
    expect(within(painel).getByRole('heading', { level: 2, name: 'Cebola' })).toBeInTheDocument();
    expect(within(painel).getByText('Hortifrúti')).toBeInTheDocument();
    expect(within(painel).getByText('HF001')).toBeInTheDocument();
    expect(within(painel).getByText('saco de 20 kg')).toBeInTheDocument();
    expect(within(painel).getByText('Preço por kg')).toBeInTheDocument();
    expect(within(painel).getByText('R$ 6,90')).toBeInTheDocument();
    // Com o espaço comum depois do R$ (o getByText normaliza; o textContent, não).
    expect(painel.textContent).toContain('R$ 6,90');
    expect(within(painel).getByText('1,1')).toBeInTheDocument();
    expect(within(painel).getByRole('button', { name: 'Editar' })).toBeInTheDocument();
  });

  it('no computador, o painel fica na coluna ao lado, sem abrir por cima da lista', async () => {
    telaDeComputador(true);
    abrir();
    fireEvent.click(await linhaDe('Cebola'));
    expect(await screen.findByRole('heading', { level: 2, name: 'Cebola' }, ESPERA)).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Fechar' }));
    await waitFor(() => expect(screen.queryByRole('heading', { level: 2, name: 'Cebola' })).not.toBeInTheDocument());
  });

  it('o membro só de leitura não vê "Editar"', async () => {
    estado.isMember = true;
    abrir();
    fireEvent.click(await linhaDe('Cebola'));
    const painel = await screen.findByRole('dialog', { name: 'Cebola' }, ESPERA);
    expect(within(painel).queryByRole('button', { name: 'Editar' })).not.toBeInTheDocument();
  });

  it('item da biblioteca visto pelo buffet: sem "Editar" e com a etiqueta "da Regra 3"', () => {
    telaDeComputador(true);
    render(
      <PainelDoItem
        item={item({ id: 'b1', empresa_id: null, nome: 'Arroz arbóreo', codigo: 'MPAV014' })}
        podeEditar={false}
        onEditar={() => {}}
        onFechar={() => {}}
      />,
    );
    expect(screen.getByText('da Regra 3')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Editar' })).not.toBeInTheDocument();
    // Item sem preço: "sem preço", nunca R$ 0,00.
    expect(screen.getByText('sem preço')).toBeInTheDocument();
  });
});
