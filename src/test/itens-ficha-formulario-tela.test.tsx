// O formulário da ficha técnica (26/11/2026): "+ Nova ficha" na lista, "Editar ficha" e "Duplicar" na ficha aberta.
// Grava pelo store (cad_salvar_ficha), com o resumo do custo ao vivo; excluir passa pela confirmação e o preparo
// que está em outras fichas não sai.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { toast } from 'sonner';
import { HeaderActionsProvider } from '@/contexts/HeaderActionsContext';
import type { ComponenteDaFicha, FichaTecnica } from '@/itens/dominio/fichas';
import type { ItemComprado, TipoDeItem } from '@/itens/dominio/itens';

vi.setConfig({ testTimeout: 30_000 });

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
  item({ id: 'cebola', nome: 'Cebola', categoria: 'Hortifrúti', preco_embalagem: 6.9, fc: 1 }),
  item({ id: 'suco', tipo: 'bebida', nome: 'Suco de uva', categoria: 'Sucos', unidade: 'L', preco_embalagem: 12 }),
  item({ id: 'guardanapo', tipo: 'suprimento', nome: 'Guardanapo', categoria: 'Descartáveis', unidade: 'und', fc: null }),
  // Da biblioteca: só entra nas fichas da biblioteca.
  item({ id: 'sal', empresa_id: null, nome: 'Sal refinado', categoria: 'Secos', preco_embalagem: 3 }),
];

const FICHAS: FichaTecnica[] = [
  ficha({
    id: 'risoto', nome: 'Risoto de limão', categoria: 'Risotos', descricao: 'Cremoso.',
    rendimento_quantidade: 5, rendimento_unidade: 'kg', porcao_quantidade: 0.18, fator_correcao: 1.1,
    passos: ['Refogue a cebola.', 'Junte o arroz.'], observacoes: 'Servir quente.', estimada: false,
  }),
  ficha({ id: 'sopa', nome: 'Sopa de legumes', categoria: 'Sopas', rendimento_quantidade: 3, porcao_quantidade: 0.3 }),
  // Está em duas fichas (risoto e sopa): não dá para excluir.
  ficha({ id: 'caldo', tipo: 'preparo', nome: 'Caldo de legumes', categoria: 'Caldos e fundos', rendimento_quantidade: 4, rendimento_unidade: 'L' }),
  // Não está em ficha nenhuma.
  ficha({ id: 'molho', tipo: 'preparo', nome: 'Molho branco', categoria: 'Molhos', rendimento_quantidade: 2, rendimento_unidade: 'L' }),
  // Preparo da biblioteca: o buffet não escolhe; o admin, sim.
  ficha({ id: 'fundo', empresa_id: null, tipo: 'preparo', nome: 'Fundo escuro', categoria: 'Caldos e fundos', rendimento_quantidade: 1, rendimento_unidade: 'L' }),
];

const COMPONENTES: ComponenteDaFicha[] = [
  linha('risoto', { item_id: 'arroz', quantidade: 1.2, unidade: 'kg' }),
  linha('risoto', { preparo_id: 'caldo', quantidade: 2, unidade: 'L' }),
  linha('sopa', { preparo_id: 'caldo', quantidade: 1, unidade: 'L' }),
  linha('caldo', { item_id: 'cebola', quantidade: 2, unidade: 'kg' }),
  linha('molho', { item_id: 'cebola', quantidade: 0.2, unidade: 'kg' }),
  linha('fundo', { item_id: 'cebola', quantidade: 0.5, unidade: 'kg' }),
];

// `apagadas`: as fichas que o teste já excluiu somem da próxima leitura (como no banco).
const m = vi.hoisted(() => ({ salvarFicha: vi.fn(), excluirFicha: vi.fn(), apagadas: new Set<string>(), atrasoDosComponentes: 0 }));

vi.mock('@/itens/dados/store', () => ({
  listarItens: vi.fn(async (tipo: TipoDeItem) => ITENS.filter((i) => i.tipo === tipo)),
  listarLigacoes: vi.fn(async () => []),
  salvarItem: vi.fn(), excluirItem: vi.fn(), ligarFornecedor: vi.fn(), desligarFornecedor: vi.fn(),
  tornarPreferencial: vi.fn(),
}));
// Devolve TODAS as fichas para qualquer dono: a tela é que filtra as do dono certo.
vi.mock('@/itens/dados/fichas-store', () => ({
  listarFichas: vi.fn(async () => FICHAS.filter((f) => !m.apagadas.has(f.id))),
  listarComponentes: vi.fn(async () => {
    if (m.atrasoDosComponentes) await new Promise((r) => setTimeout(r, m.atrasoDosComponentes));
    return COMPONENTES.filter((c) => !m.apagadas.has(c.ficha_id));
  }),
  salvarFicha: m.salvarFicha,
  excluirFicha: m.excluirFicha,
}));
vi.mock('@/lib/crm-store', () => ({
  getMinhaEmpresa: vi.fn(async () => 'emp1'),
  listarFornecedores: vi.fn(async () => []),
}));

const { default: FichasPage } = await import('@/pages/itens/FichasPage');
const { default: FichaPage } = await import('@/pages/itens/FichaPage');
const ESPERA = { timeout: 8000 };

function Endereco() {
  return <output data-testid="endereco">{useLocation().pathname}</output>;
}

function abrir(caminho: string) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <HeaderActionsProvider>
        <MemoryRouter initialEntries={[caminho]}>
          <Endereco />
          <Routes>
            <Route path="/itens/fichas" element={<FichasPage tipo="prato" />} />
            <Route path="/itens/preparos" element={<FichasPage tipo="preparo" />} />
            <Route path="/itens/fichas/:id" element={<FichaPage />} />
          </Routes>
        </MemoryRouter>
      </HeaderActionsProvider>
    </QueryClientProvider>,
  );
}

const endereco = () => screen.getByTestId('endereco').textContent;

/** O campo de texto do `Campo` com este rótulo. */
const entrada = (rotulo: string) =>
  screen.getByText(rotulo, { selector: 'span' }).closest('label')!.querySelector('input, textarea') as HTMLInputElement;

const digitar = (rotulo: string, valor: string) => fireEvent.change(entrada(rotulo), { target: { value: valor } });
const digitarEm = (nome: string, valor: string) => fireEvent.change(screen.getByLabelText(nome), { target: { value: valor } });

/** Abre um `FiltroDropdown` pelo teclado (o jsdom não tem PointerEvent). */
const abrirLista = (titulo: string) => fireEvent.keyDown(screen.getByTitle(titulo), { key: 'Enter' });

function escolher(titulo: string, opcao: string) {
  abrirLista(titulo);
  fireEvent.click(screen.getByRole('menuitemcheckbox', { name: opcao }));
}

/** Os nomes das opções do menu aberto. */
const opcoes = () => screen.getAllByRole('menuitemcheckbox').map((o) => o.textContent);

async function abrirNovaFicha() {
  abrir('/itens/fichas');
  await screen.findByText('Risoto de limão', {}, ESPERA);
  fireEvent.click(screen.getAllByRole('button', { name: /Nova ficha/ })[0]);
  return screen.findByRole('dialog', { name: /^Nova ficha/ }, ESPERA);
}

async function abrirFicha(id: string, nome: string, botao: RegExp) {
  abrir(`/itens/fichas/${id}`);
  await screen.findByRole('heading', { level: 2, name: nome }, ESPERA);
  fireEvent.click(screen.getByRole('button', { name: botao }));
  return screen.findByRole('dialog', { name: botao.test('Duplicar') ? /^Nova/ : /^Editar/ }, ESPERA);
}

/** O risoto do exemplo: arroz 1,2 kg, rende 5 kg, porção 0,18. */
function preencherRisoto() {
  digitar('Nome *', 'Risoto de limão');
  escolher('Escolher a categoria', 'Risotos');
  escolher('Escolher o item da linha 1', 'Arroz arbóreo');
  digitarEm('Quantidade da linha 1', '1,2');
  digitar('Rendimento *', '5');
  escolher('Unidade do rendimento', 'kg');
  digitar('Porção por convidado', '0,18');
  digitarEm('Passo 1', 'Refogue a cebola.');
}

const salvar = () => fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
const gravado = () => m.salvarFicha.mock.calls[0][0];
const linhasGravadas = () => m.salvarFicha.mock.calls[0][1];

describe('formulário da ficha técnica', () => {
  beforeEach(() => {
    estado.isAdmin = false;
    estado.isMember = false;
    estado.canEdit = false;
    m.salvarFicha.mockReset();
    m.excluirFicha.mockReset();
    m.salvarFicha.mockResolvedValue('nova1');
    m.excluirFicha.mockResolvedValue(undefined);
    m.apagadas.clear();
    m.atrasoDosComponentes = 0;
    vi.mocked(toast.error).mockClear();
  });

  it('"Nova ficha": o risoto grava a ficha e a linha do arroz, e abre a ficha criada', async () => {
    await abrirNovaFicha();
    preencherRisoto();
    salvar();

    await waitFor(() => expect(m.salvarFicha).toHaveBeenCalledTimes(1), ESPERA);
    expect(gravado()).toMatchObject({
      nome: 'Risoto de limão', categoria: 'Risotos', tipo: 'prato', rendimento_quantidade: 5, rendimento_unidade: 'kg',
      porcao_quantidade: 0.18, passos: ['Refogue a cebola.'], estimada: true,
    });
    expect(gravado()).toMatchObject({
      empresa_id: 'emp1', fator_correcao: 1, descricao: null, observacoes: null, ativo: true,
    });
    expect(gravado().id).toBeUndefined();
    expect(linhasGravadas()).toEqual([{ item_id: 'arroz', preparo_id: null, quantidade: 1.2, unidade: 'kg' }]);
    await waitFor(() => expect(endereco()).toBe('/itens/fichas/nova1'), ESPERA);
  });

  it('"0.180" na porção grava 0.18', async () => {
    await abrirNovaFicha();
    preencherRisoto();
    digitar('Porção por convidado', '0.180');
    salvar();
    await waitFor(() => expect(m.salvarFicha).toHaveBeenCalledTimes(1), ESPERA);
    expect(gravado().porcao_quantidade).toBe(0.18);
  });

  it('gravar sem linha mostra "Inclua pelo menos um item ou preparo." e não chama o store', async () => {
    await abrirNovaFicha();
    digitar('Nome *', 'Risoto de limão');
    escolher('Escolher a categoria', 'Risotos');
    digitar('Rendimento *', '5');
    salvar();
    expect(await screen.findByText('Inclua pelo menos um item ou preparo.', {}, ESPERA)).toBeInTheDocument();
    expect(m.salvarFicha).not.toHaveBeenCalled();
  });

  it('a lista de escolha tem alimentos, bebidas e os preparos do buffet, sem suprimento nem preparo da biblioteca', async () => {
    await abrirNovaFicha();
    abrirLista('Escolher o item da linha 1');
    expect(screen.getByText('Itens')).toBeInTheDocument();
    expect(screen.getAllByText('Preparos').filter((e) => !e.closest('nav'))).toHaveLength(1);
    expect(opcoes()).toEqual(['Arroz arbóreo', 'Cebola', 'Suco de uva', 'Caldo de legumes', 'Molho branco']);
    // A busca filtra dentro do menu.
    fireEvent.change(screen.getByPlaceholderText('Buscar…'), { target: { value: 'molho' } });
    expect(opcoes()).toEqual(['Molho branco']);
    // O preparo escolhido vira preparo_id, na unidade do rendimento dele.
    fireEvent.click(screen.getByRole('menuitemcheckbox', { name: 'Molho branco' }));
    digitar('Nome *', 'Lasanha');
    escolher('Escolher a categoria', 'Risotos');
    digitarEm('Quantidade da linha 1', '0,5');
    digitar('Rendimento *', '3');
    salvar();
    await waitFor(() => expect(m.salvarFicha).toHaveBeenCalledTimes(1), ESPERA);
    expect(linhasGravadas()).toEqual([{ item_id: null, preparo_id: 'molho', quantidade: 0.5, unidade: 'L' }]);
  });

  it('editar um preparo: a própria ficha não aparece na lista de escolha e grava com o id e o dono dela', async () => {
    await abrirFicha('caldo', 'Caldo de legumes', /Editar ficha/);
    expect(entrada('Nome *').value).toBe('Caldo de legumes');
    // A linha que já existia vem com a quantidade e a unidade dela.
    expect(screen.getByLabelText('Quantidade da linha 1')).toHaveValue('2');
    fireEvent.click(screen.getByRole('button', { name: /Incluir linha/ }));
    abrirLista('Escolher o item da linha 2');
    expect(opcoes()).toEqual(['Arroz arbóreo', 'Cebola', 'Suco de uva', 'Molho branco']);
    fireEvent.click(screen.getByRole('menuitemcheckbox', { name: 'Molho branco' }));
    digitarEm('Quantidade da linha 2', '1');
    salvar();
    await waitFor(() => expect(m.salvarFicha).toHaveBeenCalledTimes(1), ESPERA);
    expect(gravado()).toMatchObject({
      id: 'caldo', empresa_id: 'emp1', tipo: 'preparo', nome: 'Caldo de legumes', rendimento_quantidade: 4, rendimento_unidade: 'L',
    });
    expect(linhasGravadas()).toEqual([
      { item_id: 'cebola', preparo_id: null, quantidade: 2, unidade: 'kg' },
      { item_id: null, preparo_id: 'molho', quantidade: 1, unidade: 'L' },
    ]);
  });

  it('mover a linha para cima e tirar uma linha mudam a ordem gravada', async () => {
    await abrirFicha('risoto', 'Risoto de limão', /Editar ficha/);
    fireEvent.click(screen.getByRole('button', { name: 'Subir a linha 2' }));
    fireEvent.click(screen.getByRole('button', { name: /Incluir linha/ }));
    escolher('Escolher o item da linha 3', 'Cebola');
    digitarEm('Quantidade da linha 3', '0,3');
    fireEvent.click(screen.getByRole('button', { name: 'Tirar a linha 2' }));
    salvar();
    await waitFor(() => expect(m.salvarFicha).toHaveBeenCalledTimes(1), ESPERA);
    expect(linhasGravadas()).toEqual([
      { item_id: null, preparo_id: 'caldo', quantidade: 2, unidade: 'L' },
      { item_id: 'cebola', preparo_id: null, quantidade: 0.3, unidade: 'kg' },
    ]);
    // Editar grava a ficha inteira, com o que não mudou.
    expect(gravado()).toMatchObject({
      id: 'risoto', descricao: 'Cremoso.', observacoes: 'Servir quente.', fator_correcao: 1.1, estimada: false,
      passos: ['Refogue a cebola.', 'Junte o arroz.'],
    });
  });

  it('o resumo ao vivo mostra o custo por convidado enquanto se digita', async () => {
    const dialogo = await abrirNovaFicha();
    preencherRisoto();
    // 1,2 kg × R$ 28,90 = R$ 34,68; ÷ 5 kg = R$ 6,94 o kg; × 0,18 = R$ 1,25 por convidado.
    const resumo = within(within(dialogo).getByText('Custo por convidado').closest('[data-resumo]') as HTMLElement);
    expect(resumo.getByText('R$ 34,68')).toBeInTheDocument();
    expect(resumo.getByText('R$ 6,94')).toBeInTheDocument();
    expect(resumo.getByText('R$ 1,25')).toBeInTheDocument();
    digitar('Porção por convidado', '0,2');
    expect(resumo.getByText('R$ 1,39')).toBeInTheDocument();
    // E o custo da linha, na própria linha.
    expect(within(dialogo).getByTestId('custo-da-linha-1')).toHaveTextContent('R$ 34,68');
    expect(within(dialogo).queryByText(/NaN|Infinity/)).not.toBeInTheDocument();
  });

  it('"Duplicar" abre com "(cópia)" no nome, tudo copiado, e grava sem id', async () => {
    await abrirFicha('risoto', 'Risoto de limão', /Duplicar/);
    expect(entrada('Nome *').value).toBe('Risoto de limão (cópia)');
    salvar();
    await waitFor(() => expect(m.salvarFicha).toHaveBeenCalledTimes(1), ESPERA);
    expect(gravado().id).toBeUndefined();
    expect(gravado()).toMatchObject({
      nome: 'Risoto de limão (cópia)', empresa_id: 'emp1', tipo: 'prato', categoria: 'Risotos', rendimento_quantidade: 5,
      porcao_quantidade: 0.18, fator_correcao: 1.1, passos: ['Refogue a cebola.', 'Junte o arroz.'], descricao: 'Cremoso.',
    });
    expect(linhasGravadas()).toEqual([
      { item_id: 'arroz', preparo_id: null, quantidade: 1.2, unidade: 'kg' },
      { item_id: null, preparo_id: 'caldo', quantidade: 2, unidade: 'L' },
    ]);
    await waitFor(() => expect(endereco()).toBe('/itens/fichas/nova1'), ESPERA);
  });

  it('preparo em uso: o botão de excluir fica desligado com a mensagem', async () => {
    const dialogo = await abrirFicha('caldo', 'Caldo de legumes', /Editar ficha/);
    expect(within(dialogo).getByRole('button', { name: /Excluir/ })).toBeDisabled();
    expect(within(dialogo).getByText('Este preparo está em 2 fichas.')).toBeInTheDocument();
  });

  it('excluir um preparo fora de uso passa pela confirmação e volta para a lista dos preparos', async () => {
    const dialogo = await abrirFicha('molho', 'Molho branco', /Editar ficha/);
    fireEvent.click(within(dialogo).getByRole('button', { name: /Excluir/ }));
    const confirma = await screen.findByRole('dialog', { name: 'Excluir "Molho branco"?' }, ESPERA);
    expect(m.excluirFicha).not.toHaveBeenCalled();
    fireEvent.click(within(confirma).getByRole('button', { name: 'Excluir' }));
    await waitFor(() => expect(m.excluirFicha).toHaveBeenCalledWith('molho'), ESPERA);
    await waitFor(() => expect(endereco()).toBe('/itens/preparos'), ESPERA);
  });

  it('depois de excluir, "Ficha não encontrada." nunca aparece (sai da ficha antes de a lista nova chegar)', async () => {
    m.excluirFicha.mockImplementation(async (id: string) => { m.apagadas.add(id); });
    // as duas leituras não voltam juntas: as fichas chegam antes dos componentes
    m.atrasoDosComponentes = 400;
    const { listarFichas } = await import('@/itens/dados/fichas-store');
    const dialogo = await abrirFicha('molho', 'Molho branco', /Editar ficha/);
    let piscou = false;
    const vigia = new MutationObserver(() => {
      if (document.body.textContent?.includes('Ficha não encontrada.')) piscou = true;
    });
    vigia.observe(document.body, { childList: true, subtree: true, characterData: true });
    const leiturasAntes = vi.mocked(listarFichas).mock.calls.length;
    try {
      fireEvent.click(within(dialogo).getByRole('button', { name: /Excluir/ }));
      const confirma = await screen.findByRole('dialog', { name: 'Excluir "Molho branco"?' }, ESPERA);
      fireEvent.click(within(confirma).getByRole('button', { name: 'Excluir' }));
      await waitFor(() => expect(endereco()).toBe('/itens/preparos'), ESPERA);
      // a lista nova (sem o molho) chegou e foi desenhada
      await waitFor(() => expect(vi.mocked(listarFichas).mock.calls.length).toBeGreaterThan(leiturasAntes), ESPERA);
      await waitFor(() => expect(screen.queryByText('Molho branco')).not.toBeInTheDocument(), ESPERA);
      expect(document.body.textContent).not.toContain('Ficha não encontrada.');
      expect(piscou).toBe(false);
    } finally {
      vigia.disconnect();
    }
  });

  it('o banco recusa a exclusão (23503): a mensagem amigável, sem sair da ficha', async () => {
    m.excluirFicha.mockRejectedValue({ code: '23503', message: 'violates foreign key constraint' });
    const dialogo = await abrirFicha('molho', 'Molho branco', /Editar ficha/);
    fireEvent.click(within(dialogo).getByRole('button', { name: /Excluir/ }));
    const confirma = await screen.findByRole('dialog', { name: 'Excluir "Molho branco"?' }, ESPERA);
    fireEvent.click(within(confirma).getByRole('button', { name: 'Excluir' }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Este preparo está em alguma ficha.'), ESPERA);
    expect(endereco()).toBe('/itens/fichas/molho');
  });

  it('ficha nova não tem "Excluir"', async () => {
    const dialogo = await abrirNovaFicha();
    expect(within(dialogo).queryByRole('button', { name: /Excluir/ })).not.toBeInTheDocument();
  });

  it('no preparo, porção e fator de correção não aparecem', async () => {
    await abrirFicha('molho', 'Molho branco', /Editar ficha/);
    expect(screen.queryByText('Porção por convidado', { selector: 'span' })).not.toBeInTheDocument();
    expect(screen.queryByText('Fator de correção', { selector: 'span' })).not.toBeInTheDocument();
  });

  it('a porção mostra a unidade do rendimento ao lado do campo, e ela acompanha a troca da unidade', async () => {
    await abrirFicha('risoto', 'Risoto de limão', /Editar ficha/);
    const sufixo = () => entrada('Porção por convidado').parentElement!.querySelector('[data-sufixo]')?.textContent;
    expect(sufixo()).toBe('kg');
    escolher('Unidade do rendimento', 'g');
    expect(sufixo()).toBe('g');
    escolher('Unidade do rendimento', 'L');
    expect(sufixo()).toBe('L');
  });

  it('"Ficha conferida" ligado grava estimada falso', async () => {
    await abrirNovaFicha();
    preencherRisoto();
    fireEvent.click(screen.getByRole('switch', { name: 'Ficha conferida' }));
    salvar();
    await waitFor(() => expect(m.salvarFicha).toHaveBeenCalledTimes(1), ESPERA);
    expect(gravado().estimada).toBe(false);
  });
});

describe('formulário da ficha na biblioteca (admin)', () => {
  beforeEach(() => {
    estado.isAdmin = true;
    m.salvarFicha.mockReset();
    m.salvarFicha.mockResolvedValue('nova2');
  });

  it('a ficha nova grava com empresa_id null e só escolhe itens e preparos da biblioteca', async () => {
    abrir('/itens/fichas');
    await screen.findByText('Risoto de limão', {}, ESPERA);
    fireEvent.click(screen.getAllByRole('button', { name: /Nova ficha/ })[0]);
    await screen.findByRole('dialog', { name: /^Nova ficha/ }, ESPERA);
    abrirLista('Escolher o item da linha 1');
    expect(opcoes()).toEqual(['Sal refinado', 'Fundo escuro']);
    fireEvent.click(screen.getByRole('menuitemcheckbox', { name: 'Sal refinado' }));
    digitar('Nome *', 'Salada');
    escolher('Escolher a categoria', 'Saladas');
    digitarEm('Quantidade da linha 1', '0,01');
    digitar('Rendimento *', '1');
    salvar();
    await waitFor(() => expect(m.salvarFicha).toHaveBeenCalledTimes(1), ESPERA);
    expect(gravado().empresa_id).toBeNull();
    expect(linhasGravadas()).toEqual([{ item_id: 'sal', preparo_id: null, quantidade: 0.01, unidade: 'kg' }]);
  });
});
