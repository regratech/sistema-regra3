// As entregas das Encomendas dentro do Regra+ (/encomendas/entregas): os mesmos casos das telas de origem
// (adm/entregas.test.tsx, adm/entregas-retirada.test.tsx e adm/veiculos.test.tsx), com um servidor de mentira no lugar do
// repositório local. Só muda a forma de montar e de escolher nas listas (FiltroDropdown). Ficaram de fora os casos que
// são de outras telas (o detalhe do pedido, Todos os pedidos, o acompanhamento do cliente) e o das cores do tema.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { NovoPedido, Pedido, SituacaoDaEntrega } from '@/encomendas/dominio/pedidos';
import type { EntregadorNaTela } from '@/encomendas/dominio/entregadores';
import type { Veiculo } from '@/encomendas/dominio/veiculos';
import { SITUACOES_DA_ENTREGA } from '@/encomendas/dominio/pedidos';
import { emFrase } from '@/encomendas/dominio/titulo';

// Telas pesadas (menus, janelas, muitas escolhas): com a suíte inteira rodando junto, 5 s não bastam.
vi.setConfig({ testTimeout: 20_000 });

const estado = vi.hoisted(() => ({ token: 'token-da-sessao' as string | null }));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: { auth: { getSession: async () => ({ data: { session: estado.token ? { access_token: estado.token } : null } }) } },
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

const { default: EntregasPage } = await import('@/pages/encomendas/EntregasPage');

const COMPROVANTE = { nomeDoArquivo: 'comprovante.png', tipo: 'image/png', conteudo: '/api/midia/comprovante/p-1', enviadoEm: '2026-10-06T12:00:00.000Z' };
const FIORINO: Veiculo = { id: 'v1', nome: 'Fiorino', placa: 'ABC1D23', motorista: 'João', whatsappMotorista: '(11) 91234-5678' };
const MOTO: Veiculo = { id: 'v2', nome: 'Moto', placa: 'XYZ9A87', motorista: 'Lia', whatsappMotorista: '' };
const PRONTO_PARA_RETIRADA = 'Pronto para retirada';

function novo(nome: string, extra: Partial<NovoPedido> = {}): NovoPedido {
  return {
    contaId: `conta-${nome}`,
    itens: [{ produtoId: 'torta-mousse-de-alho-poro', nome: 'Torta Mousse de Alho Poró', modo: 'unidades', quantidade: 1, precoAplicado: 164.4, valor: 164.4 }],
    subtotal: 164.4,
    total: 164.4,
    formaDePagamento: 'pix',
    comprovante: COMPROVANTE,
    situacaoDoPagamento: 'Confirmado',
    situacaoDaEntrega: 'A preparar',
    dados: { nomeCompleto: `${nome} Souza`, email: `${nome.toLowerCase()}@ex.com`, whatsapp: '(11) 98765-4321' },
    endereco: { cep: '01234-567', logradouro: 'Rua A', numero: '10', complemento: '', bairro: 'Centro', cidade: 'São Paulo', uf: 'SP' },
    entrega: { tipo: 'entrega' },
    ...extra,
  };
}

// ---------- o servidor de mentira (POST /api/repositorio, GET /api/regramais/entrada) ----------

const servidor = {
  pedidos: [] as Pedido[],
  veiculos: [] as Veiculo[],
  entregadores: [] as EntregadorNaTela[],
  papel: 'adm' as 'adm' | 'leitura',
  chamadas: [] as { grupo: string; metodo: string; args: unknown[] }[],
  falhas: new Map<string, { status: number; mensagem: string }>(),
  /** A lista de pedidos não chega. */
  listaFalha: false,
  /** `salvar` do pedido só termina quando o teste manda. */
  segurarSalvar: null as null | { liberar: () => void },
  segurando: false,
};

const json = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status });
const erro = (mensagem: string, status = 400) => json({ erro: mensagem }, status);

function criar(nome: string, extra: Partial<NovoPedido> = {}): Pedido {
  const n = servidor.pedidos.length;
  const p: Pedido = { ...novo(nome, extra), id: `p-${n + 1}`, numero: 5400 + n, criadoEm: new Date(Date.UTC(2026, 9, 1 + n, 12)).toISOString() };
  servidor.pedidos.push(p);
  return p;
}
const guardado = (p: Pedido) => servidor.pedidos.find((x) => x.id === p.id)!;
/** Muda um pedido direto no servidor (como se outra pessoa tivesse mexido). */
function mudarNoServidor(p: Pedido, mudanca: Partial<Pedido>) {
  servidor.pedidos = servidor.pedidos.map((x) => (x.id === p.id ? { ...x, ...mudanca } : x));
}
const chamadasDe = (metodo: string) => servidor.chamadas.filter((c) => c.metodo === metodo);

async function repositorio(grupo: string, metodo: string, args: unknown[]): Promise<Response> {
  servidor.chamadas.push({ grupo, metodo, args });
  const falha = servidor.falhas.get(`${grupo}.${metodo}`);
  if (falha) return erro(falha.mensagem, falha.status);
  const resposta = (resultado: unknown) => json(resultado === undefined ? { vazio: true, versao: 1 } : { resultado, versao: 1 });
  if (grupo === 'veiculos') {
    if (metodo === 'listar') return resposta(servidor.veiculos);
    if (metodo === 'salvar') {
      const v = args[0] as Veiculo;
      servidor.veiculos = servidor.veiculos.some((x) => x.id === v.id) ? servidor.veiculos.map((x) => (x.id === v.id ? v : x)) : [...servidor.veiculos, v];
      return resposta(undefined);
    }
    if (metodo === 'remover') {
      servidor.veiculos = servidor.veiculos.filter((x) => x.id !== args[0]);
      return resposta(undefined);
    }
  }
  if (grupo === 'entregadores' && metodo === 'listar') return resposta(servidor.entregadores);
  if (grupo === 'pedidos') {
    if (metodo === 'listar') return servidor.listaFalha ? erro('Sem conexão.', 500) : resposta(servidor.pedidos);
    if (metodo === 'obter') return resposta(servidor.pedidos.find((p) => p.id === args[0]));
    if (metodo === 'salvar') {
      const p = args[0] as Pedido;
      if (servidor.segurarSalvar) {
        servidor.segurando = true;
        await new Promise<void>((ok) => (servidor.segurarSalvar!.liberar = ok));
      }
      // o servidor guarda o pedido inteiro como veio (um campo que sumiu, sumiu)
      servidor.pedidos = servidor.pedidos.map((x) => (x.id === p.id ? p : x));
      return resposta(undefined);
    }
    if (metodo === 'atribuirEntrega') return resposta(undefined);
  }
  return erro(`Método desconhecido: ${grupo}.${metodo}`, 404);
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

function montar(inicial = '/encomendas/entregas') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[inicial]}>
        <Routes>
          <Route path="/encomendas/entregas" element={<><LocalAtual /><EntregasPage /></>} />
          <Route path="/encomendas/pedidos/:id" element={<><LocalAtual /><p>DETALHE</p></>} />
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
const clicar = (el: Element) => fireEvent.click(el);
const botao = (nome: string | RegExp) => screen.getByRole('button', { name: nome });

// a situação guardada continua "A preparar"; na tela a coluna se chama "A preparar" (primeira maiúscula, resto minúsculo)
const coluna = (nome: string) => screen.getByRole('region', { name: emFrase(nome) });
const dentroDe = (nome: string) => within(coluna(nome));
const cartaoDe = async (numero: string) => (await screen.findByRole('link', { name: numero })).closest('li') as HTMLElement;
const veiculoDoCartao = (nome: string, numero: string) => within(coluna(nome)).getByRole('group', { name: `Veículo do pedido ${numero}` });

/** Abre a tela e espera os cartões (e, para o papel de administração, o papel chegar: as setas só existem com ele). */
async function abrir(inicial?: string) {
  montar(inicial);
  if (servidor.papel === 'adm') await screen.findAllByRole('button', { name: /^Avançar para/ }).catch(() => undefined);
  else await waitFor(() => expect(fetchFalso.mock.calls.some(([u]) => String(u).includes('/api/regramais/entrada'))).toBe(true));
}

function arrastar(cartao: HTMLElement, destino: HTMLElement, id: string) {
  const dataTransfer = { setData: vi.fn(), getData: () => id, effectAllowed: '', dropEffect: '' };
  fireEvent.dragStart(cartao, { dataTransfer });
  fireEvent.dragOver(destino, { dataTransfer });
  fireEvent.drop(destino, { dataTransfer });
}

beforeEach(() => {
  servidor.pedidos = [];
  servidor.veiculos = [];
  servidor.entregadores = [];
  servidor.papel = 'adm';
  servidor.chamadas = [];
  servidor.falhas = new Map();
  servidor.listaFalha = false;
  servidor.segurarSalvar = null;
  servidor.segurando = false;
  estado.token = 'token-da-sessao';
  fetchFalso.mockClear();
  vi.stubGlobal('fetch', fetchFalso);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const pedidoNa = (situacao: SituacaoDaEntrega, extra: Partial<NovoPedido> = {}) => criar('Ana', { situacaoDaEntrega: situacao, ...extra });

// ================= adm/entregas.test.tsx: o quadro =================

describe('Entregas: o quadro', () => {
  it('mostra as 5 colunas com a contagem; o cartão tem nº, cliente, total e selo do pagamento; sem título repetido nem <select>', async () => {
    pedidoNa('A preparar', { situacaoDoPagamento: 'Comprovante enviado' });
    await abrir();
    await screen.findByRole('link', { name: '#5400' });
    for (const nome of SITUACOES_DA_ENTREGA) expect(coluna(nome)).toBeInTheDocument();
    const aPreparar = dentroDe('A preparar');
    expect(aPreparar.getByText('1')).toBeInTheDocument();
    expect(dentroDe('Entregue').getByText('0')).toBeInTheDocument();
    expect(aPreparar.getByText('Ana Souza')).toBeInTheDocument();
    expect(aPreparar.getByText(/164,40/)).toBeInTheDocument();
    expect(aPreparar.getByText('Comprovante enviado')).toBeInTheDocument();
    expect(aPreparar.queryByRole('button', { name: /^Voltar para/ })).not.toBeInTheDocument();
    expect(aPreparar.getByRole('link', { name: '#5400' })).toHaveAttribute('href', '/encomendas/pedidos/p-1');
    // a página não centraliza e o título mora no cabeçalho do Regra+
    const pagina = document.querySelector('.max-w-7xl')!;
    expect(pagina).toHaveClass('px-4', 'md:px-8');
    expect(pagina).not.toHaveClass('mx-auto');
    expect(screen.queryByRole('heading', { level: 1 })).toBeNull();
    expect(document.querySelector('select')).toBeNull();
  });

  it('"Entregadores" abre Configurações do Encomendas em outra aba; "Veículos" abre o cadastro', async () => {
    pedidoNa('A preparar');
    await abrir();
    await screen.findByRole('link', { name: '#5400' });
    const link = screen.getByRole('link', { name: 'Entregadores' });
    expect(link).toHaveAttribute('href', 'https://menu.festasalva.com.br/adm/configuracoes');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    clicar(botao('Veículos'));
    expect(await screen.findByRole('dialog', { name: 'Veículos' })).toBeInTheDocument();
  });

  it('o cartão abre o pedido no detalhe', async () => {
    const p = pedidoNa('A preparar');
    await abrir();
    clicar(await screen.findByRole('link', { name: '#5400' }));
    expect(await screen.findByText('DETALHE')).toBeInTheDocument();
    expect(screen.getByTestId('local')).toHaveTextContent(`/encomendas/pedidos/${p.id}`);
  });

  it('"Avançar" grava a situação da entrega e não mexe no pagamento; "Voltar" desfaz', async () => {
    const p = pedidoNa('A preparar');
    await abrir();
    await screen.findByRole('link', { name: '#5400' });

    clicar(dentroDe('A preparar').getByRole('button', { name: 'Avançar para em preparação' }));
    expect(await dentroDe('Em preparação').findByRole('link', { name: '#5400' })).toBeInTheDocument();
    expect(guardado(p).situacaoDaEntrega).toBe('Em preparação');
    expect(guardado(p).situacaoDoPagamento).toBe('Confirmado');

    clicar(dentroDe('Em preparação').getByRole('button', { name: 'Voltar para a preparar' }));
    expect(await dentroDe('A preparar').findByRole('link', { name: '#5400' })).toBeInTheDocument();
    expect(guardado(p).situacaoDaEntrega).toBe('A preparar');
    expect(guardado(p).situacaoDoPagamento).toBe('Confirmado');
  });

  it('antes do pagamento confirmado, o pedido não sai de "A preparar": a seta e o arrastar recusam com aviso curto e nada é gravado', async () => {
    const p = pedidoNa('A preparar', { situacaoDoPagamento: 'Comprovante enviado' });
    await abrir();
    await screen.findByRole('link', { name: '#5400' });

    clicar(dentroDe('A preparar').getByRole('button', { name: 'Avançar para em preparação' }));
    expect(await screen.findByText('Aguardando confirmação do pagamento.')).toBeInTheDocument();
    expect(dentroDe('A preparar').getByRole('link', { name: '#5400' })).toBeInTheDocument();

    arrastar(await cartaoDe('#5400'), coluna('Pronto'), p.id);
    await new Promise((r) => setTimeout(r, 50));
    expect(chamadasDe('salvar')).toHaveLength(0);
    expect(guardado(p).situacaoDaEntrega).toBe('A preparar');
    expect(screen.queryByRole('dialog', { name: 'Qual veículo leva?' })).not.toBeInTheDocument();
  });

  it('enquanto um movimento está sendo salvo, arrastar e soltar são ignorados', async () => {
    const p = pedidoNa('A preparar');
    servidor.segurarSalvar = { liberar: () => undefined };
    await abrir();
    await screen.findByRole('link', { name: '#5400' });

    clicar(dentroDe('A preparar').getByRole('button', { name: 'Avançar para em preparação' }));
    await waitFor(() => expect(servidor.segurando).toBe(true));

    arrastar(await cartaoDe('#5400'), coluna('Pronto'), p.id);
    await new Promise((r) => setTimeout(r, 50)); // dá tempo de um segundo movimento chegar a salvar, se não fosse ignorado
    expect(chamadasDe('salvar')).toHaveLength(1);

    servidor.segurarSalvar.liberar();
    expect(await dentroDe('Em preparação').findByRole('link', { name: '#5400' })).toBeInTheDocument();
  });

  it('arrastar para "Em transporte" também pergunta o veículo e grava o escolhido', async () => {
    const p = pedidoNa('A preparar');
    servidor.veiculos = [FIORINO];
    await abrir();
    arrastar(await cartaoDe('#5400'), coluna('Em transporte'), p.id);
    clicar(within(await screen.findByRole('dialog', { name: 'Qual veículo leva?' })).getByRole('button', { name: /Fiorino/ }));
    await dentroDe('Em transporte').findByRole('link', { name: '#5400' });
    expect(guardado(p).situacaoDaEntrega).toBe('Em transporte');
    expect(guardado(p).veiculoId).toBe('v1');
  });

  it('na última coluna não há "Avançar"', async () => {
    pedidoNa('Entregue');
    await abrir();
    await screen.findByRole('link', { name: '#5400' });
    const entregue = dentroDe('Entregue');
    expect(entregue.queryByRole('button', { name: /^Avançar para/ })).not.toBeInTheDocument();
    expect(entregue.getByRole('button', { name: 'Voltar para em transporte' })).toBeInTheDocument();
  });

  it('o cartão nunca é mais largo que a coluna: colunas fluidas, valor inteiro numa linha e selo numa linha; sem WhatsApp no cartão', async () => {
    pedidoNa('A preparar', { situacaoDoPagamento: 'Comprovante enviado', total: 880.3, subtotal: 880.3 });
    await abrir();
    await screen.findByRole('link', { name: '#5400' });
    const aPreparar = coluna('A preparar');
    for (const nome of SITUACOES_DA_ENTREGA) expect(coluna(nome).className).toMatch(/(^|\s)min-w-0(\s|$)/);
    // as colunas dividem o espaço (no mínimo 200 px cada)
    expect(aPreparar.parentElement!.className).toContain('md:grid-cols-[repeat(5,minmax(200px,1fr))]');
    const cartao = (await cartaoDe('#5400'))!;
    expect(cartao.className).toMatch(/(^|\s)w-full(\s|$)/);
    expect(cartao.className).toMatch(/(^|\s)min-w-0(\s|$)/);
    const valor = within(cartao).getByText(/880,30/);
    expect(valor.textContent!.replace(/\s/g, ' ')).toBe('R$ 880,30');
    expect(valor.className).toMatch(/whitespace-nowrap/);
    expect(within(cartao).getByText('Comprovante enviado').className).toMatch(/whitespace-nowrap/);
    // o quadro rola para o lado dentro do próprio contêiner, com barra fina
    expect(aPreparar.closest('[data-quadro]')!.className).toMatch(/overflow-x-auto/);
    expect(aPreparar.closest('[data-quadro]')!.className).toContain('[scrollbar-width:thin]');
    expect(within(cartao).queryByRole('link', { name: /WhatsApp|Entrar em contato/ })).not.toBeInTheDocument();
  });

  it('no celular, uma coluna por vez: pílulas com a contagem e setas trocam a coluna (as outras ficam só no computador)', async () => {
    pedidoNa('A preparar');
    await abrir();
    await screen.findByRole('link', { name: '#5400' });
    const pilulas = screen.getByRole('group', { name: 'Colunas' });
    expect(within(pilulas).getAllByRole('button').map((b) => b.textContent)).toEqual(SITUACOES_DA_ENTREGA.map((s) => `${emFrase(s)}${s === 'A preparar' ? 1 : 0}`));
    const visivel = (nome: string) => !coluna(nome).classList.contains('hidden');
    expect(within(pilulas).getByRole('button', { name: /A preparar/ })).toHaveAttribute('aria-pressed', 'true');
    expect(visivel('A preparar')).toBe(true);
    expect(visivel('Pronto')).toBe(false);
    for (const nome of SITUACOES_DA_ENTREGA) expect(coluna(nome).className).toMatch(/md:flex/);
    expect(botao('Coluna anterior')).toBeDisabled();

    clicar(botao('Próxima coluna'));
    expect(visivel('Em preparação')).toBe(true);
    expect(visivel('A preparar')).toBe(false);
    clicar(within(pilulas).getByRole('button', { name: /Entregue/ }));
    expect(visivel('Entregue')).toBe(true);
    expect(botao('Próxima coluna')).toBeDisabled();
  });

  it('as pílulas rolam só de lado (scrollTo no contêiner) quando a coluna visível muda; outras ações não rolam nem a página', async () => {
    pedidoNa('A preparar');
    const scrollTo = vi.fn();
    const scrollIntoView = vi.fn();
    Object.defineProperty(HTMLElement.prototype, 'scrollTo', { configurable: true, value: scrollTo });
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', { configurable: true, value: scrollIntoView });
    try {
      await abrir();
      await screen.findByRole('link', { name: '#5400' });
      const antes = scrollTo.mock.calls.length;
      clicar(botao('Próxima coluna'));
      expect(scrollTo).toHaveBeenCalledTimes(antes + 1);
      expect(scrollTo.mock.instances[antes]).toBe(screen.getByRole('group', { name: 'Colunas' }));
      // mover um pedido (novas renderizações com a mesma coluna visível) não rola nada
      clicar(botao('Coluna anterior'));
      const depois = scrollTo.mock.calls.length;
      clicar(dentroDe('A preparar').getByRole('button', { name: 'Avançar para em preparação' }));
      await dentroDe('Em preparação').findByRole('link', { name: '#5400' });
      expect(scrollTo).toHaveBeenCalledTimes(depois);
      expect(scrollIntoView).not.toHaveBeenCalled();
    } finally {
      delete (HTMLElement.prototype as unknown as Record<string, unknown>).scrollTo;
      delete (HTMLElement.prototype as unknown as Record<string, unknown>).scrollIntoView;
    }
  });

  it('pedido na lixeira ou cancelado não aparece no quadro', async () => {
    const naLixeira = pedidoNa('A preparar');
    mudarNoServidor(naLixeira, { excluidoEm: '2026-10-05T12:00:00.000Z' });
    const cancelado = pedidoNa('A preparar');
    mudarNoServidor(cancelado, { cancelamento: { em: '2026-10-05T12:00:00.000Z' } });
    await abrir();
    await waitFor(() => expect(dentroDe('A preparar').getByText('0')).toBeInTheDocument());
    expect(screen.queryByRole('link', { name: '#5400' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: '#5401' })).not.toBeInTheDocument();
  });

  it('se a lista não carrega, avisa em vez de mostrar as colunas vazias', async () => {
    pedidoNa('A preparar');
    servidor.listaFalha = true;
    await abrir();
    expect(await screen.findByText('Não foi possível carregar os pedidos.')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: /A preparar/ })).not.toBeInTheDocument();
  });
});

// ================= adm/entregas-retirada.test.tsx =================

describe('Entregas: retirada e entrega no quadro', () => {
  /** Uma retirada (#5400) e uma entrega (#5401), as duas prontas e pagas. */
  function prepararAsDuas() {
    const retirada = criar('Ana', { situacaoDaEntrega: 'Pronto', entrega: { tipo: 'retirada' }, endereco: undefined });
    const entrega = criar('Bruno', { situacaoDaEntrega: 'Pronto' });
    return { retirada, entrega };
  }

  it('cada cartão tem a etiqueta da modalidade; a retirada não tem "Atribuir entrega" nem veículo, a entrega continua com os dois', async () => {
    prepararAsDuas();
    servidor.veiculos = [FIORINO];
    await abrir();
    const cartaoDaRetirada = await cartaoDe('#5400');
    const cartaoDaEntrega = await cartaoDe('#5401');
    const daRetirada = within(cartaoDaRetirada);
    const daEntrega = within(cartaoDaEntrega);

    // uma etiqueta só por cartão, com o nome escrito (nunca só a cor) e cores distintas
    const etiquetas = (c: HTMLElement) => [...c.querySelectorAll<HTMLElement>('[data-modalidade]')];
    expect(etiquetas(cartaoDaRetirada).map((e) => [e.dataset.modalidade, e.textContent])).toEqual([['retirada', 'Retirada']]);
    expect(etiquetas(cartaoDaEntrega).map((e) => [e.dataset.modalidade, e.textContent])).toEqual([['entrega', 'Entrega']]);
    expect(etiquetas(cartaoDaRetirada)[0].className).not.toBe(etiquetas(cartaoDaEntrega)[0].className);

    expect(daRetirada.queryByRole('button', { name: 'Quem leva o pedido #5400' })).toBeNull();
    expect(daRetirada.queryByText('Atribuir entrega')).toBeNull();
    expect(daRetirada.queryByRole('group', { name: 'Veículo do pedido #5400' })).toBeNull();
    expect(daEntrega.getByRole('button', { name: 'Quem leva o pedido #5401' })).toHaveTextContent('Atribuir entrega');
    expect(daEntrega.getByRole('group', { name: 'Veículo do pedido #5401' })).toBeInTheDocument();
  });

  it('a retirada avança para "Pronto para retirada" sem perguntar o veículo (guarda "Em transporte") e depois para Entregue', async () => {
    const { retirada, entrega } = prepararAsDuas();
    await abrir();
    const daEntrega = within(await cartaoDe('#5401'));
    // a entrega continua como sempre: a seta diz "Em transporte"
    expect(daEntrega.getByRole('button', { name: 'Avançar para em transporte' })).toBeInTheDocument();

    clicar(within(await cartaoDe('#5400')).getByRole('button', { name: `Avançar para ${PRONTO_PARA_RETIRADA.toLocaleLowerCase('pt-BR')}` }));
    const naColuna = within(((await dentroDe('Em transporte').findByRole('link', { name: '#5400' })).closest('li')) as HTMLElement);
    expect(screen.queryByRole('dialog', { name: 'Qual veículo leva?' })).toBeNull();
    expect(naColuna.getByText(PRONTO_PARA_RETIRADA)).toBeInTheDocument();
    expect(naColuna.getByRole('button', { name: 'Voltar para pronto' })).toBeInTheDocument();
    expect(guardado(retirada).situacaoDaEntrega).toBe('Em transporte');
    expect(guardado(retirada)).not.toHaveProperty('veiculoId');
    expect(guardado(retirada)).not.toHaveProperty('atribuicao');

    clicar(naColuna.getByRole('button', { name: 'Avançar para entregue' }));
    await dentroDe('Entregue').findByRole('link', { name: '#5400' });
    expect(guardado(retirada).situacaoDaEntrega).toBe('Entregue');

    // a entrega continua perguntando o veículo ao ir para Em transporte
    clicar(within(await cartaoDe('#5401')).getByRole('button', { name: 'Avançar para em transporte' }));
    expect(await screen.findByRole('dialog', { name: 'Qual veículo leva?' })).toBeInTheDocument();
    expect(guardado(entrega).situacaoDaEntrega).toBe('Pronto');
  });
});

// ================= adm/veiculos.test.tsx =================

describe('Entregas: Veículos dentro da tela', () => {
  it('o botão Veículos abre o cadastro; cadastra, edita e remove com confirmação (placa em maiúsculas, WhatsApp com máscara)', async () => {
    pedidoNa('Pronto');
    await abrir();
    await screen.findByRole('link', { name: '#5400' });
    clicar(botao('Veículos'));
    const painel = await screen.findByRole('dialog', { name: 'Veículos' });
    expect(within(painel).getByText('Nenhum veículo cadastrado.')).toBeInTheDocument();

    clicar(within(painel).getByRole('button', { name: 'Novo veículo' }));
    const janela = await screen.findByRole('dialog', { name: 'Novo veículo' });
    clicar(within(janela).getByRole('button', { name: 'Salvar' }));
    expect(within(janela).getByText('Informe o nome ou modelo.')).toBeInTheDocument();
    expect(within(janela).getByText('Escolha moto ou carro.')).toBeInTheDocument();
    fireEvent.change(within(janela).getByLabelText('Nome ou modelo'), { target: { value: 'Fiorino branca' } });
    expect(opcoesDoFiltro('Tipo', janela)).toEqual(['Escolha moto ou carro', 'Moto', 'Carro']);
    escolher('Tipo', 'Carro', janela);
    fireEvent.change(within(janela).getByLabelText('Placa'), { target: { value: 'abc1d23' } });
    expect(within(janela).getByLabelText('Placa')).toHaveValue('ABC1D23');
    fireEvent.change(within(janela).getByLabelText('Motorista'), { target: { value: 'João' } });
    fireEvent.change(within(janela).getByLabelText('WhatsApp do motorista'), { target: { value: '11912345678' } });
    expect(within(janela).getByLabelText('WhatsApp do motorista')).toHaveValue('(11) 91234-5678');
    clicar(within(janela).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Novo veículo' })).not.toBeInTheDocument());
    expect(await within(screen.getByRole('dialog', { name: 'Veículos' })).findByText('Fiorino branca')).toBeInTheDocument();
    expect(servidor.veiculos).toMatchObject([{ nome: 'Fiorino branca', tipo: 'carro', placa: 'ABC1D23', motorista: 'João', whatsappMotorista: '(11) 91234-5678' }]);

    clicar(botao('Editar Fiorino branca'));
    const edicao = await screen.findByRole('dialog', { name: 'Editar veículo' });
    expect(within(edicao).getByLabelText('Motorista')).toHaveValue('João');
    fireEvent.change(within(edicao).getByLabelText('Motorista'), { target: { value: 'Pedro' } });
    clicar(within(edicao).getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByText(/Pedro/)).toBeInTheDocument();
    expect(servidor.veiculos).toHaveLength(1);
    expect(servidor.veiculos[0].motorista).toBe('Pedro');

    clicar(botao('Excluir Fiorino branca'));
    const confirmar = await screen.findByRole('dialog', { name: 'Excluir Fiorino branca?' });
    expect(within(confirmar).getByText('Os pedidos que já usaram este veículo continuam como estão.')).toBeInTheDocument();
    clicar(within(confirmar).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Excluir Fiorino branca?' })).not.toBeInTheDocument());
    expect(servidor.veiculos).toHaveLength(1);
    clicar(botao('Excluir Fiorino branca'));
    clicar(within(await screen.findByRole('dialog', { name: 'Excluir Fiorino branca?' })).getByRole('button', { name: 'Excluir' }));
    await waitFor(() => expect(screen.queryByText('Fiorino branca')).not.toBeInTheDocument());
    expect(servidor.veiculos).toEqual([]);
    // fechar o cadastro volta ao quadro
    fireEvent.keyDown(screen.getByRole('dialog', { name: 'Veículos' }), { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Veículos' })).not.toBeInTheDocument());
    expect(screen.getByRole('region', { name: 'A preparar' })).toBeInTheDocument();
  });

  it('o endereço ?veiculos=1 abre o cadastro; fechar tira o parâmetro', async () => {
    pedidoNa('Pronto');
    servidor.veiculos = [FIORINO];
    await abrir('/encomendas/entregas?veiculos=1');
    expect(await screen.findByRole('dialog', { name: 'Veículos' })).toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole('dialog', { name: 'Veículos' }), { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Veículos' })).not.toBeInTheDocument());
    expect(screen.getByTestId('local')).toHaveTextContent('/encomendas/entregas');
    expect(screen.getByTestId('local')).not.toHaveTextContent('veiculos');
  });

  it('o veículo sem tipo aparece como "Tipo pendente" e editar exige escolher Moto ou carro (nada é adivinhado)', async () => {
    servidor.veiculos = [FIORINO];
    await abrir('/encomendas/entregas?veiculos=1');
    const painel = await screen.findByRole('dialog', { name: 'Veículos' });
    const cartao = (await within(painel).findByText('Fiorino')).closest('li') as HTMLElement;
    expect(within(cartao).getByText('Tipo pendente')).toBeInTheDocument();
    clicar(within(cartao).getByRole('button', { name: 'Editar Fiorino' }));
    const edicao = await screen.findByRole('dialog', { name: 'Editar veículo' });
    expect(textoDoTipo(edicao)).toBe('Escolha moto ou carro');
    clicar(within(edicao).getByRole('button', { name: 'Salvar' }));
    expect(within(edicao).getByText('Escolha moto ou carro.')).toBeInTheDocument();
    expect(servidor.veiculos[0].tipo).toBeUndefined();
    escolher('Tipo', 'Carro', edicao);
    clicar(within(edicao).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Editar veículo' })).not.toBeInTheDocument());
    expect(servidor.veiculos[0].tipo).toBe('carro');
    await waitFor(() => expect(within(cartao).queryByText('Tipo pendente')).toBeNull());
    expect(within(cartao).getByText('Carro')).toBeInTheDocument();
  });

  it('no quadro, "Avançar" para em transporte pergunta o veículo; cancelar não move', async () => {
    const p = pedidoNa('Pronto');
    servidor.veiculos = [FIORINO];
    await abrir();
    await screen.findByRole('link', { name: '#5400' });

    clicar(dentroDe('Pronto').getByRole('button', { name: 'Avançar para em transporte' }));
    let janela = await screen.findByRole('dialog', { name: 'Qual veículo leva?' });
    expect(within(janela).getByRole('button', { name: /Sem veículo/ })).toBeInTheDocument();
    clicar(within(janela).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(dentroDe('Pronto').getByRole('link', { name: '#5400' })).toBeInTheDocument();
    expect(guardado(p).situacaoDaEntrega).toBe('Pronto');

    clicar(dentroDe('Pronto').getByRole('button', { name: 'Avançar para em transporte' }));
    janela = await screen.findByRole('dialog', { name: 'Qual veículo leva?' });
    clicar(within(janela).getByRole('button', { name: /Fiorino/ }));
    const cartao = ((await dentroDe('Em transporte').findByRole('link', { name: '#5400' })).closest('li')) as HTMLElement;
    await waitFor(() => expect(within(cartao).getByRole('group', { name: 'Veículo do pedido #5400' })).toHaveTextContent('Fiorino · ABC1D23'));
    expect(guardado(p).situacaoDaEntrega).toBe('Em transporte');
    expect(guardado(p).veiculoId).toBe('v1');
    expect(guardado(p).situacaoDoPagamento).toBe('Confirmado');
  });

  it('"Sem veículo" move sem veículo; veículo removido aparece como "Veículo excluído"', async () => {
    pedidoNa('Em transporte', { veiculoId: 'v-apagado' });
    const outro = pedidoNa('Pronto');
    await abrir();
    const cartao = ((await dentroDe('Em transporte').findByRole('link', { name: '#5400' })).closest('li')) as HTMLElement;
    await waitFor(() => expect(within(cartao).getByRole('group', { name: 'Veículo do pedido #5400' })).toHaveTextContent('Veículo excluído'));

    clicar(dentroDe('Pronto').getByRole('button', { name: 'Avançar para em transporte' }));
    const janela = await screen.findByRole('dialog', { name: 'Qual veículo leva?' });
    expect(within(janela).getByText(/Nenhum veículo cadastrado/)).toBeInTheDocument();
    expect(within(janela).getByRole('link', { name: 'Entregas › Veículos' })).toHaveAttribute('href', '/encomendas/entregas?veiculos=1');
    clicar(within(janela).getByRole('button', { name: /Sem veículo/ }));
    await dentroDe('Em transporte').findByRole('link', { name: '#5401' });
    expect(guardado(outro).situacaoDaEntrega).toBe('Em transporte');
    expect(guardado(outro)).not.toHaveProperty('veiculoId');
  });

  it('em cada cartão escolhe ou troca o veículo em qualquer situação; grava só o veículo', async () => {
    const p = pedidoNa('A preparar');
    servidor.veiculos = [FIORINO, MOTO];
    await abrir();
    await screen.findByRole('link', { name: '#5400' });
    const seletor = () => veiculoDoCartao('A preparar', '#5400');
    // sem veículo: "Sem veículo", apagado
    await waitFor(() => expect(seletor()).toHaveTextContent('Sem veículo'));
    expect(seletor()).toHaveAttribute('data-apagado', 'sim');
    expect(opcoesDoFiltro('Veículo do pedido #5400', coluna('A preparar'))).toEqual(['Sem veículo', 'Fiorino · ABC1D23', 'Moto · XYZ9A87']);

    escolher('Veículo do pedido #5400', 'Fiorino · ABC1D23', coluna('A preparar'));
    await waitFor(() => expect(guardado(p).veiculoId).toBe('v1'));
    await waitFor(() => expect(seletor()).toHaveTextContent('Fiorino · ABC1D23'));
    expect(seletor()).not.toHaveAttribute('data-apagado');
    // só o veículo mudou: a situação e o resto do pedido ficam iguais
    expect(guardado(p)).toEqual({ ...p, veiculoId: 'v1' });

    escolher('Veículo do pedido #5400', 'Moto · XYZ9A87', coluna('A preparar'));
    await waitFor(() => expect(guardado(p).veiculoId).toBe('v2'));
    escolher('Veículo do pedido #5400', 'Sem veículo', coluna('A preparar'));
    await waitFor(() => expect(guardado(p)).not.toHaveProperty('veiculoId'));
    expect(guardado(p)).toEqual(p);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('o pedido que já tem veículo vai para "Em transporte" sem perguntar; a troca também vale lá e na entregue', async () => {
    const p = pedidoNa('Pronto', { veiculoId: 'v1' });
    servidor.veiculos = [FIORINO, MOTO];
    await abrir();
    await screen.findByRole('link', { name: '#5400' });
    await waitFor(() => expect(veiculoDoCartao('Pronto', '#5400')).toHaveTextContent('Fiorino · ABC1D23'));

    clicar(dentroDe('Pronto').getByRole('button', { name: 'Avançar para em transporte' }));
    await dentroDe('Em transporte').findByRole('link', { name: '#5400' });
    expect(screen.queryByRole('dialog', { name: 'Qual veículo leva?' })).not.toBeInTheDocument();
    expect(guardado(p)).toMatchObject({ situacaoDaEntrega: 'Em transporte', veiculoId: 'v1' });

    escolher('Veículo do pedido #5400', 'Moto · XYZ9A87', coluna('Em transporte'));
    await waitFor(() => expect(guardado(p).veiculoId).toBe('v2'));

    clicar(dentroDe('Em transporte').getByRole('button', { name: 'Avançar para entregue' }));
    await dentroDe('Entregue').findByRole('link', { name: '#5400' });
    escolher('Veículo do pedido #5400', 'Fiorino · ABC1D23', coluna('Entregue'));
    await waitFor(() => expect(guardado(p)).toMatchObject({ situacaoDaEntrega: 'Entregue', veiculoId: 'v1' }));
  });

  it('veículo removido aparece como "Veículo excluído" (apagado) e "Em transporte" pergunta de novo', async () => {
    const p = pedidoNa('Pronto', { veiculoId: 'v-apagado' });
    servidor.veiculos = [FIORINO];
    await abrir();
    await screen.findByRole('link', { name: '#5400' });
    await waitFor(() => expect(veiculoDoCartao('Pronto', '#5400')).toHaveTextContent('Veículo excluído'));
    expect(veiculoDoCartao('Pronto', '#5400')).toHaveAttribute('data-apagado', 'sim');

    clicar(dentroDe('Pronto').getByRole('button', { name: 'Avançar para em transporte' }));
    clicar(within(await screen.findByRole('dialog', { name: 'Qual veículo leva?' })).getByRole('button', { name: /Fiorino/ }));
    await dentroDe('Em transporte').findByRole('link', { name: '#5400' });
    expect(guardado(p)).toMatchObject({ situacaoDaEntrega: 'Em transporte', veiculoId: 'v1' });
  });
});

// ================= o que é próprio do Regra+ =================

describe('Entregas: papel, regras do servidor e quem leva', () => {
  it('leitura não vê ações: sem arrastar, sem setas, sem seletor de veículo, sem "quem leva", sem editar veículos; vê tudo', async () => {
    servidor.papel = 'leitura';
    servidor.veiculos = [FIORINO];
    pedidoNa('Em transporte', { veiculoId: 'v1' });
    pedidoNa('A preparar', { entrega: { tipo: 'retirada' } });
    await abrir();
    const cartao = await cartaoDe('#5400');
    await waitFor(() => expect(within(cartao).getByText('Fiorino · ABC1D23')).toBeInTheDocument());
    // dá tempo de o papel chegar: com ele de administração os controles apareceriam
    await new Promise((r) => setTimeout(r, 100));
    expect(screen.queryByRole('button', { name: /^(Avançar|Voltar) para/ })).toBeNull();
    expect(screen.queryByRole('group', { name: /^Veículo do pedido/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Quem leva o pedido/ })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Entregadores' })).toBeNull();
    expect(cartao).toHaveAttribute('draggable', 'false');
    expect(await cartaoDe('#5401')).toHaveAttribute('draggable', 'false');
    // arrastar não grava
    arrastar(cartao, coluna('Entregue'), 'p-1');
    await new Promise((r) => setTimeout(r, 50));
    expect(chamadasDe('salvar')).toHaveLength(0);
    // vê os pedidos e o cadastro dos veículos, sem editar
    expect(within(coluna('Em transporte')).getByRole('link', { name: '#5400' })).toBeInTheDocument();
    clicar(botao('Veículos'));
    const painel = await screen.findByRole('dialog', { name: 'Veículos' });
    expect(await within(painel).findByText('Fiorino')).toBeInTheDocument();
    expect(within(painel).queryByRole('button', { name: 'Novo veículo' })).toBeNull();
    expect(within(painel).queryByRole('button', { name: /^Editar/ })).toBeNull();
    expect(within(painel).queryByRole('button', { name: /^Excluir/ })).toBeNull();
  });

  it('antes de mudar a entrega lê o pedido do servidor e grava o que veio dele (não a cópia velha da tela)', async () => {
    const p = pedidoNa('A preparar');
    await abrir();
    await screen.findByRole('link', { name: '#5400' });
    // outra pessoa mexeu no pedido enquanto a tela estava aberta
    mudarNoServidor(p, { observacoes: 'Sem cebola', veiculoId: 'v1' });
    servidor.veiculos = [FIORINO];
    clicar(dentroDe('A preparar').getByRole('button', { name: 'Avançar para em preparação' }));
    await dentroDe('Em preparação').findByRole('link', { name: '#5400' });
    const ordem = servidor.chamadas.map((c) => `${c.grupo}.${c.metodo}`).filter((c) => c.startsWith('pedidos.') && c !== 'pedidos.listar');
    expect(ordem).toEqual(['pedidos.obter', 'pedidos.salvar']);
    expect(guardado(p)).toMatchObject({ situacaoDaEntrega: 'Em preparação', observacoes: 'Sem cebola', veiculoId: 'v1' });
  });

  it('a recusa do servidor mostra o texto dele; falha de rede ou 5xx mostram "Não foi possível salvar."', async () => {
    const p = pedidoNa('A preparar');
    await abrir();
    await screen.findByRole('link', { name: '#5400' });
    servidor.falhas.set('pedidos.salvar', { status: 409, mensagem: 'Outra pessoa mudou este pedido. Recarregue.' });
    clicar(dentroDe('A preparar').getByRole('button', { name: 'Avançar para em preparação' }));
    expect(await screen.findByText('Outra pessoa mudou este pedido. Recarregue.')).toBeInTheDocument();
    expect(guardado(p).situacaoDaEntrega).toBe('A preparar');

    servidor.falhas.set('pedidos.salvar', { status: 500, mensagem: 'Erro interno do servidor.' });
    clicar(dentroDe('A preparar').getByRole('button', { name: 'Avançar para em preparação' }));
    expect(await screen.findByText('Não foi possível salvar.')).toBeInTheDocument();
    expect(screen.queryByText('Erro interno do servidor.')).toBeNull();
  });

  it('o botão "Quem leva" do cartão abre a janela de atribuição do pedido', async () => {
    pedidoNa('Pronto');
    await abrir();
    clicar(await screen.findByRole('button', { name: 'Quem leva o pedido #5400' }));
    const janela = await screen.findByRole('dialog', { name: 'Quem leva a entrega?' });
    expect(within(janela).getByText('#5400', { exact: false })).toBeInTheDocument();
  });
});

/** O que o botão do campo "Tipo" mostra. */
const textoDoTipo = (dentro: HTMLElement) => botaoDoFiltro('Tipo', dentro).textContent;
