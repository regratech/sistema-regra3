// A lista dos orçamentos (Precificação): os padrões do buffet num menu só,
// "Padrões" (19/10/2026), com a janela dos cardápios prontos, onde se renomeia
// e se exclui. Pedido da dona, 19/10/2026 ("opção de criar cardápio aqui
// também"): a janela também cria o cardápio e troca os pratos dele, com a
// mesma janela de escolher pratos do orçamento.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { HeaderActionsProvider } from '@/contexts/HeaderActionsContext';
import type { Receita } from '@/lib/produtos';

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() } }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: {}, cal: () => ({}), db: () => ({}) }));
vi.mock('@/hooks/use-precificacao-escopo', () => ({
  usePrecificacaoEscopo: () => ({
    isAdmin: false, empresaId: 'emp1', podeEditar: true, pronto: true, carregando: false, erro: null, simulando: false, seletor: null,
  }),
}));

// As receitas da base que a janela de escolher mostra (Almoço/Jantar).
const receita = (id: string, nome: string, categoria: string, porcao: number): Receita => ({
  id, empresa_id: null, nome, categoria, medida: 'g', porcao, fator_correcao: 1, rendimento: 1000, custo_medio: 20,
  custo_em: null, ficha_estimada: false, observacoes: null, ativo: true, criado_em: '', atualizado_em: '',
});
const RECEITAS: Receita[] = [receita('risoto', 'Risoto de limão', 'Risotos', 120), receita('salada', 'Salada verde', 'Saladas', 80)];
const SEM_ITENS: never[] = [];
const PRECOS = { produtos: [], porProduto: new Map(), regiao: null, carregando: false };
vi.mock('@/hooks/use-produtos', () => ({
  useProdutosEscopo: () => ({ isAdmin: false, empresaId: 'emp1', podeEditar: true, pronto: true, carregando: false, erro: null }),
  useReceitas: () => ({ data: RECEITAS }),
  useItensDasFichas: () => ({ data: SEM_ITENS }),
  usePrecosDeReferencia: () => PRECOS,
}));

const PRATO = { receita_id: 'risoto', nome: 'Risoto de limão', categoria: 'Risotos', medida: 'g', porcao: 120, fator_correcao: 1 };
const NOME_REPETIDO = 'Já existe um cardápio pronto com esse nome.';
let cardapios: unknown[] = [];
const renomear = vi.fn(async (..._a: unknown[]) => {});
const excluir = vi.fn(async (..._a: unknown[]) => {});
const salvar = vi.fn(async (..._a: unknown[]): Promise<unknown> => ({ id: 'novo', nome: 'Festa', itens: [] }));
vi.mock('@/lib/precificacao-store', async (original) => ({
  ...(await original<typeof import('@/lib/precificacao-store')>()),
  listarOrcamentos: vi.fn(async () => []),
  listarCardapiosProntos: vi.fn(async () => cardapios),
  renomearCardapioPronto: (...a: unknown[]) => renomear(...a),
  excluirCardapioPronto: (...a: unknown[]) => excluir(...a),
  salvarCardapioPronto: (...a: unknown[]) => salvar(...a),
}));

const { default: PrecificacaoPage } = await import('@/pages/produtos/PrecificacaoPage');
const ESPERA = { timeout: 8000 };

function abrirJanela() {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <HeaderActionsProvider>
        <MemoryRouter><PrecificacaoPage /></MemoryRouter>
      </HeaderActionsProvider>
    </QueryClientProvider>,
  );
}
const abrirCardapios = async () => {
  fireEvent.keyDown(await screen.findByRole('button', { name: 'Padrões' }, ESPERA), { key: 'Enter' });
  const itens = (await screen.findAllByRole('menuitem', {}, ESPERA)).map((i) => i.textContent?.trim());
  expect(itens).toEqual(['Equipe padrão', 'Padrões do orçamento', 'Perfil nas propostas', 'Cardápios prontos']);
  fireEvent.click(screen.getByRole('menuitem', { name: /Cardápios prontos/ }));
  return within(await screen.findByRole('dialog', {}, ESPERA));
};

describe('cardápios prontos na lista dos orçamentos', { timeout: 60_000 }, () => {
  beforeEach(() => {
    renomear.mockClear();
    excluir.mockClear();
    salvar.mockReset();
    salvar.mockImplementation(async () => ({ id: 'novo', nome: 'Festa', itens: [] }));
    cardapios = [
      { id: 'c1', empresa_id: 'emp1', nome: 'Premium', ordem: 0, criado_em: '', atualizado_em: '2026-10-19T10:00:00Z',
        itens: [PRATO, { ...PRATO, receita_id: 'salada', nome: 'Salada', categoria: 'Saladas' }] },
      // O Pro sai com o Modelo 02 (o id modelo-01) desde 19/10/2026.
      { id: 'c2', empresa_id: 'emp1', nome: 'Pro', ordem: 0, criado_em: '', atualizado_em: '2026-10-18T10:00:00Z', itens: [PRATO], layout: 'modelo-01' },
    ];
  });

  it('o menu Padrões abre a janela; renomear trava vazio ou repetido e grava o nome novo', async () => {
    abrirJanela();
    const janela = await abrirCardapios();
    expect(await janela.findByText('Premium', {}, ESPERA)).toBeInTheDocument();
    expect(janela.getByText('2 pratos · Risotos e Saladas')).toBeInTheDocument();
    expect(janela.getByText('19/10/2026')).toBeInTheDocument();

    fireEvent.click(janela.getByRole('button', { name: 'Renomear Premium' }));
    const campo = janela.getByLabelText('Nome do cardápio');
    fireEvent.change(campo, { target: { value: '  ' } });
    expect(campo.className).toContain('!border-destructive');
    expect(janela.getByRole('button', { name: 'Salvar o nome' })).toBeDisabled();
    fireEvent.change(campo, { target: { value: 'pro' } });
    expect(janela.getByRole('button', { name: 'Salvar o nome' })).toBeDisabled();
    fireEvent.change(campo, { target: { value: 'Super premium' } });
    fireEvent.click(janela.getByRole('button', { name: 'Salvar o nome' }));
    await waitFor(() => expect(renomear).toHaveBeenCalledWith('c1', 'Super premium'), ESPERA);
  });

  it('excluir pergunta antes', async () => {
    abrirJanela();
    const janela = await abrirCardapios();
    fireEvent.click(await janela.findByRole('button', { name: 'Excluir Pro' }, ESPERA));
    expect(await screen.findByText('Excluir o cardápio "Pro"?', {}, ESPERA)).toBeInTheDocument();
    expect(excluir).not.toHaveBeenCalled();
    fireEvent.click(screen.getAllByRole('button', { name: 'Excluir' }).at(-1)!);
    await waitFor(() => expect(excluir).toHaveBeenCalledWith('c2'), ESPERA);
  });

  it('sem cardápio, a janela explica onde ele nasce', async () => {
    cardapios = [];
    abrirJanela();
    const janela = await abrirCardapios();
    expect(await janela.findByText('Nenhum cardápio pronto ainda', {}, ESPERA)).toBeInTheDocument();
    expect(janela.getByRole('button', { name: 'Como criar um cardápio pronto' })).toBeInTheDocument();
    // Dá para criar dali mesmo (19/10/2026): em cima e no vazio.
    expect(janela.getAllByRole('button', { name: 'Novo cardápio' })).toHaveLength(2);
  });

  it('novo cardápio: nome, pratos pela janela de escolher e a porção mudada', async () => {
    abrirJanela();
    const lista = await abrirCardapios();
    await lista.findByText('Premium', {}, ESPERA);
    fireEvent.click(lista.getByRole('button', { name: 'Novo cardápio' }));
    const janela = within(await screen.findByRole('dialog', {}, ESPERA));
    expect(janela.getByRole('heading', { name: /Novo cardápio/ })).toBeInTheDocument();
    fireEvent.change(janela.getByLabelText('Nome do cardápio'), { target: { value: 'Festa' } });

    fireEvent.click(janela.getByRole('button', { name: /Escolher os pratos/ }));
    const escolher = within(await screen.findByRole('dialog', { name: 'Escolher pratos' }, ESPERA));
    fireEvent.click(escolher.getByRole('button', { name: /^Risotos/ }));
    fireEvent.click(escolher.getByRole('button', { name: /Risoto de limão/ }));
    fireEvent.click(escolher.getByRole('button', { name: /^Saladas/ }));
    fireEvent.click(escolher.getByRole('button', { name: /Salada verde/ }));
    fireEvent.click(escolher.getByRole('button', { name: 'Adicionar 2 pratos' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Escolher pratos' })).not.toBeInTheDocument(), ESPERA);

    const editor = within(await screen.findByRole('dialog', {}, ESPERA));
    // Agrupados na ordem do cardápio: saladas antes dos risotos.
    const pratos = within(editor.getByRole('list', { name: 'Pratos do cardápio' }));
    expect(pratos.getAllByText(/Salada verde|Risoto de limão/).map((e) => e.textContent)).toEqual(['Salada verde', 'Risoto de limão']);
    expect(editor.getByText('2 pratos')).toBeInTheDocument();
    const porcao = editor.getByLabelText('Porção de Risoto de limão');
    expect(porcao).toHaveValue('120');
    fireEvent.change(porcao, { target: { value: '150' } });

    fireEvent.click(editor.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(salvar).toHaveBeenCalledTimes(1), ESPERA);
    expect(salvar).toHaveBeenCalledWith('emp1', {
      id: null,
      nome: 'Festa',
      itens: [
        { receita_id: 'risoto', nome: 'Risoto de limão', categoria: 'Risotos', medida: 'g', porcao: 150, fator_correcao: 1 },
        { receita_id: 'salada', nome: 'Salada verde', categoria: 'Saladas', medida: 'g', porcao: 80, fator_correcao: 1 },
      ],
      layout: null,
    });
    // Gravado, volta para a lista.
    expect(await screen.findByRole('heading', { name: /Cardápios prontos/ }, ESPERA)).toBeInTheDocument();
  });

  it('o Salvar trava sem nome, com nome repetido e sem pratos', async () => {
    abrirJanela();
    const lista = await abrirCardapios();
    await lista.findByText('Premium', {}, ESPERA);
    fireEvent.click(lista.getByRole('button', { name: 'Novo cardápio' }));
    const editor = within(await screen.findByRole('dialog', {}, ESPERA));
    const salvarBtn = editor.getByRole('button', { name: 'Salvar' });
    const campo = editor.getByLabelText('Nome do cardápio');
    expect(salvarBtn).toBeDisabled();
    expect(salvarBtn.parentElement).toHaveAttribute('title', 'Preencha os campos com borda vermelha');
    expect(campo.closest('label')).toHaveAttribute('data-falta', 'true');

    fireEvent.change(campo, { target: { value: 'pro' } });
    expect(editor.getByText(NOME_REPETIDO)).toBeInTheDocument();
    expect(salvarBtn).toBeDisabled();

    fireEvent.change(campo, { target: { value: 'Festa' } });
    expect(campo.closest('label')).not.toHaveAttribute('data-falta');
    expect(salvarBtn).toBeDisabled();
    expect(salvarBtn.parentElement).toHaveAttribute('title', 'Escolha os pratos');
    fireEvent.click(salvarBtn);
    expect(salvar).not.toHaveBeenCalled();
  });

  it('editar pratos abre o cardápio preenchido e grava com o id', async () => {
    abrirJanela();
    const lista = await abrirCardapios();
    fireEvent.click(await lista.findByRole('button', { name: 'Editar os pratos de Premium' }, ESPERA));
    const editor = within(await screen.findByRole('dialog', {}, ESPERA));
    expect(editor.getByRole('heading', { name: /Editar cardápio/ })).toBeInTheDocument();
    expect(editor.getByLabelText('Nome do cardápio')).toHaveValue('Premium');
    expect(editor.getByLabelText('Porção de Risoto de limão')).toHaveValue('120');
    expect(editor.getByLabelText('Porção de Salada')).toHaveValue('120');
    fireEvent.click(editor.getByRole('button', { name: 'Tirar Salada do cardápio' }));
    expect(editor.getByText('1 prato')).toBeInTheDocument();
    fireEvent.click(editor.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(salvar).toHaveBeenCalledWith('emp1', { id: 'c1', nome: 'Premium', itens: [PRATO], layout: null }), ESPERA);
  });

  // Pedido da dona, 19/10/2026: "escolher o modelo de layout que ele vai usar
  // ou se vai usar o resumido".
  it('o layout da proposta: etiqueta na lista, abre no editor e é gravado', async () => {
    abrirJanela();
    const lista = await abrirCardapios();
    await lista.findByText('Pro', {}, ESPERA);
    // Só o Pro tem layout: a etiqueta com o nome do modelo.
    expect(lista.getAllByTitle('Layout da proposta').map((e) => e.textContent)).toEqual(['Modelo 02']);

    fireEvent.click(lista.getByRole('button', { name: 'Editar os pratos de Pro' }));
    const editor = within(await screen.findByRole('dialog', {}, ESPERA));
    const campo = within(editor.getByText('Layout da proposta').closest('label')!);
    const combo = campo.getByRole('combobox');
    expect(combo).toHaveTextContent('Modelo 02 · A4 vertical, branco e verde');
    fireEvent.click(combo);
    // Os 4 modelos, o resumo e o sem preferência.
    const opcoes = (await screen.findAllByRole('option', {}, ESPERA)).map((o) => o.textContent?.trim());
    expect(opcoes).toEqual([
      'Sem preferência', 'Modelo 01 · A4 vertical, carta com fotos', 'Modelo 02 · A4 vertical, branco e verde',
      'Modelo 03 · A4 vertical, verde-petróleo e dourado', 'Modelo 04 · Horizontal 16:9, preto e branco', 'Resumo do evento',
    ]);
    fireEvent.click(screen.getByRole('option', { name: /Resumo do evento/ }));
    expect(combo).toHaveTextContent('Resumo do evento');
    fireEvent.click(editor.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(salvar).toHaveBeenCalledWith('emp1', { id: 'c2', nome: 'Pro', itens: [PRATO], layout: 'resumo' }), ESPERA);
  });

  it('o nome repetido que o banco recusa aparece no campo', async () => {
    salvar.mockImplementation(async () => { throw new Error(NOME_REPETIDO); });
    abrirJanela();
    const lista = await abrirCardapios();
    fireEvent.click(await lista.findByRole('button', { name: 'Editar os pratos de Pro' }, ESPERA));
    const editor = within(await screen.findByRole('dialog', {}, ESPERA));
    fireEvent.change(editor.getByLabelText('Nome do cardápio'), { target: { value: 'Clássico' } });
    fireEvent.click(editor.getByRole('button', { name: 'Salvar' }));
    expect(await editor.findByText(NOME_REPETIDO, {}, ESPERA)).toBeInTheDocument();
    expect(salvar).toHaveBeenCalledWith('emp1', { id: 'c2', nome: 'Clássico', itens: [PRATO], layout: 'modelo-01' });
    expect(editor.getByLabelText('Nome do cardápio').closest('label')).toHaveAttribute('data-falta', 'true');
    expect(editor.getByRole('button', { name: 'Salvar' })).toBeDisabled();
  });
});
