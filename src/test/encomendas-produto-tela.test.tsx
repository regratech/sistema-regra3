// O produto das Encomendas dentro do Regra+: a janela (aberta pela lista de /encomendas/produtos) e a página
// (/encomendas/produtos/:id). Os casos são os da tela de origem: adm/produtos-cadastro.test.tsx, os da janela e da
// página de adm/produtos.test.tsx e os de "salvar manual" e "sair" de adm/produtos-salvar-novos-esgotados.test.tsx,
// com um servidor de mentira no lugar do repositório local. Casos novos do Regra+: o papel `leitura` (sem Salvar, sem
// enviar foto, sem mexer na embalagem, campos só de leitura), salvar que relê o produto do servidor, a foto nova que
// sobe pelo envio e os links de receita para o sistema de sempre, em outra aba. O "Sair" do topo do ADM não veio (decisão).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { PRODUTOS_DA_PLANILHA, RECEITAS } from '@/test/fixtures-encomendas/semente';
import { TAMANHO_MAXIMO_DO_VIDEO, type Embalagem, type Fornecedor, type Midia, type Produto } from '@/encomendas/dominio/produtos';

vi.setConfig({ testTimeout: 20_000 });

const estado = vi.hoisted(() => ({ token: 'token-da-sessao' as string | null }));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: { auth: { getSession: async () => ({ data: { session: estado.token ? { access_token: estado.token } : null } }) } },
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

const { default: ProdutosPage } = await import('@/pages/encomendas/ProdutosPage');
const { default: ProdutoPage } = await import('@/pages/encomendas/ProdutoPage');

const TORTA = 'torta-mousse-de-alho-poro';
const NOME = 'Torta Mousse de Alho Poró';
const CATEGORIAS = ['Tortas', 'Saladas', 'Pratos Principais', 'Acompanhamentos', 'Sobremesas'];
const PLANILHA: Embalagem = { id: 'embalagem-da-planilha', nome: 'Embalagem da planilha', custo: 10 };
const ENDERECO_DA_RECEITA = `https://menu.festasalva.com.br/adm/receitas/${TORTA}`;
/** O endereço completo da loja da entrada (`menu.festasalva.com.br/festa-salva`), de onde a <img> pede a foto guardada. */
const LOJA = 'https://menu.festasalva.com.br/festa-salva';

// ---------- o servidor de mentira ----------

const servidor = {
  produtos: [] as Produto[],
  embalagens: [] as Embalagem[],
  fornecedores: [] as Fornecedor[],
  categorias: [] as string[],
  papel: 'adm' as 'adm' | 'leitura',
  chamadas: [] as { grupo: string; metodo: string; args: unknown[] }[],
  envios: [] as { tipo: string; tamanho: number }[],
  puts: [] as string[],
  falhaNoEnvio: false,
};

const json = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status });
const erro = (mensagem: string, status = 400) => json({ erro: mensagem }, status);
const chamadasDe = (grupo: string, metodo: string) => servidor.chamadas.filter((c) => c.grupo === grupo && c.metodo === metodo);
const guardado = (id = TORTA) => servidor.produtos.find((p) => p.id === id);

async function repositorio(grupo: string, metodo: string, args: unknown[]): Promise<Response> {
  servidor.chamadas.push({ grupo, metodo, args });
  const resposta = (resultado: unknown) => json(resultado === undefined ? { vazio: true, versao: 1 } : { resultado, versao: 1 });
  const quem = `${grupo}.${metodo}`;
  if (quem === 'produtos.listar') return resposta(servidor.produtos);
  if (quem === 'produtos.salvar') {
    const p = args[0] as Produto;
    // a foto nova chega como referência de envio; o servidor a guarda como arquivo com id próprio e devolve só
    // `{ id, tipo, miniatura? }` (o `produtoSemArquivos` das Encomendas: sem `conteudo`, sem endereço)
    const guardar = (lista?: Produto['fotos']) =>
      lista?.map((f): Midia => (f.conteudo?.startsWith('envio:') ? { id: `g-${f.id}`, tipo: f.tipo, ...(f.conteudoDaMiniatura && { miniatura: `m-${f.id}` }) } : f));
    const fotos = guardar(p.fotos);
    const videos = guardar(p.videos);
    servidor.produtos = servidor.produtos.map((x) => (x.id === p.id ? { ...p, ...(fotos && { fotos }), ...(videos && { videos }) } : x));
    return resposta(undefined);
  }
  if (quem === 'produtos.criar') {
    const novo = { ...(args[0] as Partial<Produto>), id: `novo-${servidor.produtos.length + 1}`, criadoNoAdm: true } as Produto;
    servidor.produtos = [...servidor.produtos, novo];
    return resposta(novo);
  }
  if (quem === 'embalagens.listar') return resposta(servidor.embalagens);
  if (quem === 'embalagens.salvar') {
    const e = args[0] as Embalagem;
    servidor.embalagens = [...servidor.embalagens.filter((x) => x.id !== e.id), e];
    return resposta(undefined);
  }
  if (quem === 'fornecedores.listar') return resposta(servidor.fornecedores);
  if (quem === 'receitas.listar') return resposta(RECEITAS);
  if (quem === 'precos.obter') return resposta({});
  if (quem === 'insumos.listar' || quem === 'preparos.listar') return resposta([]);
  if (quem === 'configuracao.obter') return resposta({});
  if (quem === 'categorias.listar') return resposta(servidor.categorias);
  if (quem === 'categorias.icones') return resposta({});
  return erro(`Método desconhecido: ${quem}`, 404);
}

const fetchFalso = vi.fn(async (url: string, init?: RequestInit) => {
  const alvo = new URL(url);
  const caminho = alvo.pathname;
  if (caminho === '/api/regramais/entrada') {
    return json({ loja: { id: 'l1', nome: 'Festa Salva', endereco: 'menu.festasalva.com.br/festa-salva' }, papel: servidor.papel, plataforma: false });
  }
  if (caminho === '/api/repositorio') {
    const { grupo, metodo, args } = JSON.parse(String(init?.body));
    return repositorio(grupo, metodo, args);
  }
  if (caminho === '/api/envios') {
    if (servidor.falhaNoEnvio) return erro('falha', 500);
    const corpo = JSON.parse(String(init?.body)) as { tipo: string; tamanho: number };
    servidor.envios.push(corpo);
    return json({ referencia: `envio:e${servidor.envios.length}`, url: `https://armazenamento.exemplo/e${servidor.envios.length}`, cabecalhos: { 'Content-Type': corpo.tipo } });
  }
  if (alvo.host === 'armazenamento.exemplo' && init?.method === 'PUT') {
    servidor.puts.push(`${alvo.pathname}|${new Headers(init.headers).get('Authorization') ?? 'sem-token'}`);
    return new Response(null, { status: 200 });
  }
  if (caminho.startsWith('/api/midia/embalagem/')) return new Response(new Blob(['x'], { type: 'image/png' }), { status: 200 });
  return erro('Não encontrado.', 404);
});

// ---------- montagem e atalhos ----------

function montar(caminho: string) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const tela = render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[caminho]}>
        <Routes>
          <Route path="/encomendas/produtos" element={<ProdutosPage />} />
          <Route path="/encomendas/produtos/:id" element={<ProdutoPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return { ...tela, qc };
}

const esperarOPapel = (qc: QueryClient) => waitFor(() => expect(qc.getQueryState(['encomendas', 'entrada', 'u1'])?.status).toBe('success'));
const abrirMenu = (botao: HTMLElement) => fireEvent.keyDown(botao, { key: 'Enter' }); // o jsdom não tem PointerEvent de verdade
const clicar = (el: Element) => fireEvent.click(el);
const digitar = (el: HTMLElement, texto: string) => fireEvent.change(el, { target: { value: texto } });
const enviar = (el: HTMLElement, ...arquivos: File[]) => fireEvent.change(el, { target: { files: arquivos } });
const texto = (el: Element) => el.textContent!.replace(/\s/g, ' ').trim();
const foto = (nome = 'torta.png', tipo = 'image/png') => new File(['x'], nome, { type: tipo });

/** Abre a lista, clica no produto e espera a janela dele (e, como ADM, o Salvar, que só existe com o papel). */
async function abrirJanela(nome = NOME) {
  const t = montar('/encomendas/produtos');
  await esperarOPapel(t.qc);
  clicar(await screen.findByRole('button', { name: new RegExp(`^${nome}(?!.*: disponibilidade$)`) }));
  const janela = await screen.findByRole('dialog', { name: nome });
  if (servidor.papel === 'adm') await within(janela).findByRole('button', { name: 'Salvar' });
  return { ...t, janela };
}

async function abrirPagina(id = TORTA) {
  const t = montar(`/encomendas/produtos/${id}`);
  await esperarOPapel(t.qc);
  await screen.findByRole('heading', { name: NOME, level: 2 });
  return t;
}

/** O texto da coluna do valor da linha `rotulo` da seção `secao` da janela. */
function valorNaJanela(janela: HTMLElement, secao: string, rotulo: string | RegExp) {
  const tabela = within(within(janela).getByRole('region', { name: secao })).getByRole('table');
  return texto(within(tabela).getByRole('rowheader', { name: rotulo }).closest('tr')!.querySelector('td')!);
}

/** O texto da coluna do valor da linha `rotulo` da tabela da página. */
function valorDaLinha(rotulo: string) {
  return texto(within(screen.getByRole('table')).getByRole('rowheader', { name: rotulo }).closest('tr')!.querySelector('td')!);
}

/** Abre a lista das embalagens pelo botão da linha e escolhe a embalagem pelo nome. */
async function escolherEmbalagem(janela: HTMLElement, nome: string) {
  clicar(within(janela).getByRole('button', { name: /^(Trocar|Escolher embalagem)$/ }));
  const lista = await screen.findByRole('dialog', { name: 'Escolher embalagem' });
  clicar(within(lista).getByRole('button', { name: new RegExp(`^${nome}`) }));
  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Escolher embalagem' })).toBeNull());
}

/** O botão "Fechar" do rodapé da janela (o X do canto também se chama Fechar). */
const fecharDoRodape = (janela: HTMLElement) => within(janela).getAllByRole('button', { name: 'Fechar' })[0];

beforeEach(() => {
  servidor.produtos = PRODUTOS_DA_PLANILHA.map((p) => ({ ...p }));
  servidor.embalagens = [{ ...PLANILHA }];
  servidor.fornecedores = [];
  servidor.categorias = [...CATEGORIAS];
  servidor.papel = 'adm';
  servidor.chamadas = [];
  servidor.envios = [];
  servidor.puts = [];
  servidor.falhaNoEnvio = false;
  estado.token = 'token-da-sessao';
  fetchFalso.mockClear();
  vi.stubGlobal('fetch', fetchFalso);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

// ================= a janela do produto (adm/produtos.test.tsx) =================

describe('Produto: a janela aberta pela lista', () => {
  it('um clique na linha abre a janela com o nome, a categoria e as seções da planilha', async () => {
    const { janela } = await abrirJanela();
    expect(within(janela).getByText('Tortas', { selector: 'p' })).toBeInTheDocument();
    expect(within(janela).getAllByRole('region').map((r) => within(r).getByRole('heading').textContent!.trim())).toEqual(['Cadastro', 'Quantidades', 'Custo e margem', 'Venda']);
    expect(valorNaJanela(janela, 'Quantidades', 'UND')).toBe('G');
    expect(valorNaJanela(janela, 'Quantidades', 'Qtde total (PAX 10)')).toBe('10');
    expect(valorNaJanela(janela, 'Quantidades', 'Total')).toBe('700 g');
    expect(valorNaJanela(janela, 'Quantidades', 'FC')).toBe('1');
    expect(valorNaJanela(janela, 'Quantidades', 'Peso da receita')).toBe('2.450 g');
    expect(valorNaJanela(janela, 'Quantidades', 'Rendimento por pessoas')).toBe('35');
    expect(valorNaJanela(janela, 'Custo e margem', /^Custo/)).toBe('R$ 30,88');
    expect(within(janela).getByText('da planilha')).toBeInTheDocument();
    expect(valorNaJanela(janela, 'Custo e margem', 'Mark up')).toBe('5,00');
    expect(valorNaJanela(janela, 'Custo e margem', 'Lucro por item')).toBe('R$ 123,52');
    expect(valorNaJanela(janela, 'Venda', 'Custo sem embalagem')).toBe('R$ 154,40');
    expect(valorNaJanela(janela, 'Venda', 'Valor total unitário')).toBe('R$ 164,40');
    expect(valorNaJanela(janela, 'Venda', 'Valor por pessoa (PAX 10)')).toBe('R$ 16,44');
    expect(valorNaJanela(janela, 'Venda', 'Valor sugerido de venda')).toBe('R$ 164,40');
    expect(screen.queryByRole('heading', { level: 1 })).toBeNull();
  });

  it('a linha é um botão: pelo teclado também abre a janela', async () => {
    const t = montar('/encomendas/produtos');
    await esperarOPapel(t.qc);
    const linha = await screen.findByRole('button', { name: new RegExp(`^${NOME}(?!.*: disponibilidade$)`) });
    expect(linha.tagName).toBe('BUTTON');
    linha.focus();
    clicar(linha); // Enter num botão vira clique
    expect(await screen.findByRole('dialog', { name: NOME })).toBeInTheDocument();
  });

  it('a janela tem só 3 campos de número (os da planilha), a categoria e a disponibilidade, e a escolha da embalagem', async () => {
    const { janela } = await abrirJanela();
    expect(within(janela).getAllByRole('spinbutton').map((c) => (c as HTMLInputElement).labels![0].textContent)).toEqual(['Por PAX', 'Peso unitário', '% de venda']);
    expect(within(janela).getByLabelText('Categoria')).toHaveTextContent('Tortas');
    expect(within(janela).getByLabelText('Disponibilidade')).toHaveTextContent('À venda');
    expect(within(janela).getByText('Embalagem da planilha')).toBeInTheDocument();
    expect(within(janela).getByLabelText('Embalagem')).toBe(within(janela).getByRole('button', { name: 'Trocar' }));
    clicar(within(janela).getByRole('button', { name: 'Trocar' }));
    const lista = await screen.findByRole('dialog', { name: 'Escolher embalagem' });
    expect(within(lista).getByRole('button', { name: /^Embalagem da planilha\s*R\$\s10,00$/, pressed: true })).toBeInTheDocument();
    expect(within(lista).getByRole('button', { name: 'Sem embalagem' })).toBeInTheDocument();
    expect(within(lista).getByRole('button', { name: '+ Cadastrar nova embalagem' })).toBeInTheDocument();
  });

  it('a lista das embalagens busca pelo nome e cadastra uma nova, que já fica escolhida', async () => {
    const { janela } = await abrirJanela();
    clicar(within(janela).getByRole('button', { name: 'Trocar' }));
    const lista = await screen.findByRole('dialog', { name: 'Escolher embalagem' });
    digitar(within(lista).getByRole('searchbox', { name: 'Buscar embalagem' }), 'pote');
    expect(within(lista).queryByRole('button', { name: /^Embalagem da planilha/ })).toBeNull();
    expect(within(lista).getByText('Nenhuma embalagem encontrada.')).toBeInTheDocument();
    digitar(within(lista).getByRole('searchbox', { name: 'Buscar embalagem' }), '');
    clicar(within(lista).getByRole('button', { name: '+ Cadastrar nova embalagem' }));
    const nova = await screen.findByRole('dialog', { name: 'Nova embalagem' });
    digitar(within(nova).getByLabelText('Nome'), 'Saco de presente');
    digitar(within(nova).getByLabelText('Custo (R$)'), '3');
    clicar(within(nova).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Nova embalagem' })).toBeNull());
    expect(await within(janela).findByText('Saco de presente')).toBeInTheDocument();
    // 154,40 sem embalagem + 3,00 do saco
    await waitFor(() => expect(valorNaJanela(janela, 'Venda', 'Valor total unitário')).toBe('R$ 157,40'));
    expect(guardado()?.embalagemId).toBe('embalagem-da-planilha'); // o produto só se grava em Salvar
    clicar(within(janela).getByRole('button', { name: 'Remover embalagem' }));
    expect(within(janela).getByRole('button', { name: 'Escolher embalagem' })).toBeInTheDocument();
  });

  it('editar % de venda na janela e Salvar grava, muda o valor total unitário na janela e na lista, e não troca o custo', async () => {
    const { janela } = await abrirJanela();
    digitar(within(janela).getByLabelText('% de venda'), '75');
    expect(guardado()?.percentualVenda).toBe(80); // nada gravado antes de Salvar
    clicar(within(janela).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(guardado()?.percentualVenda).toBe(75));
    // 30,88 / 0,25 + 10 = 133,52
    await waitFor(() => expect(valorNaJanela(janela, 'Venda', 'Valor total unitário')).toBe('R$ 133,52'));
    expect(await within(janela).findByText('Salvo')).toBeInTheDocument();
    expect(guardado()?.custo).toBe(30.88);
    clicar(fecharDoRodape(janela));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    const linha = screen.getByRole('button', { name: new RegExp(`^${NOME}(?!.*: disponibilidade$)`) });
    await waitFor(() => expect(texto(linha)).toContain('R$ 133,52'));
  });

  it('trocar a embalagem na janela e Salvar grava só a embalagem', async () => {
    const { janela } = await abrirJanela();
    await escolherEmbalagem(janela, 'Sem embalagem');
    clicar(within(janela).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(guardado()?.embalagemId).toBe(''));
    await waitFor(() => expect(valorNaJanela(janela, 'Venda', 'Valor total unitário')).toBe('R$ 154,40'));
    expect(guardado()?.custo).toBe(30.88);
  });

  it('trocar a embalagem na janela muda o valor total unitário na janela e na lista', async () => {
    servidor.embalagens = [{ ...PLANILHA }, { id: 'caixa-kraft', nome: 'Caixa kraft', custo: 25, unidade: 'unidade' }];
    const { janela } = await abrirJanela();
    expect(valorNaJanela(janela, 'Venda', 'Valor total unitário')).toBe('R$ 164,40');
    await escolherEmbalagem(janela, 'Caixa kraft');
    // 154,40 sem embalagem + 25,00 da caixa
    await waitFor(() => expect(valorNaJanela(janela, 'Venda', 'Valor total unitário')).toBe('R$ 179,40'));
    clicar(within(janela).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(guardado()?.embalagemId).toBe('caixa-kraft'));
    clicar(fecharDoRodape(janela));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    const linha = screen.getByRole('button', { name: new RegExp(`^${NOME}(?!.*: disponibilidade$)`) });
    await waitFor(() => expect(texto(linha)).toContain('R$ 179,40'));
  });

  it('valor inválido na janela mostra o erro e não grava', async () => {
    const { janela } = await abrirJanela();
    const campo = within(janela).getByLabelText('% de venda');
    digitar(campo, '100');
    fireEvent.blur(campo);
    expect(await within(janela).findByText('Use um valor de 0 a 99,9.')).toBeInTheDocument();
    const peso = within(janela).getByLabelText('Peso unitário');
    digitar(peso, '0');
    fireEvent.blur(peso);
    expect(await within(janela).findByText('Use um valor maior que zero.')).toBeInTheDocument();
    clicar(within(janela).getByRole('button', { name: 'Salvar' }));
    expect(chamadasDe('produtos', 'salvar')).toHaveLength(0);
    expect([guardado()?.percentualVenda, guardado()?.pesoUnitario]).toEqual([80, 70]);
  });

  it('Fechar fecha a janela', async () => {
    const { janela } = await abrirJanela();
    clicar(fecharDoRodape(janela));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByRole('button', { name: new RegExp(`^${NOME}(?!.*: disponibilidade$)`) })).toBeInTheDocument();
  });

  it('"Abrir receita" é um link para a receita no sistema de sempre, em outra aba; sem receita, não aparece', async () => {
    const { janela } = await abrirJanela();
    const link = within(janela).getByRole('link', { name: 'Abrir receita' });
    expect(link).toHaveAttribute('href', ENDERECO_DA_RECEITA);
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    cleanup();
    servidor.produtos = servidor.produtos.map((p) => (p.id === TORTA ? { ...p, receitaId: undefined } : p));
    const outra = await abrirJanela();
    expect(within(outra.janela).queryByRole('link', { name: 'Abrir receita' })).toBeNull();
  });
});

// ================= salvar manual, rascunho e aviso de sair (produtos-salvar-novos-esgotados) =================

describe('Produto: salvar manual na janela', () => {
  it('o rascunho muda os valores calculados sem gravar; Salvar relê o produto do servidor e grava só o que mudou', async () => {
    const { janela } = await abrirJanela();
    const salvar = within(janela).getByRole('button', { name: 'Salvar' });
    expect(salvar).toBeDisabled();
    digitar(within(janela).getByLabelText('% de venda'), '75');
    // 30,88 / 0,25 + 10 = 133,52, já no rascunho
    expect(valorNaJanela(janela, 'Venda', 'Valor total unitário')).toBe('R$ 133,52');
    expect(salvar).toBeEnabled();
    expect(guardado()?.percentualVenda).toBe(80);

    // Outra pessoa (no sistema de sempre) mudou o peso enquanto a janela estava aberta: Salvar não o desfaz.
    servidor.produtos = servidor.produtos.map((p) => (p.id === TORTA ? { ...p, pesoUnitario: 90 } : p));
    servidor.chamadas = [];
    clicar(salvar);
    await waitFor(() => expect(guardado()?.percentualVenda).toBe(75));
    const p = guardado()!;
    expect(p.pesoUnitario).toBe(90);
    expect(p.porPax).toBe(1);
    expect(p.custo).toBe(30.88);
    // releu antes de gravar (listar vem antes de salvar)
    const ordem = servidor.chamadas.filter((c) => c.grupo === 'produtos').map((c) => c.metodo);
    expect(ordem.indexOf('listar')).toBeGreaterThanOrEqual(0);
    expect(ordem.indexOf('listar')).toBeLessThan(ordem.indexOf('salvar'));
    expect(await within(janela).findByText('Salvo')).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: NOME })).toBeInTheDocument();
    await waitFor(() => expect(within(janela).getByRole('button', { name: 'Salvar' })).toBeDisabled());
  });

  it('valor inválido no rascunho mostra a mensagem e Salvar não grava', async () => {
    const { janela } = await abrirJanela();
    digitar(within(janela).getByLabelText('% de venda'), '100');
    clicar(within(janela).getByRole('button', { name: 'Salvar' }));
    expect(await within(janela).findByText('Use um valor de 0 a 99,9.')).toBeInTheDocument();
    expect(guardado()?.percentualVenda).toBe(80);
  });

  it('o servidor recusar mostra a mensagem dele no alto da janela', async () => {
    const { janela } = await abrirJanela();
    digitar(within(janela).getByLabelText('% de venda'), '75');
    fetchFalso.mockImplementationOnce(async () => erro('Preço fora da regra.')); // a releitura do produto
    clicar(within(janela).getByRole('button', { name: 'Salvar' }));
    expect(await within(janela).findByText('Preço fora da regra.')).toBeInTheDocument();
    expect(guardado()?.percentualVenda).toBe(80);
  });

  it('fechar com mudanças pergunta; "Continuar editando" mantém a janela e o rascunho', async () => {
    const { janela } = await abrirJanela();
    digitar(within(janela).getByLabelText('Peso unitário'), '80');
    clicar(fecharDoRodape(janela));
    const aviso = await screen.findByRole('alertdialog', { name: 'Deseja sair sem salvar?' });
    clicar(within(aviso).getByRole('button', { name: 'Continuar editando' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(screen.getByRole('dialog', { name: NOME })).toBeInTheDocument();
    expect(within(janela).getByLabelText('Peso unitário')).toHaveValue(80);
  });

  it('Esc também pergunta', async () => {
    const { janela } = await abrirJanela();
    digitar(within(janela).getByLabelText('Por PAX'), '2');
    fireEvent.keyDown(janela, { key: 'Escape' });
    const aviso = await screen.findByRole('alertdialog', { name: 'Deseja sair sem salvar?' });
    clicar(within(aviso).getByRole('button', { name: 'Continuar editando' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(screen.getByRole('dialog', { name: NOME })).toBeInTheDocument();
  });

  it('"Sair sem salvar" fecha e descarta o rascunho', async () => {
    const { janela } = await abrirJanela();
    digitar(within(janela).getByLabelText('% de venda'), '75');
    await escolherEmbalagem(janela, 'Sem embalagem');
    clicar(fecharDoRodape(janela));
    const aviso = await screen.findByRole('alertdialog', { name: 'Deseja sair sem salvar?' });
    clicar(within(aviso).getByRole('button', { name: 'Sair sem salvar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect([guardado()?.percentualVenda, guardado()?.embalagemId]).toEqual([80, 'embalagem-da-planilha']);
    clicar(screen.getByRole('button', { name: new RegExp(`^${NOME}(?!.*: disponibilidade$)`) }));
    const outra = await screen.findByRole('dialog', { name: NOME });
    expect(within(outra).getByLabelText('% de venda')).toHaveValue(80);
  });

  it('fechar sem mudanças não pergunta', async () => {
    const { janela } = await abrirJanela();
    clicar(fecharDoRodape(janela));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });
});

// ================= o cadastro (adm/produtos-cadastro.test.tsx) =================

describe('Produto: o cadastro na janela', () => {
  it('descrição, peso, pessoas e unidade de venda se gravam em Salvar; o preço e o custo da planilha não mudam', async () => {
    const { janela } = await abrirJanela();
    expect(within(janela).getByRole('radio', { name: /Preço calculado/ })).toBeChecked();
    expect(within(janela).getByText(/Pela conta da planilha:/)).toHaveTextContent(/R\$\s164,40/);
    expect(within(janela).getByText(/Valor calculado:/)).toHaveTextContent(/R\$\s164,40/);
    digitar(within(janela).getByLabelText('Descrição'), 'Massa amanteigada');
    digitar(within(janela).getByLabelText('Peso ou quantidade'), '1,2 kg');
    digitar(within(janela).getByLabelText('Serve quantas pessoas'), '10');
    expect(within(janela).getByLabelText('Unidade de venda')).toHaveValue('');
    digitar(within(janela).getByLabelText('Unidade de venda'), 'bandeja');
    expect(guardado()?.descricao).toBeUndefined(); // nada gravado antes de Salvar
    clicar(within(janela).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(guardado()).toMatchObject({ descricao: 'Massa amanteigada', pesoOuQuantidade: '1,2 kg', servePessoas: 10, unidadeDeVenda: 'bandeja' }));
    const p = guardado()!;
    expect([p.custo, p.percentualVenda, p.porPax, p.modoDePreco, p.criadoNoAdm]).toEqual([30.88, 80, 1, undefined, undefined]);
    clicar(fecharDoRodape(janela));
    const linha = await screen.findByRole('button', { name: new RegExp(`^${NOME}(?!.*: disponibilidade$)`) });
    await waitFor(() => expect(linha).toHaveTextContent(/R\$\s164,40/));
  });

  it('trocar para Preço informado vende pelo valor digitado', async () => {
    const { janela } = await abrirJanela();
    clicar(within(janela).getByRole('radio', { name: /Preço informado/ }));
    digitar(within(janela).getByLabelText('Preço de venda (R$)'), '150');
    clicar(within(janela).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(guardado()).toMatchObject({ modoDePreco: 'informado', precoInformado: 150 }));
    clicar(fecharDoRodape(janela));
    const linha = await screen.findByRole('button', { name: new RegExp(`^${NOME}(?!.*: disponibilidade$)`) });
    await waitFor(() => expect(linha).toHaveTextContent(/R\$\s150,00/));
  });

  it('produto cadastrado à mão não tem as seções da planilha e passa a vender quando recebe o preço informado', async () => {
    servidor.produtos = [
      ...servidor.produtos,
      { id: 'torta-nova', nome: 'Torta Nova', categoria: 'Tortas', disponibilidade: 'oculto', embalagemId: '', modoDePreco: 'calculado', criadoNoAdm: true } as Produto,
    ];
    const { janela } = await abrirJanela('Torta Nova');
    expect(within(janela).queryByRole('region', { name: 'Custo e margem' })).toBeNull();
    clicar(within(janela).getByRole('radio', { name: /Preço informado/ }));
    digitar(within(janela).getByLabelText('Preço de venda (R$)'), '90');
    abrirMenu(within(janela).getByLabelText('Disponibilidade'));
    clicar(await screen.findByRole('menuitemcheckbox', { name: 'À venda' }));
    clicar(within(janela).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(guardado('torta-nova')).toMatchObject({ modoDePreco: 'informado', precoInformado: 90, disponibilidade: 'a-venda' }));
  });

  it('recusa na hora o arquivo de tipo errado, a foto ou o vídeo grande demais e a quinta foto, com mensagem clara', async () => {
    const { janela } = await abrirJanela();
    enviar(within(janela).getByLabelText('Adicionar fotos'), foto('a.gif', 'image/gif'));
    expect(await within(janela).findByText('Envie fotos JPG, PNG ou WEBP.')).toBeInTheDocument();
    const grande = foto('pesada.png');
    Object.defineProperty(grande, 'size', { value: 1024 * 1024 + 1 });
    enviar(within(janela).getByLabelText('Adicionar fotos'), grande);
    expect(await within(janela).findByText('Cada foto pode ter até 1 MB.')).toBeInTheDocument();
    enviar(within(janela).getByLabelText('Adicionar fotos'), foto('1.png'), foto('2.png'), foto('3.png'), foto('4.png'), foto('5.png'));
    expect(await within(janela).findByText('Um produto pode ter até 4 fotos.')).toBeInTheDocument();
    enviar(within(janela).getByLabelText('Adicionar vídeo'), new File(['v'], 'filme.mov', { type: 'video/quicktime' }));
    expect(await within(janela).findByText('Envie o vídeo em MP4 ou WEBM.')).toBeInTheDocument();
    const longo = new File(['v'], 'longo.mp4', { type: 'video/mp4' });
    Object.defineProperty(longo, 'size', { value: TAMANHO_MAXIMO_DO_VIDEO + 1 });
    enviar(within(janela).getByLabelText('Adicionar vídeo'), longo);
    expect(await within(janela).findByText('O vídeo pode ter até 20 MB.')).toBeInTheDocument();
    expect(within(janela).queryByRole('img', { name: /^Foto/ })).toBeNull();
    expect(within(janela).getByRole('button', { name: 'Salvar' })).toBeDisabled(); // nada mudou
  });

  it('o vídeo por link: link não reconhecido avisa; o do YouTube é reconhecido, desliga o arquivo e fica guardado como provedor e id', async () => {
    const { janela } = await abrirJanela();
    const link = within(janela).getByLabelText('Ou o link do vídeo (YouTube ou Vimeo)');
    digitar(link, 'https://www.tiktok.com/@buffet/video/1');
    fireEvent.blur(link);
    expect(await within(janela).findByText('Link de vídeo não reconhecido. Use um link do YouTube ou do Vimeo.')).toBeInTheDocument();
    digitar(link, 'https://youtu.be/dQw4w9WgXcQ');
    expect(within(janela).getByText('Vídeo do YouTube reconhecido.')).toBeInTheDocument();
    expect(within(janela).getByLabelText('Adicionar vídeo')).toBeDisabled();
    clicar(within(janela).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(guardado()?.videoExterno).toEqual({ provedor: 'youtube', id: 'dQw4w9WgXcQ' }));
  });

  it('produto antigo com mais fotos e vídeos: tudo continua, o que passa do limite fica marcado, com o aviso; salvar outra coisa não apaga nada', async () => {
    const antigas = Array.from({ length: 6 }, (_, i) => ({ id: `antiga-${i}`, tipo: 'image/png' }));
    const videos = [{ id: 'video-a', tipo: 'video/mp4' }, { id: 'video-b', tipo: 'video/mp4' }, { id: 'video-c', tipo: 'video/mp4' }];
    servidor.produtos = servidor.produtos.map((p) => (p.id === TORTA ? { ...p, fotos: antigas, videos } : p));
    const { janela } = await abrirJanela();
    expect(within(janela).getByText('Este produto tem 6 fotos; a vitrine mostra as 4 primeiras.')).toBeInTheDocument();
    expect(within(janela).getByText('Este produto tem 3 vídeos; a vitrine mostra só o primeiro.')).toBeInTheDocument();
    expect(janela.querySelectorAll('[data-fora-da-vitrine]')).toHaveLength(2 + 2);
    expect(within(janela).getByLabelText('Adicionar fotos')).toBeDisabled();
    digitar(within(janela).getByLabelText('Descrição'), 'Nova.');
    clicar(within(janela).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(guardado()?.descricao).toBe('Nova.'));
    expect(guardado()?.fotos).toHaveLength(6);
    expect(guardado()?.videos).toEqual(videos);
    clicar(within(janela).getByRole('button', { name: 'Remover foto 6' }));
    clicar(within(janela).getByRole('button', { name: 'Remover foto 5' }));
    expect(within(janela).queryByText(/Este produto tem \d fotos/)).toBeNull();
  });
});

// ================= os casos que faltavam de adm/produtos-cadastro.test.tsx =================

/** Abre a lista e a janela "Novo produto" (só o ADM a tem). */
async function abrirNovo() {
  const t = montar('/encomendas/produtos');
  await esperarOPapel(t.qc);
  clicar(await screen.findByRole('button', { name: 'Novo produto' }));
  const janela = await screen.findByRole('dialog', { name: 'Novo produto' });
  return { ...t, janela };
}

/** Escolhe `nome` numa lista suspensa (FiltroDropdown) pelo rótulo do campo. */
async function escolherNaLista(janela: HTMLElement, rotulo: string, nome: string | RegExp) {
  abrirMenu(within(janela).getByLabelText(rotulo));
  clicar(await screen.findByRole('menuitemcheckbox', { name: nome }));
}

const SEM_RECEITA = 'Este produto não tem receita, então o custo não foi calculado. Ele pode ir para a vitrine mesmo assim.';

describe('Produto: o cadastro, os casos que faltavam', () => {
  it('sem foto, o espaço das fotos mostra "Enviar foto", que é a mesma escolha de arquivo de "Adicionar fotos"; com foto, some', async () => {
    const { janela } = await abrirJanela();
    const quadro = within(janela).getByText('Enviar foto');
    expect(quadro.closest('[data-enviar-foto]')).not.toBeNull();
    expect(within(janela).getByLabelText('Enviar foto')).toBe(within(janela).getByLabelText('Adicionar fotos'));
    enviar(within(janela).getByLabelText('Enviar foto'), foto('rabanada.png'));
    expect(await within(janela).findByRole('img', { name: `Foto 1 de ${NOME}` })).toBeInTheDocument();
    expect(within(janela).queryByText('Enviar foto')).toBeNull();
  });

  it('as categorias são as da lista do buffet: a nova é oferecida, vem primeiro e é a escolhida de começo', async () => {
    servidor.categorias = ['Bebidas', ...CATEGORIAS];
    const { janela } = await abrirNovo();
    const categoria = within(janela).getByLabelText('Categoria');
    expect(categoria).toHaveTextContent('Bebidas');
    abrirMenu(categoria);
    await screen.findByRole('menuitemcheckbox', { name: 'Bebidas' });
    expect(screen.getAllByRole('menuitemcheckbox').map((o) => o.textContent)).toEqual(['Bebidas', 'Tortas', 'Saladas', 'Pratos Principais', 'Acompanhamentos', 'Sobremesas']);
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    digitar(within(janela).getByLabelText('Nome'), 'Suco de uva');
    digitar(within(janela).getByLabelText('Preço de venda (R$)'), '12');
    clicar(within(janela).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(servidor.produtos.find((p) => p.nome === 'Suco de uva')).toMatchObject({ categoria: 'Bebidas' }));
  });

  it('o produto antigo com uma categoria fora da lista mantém a categoria dele na janela, oferecida por último', async () => {
    servidor.categorias = ['Saladas', 'Pratos Principais', 'Acompanhamentos', 'Sobremesas'];
    const { janela } = await abrirJanela();
    const categoria = within(janela).getByLabelText('Categoria');
    expect(categoria).toHaveTextContent('Tortas');
    abrirMenu(categoria);
    await screen.findByRole('menuitemcheckbox', { name: 'Tortas' });
    expect(screen.getAllByRole('menuitemcheckbox').map((o) => o.textContent)).toEqual(['Saladas', 'Pratos Principais', 'Acompanhamentos', 'Sobremesas', 'Tortas']);
  });

  it('os produtos de hoje, sem foto, não mostram pendência de foto e salvam os outros campos', async () => {
    const { janela } = await abrirJanela();
    expect(screen.queryAllByText('Sem Foto')).toHaveLength(0);
    expect(within(janela).queryByText(/Ainda Não Tem Foto/i)).toBeNull();
    expect(within(janela).queryByText(/Obrigatória/)).toBeNull();
    digitar(within(janela).getByLabelText('Descrição'), 'Massa amanteigada');
    clicar(within(janela).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(guardado()).toMatchObject({ descricao: 'Massa amanteigada' }));
  });

  it('aviso de custo na vitrine: sem receita só informa (e deixa salvar); com Fora da vitrine não mostra', async () => {
    const { janela } = await abrirNovo();
    expect(within(janela).getByText(SEM_RECEITA)).toBeInTheDocument();
    await escolherNaLista(janela, 'Disponibilidade', 'Fora da vitrine');
    expect(within(janela).queryByText(SEM_RECEITA)).toBeNull();
    await escolherNaLista(janela, 'Disponibilidade', 'À venda');
    expect(within(janela).getByText(SEM_RECEITA)).toBeInTheDocument();
    // o aviso não bloqueia: o produto sem receita, com preço informado, vai à venda
    digitar(within(janela).getByLabelText('Nome'), 'Pavê Sem Receita');
    digitar(within(janela).getByLabelText('Preço de venda (R$)'), '60');
    clicar(within(janela).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(servidor.produtos.find((p) => p.nome === 'Pavê Sem Receita')).toMatchObject({ disponibilidade: 'a-venda', precoInformado: 60 }));
  });

  it('aviso de custo na vitrine: com receita mostra "Valor calculado" igual ao Preço de venda da conta aberta; Fora da vitrine não mostra', async () => {
    const { janela } = await abrirNovo();
    clicar(within(janela).getByRole('radio', { name: /Preço calculado/ }));
    await escolherNaLista(janela, 'Receita', /torta mousse/i);
    digitar(within(janela).getByLabelText('% de venda'), '40');
    const conta = await within(janela).findByRole('region', { name: 'Conta do preço de venda' });
    expect(within(conta).getByText('Custo da receita').nextSibling).toHaveTextContent(/R\$\s78,75/);
    expect(within(conta).getByText('Preço sem embalagem').nextSibling).toHaveTextContent(/R\$\s131,26/);
    expect(within(conta).getByText('Embalagem').nextSibling).toHaveTextContent('Sem embalagem');
    expect(within(conta).getByText('Preço de venda').nextSibling).toHaveTextContent(/R\$\s131,26/);
    expect(within(janela).getByText(/Valor calculado:/)).toHaveTextContent(/Valor calculado:\s*R\$\s131,26/);
    expect(within(janela).queryByText(/não tem receita/)).toBeNull();
    await escolherNaLista(janela, 'Disponibilidade', 'Fora da vitrine');
    expect(within(janela).queryByText(/Valor calculado:/)).toBeNull();
  });

  it('Preço calculado: a % de venda vai de 0 a 99,9', async () => {
    const { janela } = await abrirNovo();
    digitar(within(janela).getByLabelText('Nome'), 'Torta Cara');
    clicar(within(janela).getByRole('radio', { name: /Preço calculado/ }));
    await escolherNaLista(janela, 'Receita', /torta mousse/i);
    digitar(within(janela).getByLabelText('% de venda'), '100');
    clicar(within(janela).getByRole('button', { name: 'Salvar' }));
    expect(await within(janela).findByText('Use uma % de venda de 0 a 99,9.')).toBeInTheDocument();
    expect(servidor.produtos.some((p) => p.nome === 'Torta Cara')).toBe(false);
  });

  it('duas fotos e um vídeo: gravados cada um à parte, com "Novo, pronto para salvar" antes e "Guardado" depois; remover e salvar de novo tira os arquivos', async () => {
    const { janela } = await abrirJanela();
    enviar(within(janela).getByLabelText('Adicionar fotos'), foto('a.png'), foto('b.jpg', 'image/jpeg'));
    expect(await within(janela).findAllByRole('img', { name: /^Foto \d de / })).toHaveLength(2);
    enviar(within(janela).getByLabelText('Adicionar vídeo'), new File(['video'], 'torta.mp4', { type: 'video/mp4' }));
    expect(await within(janela).findAllByText('Novo, pronto para salvar')).toHaveLength(1);
    expect(within(janela).getByText('MP4 ou WEBM, até 20 MB')).toBeInTheDocument();
    // um vídeo só: com o arquivo, o botão e o link ficam desligados
    expect(within(janela).getByLabelText('Adicionar vídeo')).toBeDisabled();
    expect(within(janela).getByLabelText('Ou o link do vídeo (YouTube ou Vimeo)')).toBeDisabled();
    expect(servidor.envios).toHaveLength(0); // nada sobe antes de Salvar

    clicar(within(janela).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(guardado()?.fotos).toHaveLength(2));
    expect(servidor.envios).toHaveLength(3);
    expect(guardado()?.fotos?.map((f) => f.tipo)).toEqual(['image/png', 'image/jpeg']);
    expect(guardado()?.videos?.map((v) => v.tipo)).toEqual(['video/mp4']);
    expect(await within(janela).findAllByText('Guardado')).toHaveLength(1);
    const segunda = guardado()!.fotos![1];

    clicar(within(janela).getByRole('button', { name: 'Remover foto 1' }));
    clicar(within(janela).getByRole('button', { name: 'Remover vídeo 1' }));
    clicar(within(janela).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(guardado()?.fotos?.map((f) => f.id)).toEqual([segunda.id]));
    expect(guardado()?.videos ?? []).toHaveLength(0);
  });
});

// ================= foto nova pelo envio (Review Focus 1) =================

describe('Produto: a janela não passa para o lado', () => {
  /** O cabeçalho na medida do espaço da janela (p-5, como a janela do pedido) e o rodapé sem as margens negativas no celular. */
  function conferir(janela: HTMLElement, titulo: string) {
    const cabecalho = within(janela).getByRole('heading', { name: titulo }).parentElement!;
    expect(cabecalho).toHaveClass('sm:-top-5', 'sm:-mx-5', 'sm:-mt-5', 'sm:px-5');
    expect(cabecalho).not.toHaveClass('sm:-mx-6');
    const rodape = within(janela).getByRole('button', { name: 'Salvar' }).closest('.border-t')!;
    expect(rodape).toHaveClass('mx-0', 'mb-0');
    expect(rodape).not.toHaveClass('-mx-4');
    // a linha da embalagem escolhida quebra em vez de alargar a tabela (a janela rolava para o lado no celular)
    const botao = within(janela).queryByRole('button', { name: /^(Trocar|Escolher embalagem)$/ });
    if (botao) expect(botao.parentElement!.parentElement).toHaveClass('flex-wrap');
  }

  it('na janela do produto', async () => {
    const { janela } = await abrirJanela();
    conferir(janela, NOME);
  });

  it('na janela "Novo produto"', async () => {
    const { janela } = await abrirNovo();
    conferir(janela, 'Novo produto');
  });
});

describe('Produto: a foto nova', () => {
  it('sobe pelo envio direto (sem o token no endereço assinado) e grava só a referência; nada fica antes de Salvar', async () => {
    const { janela } = await abrirJanela();
    expect(within(janela).getByText('Enviar foto')).toBeInTheDocument();
    enviar(within(janela).getByLabelText('Adicionar fotos'), foto('torta.png'));
    expect(await within(janela).findByRole('img', { name: `Foto 1 de ${NOME}` })).toBeInTheDocument();
    expect(servidor.envios).toHaveLength(0);
    clicar(within(janela).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(chamadasDe('produtos', 'salvar')).toHaveLength(1));
    expect(servidor.envios).toEqual([{ tipo: 'image/png', tamanho: expect.any(Number) }]);
    expect(servidor.puts).toEqual(['/e1|sem-token']);
    const [grava] = chamadasDe('produtos', 'salvar');
    expect(JSON.stringify(grava.args)).not.toContain('data:image');
    expect((grava.args[0] as Produto).fotos?.[0].conteudo).toBe('envio:e1');
    expect(await within(janela).findByText('Salvo')).toBeInTheDocument();
  });

  it('a foto guardada aparece pelo endereço da loja (montado como na origem), ao abrir e depois de Salvar a nova', async () => {
    servidor.produtos = servidor.produtos.map((p) => (p.id === TORTA ? { ...p, fotos: [{ id: 'f1', tipo: 'image/webp', miniatura: 'f1-pequena' }] } : p));
    const { janela } = await abrirJanela();
    expect(within(janela).getByRole('img', { name: `Foto 1 de ${NOME}` })).toHaveAttribute('src', `${LOJA}/api/midia/f1`);
    enviar(within(janela).getByLabelText('Adicionar fotos'), foto('nova.png'));
    expect((await within(janela).findByRole('img', { name: `Foto 2 de ${NOME}` })).getAttribute('src')).toMatch(/^data:image\//);
    clicar(within(janela).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(guardado()?.fotos).toHaveLength(2));
    const nova = guardado()!.fotos![1];
    expect(nova.conteudo).toBeUndefined();
    await waitFor(() => expect(within(janela).getByRole('img', { name: `Foto 2 de ${NOME}` })).toHaveAttribute('src', `${LOJA}/api/midia/${nova.id}`));
    expect(within(janela).getByRole('img', { name: `Foto 1 de ${NOME}` })).toHaveAttribute('src', `${LOJA}/api/midia/f1`);
  });

  it('se a subida falha, aparece a mensagem geral de salvar e nada é gravado', async () => {
    servidor.falhaNoEnvio = true;
    const { janela } = await abrirJanela();
    enviar(within(janela).getByLabelText('Adicionar fotos'), foto('torta.png'));
    await within(janela).findByRole('img', { name: `Foto 1 de ${NOME}` });
    clicar(within(janela).getByRole('button', { name: 'Salvar' }));
    // como na origem: o envio que falha cai na mensagem geral de salvar
    expect(await within(janela).findByText('Não foi possível salvar.')).toBeInTheDocument();
    expect(chamadasDe('produtos', 'salvar')).toHaveLength(0);
    expect(guardado()?.fotos).toBeUndefined();
  });
});

// ================= a página do produto (adm/produtos.test.tsx) =================

describe('Produto: a página', () => {
  it('a tabela segue as colunas da planilha, com o custo "da planilha" e o valor sugerido de venda; sem título repetido', async () => {
    await abrirPagina();
    const tabela = screen.getByRole('table');
    expect(within(tabela).getAllByRole('rowheader').map((c) => c.textContent)).toEqual([
      'UND',
      'Por PAX',
      'Qtde total',
      'Peso unitário',
      'Total',
      'FC',
      'Peso da receita',
      'Rendimento por pessoas',
      'Custo da planilha',
      'Mark up',
      '% de venda',
      'Lucro por item',
      'Custo sem embalagem',
      'Valor embalagem',
      'Valor total unitário',
      'Valor por pessoa (PAX 10)',
      'Valor sugerido de venda',
    ]);
    expect(within(tabela).getByText('da planilha')).toBeInTheDocument();
    expect(valorDaLinha('UND')).toBe('G');
    expect(valorDaLinha('Qtde total')).toBe('10');
    expect(valorDaLinha('Total')).toBe('700 g');
    expect(valorDaLinha('FC')).toBe('1');
    expect(valorDaLinha('Peso da receita')).toBe('2.450 g');
    expect(valorDaLinha('Rendimento por pessoas')).toBe('35');
    expect(valorDaLinha('Custo da planilha')).toBe('R$ 30,88');
    expect(valorDaLinha('Mark up')).toBe('5,00');
    expect(valorDaLinha('Lucro por item')).toBe('R$ 123,52');
    expect(valorDaLinha('Custo sem embalagem')).toBe('R$ 154,40');
    expect(valorDaLinha('Valor total unitário')).toBe('R$ 164,40');
    expect(valorDaLinha('Valor por pessoa (PAX 10)')).toBe('R$ 16,44');
    expect(valorDaLinha('Valor sugerido de venda')).toBe('R$ 164,40');
    expect(screen.queryByRole('heading', { level: 1 })).toBeNull();
    const pagina = document.querySelector('.max-w-7xl')!;
    expect(pagina).toHaveClass('px-4', 'md:px-8');
    expect(pagina).not.toHaveClass('mx-auto');
  });

  it('só Por PAX, Peso unitário e % de venda são editáveis na tabela (o PAX fica fora)', async () => {
    await abrirPagina();
    const tabela = screen.getByRole('table');
    expect(within(tabela).getAllByRole('spinbutton').map((c) => (c as HTMLInputElement).labels![0].textContent)).toEqual(['Por PAX', 'Peso unitário', '% de venda']);
    expect(screen.getByLabelText('PAX')).toHaveValue(10);
    expect(within(tabela).queryByLabelText('PAX')).toBeNull();
  });

  it('PAX 50 muda Qtde total e Total, e não o valor por pessoa', async () => {
    await abrirPagina();
    digitar(screen.getByLabelText('PAX'), '50');
    expect(valorDaLinha('Qtde total')).toBe('50');
    expect(valorDaLinha('Total')).toBe('3.500 g');
    expect(valorDaLinha('Valor por pessoa (PAX 10)')).toBe('R$ 16,44');
  });

  it('mudar % de venda e Salvar muda o preço; salvar não troca o custo da planilha pelo calculado', async () => {
    await abrirPagina();
    digitar(screen.getByLabelText('% de venda'), '75');
    clicar(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(guardado()?.percentualVenda).toBe(75));
    // 30,88 / 0,25 + 10 = 133,52
    await waitFor(() => expect(valorDaLinha('Valor total unitário')).toBe('R$ 133,52'));
    expect(guardado()?.custo).toBe(30.88);
    expect(await screen.findByText('Salvo')).toBeInTheDocument();
  });

  it('valor inválido mostra o erro e não grava', async () => {
    await abrirPagina();
    const pv = screen.getByLabelText('% de venda');
    digitar(pv, '100');
    fireEvent.blur(pv);
    expect(await screen.findByText('Use um valor de 0 a 99,9.')).toBeInTheDocument();
    const pax = screen.getByLabelText('Por PAX');
    digitar(pax, '0');
    fireEvent.blur(pax);
    const peso = screen.getByLabelText('Peso unitário');
    digitar(peso, '-5');
    fireEvent.blur(peso);
    expect(screen.getAllByText('Use um valor maior que zero.')).toHaveLength(2);
    expect([guardado()?.percentualVenda, guardado()?.porPax, guardado()?.pesoUnitario]).toEqual([80, 1, 70]);
  });

  it('muda Por PAX (decimal) e Peso unitário', async () => {
    await abrirPagina();
    digitar(screen.getByLabelText('Por PAX'), '1.5');
    digitar(screen.getByLabelText('Peso unitário'), '80');
    clicar(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect([guardado()?.porPax, guardado()?.pesoUnitario]).toEqual([1.5, 80]));
  });

  it('cadastrar nova embalagem pelo produto já a escolhe', async () => {
    await abrirPagina();
    clicar(screen.getByRole('button', { name: '+ Cadastrar nova embalagem' }));
    const janela = await screen.findByRole('dialog');
    digitar(within(janela).getByLabelText('Nome'), 'Caixa kraft');
    digitar(within(janela).getByLabelText('Custo (R$)'), '12');
    clicar(within(janela).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(screen.getByLabelText('Valor embalagem')).toHaveTextContent(/Caixa kraft/));
    clicar(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(guardado()?.embalagemId).toMatch(/^caixa-kraft-/));
    const nova = servidor.embalagens.find((e) => e.nome === 'Caixa kraft')!;
    expect(nova.id).toMatch(/^caixa-kraft-[0-9a-f]{6}$/);
    expect(nova.custo).toBe(12);
    expect(guardado()?.embalagemId).toBe(nova.id);
    expect(guardado()?.custo).toBe(30.88);
  });

  it('escolher outra embalagem e "Sem embalagem" gravam no produto; cada opção mostra o preço', async () => {
    servidor.embalagens = [{ ...PLANILHA }, { id: 'caixa', nome: 'Caixa', custo: 5, unidade: 'unidade' }];
    await abrirPagina();
    const seletor = screen.getByLabelText('Valor embalagem');
    expect(seletor).toHaveTextContent(/Embalagem da planilha · R\$\s10,00/);
    abrirMenu(seletor);
    expect(await screen.findByRole('menuitemcheckbox', { name: /^Embalagem da planilha · R\$\s10,00$/ })).toBeInTheDocument();
    clicar(screen.getByRole('menuitemcheckbox', { name: /^Caixa · R\$\s5,00$/ }));
    clicar(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(guardado()?.embalagemId).toBe('caixa'));
    await waitFor(() => expect(valorDaLinha('Valor total unitário')).toBe('R$ 159,40')); // 154,40 + 5
    abrirMenu(screen.getByLabelText('Valor embalagem'));
    clicar(await screen.findByRole('menuitemcheckbox', { name: 'Sem embalagem' }));
    clicar(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(guardado()?.embalagemId).toBe(''));
    await waitFor(() => expect(valorDaLinha('Valor total unitário')).toBe('R$ 154,40'));
    expect(screen.getByLabelText('Valor embalagem')).toHaveTextContent('Sem embalagem');
  });

  it('produto sem embalagem não quebra a página', async () => {
    servidor.produtos = servidor.produtos.map((p) => (p.id === TORTA ? { ...p, embalagemId: '' } : p));
    await abrirPagina();
    expect(valorDaLinha('Valor total unitário')).toBe('R$ 154,40');
  });

  it('produto que não existe mostra aviso', async () => {
    montar('/encomendas/produtos/nada');
    expect(await screen.findByText('Produto não encontrado.')).toBeInTheDocument();
  });

  it('Salvar com o aviso de sair: sair pelo link com mudanças pergunta; "Sair sem salvar" vai para a lista sem gravar', async () => {
    await abrirPagina();
    digitar(screen.getByLabelText('Por PAX'), '2');
    // recarregar ou fechar a aba também avisa
    const descarregar = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(descarregar);
    expect(descarregar.defaultPrevented).toBe(true);
    clicar(screen.getByRole('link', { name: 'Voltar' }));
    const aviso = await screen.findByRole('alertdialog', { name: 'Deseja sair sem salvar?' });
    clicar(within(aviso).getByRole('button', { name: 'Continuar editando' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(screen.getByRole('heading', { name: NOME, level: 2 })).toBeInTheDocument();
    clicar(screen.getByRole('link', { name: 'Voltar' }));
    clicar(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Sair sem salvar' }));
    expect(await screen.findByRole('button', { name: new RegExp(`^${NOME}(?!.*: disponibilidade$)`) })).toBeInTheDocument();
    expect(guardado()?.porPax).toBe(1);
  });

  it('depois de Salvar, sair pelo link não pergunta', async () => {
    await abrirPagina();
    digitar(screen.getByLabelText('% de venda'), '75');
    clicar(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(guardado()?.percentualVenda).toBe(75));
    await screen.findByText('Salvo');
    clicar(screen.getByRole('link', { name: 'Voltar' }));
    expect(await screen.findByRole('button', { name: new RegExp(`^${NOME}(?!.*: disponibilidade$)`) })).toBeInTheDocument();
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('o rascunho: sem mudança o Salvar fica desligado', async () => {
    await abrirPagina();
    expect(screen.getByRole('button', { name: 'Salvar' })).toBeDisabled();
  });
});

// ================= o papel leitura =================

describe('Produto: quem só lê', () => {
  it('a janela mostra os valores, sem Salvar, sem enviar foto, sem mexer na embalagem e com os campos só de leitura', async () => {
    servidor.papel = 'leitura';
    servidor.produtos = servidor.produtos.map((p) => (p.id === TORTA ? { ...p, fotos: [{ id: 'f1', tipo: 'image/png', miniatura: 'f1-pequena' }] } : p));
    const { janela, qc } = await abrirJanela();
    await esperarOPapel(qc);
    expect(within(janela).getByRole('img', { name: `Foto 1 de ${NOME}` })).toHaveAttribute('src', `${LOJA}/api/midia/f1`);
    expect(qc.getQueryData<{ papel: string }>(['encomendas', 'entrada', 'u1'])?.papel).toBe('leitura');
    expect(within(janela).getByText('Embalagem da planilha')).toBeInTheDocument();
    expect(valorNaJanela(janela, 'Venda', 'Valor total unitário')).toBe('R$ 164,40');
    expect(within(janela).queryByRole('button', { name: 'Salvar' })).toBeNull();
    expect(within(janela).queryByLabelText('Adicionar fotos')).toBeNull();
    expect(within(janela).queryByLabelText('Adicionar vídeo')).toBeNull();
    expect(within(janela).queryByText('Enviar foto')).toBeNull();
    expect(within(janela).queryByRole('button', { name: /^Remover foto/ })).toBeNull();
    for (const nome of ['Trocar', 'Escolher embalagem', 'Remover embalagem', '+ Cadastrar nova embalagem']) {
      expect(within(janela).queryByRole('button', { name: nome })).toBeNull();
    }
    for (const campo of within(janela).getAllByRole('spinbutton')) expect(campo).toBeDisabled();
    expect(within(janela).getByLabelText('Nome')).toBeDisabled();
    expect(within(janela).getByLabelText('Descrição')).toBeDisabled();
    expect(within(janela).getByLabelText('Categoria')).toBeDisabled();
    expect(within(janela).getByRole('link', { name: 'Abrir receita' })).toBeInTheDocument();
    // fecha direto: sem rascunho, nada a perguntar
    clicar(fecharDoRodape(janela));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(chamadasDe('produtos', 'salvar')).toHaveLength(0);
  });

  it('a página mostra a tabela, sem Salvar, sem Cadastrar nova embalagem e com os campos só de leitura', async () => {
    servidor.papel = 'leitura';
    const { qc } = await abrirPagina();
    await esperarOPapel(qc);
    expect(qc.getQueryData<{ papel: string }>(['encomendas', 'entrada', 'u1'])?.papel).toBe('leitura');
    expect(valorDaLinha('Valor total unitário')).toBe('R$ 164,40');
    expect(screen.queryByRole('button', { name: 'Salvar' })).toBeNull();
    expect(screen.queryByRole('button', { name: '+ Cadastrar nova embalagem' })).toBeNull();
    for (const campo of within(screen.getByRole('table')).getAllByRole('spinbutton')) expect(campo).toBeDisabled();
    expect(screen.getByLabelText('Valor embalagem')).toHaveTextContent(/Embalagem da planilha/);
  });
});

