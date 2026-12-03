// O Relatório das Encomendas dentro do Regra+ (/encomendas/relatorio): os casos da tela de origem
// (adm/producao-comanda-relatorio.test.tsx e adm/venda-por-peso-telas.test.tsx), com um servidor de mentira no lugar do
// repositório local. Casos novos: o que fica fora da conta (cancelado, lixeira, teste), o pedido a combinar, o período
// invertido, a falha ao carregar e o papel `leitura`.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Pedido } from '@/encomendas/dominio/pedidos';

vi.setConfig({ testTimeout: 20_000 });

vi.mock('@/integrations/supabase/client', () => ({
  supabase: { auth: { getSession: async () => ({ data: { session: { access_token: 't', user: { id: 'u1' } } } }) } },
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));

const { default: RelatorioPage } = await import('@/pages/encomendas/RelatorioPage');

const LIMAO = { produtoId: 'torta-de-limao', nome: 'Torta de Limão com Merengue Tostado - 20cm' };
const ALHO = { produtoId: 'torta-de-alho', nome: 'Torta Mousse de Alho Poró' };

const servidor = { pedidos: [] as Pedido[], papel: 'adm' as 'adm' | 'leitura', falha: false, chamadas: [] as string[] };
const json = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status });

function pedido(extra: Partial<Pedido> = {}) {
  const n = servidor.pedidos.length + 1;
  servidor.pedidos.push({
    id: `p-${n}`,
    numero: 5400 + n,
    contaId: 'conta-ana',
    criadoEm: new Date(2026, 11, 10, 9).toISOString(),
    itens: [{ ...LIMAO, modo: 'unidades', quantidade: 1, precoAplicado: 100, valor: 100 }],
    subtotal: 100,
    total: 100,
    formaDePagamento: 'pix',
    situacaoDoPagamento: 'Aguardando pagamento',
    situacaoDaEntrega: 'A preparar',
    dados: { nomeCompleto: 'Ana Souza', email: 'ana@ex.com', whatsapp: '(11) 98765-4321' },
    entrega: { tipo: 'entrega', data: '2026-12-24' },
    ...extra,
  });
}

beforeEach(() => {
  Object.assign(servidor, { pedidos: [], papel: 'adm', falha: false, chamadas: [] });
  // só o relógio da data: as esperas continuam de verdade
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 20, 10));
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: { body?: string }) => {
      const caminho = new URL(url).pathname;
      if (caminho === '/api/regramais/entrada') return json({ loja: { id: 'l1', nome: 'Loja', endereco: 'https://menu.festasalva.com.br/loja' }, papel: servidor.papel, plataforma: false });
      const { grupo, metodo } = JSON.parse(init!.body!) as { grupo: string; metodo: string };
      servidor.chamadas.push(`${grupo}.${metodo}`);
      if (servidor.falha) return json({ erro: 'Não deu.' }, 500);
      return json({ resultado: servidor.pedidos, versao: 1 });
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function abrir() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/encomendas/relatorio']}>
        <RelatorioPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  await waitFor(() => expect(screen.queryByLabelText('Carregando')).toBeNull());
}
/** Os textos das células de uma linha, com o espaço comum no lugar do que não quebra. */
const celulas = (tabela: string, linha: RegExp) =>
  within(within(screen.getByRole('table', { name: tabela })).getByRole('row', { name: linha }))
    .getAllByRole('cell')
    .map((c) => c.textContent?.replace(/\s/g, ' '));
/** "Pedidos: 2", "Total vendido: R$ 150,00", … */
const numeros = () =>
  [...screen.getByRole('region', { name: 'Números do período' }).children].map((n) => [...n.children].map((p) => p.textContent?.replace(/\s/g, ' ')).join(': '));
const mudar = (campo: 'De' | 'Até', data: string) => fireEvent.change(screen.getByLabelText(campo), { target: { value: data } });

describe('Relatório', () => {
  it('mostra os números do mês, por produto, por situação e por forma; o período muda', async () => {
    pedido({ situacaoDoPagamento: 'Confirmado' });
    pedido({ itens: [{ ...ALHO, modo: 'unidades', quantidade: 2, precoAplicado: 25, valor: 50 }], total: 50 });
    pedido({ total: 500, criadoEm: new Date(2026, 10, 30, 23).toISOString() });
    await abrir();

    // o título da tela é o do cabeçalho do Regra+
    expect(screen.queryByRole('heading', { level: 1 })).toBeNull();
    expect(screen.getByLabelText('De')).toHaveValue('2026-12-01');
    expect(screen.getByLabelText('Até')).toHaveValue('2026-12-31');
    expect(numeros()).toEqual(['Pedidos: 2', 'Total vendido: R$ 150,00', 'Pagamento confirmado: R$ 100,00', 'Ticket médio: R$ 75,00']);
    expect(celulas('Por produto', /Torta de Limão/)).toEqual([expect.stringMatching(/^Torta de limão/i), '1 unidade', 'R$ 100,00']);
    expect(celulas('Por produto', /Alho/i)).toEqual([expect.any(String), '2 unidades', 'R$ 50,00']);
    expect(celulas('Por situação do pagamento', /Aguardando pagamento/)).toEqual(['Aguardando pagamento', '1', 'R$ 50,00']);
    expect(celulas('Por situação do pagamento', /Em análise/)).toEqual(['Em análise', '0', 'R$ 0,00']);
    expect(celulas('Por forma de pagamento', /PIX/)).toEqual(['PIX', '2', 'R$ 150,00']);

    mudar('De', '2026-11-30');
    expect(numeros()[0]).toBe('Pedidos: 3');
    mudar('De', '2025-01-01');
    mudar('Até', '2025-01-31');
    expect(screen.getByText('Nenhum pedido no período.')).toBeInTheDocument();
    expect(screen.queryByRole('table')).toBeNull();
    expect(servidor.chamadas).toEqual(['pedidos.listar']);
  });

  it('o cancelado, o da lixeira e o de teste ficam fora de todas as contas', async () => {
    pedido();
    pedido({ total: 999, cancelamento: { em: '2026-12-11T12:00:00.000Z' } });
    pedido({ total: 999, excluidoEm: '2026-12-11T12:00:00.000Z' });
    pedido({ total: 999, teste: true });
    await abrir();
    expect(numeros()).toEqual(['Pedidos: 1', 'Total vendido: R$ 100,00', 'Pagamento confirmado: R$ 0,00', 'Ticket médio: R$ 100,00']);
    expect(celulas('Por produto', /Limão/i)).toEqual([expect.any(String), '1 unidade', 'R$ 100,00']);
  });

  it('o pedido a combinar entra no total e na forma dele', async () => {
    pedido({ situacaoDoPagamento: 'Confirmado' });
    pedido({ formaDePagamento: 'a-combinar', total: 40 });
    await abrir();
    expect(numeros().slice(0, 2)).toEqual(['Pedidos: 2', 'Total vendido: R$ 140,00']);
    expect(celulas('Por forma de pagamento', /A combinar/)).toEqual(['A combinar (WhatsApp)', '1', 'R$ 40,00']);
    expect(celulas('Por forma de pagamento', /PIX/)).toEqual(['PIX', '1', 'R$ 100,00']);
  });

  it('item por peso: a quantidade em kg, junto das unidades e das pessoas dos outros pedidos do produto', async () => {
    pedido({ itens: [{ ...LIMAO, modo: 'unidades', quantidade: 2, pesoEscolhido: 1000, precoAplicado: 200, valor: 400 }], total: 400 });
    await abrir();
    expect(celulas('Por produto', /Limão/i)).toEqual([expect.any(String), '2 kg', 'R$ 400,00']);
    cleanup();
    pedido({ itens: [{ ...LIMAO, modo: 'unidades', quantidade: 1, pesoEscolhido: 500, precoAplicado: 100, valor: 100 }] });
    pedido({ itens: [{ ...LIMAO, modo: 'unidades', quantidade: 3, precoAplicado: 10, valor: 30 }], total: 30 });
    pedido({ itens: [{ ...LIMAO, modo: 'pessoas', quantidade: 20, precoAplicado: 1, valor: 20 }], total: 20 });
    await abrir();
    expect(celulas('Por produto', /Limão/i)).toEqual([expect.any(String), '3 unidades · 2,5 kg · 20 pessoas', 'R$ 550,00']);
  });

  it('a data inicial depois da final avisa, sem números', async () => {
    pedido();
    await abrir();
    mudar('De', '2027-01-01');
    expect(screen.getByRole('alert')).toHaveTextContent('A data inicial precisa vir antes da final.');
    expect(screen.queryByRole('region', { name: 'Números do período' })).toBeNull();
  });

  it('sem conseguir carregar, avisa', async () => {
    servidor.falha = true;
    await abrir();
    expect(screen.getByRole('alert')).toHaveTextContent('Não foi possível carregar os pedidos.');
  });

  it('o papel leitura vê o mesmo, e o período muda', async () => {
    servidor.papel = 'leitura';
    pedido({ situacaoDoPagamento: 'Confirmado' });
    await abrir();
    expect(numeros()).toEqual(['Pedidos: 1', 'Total vendido: R$ 100,00', 'Pagamento confirmado: R$ 100,00', 'Ticket médio: R$ 100,00']);
    expect(screen.getAllByRole('table')).toHaveLength(3);
    expect(screen.getByLabelText('De')).toBeEnabled();
    mudar('De', '2026-12-15');
    expect(screen.getByText('Nenhum pedido no período.')).toBeInTheDocument();
  });
});
