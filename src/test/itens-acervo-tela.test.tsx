// A tela do Acervo de materiais (27/11/2026): lista por subcategoria com a
// miniatura da foto, o preço de compra e o de locação; o painel ao lado; o
// formulário com a foto (escolher, trocar, tirar) e o preço de locação ao vivo.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, within, waitFor } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { HeaderActionsProvider } from '@/contexts/HeaderActionsContext';
import type { DadosDoAcervo, ItemDeAcervo } from '@/itens/dominio/acervo';

vi.setConfig({ testTimeout: 20_000 });

const estado = vi.hoisted(() => ({ isAdmin: false, isMember: false, canEdit: false }));

vi.mock('@/integrations/supabase/client', () => ({ supabase: {}, cal: () => ({}), db: () => ({}) }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));
vi.mock('@/hooks/use-is-admin', () => ({ useIsAdmin: () => ({ isAdmin: estado.isAdmin, loading: false }) }));
vi.mock('@/hooks/use-membership', () => ({
  useMembership: () => ({ isMember: estado.isMember, canEdit: estado.canEdit, loading: false }),
}));
vi.mock('@/lib/produtos-store', () => ({ getMinhaEmpresaProdutos: vi.fn(async () => 'emp1') }));

const avisos = vi.hoisted(() => ({ sucesso: vi.fn(), erro: vi.fn() }));
vi.mock('sonner', () => ({ toast: { success: avisos.sucesso, error: avisos.erro } }));

const item = (p: Partial<ItemDeAcervo>): ItemDeAcervo => ({
  id: 'x', empresa_id: 'emp1', nome: 'Material', subcategoria: 'Talheres', preco_compra: 10, fator_locacao_pct: 12,
  cor: null, material: null, medidas: null, diametro_cm: null, volume_l: null, quantidade: null, foto_caminho: null,
  preco_base_fonte: null, preco_base_data: null, observacoes: null, ativo: true,
  versao: 1, origem_id: null, origem_versao: null,
  criado_em: '2026-11-27T12:00:00Z', atualizado_em: '2026-11-27T12:00:00Z', ...p,
});

const DO_BUFFET: ItemDeAcervo[] = [
  item({
    id: 'fogao', nome: 'Fogão industrial', subcategoria: 'Equipamentos', preco_compra: 659.9, fator_locacao_pct: 12,
    medidas: '80 x 60 cm', quantidade: 2, foto_caminho: 'emp1/fogao.jpg', cor: 'Inox', material: 'Aço',
  }),
  item({ id: 'taca', nome: 'Taça martini', subcategoria: 'Copos e Taças', preco_compra: null }),
  item({
    id: 'bandeja', nome: 'Bandeja redonda de inox', subcategoria: 'Bandejas e Salvinhas', preco_compra: 89.9,
    foto_caminho: 'emp1/bandeja.jpg',
  }),
  item({ id: 'garfo', nome: 'Garfo de mesa', subcategoria: 'Talheres', preco_compra: 5 }),
  // Cópia de um material da biblioteca: a foto ainda é a da pasta da Regra 3.
  item({ id: 'copia', nome: 'Sousplat de rattan', subcategoria: 'Tecidos e Sousplat', foto_caminho: 'regra3/rattan.jpg' }),
];

/** Material da biblioteca da Regra 3 (sem empresa). */
const SOUSPLAT = item({
  id: 'sousplat', empresa_id: null, nome: 'Sousplat dourado', subcategoria: 'Tecidos e Sousplat', preco_compra: 30,
  foto_caminho: 'regra3/sousplat.jpg',
});

const m = vi.hoisted(() => ({
  listar: vi.fn(),
  salvar: vi.fn(),
  excluir: vi.fn(),
  enviar: vi.fn(),
  remover: vi.fn(),
}));

vi.mock('@/itens/dados/acervo-store', async (original) => ({
  ...(await original<typeof import('@/itens/dados/acervo-store')>()),
  listarAcervo: m.listar,
  salvarAcervo: m.salvar,
  excluirAcervo: m.excluir,
  enviarFoto: m.enviar,
  removerFoto: m.remover,
  urlsDasFotos: vi.fn(async (caminhos: string[]) => new Map(caminhos.map((c) => [c, `https://fotos.test/${c}`]))),
}));

const { default: AcervoPage } = await import('@/pages/itens/AcervoPage');
const { getPageTitle } = await import('@/lib/page-title');
const ESPERA = { timeout: 8000 };

function abrir() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter><HeaderActionsProvider><AcervoPage /></HeaderActionsProvider></MemoryRouter>
    </QueryClientProvider>,
  );
}

const linhaDe = async (nome: string) =>
  (await screen.findByText(nome, {}, ESPERA)).closest('[data-linha]') as HTMLElement;

/** O campo do formulário aberto (o painel ao lado tem rótulos iguais, como "Cor"). */
const entrada = (rotulo: string) =>
  within(screen.getByRole('dialog')).getByText(rotulo, { selector: 'span' })
    .closest('label')!.querySelector('input, textarea') as HTMLInputElement;

const digitar = (rotulo: string, valor: string) => fireEvent.change(entrada(rotulo), { target: { value: valor } });

function escolher(titulo: string, opcao: string) {
  fireEvent.keyDown(screen.getByTitle(titulo), { key: 'Enter' });
  fireEvent.click(screen.getByRole('menuitemcheckbox', { name: opcao }));
}

async function abrirNovo() {
  await screen.findAllByRole('button', { name: /Novo material/ }, ESPERA);
  fireEvent.click(screen.getAllByRole('button', { name: /Novo material/ })[0]);
  return screen.findByRole('dialog', { name: /^Novo material/ }, ESPERA);
}

async function editar(nome: string) {
  fireEvent.click(await linhaDe(nome));
  fireEvent.click(await screen.findByRole('button', { name: 'Editar' }, ESPERA));
  return screen.findByRole('dialog', { name: /^Editar material/ }, ESPERA);
}

function arquivo(nome: string, tipo: string, tamanho = 1024): File {
  const f = new File(['x'], nome, { type: tipo });
  Object.defineProperty(f, 'size', { value: tamanho });
  return f;
}

const escolherFoto = (f: File) =>
  fireEvent.change(document.querySelector('input[type="file"]') as HTMLInputElement, { target: { files: [f] } });

const salvar = () => fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
const gravado = (): DadosDoAcervo => m.salvar.mock.calls[0][0];
const ordem = (f: ReturnType<typeof vi.fn>) => f.mock.invocationCallOrder[0];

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

const criarUrl = vi.fn(() => 'blob:previa');
const revogarUrl = vi.fn();

beforeEach(() => {
  estado.isAdmin = false;
  estado.isMember = false;
  estado.canEdit = false;
  m.listar.mockReset().mockImplementation(async (empresaId: string | null) => (empresaId ? DO_BUFFET : [SOUSPLAT]));
  m.salvar.mockReset().mockImplementation(async (d: DadosDoAcervo) => item({ ...d, id: d.id ?? 'novo' }));
  m.excluir.mockReset().mockResolvedValue(undefined);
  m.enviar.mockReset().mockImplementation(async (dono: string | null, f: File) => `${dono ?? 'regra3'}/novo-${f.name}`);
  m.remover.mockReset().mockResolvedValue(undefined);
  avisos.sucesso.mockReset();
  avisos.erro.mockReset();
  criarUrl.mockClear();
  revogarUrl.mockClear();
  Object.assign(URL, { createObjectURL: criarUrl, revokeObjectURL: revogarUrl });
  telaDeComputador(true);
});
afterEach(() => telaDeComputador(false));

describe('a lista do acervo', () => {
  it('o título de /itens/acervo, a rota com permissão de Produtos e a aba que nasce desligada', () => {
    expect(getPageTitle('/itens/acervo')).toBe('Acervo de materiais');
    const app = readFileSync(join(process.cwd(), 'src/App.tsx'), 'utf8');
    expect(app).toContain('<Route path="/itens/acervo" element={<ProtectedRoute feature="produtos"><AcervoPage key="acervo" /></ProtectedRoute>} />');
    const menu = readFileSync(join(process.cwd(), 'src/lib/menu.ts'), 'utf8');
    expect(menu).not.toContain('/itens/acervo');
    expect(menu).toMatch(/label: 'Cadastro de itens', href: '\/itens',\s+icon: \w+,\s+feature: 'produtos', ligadaDePadrao: false/);
  });

  it('agrupa na ordem das subcategorias, com a contagem', async () => {
    abrir();
    await linhaDe('Fogão industrial');
    const grupos = screen.getAllByRole('heading', { level: 3 }).map((g) => g.textContent);
    expect(grupos).toEqual([
      'Bandejas e Salvinhas1', 'Copos e Taças1', 'Equipamentos1', 'Talheres1', 'Tecidos e Sousplat1',
    ]);
  });

  it('a linha do fogão: miniatura, medidas, preço de compra, "R$ 79,19 · 12%" e a quantidade', async () => {
    abrir();
    const fogao = await linhaDe('Fogão industrial');
    const dentro = within(fogao);
    expect(dentro.getByText('80 x 60 cm')).toBeInTheDocument();
    expect(dentro.getByText('R$ 659,90')).toBeInTheDocument();
    expect(dentro.getByText('R$ 79,19 · 12%')).toBeInTheDocument();
    expect(dentro.getByText('2 un.')).toBeInTheDocument();
    await waitFor(() => expect(fogao.querySelector('img')).toHaveAttribute('src', 'https://fotos.test/emp1/fogao.jpg'), ESPERA);
    expect(fogao.querySelector('img')).toHaveClass('h-10', 'w-10', 'rounded-md');
    // Sem foto: o ícone neutro, nada de imagem quebrada. Sem quantidade: o traço.
    const garfo = await linhaDe('Garfo de mesa');
    expect(garfo.querySelector('img')).toBeNull();
    expect(garfo.querySelector('[data-sem-foto]')).not.toBeNull();
    expect(within(garfo).getByText('—')).toBeInTheDocument();
  });

  it('sem preço: "sem preço" na compra e na locação, nunca R$ 0,00', async () => {
    abrir();
    const taca = within(await linhaDe('Taça martini'));
    const marcas = taca.getAllByText('sem preço');
    expect(marcas).toHaveLength(2);
    marcas.forEach((el) => expect(el).toHaveClass('text-warning'));
    expect(taca.queryByText(/R\$ 0,00|NaN/)).not.toBeInTheDocument();
  });

  it('a busca ignora acento: "taca" deixa só a Taça martini', async () => {
    abrir();
    await linhaDe('Fogão industrial');
    fireEvent.change(screen.getByPlaceholderText('Buscar material'), { target: { value: 'taca' } });
    await waitFor(() => expect(screen.queryByText('Fogão industrial')).not.toBeInTheDocument(), ESPERA);
    expect(screen.getByText('Taça martini')).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText('Buscar material'), { target: { value: 'xyz' } });
    expect(await screen.findByText('Nenhum material encontrado.', {}, ESPERA)).toBeInTheDocument();
  });

  it('as etiquetas "1 sem preço" e "2 sem foto" ligam e desligam o filtro', async () => {
    abrir();
    await linhaDe('Fogão industrial');
    const semPreco = screen.getByRole('button', { name: '1 sem preço' });
    fireEvent.click(semPreco);
    await waitFor(() => expect(screen.queryByText('Fogão industrial')).not.toBeInTheDocument(), ESPERA);
    expect(screen.getByText('Taça martini')).toBeInTheDocument();
    expect(semPreco).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(semPreco);

    const semFoto = screen.getByRole('button', { name: '2 sem foto' });
    fireEvent.click(semFoto);
    await waitFor(() => expect(screen.queryByText('Fogão industrial')).not.toBeInTheDocument(), ESPERA);
    expect(screen.getByText('Taça martini')).toBeInTheDocument();
    expect(screen.getByText('Garfo de mesa')).toBeInTheDocument();
    expect(screen.queryByText('Bandeja redonda de inox')).not.toBeInTheDocument();
  });

  it('a etiqueta ligada não some quando a contagem zera: dá para desligar e a lista volta', async () => {
    // Só o garfo está sem foto; a lista é a do "banco" falso, que a gravação muda.
    let banco = DO_BUFFET.filter((i) => i.id !== 'taca');
    m.listar.mockImplementation(async () => banco);
    m.salvar.mockImplementation(async (d: DadosDoAcervo) => {
      const gravado = item({ ...d, id: d.id ?? 'novo' });
      banco = banco.map((i) => (i.id === gravado.id ? gravado : i));
      return gravado;
    });
    abrir();
    await linhaDe('Fogão industrial');
    fireEvent.click(screen.getByRole('button', { name: '1 sem foto' }));
    await waitFor(() => expect(screen.queryByText('Fogão industrial')).not.toBeInTheDocument(), ESPERA);

    await editar('Garfo de mesa');
    escolherFoto(arquivo('garfo.jpg', 'image/jpeg'));
    salvar();
    expect(await screen.findByText('Nenhum material encontrado.', {}, ESPERA)).toBeInTheDocument();
    const etiqueta = screen.getByRole('button', { name: '0 sem foto' });
    expect(etiqueta).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(etiqueta);
    expect(await screen.findByText('Fogão industrial', {}, ESPERA)).toBeInTheDocument();
    // O garfo volta à lista (o painel dele segue aberto ao lado, com o mesmo nome).
    expect(screen.getAllByText('Garfo de mesa').some((el) => el.closest('[data-linha]'))).toBe(true);
    // Desligada e com contagem zero, a etiqueta sai.
    expect(screen.queryByRole('button', { name: /sem foto$/ })).not.toBeInTheDocument();
  });

  it('o dono vê "Novo material"; o membro só de leitura, não', async () => {
    const { unmount } = abrir();
    await linhaDe('Fogão industrial');
    expect(screen.getAllByRole('button', { name: /Novo material/ }).length).toBeGreaterThan(0);
    unmount();

    estado.isMember = true;
    abrir();
    await linhaDe('Fogão industrial');
    expect(screen.queryByRole('button', { name: /Novo material/ })).not.toBeInTheDocument();
  });
});

describe('o painel do material', () => {
  it('mostra a foto grande e os dados; sem foto, "Sem foto"', async () => {
    abrir();
    fireEvent.click(await linhaDe('Fogão industrial'));
    const painel = (await screen.findByRole('heading', { level: 2, name: 'Fogão industrial' }, ESPERA)).closest('[data-painel]') as HTMLElement;
    const p = within(painel);
    await waitFor(() => expect(p.getByRole('img', { name: 'Foto de Fogão industrial' })).toHaveAttribute('src', 'https://fotos.test/emp1/fogao.jpg'), ESPERA);
    expect(p.getByText('Equipamentos')).toBeInTheDocument();
    expect(p.getByText('R$ 659,90')).toBeInTheDocument();
    expect(p.getByText('12%')).toBeInTheDocument();
    expect(p.getByText('R$ 79,19')).toBeInTheDocument();
    expect(p.getByText('Inox')).toBeInTheDocument();
    expect(p.getByText('Aço')).toBeInTheDocument();
    expect(p.getByText('2 un.')).toBeInTheDocument();
    expect(p.getByRole('button', { name: 'Editar' })).toBeInTheDocument();

    fireEvent.click(await linhaDe('Taça martini'));
    const taca = (await screen.findByRole('heading', { level: 2, name: 'Taça martini' }, ESPERA)).closest('[data-painel]') as HTMLElement;
    expect(within(taca).getByText('Sem foto')).toBeInTheDocument();
    expect(within(taca).getAllByText('sem preço')).toHaveLength(2);
  });

  // Defesa em profundidade: hoje a lista do buffet nunca traz linha da biblioteca (listarAcervo filtra por empresa_id),
  // mas se um dia trouxer, a tela não pode oferecer "Editar".
  it('defesa em profundidade: linha da biblioteca no buffet mostra "da Regra 3", sem "Editar"', async () => {
    m.listar.mockImplementation(async () => [...DO_BUFFET, SOUSPLAT]);
    abrir();
    fireEvent.click(await linhaDe('Sousplat dourado'));
    const painel = (await screen.findByRole('heading', { level: 2, name: 'Sousplat dourado' }, ESPERA)).closest('[data-painel]') as HTMLElement;
    expect(within(painel).getByText('da Regra 3')).toBeInTheDocument();
    expect(within(painel).queryByRole('button', { name: 'Editar' })).not.toBeInTheDocument();
  });

  it('o admin, na biblioteca, edita o material', async () => {
    estado.isAdmin = true;
    abrir();
    fireEvent.click(await linhaDe('Sousplat dourado'));
    const painel = (await screen.findByRole('heading', { level: 2, name: 'Sousplat dourado' }, ESPERA)).closest('[data-painel]') as HTMLElement;
    expect(within(painel).queryByText('da Regra 3')).not.toBeInTheDocument();
    expect(within(painel).getByRole('button', { name: 'Editar' })).toBeInTheDocument();
  });
});

describe('o formulário do material', () => {
  it('criar com foto: envia a foto primeiro e grava o caminho; texto vazio vira null', async () => {
    abrir();
    await linhaDe('Fogão industrial');
    await abrirNovo();
    const foto = arquivo('prato.png', 'image/png');
    escolherFoto(foto);
    expect(await screen.findByRole('img', { name: 'Prévia da foto' }, ESPERA)).toHaveAttribute('src', 'blob:previa');
    digitar('Nome *', 'Prato raso');
    escolher('Escolher a subcategoria', 'Pratos e xícaras');
    digitar('Preço de compra', '12,90');
    salvar();

    await waitFor(() => expect(m.salvar).toHaveBeenCalledTimes(1), ESPERA);
    expect(m.enviar).toHaveBeenCalledWith('emp1', foto);
    expect(ordem(m.enviar)).toBeLessThan(ordem(m.salvar));
    expect(gravado()).toMatchObject({
      empresa_id: 'emp1', nome: 'Prato raso', subcategoria: 'Pratos e xícaras', preco_compra: 12.9,
      fator_locacao_pct: 15, foto_caminho: 'emp1/novo-prato.png', ativo: true,
      cor: null, material: null, medidas: null, diametro_cm: null, volume_l: null, quantidade: null, observacoes: null,
    });
    expect(gravado().id).toBeUndefined();
    expect(m.remover).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole('dialog', { name: /^Novo material/ })).not.toBeInTheDocument(), ESPERA);
  });

  it('foto de 6 MB ou .gif: a mensagem aparece e nada é enviado', async () => {
    abrir();
    await linhaDe('Fogão industrial');
    await abrirNovo();
    escolherFoto(arquivo('grande.jpg', 'image/jpeg', 6 * 1024 * 1024));
    expect(await screen.findByText('A foto precisa ser JPG, PNG ou WEBP de até 5 MB.', {}, ESPERA)).toBeInTheDocument();
    expect(screen.queryByRole('img', { name: 'Prévia da foto' })).not.toBeInTheDocument();
    escolherFoto(arquivo('animada.gif', 'image/gif'));
    expect(screen.getByText('A foto precisa ser JPG, PNG ou WEBP de até 5 MB.')).toBeInTheDocument();
    expect(criarUrl).not.toHaveBeenCalled();

    digitar('Nome *', 'Taça de vinho');
    escolher('Escolher a subcategoria', 'Copos e Taças');
    salvar();
    await waitFor(() => expect(m.salvar).toHaveBeenCalledTimes(1), ESPERA);
    expect(m.enviar).not.toHaveBeenCalled();
    expect(gravado().foto_caminho).toBeNull();
  });

  it('uma foto válida e depois um arquivo recusado: a escolhida sai e nada é enviado', async () => {
    abrir();
    await linhaDe('Fogão industrial');
    await abrirNovo();
    escolherFoto(arquivo('boa.jpg', 'image/jpeg'));
    expect(await screen.findByRole('img', { name: 'Prévia da foto' }, ESPERA)).toHaveAttribute('src', 'blob:previa');
    escolherFoto(arquivo('animada.gif', 'image/gif'));
    expect(screen.getByText('A foto precisa ser JPG, PNG ou WEBP de até 5 MB.')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('img', { name: 'Prévia da foto' })).not.toBeInTheDocument(), ESPERA);
    expect(revogarUrl).toHaveBeenCalledWith('blob:previa');
    expect(screen.getByRole('button', { name: /Escolher foto/ })).toBeInTheDocument();

    digitar('Nome *', 'Taça de vinho');
    escolher('Escolher a subcategoria', 'Copos e Taças');
    salvar();
    await waitFor(() => expect(m.salvar).toHaveBeenCalledTimes(1), ESPERA);
    expect(m.enviar).not.toHaveBeenCalled();
    expect(gravado().foto_caminho).toBeNull();
  });

  it('enquanto salva, "Cancelar" fica desligado e o diálogo não fecha', async () => {
    let terminar: (v: ItemDeAcervo) => void = () => {};
    m.salvar.mockImplementation(() => new Promise<ItemDeAcervo>((ok) => { terminar = ok; }));
    abrir();
    const dialogo = await editar('Fogão industrial');
    salvar();
    await waitFor(() => expect(m.salvar).toHaveBeenCalledTimes(1), ESPERA);
    const cancelar = within(dialogo).getByRole('button', { name: 'Cancelar' });
    expect(cancelar).toBeDisabled();
    fireEvent.keyDown(dialogo, { key: 'Escape' });
    expect(screen.getByRole('dialog', { name: /^Editar material/ })).toBeInTheDocument();
    terminar(item({ id: 'fogao' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: /^Editar material/ })).not.toBeInTheDocument(), ESPERA);
  });

  it('trocar a foto: envia a nova, grava, e só depois remove a antiga', async () => {
    abrir();
    await editar('Fogão industrial');
    escolherFoto(arquivo('fogao2.webp', 'image/webp'));
    salvar();
    await waitFor(() => expect(m.remover).toHaveBeenCalledWith('emp1/fogao.jpg'), ESPERA);
    expect(gravado()).toMatchObject({ id: 'fogao', empresa_id: 'emp1', foto_caminho: 'emp1/novo-fogao2.webp' });
    expect(ordem(m.enviar)).toBeLessThan(ordem(m.salvar));
    expect(ordem(m.salvar)).toBeLessThan(ordem(m.remover));
    expect(m.remover).toHaveBeenCalledTimes(1);
  });

  it('tirar a foto grava null e remove a antiga', async () => {
    abrir();
    await editar('Fogão industrial');
    fireEvent.click(screen.getByRole('button', { name: 'Tirar' }));
    expect(screen.getByRole('button', { name: /Escolher foto/ })).toBeInTheDocument();
    salvar();
    await waitFor(() => expect(m.remover).toHaveBeenCalledWith('emp1/fogao.jpg'), ESPERA);
    expect(gravado()).toMatchObject({ id: 'fogao', foto_caminho: null });
    expect(m.enviar).not.toHaveBeenCalled();
  });

  it('sem mexer na foto, o caminho fica e nada é removido', async () => {
    abrir();
    const dialogo = await editar('Fogão industrial');
    expect(await within(dialogo).findByRole('img', { name: 'Prévia da foto' }, ESPERA)).toHaveAttribute('src', 'https://fotos.test/emp1/fogao.jpg');
    digitar('Cor', 'Preto');
    salvar();
    await waitFor(() => expect(m.salvar).toHaveBeenCalledTimes(1), ESPERA);
    expect(gravado()).toMatchObject({ foto_caminho: 'emp1/fogao.jpg', cor: 'Preto', quantidade: 2, medidas: '80 x 60 cm' });
    expect(m.enviar).not.toHaveBeenCalled();
    expect(m.remover).not.toHaveBeenCalled();
  });

  it('a foto antiga que é da biblioteca (pasta regra3) não é removida pelo buffet', async () => {
    abrir();
    await editar('Sousplat de rattan');
    escolherFoto(arquivo('meu.jpg', 'image/jpeg'));
    salvar();
    await waitFor(() => expect(m.salvar).toHaveBeenCalledTimes(1), ESPERA);
    expect(gravado().foto_caminho).toBe('emp1/novo-meu.jpg');
    await waitFor(() => expect(avisos.sucesso).toHaveBeenCalled(), ESPERA);
    expect(m.remover).not.toHaveBeenCalled();
  });

  it('se a linha não grava depois de enviar a foto nova, a nova sai e a antiga fica', async () => {
    m.salvar.mockRejectedValue(new Error('sem rede'));
    abrir();
    await editar('Fogão industrial');
    escolherFoto(arquivo('fogao2.jpg', 'image/jpeg'));
    salvar();
    await waitFor(() => expect(avisos.erro).toHaveBeenCalled(), ESPERA);
    await waitFor(() => expect(m.remover).toHaveBeenCalledWith('emp1/novo-fogao2.jpg'), ESPERA);
    expect(m.remover).not.toHaveBeenCalledWith('emp1/fogao.jpg');
    expect(screen.getByRole('dialog', { name: /^Editar material/ })).toBeInTheDocument();
  });

  it('erro ao enviar a foto: aviso e a linha não é gravada', async () => {
    m.enviar.mockRejectedValue(new Error('cheio'));
    abrir();
    await editar('Fogão industrial');
    escolherFoto(arquivo('fogao2.jpg', 'image/jpeg'));
    salvar();
    await waitFor(() => expect(avisos.erro).toHaveBeenCalled(), ESPERA);
    expect(m.salvar).not.toHaveBeenCalled();
    expect(m.remover).not.toHaveBeenCalled();
  });

  it('se a antiga não sai do armazenamento, a gravação vale e só avisa no console', async () => {
    m.remover.mockRejectedValue(new Error('falhou'));
    const aviso = vi.spyOn(console, 'warn').mockImplementation(() => {});
    abrir();
    await editar('Fogão industrial');
    fireEvent.click(screen.getByRole('button', { name: 'Tirar' }));
    salvar();
    await waitFor(() => expect(avisos.sucesso).toHaveBeenCalled(), ESPERA);
    expect(aviso).toHaveBeenCalled();
    expect(avisos.erro).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole('dialog', { name: /^Editar material/ })).not.toBeInTheDocument(), ESPERA);
    aviso.mockRestore();
  });

  it('a prévia local é revogada ao trocar de arquivo e ao fechar', async () => {
    abrir();
    await linhaDe('Fogão industrial');
    await abrirNovo();
    escolherFoto(arquivo('a.jpg', 'image/jpeg'));
    await screen.findByRole('img', { name: 'Prévia da foto' }, ESPERA);
    escolherFoto(arquivo('b.jpg', 'image/jpeg'));
    await waitFor(() => expect(revogarUrl).toHaveBeenCalledTimes(1), ESPERA);
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(revogarUrl).toHaveBeenCalledTimes(2), ESPERA);
  });

  it('o preço para locação muda ao vivo com o preço e o fator', async () => {
    abrir();
    await linhaDe('Fogão industrial');
    await abrirNovo();
    const aoVivo = () => screen.getByText('Preço para locação').closest('[data-preco-locacao]') as HTMLElement;
    expect(entrada('Fator de locação (%)').value).toBe('15');
    expect(within(aoVivo()).getByText('sem preço')).toBeInTheDocument();
    digitar('Preço de compra', '100');
    expect(within(aoVivo()).getByText('R$ 15,00')).toBeInTheDocument();
    digitar('Fator de locação (%)', '12,5');
    expect(within(aoVivo()).getByText('R$ 12,50')).toBeInTheDocument();
  });

  it('"R$ 1.490,90" no preço e "12,5" no fator gravam 1490.9 e 12.5', async () => {
    abrir();
    await linhaDe('Fogão industrial');
    await abrirNovo();
    digitar('Nome *', 'Rechaud');
    escolher('Escolher a subcategoria', 'Outra…');
    fireEvent.change(screen.getByPlaceholderText('Nome da subcategoria'), { target: { value: 'Decoração' } });
    digitar('Preço de compra', 'R$ 1.490,90');
    digitar('Fator de locação (%)', '12,5');
    digitar('Diâmetro (cm)', '27,5');
    digitar('Quantidade', '40');
    salvar();
    await waitFor(() => expect(m.salvar).toHaveBeenCalledTimes(1), ESPERA);
    expect(gravado()).toMatchObject({
      subcategoria: 'Decoração', preco_compra: 1490.9, fator_locacao_pct: 12.5, diametro_cm: 27.5, quantidade: 40,
    });
  });

  it('as mensagens da validação ficam no campo e nada é gravado', async () => {
    abrir();
    await linhaDe('Fogão industrial');
    await abrirNovo();
    escolherFoto(arquivo('a.jpg', 'image/jpeg'));
    digitar('Quantidade', '2,5');
    digitar('Fator de locação (%)', '0');
    salvar();
    expect(await screen.findByText('Informe o nome.', {}, ESPERA)).toBeInTheDocument();
    expect(screen.getByText('Escolha a subcategoria.')).toBeInTheDocument();
    expect(screen.getByText('O fator de locação precisa ser maior que zero.')).toBeInTheDocument();
    const msg = screen.getByText('A quantidade precisa ser um número inteiro.');
    expect(msg.closest('label')).toHaveAttribute('data-falta', 'true');
    expect(m.salvar).not.toHaveBeenCalled();
    // A foto só sobe quando o resto está certo.
    expect(m.enviar).not.toHaveBeenCalled();
  });

  it('excluir passa pela confirmação e chama excluirAcervo com o material', async () => {
    abrir();
    await editar('Fogão industrial');
    fireEvent.click(screen.getByRole('button', { name: 'Excluir' }));
    const confirma = await screen.findByRole('dialog', { name: 'Excluir "Fogão industrial"?' }, ESPERA);
    expect(m.excluir).not.toHaveBeenCalled();
    fireEvent.click(within(confirma).getByRole('button', { name: 'Excluir' }));
    await waitFor(() => expect(m.excluir).toHaveBeenCalledWith(expect.objectContaining({ id: 'fogao', foto_caminho: 'emp1/fogao.jpg' })), ESPERA);
  });

  it('o admin cria na biblioteca: a foto vai para a pasta regra3', async () => {
    estado.isAdmin = true;
    abrir();
    await linhaDe('Sousplat dourado');
    await abrirNovo();
    escolherFoto(arquivo('t.jpg', 'image/jpeg'));
    digitar('Nome *', 'Toalha branca');
    escolher('Escolher a subcategoria', 'Tecidos e Sousplat');
    salvar();
    await waitFor(() => expect(m.salvar).toHaveBeenCalledTimes(1), ESPERA);
    expect(m.enviar).toHaveBeenCalledWith(null, expect.any(File));
    expect(gravado()).toMatchObject({ empresa_id: null, foto_caminho: 'regra3/novo-t.jpg' });
  });
});
