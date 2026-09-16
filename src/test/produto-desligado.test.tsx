// Oferta ligada a grupo com o produto desligado.
//
// O CASO (15/09/2026): o dono ligou a oferta "Mesas & Receitas (teste)" ao grupo
// Organização 2026 pela tela de grupos de acesso. O produto continuou desligado
// em Plataformas, Produtos, e a liberação exige o produto ligado. Resultado: o
// aviãozinho travava com "nenhum produto está ligado a um grupo", Produtos
// mostrava o produto sem grupo e a chave de ligar ficava travada. Não havia
// caminho pela tela.
//
// Aqui: a situação do produto conta o grupo das ofertas (e diz quando é só de
// parte delas), a prévia cai para a lista antiga com o banco antigo, e o
// diálogo do grupo avisa do produto desligado e só vem com "ligar" marcado no
// caso seguro.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { GuruProduto, OfertaDoCatalogo } from '@/lib/guru-admin';
import type { GrupoAcesso } from '@/lib/permissoes';

const rpc = vi.fn();
vi.mock('@/integrations/supabase/client', () => ({ supabase: {}, cal: () => ({ rpc }) }));

const salvarProduto = vi.fn(async (_id: string, _campos: Partial<GuruProduto>) => {});
const definirOfertasDoGrupo = vi.fn(async (_g: string, _o: unknown[]) => 1);
const atualizarGrupo = vi.fn(async (_id: string, _patch: unknown) => {});

const produto: GuruProduto = {
  produto_id: 'a29ce9f5-5250-45d2-a46b-ad972fe0d81f', nome: 'Mesas & Receitas', group_id: null,
  duracao_dias: null, ativo: false, exige_oferta_mapeada: false, ao_reembolsar: 'revogar',
  senha_inicial: 'convite', vendas: 1, visto_em: '2026-09-08T17:26:04+00:00', ids_conhecidos: [],
};
const grupo: GrupoAcesso = {
  id: 'd11300e6-1da6-4850-9fb3-c9ce5919d3d6', slug: 'organizacao-2026', name: 'Organização 2026',
  description: '', features: ['eventos'], is_system: false, is_default: false, sort_order: 1,
};
const outroGrupo: GrupoAcesso = { ...grupo, id: 'g-escola', slug: 'escola', name: 'Escola completa', sort_order: 2 };
const ofertaTeste: OfertaDoCatalogo = {
  oferta_id: 'a2b2cbfa-d8a0-481e-b122-642a20eb2f10', nome: 'Mesas & Receitas  (teste)',
  produto_id: produto.produto_id, produto_nome: 'Mesas & Receitas', vendas: 1,
  ultima_venda: '2026-09-08T17:23:35+00:00', group_id: grupo.id, vendas_pagas: 1,
};
// A oferta da cliente real, que vendeu e nunca ganhou grupo.
const ofertaCliente: OfertaDoCatalogo = {
  ...ofertaTeste, oferta_id: 'a29cebac', nome: 'Mesas & Receitas', group_id: null,
};

let produtos: GuruProduto[] = [produto];
let catalogo: OfertaDoCatalogo[] = [ofertaTeste];

vi.mock('@/lib/guru-admin', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/guru-admin')>()),
  listarOfertasDoCatalogo: vi.fn(async () => catalogo),
  listarProdutos: vi.fn(async () => produtos),
  salvarProduto: (id: string, campos: Partial<GuruProduto>) => salvarProduto(id, campos),
  definirOfertasDoGrupo: (g: string, o: unknown[]) => definirOfertasDoGrupo(g, o),
}));

vi.mock('@/lib/permissoes', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/permissoes')>()),
  atualizarGrupo: (id: string, patch: unknown) => atualizarGrupo(id, patch),
  listarGrupos: vi.fn(async () => [grupo, outroGrupo]),
}));

const { default: GrupoAcessoDialog } = await import('@/components/admin/GrupoAcessoDialog');
const { produtoPronto, produtoTemGrupo, situacaoDoProduto, previaDeAcesso, ofertaTeveVendaPaga } = await import('@/lib/guru-admin');

// Folga nas esperas: na suíte inteira, com os arquivos em fila, as consultas de
// mentira passavam de 1 segundo e o teste caía por tempo, não por defeito.
const ESPERA = { timeout: 8000 };
const AVISO = 'O produto Mesas & Receitas está desligado em Plataformas, Produtos.';

const onOpenChange = vi.fn();

function abrir(g: GrupoAcesso) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <GrupoAcessoDialog open onOpenChange={onOpenChange} grupo={g} />
    </QueryClientProvider>,
  );
}

/** Marca uma oferta no seletor do diálogo. */
async function escolherOferta(nome: string) {
  const gatilho = await screen.findByTitle('Escolher as ofertas que liberam este grupo', {}, ESPERA);
  fireEvent.keyDown(gatilho, { key: 'Enter' });
  fireEvent.click(await screen.findByRole('menuitemcheckbox', { name: nome }, ESPERA));
  fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
}

describe('situação do produto conta o grupo das ofertas', () => {
  it('desligado não libera, nem com grupo pela oferta', () => {
    expect(produtoPronto(produto, 1)).toBe(false);
    expect(produtoTemGrupo(produto, 1)).toBe(true);
  });

  it('ligado com grupo só pela oferta libera; sem grupo nenhum, não', () => {
    expect(produtoPronto({ ...produto, ativo: true }, 1)).toBe(true);
    expect(produtoPronto({ ...produto, ativo: true }, 0)).toBe(false);
    expect(produtoTemGrupo(produto, 0)).toBe(false);
  });

  it('com oferta obrigatória, o grupo do produto sozinho não basta', () => {
    const exige = { ...produto, ativo: true, group_id: grupo.id, exige_oferta_mapeada: true };
    expect(produtoPronto(exige, 0)).toBe(false);
    // Sem grupo de oferta ele também não "tem grupo": ligado, recebe o aviso.
    expect(produtoTemGrupo(exige, 0)).toBe(false);
    expect(produtoTemGrupo(exige, 1)).toBe(true);
    expect(produtoPronto(exige, 1)).toBe(true);
    expect(produtoPronto({ ...exige, exige_oferta_mapeada: false }, 0)).toBe(true);
  });

  it('parcial: grupo em uma oferta, outra oferta vendida sem grupo e produto sem grupo próprio', () => {
    const ligado = { ...produto, ativo: true };
    expect(situacaoDoProduto(ligado, { comGrupo: [ofertaTeste], semGrupo: 1 }))
      .toEqual({ pronto: true, temGrupo: true, parcial: true });
    // Com grupo próprio, a oferta sem grupo cai no do produto: não é parcial.
    expect(situacaoDoProduto({ ...ligado, group_id: 'g' }, { comGrupo: [ofertaTeste], semGrupo: 1 }).parcial).toBe(false);
    // ...a não ser que o produto exija oferta mapeada.
    expect(situacaoDoProduto({ ...ligado, group_id: 'g', exige_oferta_mapeada: true }, { comGrupo: [ofertaTeste], semGrupo: 1 }).parcial).toBe(true);
    expect(situacaoDoProduto(ligado, { comGrupo: [ofertaTeste], semGrupo: 0 }).parcial).toBe(false);
    expect(situacaoDoProduto(ligado)).toEqual({ pronto: false, temGrupo: false, parcial: false });
  });
});

describe('oferta com venda paga', () => {
  it('só boleto expirado não conta; banco antigo cai para as vendas', () => {
    expect(ofertaTeveVendaPaga({ ...ofertaCliente, vendas: 2, vendas_pagas: 0 })).toBe(false);
    expect(ofertaTeveVendaPaga({ ...ofertaCliente, vendas: 2, vendas_pagas: 1 })).toBe(true);
    expect(ofertaTeveVendaPaga({ ...ofertaCliente, vendas: 2, vendas_pagas: null })).toBe(true);
  });
});

describe('prévia com o banco antigo', () => {
  it('sem as chaves novas, "sem grupo definido" cai na lista inteira e desligados fica vazio', async () => {
    rpc.mockResolvedValueOnce({ data: { email: 'x@y.com', produtos_sem_grupo: ['Mesas & Receitas'] }, error: null });
    const p = await previaDeAcesso('x@y.com');
    expect(p.produtos_sem_grupo_definido).toEqual(['Mesas & Receitas']);
    expect(p.produtos_desligados).toEqual([]);
  });

  it('com as chaves novas, vale o recorte do banco', async () => {
    rpc.mockResolvedValueOnce({
      data: {
        email: 'x@y.com', produtos_sem_grupo: ['Mesas & Receitas'],
        produtos_sem_grupo_definido: [], produtos_desligados: ['Mesas & Receitas'],
      },
      error: null,
    });
    const p = await previaDeAcesso('x@y.com');
    expect(p.produtos_sem_grupo_definido).toEqual([]);
    expect(p.produtos_desligados).toEqual(['Mesas & Receitas']);
  });
});

// 20 segundos por teste: a espera de 8 não adianta com o teto padrão de 5.
describe('diálogo do grupo com produto desligado', { timeout: 20_000 }, () => {
  beforeEach(() => {
    produtos = [produto];
    catalogo = [ofertaTeste];
    salvarProduto.mockClear();
    definirOfertasDoGrupo.mockClear();
    atualizarGrupo.mockClear();
    onOpenChange.mockClear();
  });

  it('só editando o grupo: avisa, mas a caixa começa desmarcada e o Salvar não liga', async () => {
    // O caso do dono: a oferta já estava no grupo. Um Salvar para trocar o nome
    // não pode religar um produto que alguém desligou de propósito.
    abrir(grupo);
    expect(await screen.findByText(new RegExp(AVISO), {}, ESPERA)).toBeInTheDocument();
    const caixa = screen.getByRole('checkbox', { name: 'Ligar o produto ao salvar' });
    expect(caixa).not.toBeChecked();
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(definirOfertasDoGrupo).toHaveBeenCalledTimes(1), ESPERA);
    expect(salvarProduto).not.toHaveBeenCalled();
  });

  it('marcando a caixa, liga o produto depois das ofertas', async () => {
    abrir(grupo);
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Ligar o produto ao salvar' }, ESPERA));
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(salvarProduto).toHaveBeenCalledWith(produto.produto_id, { ativo: true }), ESPERA);
    expect(definirOfertasDoGrupo.mock.invocationCallOrder[0])
      .toBeLessThan(salvarProduto.mock.invocationCallOrder[0]);
  });

  it('oferta escolhida agora, sem nada além dela: a caixa vem marcada', async () => {
    catalogo = [{ ...ofertaTeste, group_id: null }];
    abrir(grupo);
    await escolherOferta('Mesas & Receitas (teste)');
    const caixa = await screen.findByRole('checkbox', { name: 'Ligar o produto ao salvar' }, ESPERA);
    expect(caixa).toBeChecked();
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(salvarProduto).toHaveBeenCalledWith(produto.produto_id, { ativo: true }), ESPERA);
  });

  it('produto com grupo próprio: diz que ligar abre as outras ofertas e não vem marcada', async () => {
    produtos = [{ ...produto, group_id: outroGrupo.id }];
    catalogo = [{ ...ofertaTeste, group_id: null }, ofertaCliente];
    abrir(grupo);
    await escolherOferta('Mesas & Receitas (teste)');
    expect(await screen.findByText(
      /Ligado, ele também passa a liberar o grupo Escola completa pelas outras ofertas dele, inclusive para quem já comprou\./,
      {}, ESPERA,
    )).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Ligar o produto ao salvar' })).not.toBeChecked();
  });

  it('outra oferta do produto em outro grupo: diz qual passa a liberar e não vem marcada', async () => {
    catalogo = [{ ...ofertaTeste, group_id: null }, { ...ofertaCliente, group_id: outroGrupo.id }];
    abrir(grupo);
    await escolherOferta('Mesas & Receitas (teste)');
    expect(await screen.findByText(
      /Ligado, a oferta Mesas & Receitas dele passa a liberar o grupo Escola completa\./, {}, ESPERA,
    )).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Ligar o produto ao salvar' })).not.toBeChecked();
  });

  it('produto com grupo próprio e nenhuma outra oferta sem grupo: não amplia, vem marcada', async () => {
    produtos = [{ ...produto, group_id: outroGrupo.id }];
    catalogo = [{ ...ofertaTeste, group_id: null }];
    abrir(grupo);
    await escolherOferta('Mesas & Receitas (teste)');
    expect(await screen.findByRole('checkbox', { name: 'Ligar o produto ao salvar' }, ESPERA)).toBeChecked();
    expect(screen.queryByText(/pelas outras ofertas dele/)).not.toBeInTheDocument();
  });

  it('dois produtos: uma caixa para cada, e marcar um não liga o outro', async () => {
    const outroProduto: GuruProduto = { ...produto, produto_id: 'p-escola', nome: 'Escola PRO', group_id: outroGrupo.id };
    const ofertaEscola: OfertaDoCatalogo = { ...ofertaTeste, oferta_id: 'o-escola', nome: 'Escola PRO (teste)', produto_id: 'p-escola', produto_nome: 'Escola PRO', group_id: null };
    const ofertaEscolaAntiga: OfertaDoCatalogo = { ...ofertaEscola, oferta_id: 'o-escola-antiga', nome: 'Escola PRO lote 1' };
    produtos = [produto, outroProduto];
    catalogo = [ofertaTeste, ofertaEscola, ofertaEscolaAntiga];
    abrir(grupo);
    // Mesas & Receitas já estava no grupo: começa desmarcada, e o admin marca.
    // Sozinho na lista, a caixa dele ainda tem o rótulo curto.
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Ligar o produto ao salvar' }, ESPERA));
    // Depois entra a Escola PRO, que amplia o grupo próprio: a caixa dela vem desmarcada.
    await escolherOferta('Escola PRO (teste)');
    expect(await screen.findByRole('checkbox', { name: 'Ligar Escola PRO ao salvar' }, ESPERA)).not.toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Ligar Mesas & Receitas ao salvar' })).toBeChecked();
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(salvarProduto).toHaveBeenCalledWith(produto.produto_id, { ativo: true }), ESPERA);
    expect(salvarProduto).not.toHaveBeenCalledWith('p-escola', expect.anything());
  });

  it('falha ao ligar depois de gravar o grupo: fecha o diálogo em vez de deixar salvar de novo', async () => {
    salvarProduto.mockRejectedValueOnce(new Error('sem rede'));
    abrir(grupo);
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Ligar o produto ao salvar' }, ESPERA));
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false), ESPERA);
    expect(definirOfertasDoGrupo).toHaveBeenCalledTimes(1);
  });

  it('produto já ligado: sem aviso e sem gravar nada no produto', async () => {
    produtos = [{ ...produto, ativo: true }];
    abrir(grupo);
    await waitFor(() => expect(screen.getByTitle('Escolher as ofertas que liberam este grupo')).toHaveTextContent(/Mesas/), ESPERA);
    expect(screen.queryByText(/está desligado em Plataformas/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(definirOfertasDoGrupo).toHaveBeenCalledTimes(1), ESPERA);
    expect(salvarProduto).not.toHaveBeenCalled();
  });
});
