// A lista de pedidos das Encomendas dentro do Regra+ (/encomendas/pedidos): os mesmos casos das telas de origem
// (adm/pedidos.test.tsx, pedidos-lote-e-filtros.test.tsx, pedidos-celular-e-a-combinar.test.tsx), com um servidor de
// mentira no lugar do repositório local. Só muda a forma de montar e de escolher nos filtros (FiltroDropdown).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { NovoPedido, Pedido } from '@/encomendas/dominio/pedidos';

// Telas pesadas (menus, janelas, muitas escolhas): com a suíte inteira rodando junto, 5 s não bastam.
vi.setConfig({ testTimeout: 20_000 });

const estado = vi.hoisted(() => ({ token: 'token-da-sessao' as string | null, toastErro: vi.fn() }));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: { auth: { getSession: async () => ({ data: { session: estado.token ? { access_token: estado.token } : null } }) } },
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));
vi.mock('sonner', () => ({ toast: { error: estado.toastErro, success: vi.fn() } }));

const { default: PedidosPage } = await import('@/pages/encomendas/PedidosPage');
const { useVigiaDasEncomendas } = await import('@/encomendas/dados/vigia');
const { cancelarPedido, reabrirPedido, mudarSituacao, numeroDoPedido, MENSAGEM_PEDIDO_NA_LIXEIRA } = await import('@/encomendas/dominio/pedidos');
const { avisarNoTitulo, definirTituloDaAba, tirarAvisoDoTitulo } = await import('@/encomendas/telas/pedidos/titulo-da-aba');

const COMPROVANTE = { nomeDoArquivo: 'comprovante.png', tipo: 'image/png', conteudo: 'data:image/png;base64,eA==', enviadoEm: '2026-10-06T12:00:00.000Z' };
const TORTA = 'torta-mousse-de-alho-poro';

function novo(nome: string, extra: Partial<NovoPedido> = {}): NovoPedido {
  return {
    contaId: `conta-${nome}`,
    itens: [{ produtoId: TORTA, nome: 'Torta Mousse de Alho Poró', modo: 'unidades', quantidade: 1, precoAplicado: 164.4, valor: 164.4 }],
    subtotal: 164.4,
    total: 164.4,
    formaDePagamento: 'pix',
    comprovante: COMPROVANTE,
    situacaoDoPagamento: 'Comprovante enviado',
    situacaoDaEntrega: 'A preparar',
    dados: { nomeCompleto: `${nome} Souza`, email: `${nome.toLowerCase()}@ex.com`, whatsapp: '(11) 98765-4321' },
    endereco: { cep: '01234-567', logradouro: 'Rua A', numero: '10', complemento: '', bairro: 'Centro', cidade: 'São Paulo', uf: 'SP' },
    entrega: { tipo: 'entrega' },
    ...extra,
  };
}

// ---------- o servidor de mentira (POST /api/repositorio, GET /api/versao, GET /api/regramais/entrada) ----------

const servidor = {
  pedidos: [] as Pedido[],
  versao: 1,
  papel: 'adm' as 'adm' | 'leitura',
  chamadas: [] as { metodo: string; args: unknown[] }[],
  falhas: new Set<string>(),
  statusDaFalha: 500,
  mensagemDaFalha: 'Sem conexão com o sistema.',
  listaFalha: false,
};

const json = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status });
const erro = (mensagem: string, status = 400) => json({ erro: mensagem }, status);

/** Cria um pedido no servidor (o número e a data seguem a ordem de criação). */
function criar(nome: string, extra: Partial<NovoPedido> = {}): Pedido {
  const n = servidor.pedidos.length;
  const p: Pedido = { ...novo(nome, extra), id: `p-${n + 1}`, numero: 5400 + n, criadoEm: new Date(Date.UTC(2026, 9, 1 + n, 12)).toISOString() };
  servidor.pedidos.push(p);
  return p;
}
/** Muda um pedido direto no servidor (como se outra pessoa tivesse mexido). */
function salvar(p: Pedido, mudanca: Partial<Pedido>): Pedido {
  const novoP = { ...p, ...mudanca };
  servidor.pedidos = servidor.pedidos.map((x) => (x.id === p.id ? novoP : x));
  return novoP;
}
const guardado = (p: Pedido) => servidor.pedidos.find((x) => x.id === p.id);

function repositorio(metodo: string, args: unknown[]): Response {
  servidor.chamadas.push({ metodo, args });
  if (servidor.falhas.has(metodo)) return erro(servidor.mensagemDaFalha, servidor.statusDaFalha);
  const agora = new Date().toISOString();
  const achar = (id: unknown) => servidor.pedidos.find((p) => p.id === id);
  const gravou = (resultado: unknown) => {
    servidor.versao++;
    return json({ resultado, versao: servidor.versao });
  };
  switch (metodo) {
    case 'listar':
      if (servidor.listaFalha) return erro('Sem conexão com o sistema.', 500);
      return json({ resultado: [...servidor.pedidos].sort((a, b) => b.numero - a.numero), versao: servidor.versao });
    case 'mudarEmLote': {
      const { ids, campo, valor } = args[0] as { ids: string[]; campo: 'situacaoDoPagamento' | 'situacaoDaEntrega'; valor: never };
      const resultados = ids.map((id) => {
        const p = achar(id)!;
        const { pedido, resultado } = mudarSituacao(p, campo, valor);
        if (resultado.alterado) salvar(p, pedido);
        return resultado;
      });
      return gravou(resultados);
    }
    case 'cancelar': {
      const p = achar(args[0]);
      if (!p) return erro('Pedido não encontrado.', 404);
      try {
        salvar(p, cancelarPedido(p, args[1] as { motivo?: string; por?: string }, agora));
      } catch (e) {
        return erro((e as Error).message);
      }
      return gravou(undefined);
    }
    case 'reabrir':
      servidor.pedidos = servidor.pedidos.map((x) => (x.id === args[0] ? reabrirPedido(x) : x));
      return gravou(undefined);
    case 'excluir':
      salvar(achar(args[0])!, { excluidoEm: agora });
      return gravou(undefined);
    case 'restaurar': {
      const { excluidoEm: _fora, ...volta } = achar(args[0])!;
      servidor.pedidos = servidor.pedidos.map((x) => (x.id === volta.id ? volta : x));
      return gravou(undefined);
    }
    case 'apagar':
      servidor.pedidos = servidor.pedidos.filter((p) => p.id !== args[0]);
      return gravou(undefined);
    default:
      return erro(`Método desconhecido: ${metodo}`, 404);
  }
}

const fetchFalso = vi.fn(async (url: string, init?: RequestInit) => {
  const caminho = new URL(url).pathname;
  if (caminho === '/api/regramais/entrada')
    return json({ loja: { id: 'l1', nome: 'Festa Salva', endereco: 'menu.festasalva.com.br/festa-salva' }, papel: servidor.papel, plataforma: false });
  if (caminho === '/api/versao') return json({ versao: servidor.versao });
  if (caminho === '/api/repositorio') {
    const { grupo, metodo, args } = JSON.parse(String(init?.body));
    if (grupo !== 'pedidos') return erro(`Grupo desconhecido: ${grupo}`, 404);
    return repositorio(metodo, args);
  }
  return erro('Não encontrado.', 404);
});

// ---------- montagem e atalhos ----------

function LocalAtual() {
  const { pathname, search } = useLocation();
  return <p data-testid="local">{pathname + search}</p>;
}
function DetalheDeMentira() {
  const ir = useNavigate();
  return <button onClick={() => ir(-1)}>Voltar</button>;
}
function ComVigia({ children }: { children: React.ReactNode }) {
  useVigiaDasEncomendas();
  return <>{children}</>;
}

function montar(rota = '/encomendas/pedidos', { vigia = false } = {}) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const tela = (
    <Routes>
      <Route path="/encomendas/pedidos" element={<><LocalAtual /><PedidosPage /></>} />
      <Route path="/encomendas/pedidos/:id" element={<><LocalAtual /><DetalheDeMentira /></>} />
    </Routes>
  );
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[rota]}>{vigia ? <ComVigia>{tela}</ComVigia> : tela}</MemoryRouter>
    </QueryClientProvider>,
  );
}

/** O que o teste faz como pessoa (o Regra+ não usa o user-event): clicar e digitar. */
const usuario = {
  click: async (el: Element) => void fireEvent.click(el),
  type: async (el: Element, texto: string) => void fireEvent.change(el, { target: { value: texto } }),
};
type Usuario = typeof usuario;

/**
 * Quatro pedidos: Ana (#5400, comprovante enviado, a preparar), Bia (#5401, a combinar, aguardando pagamento, retirada),
 * Caio (#5402, pago, em preparação) e Duda (#5403, pago, pronto).
 */
function preparar() {
  const ana = criar('Ana');
  const bia = criar('Bia', { formaDePagamento: 'a-combinar', comprovante: undefined, situacaoDoPagamento: 'Aguardando pagamento', endereco: undefined, entrega: { tipo: 'retirada', enderecoRetirada: 'Rua do Buffet, 100' } });
  const caio = salvar(criar('Caio'), { situacaoDoPagamento: 'Confirmado', situacaoDaEntrega: 'Em preparação' });
  const duda = salvar(criar('Duda'), { situacaoDoPagamento: 'Confirmado', situacaoDaEntrega: 'Pronto', veiculoId: 'v1' });
  return { ana, bia, caio, duda };
}

/** Abre a tela e espera a lista (e, para o papel de administração, a barra de seleção: o papel já chegou). `vazia`: a vista não tem pedido. */
async function abrir(rota = '/encomendas/pedidos', { vazia = false, ...opcoes }: { vazia?: boolean; vigia?: boolean } = {}): Promise<Usuario> {
  montar(rota, opcoes);
  await screen.findByRole('group', { name: 'Filtros' });
  if (vazia) return usuario;
  await screen.findByRole('list', { name: /^(Lista de pedidos|Pedidos na lixeira)$/ });
  await screen.findByRole('checkbox', { name: 'Selecionar todos os visíveis' });
  return usuario;
}

const lista = () => screen.getByRole('list', { name: 'Lista de pedidos' });
const numerosNaLista = () =>
  within(lista())
    .getAllByRole('link')
    .map((l) => l.getAttribute('aria-label')!.replace('Abrir pedido ', ''));
const caixa = (numero: string) => screen.getByRole('checkbox', { name: `Selecionar pedido ${numero}` });
const todos = () => screen.getByRole('checkbox', { name: 'Selecionar todos os visíveis' });
const linhaDaJanela = (janela: HTMLElement, numero: string) => within(janela).getByText(numero).closest('li') as HTMLElement;

/** O botão de um filtro (cada um mora num grupo com o nome dele). */
const botaoDoFiltro = (rotulo: string, dentro: HTMLElement | Document = document) => within(dentro as HTMLElement).getByRole('group', { name: rotulo }).querySelector('button') as HTMLButtonElement;
const abrirMenu = (botao: HTMLElement) => fireEvent.keyDown(botao, { key: 'Enter' }); // o jsdom não tem PointerEvent de verdade
const itensDoMenu = () => screen.getAllByRole('menuitemcheckbox');
const textoDoFiltro = (rotulo: string) => botaoDoFiltro(rotulo).textContent;
function opcoesDoFiltro(rotulo: string, dentro?: HTMLElement): string[] {
  abrirMenu(botaoDoFiltro(rotulo, dentro));
  const nomes = itensDoMenu().map((i) => i.textContent ?? '');
  fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
  return nomes;
}
/** Escolhe a opção de um filtro pelo nome (a opção mostra a contagem: "Confirmado (2)"). */
function escolher(rotulo: string, nome: string, dentro?: HTMLElement) {
  abrirMenu(botaoDoFiltro(rotulo, dentro));
  const opcao = itensDoMenu().find((o) => new RegExp(`^${nome}( \\(\\d+\\))?$`).test(o.textContent ?? ''));
  if (!opcao) throw new Error(`Opção "${nome}" não encontrada em ${rotulo}.`);
  fireEvent.click(opcao);
}

async function selecionar(u: Usuario, ...numeros: string[]) {
  for (const n of numeros) await u.click(caixa(n));
}

beforeEach(() => {
  servidor.pedidos = [];
  servidor.versao = 1;
  servidor.papel = 'adm';
  servidor.chamadas = [];
  servidor.falhas = new Set();
  servidor.statusDaFalha = 500;
  servidor.mensagemDaFalha = 'Sem conexão com o sistema.';
  servidor.listaFalha = false;
  estado.token = 'token-da-sessao';
  estado.toastErro.mockReset();
  fetchFalso.mockClear();
  vi.stubGlobal('fetch', fetchFalso);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

// ================= adm/pedidos.test.tsx: a lista =================

describe('Pedidos: a lista', () => {
  it('a lista mostra o pedido "#5400" com o cliente e "R$ 164,40", e o link vai para o pedido', async () => {
    const ana = criar('Ana');
    await abrir();
    const link = await screen.findByRole('link', { name: 'Abrir pedido #5400' });
    expect(link).toHaveAttribute('href', `/encomendas/pedidos/${ana.id}`);
    const cartao = within(link.closest('li')!);
    expect(cartao.getByText('#5400')).toBeInTheDocument();
    expect(cartao.getByText('Ana Souza')).toBeInTheDocument();
    expect(cartao.getByText(/164,40/)).toBeInTheDocument();
    expect(document.querySelector('h1')).toBeNull();
  });

  it('sem pedidos, a lista diz "Nenhum pedido registrado."', async () => {
    montar();
    expect(await screen.findByText('Nenhum pedido registrado.')).toBeInTheDocument();
  });

  it('a observação do cliente (10/11/2026) na lista: um sinal com o texto ao passar o mouse; sem ela, nada', async () => {
    const ana = criar('Ana');
    const OBSERVACAO = 'Sem lactose.\nTocar o interfone 2x';
    salvar(ana, { observacoes: OBSERVACAO });
    const semObservacao = criar('Bia');
    await abrir();
    const linha = screen.getByRole('link', { name: `Abrir pedido ${numeroDoPedido(ana.numero)}` }).closest('li')!;
    expect(within(linha).getByRole('img', { name: 'Tem observação' })).toHaveAttribute('title', OBSERVACAO);
    const outra = screen.getByRole('link', { name: `Abrir pedido ${numeroDoPedido(semObservacao.numero)}` }).closest('li')!;
    expect(within(outra).queryByRole('img', { name: 'Tem observação' })).toBeNull();
  });

  it('o pedido cancelado e o de teste levam a marca dele', async () => {
    const ana = criar('Ana');
    criar('Bia', { teste: true });
    salvar(ana, { cancelamento: { em: '2026-10-02T12:00:00.000Z' } });
    await abrir('/encomendas/pedidos?aba=cancelados');
    expect(within(screen.getByRole('link', { name: 'Abrir pedido #5400' }).closest('li')!).getByText('Cancelado')).toBeInTheDocument();
    escolher('Mostrar', 'Ativos');
    await waitFor(() => expect(within(screen.getByRole('link', { name: 'Abrir pedido #5401' }).closest('li')!).getByText('Teste')).toBeInTheDocument());
  });

  it('não há pílulas de situação no topo: só listas de escolha (Mostrar, Pagamento, Entrega e Modalidade); "Mostrar" traz a contagem e o padrão é Ativos', async () => {
    const pedido = criar('Ana');
    const pago = salvar(criar('Bia'), { situacaoDoPagamento: 'Confirmado' });
    const indo = salvar(criar('Caio'), { situacaoDoPagamento: 'Confirmado', situacaoDaEntrega: 'Em transporte' });
    await abrir();

    const filtros = screen.getByRole('group', { name: 'Filtros' });
    const linha = (n: number) => screen.queryByRole('link', { name: new RegExp(numeroDoPedido(n)) });
    expect(screen.queryByRole('group', { name: 'Grupos de Pedidos' })).toBeNull();
    // (os botões dos próprios filtros têm esses nomes; fora do grupo dos filtros, nenhum)
    for (const nome of [/^Todos/, /Aguardando pagamento/, /Pagamento feito/, /Em transporte/, /Finalizado/, /Cancelados/, /^Lixeira/]) expect(screen.queryAllByRole('button', { name: nome }).filter((b) => !filtros.contains(b))).toEqual([]);
    expect(within(filtros).getAllByRole('group').map((g) => g.getAttribute('aria-labelledby') && document.getElementById(g.getAttribute('aria-labelledby')!)?.textContent)).toEqual(['Mostrar', 'Pagamento', 'Entrega', 'Modalidade']);
    expect(textoDoFiltro('Mostrar')).toBe('Ativos (3)');
    expect(opcoesDoFiltro('Mostrar')).toEqual(['Ativos (3)', 'Cancelados (0)', 'Lixeira (0)']);
    for (const n of [pedido.numero, pago.numero, indo.numero]) expect(linha(n)).toBeInTheDocument();

    escolher('Pagamento', 'Comprovante enviado');
    expect(linha(pedido.numero)).toBeInTheDocument();
    expect(linha(pago.numero)).not.toBeInTheDocument();

    escolher('Pagamento', 'Confirmado');
    expect(linha(pago.numero)).toBeInTheDocument();
    expect(linha(pedido.numero)).not.toBeInTheDocument();

    escolher('Entrega', 'Em transporte');
    expect(linha(indo.numero)).toBeInTheDocument();
    expect(linha(pago.numero)).not.toBeInTheDocument();

    escolher('Entrega', 'Entregue');
    expect(screen.getByText('Nenhum pedido com estes filtros.')).toBeInTheDocument();

    escolher('Pagamento', 'Todos os pagamentos');
    escolher('Entrega', 'Todas as situações da entrega');
    escolher('Mostrar', 'Cancelados');
    expect(screen.getByText('Nenhum pedido cancelado.')).toBeInTheDocument();
  });

  it('na Lixeira, "Restaurar" devolve o pedido para a lista', async () => {
    const ana = criar('Ana');
    salvar(ana, { excluidoEm: '2026-10-05T12:00:00.000Z' });
    const u = await abrir('/encomendas/pedidos', { vazia: true });
    expect(textoDoFiltro('Mostrar')).toBe('Ativos (0)');
    expect(opcoesDoFiltro('Mostrar')).toEqual(['Ativos (0)', 'Cancelados (0)', 'Lixeira (1)']);
    expect(screen.queryByRole('link', { name: /#5400/ })).not.toBeInTheDocument();

    escolher('Mostrar', 'Lixeira');
    const item = (await screen.findByRole('link', { name: /#5400/ })).closest('li')!;
    expect(within(item).getByText(/Na lixeira desde/)).toBeInTheDocument();
    await u.click(within(item).getByRole('button', { name: 'Restaurar' }));
    await waitFor(() => expect(textoDoFiltro('Mostrar')).toBe('Lixeira (0)'));
    expect(opcoesDoFiltro('Mostrar')).toEqual(['Ativos (1)', 'Cancelados (0)', 'Lixeira (0)']);
    expect(guardado(ana)?.excluidoEm).toBeUndefined();
  });

  it('se "Restaurar" falhar, avisa com o aviso curto e o pedido continua na lixeira', async () => {
    const ana = criar('Ana');
    salvar(ana, { excluidoEm: '2026-10-05T12:00:00.000Z' });
    servidor.falhas.add('restaurar');
    const u = await abrir('/encomendas/pedidos?aba=lixeira');
    await u.click(within((await screen.findByRole('link', { name: /#5400/ })).closest('li')!).getByRole('button', { name: 'Restaurar' }));
    await waitFor(() => expect(estado.toastErro).toHaveBeenCalledWith('Não foi possível salvar.'));
    expect(guardado(ana)?.excluidoEm).toEqual(expect.any(String));
  });

  it('se "Apagar de vez" falhar, o erro aparece dentro da janela e o pedido continua', async () => {
    const ana = criar('Ana');
    salvar(ana, { excluidoEm: '2026-10-05T12:00:00.000Z' });
    servidor.falhas.add('apagar');
    const u = await abrir('/encomendas/pedidos?aba=lixeira');
    const item = (await screen.findByRole('link', { name: /#5400/ })).closest('li')!;
    await u.click(within(item).getByRole('button', { name: 'Apagar de vez' }));
    const janela = await screen.findByRole('dialog', { name: 'Apagar o pedido #5400 para sempre?' });
    expect(janela).toHaveTextContent('O pedido e o comprovante serão apagados. Esta ação não pode ser desfeita.');
    await u.click(within(janela).getByRole('button', { name: 'Apagar de vez' }));
    expect(await within(janela).findByText(/Não foi possível apagar/)).toBeInTheDocument();
    // e o aviso curto também aparece em cima da lista, como na origem
    expect(screen.getByText('Não foi possível salvar.')).toBeInTheDocument();
    expect(guardado(ana)).toBeDefined();
  });

  it('"Apagar de vez" pergunta antes e apaga o pedido; "Cancelar" não apaga', async () => {
    const ana = criar('Ana');
    salvar(ana, { excluidoEm: '2026-10-05T12:00:00.000Z' });
    const u = await abrir('/encomendas/pedidos?aba=lixeira');
    const item = () => screen.getByRole('link', { name: /#5400/ }).closest('li')!;
    await screen.findByRole('link', { name: /#5400/ });

    await u.click(within(item()).getByRole('button', { name: 'Apagar de vez' }));
    let janela = await screen.findByRole('dialog', { name: 'Apagar o pedido #5400 para sempre?' });
    await u.click(within(janela).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(guardado(ana)).toBeDefined();

    await u.click(within(item()).getByRole('button', { name: 'Apagar de vez' }));
    janela = await screen.findByRole('dialog', { name: 'Apagar o pedido #5400 para sempre?' });
    await u.click(within(janela).getByRole('button', { name: 'Apagar de vez' }));
    expect(await screen.findByText('Nenhum pedido registrado.')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /#5400/ })).not.toBeInTheDocument();
    expect(guardado(ana)).toBeUndefined();
  });
});

describe('Pedidos: filtro no endereço e falha ao carregar', () => {
  it('a escolha de "Mostrar" fica no endereço (?aba=): ao voltar de um pedido, continua a mesma', async () => {
    const pedido = criar('Ana');
    const cancelado = salvar(criar('Bia'), { cancelamento: { em: '2026-10-05T12:00:00.000Z' } });
    const u = await abrir();

    escolher('Mostrar', 'Cancelados');
    expect(screen.getByTestId('local')).toHaveTextContent('/encomendas/pedidos?aba=cancelados');
    await u.click(screen.getByRole('link', { name: new RegExp(numeroDoPedido(cancelado.numero)) }));
    expect(screen.getByTestId('local')).toHaveTextContent(`/encomendas/pedidos/${cancelado.id}`);
    await u.click(await screen.findByRole('button', { name: 'Voltar' }));

    await screen.findByRole('list', { name: 'Lista de pedidos' });
    expect(textoDoFiltro('Mostrar')).toBe('Cancelados (1)');
    expect(screen.getByRole('link', { name: new RegExp(numeroDoPedido(cancelado.numero)) })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: new RegExp(numeroDoPedido(pedido.numero)) })).not.toBeInTheDocument();
  });

  it('abrir o endereço ?aba=lixeira ou ?aba=cancelados já mostra essa escolha; um endereço antigo de pílula (?aba=aguardando-pagamento) cai em Ativos', async () => {
    const pedido = criar('Ana');
    salvar(pedido, { excluidoEm: '2026-10-05T12:00:00.000Z' });
    await abrir('/encomendas/pedidos?aba=lixeira');
    expect(textoDoFiltro('Mostrar')).toBe('Lixeira (1)');
    expect(screen.getByRole('button', { name: 'Restaurar' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Apagar de vez' })).toBeInTheDocument();
    cleanup();

    montar('/encomendas/pedidos?aba=cancelados');
    await waitFor(() => expect(textoDoFiltro('Mostrar')).toBe('Cancelados (0)'));
    cleanup();

    montar('/encomendas/pedidos?aba=aguardando-pagamento');
    await waitFor(() => expect(textoDoFiltro('Mostrar')).toBe('Ativos (0)'));
  });

  it('se a lista não carrega (sem conexão com o servidor), avisa em vez de dizer que não há pedidos', async () => {
    criar('Ana');
    servidor.listaFalha = true;
    montar();
    expect(await screen.findByText('Não foi possível carregar os pedidos.')).toBeInTheDocument();
    expect(screen.queryByText('Nenhum pedido registrado.')).not.toBeInTheDocument();
  });
});

// ================= adm/pedidos-lote-e-filtros.test.tsx =================

describe('Todos os pedidos, seleção', () => {
  it('cada pedido tem a caixa de seleção; "Selecionar todos os visíveis" marca e desmarca os da tela; a contagem acompanha', async () => {
    preparar();
    const u = await abrir();
    expect(screen.getByText('Nenhum selecionado')).toBeInTheDocument();
    // sem seleção, as ações em lote nem aparecem
    expect(screen.queryByRole('group', { name: 'Ações em lote' })).toBeNull();
    for (const nome of ['Mudar pagamento', 'Mudar entrega', 'Cancelar os selecionados', 'Mover para a lixeira os selecionados', 'Limpar seleção'])
      expect(screen.queryByRole('button', { name: nome })).toBeNull();

    await u.click(caixa('#5400'));
    expect(screen.getByText('1 selecionado')).toBeInTheDocument();
    expect(todos()).not.toBeChecked();
    expect(todos()).toBePartiallyChecked();
    // com um selecionado, a barra aparece: a contagem, as ações e "Limpar seleção"
    expect(screen.getByRole('group', { name: 'Ações em lote' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Mudar pagamento' })).toBeEnabled();
    await u.click(screen.getByRole('button', { name: 'Limpar seleção' }));
    expect(screen.getByText('Nenhum selecionado')).toBeInTheDocument();
    expect(caixa('#5400')).not.toBeChecked();
    expect(screen.queryByRole('group', { name: 'Ações em lote' })).toBeNull();
    await u.click(caixa('#5400'));

    await u.click(todos());
    expect(screen.getByText('4 selecionados')).toBeInTheDocument();
    for (const n of ['#5400', '#5401', '#5402', '#5403']) expect(caixa(n)).toBeChecked();
    expect(todos()).toBeChecked();

    await u.click(caixa('#5402'));
    expect(screen.getByText('3 selecionados')).toBeInTheDocument();
    await u.click(todos());
    await u.click(todos());
    expect(screen.getByText('Nenhum selecionado')).toBeInTheDocument();
    for (const n of ['#5400', '#5401', '#5402', '#5403']) expect(caixa(n)).not.toBeChecked();
  });

  it('"Selecionar todos os visíveis" vale só para o que o filtro mostra; o que sai da tela sai da conta', async () => {
    preparar();
    const u = await abrir();
    escolher('Pagamento', 'Confirmado');
    expect(numerosNaLista()).toEqual(['#5403', '#5402']);
    await u.click(todos());
    expect(screen.getByText('2 selecionados')).toBeInTheDocument();

    // sem o filtro, os outros dois aparecem desmarcados
    escolher('Pagamento', 'Todos os pagamentos');
    expect(screen.getByText('2 selecionados')).toBeInTheDocument();
    expect(caixa('#5400')).not.toBeChecked();
    expect(caixa('#5403')).toBeChecked();

    // com outro filtro, os selecionados que saíram da tela não entram na conta nem no lote
    escolher('Entrega', 'A preparar');
    expect(numerosNaLista()).toEqual(['#5401', '#5400']);
    expect(screen.getByText('Nenhum selecionado')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Mudar entrega' })).toBeNull();
  });
});

describe('Todos os pedidos, mudança em lote', () => {
  it('entrega: escolhe a situação, revisa (o que muda e o que fica de fora, com o motivo), confirma e vê o resultado de cada pedido', async () => {
    const { ana, bia, caio, duda } = preparar();
    const u = await abrir();
    await u.click(todos());
    await u.click(screen.getByRole('button', { name: 'Mudar entrega' }));

    const janela = await screen.findByRole('dialog', { name: 'Mudar situação da entrega' });
    expect(within(janela).getByText('4 pedidos selecionados. Só a situação da entrega muda.')).toBeInTheDocument();
    // antes de escolher, lista os selecionados e não deixa confirmar
    const selecionados = within(janela).getByRole('list', { name: 'Pedidos selecionados' });
    expect(within(selecionados).getAllByRole('listitem')).toHaveLength(4);
    expect(within(janela).getByRole('button', { name: 'Confirmar mudança' })).toBeDisabled();
    expect(opcoesDoFiltro('Nova situação da entrega', janela)).toEqual([
      'Escolha uma opção',
      'A preparar',
      'Em preparação',
      'Pronto',
      'Em transporte ou pronto para retirada', // Bia é retirada (16/10/2026)
      'Entregue',
    ]);

    escolher('Nova situação da entrega', 'Pronto', janela);
    expect(within(janela).getByText('1 pedido será alterado · 3 não serão alterados')).toBeInTheDocument();
    expect(linhaDaJanela(janela, '#5402')).toHaveTextContent('Caio Souza');
    expect(linhaDaJanela(janela, '#5402')).toHaveTextContent('De em preparação para pronto');
    expect(linhaDaJanela(janela, '#5400')).toHaveTextContent('Não será alterado: Aguardando confirmação do pagamento.');
    expect(linhaDaJanela(janela, '#5401')).toHaveTextContent('Não será alterado: Aguardando confirmação do pagamento.');
    expect(linhaDaJanela(janela, '#5403')).toHaveTextContent('Não será alterado: O pedido já está nessa situação.');
    // nada foi gravado só por revisar
    expect(guardado(caio)?.situacaoDaEntrega).toBe('Em preparação');

    await u.click(within(janela).getByRole('button', { name: 'Confirmar mudança' }));
    const resultado = await screen.findByRole('dialog', { name: 'Resultado da mudança' });
    expect(within(resultado).getByText('1 pedido alterado · 3 não alterados')).toBeInTheDocument();
    const porPedido = within(resultado).getByRole('list', { name: 'Resultado por pedido' });
    expect(within(porPedido).getAllByRole('listitem')).toHaveLength(4);
    expect(linhaDaJanela(resultado, '#5402')).toHaveTextContent('Alterado: De em preparação para pronto');
    expect(linhaDaJanela(resultado, '#5400')).toHaveTextContent('Não alterado: Aguardando confirmação do pagamento.');
    expect(linhaDaJanela(resultado, '#5403')).toHaveTextContent('Não alterado: O pedido já está nessa situação.');

    // os válidos mudaram mesmo com os outros de fora; só a entrega mudou
    expect(guardado(caio)).toEqual({ ...caio, situacaoDoPagamento: 'Confirmado', situacaoDaEntrega: 'Pronto' });
    expect(guardado(ana)?.situacaoDaEntrega).toBe('A preparar');
    expect(guardado(bia)?.situacaoDaEntrega).toBe('A preparar');
    expect(guardado(duda)).toEqual({ ...duda, situacaoDoPagamento: 'Confirmado', situacaoDaEntrega: 'Pronto', veiculoId: 'v1' });

    await u.click(within(resultado).getByRole('button', { name: 'Concluir' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    // a lista já mostra a situação nova e a seleção foi limpa
    await waitFor(() => expect(within(caixa('#5402').closest('li')!).getByText('Pronto')).toBeInTheDocument());
    expect(screen.getByText('Nenhum selecionado')).toBeInTheDocument();
  });

  it('pagamento: confirmar em lote leva os "A preparar" para "Em preparação" (a mesma regra de um pedido só) e a revisão avisa disso', async () => {
    const { ana, bia, duda } = preparar();
    const u = await abrir();
    await selecionar(u, '#5400', '#5401', '#5403');
    await u.click(screen.getByRole('button', { name: 'Mudar pagamento' }));

    const janela = await screen.findByRole('dialog', { name: 'Mudar situação do pagamento' });
    expect(within(janela).getByText('3 pedidos selecionados. Só a situação do pagamento muda.')).toBeInTheDocument();
    escolher('Nova situação do pagamento', 'Confirmado', janela);
    expect(within(janela).getByText('2 pedidos serão alterados · 1 não será alterado')).toBeInTheDocument();
    expect(linhaDaJanela(janela, '#5400')).toHaveTextContent('De comprovante enviado para confirmado. A entrega passa para em preparação');
    expect(linhaDaJanela(janela, '#5401')).toHaveTextContent('De aguardando pagamento para confirmado. A entrega passa para em preparação');
    expect(linhaDaJanela(janela, '#5403')).toHaveTextContent('Não será alterado: O pedido já está nessa situação.');

    await u.click(within(janela).getByRole('button', { name: 'Confirmar mudança' }));
    const resultado = await screen.findByRole('dialog', { name: 'Resultado da mudança' });
    expect(within(resultado).getByText('2 pedidos alterados · 1 não alterado')).toBeInTheDocument();
    expect(guardado(ana)).toEqual({ ...ana, situacaoDoPagamento: 'Confirmado', situacaoDaEntrega: 'Em preparação' });
    expect(guardado(bia)).toMatchObject({ situacaoDoPagamento: 'Confirmado', situacaoDaEntrega: 'Em preparação', formaDePagamento: 'a-combinar' });
    // o que já estava adiante não volta
    expect(guardado(duda)?.situacaoDaEntrega).toBe('Pronto');
  });

  it('se nenhum dos selecionados pode mudar, não deixa confirmar; "Cancelar" fecha sem gravar e mantém a seleção', async () => {
    const { ana } = preparar();
    const u = await abrir();
    await selecionar(u, '#5400', '#5401');
    await u.click(screen.getByRole('button', { name: 'Mudar entrega' }));
    const janela = await screen.findByRole('dialog', { name: 'Mudar situação da entrega' });
    escolher('Nova situação da entrega', 'Em transporte ou pronto para retirada', janela); // com a retirada da Bia, a opção tem os dois nomes
    expect(within(janela).getByText('0 pedidos serão alterados · 2 não serão alterados')).toBeInTheDocument();
    expect(within(janela).getByRole('button', { name: 'Confirmar mudança' })).toBeDisabled();
    await u.click(within(janela).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(servidor.chamadas.some((c) => c.metodo === 'mudarEmLote')).toBe(false);
    expect(guardado(ana)?.situacaoDaEntrega).toBe('A preparar');
    expect(screen.getByText('2 selecionados')).toBeInTheDocument();
  });

  it('o lote vai numa chamada só ao repositório, com os pedidos selecionados e só o campo escolhido', async () => {
    const { caio, duda } = preparar();
    const u = await abrir();
    await selecionar(u, '#5402', '#5403');
    await u.click(screen.getByRole('button', { name: 'Mudar entrega' }));
    const janela = await screen.findByRole('dialog', { name: 'Mudar situação da entrega' });
    escolher('Nova situação da entrega', 'Em transporte', janela);
    expect(within(janela).getByText('O veículo de cada pedido pode ser escolhido depois, em Entregas.')).toBeInTheDocument();
    await u.click(within(janela).getByRole('button', { name: 'Confirmar mudança' }));
    await screen.findByRole('dialog', { name: 'Resultado da mudança' });
    const lotes = servidor.chamadas.filter((c) => c.metodo === 'mudarEmLote');
    expect(lotes).toEqual([{ metodo: 'mudarEmLote', args: [{ ids: [duda.id, caio.id], campo: 'situacaoDaEntrega', valor: 'Em transporte' }] }]);
    expect(servidor.chamadas.some((c) => c.metodo === 'salvar')).toBe(false);
    expect(guardado(duda)?.veiculoId).toBe('v1');
  });

  it('o resultado mostrado é o que o servidor devolveu: pedido que mudou por fora entre a revisão e a confirmação aparece como não alterado', async () => {
    const { caio, duda } = preparar();
    const u = await abrir();
    await selecionar(u, '#5402', '#5403');
    await u.click(screen.getByRole('button', { name: 'Mudar entrega' }));
    const janela = await screen.findByRole('dialog', { name: 'Mudar situação da entrega' });
    escolher('Nova situação da entrega', 'Entregue', janela);
    expect(within(janela).getByText('2 pedidos serão alterados · 0 não serão alterados')).toBeInTheDocument();
    // enquanto a janela está aberta, outra pessoa manda o pedido da Duda para a lixeira
    salvar(duda, { excluidoEm: '2026-10-05T12:00:00.000Z' });
    await u.click(within(janela).getByRole('button', { name: 'Confirmar mudança' }));
    const resultado = await screen.findByRole('dialog', { name: 'Resultado da mudança' });
    expect(within(resultado).getByText('1 pedido alterado · 1 não alterado')).toBeInTheDocument();
    expect(linhaDaJanela(resultado, '#5403')).toHaveTextContent(`Não alterado: ${MENSAGEM_PEDIDO_NA_LIXEIRA}`);
    expect(linhaDaJanela(resultado, '#5402')).toHaveTextContent('Alterado: De em preparação para entregue');
    expect(guardado(caio)?.situacaoDaEntrega).toBe('Entregue');
    expect(guardado(duda)?.situacaoDaEntrega).toBe('Pronto');
  });

  it('se o servidor falhar, avisa dentro da janela e nada muda', async () => {
    const { caio } = preparar();
    servidor.falhas.add('mudarEmLote');
    const u = await abrir();
    await selecionar(u, '#5402');
    await u.click(screen.getByRole('button', { name: 'Mudar entrega' }));
    const janela = await screen.findByRole('dialog', { name: 'Mudar situação da entrega' });
    escolher('Nova situação da entrega', 'Pronto', janela);
    await u.click(within(janela).getByRole('button', { name: 'Confirmar mudança' }));
    expect(await within(janela).findByText('Não foi possível salvar. Nenhum pedido foi alterado.')).toBeInTheDocument();
    expect(guardado(caio)?.situacaoDaEntrega).toBe('Em preparação');
  });

  it('se o servidor recusar (401), a janela mostra o texto dele, sem a frase de "nenhum alterado" do erro genérico', async () => {
    const { caio } = preparar();
    servidor.falhas.add('mudarEmLote');
    servidor.statusDaFalha = 401;
    const u = await abrir();
    await selecionar(u, '#5402');
    await u.click(screen.getByRole('button', { name: 'Mudar entrega' }));
    const janela = await screen.findByRole('dialog', { name: 'Mudar situação da entrega' });
    escolher('Nova situação da entrega', 'Pronto', janela);
    await u.click(within(janela).getByRole('button', { name: 'Confirmar mudança' }));
    expect(await within(janela).findByText('Sua sessão do Regra+ terminou. Entre de novo.')).toBeInTheDocument();
    expect(within(janela).queryByText(/Nenhum pedido foi alterado/)).toBeNull();
    expect(guardado(caio)?.situacaoDaEntrega).toBe('Em preparação');
  });
});

describe('Todos os pedidos, ações em lote em todo Mostrar', () => {
  const botoesDaBarra = () =>
    within(screen.getByRole('group', { name: 'Ações em lote' }))
      .getAllByRole('button')
      .map((b) => b.textContent);

  it('em todo Mostrar e em toda opção de filtro com pedidos à vista há a seleção e as ações daquele Mostrar', async () => {
    const { bia, caio } = preparar();
    // Ana e Duda ativos, Bia cancelada, Caio na lixeira, Eva entregue
    salvar(bia, { cancelamento: { em: '2026-10-05T12:00:00.000Z' } });
    salvar(caio, { excluidoEm: '2026-10-05T12:00:00.000Z' });
    salvar(criar('Eva'), { situacaoDoPagamento: 'Confirmado', situacaoDaEntrega: 'Entregue' });
    const u = await abrir();
    const esperado = { Ativos: ['Mudar pagamento', 'Mudar entrega', 'Cancelar', 'Mover para a lixeira'], Cancelados: ['Reabrir', 'Mover para a lixeira'], Lixeira: ['Restaurar', 'Apagar de vez'] };
    const filtros = [
      ['Pagamento', ['Todos os pagamentos', 'Aguardando pagamento', 'Comprovante enviado', 'Em análise', 'Confirmado']],
      ['Entrega', ['Todas as situações da entrega', 'A preparar', 'Em preparação', 'Pronto', 'Em transporte ou pronto para retirada', 'Entregue']],
      ['Modalidade', ['Entrega e retirada', 'Entrega', 'Retirada']],
    ] as const;
    let conferidas = 0;
    for (const aba of ['Ativos', 'Cancelados', 'Lixeira'] as const) {
      escolher('Mostrar', aba);
      for (const [rotulo, nomes] of filtros) {
        for (const nome of nomes) {
          escolher(rotulo, nome);
          if (screen.queryByText(/^Nenhum pedido|^A lixeira está vazia/)) continue;
          conferidas++;
          expect(todos()).toBeInTheDocument();
          // a barra só aparece com algum selecionado
          if (todos().getAttribute('aria-checked') !== 'false') await u.click(screen.getByRole('button', { name: 'Limpar seleção' }));
          expect(screen.queryByRole('group', { name: 'Ações em lote' })).toBeNull();
          await u.click(todos());
          expect(botoesDaBarra()).toEqual([...esperado[aba], 'Limpar seleção']);
          const listaDaVez = screen.getByRole('list', { name: aba === 'Lixeira' ? 'Pedidos na lixeira' : 'Lista de pedidos' });
          for (const item of within(listaDaVez).getAllByRole('listitem')) expect(within(item).getByRole('checkbox')).toBeInTheDocument();
        }
        escolher(rotulo, nomes[0]);
      }
    }
    expect(conferidas).toBeGreaterThan(15);
    // são muitas escolhas seguidas: com a suíte inteira rodando junto, passa do tempo padrão
  }, 180_000);

  it('Ativos: "Cancelar" em lote pergunta antes, aceita um motivo opcional, pula o já entregue com o motivo e mostra o resultado de cada um', async () => {
    const { ana, duda } = preparar();
    salvar(duda, { situacaoDaEntrega: 'Entregue' });
    const u = await abrir();
    await selecionar(u, '#5400', '#5403');
    await u.click(screen.getByRole('button', { name: 'Cancelar os selecionados' }));
    let janela = await screen.findByRole('dialog', { name: 'Cancelar pedidos' });
    expect(within(janela).getByRole('status')).toHaveTextContent('1 pedido será cancelado · 1 não será alterado');
    expect(linhaDaJanela(janela, '#5403')).toHaveTextContent('Não será alterado: O pedido já foi entregue.');
    // voltar não cancela nada e mantém a seleção
    await u.click(within(janela).getByRole('button', { name: 'Voltar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(guardado(ana)?.cancelamento).toBeUndefined();
    expect(screen.getByText('2 selecionados')).toBeInTheDocument();

    await u.click(screen.getByRole('button', { name: 'Cancelar os selecionados' }));
    janela = await screen.findByRole('dialog', { name: 'Cancelar pedidos' });
    await u.type(within(janela).getByLabelText('Motivo (opcional)'), 'Cliente Desistiu');
    await u.click(within(janela).getByRole('button', { name: 'Cancelar pedidos' }));
    const resultado = await screen.findByRole('dialog', { name: 'Resultado' });
    expect(linhaDaJanela(resultado, '#5400')).toHaveTextContent('Cancelado');
    expect(linhaDaJanela(resultado, '#5403')).toHaveTextContent('Não alterado: O pedido já foi entregue.');
    expect(guardado(ana)?.cancelamento).toMatchObject({ motivo: 'Cliente Desistiu', por: 'Administrador' });
    expect(guardado(duda)?.cancelamento).toBeUndefined();
    await u.click(within(resultado).getByRole('button', { name: 'Concluir' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByText('Nenhum selecionado')).toBeInTheDocument();
    await waitFor(() => expect(numerosNaLista()).toEqual(['#5403', '#5402', '#5401']));
  });

  it('um pedido que o servidor recusa (400) não impede os outros: o resultado mostra o texto do servidor só para ele', async () => {
    const { ana, bia } = preparar();
    const u = await abrir();
    await selecionar(u, '#5400', '#5401');
    await u.click(screen.getByRole('button', { name: 'Cancelar os selecionados' }));
    const janela = await screen.findByRole('dialog', { name: 'Cancelar pedidos' });
    // enquanto a janela está aberta, a Bia é entregue por fora: a revisão não sabe, o servidor recusa
    salvar(bia, { situacaoDaEntrega: 'Entregue' });
    await u.click(within(janela).getByRole('button', { name: 'Cancelar pedidos' }));
    const resultado = await screen.findByRole('dialog', { name: 'Resultado' });
    expect(linhaDaJanela(resultado, '#5400')).toHaveTextContent('Cancelado');
    expect(linhaDaJanela(resultado, '#5401')).toHaveTextContent('Não alterado: O pedido já foi entregue.');
    expect(guardado(ana)?.cancelamento).toBeDefined();
  });

  it.each([
    [409, 'Outra pessoa mudou isso agora. Tente novamente.', 'Não alterado: Outra pessoa mudou isso agora. Tente novamente.'],
    [403, 'Sem permissão para isso.', 'Não alterado: Sem permissão para isso.'],
    [404, 'Pedido não encontrado.', 'Não alterado: Pedido não encontrado.'],
    [500, 'Erro interno.', 'Não alterado: Não foi possível salvar.'],
  ])('falha %i do servidor no lote: o resultado mostra o texto certo', async (status, mensagem, esperado) => {
    preparar();
    servidor.falhas.add('cancelar');
    servidor.statusDaFalha = status;
    servidor.mensagemDaFalha = mensagem;
    const u = await abrir();
    await selecionar(u, '#5400');
    await u.click(screen.getByRole('button', { name: 'Cancelar os selecionados' }));
    const janela = await screen.findByRole('dialog', { name: 'Cancelar pedidos' });
    await u.click(within(janela).getByRole('button', { name: 'Cancelar pedidos' }));
    const resultado = await screen.findByRole('dialog', { name: 'Resultado' });
    expect(linhaDaJanela(resultado, '#5400')).toHaveTextContent(esperado);
  });

  it('Ativos: "Mover para a lixeira" em lote revisa, confirma e mostra o resultado de cada um', async () => {
    const { ana, bia } = preparar();
    const u = await abrir();
    await selecionar(u, '#5400', '#5401');
    await u.click(screen.getByRole('button', { name: 'Mover para a lixeira os selecionados' }));
    const janela = await screen.findByRole('dialog', { name: 'Mover para a lixeira' });
    expect(within(janela).getByRole('status')).toHaveTextContent('2 pedidos vão para a lixeira · 0 não serão alterados');
    expect(linhaDaJanela(janela, '#5400')).toHaveTextContent('Vai para a lixeira');
    await u.click(within(janela).getByRole('button', { name: 'Mover para a lixeira' }));
    const resultado = await screen.findByRole('dialog', { name: 'Resultado' });
    expect(linhaDaJanela(resultado, '#5400')).toHaveTextContent('Movido para a lixeira');
    expect(linhaDaJanela(resultado, '#5401')).toHaveTextContent('Movido para a lixeira');
    expect(guardado(ana)?.excluidoEm).toEqual(expect.any(String));
    expect(guardado(bia)?.excluidoEm).toEqual(expect.any(String));
    await u.click(within(resultado).getByRole('button', { name: 'Concluir' }));
    await waitFor(() => expect(numerosNaLista()).toEqual(['#5403', '#5402']));
    expect(opcoesDoFiltro('Mostrar')).toEqual(['Ativos (2)', 'Cancelados (0)', 'Lixeira (2)']);
  });

  it('Cancelados: "Reabrir" e "Mover para a lixeira" em lote', async () => {
    const { ana, bia, caio } = preparar();
    for (const p of [ana, bia, caio]) salvar(p, { cancelamento: { em: '2026-10-05T12:00:00.000Z' } });
    const u = await abrir('/encomendas/pedidos?aba=cancelados');
    await selecionar(u, '#5400', '#5401');
    await u.click(screen.getByRole('button', { name: 'Reabrir os selecionados' }));
    let janela = await screen.findByRole('dialog', { name: 'Reabrir pedidos' });
    expect(within(janela).getByRole('status')).toHaveTextContent('2 pedidos serão reabertos · 0 não serão alterados');
    await u.click(within(janela).getByRole('button', { name: 'Reabrir pedidos' }));
    let resultado = await screen.findByRole('dialog', { name: 'Resultado' });
    expect(linhaDaJanela(resultado, '#5401')).toHaveTextContent('Reaberto');
    await u.click(within(resultado).getByRole('button', { name: 'Concluir' }));
    expect(guardado(ana)?.cancelamento).toBeUndefined();
    expect(guardado(bia)?.cancelamento).toBeUndefined();

    await waitFor(() => expect(numerosNaLista()).toEqual(['#5402']));
    await u.click(todos());
    await u.click(screen.getByRole('button', { name: 'Mover para a lixeira os selecionados' }));
    janela = await screen.findByRole('dialog', { name: 'Mover para a lixeira' });
    await u.click(within(janela).getByRole('button', { name: 'Mover para a lixeira' }));
    resultado = await screen.findByRole('dialog', { name: 'Resultado' });
    expect(linhaDaJanela(resultado, '#5402')).toHaveTextContent('Movido para a lixeira');
    expect(guardado(caio)?.excluidoEm).toEqual(expect.any(String));
  });

  it('Lixeira: seleção com "Selecionar todos os visíveis"; "Restaurar" em lote; "Apagar de vez" em lote pergunta antes', async () => {
    const { ana, bia, caio } = preparar();
    for (const p of [ana, bia, caio]) salvar(p, { excluidoEm: '2026-10-05T12:00:00.000Z' });
    const u = await abrir('/encomendas/pedidos?aba=lixeira');
    await selecionar(u, '#5400');
    expect(todos()).toBePartiallyChecked();
    await u.click(screen.getByRole('button', { name: 'Restaurar os selecionados' }));
    let janela = await screen.findByRole('dialog', { name: 'Restaurar' });
    await u.click(within(janela).getByRole('button', { name: 'Restaurar pedidos' }));
    const resultado = await screen.findByRole('dialog', { name: 'Resultado' });
    expect(linhaDaJanela(resultado, '#5400')).toHaveTextContent('Restaurado');
    await u.click(within(resultado).getByRole('button', { name: 'Concluir' }));
    expect(guardado(ana)?.excluidoEm).toBeUndefined();

    await waitFor(() => expect(screen.queryByRole('checkbox', { name: 'Selecionar pedido #5400' })).toBeNull());
    await u.click(todos());
    expect(screen.getByText('2 selecionados')).toBeInTheDocument();
    await u.click(screen.getByRole('button', { name: 'Apagar de vez os selecionados' }));
    janela = await screen.findByRole('dialog', { name: 'Apagar de vez' });
    expect(janela).toHaveTextContent('Esta ação não pode ser desfeita.');
    await u.click(within(janela).getByRole('button', { name: 'Voltar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(guardado(bia)).toBeDefined();

    await u.click(screen.getByRole('button', { name: 'Apagar de vez os selecionados' }));
    janela = await screen.findByRole('dialog', { name: 'Apagar de vez' });
    await u.click(within(janela).getByRole('button', { name: 'Apagar de vez' }));
    expect(linhaDaJanela(await screen.findByRole('dialog', { name: 'Resultado' }), '#5402')).toHaveTextContent('Apagado');
    expect(guardado(bia)).toBeUndefined();
    expect(guardado(caio)).toBeUndefined();
  });
});

describe('Todos os pedidos, filtros em lista', () => {
  it('pagamento, entrega e modalidade são listas de escolha (FiltroDropdown), com todas as opções e a contagem de cada uma', async () => {
    preparar();
    await abrir();
    const filtros = screen.getByRole('group', { name: 'Filtros' });
    for (const rotulo of ['Pagamento', 'Entrega', 'Modalidade']) {
      expect(filtros.querySelectorAll('select')).toHaveLength(0);
      expect(botaoDoFiltro(rotulo, filtros).tagName).toBe('BUTTON');
    }
    // todas as opções, sempre, cada uma com quantos pedidos traria
    expect(opcoesDoFiltro('Pagamento')).toEqual(['Todos os pagamentos (4)', 'Aguardando pagamento (1)', 'Comprovante enviado (1)', 'Em análise (0)', 'Confirmado (2)']);
    expect(opcoesDoFiltro('Entrega')).toEqual(['Todas as situações da entrega (4)', 'A preparar (2)', 'Em preparação (1)', 'Pronto (1)', 'Em transporte ou pronto para retirada (0)', 'Entregue (0)']);
    expect(opcoesDoFiltro('Modalidade')).toEqual(['Entrega e retirada (4)', 'Entrega (3)', 'Retirada (1)']);
  });

  it('a contagem de cada opção acompanha os outros filtros e o Mostrar', async () => {
    const { caio } = preparar();
    salvar(caio, { cancelamento: { em: '2026-10-05T12:00:00.000Z' } });
    await abrir();
    expect(opcoesDoFiltro('Pagamento')).toEqual(['Todos os pagamentos (3)', 'Aguardando pagamento (1)', 'Comprovante enviado (1)', 'Em análise (0)', 'Confirmado (1)']);
    escolher('Modalidade', 'Entrega');
    expect(opcoesDoFiltro('Pagamento')).toEqual(['Todos os pagamentos (2)', 'Aguardando pagamento (0)', 'Comprovante enviado (1)', 'Em análise (0)', 'Confirmado (1)']);
    // a opção escolhida não some, mesmo com zero
    escolher('Pagamento', 'Aguardando pagamento');
    expect(screen.getByText('Nenhum pedido com estes filtros.')).toBeInTheDocument();
    expect(opcoesDoFiltro('Modalidade')).toEqual(['Entrega e retirada (1)', 'Entrega (0)', 'Retirada (1)']);
    escolher('Pagamento', 'Todos os pagamentos');
    escolher('Modalidade', 'Entrega e retirada');
    escolher('Mostrar', 'Cancelados');
    expect(opcoesDoFiltro('Entrega')).toEqual(['Todas as situações da entrega (1)', 'A preparar (0)', 'Em preparação (1)', 'Pronto (0)', 'Em transporte ou pronto para retirada (0)', 'Entregue (0)']);
  });

  it('cada filtro mostra só os pedidos dele; juntos, valem os dois', async () => {
    preparar();
    await abrir();
    expect(numerosNaLista()).toEqual(['#5403', '#5402', '#5401', '#5400']);

    escolher('Pagamento', 'Aguardando pagamento');
    expect(numerosNaLista()).toEqual(['#5401']);
    escolher('Pagamento', 'Todos os pagamentos');

    escolher('Entrega', 'A preparar');
    expect(numerosNaLista()).toEqual(['#5401', '#5400']);
    escolher('Modalidade', 'Retirada');
    expect(numerosNaLista()).toEqual(['#5401']);
    escolher('Modalidade', 'Entrega');
    expect(numerosNaLista()).toEqual(['#5400']);

    escolher('Entrega', 'Entregue');
    expect(screen.getByText('Nenhum pedido com estes filtros.')).toBeInTheDocument();
    escolher('Entrega', 'Todas as situações da entrega');
    escolher('Modalidade', 'Entrega e retirada');

    escolher('Pagamento', 'Confirmado');
    expect(numerosNaLista()).toEqual(['#5403', '#5402']);
    escolher('Entrega', 'Pronto');
    expect(numerosNaLista()).toEqual(['#5403']);
  });

  it('os filtros ficam no endereço: abrir com eles já filtra, e ao voltar de um pedido continuam os mesmos', async () => {
    preparar();
    const u = await abrir('/encomendas/pedidos?pagamento=confirmado&entrega=em-preparacao');
    expect(textoDoFiltro('Pagamento')).toBe('Confirmado (1)');
    expect(textoDoFiltro('Entrega')).toBe('Em preparação (1)');
    expect(numerosNaLista()).toEqual(['#5402']);

    await u.click(screen.getByRole('link', { name: 'Abrir pedido #5402' }));
    await u.click(await screen.findByRole('button', { name: 'Voltar' }));
    await screen.findByRole('list', { name: 'Lista de pedidos' });
    expect(textoDoFiltro('Entrega')).toBe('Em preparação (1)');
    expect(numerosNaLista()).toEqual(['#5402']);
  });

  it('escolher um filtro põe no endereço e tirar o filtro tira do endereço, sem mexer nos outros', async () => {
    preparar();
    await abrir();
    escolher('Pagamento', 'Confirmado');
    escolher('Modalidade', 'Retirada');
    expect(screen.getByTestId('local')).toHaveTextContent('/encomendas/pedidos?pagamento=confirmado&modalidade=retirada');
    escolher('Pagamento', 'Todos os pagamentos');
    expect(screen.getByTestId('local')).toHaveTextContent('/encomendas/pedidos?modalidade=retirada');
  });

  it('pedido antigo, sem a modalidade guardada, conta como entrega', async () => {
    criar('Zé', { entrega: undefined });
    await abrir();
    escolher('Modalidade', 'Entrega');
    expect(numerosNaLista()).toEqual(['#5400']);
    escolher('Modalidade', 'Retirada');
    expect(screen.getByText('Nenhum pedido com estes filtros.')).toBeInTheDocument();
  });
});

// ================= adm/pedidos-celular-e-a-combinar.test.tsx =================

describe('Todos os pedidos no celular (360 px)', () => {
  it('cada pedido é um cartão pequeno que cabe na tela: sem tabela nem rolagem lateral; número, cliente, total, data, situações e ação, nessa ordem', async () => {
    criar('Ana');
    await abrir();
    const lista = await screen.findByRole('list', { name: 'Lista de pedidos' });
    // nada rola para o lado nem tem largura mínima fixa: no celular o cartão encolhe e o conteúdo desce de linha
    for (let el: HTMLElement | null = lista; el; el = el.parentElement) expect(el.className).not.toMatch(/overflow-x-(auto|scroll)|min-w-\[\d/);
    expect(screen.queryByRole('table')).toBeNull();
    const cartao = within(lista).getByRole('listitem');
    expect(cartao.className).not.toMatch(/min-w-\[\d|whitespace-nowrap/);
    for (const el of cartao.querySelectorAll('*')) expect(String(el.getAttribute('class') ?? '')).not.toMatch(/min-w-\[\d+(rem|px)\]/);

    // a ordem de leitura: número, cliente, total, situações (pagamento e entrega) e a ação
    const texto = cartao.textContent ?? '';
    const posicoes = ['#5400', 'Ana Souza', '164,40', 'Comprovante enviado', 'PIX', 'A preparar', 'Abrir'].map((parte) => texto.indexOf(parte));
    expect(posicoes.every((p) => p >= 0)).toBe(true);
    expect(posicoes).toEqual([...posicoes].sort((a, b) => a - b));

    // compacto: no celular são duas linhas (três colunas: caixa, conteúdo e a ponta), com pouco respiro; sem rótulos grandes dentro do cartão
    expect(cartao).toHaveClass('grid-cols-[auto_minmax(0,1fr)_auto]', 'px-3', 'py-2.5');
    expect(within(cartao).queryByText('Total')).toBeNull();
    expect(within(cartao).queryByText('Pagamento')).toBeNull();
    // as situações descem de linha em vez de espremer
    expect(within(cartao).getByText('Comprovante enviado').closest('div')).toHaveClass('flex-wrap', 'col-start-2');
    // a ação abre o pedido
    expect(within(cartao).getByRole('link', { name: 'Abrir pedido #5400' })).toHaveAttribute('href', expect.stringMatching(/^\/encomendas\/pedidos\/.+/));
  });

  it('no computador a lista tem o cabeçalho das colunas (fora da leitura de tela) e cada pedido é uma linha da mesma grade', async () => {
    criar('Ana');
    await abrir();
    const lista = await screen.findByRole('list', { name: 'Lista de pedidos' });
    const cabecalho = lista.previousElementSibling!;
    expect(cabecalho).toHaveAttribute('aria-hidden');
    expect(cabecalho).toHaveClass('hidden', 'lg:grid');
    expect([...cabecalho.children].map((c) => c.textContent)).toEqual(['', 'Pedido', 'Cliente', 'Data · Modalidade', 'Total', 'Pagamento', 'Entrega', '']);
    const colunas = [...cabecalho.classList].find((c) => c.startsWith('lg:grid-cols-'))!;
    expect(within(lista).getByRole('listitem')).toHaveClass(colunas);
  });

  it('o invólucro da tela é o do Regra+: max-w-7xl, sem mx-auto', async () => {
    criar('Ana');
    const { container } = montar();
    await screen.findByRole('list', { name: 'Lista de pedidos' });
    const invólucro = container.querySelector('.max-w-7xl')!;
    expect(invólucro).toHaveClass('px-4', 'md:px-8');
    expect(invólucro).not.toHaveClass('mx-auto');
  });
});

describe('pagamento "A combinar (WhatsApp)" na lista', () => {
  it('a lista mostra "A combinar (WhatsApp)" e "Aguardando pagamento"; o pedido PIX segue como PIX; nada fica pago', async () => {
    const pix = criar('Ana');
    const combinar = criar('Bia', { formaDePagamento: 'a-combinar', comprovante: undefined, situacaoDoPagamento: 'Aguardando pagamento' });
    await abrir();
    const cartaoCombinar = within(screen.getByRole('link', { name: /#5401/ }).closest('li')!);
    expect(cartaoCombinar.getByText('A combinar (WhatsApp)')).toBeInTheDocument();
    expect(cartaoCombinar.getByText('Aguardando pagamento')).toBeInTheDocument();
    expect(within(screen.getByRole('link', { name: /#5400/ }).closest('li')!).getByText('PIX')).toBeInTheDocument();
    expect(guardado(combinar)?.situacaoDoPagamento).toBe('Aguardando pagamento');
    expect(guardado(pix)?.formaDePagamento).toBe('pix');
  });
});

// ================= o papel "leitura" e o pedido novo =================

describe('Pedidos: leitura e pedido novo', () => {
  it('leitura não vê ações: sem caixas de seleção, sem ações em lote, sem "Restaurar" nem "Apagar de vez"; vê tudo e abre os pedidos', async () => {
    servidor.papel = 'leitura';
    const { caio } = preparar();
    salvar(caio, { excluidoEm: '2026-10-05T12:00:00.000Z' });
    montar();
    await screen.findByRole('list', { name: 'Lista de pedidos' });
    await screen.findByRole('link', { name: 'Abrir pedido #5400' });
    // dá tempo da entrada (o papel) chegar
    await waitFor(() => expect(fetchFalso.mock.calls.some(([u]) => String(u).includes('/api/regramais/entrada'))).toBe(true));
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(screen.queryByText('Nenhum selecionado')).toBeNull();
    expect(screen.queryByRole('group', { name: 'Ações em lote' })).toBeNull();
    expect(numerosNaLista()).toEqual(['#5403', '#5401', '#5400']);
    expect(opcoesDoFiltro('Mostrar')).toEqual(['Ativos (3)', 'Cancelados (0)', 'Lixeira (1)']);

    escolher('Mostrar', 'Lixeira');
    const item = (await screen.findByRole('link', { name: /#5402/ })).closest('li')!;
    expect(within(item).getByText(/Na lixeira desde/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Restaurar' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Apagar de vez' })).toBeNull();
    expect(screen.queryByRole('checkbox')).toBeNull();
  });

  it('pedido novo atualiza a lista e avisa: a versão muda, a lista relê, o título da aba, a notificação e o som avisam', async () => {
    criar('Ana');
    const notificacoes: { titulo: string; corpo?: string }[] = [];
    class NotificacaoFalsa {
      static permission: NotificationPermission = 'default';
      static requestPermission = vi.fn(async () => {
        NotificacaoFalsa.permission = 'granted';
        return 'granted' as NotificationPermission;
      });
      onclick: (() => void) | null = null;
      constructor(titulo: string, opcoes?: { body?: string }) {
        notificacoes.push({ titulo, corpo: opcoes?.body });
      }
    }
    const inicia = vi.fn();
    class AudioFalso {
      currentTime = 0;
      destination = {};
      resume = vi.fn(async () => undefined);
      createGain = () => ({ connect: () => ({}), gain: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() } });
      createOscillator = () => {
        const osc = { frequency: { value: 0 }, connect: () => ({ connect: () => ({}) }), start: inicia, stop: vi.fn() };
        return osc;
      };
    }
    vi.stubGlobal('Notification', NotificacaoFalsa);
    vi.stubGlobal('AudioContext', AudioFalso);
    document.title = 'Regra+';
    definirTituloDaAba('Regra+');

    const u = await abrir('/encomendas/pedidos', { vigia: true });
    expect(numerosNaLista()).toEqual(['#5400']);
    // o botão pede a permissão num clique; o clique também toca uma vez para testar
    await u.click(screen.getByRole('button', { name: 'Ativar aviso de novo pedido' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Ativar aviso de novo pedido' })).toBeNull());
    expect(inicia).toHaveBeenCalledTimes(1);
    expect(notificacoes).toEqual([]);

    // chega um pedido novo: a versão do servidor muda e o vigia faz a lista reler
    criar('Bia');
    servidor.versao++;
    fireEvent(window, new Event('focus')); // o vigia confere de novo ao voltar para a janela
    await waitFor(() => expect(numerosNaLista()).toEqual(['#5401', '#5400']));
    await waitFor(() => expect(notificacoes).toEqual([{ titulo: 'Novo pedido', corpo: '#5401 · Bia Souza' }]));
    expect(document.title).toBe('(1) Novo pedido');
    expect(inicia).toHaveBeenCalledTimes(2);

    // ao voltar para a aba, o título volta
    fireEvent(window, new Event('focus'));
    expect(document.title).toBe('Regra+');
  });

  it('o pedido que já estava na lixeira ou cancelado, ao aparecer de volta, não avisa', async () => {
    const ana = criar('Ana');
    salvar(ana, { excluidoEm: '2026-10-05T12:00:00.000Z' });
    const notificacoes: string[] = [];
    class NotificacaoFalsa {
      static permission: NotificationPermission = 'granted';
      static requestPermission = vi.fn(async () => 'granted' as NotificationPermission);
      constructor(titulo: string) {
        notificacoes.push(titulo);
      }
    }
    vi.stubGlobal('Notification', NotificacaoFalsa);
    await abrir('/encomendas/pedidos', { vigia: true, vazia: true });
    // restaurado por outra pessoa: já era conhecido, não é pedido novo
    salvar(ana, { excluidoEm: undefined });
    servidor.versao++;
    fireEvent(window, new Event('focus'));
    await waitFor(() => expect(numerosNaLista()).toEqual(['#5400']));
    expect(notificacoes).toEqual([]);
  });
});

// ================= lib/titulo-da-aba.test.ts =================

describe('o título da aba com o aviso de pedido novo', () => {
  it('o aviso fica por cima; ao sair, volta o título do buffet de agora (também o que mudou durante o aviso)', () => {
    definirTituloDaAba('Gastrôh');
    expect(document.title).toBe('Gastrôh');
    avisarNoTitulo('(1) Novo pedido');
    definirTituloDaAba('Gastrôh Buffet');
    expect(document.title).toBe('(1) Novo pedido');
    tirarAvisoDoTitulo();
    expect(document.title).toBe('Gastrôh Buffet');
    tirarAvisoDoTitulo();
    expect(document.title).toBe('Gastrôh Buffet');
  });
});
