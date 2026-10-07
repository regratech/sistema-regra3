// O Salvar do diálogo de grupo de acesso (Configurações, Grupos de acesso).
//
// Desde a decisão do dono de 16/09/2026 só a oferta dá grupo a quem compra, e
// este Salvar é o caminho de tela que liga oferta a grupo junto com a criação
// do grupo. O teste antigo (produto-desligado.test.tsx) saiu com a aba
// Plataformas; este guarda o que sobrou dele:
// - a lista escolhida vai inteira, numa chamada só, para
//   guru_ofertas_do_grupo_definir, com o produto_id de cada oferta (sem ele o
//   banco novo não cria o produto que falta e a gravação quebra);
// - nada de produto é lido nem gravado;
// - a caixa de ligar o produto e o aviso de produto desligado não voltam;
// - oferta que ENTRA no grupo empurra o processador, porque o banco devolveu
//   para a fila as vendas paradas por ela e não há rotina periódica. Sem oferta
//   nova nada é chamado. O processador lento ou fora do ar não segura o Salvar.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { OfertaDoCatalogo, ResultadoDoProcessamento } from '@/lib/guru-admin';
import type { GrupoAcesso } from '@/lib/permissoes';

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() }));
vi.mock('sonner', () => ({ toast }));

// Todo acesso ao banco passa por este cliente de mentira. Ele anota o nome de
// cada tabela e de cada RPC tocada: é assim que o teste prova que o diálogo não
// chama nada de produto, qualquer que seja a função que um refactor use.
const tocados: string[] = [];
const cadeia = (): unknown => new Proxy(() => {}, {
  get: (_alvo, prop) => (prop === 'then'
    ? (ok: (v: unknown) => void) => ok({ data: null, error: null })
    : cadeia),
  apply: () => cadeia(),
});
const cliente = {
  from: (tabela: string) => { tocados.push(`tabela ${tabela}`); return cadeia(); },
  rpc: (funcao: string) => { tocados.push(`rpc ${funcao}`); return cadeia(); },
};
vi.mock('@/integrations/supabase/client', () => ({ supabase: cliente, cal: () => cliente }));

const grupo: GrupoAcesso = {
  id: 'd11300e6-1da6-4850-9fb3-c9ce5919d3d6', slug: 'organizacao-2026', name: 'Organização 2026',
  description: '', features: ['eventos'], is_system: false, is_default: false, sort_order: 1,
};
// Já está no grupo: entra marcada ao abrir.
const ofertaDoGrupo: OfertaDoCatalogo = {
  oferta_id: 'a2b2cbfa-d8a0-481e-b122-642a20eb2f10', nome: 'Mesas & Receitas (teste)',
  produto_id: 'a29ce9f5-5250-45d2-a46b-ad972fe0d81f', produto_nome: 'Mesas & Receitas', vendas: 1,
  ultima_venda: '2026-09-08T17:23:35+00:00', group_id: grupo.id, vendas_pagas: 1,
  // Com prazo: oferta sem prazo não entra em grupo (07/10/2026), e tem teste próprio.
  duracao_dias: 30,
};
// Vendeu e ainda não tem grupo: é a que o admin escolhe no teste.
const ofertaNova: OfertaDoCatalogo = {
  ...ofertaDoGrupo, oferta_id: 'o-escola', nome: 'Escola PRO lote 1',
  produto_id: 'p-escola', produto_nome: 'Escola PRO', group_id: null,
};
// Fica de fora: não pode ir junto na lista.
const ofertaDeFora: OfertaDoCatalogo = {
  ...ofertaDoGrupo, oferta_id: 'o-congresso', nome: 'Congresso 2025',
  produto_id: 'p-congresso', produto_nome: 'Congresso', group_id: null,
};
// Libera outro grupo hoje: escolher aqui é ela ENTRAR neste.
const ofertaDeOutroGrupo: OfertaDoCatalogo = {
  ...ofertaDoGrupo, oferta_id: 'o-mentoria', nome: 'Mentoria anual',
  produto_id: 'p-mentoria', produto_nome: 'Mentoria', group_id: 'g-outro',
};
const CATALOGO_PADRAO = [ofertaDoGrupo, ofertaNova, ofertaDeFora];
let catalogo: OfertaDoCatalogo[] = CATALOGO_PADRAO;

const definirOfertasDoGrupo = vi.fn(async (_g: string, _o: unknown[]) => 1);
const processarVendasParadas = vi.fn<() => Promise<ResultadoDoProcessamento>>();
const atualizarGrupo = vi.fn(async (_id: string, _patch: unknown) => {});
const criarGrupo = vi.fn(async (input: { name: string }): Promise<GrupoAcesso> => ({
  ...grupo, id: 'g-novo', slug: 'escola-pro', name: input.name,
}));

vi.mock('@/lib/guru-admin', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/guru-admin')>()),
  listarOfertasDoCatalogo: vi.fn(async () => catalogo),
  definirOfertasDoGrupo: (g: string, o: unknown[]) => definirOfertasDoGrupo(g, o),
  processarVendasParadas: () => processarVendasParadas(),
}));

vi.mock('@/lib/permissoes', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/permissoes')>()),
  atualizarGrupo: (id: string, patch: unknown) => atualizarGrupo(id, patch),
  criarGrupo: (input: { name: string }) => criarGrupo(input),
}));

const { default: GrupoAcessoDialog } = await import('@/components/admin/GrupoAcessoDialog');

// Folga nas esperas: na suíte inteira, com os arquivos em fila, o menu do
// Radix passava de 1 segundo para abrir sem nada de errado.
const ESPERA = { timeout: 8000 };
const GATILHO = 'Escolher as ofertas que liberam este grupo';

const onOpenChange = vi.fn();
const onSalvo = vi.fn();

/**
 * O que o lote do processador pede para reler quando dá certo: vínculos,
 * clientes e a lista de Configurações, Usuários (contas e equipes).
 */
const CHAVES_DO_LOTE = ['["user-access-groups"]', '["guru-clientes-ofertas"]', '["admin-owners"]', '["admin-all-members"]'];
const chavesRelidas = (espiao: { mock: { calls: unknown[][] } }) =>
  espiao.mock.calls.map(([filtro]) => JSON.stringify((filtro as { queryKey?: unknown } | undefined)?.queryKey));

function abrir(g: GrupoAcesso | null) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <GrupoAcessoDialog open onOpenChange={onOpenChange} grupo={g} onSalvo={onSalvo} />
    </QueryClientProvider>,
  );
}

/** Marca uma oferta no seletor do diálogo. */
async function escolherOferta(nome: string) {
  const gatilho = await screen.findByTitle(GATILHO, {}, ESPERA);
  fireEvent.keyDown(gatilho, { key: 'Enter' });
  fireEvent.click(await screen.findByRole('menuitemcheckbox', { name: nome }, ESPERA));
  fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
}

/** Nada de produto ligado ou desligado na tela nem no banco. */
function semNadaDeProduto() {
  expect(screen.queryByText(/desligad/i)).not.toBeInTheDocument();
  expect(screen.queryByText(/\bligar\b/i)).not.toBeInTheDocument();
  expect(screen.queryByRole('checkbox', { name: /\bligar\b/i })).not.toBeInTheDocument();
  expect(tocados.filter((t) => /produto/i.test(t))).toEqual([]);
}

describe('diálogo do grupo: salvar grava as ofertas e nada de produto', { timeout: 20_000 }, () => {
  beforeEach(() => {
    tocados.length = 0;
    catalogo = CATALOGO_PADRAO;
    processarVendasParadas.mockReset();
    processarVendasParadas.mockResolvedValue({ ok: true });
    Object.values(toast).forEach((f) => f.mockClear());
    definirOfertasDoGrupo.mockClear();
    atualizarGrupo.mockClear();
    criarGrupo.mockClear();
    onOpenChange.mockClear();
    onSalvo.mockClear();
  });

  it('editando: manda a lista inteira numa chamada, com id, produto_id e nome', async () => {
    abrir(grupo);
    // A oferta que já estava no grupo entra marcada quando o catálogo chega.
    await waitFor(() => expect(screen.getByTitle(GATILHO)).toHaveTextContent('Mesas & Receitas (teste)'), ESPERA);
    semNadaDeProduto();

    await escolherOferta('Escola PRO lote 1');
    await waitFor(() => expect(screen.getByTitle(GATILHO)).toHaveTextContent('Escola PRO lote 1'), ESPERA);
    semNadaDeProduto();

    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false), ESPERA);
    expect(atualizarGrupo).toHaveBeenCalledWith(grupo.id, {
      name: 'Organização 2026', description: '', features: ['eventos'],
    });
    expect(definirOfertasDoGrupo).toHaveBeenCalledTimes(1);
    expect(definirOfertasDoGrupo).toHaveBeenCalledWith(grupo.id, [
      { id: ofertaDoGrupo.oferta_id, produto_id: ofertaDoGrupo.produto_id, nome: 'Mesas & Receitas (teste)' },
      { id: 'o-escola', produto_id: 'p-escola', nome: 'Escola PRO lote 1' },
    ]);
    expect(criarGrupo).not.toHaveBeenCalled();
    // A Escola PRO entrou no grupo: o processador roda depois da gravação.
    expect(processarVendasParadas).toHaveBeenCalledTimes(1);
    expect(processarVendasParadas.mock.invocationCallOrder[0])
      .toBeGreaterThan(definirOfertasDoGrupo.mock.invocationCallOrder[0]);
    semNadaDeProduto();
  });

  it('criando: as ofertas vão depois do grupo, com o id que ele acabou de ganhar', async () => {
    abrir(null);
    await escolherOferta('Escola PRO lote 1');
    // A oferta batiza o grupo novo.
    await waitFor(() => expect(screen.getByPlaceholderText('Ex.: Organização 2026')).toHaveValue('Escola PRO lote 1'), ESPERA);
    semNadaDeProduto();

    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(onSalvo).toHaveBeenCalledWith(expect.objectContaining({ id: 'g-novo' })), ESPERA);
    expect(criarGrupo).toHaveBeenCalledWith(expect.objectContaining({ name: 'Escola PRO lote 1' }));
    expect(definirOfertasDoGrupo).toHaveBeenCalledTimes(1);
    expect(definirOfertasDoGrupo).toHaveBeenCalledWith('g-novo', [
      { id: 'o-escola', produto_id: 'p-escola', nome: 'Escola PRO lote 1' },
    ]);
    expect(criarGrupo.mock.invocationCallOrder[0])
      .toBeLessThan(definirOfertasDoGrupo.mock.invocationCallOrder[0]);
    expect(atualizarGrupo).not.toHaveBeenCalled();
    // Grupo novo: toda oferta escolhida é oferta que entrou.
    expect(processarVendasParadas).toHaveBeenCalledTimes(1);
    expect(processarVendasParadas.mock.invocationCallOrder[0])
      .toBeGreaterThan(definirOfertasDoGrupo.mock.invocationCallOrder[0]);
    semNadaDeProduto();
  });

  it('oferta sem prazo não entra no grupo: avisa com o nome dela e não salva nada', async () => {
    catalogo = [ofertaDoGrupo, { ...ofertaNova, duracao_dias: null }, ofertaDeFora];
    abrir(grupo);
    await waitFor(() => expect(screen.getByTitle(GATILHO)).toHaveTextContent('Mesas & Receitas (teste)'), ESPERA);
    await escolherOferta('Escola PRO lote 1');
    expect(await screen.findByText(/Sem prazo: Escola PRO lote 1\. Oferta com grupo precisa de prazo/, {}, ESPERA))
      .toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(
      'A oferta escolhida está sem prazo. Defina a validade dela em Ofertas antes de ligar ao grupo.'), ESPERA);
    expect(atualizarGrupo).not.toHaveBeenCalled();
    expect(definirOfertasDoGrupo).not.toHaveBeenCalled();
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
  });

  it('grupo sem tela nenhuma (o "Nenhum"): a oferta sem prazo entra sem aviso e salva', async () => {
    catalogo = [ofertaDoGrupo, { ...ofertaNova, duracao_dias: null }, ofertaDeFora];
    abrir({ ...grupo, name: 'Nenhum', features: [] });
    await waitFor(() => expect(screen.getByTitle(GATILHO)).toHaveTextContent('Mesas & Receitas (teste)'), ESPERA);
    await escolherOferta('Escola PRO lote 1');
    expect(screen.queryByText(/Sem prazo:/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false), ESPERA);
    expect(definirOfertasDoGrupo).toHaveBeenCalledTimes(1);
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('a oferta que já dava o grupo sem prazo (dado antigo) não trava o Salvar', async () => {
    catalogo = [{ ...ofertaDoGrupo, duracao_dias: null }, ofertaNova, ofertaDeFora];
    abrir(grupo);
    await waitFor(() => expect(screen.getByTitle(GATILHO)).toHaveTextContent('Mesas & Receitas (teste)'), ESPERA);
    expect(screen.queryByText(/Sem prazo:/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false), ESPERA);
    expect(definirOfertasDoGrupo).toHaveBeenCalledTimes(1);
  });

  it('sem oferta nova no grupo: salvar não chama o processador', async () => {
    abrir(grupo);
    await waitFor(() => expect(screen.getByTitle(GATILHO)).toHaveTextContent('Mesas & Receitas (teste)'), ESPERA);

    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false), ESPERA);
    expect(definirOfertasDoGrupo).toHaveBeenCalledWith(grupo.id, [
      { id: ofertaDoGrupo.oferta_id, produto_id: ofertaDoGrupo.produto_id, nome: 'Mesas & Receitas (teste)' },
    ]);
    await new Promise((ok) => setTimeout(ok, 0));
    expect(processarVendasParadas).not.toHaveBeenCalled();
  });

  it('só tirar oferta do grupo também não chama o processador', async () => {
    abrir(grupo);
    await waitFor(() => expect(screen.getByTitle(GATILHO)).toHaveTextContent('Mesas & Receitas (teste)'), ESPERA);
    await escolherOferta('Mesas & Receitas (teste)');
    await waitFor(() => expect(screen.getByTitle(GATILHO)).toHaveTextContent('Nenhuma oferta'), ESPERA);

    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false), ESPERA);
    expect(definirOfertasDoGrupo).toHaveBeenCalledWith(grupo.id, []);
    await new Promise((ok) => setTimeout(ok, 0));
    expect(processarVendasParadas).not.toHaveBeenCalled();
  });

  it('oferta vinda de outro grupo entra neste: chama o processador e não espera por ele', async () => {
    catalogo = [...CATALOGO_PADRAO, ofertaDeOutroGrupo];
    // O processador não responde nunca: o Salvar termina mesmo assim.
    processarVendasParadas.mockImplementation(() => new Promise(() => {}));
    abrir(grupo);
    await waitFor(() => expect(screen.getByTitle(GATILHO)).toHaveTextContent('Mesas & Receitas (teste)'), ESPERA);
    await escolherOferta('Mentoria anual');
    expect(await screen.findByText('1 oferta escolhida já libera outro grupo e passará a liberar este.', {}, ESPERA))
      .toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false), ESPERA);
    expect(onSalvo).toHaveBeenCalledWith(null);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Salvar' })).not.toBeDisabled(), ESPERA);
    expect(definirOfertasDoGrupo).toHaveBeenCalledWith(grupo.id, [
      { id: ofertaDoGrupo.oferta_id, produto_id: ofertaDoGrupo.produto_id, nome: 'Mesas & Receitas (teste)' },
      { id: 'o-mentoria', produto_id: 'p-mentoria', nome: 'Mentoria anual' },
    ]);
    expect(processarVendasParadas).toHaveBeenCalledTimes(1);
  });

  it('processador ok: relê vínculos, clientes e a lista de Configurações, Usuários', async () => {
    const releituras = vi.spyOn(QueryClient.prototype, 'invalidateQueries');
    try {
      abrir(grupo);
      await waitFor(() => expect(screen.getByTitle(GATILHO)).toHaveTextContent('Mesas & Receitas (teste)'), ESPERA);
      await escolherOferta('Escola PRO lote 1');
      await waitFor(() => expect(screen.getByTitle(GATILHO)).toHaveTextContent('Escola PRO lote 1'), ESPERA);

      fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
      await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false), ESPERA);
      await waitFor(() => expect(chavesRelidas(releituras)).toEqual(expect.arrayContaining(CHAVES_DO_LOTE)), ESPERA);
    } finally {
      releituras.mockRestore();
    }
  });

  it('processador fora do ar: o grupo salva, fecha e não aparece erro', async () => {
    processarVendasParadas.mockResolvedValue({ ok: false, erro: 'O processador de vendas ainda não está publicado.' });
    const releituras = vi.spyOn(QueryClient.prototype, 'invalidateQueries');
    try {
      abrir(grupo);
      await waitFor(() => expect(screen.getByTitle(GATILHO)).toHaveTextContent('Mesas & Receitas (teste)'), ESPERA);
      await escolherOferta('Escola PRO lote 1');
      await waitFor(() => expect(screen.getByTitle(GATILHO)).toHaveTextContent('Escola PRO lote 1'), ESPERA);

      fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
      await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false), ESPERA);
      await new Promise((ok) => setTimeout(ok, 0));
      expect(processarVendasParadas).toHaveBeenCalledTimes(1);
      expect(toast.success).toHaveBeenCalledWith('Grupo atualizado');
      expect(toast.error).not.toHaveBeenCalled();
      expect(toast.warning).not.toHaveBeenCalled();
      // O lote não rodou: nada de conta nova para reler.
      expect(chavesRelidas(releituras)).not.toContain('["admin-owners"]');
      expect(chavesRelidas(releituras)).not.toContain('["admin-all-members"]');
    } finally {
      releituras.mockRestore();
    }
  });
});
