// A Lista de compras das Encomendas dentro do Regra+ (/encomendas/compras): os mesmos casos das telas de origem
// (adm/compras.test.tsx e adm/compras-estoque.test.tsx: a Lista de compras, os Comprados, a quantidade na célula, os
// alertas do estoque e a entrada no estoque), com um servidor de mentira no lugar do repositório local. Só muda a
// montagem e a escolha nas listas (FiltroDropdown). Ficaram de fora os casos da Ordem de produção (outra tela). Casos
// novos do Regra+: o papel `leitura`, a entrada recusada pelo servidor e o link dos insumos.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { PRODUTOS_DA_PLANILHA, RECEITAS } from '@/test/fixtures-encomendas/semente';
import {
  adicionarManual,
  adicionarNaLista,
  apagarComprado,
  definirTotal,
  desfazerCompra,
  limparComprados,
  marcarComoComprado,
  marcarEntrada,
  tirarItem,
  type ItemDaLista,
} from '@/encomendas/dominio/compras';
import { ErroDeAcesso } from '@/encomendas/dominio/erros';
import { insumoPeloNome, type Insumo } from '@/encomendas/dominio/insumos';
import { numeroDoPedido, type NovoPedido, type Pedido } from '@/encomendas/dominio/pedidos';

// Telas pesadas (tabelas, janelas): com a suíte inteira rodando junto, 5 s não bastam.
vi.setConfig({ testTimeout: 20_000 });

const estado = vi.hoisted(() => ({ token: 'token-da-sessao' as string | null }));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: { auth: { getSession: async () => ({ data: { session: estado.token ? { access_token: estado.token } : null } }) } },
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

const { default: ComprasPage } = await import('@/pages/encomendas/ComprasPage');

const LIMAO = { produtoId: 'torta-de-limao-com-merengue-tostado-20cm', nome: 'Torta de Limão com Merengue Tostado - 20cm' };
const ALHO = { produtoId: 'torta-mousse-de-alho-poro', nome: 'Torta Mousse de Alho Poró' };
const ORIGEM_LIMAO = `produto:${LIMAO.produtoId}`;
const ORIGEM_ALHO = `produto:${ALHO.produtoId}`;
const COMPROVANTE = { nomeDoArquivo: 'comprovante.png', tipo: 'image/png', conteudo: '/api/midia/comprovante/p-1', enviadoEm: '2026-10-06T12:00:00.000Z' };

// ---------- o servidor de mentira (POST /api/repositorio, GET /api/regramais/entrada) ----------

const servidor = {
  pedidos: [] as Pedido[],
  lista: [] as ItemDaLista[],
  insumos: [] as Insumo[],
  planos: [] as { id: string; nome: string }[],
  /** O que a verificação do estoque (alertas automáticos) deixa na lista, quando roda. */
  alertas: [] as ItemDaLista[],
  entradas: [] as { chave: string; entrada: unknown }[],
  papel: 'adm' as 'adm' | 'leitura',
  chamadas: [] as { grupo: string; metodo: string; args: unknown[] }[],
  falhas: new Map<string, { status: number; mensagem: string }>(),
};

const json = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status });
const erro = (mensagem: string, status = 400) => json({ erro: mensagem }, status);
const chamadasDe = (metodo: string) => servidor.chamadas.filter((c) => c.metodo === metodo);

function insumo(nome: string, extra: Partial<Insumo> = {}): Insumo {
  const i: Insumo = { id: `i-${servidor.insumos.length + 1}`, nome, categoria: 'Teste', unidade: 'kg', precoPorEmbalagem: 20, quantidadeNaEmbalagem: 1, alertaQuando: 'atingir', saldo: 0, ...extra };
  servidor.insumos.push(i);
  return i;
}
function criarPedido(): Pedido {
  const n = servidor.pedidos.length;
  const novo: NovoPedido = {
    contaId: 'conta-ana',
    itens: [{ ...LIMAO, modo: 'unidades', quantidade: 2, precoAplicado: 100, valor: 200 }],
    subtotal: 200,
    total: 200,
    formaDePagamento: 'pix',
    comprovante: COMPROVANTE,
    situacaoDoPagamento: 'Confirmado',
    situacaoDaEntrega: 'A preparar',
    dados: { nomeCompleto: 'Ana Souza', email: 'ana@ex.com', whatsapp: '(11) 98765-4321' },
    entrega: { tipo: 'entrega', data: '2026-12-24' },
  };
  const p: Pedido = { ...novo, id: `p-${n + 1}`, numero: 5400 + n, criadoEm: new Date(Date.UTC(2026, 9, 1 + n, 12)).toISOString() };
  servidor.pedidos.push(p);
  return p;
}
const manual = (nome: string, unidade: string, quantidade: number) => (servidor.lista = adicionarManual(servidor.lista, { nome, unidade, quantidade }));
const daOrigem = (nome: string, unidade: string, quantidade: number, origem: string) => (servidor.lista = adicionarNaLista(servidor.lista, { nome, unidade, quantidade }, origem));
const comprar = (chave: string) => (servidor.lista = marcarComoComprado(servidor.lista, chave));

async function repositorio(grupo: string, metodo: string, args: unknown[]): Promise<Response> {
  servidor.chamadas.push({ grupo, metodo, args });
  const falha = servidor.falhas.get(`${grupo}.${metodo}`);
  if (falha) return erro(falha.mensagem, falha.status);
  const resposta = (resultado: unknown) => json(resultado === undefined ? { vazio: true, versao: 1 } : { resultado, versao: 1 });
  if (grupo === 'pedidos' && metodo === 'listar') return resposta(servidor.pedidos);
  if (grupo === 'produtos' && metodo === 'listar') return resposta(PRODUTOS_DA_PLANILHA);
  if (grupo === 'receitas' && metodo === 'listar') return resposta(RECEITAS);
  if (grupo === 'precos' && metodo === 'obter') return resposta({});
  if (grupo === 'insumos' && metodo === 'listar') return resposta(servidor.insumos);
  if (grupo === 'planosDeEvento' && metodo === 'listar') return resposta(servidor.planos);
  if (grupo !== 'compras') return erro(`Método desconhecido: ${grupo}.${metodo}`, 404);
  try {
    const [chave] = args as [string];
    if (metodo === 'listar') return resposta(servidor.lista);
    if (metodo === 'faltas') return resposta({});
    if (metodo === 'verificarEstoque') {
      if (servidor.alertas.length) servidor.lista = [...servidor.alertas];
      return resposta(undefined);
    }
    if (metodo === 'adicionarManual') servidor.lista = adicionarManual(servidor.lista, args[0] as { nome: string; unidade: string; quantidade: number });
    else if (metodo === 'remover') servidor.lista = tirarItem(servidor.lista, chave);
    else if (metodo === 'comprar') servidor.lista = marcarComoComprado(servidor.lista, chave);
    else if (metodo === 'desfazerCompra') servidor.lista = desfazerCompra(servidor.lista, chave);
    else if (metodo === 'apagarComprado') servidor.lista = apagarComprado(servidor.lista, chave);
    else if (metodo === 'limparComprados') servidor.lista = limparComprados(servidor.lista);
    else if (metodo === 'definirTotal') servidor.lista = definirTotal(servidor.lista, chave, args[1] as number, args[2] as string);
    else if (metodo === 'registrarEntrada') {
      const item = servidor.lista.find((i) => i.chave === chave)!;
      if (!insumoPeloNome(servidor.insumos, item.nome)) throw new ErroDeAcesso(`Cadastre o insumo "${item.nome}" antes de registrar a entrada no estoque.`);
      servidor.entradas.push({ chave, entrada: args[1] });
      servidor.lista = marcarEntrada(servidor.lista, chave);
    } else return erro(`Método desconhecido: ${grupo}.${metodo}`, 404);
    return resposta(undefined);
  } catch (e) {
    if (e instanceof ErroDeAcesso) return erro(e.message, 400);
    throw e;
  }
}

const fetchFalso = vi.fn(async (url: string, init?: RequestInit) => {
  const caminho = new URL(url).pathname;
  if (caminho === '/api/regramais/entrada') {
    return json({ loja: { id: 'l1', nome: 'Festa Salva', endereco: 'menu.festasalva.com.br/festa-salva' }, papel: servidor.papel, plataforma: false });
  }
  if (caminho === '/api/repositorio') {
    const { grupo, metodo, args } = JSON.parse(String(init?.body));
    return repositorio(grupo, metodo, args);
  }
  return erro('Não encontrado.', 404);
});

// ---------- montagem e atalhos ----------

function LocalAtual() {
  const { pathname, search } = useLocation();
  return <p data-testid="local">{pathname + search}</p>;
}

function montar() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const tela = render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/encomendas/compras']}>
        <Routes>
          <Route path="/encomendas/compras" element={<><LocalAtual /><ComprasPage /></>} />
          <Route path="/encomendas/producao" element={<><LocalAtual /><p>PRODUCAO</p></>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return { ...tela, qc };
}

/** Espera a resposta da entrada (o papel) ser aplicada: "sem botão" também vale enquanto o papel ainda carrega. */
const esperarOPapel = (qc: QueryClient) => waitFor(() => expect(qc.getQueryState(['encomendas', 'entrada', 'u1'])?.status).toBe('success'));

beforeEach(() => {
  servidor.pedidos = [];
  servidor.lista = [];
  servidor.insumos = [];
  servidor.planos = [];
  servidor.alertas = [];
  servidor.entradas = [];
  servidor.papel = 'adm';
  servidor.chamadas = [];
  servidor.falhas = new Map();
  estado.token = 'token-da-sessao';
  fetchFalso.mockClear();
  vi.stubGlobal('fetch', fetchFalso);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const linha = (nome: RegExp) => within(screen.getByRole('table', { name: 'Lista de compras' })).getByRole('row', { name: nome });
const comprado = (nome: RegExp) => within(screen.getByRole('table', { name: 'Comprados' })).getByRole('row', { name: nome });
const clicar = (el: Element) => fireEvent.click(el);
const botao = (nome: string | RegExp) => screen.getByRole('button', { name: nome });
const digitar = (campo: HTMLElement, texto: string) => fireEvent.change(campo, { target: { value: texto } });
const enter = (campo: HTMLElement) => fireEvent.keyDown(campo, { key: 'Enter' });

/** O botão de uma lista de escolha (cada uma mora num grupo com o nome dela). */
const botaoDoFiltro = (rotulo: string, dentro: HTMLElement | Document = document) =>
  within(dentro as HTMLElement).getByRole('group', { name: rotulo }).querySelector('button') as HTMLButtonElement;
const abrirMenu = (b: HTMLElement) => fireEvent.keyDown(b, { key: 'Enter' }); // o jsdom não tem PointerEvent de verdade
function escolher(rotulo: string, nome: string, dentro?: HTMLElement) {
  abrirMenu(botaoDoFiltro(rotulo, dentro));
  const opcao = screen.getAllByRole('menuitemcheckbox').find((o) => o.textContent === nome);
  if (!opcao) throw new Error(`Opção "${nome}" não encontrada em ${rotulo}.`);
  fireEvent.click(opcao);
}

/** Abre a tela e espera a lista; para o ADM, espera também o papel chegar (os botões que gravam só existem com ele). */
async function abrir() {
  const { qc } = montar();
  await screen.findByRole('table', { name: 'Lista de compras' }).catch(() => undefined);
  await esperarOPapel(qc);
  if (servidor.papel === 'adm') await waitFor(() => expect(screen.getByRole('button', { name: 'Adicionar item' })).toBeInTheDocument());
  return qc;
}

// ================= a lista =================

describe('Lista de compras', () => {
  it('sem título repetido, sem <select>, página encostada na esquerda; avisa quando está vazia e leva à Produção', async () => {
    montar();
    expect(await screen.findByText('Nenhum ingrediente na lista.')).toBeInTheDocument();
    const pagina = document.querySelector('.max-w-7xl')!;
    expect(pagina).toHaveClass('px-4', 'md:px-8');
    expect(pagina).not.toHaveClass('mx-auto');
    expect(screen.queryByRole('heading', { level: 1 })).toBeNull();
    expect(document.querySelector('select')).toBeNull();
    clicar(screen.getByRole('link', { name: 'Produção' }));
    expect(await screen.findByTestId('local')).toHaveTextContent('/encomendas/producao');
  });

  it('na impressão sai o título "Lista de compras" (um h2 que só aparece no papel; o da tela fica no cabeçalho do Regra+)', async () => {
    montar();
    expect(await screen.findByText('Nenhum ingrediente na lista.')).toBeInTheDocument();
    const titulo = screen.getByRole('heading', { level: 2, name: 'Lista de compras' });
    expect(titulo).toHaveClass('hidden', 'print:block');
    expect(screen.queryByRole('heading', { level: 1 })).toBeNull();
  });

  it('o nome aparece no padrão de escrita (primeira letra maiúscula), sem mudar o dado guardado (pedido da dona de 04/11/2026)', async () => {
    manual('cenoura cubinhos', 'kg', 2);
    await abrir();
    expect(within(linha(/cenoura cubinhos/i)).getByText('Cenoura cubinhos')).toBeInTheDocument();
    expect(screen.queryByText('cenoura cubinhos')).toBeNull();
    expect(botao('Marcar como comprado: Cenoura cubinhos')).toBeInTheDocument();
    expect(servidor.lista.map((i) => i.nome)).toEqual(['cenoura cubinhos']);
  });

  it('as origens dos pedidos e dos dados antigos da Produção por produto aparecem com o nome do pedido e do produto', async () => {
    const p = criarPedido();
    daOrigem('Claras', 'g', 140, `pedido:${p.id}`);
    daOrigem('Manteiga sem sal', 'g', 147, ORIGEM_ALHO);
    daOrigem('Açúcar refinado', 'g', 560, ORIGEM_LIMAO);
    await abrir();
    expect(await within(linha(/Claras/)).findByText(`Pedido ${numeroDoPedido(p.numero)}`)).toBeInTheDocument();
    expect(await within(linha(/Manteiga sem sal/)).findByText('Torta Mousse de Alho Poró')).toBeInTheDocument();
    expect(await within(linha(/Açúcar refinado/)).findByText('Torta de Limão com Merengue Tostado - 20cm')).toBeInTheDocument();
    expect(within(linha(/Claras/)).getByText('Produção')).toBeInTheDocument();
  });

  it('falha ao salvar avisa e a linha continua; no celular "Desfazer" é só o ícone, com nome', async () => {
    daOrigem('Claras', 'g', 140, ORIGEM_LIMAO);
    daOrigem('Açúcar refinado', 'g', 560, ORIGEM_LIMAO);
    comprar('acucar refinado');
    servidor.falhas.set('compras.comprar', { status: 500, mensagem: 'sem conexão' });
    await abrir();

    clicar(botao('Marcar como comprado: Claras'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível salvar.');
    expect(linha(/Claras/)).toBeInTheDocument();

    clicar(botao(/Comprados/));
    const desfazer = botao('Desfazer: Açúcar refinado');
    expect(desfazer).toHaveAttribute('title', 'Desfazer');
    expect(within(desfazer).getByText('Desfazer')).toHaveClass('hidden', 'sm:inline');
  });

  it('o link dos insumos abre o sistema das Encomendas em outra aba', async () => {
    manual('Fita de cetim', 'und', 3);
    await abrir();
    const link = screen.getByRole('link', { name: 'Ver insumos' });
    expect(link).toHaveAttribute('href', 'https://menu.festasalva.com.br/adm/insumos');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('Imprimir chama a impressão', async () => {
    const imprimir = vi.fn();
    vi.stubGlobal('print', imprimir);
    manual('Fita de cetim', 'und', 3);
    await abrir();
    clicar(botao('Imprimir'));
    expect(imprimir).toHaveBeenCalledTimes(1);
  });
});

// ================= Adicionar item =================

describe('Lista de compras: Adicionar item', () => {
  it('o servidor recusa o vazio e a janela fica aberta; o insumo do cadastro é sugerido e traz a unidade; o item entra com a origem Manual', async () => {
    insumo('Chocolate do teste');
    await abrir();
    expect(await screen.findByText('Nenhum ingrediente na lista.')).toBeInTheDocument();

    clicar(botao('Adicionar item'));
    const janela = await screen.findByRole('dialog', { name: 'Adicionar item' });
    clicar(within(janela).getByRole('button', { name: 'Adicionar' }));
    expect(await within(janela).findByRole('alert')).toHaveTextContent('Informe o nome do item.');
    expect(screen.getByRole('dialog', { name: 'Adicionar item' })).toBeInTheDocument();
    // a unidade aparece uma vez só: o rótulo do campo
    expect(within(janela).getAllByText('Unidade')).toHaveLength(1);
    expect(botaoDoFiltro('Unidade', janela)).toHaveTextContent('Escolha');

    // sugestão do cadastro: a unidade do insumo já vem escolhida
    await waitFor(() => expect(janela.querySelector('datalist option[value="Chocolate do teste"]')).not.toBeNull());
    digitar(within(janela).getByLabelText('Nome'), 'Chocolate do teste');
    expect(botaoDoFiltro('Unidade', janela)).toHaveTextContent('kg');
    digitar(within(janela).getByLabelText('Quantidade'), '1,5');
    clicar(within(janela).getByRole('button', { name: 'Adicionar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(within(await screen.findByRole('table', { name: 'Lista de compras' })).getByRole('row', { name: /Chocolate do teste/ })).toHaveTextContent('1,5 kg');
    expect(within(linha(/Chocolate do teste/)).getByText('Manual')).toBeInTheDocument();

    // item que não está no cadastro: nome, quantidade e unidade à mão
    clicar(botao('Adicionar item'));
    const outra = await screen.findByRole('dialog', { name: 'Adicionar item' });
    digitar(within(outra).getByLabelText('Nome'), 'Fita de cetim');
    digitar(within(outra).getByLabelText('Quantidade'), '3');
    escolher('Unidade', 'und', outra);
    clicar(within(outra).getByRole('button', { name: 'Adicionar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(linha(/Fita de cetim/)).toHaveTextContent('3 und'));
    expect(servidor.lista.map((i) => [i.nome, i.partes.map((p) => [p.origem, p.quantidade, p.unidade])])).toEqual([
      ['Chocolate do teste', [['manual', 1.5, 'kg']]],
      ['Fita de cetim', [['manual', 3, 'und']]],
    ]);
  });
});

// ================= a quantidade na célula =================

describe('Lista de compras: quantidade na célula', () => {
  it('clicar no número abre o campo; Esc desiste; a regra recusa o que não é maior que zero; Enter grava; sair do campo também grava', async () => {
    manual('Fita de cetim', 'und', 3);
    await abrir();
    const numero = await screen.findByRole('button', { name: 'Editar quantidade: Fita de cetim' });
    // o próprio número é o botão; não há um botão de lápis na linha
    expect(numero).toHaveTextContent('3 und');
    expect(within(linha(/Fita de cetim/)).getAllByRole('button', { name: /quantidade/ })).toHaveLength(1);
    expect(linha(/Fita de cetim/).querySelector('svg.lucide-pencil')).toBeNull();

    // Esc desiste: nada muda
    clicar(numero);
    let campo = within(linha(/Fita de cetim/)).getByRole('textbox', { name: 'Quantidade: Fita de cetim' });
    expect(campo).toHaveValue('3');
    expect(campo).toHaveFocus();
    digitar(campo, '9');
    fireEvent.keyDown(campo, { key: 'Escape' });
    expect(within(linha(/Fita de cetim/)).queryByRole('textbox')).toBeNull();
    expect(linha(/Fita de cetim/)).toHaveTextContent('3 und');
    expect(servidor.lista[0].partes[0].quantidade).toBe(3);

    // zero e texto: recusa, o campo continua aberto com o aviso
    clicar(botao('Editar quantidade: Fita de cetim'));
    campo = within(linha(/Fita de cetim/)).getByRole('textbox', { name: 'Quantidade: Fita de cetim' });
    digitar(campo, '0');
    enter(campo);
    expect(await within(linha(/Fita de cetim/)).findByRole('alert')).toHaveTextContent('A quantidade precisa ser maior que zero.');
    expect(campo).toHaveAttribute('aria-invalid', 'true');
    digitar(campo, 'abc');
    enter(campo);
    expect(within(linha(/Fita de cetim/)).getByRole('alert')).toHaveTextContent('Informe um número (em und).');
    expect(servidor.lista[0].partes[0].quantidade).toBe(3);

    // Enter grava e a célula mostra na hora; a origem fica como estava e a diferença vira o "Ajuste manual"
    digitar(campo, '5');
    enter(campo);
    await waitFor(() => expect(within(linha(/Fita de cetim/)).queryByRole('textbox')).toBeNull());
    expect(linha(/Fita de cetim/)).toHaveTextContent('5 und');
    await waitFor(() => expect(servidor.lista[0].partes.map((x) => [x.origem, x.quantidade])).toEqual([['manual', 3], ['ajuste', 2]]));

    // sair do campo também grava
    clicar(botao('Editar quantidade: Fita de cetim'));
    campo = within(linha(/Fita de cetim/)).getByRole('textbox', { name: 'Quantidade: Fita de cetim' });
    digitar(campo, '7');
    fireEvent.blur(campo);
    await waitFor(() => expect(servidor.lista[0].partes.map((x) => [x.origem, x.quantidade])).toEqual([['manual', 3], ['ajuste', 4]]));
    await waitFor(() => expect(linha(/Fita de cetim/)).toHaveTextContent('7 und'));
  });

  it('a regra do servidor recusada na gravação aparece na célula, com a mensagem dele', async () => {
    manual('Fita de cetim', 'und', 3);
    servidor.falhas.set('compras.definirTotal', { status: 409, mensagem: 'O item mudou. Atualize a lista.' });
    await abrir();
    clicar(await screen.findByRole('button', { name: 'Editar quantidade: Fita de cetim' }));
    const campo = within(linha(/Fita de cetim/)).getByRole('textbox', { name: 'Quantidade: Fita de cetim' });
    digitar(campo, '5');
    enter(campo);
    expect(await within(linha(/Fita de cetim/)).findByRole('alert')).toHaveTextContent('O item mudou. Atualize a lista.');
  });

  it('item com mais de uma origem: edita o TOTAL na célula; a mais vira "Ajuste manual", a menos diminui as origens na proporção; o detalhe mostra cada parte', async () => {
    manual('Fita de cetim', 'und', 3);
    daOrigem('Fita de cetim', 'und', 2, ORIGEM_LIMAO);
    await abrir();
    clicar(await screen.findByRole('button', { name: 'Editar quantidade: Fita de cetim' }));
    // sem janela: o campo abre na célula, com o total
    expect(screen.queryByRole('dialog')).toBeNull();
    let campo = within(linha(/Fita de cetim/)).getByRole('textbox', { name: 'Quantidade: Fita de cetim' });
    expect(campo).toHaveValue('5');
    digitar(campo, '8');
    enter(campo);
    await waitFor(() =>
      expect(servidor.lista[0].partes.map((x) => [x.origem, x.quantidade])).toEqual([
        ['manual', 3],
        [ORIGEM_LIMAO, 2],
        ['ajuste', 3],
      ]),
    );
    await waitFor(() => expect(linha(/Fita de cetim/)).toHaveTextContent('8 und'));
    expect(within(linha(/Fita de cetim/)).getByText('Ajuste manual')).toBeInTheDocument();

    // o detalhe (fechado de início) mostra quanto cada parte pede
    const detalhe = within(linha(/Fita de cetim/)).getByRole('button', { name: 'Detalhe: Fita de cetim' });
    expect(detalhe).toHaveAttribute('aria-expanded', 'false');
    clicar(detalhe);
    expect(detalhe).toHaveAttribute('aria-expanded', 'true');
    const partes = within(screen.getByRole('list', { name: 'Detalhe da quantidade: Fita de cetim' }));
    await waitFor(() =>
      expect(partes.getAllByRole('listitem').map((l) => l.textContent)).toEqual(['Manual3 und', `Produção: ${LIMAO.nome}2 und`, 'Ajuste manual3 und']),
    );

    // a menos: o ajuste sai e as origens diminuem na proporção (3 : 2), somando exatamente 4
    clicar(botao('Editar quantidade: Fita de cetim'));
    campo = within(linha(/Fita de cetim/)).getByRole('textbox', { name: 'Quantidade: Fita de cetim' });
    digitar(campo, '4');
    enter(campo);
    await waitFor(() =>
      expect(servidor.lista[0].partes.map((x) => [x.origem, x.quantidade])).toEqual([
        ['manual', 2.4],
        [ORIGEM_LIMAO, 1.6],
      ]),
    );
    await waitFor(() => expect(linha(/Fita de cetim/)).toHaveTextContent('4 und'));
  });

  it('o que veio em g aparece em kg (a unidade do insumo); aceita g ou kg digitado junto; a origem fica como veio e a diferença vai no Ajuste manual', async () => {
    insumo('Chocolate do teste'); // em kg
    daOrigem('Chocolate do teste', 'g', 560, ORIGEM_LIMAO);
    await abrir();

    clicar(await screen.findByRole('button', { name: 'Editar quantidade: Chocolate do teste' }));
    let campo = within(linha(/Chocolate do teste/)).getByRole('textbox', { name: 'Quantidade: Chocolate do teste' });
    expect(campo).toHaveValue('0,56');
    expect(within(linha(/Chocolate do teste/)).getByText('kg')).toBeInTheDocument();
    digitar(campo, '0,8');
    enter(campo);
    // a origem fica em g, como veio; os 240 g a mais vão no "Ajuste manual", na unidade digitada
    await waitFor(() =>
      expect(servidor.lista[0].partes).toEqual([
        { origem: ORIGEM_LIMAO, unidade: 'g', quantidade: 560 },
        { origem: 'ajuste', unidade: 'kg', quantidade: 0.24 },
      ]),
    );

    // noutra unidade da mesma medida, digitada junto: 900 g
    clicar(await screen.findByRole('button', { name: 'Editar quantidade: Chocolate do teste' }));
    campo = within(linha(/Chocolate do teste/)).getByRole('textbox', { name: 'Quantidade: Chocolate do teste' });
    digitar(campo, '900 g');
    enter(campo);
    await waitFor(() =>
      expect(servidor.lista[0].partes).toEqual([
        { origem: ORIGEM_LIMAO, unidade: 'g', quantidade: 560 },
        { origem: 'ajuste', unidade: 'kg', quantidade: 0.34 },
      ]),
    );
    // a soma das partes aparece na unidade do insumo
    await waitFor(() => expect(linha(/Chocolate do teste/)).toHaveTextContent('0,9 kg'));

    // unidade de outra medida não vale
    clicar(botao('Editar quantidade: Chocolate do teste'));
    campo = within(linha(/Chocolate do teste/)).getByRole('textbox', { name: 'Quantidade: Chocolate do teste' });
    digitar(campo, '2 L');
    enter(campo);
    expect(within(linha(/Chocolate do teste/)).getByRole('alert')).toHaveTextContent('Informe um número (em g ou kg).');
  });
});

// ================= alertas do estoque e entrada no estoque =================

describe('Lista de compras: alertas do estoque e entrada no estoque', () => {
  it('alerta automático: abrir a página verifica o estoque; o item traz o motivo (zerado ou mínimo) e a quantidade a definir vira quantidade', async () => {
    // o que a verificação do servidor deixa na lista: farinha zerada (faltam 5 kg), açúcar no mínimo (faltam 2 kg), sal sem quantidade
    const base = servidor.lista;
    servidor.lista = [];
    servidor.alertas = [
      { chave: 'farinha do teste', nome: 'Farinha do teste', partes: [{ origem: 'estoque', unidade: 'kg', quantidade: 5, motivo: 'zerado' }] },
      { chave: 'acucar do teste', nome: 'Açúcar do teste', partes: [{ origem: 'estoque', unidade: 'kg', quantidade: 2, motivo: 'minimo' }] },
      { chave: 'sal do teste', nome: 'Sal do teste', partes: [{ origem: 'estoque', unidade: 'kg', quantidade: 0, motivo: 'zerado' }] },
    ] as ItemDaLista[];
    insumo('Sal do teste');
    expect(base).toEqual([]);
    montar();
    await screen.findByRole('table', { name: 'Lista de compras' });
    expect(chamadasDe('verificarEstoque')).toHaveLength(1);
    expect(within(linha(/Farinha do teste/)).getByText('Alerta automático')).toBeInTheDocument();
    expect(within(linha(/Farinha do teste/)).getByText('Estoque zerado')).toBeInTheDocument();
    expect(linha(/Farinha do teste/)).toHaveTextContent('5 kg');
    expect(within(linha(/Açúcar do teste/)).getByText('Estoque mínimo')).toBeInTheDocument();
    expect(linha(/Açúcar do teste/)).toHaveTextContent('2 kg');
    expect(within(linha(/Sal do teste/)).getByText('A definir')).toBeInTheDocument();

    clicar(await screen.findByRole('button', { name: 'Definir quantidade: Sal do teste' }));
    const campo = within(linha(/Sal do teste/)).getByRole('textbox', { name: 'Quantidade: Sal do teste' });
    expect(campo).toHaveValue('');
    digitar(campo, '4');
    enter(campo);
    await waitFor(() => expect(linha(/Sal do teste/)).toHaveTextContent('4 kg'));
    expect(within(linha(/Sal do teste/)).queryByText('A definir')).toBeNull();
  });

  it('a verificação do estoque que falha avisa, sem esconder a lista', async () => {
    manual('Fita de cetim', 'und', 3);
    servidor.falhas.set('compras.verificarEstoque', { status: 500, mensagem: 'falhou' });
    montar();
    expect(await screen.findByText('Não foi possível verificar o estoque.')).toBeInTheDocument();
    expect(linha(/Fita de cetim/)).toBeInTheDocument();
  });

  it('comprado → Registrar entrada no estoque uma vez só: a janela vem com a quantidade na unidade do insumo; depois o item fica como entrada registrada e não é mais oferecido', async () => {
    insumo('Chocolate do teste');
    manual('Chocolate do teste', 'g', 2500);
    manual('Fita de cetim', 'und', 3);
    await abrir();
    clicar(botao('Marcar como comprado: Chocolate do teste'));
    clicar(await screen.findByRole('button', { name: 'Marcar como comprado: Fita de cetim' }));
    await screen.findByRole('button', { name: 'Desfazer: Fita de cetim' }); // "Comprados" já aberto depois de marcar

    // sem insumo no cadastro: a mensagem da regra, e nada entra no estoque
    clicar(within(comprado(/Fita de cetim/)).getByRole('button', { name: 'Registrar entrada no estoque: Fita de cetim' }));
    expect(await within(comprado(/Fita de cetim/)).findByRole('alert')).toHaveTextContent('Cadastre o insumo "Fita de cetim" antes de registrar a entrada no estoque.');
    expect(servidor.entradas).toHaveLength(0);

    clicar(within(comprado(/Chocolate do teste/)).getByRole('button', { name: 'Registrar entrada no estoque: Chocolate do teste' }));
    const janela = await screen.findByRole('dialog', { name: 'Registrar entrada no estoque: Chocolate do teste' });
    expect(within(janela).getByLabelText('Quantidade comprada')).toHaveValue('2,5'); // 2500 g, na unidade do insumo (kg)
    clicar(within(janela).getByRole('button', { name: 'Registrar entrada' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(await within(comprado(/Chocolate do teste/)).findByText('Entrada registrada no estoque')).toBeInTheDocument();
    // nem registrar de novo, nem desfazer: só "Remover dos comprados"
    expect(within(comprado(/Chocolate do teste/)).getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual(['Remover dos comprados: Chocolate do teste']);
    expect(servidor.entradas).toEqual([{ chave: 'chocolate do teste', entrada: { quantidade: 2.5, unidade: 'kg' } }]);
  });

  it('a entrada recusada pelo servidor mostra a mensagem dele e a janela fica aberta', async () => {
    insumo('Chocolate do teste');
    manual('Chocolate do teste', 'kg', 2);
    comprar('chocolate do teste');
    servidor.falhas.set('compras.registrarEntrada', { status: 409, mensagem: 'Não há compra deste item esperando a entrada no estoque.' });
    await abrir();
    clicar(await screen.findByRole('button', { name: /Comprados/ }));
    clicar(await screen.findByRole('button', { name: 'Registrar entrada no estoque: Chocolate do teste' }));
    const janela = await screen.findByRole('dialog', { name: 'Registrar entrada no estoque: Chocolate do teste' });
    clicar(within(janela).getByRole('button', { name: 'Registrar entrada' }));
    expect(await within(janela).findByRole('alert')).toHaveTextContent('Não há compra deste item esperando a entrada no estoque.');
    expect(screen.getByRole('dialog', { name: 'Registrar entrada no estoque: Chocolate do teste' })).toBeInTheDocument();
    expect(within(janela).getByRole('alert')).not.toHaveTextContent('Não foi possível salvar.');
  });

  it('uma falha de rede na entrada mostra o aviso de sempre e a janela fica aberta', async () => {
    insumo('Chocolate do teste');
    manual('Chocolate do teste', 'kg', 2);
    comprar('chocolate do teste');
    servidor.falhas.set('compras.registrarEntrada', { status: 500, mensagem: 'erro interno' });
    await abrir();
    clicar(await screen.findByRole('button', { name: /Comprados/ }));
    clicar(await screen.findByRole('button', { name: 'Registrar entrada no estoque: Chocolate do teste' }));
    const janela = await screen.findByRole('dialog');
    clicar(within(janela).getByRole('button', { name: 'Registrar entrada' }));
    expect(await within(janela).findByRole('alert')).toHaveTextContent('Não foi possível salvar.');
  });
});

// ================= Pendentes e comprados =================

describe('Lista de compras: situação e origens', () => {
  it('um item, várias origens: a quantidade soma na unidade do insumo e cada origem aparece; a situação separa pendentes e comprados', async () => {
    insumo('Chocolate do teste');
    servidor.planos = [{ id: 'e-1', nome: 'Festa da Ana' }];
    daOrigem('Chocolate do teste', 'kg', 0.2, 'receita:torta-de-limao-e-merengue');
    daOrigem('Chocolate do teste', 'g', 300, ORIGEM_LIMAO);
    manual('Chocolate do teste', 'kg', 1);
    daOrigem('Chocolate do teste', 'kg', 0.5, 'evento:e-1');
    manual('Fita de cetim', 'und', 3);
    manual('Laço', 'und', 2);
    comprar('laco');
    await abrir();

    const item = linha(/Chocolate do teste/);
    expect(within(screen.getByRole('table', { name: 'Lista de compras' })).getAllByRole('row', { name: /Chocolate do teste/ })).toHaveLength(1);
    expect(within(item).getByText('2 kg')).toBeInTheDocument(); // 0,2 kg + 300 g + 1 kg + 0,5 kg
    expect(within(item).getByText('Manual')).toBeInTheDocument();
    expect(within(item).getByText('Receita')).toBeInTheDocument();
    expect(within(item).getByText('Produção')).toBeInTheDocument();
    expect(within(item).getByText('Evento')).toBeInTheDocument();
    expect(await within(item).findByText('Torta de limão com merengue tostado')).toBeInTheDocument(); // o nome da receita
    expect(await within(item).findByText('Festa da Ana')).toBeInTheDocument();
    expect(await within(item).findByText(LIMAO.nome)).toBeInTheDocument();

    // sem o filtro de origem (a dona pediu para tirar)
    expect(screen.queryByRole('group', { name: 'Origem' })).toBeNull();

    // por situação
    expect(botaoDoFiltro('Situação')).toHaveTextContent('Pendentes e comprados');
    escolher('Situação', 'Comprados');
    expect(screen.queryByRole('table', { name: 'Lista de compras' })).toBeNull();
    expect(comprado(/Laço/)).toHaveTextContent('2 und');
    escolher('Situação', 'Pendentes');
    expect(linha(/Fita de cetim/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Comprados/ })).toBeNull();
  });
});

// ================= Comprados =================

describe('Lista de compras: Comprados', () => {
  async function preparar() {
    manual('Papel Manteiga', 'und', 3);
    manual('Fita de Cetim', 'und', 5);
    manual('Barbante', 'und', 2);
    await abrir();
    await screen.findByRole('button', { name: 'Marcar como comprado: Papel Manteiga' });
  }
  const comprados = () => screen.getByRole('table', { name: 'Comprados' });
  const linhaComprada = (nome: string) => within(comprados()).getByText(nome).closest('tr')!;

  it('marcar como comprado tira da lista e põe em "Comprados" só com "Desfazer" e "Remover dos comprados"; desfazer devolve igual', async () => {
    await preparar();
    const antes = servidor.lista.find((i) => i.chave === 'papel manteiga');
    clicar(botao('Marcar como comprado: Papel Manteiga'));
    expect(await screen.findByRole('button', { name: 'Desfazer: Papel Manteiga' })).toBeInTheDocument();
    expect(within(screen.getByRole('table', { name: 'Lista de compras' })).queryByText('Papel Manteiga')).toBeNull();
    // Comprados já aberto depois de marcar; sem insumo cadastrado o item manual não pede entrada no estoque... mas aguarda a entrada
    const botoes = within(linhaComprada('Papel Manteiga')).getAllByRole('button').map((b) => b.getAttribute('aria-label'));
    expect(botoes).toContain('Desfazer: Papel Manteiga');
    expect(botoes).toContain('Remover dos comprados: Papel Manteiga');
    expect(botoes.some((b) => /^(Editar|Remover (?!dos comprados)|Marcar como comprado)/.test(b ?? ''))).toBe(false);

    clicar(botao('Desfazer: Papel Manteiga'));
    expect(await screen.findByRole('button', { name: 'Marcar como comprado: Papel Manteiga' })).toBeInTheDocument();
    expect(servidor.lista.find((i) => i.chave === 'papel manteiga')).toEqual(antes);
  });

  it('"Remover" tira o item da lista; "Remover dos comprados" tira um item; "Limpar comprados" pergunta antes e tira todos; os pendentes ficam', async () => {
    await preparar();
    clicar(botao('Remover Barbante'));
    await waitFor(() => expect(servidor.lista.map((i) => i.chave)).toEqual(['papel manteiga', 'fita de cetim']));

    clicar(botao('Marcar como comprado: Papel Manteiga'));
    clicar(await screen.findByRole('button', { name: 'Marcar como comprado: Fita de Cetim' }));
    await screen.findByRole('button', { name: 'Desfazer: Fita de Cetim' });

    clicar(botao('Remover dos comprados: Papel Manteiga'));
    await waitFor(() => expect(servidor.lista.map((i) => i.chave)).toEqual(['fita de cetim']));
    expect(within(comprados()).queryByText('Papel Manteiga')).toBeNull();

    manual('Barbante', 'und', 2);
    clicar(botao('Limpar comprados'));
    const janela = await screen.findByRole('dialog', { name: 'Limpar comprados?' });
    expect(janela).toHaveTextContent('Todos os itens comprados saem da lista. O que ainda falta comprar continua na lista.');
    clicar(within(janela).getByRole('button', { name: 'Voltar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(servidor.lista.map((i) => i.chave)).toEqual(['fita de cetim', 'barbante']);
    expect(chamadasDe('limparComprados')).toHaveLength(0);

    clicar(botao('Limpar comprados'));
    clicar(within(await screen.findByRole('dialog', { name: 'Limpar comprados?' })).getByRole('button', { name: 'Limpar comprados' }));
    await waitFor(() => expect(servidor.lista.map((i) => i.chave)).toEqual(['barbante']));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(await screen.findByRole('button', { name: 'Marcar como comprado: Barbante' })).toBeInTheDocument();
    expect(screen.queryByRole('table', { name: 'Comprados' })).toBeNull();
  });
});

// ================= o papel "leitura" =================

describe('Lista de compras: leitura', () => {
  it('vê a lista, os comprados, as origens e o detalhe da quantidade, mas nenhum botão que grava', async () => {
    servidor.papel = 'leitura';
    insumo('Chocolate do teste');
    manual('Fita de cetim', 'und', 3);
    daOrigem('Fita de cetim', 'und', 2, ORIGEM_LIMAO);
    manual('Laço', 'und', 2);
    comprar('laco');
    manual('Fita de cetim aberta', 'und', 1);
    const qc = await abrir(); // já espera a resposta da entrada (o papel) ser aplicada
    expect(qc.getQueryData<{ papel: string }>(['encomendas', 'entrada', 'u1'])?.papel).toBe('leitura');
    await screen.findByRole('table', { name: 'Lista de compras' });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Detalhe: Fita de cetim' })).toBeInTheDocument());
    clicar(screen.getByRole('button', { name: /Comprados/ }));
    await waitFor(() => expect(screen.getByRole('table', { name: 'Comprados' })).toBeInTheDocument());

    expect(linha(/^Fita de cetim(?! aberta)/)).toHaveTextContent('5 und');
    expect(comprado(/Laço/)).toHaveTextContent('2 und');
    // só os botões que leem: Detalhe, Comprados, Imprimir, a situação (e o link dos insumos)
    expect(screen.queryByRole('button', { name: 'Adicionar item' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Marcar como comprado/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Remover/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Desfazer/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Registrar entrada/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Limpar comprados' })).toBeNull();
    expect(screen.queryByRole('button', { name: /quantidade:/ })).toBeNull();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.getByRole('button', { name: 'Imprimir' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ver insumos' })).toBeInTheDocument();
    clicar(screen.getByRole('button', { name: 'Detalhe: Fita de cetim' }));
    expect(screen.getByRole('list', { name: 'Detalhe da quantidade: Fita de cetim' })).toBeInTheDocument();
    // quem só lê não pede nada que grava: nem a verificação do estoque
    for (const m of ['verificarEstoque', 'comprar', 'remover', 'adicionarManual', 'definirTotal', 'registrarEntrada', 'limparComprados', 'desfazerCompra', 'apagarComprado'])
      expect(chamadasDe(m)).toHaveLength(0);
  });
});
