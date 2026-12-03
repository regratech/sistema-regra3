// A comanda do pedido das Encomendas dentro do Regra+ (/encomendas/pedidos/:id/comanda): os mesmos casos das telas de
// origem (a parte da comanda de adm/producao-comanda-relatorio.test.tsx e de adm/usuarios-e-atribuicao.test.tsx), com um
// servidor de mentira no lugar do repositório local. O logo vem do servidor com o token (blob).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { NovoPedido, Pedido } from '@/encomendas/dominio/pedidos';
import type { EntregadorNaTela } from '@/encomendas/dominio/entregadores';
import type { Veiculo } from '@/encomendas/dominio/veiculos';
import { ROTA_DE_IMPRESSAO } from '@/lib/rota-de-impressao';

vi.setConfig({ testTimeout: 20_000 });

const estado = vi.hoisted(() => ({ token: 'token-da-sessao' as string | null }));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: { auth: { getSession: async () => ({ data: { session: estado.token ? { access_token: estado.token } : null } }) } },
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));

const { default: ComandaPage } = await import('@/pages/encomendas/ComandaPage');

const LIMAO = { produtoId: 'torta-de-limao-com-merengue-tostado-20cm', nome: 'Torta de Limão com Merengue Tostado - 20cm' };
const ALHO = { produtoId: 'torta-mousse-de-alho-poro', nome: 'Torta Mousse de Alho Poró' };

function novo(extra: Partial<NovoPedido> = {}): NovoPedido {
  return {
    contaId: 'conta-ana',
    itens: [{ ...LIMAO, modo: 'unidades', quantidade: 1, precoAplicado: 100, valor: 100 }],
    subtotal: 100,
    total: 100,
    formaDePagamento: 'pix',
    situacaoDoPagamento: 'Comprovante enviado',
    situacaoDaEntrega: 'A preparar',
    dados: { nomeCompleto: 'Ana Souza', email: 'ana@ex.com', whatsapp: '(11) 98765-4321' },
    endereco: { cep: '01234-567', logradouro: 'Rua A', numero: '10', complemento: 'apto 2', bairro: 'Centro', cidade: 'São Paulo', uf: 'SP' },
    entrega: { tipo: 'entrega', data: '2026-12-24', horario: '10:00–12:00' },
    ...extra,
  };
}

const servidor = {
  pedidos: [] as Pedido[],
  veiculos: [] as Veiculo[],
  entregadores: [] as EntregadorNaTela[],
  configuracao: { enderecoRetirada: 'Endereço novo da agenda, 99' },
  logo: 'imagem' as 'imagem' | 'sem-logo' | 'falha',
  chamadasDoLogo: [] as (string | null)[],
};

const json = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status });

function criar(extra: Partial<NovoPedido> = {}): Pedido {
  const p: Pedido = { ...novo(extra), id: `p-${servidor.pedidos.length + 1}`, numero: 5400 + servidor.pedidos.length, criadoEm: '2026-10-01T12:00:00.000Z' };
  servidor.pedidos.push(p);
  return p;
}

const fetchFalso = vi.fn(async (url: string, init?: RequestInit) => {
  const caminho = new URL(url).pathname;
  if (caminho === '/api/regramais/entrada') return json({ loja: { id: 'l1', nome: 'Regra 3', endereco: 'menu.festasalva.com.br/regra-3' }, papel: 'adm', plataforma: false });
  if (caminho === '/api/logo-do-buffet') {
    servidor.chamadasDoLogo.push((init?.headers as Record<string, string> | undefined)?.Authorization ?? null);
    if (servidor.logo === 'falha') throw new TypeError('Failed to fetch');
    if (servidor.logo === 'sem-logo') return json({ erro: 'Sem logo.' }, 404);
    return new Response(new Blob(['x'], { type: 'image/png' }), { status: 200, headers: { 'Content-Type': 'image/png' } });
  }
  if (caminho === '/api/repositorio') {
    const { grupo, metodo, args } = JSON.parse(String(init?.body));
    const resposta = (resultado: unknown) => json(resultado === undefined ? { vazio: true, versao: 1 } : { resultado, versao: 1 });
    if (grupo === 'pedidos' && metodo === 'obter') return resposta(servidor.pedidos.find((p) => p.id === args[0]));
    if (grupo === 'configuracao' && metodo === 'obter') return resposta(servidor.configuracao);
    if (grupo === 'veiculos' && metodo === 'listar') return resposta(servidor.veiculos);
    if (grupo === 'entregadores' && metodo === 'listar') return resposta(servidor.entregadores);
  }
  return json({ erro: 'Não encontrado.' }, 404);
});

const criadas: string[] = [];
const liberadas: string[] = [];

beforeEach(() => {
  servidor.pedidos = [];
  servidor.veiculos = [];
  servidor.entregadores = [];
  servidor.logo = 'imagem';
  servidor.chamadasDoLogo = [];
  criadas.length = 0;
  liberadas.length = 0;
  estado.token = 'token-da-sessao';
  fetchFalso.mockClear();
  vi.stubGlobal('fetch', fetchFalso);
  // o jsdom não tem endereços de blob
  URL.createObjectURL = vi.fn(() => {
    const url = `blob:logo-${criadas.length + 1}`;
    criadas.push(url);
    return url;
  });
  URL.revokeObjectURL = vi.fn((url: string) => void liberadas.push(url));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function montar(id: string) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[`/encomendas/pedidos/${id}/comanda`]}>
        <Routes>
          <Route path="/encomendas/pedidos/:id" element={<p>DETALHE DO PEDIDO</p>} />
          <Route path="/encomendas/pedidos/:id/comanda" element={<ComandaPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const abrirComanda = async (p: Pedido) => {
  montar(p.id);
  return within(await screen.findByRole('article', { name: 'Comanda' }));
};

describe('Encomendas: comanda do pedido', () => {
  it('mostra logo, cliente, endereço, itens, total, pagamento, observação e o veículo; tem o botão Imprimir', async () => {
    servidor.veiculos = [{ id: 'v1', nome: 'Fiorino branca', placa: 'ABC1D23', motorista: 'Zé', whatsappMotorista: '' }];
    const p = criar({
      itens: [
        { ...LIMAO, modo: 'unidades', quantidade: 2, precoAplicado: 100, valor: 200 },
        { ...ALHO, modo: 'pessoas', quantidade: 20, precoAplicado: 10, valor: 200 },
      ],
      total: 400,
      situacaoDoPagamento: 'Confirmado',
      observacoes: 'Sem lactose',
      veiculoId: 'v1',
    });
    const comanda = await abrirComanda(p);

    expect(await screen.findByRole('heading', { name: /Comanda #5400/ })).toBeInTheDocument();
    // o logo vem do servidor, com o token da sessão
    expect(await comanda.findByAltText('Regra 3')).toHaveAttribute('src', 'blob:logo-1');
    expect(servidor.chamadasDoLogo).toEqual(['Bearer token-da-sessao']);
    for (const texto of ['Entrega · qui, 24/12 · 10:00–12:00', 'Ana Souza', '(11) 98765-4321', 'Rua A, 10, apto 2', '2 unidades', '20 pessoas', 'R$ 400,00', 'Confirmado', 'Fiorino branca · ABC1D23']) {
      expect(await comanda.findByText(texto, { exact: false })).toBeInTheDocument();
    }
    // a observação do cliente voltou para a comanda (10/11/2026)
    expect(comanda.getByText('Observação')).toBeInTheDocument();
    expect(comanda.getByText('Sem lactose')).toBeInTheDocument();
    expect(comanda.getByText(/Torta de Limão/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Imprimir' })).toBeInTheDocument();
  });

  it('o botão Imprimir chama window.print', async () => {
    const imprimir = vi.spyOn(window, 'print').mockImplementation(() => {});
    const p = criar();
    await abrirComanda(p);
    fireEvent.click(screen.getByRole('button', { name: 'Imprimir' }));
    expect(imprimir).toHaveBeenCalledTimes(1);
    imprimir.mockRestore();
  });

  it('o Voltar leva ao pedido e os botões somem na impressão', async () => {
    const p = criar();
    await abrirComanda(p);
    const voltar = screen.getByRole('link', { name: 'Voltar' });
    expect(voltar).toHaveAttribute('href', `/encomendas/pedidos/${p.id}`);
    expect(voltar).toHaveClass('print:hidden');
    expect(screen.getByRole('button', { name: 'Imprimir' }).parentElement).toHaveClass('print:hidden');
    fireEvent.click(voltar);
    expect(await screen.findByText('DETALHE DO PEDIDO')).toBeInTheDocument();
  });

  it('sem o menu do Regra+: a rota da comanda está em ROTA_DE_IMPRESSAO (a da proposta continua e as dos Cardápios entram)', () => {
    expect(ROTA_DE_IMPRESSAO.test('/encomendas/pedidos/p-1/comanda')).toBe(true);
    expect(ROTA_DE_IMPRESSAO.test('/encomendas/pedidos/p-1/comanda/')).toBe(true);
    expect(ROTA_DE_IMPRESSAO.test('/produtos/precificacao/orc-1/proposta/imprimir')).toBe(true);
    // os Cardápios: o cardápio em PDF e o resumo da proposta, sem o menu; o cardápio e a proposta abertos continuam com ele
    expect(ROTA_DE_IMPRESSAO.test('/cardapios/abc/imprimir')).toBe(true);
    expect(ROTA_DE_IMPRESSAO.test('/cardapios/propostas/abc/resumo')).toBe(true);
    expect(ROTA_DE_IMPRESSAO.test('/cardapios/abc')).toBe(false);
    expect(ROTA_DE_IMPRESSAO.test('/cardapios/propostas/abc')).toBe(false);
    // o detalhe e a lista de pedidos continuam com o menu
    expect(ROTA_DE_IMPRESSAO.test('/encomendas/pedidos/p-1')).toBe(false);
    expect(ROTA_DE_IMPRESSAO.test('/encomendas/pedidos')).toBe(false);
    expect(ROTA_DE_IMPRESSAO.test('/encomendas/pedidos/p-1/comanda/outra')).toBe(false);
  });

  it('na retirada mostra "Retirada" com o endereço de retirada do pedido; sem observações nem veículo, não mostra esses campos', async () => {
    const p = criar({ endereco: undefined, entrega: { tipo: 'retirada', data: '2026-12-24', enderecoRetirada: 'Rua da Loja, 5' } });
    const comanda = await abrirComanda(p);
    expect(comanda.getByText('Rua da Loja, 5')).toBeInTheDocument();
    expect(comanda.queryByText(/Endereço novo da agenda/)).not.toBeInTheDocument();
    expect(comanda.getByText(/Retirada/)).toBeInTheDocument();
    expect(comanda.queryByText('Observação')).not.toBeInTheDocument();
    expect(comanda.queryByText('Veículo')).not.toBeInTheDocument();
  });

  it('se o veículo do pedido foi removido, a comanda diz "Veículo excluído" em vez do id', async () => {
    const p = criar({ veiculoId: 'v-sumiu' });
    const comanda = await abrirComanda(p);
    expect(await comanda.findByText('Veículo excluído')).toBeInTheDocument();
    expect(comanda.queryByText('v-sumiu')).not.toBeInTheDocument();
  });

  it('com a entrega atribuída aparece "Quem leva" (sem "Veículo"); o pedido antigo, só com veículo, mostra o veículo', async () => {
    servidor.veiculos = [{ id: 'v1', tipo: 'moto', nome: 'CG 160', placa: 'ABC1D23', motorista: 'Zé', whatsappMotorista: '' }];
    servidor.entregadores = [{ id: 'e1', nome: 'João Entregador', telefones: [], vinculo: 'particular', ativo: true, criadoEm: '2026-10-01T10:00:00.000Z' }];
    const atribuido = criar({ atribuicao: { modalidade: 'entregador', entregadorId: 'e1', tipoDeVeiculo: 'moto' } });
    const folha = await abrirComanda(atribuido);
    expect(folha.getByText('Quem leva')).toBeInTheDocument();
    expect(await folha.findByText('Entregador particular · João Entregador · Moto')).toBeInTheDocument();
    expect(folha.queryByText('Veículo')).toBeNull();
    cleanup();

    const antigo = criar({ veiculoId: 'v1' });
    const folhaAntiga = await abrirComanda(antigo);
    expect(await folhaAntiga.findByText('CG 160 · ABC1D23')).toBeInTheDocument();
    expect(folhaAntiga.getByText('Veículo')).toBeInTheDocument();
    expect(folhaAntiga.queryByText('Quem leva')).toBeNull();
  });

  it('sem logo (404) ou com falha de rede, a comanda abre com o nome da loja no lugar', async () => {
    for (const logo of ['sem-logo', 'falha'] as const) {
      servidor.logo = logo;
      const comanda = await abrirComanda(criar());
      expect(await comanda.findByText('Regra 3')).toBeInTheDocument();
      expect(comanda.queryByRole('img')).toBeNull();
      expect(criadas).toEqual([]);
      cleanup();
    }
  });

  it('o endereço do logo é liberado ao sair da tela', async () => {
    const tela = montar(criar().id);
    await screen.findByAltText('Regra 3');
    expect(liberadas).toEqual([]);
    tela.unmount();
    await waitFor(() => expect(liberadas).toEqual(['blob:logo-1']));
  });

  it('pedido que não existe: "Pedido não encontrado."', async () => {
    montar('nao-existe');
    expect(await screen.findByText('Pedido não encontrado.')).toBeInTheDocument();
  });

  it('falha ao carregar o pedido: avisa que não foi possível carregar', async () => {
    estado.token = null; // sem sessão, a chamada falha
    montar('p-1');
    expect(await screen.findByText('Não foi possível carregar o pedido.')).toBeInTheDocument();
  });
});
