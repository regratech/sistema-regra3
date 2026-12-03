// O detalhe do pedido das Encomendas dentro do Regra+ (/encomendas/pedidos/:id): os mesmos casos das telas de origem
// (adm/pedidos.test.tsx, cancelar-pedido.test.tsx, abrir-comprovante.test.tsx, notificacoes.test.tsx e a parte de
// atribuição de usuarios-e-atribuicao.test.tsx), com um servidor de mentira no lugar do repositório local. Só muda a
// forma de montar, de escolher nas listas (FiltroDropdown) e o comprovante, que agora vai pela ponte com o token.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { NovoPedido, Pedido } from '@/encomendas/dominio/pedidos';
import type { Notificacao } from '@/encomendas/dominio/notificacoes';
import type { EntregadorNaTela } from '@/encomendas/dominio/entregadores';
import type { NovaAtribuicao } from '@/encomendas/dominio/atribuicao';
import type { Veiculo } from '@/encomendas/dominio/veiculos';

// Telas pesadas (menus, janelas, muitas escolhas): com a suíte inteira rodando junto, 5 s não bastam.
vi.setConfig({ testTimeout: 20_000 });

const estado = vi.hoisted(() => ({ token: 'token-da-sessao' as string | null, toastErro: vi.fn() }));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: { auth: { getSession: async () => ({ data: { session: estado.token ? { access_token: estado.token } : null } }) } },
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));
vi.mock('sonner', () => ({ toast: { error: estado.toastErro, success: vi.fn() } }));

const { default: PedidoPage } = await import('@/pages/encomendas/PedidoPage');
const { abrirComprovante } = await import('@/encomendas/dados/comprovante');
const { cancelarPedido, reabrirPedido, comPagamento, numeroDoPedido } = await import('@/encomendas/dominio/pedidos');

const COMPROVANTE = { nomeDoArquivo: 'comprovante.png', tipo: 'image/png', conteudo: '/api/midia/comprovante/p-1', enviadoEm: '2026-10-06T12:00:00.000Z' };
const TORTA = 'torta-mousse-de-alho-poro';
const SESSAO_TERMINOU = 'Sua sessão do Regra+ terminou. Entre de novo.';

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

// ---------- o servidor de mentira (POST /api/repositorio, GET /api/regramais/entrada, GET /api/midia/comprovante/:id) ----------

const servidor = {
  pedidos: [] as Pedido[],
  veiculos: [] as Veiculo[],
  entregadores: [] as EntregadorNaTela[],
  notificacoes: [] as Notificacao[],
  papel: 'adm' as 'adm' | 'leitura',
  chamadas: [] as { grupo: string; metodo: string; args: unknown[] }[],
  falhas: new Map<string, { status: number; mensagem: string }>(),
  arquivo: { tipo: 'image/png', status: 200, redirecionado: false, mensagem: '' },
  /** Roda uma vez, no meio de `obter`: o que "outra pessoa" muda no pedido enquanto esta tela está aberta. */
  aoObter: null as null | (() => void),
  /** A resposta da entrada (o papel) nunca chega. */
  entradaTrava: false,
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
const guardado = (p: Pedido) => servidor.pedidos.find((x) => x.id === p.id)!;
const chamadasDe = (metodo: string) => servidor.chamadas.filter((c) => c.metodo === metodo);

/** O que o servidor guarda de aviso quando uma situação muda (os dois casos que os testes usam). */
function avisarMudanca(antes: Pedido, depois: Pedido, agora: string) {
  const aviso = (evento: Notificacao['evento'], assunto: string, texto: string) =>
    servidor.notificacoes.push({
      id: `${depois.id}:${evento}`,
      pedidoId: depois.id,
      numero: depois.numero,
      email: depois.dados.email,
      nome: depois.dados.nomeCompleto,
      evento,
      assunto,
      texto,
      criadaEm: agora,
      situacao: 'pendente',
      tentativas: 0,
      motivo: 'Serviço de e-mail não configurado',
    });
  const n = numeroDoPedido(depois.numero);
  if (antes.situacaoDoPagamento !== 'Confirmado' && depois.situacaoDoPagamento === 'Confirmado')
    aviso('pagamento-confirmado', `Pedido ${n}: pagamento confirmado`, `O pagamento do seu pedido ${n} foi confirmado. O pedido entrou em preparação.`);
  if (antes.situacaoDaEntrega !== 'Entregue' && depois.situacaoDaEntrega === 'Entregue') aviso('entregue', `Pedido ${n}: entregue`, `O seu pedido ${n} foi entregue.`);
}

function atribuir(p: Pedido, nova: NovaAtribuicao): Pedido {
  const { atribuicao: _a, ...sem } = p;
  if (nova === null) {
    const { veiculoId: _v, ...semVeiculo } = sem;
    return semVeiculo as Pedido;
  }
  if (nova.modalidade === 'aplicativo') return { ...sem, atribuicao: { modalidade: 'aplicativo', aplicativo: nova.aplicativo, ...(nova.observacoes && { observacoes: nova.observacoes }) } };
  const veiculoId = nova.veiculoId === undefined ? sem.veiculoId : (nova.veiculoId ?? undefined);
  const { veiculoId: _v, ...semVeiculo } = sem;
  return { ...semVeiculo, ...(veiculoId && { veiculoId }), atribuicao: { modalidade: 'entregador', entregadorId: nova.entregadorId, tipoDeVeiculo: nova.tipoDeVeiculo } };
}

function repositorio(grupo: string, metodo: string, args: unknown[]): Response {
  servidor.chamadas.push({ grupo, metodo, args });
  const falha = servidor.falhas.get(`${grupo}.${metodo}`);
  if (falha) return erro(falha.mensagem, falha.status);
  const agora = new Date().toISOString();
  const achar = (id: unknown) => servidor.pedidos.find((p) => p.id === id);
  const resposta = (resultado: unknown) => json(resultado === undefined ? { vazio: true, versao: 1 } : { resultado, versao: 1 });
  if (grupo === 'configuracao' && metodo === 'obter') return resposta({ enderecoRetirada: 'Rua do Buffet, 100' });
  if (grupo === 'veiculos' && metodo === 'listar') return resposta(servidor.veiculos);
  if (grupo === 'entregadores' && metodo === 'listar') return resposta(servidor.entregadores);
  if (grupo === 'notificacoes' && metodo === 'doPedido') return resposta(servidor.notificacoes.filter((n) => n.pedidoId === args[0]).reverse());
  if (grupo !== 'pedidos') return erro(`Grupo desconhecido: ${grupo}`, 404);
  switch (metodo) {
    case 'obter': {
      const p = achar(args[0]);
      const gancho = servidor.aoObter;
      servidor.aoObter = null;
      gancho?.();
      return resposta(p && achar(args[0]));
    }
    case 'salvar': {
      const p = args[0] as Pedido;
      const antes = achar(p.id)!;
      avisarMudanca(antes, p, agora);
      // o servidor guarda o pedido inteiro como veio (um campo que sumiu, sumiu)
      servidor.pedidos = servidor.pedidos.map((x) => (x.id === p.id ? p : x));
      return resposta(undefined);
    }
    case 'cancelar': {
      const p = achar(args[0]);
      if (!p) return erro('Pedido não encontrado.', 404);
      try {
        const cancelado = cancelarPedido(p, args[1] as { motivo?: string; por?: string }, agora);
        salvar(p, cancelado);
        return resposta(cancelado);
      } catch (e) {
        return erro((e as Error).message);
      }
    }
    case 'reabrir': {
      const reaberto = reabrirPedido(achar(args[0])!);
      servidor.pedidos = servidor.pedidos.map((x) => (x.id === reaberto.id ? reaberto : x));
      return resposta(reaberto);
    }
    case 'excluir':
      salvar(achar(args[0])!, { excluidoEm: agora });
      return resposta(undefined);
    case 'restaurar': {
      const { excluidoEm: _fora, ...volta } = achar(args[0])!;
      servidor.pedidos = servidor.pedidos.map((x) => (x.id === volta.id ? volta : x));
      return resposta(undefined);
    }
    case 'atribuirEntrega': {
      const p = achar(args[0])!;
      const depois = atribuir(p, args[1] as NovaAtribuicao);
      servidor.pedidos = servidor.pedidos.map((x) => (x.id === p.id ? depois : x));
      return resposta(depois);
    }
    default:
      return erro(`Método desconhecido: ${metodo}`, 404);
  }
}

const fetchFalso = vi.fn(async (url: string, init?: RequestInit) => {
  const caminho = new URL(url).pathname;
  if (caminho === '/api/regramais/entrada') {
    if (servidor.entradaTrava) await new Promise(() => undefined);
    return json({ loja: { id: 'l1', nome: 'Festa Salva', endereco: 'menu.festasalva.com.br/festa-salva' }, papel: servidor.papel, plataforma: false });
  }
  if (caminho === '/api/repositorio') {
    const { grupo, metodo, args } = JSON.parse(String(init?.body));
    return repositorio(grupo, metodo, args);
  }
  if (caminho.startsWith('/api/midia/comprovante/')) {
    const { tipo, status, redirecionado, mensagem } = servidor.arquivo;
    if (status !== 200) return erro(mensagem, status);
    const resposta = new Response('x', { status: 200, headers: { 'Content-Type': tipo } });
    // a resposta de um redirecionamento: o `fetch` já seguiu e entrega o arquivo do endereço final
    if (redirecionado) Object.defineProperty(resposta, 'redirected', { value: true });
    return resposta;
  }
  return erro('Não encontrado.', 404);
});

// ---------- montagem e atalhos ----------

function LocalAtual() {
  const { pathname, search } = useLocation();
  return <p data-testid="local">{pathname + search}</p>;
}

let qcAtual: QueryClient;

function montar(id: string) {
  qcAtual = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qcAtual}>
      <MemoryRouter initialEntries={[`/encomendas/pedidos/${id}`]}>
        <Routes>
          <Route path="/encomendas/pedidos" element={<><LocalAtual /><p>LISTA DE PEDIDOS</p></>} />
          <Route path="/encomendas/pedidos/:id" element={<><LocalAtual /><PedidoPage /></>} />
          <Route path="/encomendas/pedidos/:id/comanda" element={<><LocalAtual /><p>COMANDA</p></>} />
          <Route path="/encomendas/entregas" element={<><LocalAtual /><p>ENTREGAS</p></>} />
          <Route path="/encomendas/configuracoes/acessos" element={<><LocalAtual /><p>ACESSOS</p></>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

/** O botão de uma lista de escolha (cada uma mora num grupo com o nome dela). */
const botaoDoFiltro = (rotulo: string, dentro: HTMLElement | Document = document) =>
  within(dentro as HTMLElement).getByRole('group', { name: rotulo }).querySelector('button') as HTMLButtonElement;
const abrirMenu = (botao: HTMLElement) => fireEvent.keyDown(botao, { key: 'Enter' }); // o jsdom não tem PointerEvent de verdade
const itensDoMenu = () => screen.getAllByRole('menuitemcheckbox');
function opcoesDoFiltro(rotulo: string, dentro?: HTMLElement): string[] {
  abrirMenu(botaoDoFiltro(rotulo, dentro));
  const nomes = itensDoMenu().map((i) => i.textContent ?? '');
  fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
  return nomes;
}
function escolher(rotulo: string, nome: string, dentro?: HTMLElement) {
  abrirMenu(botaoDoFiltro(rotulo, dentro));
  const opcao = itensDoMenu().find((o) => o.textContent === nome);
  if (!opcao) throw new Error(`Opção "${nome}" não encontrada em ${rotulo}.`);
  fireEvent.click(opcao);
}
const textoDoFiltro = (rotulo: string, dentro?: HTMLElement) => botaoDoFiltro(rotulo, dentro).textContent;
const clicar = (el: Element) => fireEvent.click(el);
const botao = (nome: string | RegExp) => screen.getByRole('button', { name: nome });
const semBotao = (nome: string | RegExp) => expect(screen.queryByRole('button', { name: nome })).toBeNull();

/** Abre o detalhe do pedido; para a administração espera os controles (o papel já chegou). */
async function abrir(p: Pedido) {
  montar(p.id);
  if (servidor.papel === 'adm') await screen.findByRole('group', { name: 'Situação do pagamento' });
  else {
    await screen.findByText(numeroDoPedido(p.numero));
    await waitFor(() => expect(qcAtual.getQueryData(['encomendas', 'entrada', 'u1'])).toBeTruthy());
  }
}

/** Um pedido da entrega, já pago e em preparação, com o cadastro de um entregador e de veículos. */
function prepararEntrega(extra: Partial<Pedido> = {}): { pedido: Pedido; joao: EntregadorNaTela } {
  const pedido = salvar(criar('Ana'), { situacaoDoPagamento: 'Confirmado', situacaoDaEntrega: 'Pronto', ...extra });
  const joao: EntregadorNaTela = { id: 'e1', nome: 'João Entregador', telefones: ['(11) 91234-5678'], vinculo: 'particular', ativo: true, criadoEm: '2026-10-01T10:00:00.000Z' };
  servidor.entregadores = [joao];
  servidor.veiculos = [
    { id: 'v1', tipo: 'moto', nome: 'CG 160', placa: 'ABC1D23', motorista: 'Pedro', whatsappMotorista: '' },
    { id: 'v2', tipo: 'carro', nome: 'Fiorino', placa: 'XYZ9K88', motorista: '', whatsappMotorista: '' },
    { id: 'v3', nome: 'Kombi', placa: '', motorista: '', whatsappMotorista: '' },
  ];
  return { pedido, joao };
}

beforeEach(() => {
  servidor.pedidos = [];
  servidor.veiculos = [];
  servidor.entregadores = [];
  servidor.notificacoes = [];
  servidor.papel = 'adm';
  servidor.chamadas = [];
  servidor.falhas = new Map();
  servidor.arquivo = { tipo: 'image/png', status: 200, redirecionado: false, mensagem: '' };
  servidor.aoObter = null;
  servidor.entradaTrava = false;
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

// ================= adm/pedidos.test.tsx: o detalhe =================

describe('Pedido: o detalhe', () => {
  it('a página não centraliza (sem mx-auto), não repete o título e leva de volta para a lista', async () => {
    const ana = criar('Ana');
    await abrir(ana);
    const pagina = document.querySelector('.max-w-7xl')!;
    expect(pagina).toHaveClass('px-4', 'md:px-8');
    expect(pagina).not.toHaveClass('mx-auto');
    expect(screen.queryByRole('heading', { level: 1 })).toBeNull();
    expect(screen.getByText('#5400')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Voltar' })).toHaveAttribute('href', '/encomendas/pedidos');
    expect(screen.getByRole('link', { name: 'Imprimir comanda' })).toHaveAttribute('href', `/encomendas/pedidos/${ana.id}/comanda`);
    // sem nenhuma lista de escolha do sistema operacional
    expect(document.querySelector('select')).toBeNull();
  });

  it('confirmar o pagamento grava, mostra "Salvo" e já leva o pedido "A preparar" para "Em preparação"', async () => {
    const ana = criar('Ana');
    await abrir(ana);
    expect(await screen.findByText('Rua A, 10')).toBeInTheDocument();
    // o número é só texto; o link da conversa é o "Entrar em contato"
    expect(screen.getByText('(11) 98765-4321').closest('a')).toBeNull();
    expect(screen.getByRole('link', { name: 'Entrar em contato' })).toHaveAttribute('href', 'https://wa.me/5511987654321');
    // o botão do WhatsApp de todo o sistema (26/10/2026): o logo oficial, em outra aba
    expect(screen.getByRole('link', { name: 'Entrar em contato' }).querySelector('svg[data-icone="whatsapp"]')).not.toBeNull();
    expect(screen.getByRole('link', { name: 'Entrar em contato' })).toHaveAttribute('target', '_blank');
    expect(screen.getByText('comprovante.png')).toBeInTheDocument();
    // antes de confirmar, a entrega não sai de "A preparar"
    expect(botaoDoFiltro('Situação da entrega')).toBeDisabled();
    expect(screen.getByText('Aguardando confirmação do pagamento.')).toBeInTheDocument();
    expect(opcoesDoFiltro('Situação do pagamento')).toEqual(['Aguardando pagamento', 'Comprovante enviado', 'Em análise', 'Confirmado']);

    // "Em análise" não começa o preparo
    escolher('Situação do pagamento', 'Em análise');
    expect(await screen.findByText('Salvo')).toBeInTheDocument();
    expect(guardado(ana).situacaoDaEntrega).toBe('A preparar');

    escolher('Situação do pagamento', 'Confirmado');
    await waitFor(() => expect(textoDoFiltro('Situação da entrega')).toBe('Em preparação'));
    expect(guardado(ana)).toMatchObject({ situacaoDoPagamento: 'Confirmado', situacaoDaEntrega: 'Em preparação' });
    expect(botaoDoFiltro('Situação da entrega')).toBeEnabled();
    expect(screen.queryByText('Aguardando confirmação do pagamento.')).not.toBeInTheDocument();
    expect(opcoesDoFiltro('Situação da entrega')).toEqual(['A preparar', 'Em preparação', 'Pronto', 'Em transporte', 'Entregue']);
  });

  it('pedido antigo sem comprovante abre e mostra "Ainda não enviado"', async () => {
    const { comprovante: _fora, ...antigo } = criar('Ana');
    servidor.pedidos = [{ ...antigo, situacaoDoPagamento: 'Aguardando pagamento' }];
    montar('p-1');
    expect(await screen.findByText('Ainda não enviado')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ver comprovante' })).toBeNull();
  });

  it('"Entrar em contato" abre a conversa com o WhatsApp do cliente, sem mensagem pronta; sem "Avisar cliente"', async () => {
    const ana = salvar(criar('Ana'), { situacaoDoPagamento: 'Confirmado' });
    await abrir(ana);
    const contato = await screen.findByRole('link', { name: 'Entrar em contato' });
    expect(contato).toHaveAttribute('href', 'https://wa.me/5511987654321');
    expect(contato).toHaveAttribute('target', '_blank');
    expect(screen.queryByRole('link', { name: /Avisar cliente/ })).not.toBeInTheDocument();
    // mudar a entrega não traz aviso com mensagem pronta
    escolher('Situação da entrega', 'Pronto');
    expect(await screen.findByText('Salvo')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Avisar cliente/ })).not.toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Entrar em contato' })).toHaveLength(1);
  });

  it('a observação do cliente (10/11/2026): no detalhe, com as quebras de linha; sem ela, o campo não aparece', async () => {
    const OBSERVACAO = 'Sem lactose.\nTocar o interfone 2x';
    const ana = criar('Ana', { observacoes: OBSERVACAO });
    await abrir(ana);
    expect(await screen.findByRole('heading', { name: 'Observação' })).toBeInTheDocument();
    const texto = screen.getByText(/Sem lactose\./);
    expect(texto.textContent).toBe(OBSERVACAO);
    expect(texto).toHaveClass('whitespace-pre-line');
    cleanup();

    const bia = criar('Bia');
    await abrir(bia);
    expect(await screen.findByText('Rua A, 10')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Observação' })).toBeNull();
  });

  it('sem telefone válido, "Entrar em contato" não aparece', async () => {
    const ana = criar('Ana');
    salvar(ana, { dados: { ...ana.dados, whatsapp: '123' } });
    await abrir(ana);
    expect(await screen.findByText('Rua A, 10')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Entrar em contato' })).not.toBeInTheDocument();
  });

  it('o "Salvo" some depois de 2 segundos', async () => {
    const ana = salvar(criar('Ana'), { situacaoDoPagamento: 'Confirmado' });
    await abrir(ana);
    escolher('Situação da entrega', 'Pronto');
    expect(await screen.findByText('Salvo')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText('Salvo')).not.toBeInTheDocument(), { timeout: 3500 });
  });

  it('mudar a situação lê o pedido de novo antes de gravar: o que outra pessoa mudou nesse meio tempo não se perde', async () => {
    const ana = criar('Ana');
    await abrir(ana);
    // com a tela já aberta, outra pessoa muda o pedido no servidor (a tela e a lista em cache ficaram velhas)
    salvar(ana, { observacoes: 'Entregar na portaria', situacaoDaEntrega: 'A preparar' });
    servidor.chamadas = [];
    escolher('Situação do pagamento', 'Confirmado');
    await waitFor(() => expect(guardado(ana).situacaoDoPagamento).toBe('Confirmado'));
    expect(servidor.chamadas.map((c) => c.metodo).slice(0, 2)).toEqual(['obter', 'salvar']);
    expect(chamadasDe('obter')[0].args).toEqual([ana.id]);
    expect(guardado(ana)).toMatchObject({ observacoes: 'Entregar na portaria', situacaoDoPagamento: 'Confirmado', situacaoDaEntrega: 'Em preparação' });
    expect((chamadasDe('salvar')[0].args[0] as Pedido).observacoes).toBe('Entregar na portaria');
  });

  it('se o pedido mudou entre a leitura e a gravação (outra pessoa ao mesmo tempo), grava em cima do que o servidor tem agora', async () => {
    const ana = salvar(criar('Ana'), { situacaoDoPagamento: 'Confirmado', situacaoDaEntrega: 'Em preparação' });
    await abrir(ana);
    servidor.aoObter = () => void salvar(ana, { observacoes: 'Mudou no meio' });
    escolher('Situação da entrega', 'Pronto');
    await waitFor(() => expect(guardado(ana).situacaoDaEntrega).toBe('Pronto'));
    expect(guardado(ana).observacoes).toBe('Mudou no meio');
  });

  it('"Excluir" no detalhe manda o pedido para a lixeira e volta para a lista; na lixeira, "Restaurar" o devolve', async () => {
    const ana = criar('Ana');
    await abrir(ana);
    clicar(botao('Excluir'));
    await screen.findByText('LISTA DE PEDIDOS');
    expect(screen.getByTestId('local')).toHaveTextContent('/encomendas/pedidos');
    expect(guardado(ana).excluidoEm).toEqual(expect.any(String));
    cleanup();

    await abrir(guardado(ana));
    expect(await screen.findByText(/Pedido na lixeira desde/)).toBeInTheDocument();
    clicar(botao('Restaurar'));
    await waitFor(() => expect(guardado(ana).excluidoEm).toBeUndefined());
    await waitFor(() => expect(screen.queryByText(/Pedido na lixeira desde/)).not.toBeInTheDocument());
    expect(botao('Excluir')).toBeInTheDocument();
  });

  it('na lixeira o detalhe do pedido é só leitura: situações, veículo, WhatsApp e comanda ficam desligados', async () => {
    const ana = salvar(criar('Ana'), { situacaoDoPagamento: 'Confirmado', situacaoDaEntrega: 'Em transporte', veiculoId: 'v1', excluidoEm: '2026-10-10T12:00:00.000Z' });
    servidor.veiculos = [{ id: 'v1', nome: 'Fiorino', placa: 'ABC1D23', motorista: 'Zé', whatsappMotorista: '' }];
    await abrir(ana);
    expect(await screen.findByText(/Pedido na lixeira desde/)).toBeInTheDocument();
    expect(botaoDoFiltro('Situação do pagamento')).toBeDisabled();
    expect(botaoDoFiltro('Situação da entrega')).toBeDisabled();
    expect(await screen.findByRole('button', { name: 'Trocar veículo' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Atribuir entrega' })).toBeDisabled();
    expect(screen.queryByRole('link', { name: 'Entrar em contato' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Imprimir comanda' })).toBeDisabled();
    expect(screen.queryByRole('link', { name: 'Imprimir comanda' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: '(11) 98765-4321' })).not.toBeInTheDocument();
    semBotao('Cancelar pedido');

    clicar(botao('Restaurar'));
    await waitFor(() => expect(botaoDoFiltro('Situação da entrega')).toBeEnabled());
    expect(screen.getByRole('link', { name: 'Imprimir comanda' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Entrar em contato' })).toHaveAttribute('href', 'https://wa.me/5511987654321');
    expect(screen.queryByText(/Pedido na lixeira desde/)).not.toBeInTheDocument();
  });

  it('pedido que não existe diz "Pedido não encontrado."; falha de rede ao carregar avisa que não deu para carregar', async () => {
    montar('nao-existe');
    expect(await screen.findByText('Pedido não encontrado.')).toBeInTheDocument();
    cleanup();

    const ana = criar('Ana');
    servidor.falhas.set('pedidos.obter', { status: 500, mensagem: 'Sem conexão com o sistema.' });
    montar(ana.id);
    expect(await screen.findByText('Não foi possível carregar o pedido.')).toBeInTheDocument();
    expect(screen.queryByText('Pedido não encontrado.')).toBeNull();
    cleanup();

    // 403/404 (não é desta loja): o mesmo texto de pedido que não existe
    servidor.falhas.set('pedidos.obter', { status: 403, mensagem: 'Sem permissão.' });
    montar(ana.id);
    expect(await screen.findByText('Pedido não encontrado.')).toBeInTheDocument();
  });

  it('a recusa de regra do servidor ao gravar mostra o texto dele; falha de rede ou do servidor mostra o texto de sempre', async () => {
    const ana = salvar(criar('Ana'), { situacaoDoPagamento: 'Confirmado', situacaoDaEntrega: 'Em preparação' });
    await abrir(ana);
    servidor.falhas.set('pedidos.salvar', { status: 409, mensagem: 'Outra pessoa mudou isso agora. Tente novamente.' });
    escolher('Situação da entrega', 'Pronto');
    expect(await screen.findByText('Outra pessoa mudou isso agora. Tente novamente.')).toBeInTheDocument();
    expect(screen.queryByText('Salvo')).toBeNull();

    servidor.falhas.set('pedidos.salvar', { status: 500, mensagem: 'Erro interno do servidor.' });
    escolher('Situação da entrega', 'Em transporte');
    // "Em transporte" sem atribuição pergunta o veículo: escolhe "Sem veículo" para gravar
    clicar(await screen.findByRole('button', { name: /Sem veículo/ }));
    expect(await screen.findByText('Não foi possível salvar.')).toBeInTheDocument();
    expect(screen.queryByText('Erro interno do servidor.')).toBeNull();
  });
});

// ================= adm/cancelar-pedido.test.tsx =================

describe('Pedido: cancelar e reabrir', () => {
  it('"Cancelar pedido" pede confirmação (com motivo opcional); cancelado, o detalhe mostra a marca e trava as situações; "Reabrir pedido" volta ao que era', async () => {
    // uma entrega (a retirada não tem "Atribuir entrega", 16/10/2026)
    const pedido = salvar(criar('Ana'), { situacaoDoPagamento: 'Confirmado', situacaoDaEntrega: 'Em preparação', entrega: { tipo: 'entrega' } });
    await abrir(pedido);

    clicar(botao('Cancelar pedido'));
    let janela = within(await screen.findByRole('dialog', { name: `Cancelar o pedido ${numeroDoPedido(pedido.numero)}?` }));
    expect(janela.getByText('O pedido sai das entregas, da produção e da lista de compras. É possível reabri-lo depois.')).toBeInTheDocument();
    // voltar não cancela
    clicar(janela.getByRole('button', { name: 'Voltar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(guardado(pedido).cancelamento).toBeUndefined();

    clicar(botao('Cancelar pedido'));
    janela = within(await screen.findByRole('dialog'));
    fireEvent.change(janela.getByLabelText('Motivo (opcional)'), { target: { value: 'Cliente Desistiu' } });
    clicar(janela.getByRole('button', { name: 'Cancelar pedido' }));

    const aviso = await screen.findByText(/Pedido cancelado em/);
    expect(aviso.closest('[role="alert"]') ?? aviso).toHaveTextContent('por Administrador. Motivo: Cliente Desistiu.');
    expect(screen.getByText('Cancelado')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(guardado(pedido)).toMatchObject({
      numero: pedido.numero,
      situacaoDoPagamento: 'Confirmado',
      situacaoDaEntrega: 'Em preparação',
      cancelamento: { motivo: 'Cliente Desistiu', por: 'Administrador', em: expect.any(String) },
    });
    expect(chamadasDe('cancelar')[0].args).toEqual([pedido.id, { motivo: 'Cliente Desistiu', por: 'Administrador' }]);
    expect(botaoDoFiltro('Situação do pagamento')).toBeDisabled();
    expect(botaoDoFiltro('Situação da entrega')).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Atribuir entrega' })).toBeDisabled();
    semBotao('Cancelar pedido');

    clicar(botao('Reabrir pedido'));
    await waitFor(() => expect(screen.queryByText(/Pedido cancelado em/)).toBeNull());
    expect(botaoDoFiltro('Situação do pagamento')).toBeEnabled();
    expect(textoDoFiltro('Situação da entrega')).toBe('Em preparação');
    expect(guardado(pedido).cancelamento).toBeUndefined();
    expect(botao('Cancelar pedido')).toBeInTheDocument();
  });

  it('o pedido já entregue não tem "Cancelar pedido"', async () => {
    const entregue = salvar(criar('Ana'), { situacaoDoPagamento: 'Confirmado', situacaoDaEntrega: 'Entregue' });
    await abrir(entregue);
    expect(textoDoFiltro('Situação da entrega')).toBe('Entregue');
    semBotao('Cancelar pedido');
  });

  it('a recusa do servidor ao cancelar mostra o texto dele dentro da janela e o pedido continua ativo; falha comum mostra o texto de sempre', async () => {
    const pedido = salvar(criar('Ana'), { situacaoDoPagamento: 'Confirmado', situacaoDaEntrega: 'Em preparação' });
    await abrir(pedido);
    servidor.falhas.set('pedidos.cancelar', { status: 400, mensagem: 'O pedido já foi entregue.' });
    clicar(botao('Cancelar pedido'));
    let janela = within(await screen.findByRole('dialog'));
    clicar(janela.getByRole('button', { name: 'Cancelar pedido' }));
    expect(await janela.findByText('O pedido já foi entregue.')).toBeInTheDocument();
    expect(guardado(pedido).cancelamento).toBeUndefined();

    servidor.falhas.set('pedidos.cancelar', { status: 500, mensagem: 'Erro interno do servidor.' });
    clicar(janela.getByRole('button', { name: 'Cancelar pedido' }));
    expect(await janela.findByText('Não foi possível cancelar o pedido.')).toBeInTheDocument();
    expect(janela.queryByText('O pedido já foi entregue.')).toBeNull();
    // fechar e abrir de novo não traz o erro de antes
    clicar(janela.getByRole('button', { name: 'Voltar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    clicar(botao('Cancelar pedido'));
    janela = within(await screen.findByRole('dialog'));
    expect(janela.queryByRole('alert')).toBeNull();
  });

  it('a falha ao reabrir mostra o texto do servidor (regra) ou o de sempre (rede)', async () => {
    const pedido = salvar(criar('Ana'), { cancelamento: { em: '2026-10-10T12:00:00.000Z', por: 'Administrador' } });
    await abrir(pedido);
    servidor.falhas.set('pedidos.reabrir', { status: 403, mensagem: 'Sem permissão para reabrir.' });
    clicar(botao('Reabrir pedido'));
    expect(await screen.findByText('Sem permissão para reabrir.')).toBeInTheDocument();
    servidor.falhas.set('pedidos.reabrir', { status: 500, mensagem: 'Erro interno do servidor.' });
    clicar(botao('Reabrir pedido'));
    expect(await screen.findByText('Não foi possível reabrir o pedido.')).toBeInTheDocument();
  });

  it('concluir a montagem na cozinha leva o pedido a "Pronto" e o detalhe diz que foi a cozinha', async () => {
    const pedido = salvar(criar('Ana'), { situacaoDoPagamento: 'Confirmado', situacaoDaEntrega: 'Pronto', prontoPelaProducao: { em: '2026-10-10T12:00:00.000Z' } });
    await abrir(pedido);
    expect(textoDoFiltro('Situação da entrega')).toBe('Pronto');
    expect(screen.getByText(/pela cozinha \(comanda concluída\)\./)).toHaveTextContent(/^Pronto em /);
  });
});

// ================= adm/abrir-comprovante.test.tsx e o "Ver comprovante" do detalhe =================

/** A aba que o clique abre na hora: o comprovante entra nela depois (`location.href`). */
const abaFalsa = () => ({ opener: {}, close: vi.fn(), location: { href: '' } }) as unknown as Window & { close: ReturnType<typeof vi.fn>; location: { href: string } };

describe('Pedido: o comprovante', () => {
  it('"Ver comprovante" abre a aba na hora, busca o arquivo com o token da sessão e leva o blob para ela', async () => {
    const ana = criar('Ana');
    const aba = abaFalsa();
    const abrir_ = vi.spyOn(window, 'open').mockReturnValue(aba);
    URL.createObjectURL = vi.fn(() => 'blob:teste');
    URL.revokeObjectURL = vi.fn();
    await abrir(ana);
    clicar(botao('Ver comprovante'));
    // ainda dentro do clique, antes de qualquer resposta: a aba já está aberta e o arquivo ainda não foi buscado
    expect(abrir_).toHaveBeenCalledWith('', '_blank');
    expect(fetchFalso.mock.calls.some(([u]) => String(u).includes('/api/midia/comprovante/'))).toBe(false);
    expect(aba.location.href).toBe('');
    await waitFor(() => expect(aba.location.href).toBe('blob:teste'));
    expect(URL.createObjectURL).toHaveBeenCalledWith(expect.any(Blob));
    expect(aba.opener).toBeNull();
    expect(aba.close).not.toHaveBeenCalled();
    const [url, init] = fetchFalso.mock.calls.find(([u]) => String(u).includes('/api/midia/comprovante/'))!;
    expect(String(url)).toMatch(/\/api\/midia\/comprovante\/p-1$/);
    expect((init!.headers as Record<string, string>).Authorization).toBe('Bearer token-da-sessao');
    expect(init!.credentials).toBe('omit');
    expect(estado.toastErro).not.toHaveBeenCalled();
  });

  it('a resposta que veio de um redirecionamento (endereço assinado do armazenamento) abre do mesmo jeito', async () => {
    servidor.arquivo = { tipo: 'application/pdf', status: 200, redirecionado: true, mensagem: '' };
    const aba = abaFalsa();
    vi.spyOn(window, 'open').mockReturnValue(aba);
    URL.createObjectURL = vi.fn(() => 'blob:assinado');
    URL.revokeObjectURL = vi.fn();
    await abrirComprovante('p-1');
    expect(aba.location.href).toBe('blob:assinado');
    // o `fetch` segue o redirecionamento sozinho: nada de `redirect: 'manual'`
    const init = fetchFalso.mock.calls[0][1]!;
    expect(init.redirect).toBeUndefined();
    expect(estado.toastErro).not.toHaveBeenCalled();
  });

  it('comprovante de tipo estranho (uma página, por exemplo) não abre: a aba fecha e avisa', async () => {
    servidor.arquivo = { tipo: 'text/html', status: 200, redirecionado: false, mensagem: '' };
    const aba = abaFalsa();
    vi.spyOn(window, 'open').mockReturnValue(aba);
    URL.createObjectURL = vi.fn(() => 'blob:teste');
    await abrirComprovante('p-1');
    expect(URL.createObjectURL).not.toHaveBeenCalled();
    expect(aba.location.href).toBe('');
    expect(aba.close).toHaveBeenCalled();
    expect(estado.toastErro).toHaveBeenCalledWith('Arquivo de comprovante inválido.');
  });

  it('janela bloqueada mostra o aviso de pop-ups e nem busca o arquivo', async () => {
    vi.spyOn(window, 'open').mockReturnValue(null);
    URL.createObjectURL = vi.fn(() => 'blob:teste');
    await abrirComprovante('p-1');
    expect(estado.toastErro).toHaveBeenCalledWith('Permita pop-ups para ver o comprovante.');
    expect(fetchFalso).not.toHaveBeenCalled();
  });

  it('a recusa do servidor mostra o texto dele; sem sessão, o texto da sessão; falha de rede ou do servidor, o de sempre; em toda falha a aba fecha', async () => {
    const aba = abaFalsa();
    vi.spyOn(window, 'open').mockReturnValue(aba);
    const falhou = async (texto: string, fechadas: number) => {
      await abrirComprovante('p-1');
      expect(estado.toastErro).toHaveBeenLastCalledWith(texto);
      expect(aba.close).toHaveBeenCalledTimes(fechadas);
      expect(aba.location.href).toBe('');
    };
    servidor.arquivo = { tipo: 'image/png', status: 403, redirecionado: false, mensagem: 'Sem permissão para ver este comprovante.' };
    await falhou('Sem permissão para ver este comprovante.', 1);

    servidor.arquivo = { tipo: 'image/png', status: 500, redirecionado: false, mensagem: 'Erro interno do servidor.' };
    await falhou('Não foi possível abrir o comprovante.', 2);

    servidor.arquivo = { tipo: 'image/png', status: 401, redirecionado: false, mensagem: 'Não autorizado.' };
    await falhou(SESSAO_TERMINOU, 3);

    fetchFalso.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await falhou('Não foi possível abrir o comprovante.', 4);

    estado.token = null;
    fetchFalso.mockClear();
    await falhou(SESSAO_TERMINOU, 5);
    expect(fetchFalso).not.toHaveBeenCalled();
  });
});

// ================= adm/notificacoes.test.tsx: o detalhe =================

describe('Pedido: notificações por e-mail', () => {
  it('mostra as notificações guardadas para o pedido, e a nova aparece ao trocar a situação na tela', async () => {
    const pedido = criar('Ana', { formaDePagamento: 'a-combinar', comprovante: undefined, situacaoDoPagamento: 'Aguardando pagamento' });
    const outro = criar('Bia');
    // de outro pedido: não aparece aqui
    const confirmado = comPagamento(outro, 'Confirmado');
    avisarMudanca(outro, confirmado, new Date().toISOString());
    salvar(outro, confirmado);
    await abrir(pedido);

    const secao = await screen.findByRole('region', { name: 'Notificações por e-mail' });
    expect(await within(secao).findByText('Nenhuma notificação guardada para este pedido.')).toBeInTheDocument();

    escolher('Situação do pagamento', 'Confirmado');
    expect(await within(secao).findByText('Pagamento confirmado')).toBeInTheDocument();
    expect(within(secao).getAllByRole('listitem')).toHaveLength(1);
    expect(within(secao).getByText('Pendente')).toBeInTheDocument();
    expect(within(secao).getByText('Serviço de e-mail não configurado')).toBeInTheDocument();
    // dentro do pedido, a linha não repete o número nem o cliente
    expect(within(secao).queryByRole('link', { name: '#5400' })).toBeNull();

    escolher('Situação da entrega', 'Entregue');
    expect(await within(secao).findByText('Entregue')).toBeInTheDocument();
    expect(within(secao).getAllByRole('listitem')).toHaveLength(2);

    clicar(within(secao).getByRole('button', { name: 'Ver mensagem: Pagamento confirmado' }));
    const janela = await screen.findByRole('dialog', { name: 'Mensagem do e-mail' });
    expect(within(janela).getByText('Pedido #5400: pagamento confirmado')).toBeInTheDocument();
    expect(within(janela).getByText(/O pagamento do seu pedido #5400 foi confirmado\. O pedido entrou em preparação\./)).toBeInTheDocument();
    expect(within(janela).getByText('Esta mensagem não foi enviada. Ela está só guardada no sistema.')).toBeInTheDocument();
    expect(within(janela).getByText('Ana Souza · ana@ex.com')).toBeInTheDocument();
  });

  it('a falha ao carregar as notificações avisa dentro da seção, sem derrubar o pedido', async () => {
    const ana = criar('Ana');
    servidor.falhas.set('notificacoes.doPedido', { status: 500, mensagem: 'Erro interno do servidor.' });
    await abrir(ana);
    const secao = await screen.findByRole('region', { name: 'Notificações por e-mail' });
    expect(await within(secao).findByText('Não foi possível carregar as notificações.')).toBeInTheDocument();
    expect(screen.getByText('Rua A, 10')).toBeInTheDocument();
  });
});

// ================= adm/usuarios-e-atribuicao.test.tsx: quem leva a entrega (pelo detalhe) =================

describe('Pedido: quem leva a entrega', () => {
  it('só duas escolhas; no Entregador particular, o entregador do cadastro, o tipo (Moto ou carro) e, se quiser, um veículo do tipo; o detalhe mostra tudo e "Em transporte" não pergunta de novo', async () => {
    const { pedido, joao } = prepararEntrega();
    servidor.entregadores.push({ id: 'e2', nome: 'Rita Cozinha', telefones: ['(11) 91234-0000'], vinculo: 'buffet', ativo: false, criadoEm: '2026-10-01T10:00:00.000Z' });
    await abrir(pedido);
    expect(await screen.findByText('Quem leva')).toBeInTheDocument();
    expect(screen.getByText('Sem atribuição')).toBeInTheDocument();
    clicar(botao('Atribuir entrega'));
    const dialogo = await screen.findByRole('dialog', { name: 'Quem leva a entrega?' });
    const janela = within(dialogo);
    expect(opcoesDoFiltro('Modalidade', dialogo)).toEqual(['Sem atribuição', 'Entregador particular', 'Serviço de entrega']);
    escolher('Modalidade', 'Entregador particular', dialogo);
    // os entregadores ativos do cadastro (o desativado não aparece)
    expect(opcoesDoFiltro('Entregador', dialogo)).toEqual(['Escolha o entregador', 'João Entregador · Particular']);
    clicar(janela.getByRole('button', { name: 'Salvar' }));
    expect(janela.getByRole('alert')).toHaveTextContent('Escolha o entregador');
    escolher('Entregador', 'João Entregador · Particular', dialogo);
    clicar(janela.getByRole('button', { name: 'Salvar' }));
    expect(janela.getByRole('alert')).toHaveTextContent('Escolha o tipo de veículo: moto ou carro.');
    expect(opcoesDoFiltro('Tipo de veículo', dialogo)).toEqual(['Escolha moto ou carro', 'Moto', 'Carro']);
    escolher('Tipo de veículo', 'Moto', dialogo);
    // só os veículos do tipo; o sem tipo não aparece até ganhar o tipo em Veículos
    expect(opcoesDoFiltro('Veículo (opcional)', dialogo)).toEqual(['Sem veículo do cadastro', 'CG 160 · ABC1D23 · Pedro']);
    expect(janela.queryByText('Defina o tipo em Veículos.')).toBeNull();
    escolher('Veículo (opcional)', 'CG 160 · ABC1D23 · Pedro', dialogo);
    clicar(janela.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    expect(await screen.findByText('Entregador particular · João Entregador · Moto · CG 160 · ABC1D23')).toBeInTheDocument();
    expect(chamadasDe('atribuirEntrega')[0].args).toEqual([pedido.id, { modalidade: 'entregador', entregadorId: joao.id, tipoDeVeiculo: 'moto', veiculoId: 'v1' }]);
    expect(guardado(pedido)).toMatchObject({ atribuicao: { modalidade: 'entregador', entregadorId: joao.id, tipoDeVeiculo: 'moto' }, veiculoId: 'v1' });

    // com entregador particular, "Em transporte" grava direto, sem perguntar o veículo
    escolher('Situação da entrega', 'Em transporte');
    await waitFor(() => expect(guardado(pedido).situacaoDaEntrega).toBe('Em transporte'));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(guardado(pedido).atribuicao).toEqual({ modalidade: 'entregador', entregadorId: joao.id, tipoDeVeiculo: 'moto' });
    // o veículo vem em "Quem leva": não há a linha do veículo à parte
    expect(screen.queryByRole('button', { name: 'Trocar veículo' })).toBeNull();
  });

  it('Serviço de entrega guarda o nome (da lista ou escrito) e as observações; "Sem atribuição" tira', async () => {
    const { pedido, joao } = prepararEntrega({ atribuicao: { modalidade: 'entregador', entregadorId: 'e1', tipoDeVeiculo: 'carro' } });
    await abrir(pedido);
    const abrirJanela = async () => {
      clicar(await screen.findByRole('button', { name: 'Atribuir entrega' }));
      const dialogo = await screen.findByRole('dialog', { name: 'Quem leva a entrega?' });
      return { dialogo, janela: within(dialogo) };
    };
    const salvarJanela = async (janela: ReturnType<typeof within>) => {
      clicar(janela.getByRole('button', { name: 'Salvar' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    };

    let { dialogo, janela } = await abrirJanela();
    // a janela abre com o que o pedido já tem
    expect(textoDoFiltro('Modalidade', dialogo)).toBe('Entregador particular');
    expect(textoDoFiltro('Entregador', dialogo)).toBe('João Entregador · Particular');
    expect(textoDoFiltro('Tipo de veículo', dialogo)).toBe('Carro');
    escolher('Modalidade', 'Serviço de entrega', dialogo);
    expect(opcoesDoFiltro('Aplicativo ou empresa', dialogo)).toEqual(['Uber', '99', 'Outro']);
    escolher('Aplicativo ou empresa', '99', dialogo);
    fireEvent.change(janela.getByLabelText('Observações'), { target: { value: 'Código ABC123, Motorista Zé' } });
    await salvarJanela(janela);
    expect(await screen.findByText('Serviço de entrega · 99 · Código ABC123, Motorista Zé')).toBeInTheDocument();
    expect(guardado(pedido).atribuicao).toEqual({ modalidade: 'aplicativo', aplicativo: '99', observacoes: 'Código ABC123, Motorista Zé' });
    expect(joao.id).toBe('e1');

    ({ dialogo, janela } = await abrirJanela());
    escolher('Aplicativo ou empresa', 'Outro', dialogo);
    clicar(janela.getByRole('button', { name: 'Salvar' }));
    expect(janela.getByRole('alert')).toHaveTextContent('Informe o nome do aplicativo.');
    fireEvent.change(janela.getByLabelText('Nome do aplicativo'), { target: { value: 'Lalamove' } });
    fireEvent.change(janela.getByLabelText('Observações'), { target: { value: '' } });
    await salvarJanela(janela);
    expect(await screen.findByText('Serviço de entrega · Lalamove')).toBeInTheDocument();
    expect(guardado(pedido).atribuicao).toEqual({ modalidade: 'aplicativo', aplicativo: 'Lalamove' });

    ({ dialogo, janela } = await abrirJanela());
    expect(textoDoFiltro('Aplicativo ou empresa', dialogo)).toBe('Outro');
    expect(janela.getByLabelText('Nome do aplicativo')).toHaveValue('Lalamove');
    escolher('Modalidade', 'Sem atribuição', dialogo);
    await salvarJanela(janela);
    await waitFor(() => expect(screen.getByText('Sem atribuição')).toBeInTheDocument());
    expect(guardado(pedido).atribuicao).toBeUndefined();
    expect(chamadasDe('atribuirEntrega').at(-1)!.args).toEqual([pedido.id, null]);
  });

  it('cancelar a janela não muda nada', async () => {
    const { pedido } = prepararEntrega();
    await abrir(pedido);
    clicar(botao('Atribuir entrega'));
    const dialogo = await screen.findByRole('dialog', { name: 'Quem leva a entrega?' });
    escolher('Modalidade', 'Serviço de entrega', dialogo);
    clicar(within(dialogo).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(guardado(pedido).atribuicao).toBeUndefined();
    expect(chamadasDe('atribuirEntrega')).toHaveLength(0);
  });

  it('a recusa do servidor ao atribuir mostra o texto dele dentro da janela; falha comum mostra "Não foi possível salvar."', async () => {
    const { pedido } = prepararEntrega();
    await abrir(pedido);
    clicar(botao('Atribuir entrega'));
    const dialogo = await screen.findByRole('dialog', { name: 'Quem leva a entrega?' });
    const janela = within(dialogo);
    escolher('Modalidade', 'Serviço de entrega', dialogo);
    servidor.falhas.set('pedidos.atribuirEntrega', { status: 400, mensagem: 'O pedido está cancelado.' });
    clicar(janela.getByRole('button', { name: 'Salvar' }));
    expect(await janela.findByText('O pedido está cancelado.')).toBeInTheDocument();
    servidor.falhas.set('pedidos.atribuirEntrega', { status: 500, mensagem: 'Erro interno do servidor.' });
    clicar(janela.getByRole('button', { name: 'Salvar' }));
    expect(await janela.findByText('Não foi possível salvar.')).toBeInTheDocument();
    expect(janela.queryByText('O pedido está cancelado.')).toBeNull();
  });

  it('pedido antigo, só com veículo: o detalhe continua mostrando o veículo como antes', async () => {
    const { pedido } = prepararEntrega({ situacaoDaEntrega: 'Em transporte', veiculoId: 'v1' });
    await abrir(pedido);
    expect(await screen.findByText('CG 160 · ABC1D23')).toBeInTheDocument();
    expect(screen.getByText('Sem atribuição')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Trocar veículo' })).toBeInTheDocument();
  });

  it('sem nenhum veículo com o tipo escolhido (só os sem tipo), a janela avisa para definir o tipo em Veículos', async () => {
    const { pedido } = prepararEntrega();
    servidor.veiculos = [{ id: 'v3', nome: 'Kombi', placa: '', motorista: '', whatsappMotorista: '' }];
    await abrir(pedido);
    clicar(botao('Atribuir entrega'));
    const dialogo = await screen.findByRole('dialog', { name: 'Quem leva a entrega?' });
    escolher('Modalidade', 'Entregador particular', dialogo);
    escolher('Entregador', 'João Entregador · Particular', dialogo);
    escolher('Tipo de veículo', 'Moto', dialogo);
    expect(opcoesDoFiltro('Veículo (opcional)', dialogo)).toEqual(['Sem veículo do cadastro']);
    const aviso = await within(dialogo).findByRole('link', { name: 'Defina o tipo em Veículos.' });
    expect(aviso).toHaveAttribute('href', '/encomendas/entregas?veiculos=1');
    clicar(aviso);
    expect(await screen.findByText('ENTREGAS')).toBeInTheDocument();
  });

  it('sem entregadores nem veículos cadastrados, a janela diz onde cadastrar', async () => {
    const { pedido } = prepararEntrega();
    servidor.entregadores = [];
    servidor.veiculos = [];
    await abrir(pedido);
    clicar(botao('Atribuir entrega'));
    const dialogo = await screen.findByRole('dialog', { name: 'Quem leva a entrega?' });
    escolher('Modalidade', 'Entregador particular', dialogo);
    expect(await within(dialogo).findByText(/Nenhum entregador cadastrado. Cadastre em/)).toBeInTheDocument();
    const acessos = within(dialogo).getByRole('link', { name: 'Configurações › Acessos da equipe' });
    expect(acessos).toHaveAttribute('href', '/encomendas/configuracoes/acessos');
    expect(acessos).not.toHaveAttribute('target');
    expect(await within(dialogo).findByRole('link', { name: 'Entregas › Veículos' })).toHaveAttribute('href', '/encomendas/entregas?veiculos=1');
    clicar(acessos);
    expect(await screen.findByText('ACESSOS')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('pedido antigo com o carro do buffet: aparece como Entregador particular com Carro e a janela abre já assim, pedindo só o entregador', async () => {
    const { pedido } = prepararEntrega({ veiculoId: 'v3', atribuicao: { modalidade: 'carro' } });
    await abrir(pedido);
    await waitFor(() => expect(screen.getByText('Entregador particular · Carro · Kombi')).toBeInTheDocument());
    clicar(botao('Atribuir entrega'));
    const dialogo = await screen.findByRole('dialog', { name: 'Quem leva a entrega?' });
    const janela = within(dialogo);
    expect(textoDoFiltro('Modalidade', dialogo)).toBe('Entregador particular');
    expect(textoDoFiltro('Tipo de veículo', dialogo)).toBe('Carro');
    // o veículo do pedido não tem tipo: aparece marcado, mas não dá para guardar com ele
    await waitFor(() => expect(textoDoFiltro('Veículo (opcional)', dialogo)).toBe('Veículo sem tipo'));
    escolher('Entregador', 'João Entregador · Particular', dialogo);
    clicar(janela.getByRole('button', { name: 'Salvar' }));
    expect(janela.getByRole('alert')).toHaveTextContent('Defina o tipo do veículo em Veículos.');
    expect(guardado(pedido).atribuicao).toEqual({ modalidade: 'carro' });
    // escolhendo um veículo do tipo, guarda
    escolher('Veículo (opcional)', 'Fiorino · XYZ9K88', dialogo);
    clicar(janela.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(guardado(pedido)).toMatchObject({ atribuicao: { modalidade: 'entregador', entregadorId: 'e1', tipoDeVeiculo: 'carro' }, veiculoId: 'v2' });
  });

  it('a entrega feita mostra quando e quem', async () => {
    const { pedido } = prepararEntrega({ situacaoDaEntrega: 'Entregue', entregaConfirmada: { em: '2026-10-10T15:30:00.000Z', porId: 'e1', porNome: 'João Entregador' } });
    await abrir(pedido);
    expect(await screen.findByText((_, el) => el?.tagName === 'P' && /^Entregue em \d.+ por João Entregador\.$/.test(el.textContent ?? ''))).toBeInTheDocument();
    expect(textoDoFiltro('Situação da entrega')).toBe('Entregue');
  });

  it('a retirada não tem "Quem leva" nem veículo e mostra "Pronto para retirada"', async () => {
    const retirada = salvar(criar('Bia'), { situacaoDoPagamento: 'Confirmado', situacaoDaEntrega: 'Em transporte', endereco: undefined, entrega: { tipo: 'retirada', enderecoRetirada: 'Rua do Buffet, 100' } });
    await abrir(retirada);
    expect(await screen.findByText('Rua do Buffet, 100')).toBeInTheDocument();
    expect(textoDoFiltro('Situação da entrega')).toBe('Pronto para retirada');
    expect(screen.queryByText('Quem leva')).toBeNull();
    semBotao('Atribuir entrega');
    semBotao('Trocar veículo');
  });
});

// ================= adm/pedido-adm.tsx: o veículo ao ir para "Em transporte" =================

describe('Pedido: o veículo', () => {
  it('"Em transporte" sem quem leva pergunta o veículo; escolher grava os dois juntos e "Trocar veículo" muda só o veículo', async () => {
    const { pedido } = prepararEntrega();
    await abrir(pedido);
    escolher('Situação da entrega', 'Em transporte');
    const dialogo = await screen.findByRole('dialog', { name: /^Qual veículo leva\?/ });
    expect(within(dialogo).getByRole('button', { name: /CG 160 · ABC1D23/ })).toBeInTheDocument();
    clicar(within(dialogo).getByRole('button', { name: /CG 160 · ABC1D23/ }));
    await waitFor(() => expect(guardado(pedido)).toMatchObject({ situacaoDaEntrega: 'Em transporte', veiculoId: 'v1' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByText('CG 160 · ABC1D23')).toBeInTheDocument();

    clicar(botao('Trocar veículo'));
    const troca = await screen.findByRole('dialog', { name: /^Qual veículo leva\?/ });
    clicar(within(troca).getByRole('button', { name: /Fiorino · XYZ9K88/ }));
    await waitFor(() => expect(guardado(pedido).veiculoId).toBe('v2'));
    expect(guardado(pedido).situacaoDaEntrega).toBe('Em transporte');

    clicar(botao('Trocar veículo'));
    clicar(within(await screen.findByRole('dialog', { name: /^Qual veículo leva\?/ })).getByRole('button', { name: 'Sem veículo' }));
    await waitFor(() => expect(guardado(pedido).veiculoId).toBeUndefined());
    expect(await screen.findByText('Sem veículo')).toBeInTheDocument();
  });

  it('"Cancelar" na pergunta do veículo não muda a entrega', async () => {
    const { pedido } = prepararEntrega();
    await abrir(pedido);
    escolher('Situação da entrega', 'Em transporte');
    const dialogo = await screen.findByRole('dialog', { name: /^Qual veículo leva\?/ });
    clicar(within(dialogo).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(guardado(pedido).situacaoDaEntrega).toBe('Pronto');
    expect(chamadasDe('salvar')).toHaveLength(0);
  });

  it('sem veículo cadastrado, a pergunta diz onde cadastrar', async () => {
    const { pedido } = prepararEntrega();
    servidor.veiculos = [];
    await abrir(pedido);
    escolher('Situação da entrega', 'Em transporte');
    const dialogo = await screen.findByRole('dialog', { name: 'Qual veículo leva?' });
    expect(await within(dialogo).findByRole('link', { name: 'Entregas › Veículos' })).toHaveAttribute('href', '/encomendas/entregas?veiculos=1');
  });
});

// ================= o papel de leitura =================

describe('Pedido: papel de leitura', () => {
  it('vê tudo e não vê nenhum controle que grava: sem seletores de situação, cancelar, excluir, quem leva, trocar veículo, reabrir ou restaurar', async () => {
    servidor.papel = 'leitura';
    const { pedido } = prepararEntrega({ situacaoDaEntrega: 'Em transporte', veiculoId: 'v1', observacoes: 'Sem lactose' });
    await abrir(pedido);
    // tudo o que a administração vê
    expect(screen.getByText('Ana Souza')).toBeInTheDocument();
    expect(screen.getByText('Rua A, 10')).toBeInTheDocument();
    expect(screen.getByText('Sem lactose')).toBeInTheDocument();
    expect(screen.getByText('comprovante.png')).toBeInTheDocument();
    expect(screen.getByText(/Torta Mousse/)).toBeInTheDocument();
    expect(screen.getAllByText(/164,40/).length).toBeGreaterThan(0);
    expect(screen.getByText('Quem leva')).toBeInTheDocument();
    expect(screen.getByText('Sem atribuição')).toBeInTheDocument();
    expect(await screen.findByText('CG 160 · ABC1D23')).toBeInTheDocument();
    expect(screen.getByText('Situação do pagamento')).toBeInTheDocument();
    expect(screen.getByText('Confirmado')).toBeInTheDocument();
    expect(screen.getByText('Em transporte')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Entrar em contato' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Imprimir comanda' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ver comprovante' })).toBeInTheDocument();
    expect(await screen.findByRole('region', { name: 'Notificações por e-mail' })).toBeInTheDocument();
    // nada que grava
    expect(screen.queryByRole('group', { name: 'Situação do pagamento' })).toBeNull();
    expect(screen.queryByRole('group', { name: 'Situação da entrega' })).toBeNull();
    for (const nome of ['Cancelar pedido', 'Excluir', 'Atribuir entrega', 'Trocar veículo', 'Reabrir pedido', 'Restaurar']) semBotao(nome);
    expect(screen.queryByText('Regra a conectar')).toBeNull();
  });

  it('o pedido cancelado e o da lixeira, para quem só lê, não oferecem Reabrir nem Restaurar', async () => {
    servidor.papel = 'leitura';
    const cancelado = salvar(criar('Ana'), { cancelamento: { em: '2026-10-10T12:00:00.000Z', por: 'Administrador', motivo: 'Desistiu' } });
    await abrir(cancelado);
    expect(screen.getByText(/Pedido cancelado em/)).toHaveTextContent('Motivo: Desistiu.');
    expect(screen.queryByText(/Reabra para mexer nele/)).toBeNull();
    semBotao('Reabrir pedido');
    cleanup();

    const naLixeira = salvar(criar('Bia'), { excluidoEm: '2026-10-10T12:00:00.000Z' });
    await abrir(naLixeira);
    expect(await screen.findByText(/Pedido na lixeira desde/)).toBeInTheDocument();
    expect(screen.queryByText(/Restaure para mexer nele/)).toBeNull();
    semBotao('Restaurar');
  });

  it('enquanto o papel não chegou, nenhum controle que grava aparece', async () => {
    const ana = criar('Ana');
    servidor.entradaTrava = true; // a entrada demora para sempre
    montar(ana.id);
    await screen.findByText('Rua A, 10');
    expect(screen.queryByRole('group', { name: 'Situação do pagamento' })).toBeNull();
    semBotao('Excluir');
  });
});
