// Venda por peso no Regra+ (26/11/2026): o produto "Por peso" no cadastro do produto (o mesmo de adm/cadastro-do-produto.tsx
// das Encomendas, com os componentes do Regra+), salvar pela tela do Regra+ sem apagar o campo novo (Review Focus 5) e o
// item "2 × 1 kg" no detalhe do pedido, na comanda e na Ordem de produção, contando 4 unidades de 500 g. Os casos são os de
// adm/venda-por-peso-cadastro.test.tsx e adm/venda-por-peso-telas.test.tsx das Encomendas, com um servidor de mentira.
// A lista de pedidos e as entregas do Regra+ não escrevem os itens (nada a mostrar ali); o relatório não veio ao Regra+.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { PRODUTOS_DA_PLANILHA, RECEITAS } from '@/test/fixtures-encomendas/semente';
import { itensDaComanda } from '@/encomendas/dominio/comandas';
import type { ComandaDaCozinha } from '@/encomendas/dominio/cozinha';
import type { NovoPedido, Pedido } from '@/encomendas/dominio/pedidos';
import type { Embalagem, Produto } from '@/encomendas/dominio/produtos';

vi.setConfig({ testTimeout: 30_000 });

const estado = vi.hoisted(() => ({ token: 'token-da-sessao' as string | null }));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: { auth: { getSession: async () => ({ data: { session: estado.token ? { access_token: estado.token } : null } }) } },
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

const { default: ProdutosPage } = await import('@/pages/encomendas/ProdutosPage');
const { default: ProdutoPage } = await import('@/pages/encomendas/ProdutoPage');
const { default: PedidoPage } = await import('@/pages/encomendas/PedidoPage');
const { default: ComandaPage } = await import('@/pages/encomendas/ComandaPage');
const { default: ProducaoPage } = await import('@/pages/encomendas/ProducaoPage');
const { default: CozinhaPage } = await import('@/pages/encomendas/CozinhaPage');

const LIMAO_ID = 'torta-de-limao-com-merengue-tostado-20cm';
const LIMAO_NOME = 'Torta de Limão com Merengue Tostado - 20cm';
const ALHO_NOME = 'Torta Mousse de Alho Poró';
const PLANILHA: Embalagem = { id: 'embalagem-da-planilha', nome: 'Embalagem da planilha', custo: 10 };
/** O limão vendido por peso (500 g e 1 kg, R$ 200 o kg), como em adm/venda-por-peso-telas.test.tsx. */
const porPeso = (p: Produto): Produto => (p.id === LIMAO_ID ? { ...p, modoDePreco: 'informado', precoInformado: 200, vendaPorPeso: { pesos: [500, 1000] } } : p);

// ---------- o servidor de mentira (a forma do repositório das Encomendas) ----------

const servidor = {
  produtos: [] as Produto[],
  pedidos: [] as Pedido[],
  papel: 'adm' as 'adm' | 'leitura',
  chamadas: [] as { grupo: string; metodo: string; args: unknown[] }[],
};

const json = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status });
const guardado = (id: string) => servidor.produtos.find((p) => p.id === id)!;
const salvos = () => servidor.chamadas.filter((c) => c.grupo === 'produtos' && c.metodo === 'salvar').map((c) => c.args[0] as Produto);

function comandas(): ComandaDaCozinha[] {
  return servidor.pedidos.map((p) => ({
    pedidoId: p.id,
    numero: p.numero,
    cliente: 'Ana',
    situacao: 'em-producao',
    situacaoDaEntrega: p.situacaoDaEntrega,
    itens: itensDaComanda(p, servidor.produtos, RECEITAS, [], []),
    pronta: false,
  }));
}

function repositorio(grupo: string, metodo: string, args: unknown[]): Response {
  servidor.chamadas.push({ grupo, metodo, args });
  const resposta = (resultado: unknown) => json(resultado === undefined ? { vazio: true, versao: 1 } : { resultado, versao: 1 });
  const quem = `${grupo}.${metodo}`;
  if (quem === 'produtos.listar') return resposta(servidor.produtos);
  if (quem === 'produtos.salvar') {
    // JSON: a chave com `undefined` não chega, como no servidor de verdade
    const p = args[0] as Produto;
    servidor.produtos = servidor.produtos.map((x) => (x.id === p.id ? p : x));
    return resposta(undefined);
  }
  if (quem === 'pedidos.listar') return resposta(servidor.pedidos);
  if (quem === 'pedidos.obter') return resposta(servidor.pedidos.find((p) => p.id === args[0]));
  if (quem === 'receitas.listar') return resposta(RECEITAS);
  if (quem === 'precos.obter') return resposta({});
  if (quem === 'insumos.listar' || quem === 'preparos.listar' || quem === 'fornecedores.listar') return resposta([]);
  if (quem === 'embalagens.listar') return resposta([PLANILHA]);
  if (quem === 'categorias.listar') return resposta(['Tortas', 'Sobremesas']);
  if (quem === 'categorias.icones') return resposta({});
  if (quem === 'configuracao.obter') return resposta({ enderecoRetirada: 'Rua do Buffet, 100' });
  if (quem === 'veiculos.listar' || quem === 'entregadores.listar') return resposta([]);
  if (quem === 'notificacoes.doPedido') return resposta([]);
  if (quem === 'tarefas.comandas') return resposta(comandas());
  if (quem === 'tarefas.listar' || quem === 'equipeDaCozinha.listar') return resposta([]);
  if (quem === 'compras.listar') return resposta([]);
  if (quem === 'compras.faltas') return resposta({});
  return json({ erro: `Método desconhecido: ${quem}` }, 404);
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
  if (caminho === '/api/logo-do-buffet') return new Response(new Blob(['x'], { type: 'image/png' }), { status: 200, headers: { 'Content-Type': 'image/png' } });
  if (caminho.startsWith('/api/midia/')) return new Response(new Blob(['x'], { type: 'image/png' }), { status: 200 });
  return json({ erro: 'Não encontrado.' }, 404);
});

function pedido(extra: Partial<NovoPedido> = {}): Pedido {
  const n = servidor.pedidos.length;
  const p: Pedido = {
    contaId: 'conta-ana',
    // 2 × 1 kg a R$ 200 o kg
    itens: [{ produtoId: LIMAO_ID, nome: LIMAO_NOME, modo: 'unidades', quantidade: 2, pesoEscolhido: 1000, precoAplicado: 200, valor: 400 }],
    subtotal: 400,
    total: 400,
    formaDePagamento: 'pix',
    situacaoDoPagamento: 'Confirmado',
    situacaoDaEntrega: 'A preparar',
    dados: { nomeCompleto: 'Ana Souza', email: 'ana@ex.com', whatsapp: '(11) 98765-4321' },
    endereco: { cep: '01234-567', logradouro: 'Rua A', numero: '10', complemento: '', bairro: 'Centro', cidade: 'São Paulo', uf: 'SP' },
    entrega: { tipo: 'entrega', data: '2026-12-24', horario: '10:00–12:00' },
    ...extra,
    id: `p-${n + 1}`,
    numero: 5400 + n,
    criadoEm: new Date(Date.UTC(2026, 9, 1 + n, 12)).toISOString(),
  };
  servidor.pedidos.push(p);
  return p;
}

// ---------- montagem e atalhos ----------

function montar(caminho: string) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[caminho]}>
        <Routes>
          <Route path="/encomendas/produtos" element={<ProdutosPage />} />
          <Route path="/encomendas/produtos/:id" element={<ProdutoPage />} />
          <Route path="/encomendas/pedidos/:id" element={<PedidoPage />} />
          <Route path="/encomendas/pedidos/:id/comanda" element={<ComandaPage />} />
          <Route path="/encomendas/producao" element={<ProducaoPage />} />
          <Route path="/encomendas/cozinha" element={<CozinhaPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return qc;
}

const clicar = (el: Element) => fireEvent.click(el);
const digitar = (el: HTMLElement, texto: string) => fireEvent.change(el, { target: { value: texto } });

/** Abre a lista, clica no produto e espera a janela dele (e, como ADM, o Salvar). */
async function abrirJanela(nome: string) {
  const qc = montar('/encomendas/produtos');
  await waitFor(() => expect(qc.getQueryState(['encomendas', 'entrada', 'u1'])?.status).toBe('success'));
  clicar(await screen.findByRole('button', { name: new RegExp(`^${nome.replace(/[-()]/g, '\\$&')}(?!.*: disponibilidade$)`) }));
  const janela = await screen.findByRole('dialog', { name: nome });
  if (servidor.papel === 'adm') await within(janela).findByRole('button', { name: 'Salvar' });
  return within(janela);
}

beforeEach(() => {
  servidor.produtos = PRODUTOS_DA_PLANILHA.map((p) => porPeso({ ...p }));
  servidor.pedidos = [];
  servidor.papel = 'adm';
  servidor.chamadas = [];
  estado.token = 'token-da-sessao';
  fetchFalso.mockClear();
  vi.stubGlobal('fetch', fetchFalso);
  let n = 0;
  URL.createObjectURL = vi.fn(() => `blob:logo-${++n}`);
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

// ================= o cadastro do produto =================

describe('Cadastro do produto: "Por unidade" / "Por peso"', () => {
  it('o produto por peso abre em "Por peso", com os pesos marcados, o preço do kg e o preço de cada peso', async () => {
    const janela = await abrirJanela(LIMAO_NOME);
    const jeito = within(janela.getByRole('radiogroup', { name: 'Como é vendido' }));
    expect(jeito.getByRole('radio', { name: 'Por peso' })).toBeChecked();
    expect(jeito.getByRole('radio', { name: 'Por unidade' })).not.toBeChecked();
    expect(['500 g', '1 kg', '1,5 kg', '2 kg'].map((nome) => janela.getByRole('checkbox', { name: nome }).getAttribute('aria-checked'))).toEqual(['true', 'true', 'false', 'false']);
    expect(janela.getByLabelText('Preço do kg (R$)')).toHaveValue('200');
    expect(janela.queryByRole('radiogroup', { name: 'Como o preço é definido' })).toBeNull();
    const precos = within(janela.getByRole('list', { name: 'Preço de cada peso' }));
    expect(precos.getAllByRole('listitem').map((l) => Array.from(l.children, (c) => c.textContent!.replace(/\s/g, ' ')))).toEqual([
      ['500 g', 'R$ 100,00'],
      ['1 kg', 'R$ 200,00'],
    ]);
  });

  it('salvar outra mudança pela tela do Regra+ mantém o "Por peso" (Review Focus 5)', async () => {
    const janela = await abrirJanela(LIMAO_NOME);
    digitar(janela.getByLabelText('Descrição'), 'Nova descrição');
    clicar(janela.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(salvos()).toHaveLength(1));
    expect(salvos()[0]).toMatchObject({ descricao: 'Nova descrição', vendaPorPeso: { pesos: [500, 1000] }, modoDePreco: 'informado', precoInformado: 200 });
    await waitFor(() => expect(guardado(LIMAO_ID).vendaPorPeso).toEqual({ pesos: [500, 1000] }));
  });

  it('um produto por unidade passa a "Por peso": grava os pesos marcados e o preço do kg, no Preço informado', async () => {
    const janela = await abrirJanela(ALHO_NOME);
    expect(janela.getByRole('radio', { name: 'Por unidade' })).toBeChecked();
    expect(janela.queryByRole('checkbox', { name: '1 kg' })).toBeNull();
    clicar(janela.getByRole('radio', { name: 'Por peso' }));
    // sem peso marcado não grava
    clicar(janela.getByRole('button', { name: 'Salvar' }));
    expect(await janela.findByText('Marque pelo menos um peso.')).toBeInTheDocument();
    expect(salvos()).toHaveLength(0);
    clicar(janela.getByRole('checkbox', { name: '2 kg' }));
    clicar(janela.getByRole('checkbox', { name: '1 kg' }));
    digitar(janela.getByLabelText('Preço do kg (R$)'), '40,50');
    clicar(janela.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(salvos()).toHaveLength(1));
    expect(salvos()[0]).toMatchObject({ vendaPorPeso: { pesos: [1000, 2000] }, modoDePreco: 'informado', precoInformado: 40.5 });
  });

  it('voltar a "Por unidade" e salvar tira o campo', async () => {
    const janela = await abrirJanela(LIMAO_NOME);
    clicar(janela.getByRole('radio', { name: 'Por unidade' }));
    expect(janela.queryByRole('list', { name: 'Preço de cada peso' })).toBeNull();
    clicar(janela.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(salvos()).toHaveLength(1));
    expect('vendaPorPeso' in salvos()[0]).toBe(false);
  });

  // da prévia (27/11/2026): o "Valor calculado" é o preço de uma unidade pela receita e confundia no produto por peso
  it('"Por peso" esconde a linha "Valor calculado"; voltar a "Por unidade" a mostra de novo', async () => {
    const janela = await abrirJanela(ALHO_NOME);
    expect(janela.getByText(/Valor calculado:/)).toBeInTheDocument();
    clicar(janela.getByRole('radio', { name: 'Por peso' }));
    expect(janela.queryByText(/Valor calculado:/)).toBeNull();
    clicar(janela.getByRole('radio', { name: 'Por unidade' }));
    expect(janela.getByText(/Valor calculado:/)).toBeInTheDocument();
  });

  // revisão final (27/11/2026): na lista, o preço do produto por peso é o do kg e diz isso, como na vitrine
  it('a lista de produtos mostra "R$ 200,00 / kg" no produto por peso; o por unidade fica sem unidade', async () => {
    montar('/encomendas/produtos');
    const limao = await screen.findByRole('button', { name: new RegExp(`^${LIMAO_NOME}(?!.*: disponibilidade$)`) });
    expect(limao).toHaveTextContent(/R\$\s200,00 \/ kg/);
    expect(screen.getByRole('button', { name: new RegExp(`^${ALHO_NOME}(?!.*: disponibilidade$)`) })).not.toHaveTextContent('/ kg');
  });

  it('quem só lê vê o "Por peso", sem poder mudar', async () => {
    servidor.papel = 'leitura';
    const janela = await abrirJanela(LIMAO_NOME);
    await waitFor(() => expect(janela.queryByRole('button', { name: 'Salvar' })).toBeNull());
    expect(janela.getByRole('radio', { name: 'Por peso' })).toBeChecked();
    expect(janela.getByRole('radio', { name: 'Por peso' })).toBeDisabled();
    expect(janela.getByRole('radio', { name: 'Por unidade' })).toBeDisabled();
    for (const c of janela.getAllByRole('checkbox')) expect(c).toBeDisabled();
    expect(janela.getByLabelText('Preço do kg (R$)')).toBeDisabled();
  });

  // pedido da dona (30/11/2026): por peso, "Custo e margem" e "Valor sugerido de venda" somem; por unidade continuam
  it('"Por peso" esconde "Custo e margem" e "Valor sugerido de venda"; voltar a "Por unidade" os traz de volta', async () => {
    const janela = await abrirJanela(ALHO_NOME);
    expect(janela.getByRole('region', { name: 'Custo e margem' })).toBeInTheDocument();
    expect(janela.getByText('Valor sugerido de venda')).toBeInTheDocument();
    clicar(janela.getByRole('radio', { name: 'Por peso' }));
    expect(janela.queryByRole('region', { name: 'Custo e margem' })).toBeNull();
    expect(janela.queryByText('Valor sugerido de venda')).toBeNull();
    expect(janela.getByRole('region', { name: 'Quantidades' })).toBeInTheDocument();
    expect(janela.getByRole('region', { name: 'Venda' })).toBeInTheDocument();
    clicar(janela.getByRole('radio', { name: 'Por unidade' }));
    expect(janela.getByRole('region', { name: 'Custo e margem' })).toBeInTheDocument();
    expect(janela.getByText('Valor sugerido de venda')).toBeInTheDocument();
  });

  it('na página do produto: o por peso não mostra as duas; o por unidade mostra', async () => {
    montar(`/encomendas/produtos/${LIMAO_ID}`);
    await screen.findByText('Peso da receita');
    expect(screen.queryByText('Custo e margem')).toBeNull();
    expect(screen.queryByText('Valor sugerido de venda')).toBeNull();
    cleanup();
    montar('/encomendas/produtos/torta-mousse-de-alho-poro');
    expect(await screen.findByText('Custo e margem')).toBeInTheDocument();
    expect(screen.getByText('Valor sugerido de venda')).toBeInTheDocument();
  });
});

// ================= pedidos e produção =================

describe('O item por peso nas telas de pedidos e de produção', () => {
  it('o detalhe do pedido mostra "2 × 1 kg"', async () => {
    const p = pedido();
    montar(`/encomendas/pedidos/${p.id}`);
    expect(await screen.findByText('2 × 1 kg')).toBeInTheDocument();
  });

  it('a comanda mostra "2 × 1 kg"', async () => {
    const p = pedido();
    montar(`/encomendas/pedidos/${p.id}/comanda`);
    const comanda = within(await screen.findByRole('article', { name: 'Comanda' }));
    expect(await comanda.findByText('2 × 1 kg')).toBeInTheDocument();
    expect(comanda.queryByText(/unidades/)).toBeNull();
  });

  // revisão final (27/11/2026): a chave das linhas era produto + modo e repetia com dois pesos do mesmo produto
  it('dois pesos do mesmo produto: o detalhe e a comanda mostram cada um na sua linha, sem chave repetida', async () => {
    const avisos = vi.spyOn(console, 'error');
    const p = pedido({
      itens: [
        { produtoId: LIMAO_ID, nome: LIMAO_NOME, modo: 'unidades', quantidade: 2, pesoEscolhido: 1000, precoAplicado: 200, valor: 400 },
        { produtoId: LIMAO_ID, nome: LIMAO_NOME, modo: 'unidades', quantidade: 1, pesoEscolhido: 500, precoAplicado: 100, valor: 100 },
      ],
    });
    montar(`/encomendas/pedidos/${p.id}`);
    expect(await screen.findByText('2 × 1 kg')).toBeInTheDocument();
    expect(screen.getByText('1 × 500 g')).toBeInTheDocument();
    cleanup();
    montar(`/encomendas/pedidos/${p.id}/comanda`);
    const comanda = within(await screen.findByRole('article', { name: 'Comanda' }));
    expect(await comanda.findByText('2 × 1 kg')).toBeInTheDocument();
    expect(comanda.getByText('1 × 500 g')).toBeInTheDocument();
    expect(avisos.mock.calls.flat().join(' ')).not.toMatch(/same key/);
    avisos.mockRestore();
  });

  // revisão final (27/11/2026): a cozinha conta em unidades de 500 g e mostra, ao lado, o que o cliente pediu
  it('a cozinha mostra "4 × Torta (2 × 1 kg)" no cartão e "4 unidades (2 × 1 kg)" na comanda aberta; o item por unidade não muda', async () => {
    const alho = PRODUTOS_DA_PLANILHA.find((x) => x.nome === ALHO_NOME)!;
    const p = pedido();
    const q = pedido({ itens: [{ produtoId: alho.id, nome: ALHO_NOME, modo: 'unidades', quantidade: 1, precoAplicado: 100, valor: 100 }] });
    montar('/encomendas/cozinha');
    const cartao = await screen.findByRole('button', { name: `Abrir a comanda do pedido #${String(p.numero).padStart(4, '0')}` });
    expect(cartao).toHaveTextContent(`4 × ${LIMAO_NOME} (2 × 1 kg)`);
    const outro = screen.getByRole('button', { name: `Abrir a comanda do pedido #${String(q.numero).padStart(4, '0')}` });
    expect(outro).toHaveTextContent(`1 × ${ALHO_NOME}`);
    expect(outro).not.toHaveTextContent('(');
    clicar(cartao);
    expect(await screen.findByRole('region', { name: LIMAO_NOME })).toHaveTextContent('4 unidades (2 × 1 kg)');
  });

  it('a Ordem de produção mostra "2 × 1 kg" e conta 4 unidades de 500 g; "Por item" conta as mesmas 4', async () => {
    const p = pedido();
    montar('/encomendas/producao');
    const lista = within(await screen.findByRole('list', { name: 'Pedidos em produção' }));
    const linha = lista.getByRole('listitem', { name: `Pedido #${String(p.numero).padStart(4, '0')}` });
    expect(linha).toHaveTextContent('2 × 1 kg · Torta de Limão');
    clicar(within(linha).getByRole('button'));
    const janela = within(await screen.findByRole('dialog'));
    expect(janela.getByRole('heading', { name: `Produto: ${LIMAO_NOME} 4 unidades` })).toBeInTheDocument();
    expect(janela.getByText('2 × 1 kg')).toBeInTheDocument();
    const fechar = janela.getAllByRole('button', { name: 'Fechar' });
    clicar(fechar[fechar.length - 1]);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    clicar(within(screen.getByRole('group', { name: 'Ver a produção' })).getByRole('button', { name: 'Por item' }));
    const item = within(within(await screen.findByRole('list', { name: 'Produtos em produção' })).getByRole('listitem', { name: LIMAO_NOME }));
    expect(item.getByRole('heading', { name: `${LIMAO_NOME} · 4 unidades (2 × 1 kg)` })).toBeInTheDocument();
    expect(item.getByText(`Pedido: #${String(p.numero).padStart(4, '0')} (4)`)).toBeInTheDocument();
  });
});
