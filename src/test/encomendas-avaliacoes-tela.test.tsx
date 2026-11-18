// As avaliações das Encomendas dentro do Regra+ (/encomendas/avaliacoes): os casos de adm/avaliacoes.test.tsx (a página
// Pedidos › Avaliações), com um servidor de mentira no lugar do repositório. Ficou de fora o caso de Configurações ›
// Informações da loja › Avaliações (a chave que liga e desliga), que é de outra tela.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { AvaliacaoNoAdm } from '@/encomendas/dominio/avaliacoes';
import { MAXIMO_DA_RESPOSTA } from '@/encomendas/dominio/avaliacoes';

vi.setConfig({ testTimeout: 20_000 });

const estado = vi.hoisted(() => ({ token: 'token-da-sessao' as string | null }));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: { auth: { getSession: async () => ({ data: { session: estado.token ? { access_token: estado.token } : null } }) } },
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

const { default: AvaliacoesPage } = await import('@/pages/encomendas/AvaliacoesPage');

const servidor = {
  avaliacoes: [] as AvaliacaoNoAdm[],
  papel: 'adm' as 'adm' | 'leitura',
  chamadas: [] as { grupo: string; metodo: string; args: unknown[] }[],
  falhas: new Map<string, { status: number; mensagem: string }>(),
  listaFalha: false,
};

const json = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status });
const erro = (mensagem: string, status = 400) => json({ erro: mensagem }, status);
const chamadasDe = (metodo: string) => servidor.chamadas.filter((c) => c.metodo === metodo);

function nova(numero: number, cliente: string, nota: number, extra: Partial<AvaliacaoNoAdm['avaliacao']> = {}): AvaliacaoNoAdm {
  return { pedidoId: `p-${numero}`, numero, cliente, avaliacao: { nota, em: '2026-11-12T15:00:00.000Z', ...extra } };
}

async function repositorio(grupo: string, metodo: string, args: unknown[]): Promise<Response> {
  servidor.chamadas.push({ grupo, metodo, args });
  const falha = servidor.falhas.get(`${grupo}.${metodo}`);
  if (falha) return erro(falha.mensagem, falha.status);
  const resposta = (resultado: unknown) => json(resultado === undefined ? { vazio: true, versao: 1 } : { resultado, versao: 1 });
  if (grupo !== 'avaliacoes') return erro(`Método desconhecido: ${grupo}.${metodo}`, 404);
  if (metodo === 'listar') return servidor.listaFalha ? erro('Sem conexão.', 500) : resposta(servidor.avaliacoes);
  if (metodo === 'responder') {
    const [id, texto] = args as [string, string];
    servidor.avaliacoes = servidor.avaliacoes.map((a) => (a.pedidoId === id ? { ...a, avaliacao: { ...a.avaliacao, resposta: { texto, em: '2026-11-13T10:00:00.000Z' } } } : a));
    return resposta(undefined);
  }
  if (metodo === 'esconder') {
    const [id, esconder] = args as [string, boolean];
    servidor.avaliacoes = servidor.avaliacoes.map((a) => (a.pedidoId === id ? { ...a, avaliacao: { ...a.avaliacao, escondida: esconder || undefined } } : a));
    return resposta(undefined);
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

function montar() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/encomendas/avaliacoes']}>
        <Routes>
          <Route path="/encomendas/avaliacoes" element={<AvaliacoesPage />} />
          <Route path="/encomendas/pedidos/:id" element={<p>DETALHE</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const cartaoDoPedido = (numero: string) => screen.findByRole('article', { name: new RegExp(`Avaliação do pedido ${numero}`) });
const botaoDe = (dentro: HTMLElement, nome: string) => within(dentro).getByRole('button', { name: nome });

beforeEach(() => {
  servidor.avaliacoes = [];
  servidor.papel = 'adm';
  servidor.chamadas = [];
  servidor.falhas = new Map();
  servidor.listaFalha = false;
  estado.token = 'token-da-sessao';
  fetchFalso.mockClear();
  vi.stubGlobal('fetch', fetchFalso);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Pedidos › Avaliações (12/11/2026)', () => {
  it('mostra o pedido (com link), o nome completo, as estrelas e o comentário; a página não centraliza e não tem h1', async () => {
    servidor.avaliacoes = [nova(5400, 'Ana Souza', 2, { comentario: 'Chegou frio.' })];
    montar();
    const cartao = await cartaoDoPedido('#5400');
    expect(within(cartao).getByRole('link', { name: '#5400' })).toHaveAttribute('href', '/encomendas/pedidos/p-5400');
    expect(within(cartao).getByText('Ana Souza')).toBeInTheDocument();
    expect(within(cartao).getByRole('img', { name: '2 de 5 estrelas' })).toBeInTheDocument();
    expect(within(cartao).getByText('Chegou frio.')).toBeInTheDocument();
    const pagina = document.querySelector('.max-w-7xl')!;
    expect(pagina).toHaveClass('px-4', 'md:px-8');
    expect(pagina).not.toHaveClass('mx-auto');
    expect(screen.queryByRole('heading', { level: 1 })).toBeNull();
  });

  it('o cabeçalho mostra a média da loja (com a nota inicial) e quantas avaliações estão visíveis', async () => {
    servidor.avaliacoes = [nova(5400, 'Ana Souza', 2), nova(5401, 'Bia Lima', 5), nova(5402, 'Caio Reis', 1, { escondida: true })];
    montar();
    await cartaoDoPedido('#5400');
    // mediaDaLoja([2, 5]) = (4 + 2 + 5) / 3 = 3,7; a escondida não conta
    expect(screen.getByText('3,7')).toBeInTheDocument();
    expect(screen.getByText(/2 avaliações na vitrine/)).toBeInTheDocument();
    expect(within(await cartaoDoPedido('#5402')).getByText('Escondida')).toBeInTheDocument();
  });

  it('sem nenhuma avaliação, "Nenhuma avaliação ainda."', async () => {
    montar();
    expect(await screen.findByText('Nenhuma avaliação ainda.')).toBeInTheDocument();
  });

  it('a lista que não chega mostra o aviso', async () => {
    servidor.listaFalha = true;
    montar();
    expect(await screen.findByText('Não foi possível carregar as avaliações.')).toBeInTheDocument();
  });

  it('responde em público e esconde (e mostra de novo)', async () => {
    servidor.avaliacoes = [nova(5400, 'Ana Souza', 2, { comentario: 'Chegou frio.' })];
    montar();
    const cartao = await cartaoDoPedido('#5400');
    await waitFor(() => expect(botaoDe(cartao, 'Responder')).toBeInTheDocument());
    fireEvent.click(botaoDe(cartao, 'Responder'));
    fireEvent.change(within(cartao).getByLabelText('Resposta da loja'), { target: { value: 'Sentimos muito!' } });
    fireEvent.click(botaoDe(cartao, 'Salvar'));
    await waitFor(() => expect(chamadasDe('responder').length, JSON.stringify(servidor.chamadas)).toBe(1));
    expect(await within(cartao).findByText('Sentimos muito!')).toBeInTheDocument();
    expect(chamadasDe('responder')[0].args).toEqual(['p-5400', 'Sentimos muito!']);
    fireEvent.click(botaoDe(cartao, 'Esconder'));
    expect(await within(cartao).findByText('Escondida')).toBeInTheDocument();
    expect(chamadasDe('esconder')[0].args).toEqual(['p-5400', true]);
    fireEvent.click(botaoDe(cartao, 'Mostrar'));
    expect(await within(cartao).findByRole('button', { name: 'Esconder' })).toBeInTheDocument();
    expect(chamadasDe('esconder')[1].args).toEqual(['p-5400', false]);
  });

  it('a resposta tem o limite de letras e o contador; Cancelar volta ao texto guardado', async () => {
    servidor.avaliacoes = [nova(5400, 'Ana Souza', 4, { resposta: { texto: 'Obrigada!', em: '2026-11-13T10:00:00.000Z' } })];
    montar();
    const cartao = await cartaoDoPedido('#5400');
    expect(within(cartao).getByText('Obrigada!')).toBeInTheDocument();
    await waitFor(() => expect(botaoDe(cartao, 'Responder')).toBeInTheDocument());
    fireEvent.click(botaoDe(cartao, 'Responder'));
    const campo = within(cartao).getByLabelText('Resposta da loja') as HTMLTextAreaElement;
    expect(campo).toHaveAttribute('maxlength', String(MAXIMO_DA_RESPOSTA));
    expect(campo.value).toBe('Obrigada!');
    expect(within(cartao).getByText(`9/${MAXIMO_DA_RESPOSTA}`)).toBeInTheDocument();
    fireEvent.change(campo, { target: { value: 'Outra coisa' } });
    fireEvent.click(botaoDe(cartao, 'Cancelar'));
    expect(within(cartao).queryByLabelText('Resposta da loja')).toBeNull();
    expect(within(cartao).getByText('Obrigada!')).toBeInTheDocument();
    expect(chamadasDe('responder')).toHaveLength(0);
  });

  it('o servidor que recusa (400/403/409/401) mostra o texto dele; falha de rede ou 5xx mostra o genérico', async () => {
    servidor.avaliacoes = [nova(5400, 'Ana Souza', 2)];
    montar();
    const cartao = await cartaoDoPedido('#5400');
    await waitFor(() => expect(botaoDe(cartao, 'Esconder')).toBeInTheDocument());
    servidor.falhas.set('avaliacoes.esconder', { status: 409, mensagem: 'A avaliação mudou, recarregue.' });
    fireEvent.click(botaoDe(cartao, 'Esconder'));
    expect(await within(cartao).findByText('A avaliação mudou, recarregue.')).toBeInTheDocument();
    servidor.falhas.set('avaliacoes.esconder', { status: 500, mensagem: 'Erro interno.' });
    fireEvent.click(botaoDe(cartao, 'Esconder'));
    expect(await within(cartao).findByText('Não foi possível salvar.')).toBeInTheDocument();
    expect(within(cartao).queryByText('A avaliação mudou, recarregue.')).toBeNull();
  });

  it('leitura não vê Responder nem Esconder/Mostrar', async () => {
    servidor.papel = 'leitura';
    servidor.avaliacoes = [nova(5400, 'Ana Souza', 2, { comentario: 'Chegou frio.' }), nova(5401, 'Bia Lima', 5, { escondida: true })];
    montar();
    const cartao = await cartaoDoPedido('#5400');
    await waitFor(() => expect(fetchFalso.mock.calls.some(([u]) => String(u).includes('/api/regramais/entrada'))).toBe(true));
    // dá tempo de a resposta da entrada chegar e a tela refazer
    await new Promise((ok) => setTimeout(ok, 100));
    expect(within(cartao).getByText('Chegou frio.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Responder' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^(Esconder|Mostrar)$/ })).toBeNull();
  });
});
