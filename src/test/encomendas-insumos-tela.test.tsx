// A tela de Insumos das Encomendas dentro do Regra+ (/encomendas/insumos): os casos de adm/insumos.test.tsx (a lista, a ficha
// na janela, o preço que grava ao sair do campo, os filtros e as páginas, Novo insumo, o estoque na janela, Excluir e
// Desativar), de adm/insumos-nao-uso.test.tsx (a marca "Não uso"), de adm/inventario.test.tsx (a contagem do estoque) e os
// de Insumos de adm/celular-estoque-e-receitas.test.tsx (nada alarga a página), com um servidor de mentira no lugar do
// repositório local. O servidor de mentira devolve a FORMA REAL do repositório das Encomendas (o `ErroDeAcesso` vira 400
// `{ erro, acesso: true }`) e monta `insumos.*` e `estoque.lancar`/`estoque.inventario` com as funções reais do domínio
// (validarInsumo, atualizarInsumo, usosDoInsumo, aplicarMovimentacao, movimentacaoDoInventario). Casos novos do Regra+: o
// papel `leitura`, o "Importar planilha" (link para o sistema de sempre e o ponto `aoImportar`), a contagem que relê o saldo
// e a Lista de compras (Review Focus 2) e o botão do Inventário, que a origem esconde (04/11/2026).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ErroDeAcesso } from '@/encomendas/dominio/erros';
import { verificarInsumoNaLista, type ItemDaLista } from '@/encomendas/dominio/compras';
import { MENSAGEM_CONTADO_IGUAL, MENSAGEM_SEM_RESPONSAVEL, aplicarMovimentacao, type Movimentacao, type NovaMovimentacao } from '@/encomendas/dominio/estoque';
import {
  MENSAGEM_INSUMO_EM_USO,
  atualizarInsumo,
  chaveDoInsumo,
  insumoAtivo,
  novoInsumo,
  precoPorUnidade,
  usosDoInsumo,
  validarInsumo,
  type DadosDoInsumo,
  type Insumo,
} from '@/encomendas/dominio/insumos';
import { movimentacaoDoInventario, chaveDaLinhaDoInventario, type LinhaDoInventario } from '@/encomendas/dominio/inventario';
import { useListaDeCompras } from '@/encomendas/dados/consultas-da-producao';

vi.setConfig({ testTimeout: 20_000 });

const estado = vi.hoisted(() => ({ token: 'token-da-sessao' as string | null, inventarioNaTela: false, nomeDoPerfil: null as string | null, nomeNoMetadata: 'Dona' }));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: { auth: { getSession: async () => ({ data: { session: estado.token ? { access_token: estado.token } : null } }) } },
  cal: () => ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: estado.nomeDoPerfil === null ? null : { name: estado.nomeDoPerfil, avatar_url: null }, error: null }) }) }) }) }),
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1', user_metadata: { nome: estado.nomeNoMetadata } } }) }));
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
// o botão do Inventário está escondido na origem desde 04/11/2026 (a dona tem ajustes para depois): aqui ele liga para testar a tela
vi.mock('@/encomendas/telas/insumos/inventario-na-tela', () => ({
  get INVENTARIO_NA_TELA() {
    return estado.inventarioNaTela;
  },
}));

const { default: InsumosPage } = await import('@/pages/encomendas/InsumosPage');
const { ListaDeInsumos } = await import('@/encomendas/telas/insumos/lista-de-insumos');
const { ENDERECO_DOS_INSUMOS } = await import('@/encomendas/telas/compras/compras-regras');

// ---------- dados de teste ----------

const base: Omit<Insumo, 'id' | 'nome'> = { categoria: 'Massas', unidade: 'kg', precoPorEmbalagem: 20, quantidadeNaEmbalagem: 1, alertaQuando: 'atingir', saldo: 0, precoDefinido: true };
let contador = 0;
/** Um insumo do cadastro (com o preço de 20 por kg, da dona, a menos que `extra` diga outra coisa). */
const insumo = (nome: string, extra: Partial<Insumo> = {}): Insumo => ({ ...base, id: `i-${++contador}-${nome.toLocaleLowerCase('pt-BR').replace(/[^a-z0-9]+/g, '-')}`, nome, ...extra });
/** O item da planilha ainda sem preço (Espaguete e Penne do modelo da dona). */
const semPreco = (nome: string, extra: Partial<Insumo> = {}) => insumo(nome, { precoPorEmbalagem: 0, semPreco: true, precoDefinido: false, ...extra });
const comPrecoDeBase = (nome: string, preco: number, data = '2026-10-10', extra: Partial<Insumo> = {}) =>
  insumo(nome, { precoPorEmbalagem: preco, precoDefinido: false, precoDeBase: { fonte: 'Mercado Zeta', data }, ...extra });

// ---------- o servidor de mentira (POST /api/repositorio, GET /api/regramais/entrada) ----------

const servidor = {
  insumos: [] as Insumo[],
  movimentacoes: [] as Movimentacao[],
  /** A Lista de compras guardada: o repositório a mantém com `verificarInsumoNaLista` depois de cada lançamento. */
  listaDeCompras: [] as ItemDaLista[],
  receitas: [] as { id: string; titulo: string; blocos: []; componentes: { tipo: string; id: string }[] }[],
  papel: 'adm' as 'adm' | 'leitura',
  chamadas: [] as { grupo: string; metodo: string; args: unknown[] }[],
  falhas: new Map<string, { status: number; mensagem: string; acesso?: boolean }>(),
  /** uma vez só: a resposta de uma chamada em vez da verdadeira (para os testes de recusa por linha) */
  trocas: new Map<string, unknown>(),
  demoraDoInsumosListar: false,
};

const json = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status });
const erro = (mensagem: string, status = 400) => json({ erro: mensagem }, status);
/** Como o servidor devolve um `ErroDeAcesso` do repositório (server/app.ts da origem): 400 com `acesso: true`. */
const erroDeAcesso = (mensagem: string) => json({ erro: mensagem, acesso: true }, 400);
const chamadasDe = (grupo: string, metodo: string) => servidor.chamadas.filter((c) => c.grupo === grupo && c.metodo === metodo);
const guardado = (nome: string) => servidor.insumos.find((i) => i.nome === nome)!;
const exigir = (erros: string[]) => {
  if (erros.length) throw new ErroDeAcesso(erros.join(' '));
};
const acharInsumo = (id: string) => {
  const i = servidor.insumos.find((x) => x.id === id);
  if (!i) throw new ErroDeAcesso('Insumo não encontrado.');
  return i;
};
const guardar = (i: Insumo) => {
  servidor.insumos = servidor.insumos.some((x) => x.id === i.id) ? servidor.insumos.map((x) => (x.id === i.id ? i : x)) : [...servidor.insumos, i];
};
const ligacoes = () => ({ receitas: servidor.receitas, movimentacoes: servidor.movimentacoes, tarefas: [], listaDeCompras: servidor.listaDeCompras });
let relogio = 0;
/** `estoque.lancar` da origem: a regra é a do domínio (`aplicarMovimentacao`), o saldo e a data vão para o insumo. */
function lancar(nova: NovaMovimentacao): Movimentacao {
  const alvo = acharInsumo(nova.alvoId);
  const { movimentacao, saldo, repetida } = aplicarMovimentacao(
    { saldo: alvo.saldo, unidade: alvo.unidade, ultimaMovimentacaoEm: alvo.ultimaMovimentacaoEm },
    servidor.movimentacoes,
    nova,
    { id: `m-${++relogio}`, data: new Date(2026, 10, 1, 10, relogio).toISOString(), custoUnitario: precoPorUnidade(alvo) },
  );
  if (!repetida) {
    servidor.movimentacoes = [...servidor.movimentacoes, movimentacao];
    const novo = { ...alvo, saldo, ultimaMovimentacaoEm: movimentacao.data };
    guardar(novo);
    servidor.listaDeCompras = verificarInsumoNaLista(servidor.listaDeCompras, novo);
  }
  return movimentacao;
}

/** `estoque.inventario` da origem (repositorios.ts): uma linha por insumo, o resumo com as recusadas. */
function inventario(dados: { inventarioId: string; linhas: LinhaDoInventario[]; responsavel?: string }) {
  const inventarioId = typeof dados?.inventarioId === 'string' ? dados.inventarioId.trim() : '';
  if (!inventarioId || !Array.isArray(dados?.linhas)) throw new ErroDeAcesso('Movimentação inválida.');
  const responsavel = typeof dados.responsavel === 'string' ? dados.responsavel.trim() : '';
  if (dados.linhas.length && !responsavel) throw new ErroDeAcesso(MENSAGEM_SEM_RESPONSAVEL);
  const resumo = { ajustados: 0, iguais: 0, recusados: [] as { insumoId: string; erro: string }[] };
  for (const linha of [...new Map(dados.linhas.map((l) => [l.insumoId, l] as const)).values()]) {
    try {
      const alvo = servidor.insumos.find((i) => i.id === linha.insumoId);
      if (!alvo || !insumoAtivo(alvo) || alvo.naoUso) throw new ErroDeAcesso('Insumo não encontrado.');
      if (!servidor.movimentacoes.some((m) => m.chaveDaOperacao === chaveDaLinhaDoInventario(inventarioId, linha.insumoId))) lancar(movimentacaoDoInventario(inventarioId, linha, responsavel));
      resumo.ajustados++;
    } catch (e) {
      if (!(e instanceof ErroDeAcesso)) throw e;
      if (e.message === MENSAGEM_CONTADO_IGUAL) resumo.iguais++;
      else resumo.recusados.push({ insumoId: linha.insumoId, erro: e.message });
    }
  }
  return resumo;
}

async function repositorio(grupo: string, metodo: string, args: unknown[]): Promise<Response> {
  servidor.chamadas.push({ grupo, metodo, args });
  const quem = `${grupo}.${metodo}`;
  const falha = servidor.falhas.get(quem);
  if (falha) return falha.acesso ? erroDeAcesso(falha.mensagem) : erro(falha.mensagem, falha.status);
  const resposta = (resultado: unknown) => json(resultado === undefined ? { vazio: true, versao: 1 } : { resultado, versao: 1 });
  if (servidor.trocas.has(quem)) {
    const troca = servidor.trocas.get(quem);
    servidor.trocas.delete(quem);
    return resposta(troca);
  }
  try {
    if (quem === 'insumos.listar') {
      if (servidor.demoraDoInsumosListar) return new Promise<Response>(() => undefined);
      return resposta(servidor.insumos);
    }
    if (quem === 'insumos.salvar') {
      const dados = args[0] as DadosDoInsumo;
      const atual = dados?.id === undefined ? undefined : servidor.insumos.find((i) => i.id === dados.id);
      if (dados?.id !== undefined && !atual) throw new ErroDeAcesso('Insumo não encontrado.');
      exigir(validarInsumo(dados ?? {}, servidor.insumos));
      const salvo = atual ? atualizarInsumo(atual, dados) : novoInsumo(dados, servidor.insumos.map((i) => i.id));
      guardar(salvo);
      return resposta(salvo);
    }
    if (quem === 'insumos.usos') return resposta(usosDoInsumo(acharInsumo(String(args[0])), ligacoes()));
    if (quem === 'insumos.excluir') {
      const alvo = acharInsumo(String(args[0]));
      if (usosDoInsumo(alvo, ligacoes()).length) throw new ErroDeAcesso(MENSAGEM_INSUMO_EM_USO);
      servidor.insumos = servidor.insumos.filter((i) => i.id !== alvo.id);
      return resposta(undefined);
    }
    if (quem === 'insumos.definirAtivo') {
      const alvo = acharInsumo(String(args[0]));
      const { ativo: _marca, ...semMarca } = alvo;
      const salvo: Insumo = args[1] === false ? { ...semMarca, ativo: false } : semMarca;
      guardar(salvo);
      return resposta(salvo);
    }
    if (quem === 'estoque.movimentacoes') {
      const filtro = args[0] as { alvo?: string; alvoId?: string } | undefined;
      return resposta([...servidor.movimentacoes].filter((m) => (filtro?.alvo === undefined || m.alvo === filtro.alvo) && (filtro?.alvoId === undefined || m.alvoId === filtro.alvoId)).reverse());
    }
    if (quem === 'estoque.lancar') return resposta(lancar(args[0] as NovaMovimentacao));
    if (quem === 'estoque.inventario') return resposta(inventario(args[0] as Parameters<typeof inventario>[0]));
    if (quem === 'compras.listar') return resposta(servidor.listaDeCompras);
    if (quem === 'preparos.listar') return resposta([]);
    if (quem === 'receitas.listar') return resposta([]);
    if (quem === 'produtos.listar') return resposta([]);
    if (quem === 'precos.obter') return resposta({});
  } catch (e) {
    if (e instanceof ErroDeAcesso) return erroDeAcesso(e.message);
    throw e;
  }
  return erro(`Método desconhecido: ${quem}`, 404);
}

const fetchFalso = vi.fn(async (url: string, init?: RequestInit) => {
  const caminho = new URL(url).pathname;
  if (caminho === '/api/regramais/entrada') return json({ loja: { id: 'l1', nome: 'Festa Salva', endereco: 'menu.festasalva.com.br/festa-salva' }, papel: servidor.papel, plataforma: false });
  if (caminho === '/api/repositorio') {
    const { grupo, metodo, args } = JSON.parse(String(init?.body));
    return repositorio(grupo, metodo, args);
  }
  return erro('Não encontrado.', 404);
});

// ---------- montagem e atalhos ----------

/** O que a Lista de compras mostraria: um observador da mesma consulta (os alertas do estoque), para ver a releitura. */
function AlertasDaListaDeCompras() {
  const { data } = useListaDeCompras();
  return <p data-testid="alertas">{data ? `${data.length} alertas` : 'lendo'}</p>;
}

function montar(opcoes: { aoImportar?: () => void; hoje?: Date; comAlertas?: boolean } = {}) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const tela = render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/encomendas/insumos']}>
        {opcoes.comAlertas && <AlertasDaListaDeCompras />}
        {opcoes.aoImportar || opcoes.hoje ? <ListaDeInsumos aoImportar={opcoes.aoImportar} hoje={opcoes.hoje} /> : <InsumosPage />}
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return { ...tela, qc };
}

const esperarOPapel = (qc: QueryClient) => waitFor(() => expect(qc.getQueryState(['encomendas', 'entrada', 'u1'])?.status).toBe('success'));
const digitar = (el: HTMLElement, texto: string) => fireEvent.change(el, { target: { value: texto } });
const clicar = (el: Element) => fireEvent.click(el);
const abrirMenu = (botao: HTMLElement) => fireEvent.keyDown(botao, { key: 'Enter' }); // o jsdom não tem PointerEvent de verdade
const escolherNoMenu = (nome: string) => fireEvent.click(screen.getAllByRole('menuitemcheckbox').find((o) => o.textContent === nome) as HTMLElement);
const opcoesDoMenu = () => screen.getAllByRole('menuitemcheckbox').map((o) => o.textContent);

const lista = () => screen.getByRole('list', { name: 'Insumos' });
const escapar = (texto: string) => texto.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** O botão da linha deste insumo (o nome vem primeiro; depois, o preço). */
const botaoDe = (nome: string) => within(lista()).getByRole('button', { name: new RegExp(`^${escapar(nome)}\\b`) });
const linhaDe = (nome: string) => botaoDe(nome).closest('li') as HTMLElement;
const nomesNaLista = () => [...lista().querySelectorAll(':scope > li')].map((li) => (li.querySelector('button > span') as HTMLElement).textContent);
const campoDaBusca = () => screen.getByRole('searchbox', { name: 'Buscar por nome ou código' });
const buscar = (texto: string) => digitar(campoDaBusca(), texto);
const grupo = (nome: RegExp) => within(screen.getByRole('navigation', { name: 'Grupos' })).getByRole('button', { name: nome });
const campoDaCategoria = () => screen.getByRole('combobox', { name: 'Categoria' });
const contagem = () => screen.getByLabelText('Contagem');
const janelaDe = (nome: string) => within(screen.getByRole('dialog', { name: nome }));
const dado = (onde: ReturnType<typeof within>, rotulo: string) => onde.getByText(rotulo, { selector: 'dt' }).nextElementSibling as HTMLElement;
const campoDoPreco = (nome: string) => screen.getByRole('textbox', { name: `Preço de compra por unidade: ${nome}` });
const saldoDe = (nome: string) => janelaDe(nome).getByRole('region', { name: 'Estoque' }).querySelector('[data-saldo]') as HTMLElement;

/** Abre a tela (como ADM) e espera a lista e o papel. */
async function abrir(opcoes: Parameters<typeof montar>[0] = {}) {
  const tela = montar(opcoes);
  await screen.findByRole('navigation', { name: 'Grupos' });
  await esperarOPapel(tela.qc);
  return tela;
}
const fecharJanela = async () => {
  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
};

beforeEach(() => {
  contador = 0;
  relogio = 0;
  servidor.insumos = [];
  servidor.movimentacoes = [];
  servidor.receitas = [];
  servidor.listaDeCompras = [];
  servidor.papel = 'adm';
  servidor.chamadas = [];
  servidor.falhas = new Map();
  servidor.trocas = new Map();
  servidor.demoraDoInsumosListar = false;
  fetchFalso.mockClear();
  estado.token = 'token-da-sessao';
  estado.inventarioNaTela = false;
  estado.nomeDoPerfil = null;
  estado.nomeNoMetadata = 'Dona';
  sessionStorage.clear();
  vi.stubGlobal('fetch', fetchFalso);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  sessionStorage.clear();
});

// ================= a lista limpa =================

describe('Insumos: a lista limpa', () => {
  it('a página não tem título no corpo (o cabeçalho do Regra+ mostra) e a coluna fica na esquerda', async () => {
    servidor.insumos = [insumo('Farinha Zeta')];
    const { container } = await abrir();
    expect(screen.queryByRole('heading', { level: 1 })).toBeNull();
    expect((container.firstElementChild as HTMLElement).className).toMatch(/max-w-7xl/);
    expect((container.firstElementChild as HTMLElement).className).toMatch(/px-4/);
    expect((container.firstElementChild as HTMLElement).className).toMatch(/md:px-8/);
    expect((container.firstElementChild as HTMLElement).className).not.toMatch(/mx-auto/);
  });

  it('cada linha mostra só a Descrição e o Preço de compra, sem ponto colorido; a linha abre uma janela', async () => {
    servidor.insumos = [comPrecoDeBase('Espaguete zeta', 6.98, '2026-10-10', { fc: 1.02, codigo: 'MPZT001' }), comPrecoDeBase('Penne zeta', 6), semPreco('Licor zeta', { unidade: 'und' })];
    await abrir();
    buscar('zeta');
    expect(nomesNaLista()).toEqual(['Espaguete zeta', 'Licor zeta', 'Penne zeta']);
    // o ponto colorido antes do preço saiu (16/10/2026): o Preço de Referência fica dito na janela
    expect(linhaDe('Espaguete zeta')).toHaveTextContent(/^Espaguete zetaR\$ 6,98 \/ kg$/);
    expect(linhaDe('Espaguete zeta').querySelector('[data-preco-de-referencia]')).toBeNull();
    expect(linhaDe('Espaguete zeta').querySelector('[data-preco] .rounded-full')).toBeNull();
    expect(linhaDe('Penne zeta')).toHaveTextContent(/R\$ 6,00 \/ kg$/);
    expect(linhaDe('Licor zeta')).toHaveTextContent(/^Licor zetaSem preço$/);
    for (const nome of ['Espaguete zeta', 'Licor zeta', 'Penne zeta']) {
      const linha = linhaDe(nome);
      expect(within(linha).getAllByRole('button')).toHaveLength(1);
      expect(linha.querySelectorAll('input, select, textarea')).toHaveLength(0);
      expect(linha).not.toHaveTextContent(/MPZT|FC|Rendimento|Custo/);
      expect(botaoDe(nome)).toHaveAttribute('aria-haspopup', 'dialog');
    }
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('a lista é de linhas em cartão que descem no celular, com o cabeçalho só visual; nada alarga a página', async () => {
    servidor.insumos = [insumo('Farinha de Trigo Especial Tipo 1 para Massas Folhadas de Natal')];
    await abrir();
    const cartao = within(lista()).getByRole('button', { name: /^Farinha de Trigo Especial/ }).closest('li')!;
    expect(cartao).toBeInTheDocument();
    expect(lista().previousElementSibling).toHaveAttribute('aria-hidden');
    // o nome corta com reticências dentro da linha e o preço não encolhe; nenhum pai da lista rola para o lado
    expect(within(cartao).getByText(/^Farinha de Trigo Especial/).className).toMatch(/truncate/);
    for (let el: HTMLElement | null = lista(); el && el !== document.body; el = el.parentElement) expect(el.className).not.toMatch(/overflow-x-(auto|scroll)|min-w-\[\d|w-max/);
  });

  it('o cartão do aviso dos preços fica em destaque, com a data da referência; a contagem diz quantos itens há e quantos estão sem preço', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 9, 20, 12));
    servidor.insumos = [comPrecoDeBase('Penne zeta', 6, '2026-10-10'), semPreco('Espaguete zeta')];
    const { qc } = montar();
    await screen.findByRole('list', { name: 'Insumos' });
    await esperarOPapel(qc);
    const aviso = screen.getByRole('note', { name: 'Aviso dos preços' });
    expect(aviso).toHaveTextContent('Os preços são uma base. Ajuste o valor de cada insumo conforme a sua região.');
    expect(aviso).toHaveTextContent('Preço de referência. Atualizado em 10/10/2026.');
    expect(aviso).not.toHaveTextContent('Referência com mais de 30 dias.');
    expect(aviso.className).toMatch(/rounded-xl/);
    expect(aviso.querySelector('svg')).not.toBeNull();
    expect(contagem()).toHaveTextContent('2 itens, 1 sem preço');
  });

  it('passados 30 dias da referência, o cartão muda de tom e pede para conferir os valores da região', async () => {
    servidor.insumos = [comPrecoDeBase('Penne zeta', 6, '2026-10-10')];
    await abrir({ hoje: new Date(2026, 10, 15, 12) });
    const antigo = screen.getByRole('note', { name: 'Aviso dos preços' });
    expect(antigo).toHaveTextContent('Atualizado em 10/10/2026.');
    expect(antigo).toHaveTextContent('Referência com mais de 30 dias. Confira os valores da sua região.');
    expect(antigo).toHaveAttribute('data-antiga', 'true');
  });

  it('sem preço de referência nenhum, o cartão diz isso', async () => {
    servidor.insumos = [insumo('Farinha Zeta')];
    await abrir();
    expect(screen.getByRole('note', { name: 'Aviso dos preços' })).toHaveTextContent('Nenhum preço de referência em uso.');
  });

  it('o OK dentro do cartão esconde o aviso, e ele não volta ao abrir a tela de novo na mesma sessão', async () => {
    servidor.insumos = [comPrecoDeBase('Penne zeta', 6)];
    const primeira = await abrir();
    clicar(within(screen.getByRole('note', { name: 'Aviso dos preços' })).getByRole('button', { name: 'OK' }));
    expect(screen.queryByRole('note', { name: 'Aviso dos preços' })).toBeNull();
    primeira.unmount();
    await abrir();
    expect(screen.queryByRole('note', { name: 'Aviso dos preços' })).toBeNull();
  });

  it('o botão Inventário fica escondido (04/11/2026, a pedido da dona); Importar planilha continua e aponta para o sistema de sempre', async () => {
    servidor.insumos = [insumo('Farinha Zeta')];
    await abrir();
    expect(screen.queryByRole('button', { name: 'Inventário' })).toBeNull();
    const importar = screen.getByRole('link', { name: 'Importar planilha' });
    expect(importar).toHaveAttribute('href', ENDERECO_DOS_INSUMOS);
    expect(importar).toHaveAttribute('target', '_blank');
    expect(importar).toHaveAttribute('rel', expect.stringContaining('noopener'));
  });

  it('o ponto único `aoImportar` troca o link pelo botão', async () => {
    servidor.insumos = [insumo('Farinha Zeta')];
    const aoImportar = vi.fn();
    await abrir({ aoImportar });
    expect(screen.queryByRole('link', { name: 'Importar planilha' })).toBeNull();
    clicar(screen.getByRole('button', { name: 'Importar planilha' }));
    expect(aoImportar).toHaveBeenCalledTimes(1);
  });

  it('erro ao carregar avisa', async () => {
    servidor.falhas.set('insumos.listar', { status: 500, mensagem: 'sem conexão' });
    montar();
    expect(await screen.findByText('Não foi possível carregar os insumos.')).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Insumos' })).toBeNull();
  });

  it('sem nenhum insumo, a lista diz isso', async () => {
    montar();
    expect(await screen.findByText('Nenhum insumo cadastrado.')).toBeInTheDocument();
  });
});

describe('Insumos: a organização da lista', () => {
  it('a busca põe primeiro o nome igual e os que começam pelo termo; também acha pelo código', async () => {
    servidor.insumos = [
      insumo('Biscoito zeta de tomate', { categoria: 'Secos' }),
      insumo('Tomate italiano', { categoria: 'Hortifruti' }),
      insumo('Tomate', { categoria: 'Hortifruti', codigo: 'TOM001' }),
    ];
    await abrir();
    buscar('tomate');
    const nomes = nomesNaLista();
    expect(nomes[0]).toBe('Tomate');
    expect(nomes.indexOf('Tomate italiano')).toBeLessThan(nomes.indexOf('Biscoito zeta de tomate'));
    buscar('tom001');
    expect(nomesNaLista()).toEqual(['Tomate']);
    buscar('nada com este nome');
    expect(screen.getByText('Nenhum insumo encontrado.')).toBeInTheDocument();
  });

  it('grupos principais com a contagem; categoria exata com busca; subcategoria e os filtros de preço e de estoque', async () => {
    servidor.insumos = [
      semPreco('Espaguete zeta'),
      comPrecoDeBase('Penne zeta', 6),
      semPreco('Licor zeta', { categoria: 'Bebidas alc', subcategoria: 'Licores', unidade: 'und' }),
      insumo('Zeta no Mínimo', { estoqueMinimo: 200, saldo: 200, unidade: 'g', ultimaMovimentacaoEm: '2026-10-01T10:00:00.000Z' }),
    ];
    await abrir();
    expect(grupo(/^Todos/)).toHaveAttribute('aria-pressed', 'true');
    expect(grupo(/^Secos e mercearia/)).toHaveTextContent('Secos e mercearia3');
    expect(grupo(/^Bebidas/)).toHaveTextContent('Bebidas1');
    expect(screen.queryByRole('button', { name: /^Congelados/ })).toBeNull();
    clicar(grupo(/^Secos e mercearia/));
    expect(grupo(/^Secos e mercearia/)).toHaveAttribute('aria-pressed', 'true');
    expect(nomesNaLista()).toEqual(['Espaguete zeta', 'Penne zeta', 'Zeta no Mínimo']);
    // a categoria exata: as sugestões são as do grupo escolhido
    expect(campoDaCategoria()).toHaveAttribute('placeholder', 'Categorias de secos e mercearia');
    const sugestoes = document.getElementById(campoDaCategoria().getAttribute('list')!)!;
    expect([...sugestoes.querySelectorAll('option')].map((o) => o.getAttribute('value'))).toEqual(['Massas']);
    digitar(campoDaCategoria(), 'massas');
    expect(nomesNaLista()).toEqual(['Espaguete zeta', 'Penne zeta', 'Zeta no Mínimo']);

    abrirMenu(screen.getByRole('button', { name: 'Preço' }));
    expect(opcoesDoMenu()).toEqual(['Todos os preços', 'Sem preço', 'Preço de referência', 'Preço ajustado']);
    escolherNoMenu('Sem preço');
    expect(nomesNaLista()).toEqual(['Espaguete zeta']);
    abrirMenu(screen.getByRole('button', { name: 'Preço' }));
    escolherNoMenu('Preço de referência');
    expect(nomesNaLista()).toEqual(['Penne zeta']);
    abrirMenu(screen.getByRole('button', { name: 'Preço' }));
    escolherNoMenu('Preço ajustado');
    expect(nomesNaLista()).toEqual(['Zeta no Mínimo']);
    abrirMenu(screen.getByRole('button', { name: 'Preço' }));
    escolherNoMenu('Todos os preços');

    abrirMenu(screen.getByRole('button', { name: 'Situação do estoque' }));
    expect(opcoesDoMenu()).toEqual(['Todo o estoque', 'Estoque normal', 'Estoque baixo', 'Estoque zerado']);
    escolherNoMenu('Estoque baixo');
    expect(nomesNaLista()).toEqual(['Zeta no Mínimo']);
    abrirMenu(screen.getByRole('button', { name: 'Situação do estoque' }));
    escolherNoMenu('Todo o estoque');

    // a categoria com subcategorias mostra o filtro delas; trocar de grupo limpa a categoria
    clicar(grupo(/^Bebidas/));
    expect(campoDaCategoria()).toHaveValue('');
    digitar(campoDaCategoria(), 'Bebidas Alc');
    abrirMenu(screen.getByRole('button', { name: 'Subcategoria' }));
    expect(opcoesDoMenu()).toEqual(['Todas as subcategorias', 'Licores (1)']);
    escolherNoMenu('Licores (1)');
    expect(nomesNaLista()).toEqual(['Licor zeta']);
    clicar(screen.getByRole('button', { name: 'Limpar categoria' }));
    clicar(grupo(/^Todos/));
    expect(nomesNaLista().length).toBe(4);
  });

  it('a categoria que não é nenhuma da lista pede para escolher uma da lista', async () => {
    servidor.insumos = [insumo('Farinha Zeta')];
    await abrir();
    digitar(campoDaCategoria(), 'inventada');
    expect(screen.getByText('Escolha uma categoria da lista.')).toBeInTheDocument();
    expect(campoDaCategoria()).toHaveAttribute('aria-invalid', 'true');
  });

  it('com muitos itens a tela desenha só uma página (50 linhas) e anda com Anterior e Próxima', async () => {
    servidor.insumos = Array.from({ length: 400 }, (_, n) => semPreco(`Zeta item ${String(n + 1).padStart(3, '0')}`));
    await abrir();
    expect(nomesNaLista()).toHaveLength(50);
    expect(contagem()).toHaveTextContent('400 itens, 400 sem preço');
    expect(screen.getByRole('button', { name: 'Anterior' })).toBeDisabled();
    expect(nomesNaLista()[0]).toBe('Zeta item 001');
    clicar(screen.getByRole('button', { name: 'Próxima' }));
    expect(nomesNaLista()[0]).toBe('Zeta item 051');
    expect(within(screen.getByRole('navigation', { name: 'Páginas' })).getByText('Página 2 de 8')).toBeInTheDocument();
    buscar('item 399');
    expect(nomesNaLista()).toEqual(['Zeta item 399']);
    expect(screen.queryByRole('navigation', { name: 'Páginas' })).toBeNull();
  });

  it('o desativado some da lista até "Mostrar inativos" e mostra o selo "Inativo"', async () => {
    servidor.insumos = [insumo('Glucose Zeta', { ativo: false }), insumo('Farinha Zeta')];
    await abrir();
    expect(nomesNaLista()).toEqual(['Farinha Zeta']);
    expect(contagem()).toHaveTextContent('1 item,');
    clicar(screen.getByRole('checkbox', { name: 'Mostrar inativos (1)' }));
    expect(nomesNaLista()).toEqual(['Farinha Zeta', 'Glucose Zeta']);
    expect(linhaDe('Glucose Zeta')).toHaveTextContent('Inativo');
  });
});

// ================= a ficha na janela =================

describe('Insumos: a janela do item', () => {
  it('clicar no item abre a ficha inteira: Espaguete 6,98 × 1,02 = 7,12 (98%) e Penne 6,00 × 0,54 = 3,24 (185%); Esc fecha', async () => {
    servidor.insumos = [
      comPrecoDeBase('Espaguete zeta', 6.98, '2026-10-10', { fc: 1.02, codigo: 'MPZT001' }),
      comPrecoDeBase('Penne zeta', 6, '2026-10-10', { fc: 0.54, codigo: 'MPZT002' }),
      semPreco('Licor zeta', { categoria: 'Bebidas alc', subcategoria: 'Licores', unidade: 'und', tipoDeEmbalagem: 'Caixa' }),
    ];
    await abrir();
    buscar('Espaguete zeta');
    clicar(botaoDe('Espaguete zeta'));
    const espaguete = janelaDe('Espaguete zeta');
    // no alto: o grupo e a categoria, o nome e os selos
    expect(espaguete.getByText('Secos e Mercearia · Massas')).toBeInTheDocument();
    expect(espaguete.getByText('Preço de referência', { selector: 'span:not(.sr-only)' })).toBeInTheDocument();
    // Descrição e Categoria são campos
    expect(espaguete.getByLabelText('Descrição')).toHaveValue('Espaguete zeta');
    expect(espaguete.getByLabelText('Categoria')).toHaveTextContent('Massas');
    const ficha = espaguete.getByLabelText('Ficha do insumo');
    expect([...ficha.querySelectorAll('dt')].map((dt) => dt.textContent)).toEqual(['Código', 'Unidade', 'Preço de compra', 'Fator de correção', 'Rendimento', 'Custo líquido']);
    expect(dado(within(ficha), 'Código')).toHaveTextContent('MPZT001');
    expect(espaguete.getByRole('button', { name: 'Unidade: Espaguete zeta' })).toHaveTextContent('kg');
    expect(campoDoPreco('Espaguete zeta')).toHaveValue('6,98');
    expect(dado(within(ficha), 'Fator de correção')).toHaveTextContent('1,02');
    expect(dado(within(ficha), 'Rendimento')).toHaveTextContent('98%');
    expect(dado(within(ficha), 'Custo líquido')).toHaveTextContent('R$ 7,12');
    // as três contas são só leitura e vêm sombreadas
    const calculadas = [...ficha.querySelectorAll('[data-calculada]')] as HTMLElement[];
    expect(calculadas.map((c) => c.querySelector('dt')!.textContent)).toEqual(['Fator de correção', 'Rendimento', 'Custo líquido']);
    for (const c of calculadas) {
      expect(c.querySelector('input, select, button')).toBeNull();
      expect(c.className).toMatch(/bg-muted/);
    }
    // a referência: fonte e data
    expect(espaguete.getByText(/Fonte: Mercado Zeta\. Atualizado em 10\/10\/2026\./)).toHaveTextContent('Preço de referência. Fonte: Mercado Zeta. Atualizado em 10/10/2026.');
    // o Estoque fica na mesma janela
    expect(espaguete.getByRole('region', { name: 'Estoque' })).toBeInTheDocument();

    await fecharJanela();
    buscar('Penne zeta');
    clicar(botaoDe('Penne zeta'));
    const penne = janelaDe('Penne zeta');
    expect(dado(penne, 'Fator de correção')).toHaveTextContent('0,54');
    expect(dado(penne, 'Rendimento')).toHaveTextContent('185%');
    expect(dado(penne, 'Custo líquido')).toHaveTextContent('R$ 3,24');
    await fecharJanela();

    // sem FC na planilha: mostra o fator usado nas contas (1), sem a marca "Sem FC"
    buscar('Licor zeta');
    clicar(botaoDe('Licor zeta'));
    const licor = janelaDe('Licor zeta');
    expect(licor.queryByText('Sem FC')).toBeNull();
    expect(dado(licor, 'Fator de correção')).toHaveTextContent(/^1,00$/);
    expect(dado(licor, 'Rendimento')).toHaveTextContent(/^100%$/);
    expect(dado(licor, 'Custo líquido')).toHaveTextContent('Sem preço');
    expect(dado(licor, 'Código')).toHaveTextContent('Sem código');
    // o aviso do estoque de um item por unidade: "und", com o tipo de embalagem (nunca g ou kg)
    clicar(licor.getByRole('switch', { name: 'Avisar quando estiver acabando' }));
    expect(licor.getByText('und (Caixa)')).toBeInTheDocument();
    expect(licor.queryByRole('button', { name: 'Unidade do aviso' })).toBeNull();
    expect(licor.getByText('Subcategoria: Licores · Tipo de embalagem: Caixa')).toBeInTheDocument();
    abrirMenu(licor.getByRole('button', { name: 'Unidade: Licor zeta' }));
    expect(opcoesDoMenu()).toEqual(['g', 'kg', 'ml', 'L', 'und']);
  });

  it('a janela não alarga a página: sem rolagem lateral, o rodapé cobre o conteúdo e o corpo rola por dentro', async () => {
    servidor.insumos = [insumo('Farinha Zeta com um nome muito comprido para conferir a quebra de linha na janela')];
    await abrir();
    clicar(botaoDe('Farinha Zeta com um nome muito comprido para conferir a quebra de linha na janela'));
    const dialogo = await screen.findByRole('dialog');
    // o DialogContent do Regra+ tem sm:p-6: sem sm:p-0, o cabeçalho e o rodapé ficariam fora da borda
    expect(dialogo.className).toMatch(/(^| )p-0( |$)/);
    expect(dialogo.className).toMatch(/sm:p-0/);
    expect(dialogo.className).toMatch(/overflow-hidden/);
    const corpo = dialogo.querySelector('.overflow-y-auto') as HTMLElement;
    expect(corpo.className).toMatch(/min-h-0/);
    expect(corpo.className).not.toMatch(/overflow-x-(auto|scroll)/);
    expect(within(dialogo).getByRole('heading', { name: /^Farinha Zeta com um nome/ }).className).toMatch(/break-words/);
    const rodape = dialogo.querySelector('footer') as HTMLElement;
    expect(rodape).not.toBeNull();
    expect(corpo.nextElementSibling).toBe(rodape);
    expect(within(rodape).getByRole('button', { name: 'Fechar' })).toBeInTheDocument();
  });

  it('digitar o preço e sair do campo grava: diz "Salvo", o preço passa a ser da dona e a linha mostra o preço novo; Enter também grava', async () => {
    servidor.insumos = [semPreco('Espaguete zeta', { fc: 1.02 }), semPreco('Penne zeta', { fc: 0.54 })];
    await abrir();
    buscar('Espaguete zeta');
    clicar(botaoDe('Espaguete zeta'));
    let janela = janelaDe('Espaguete zeta');
    expect(campoDoPreco('Espaguete zeta')).toHaveValue('');
    digitar(campoDoPreco('Espaguete zeta'), '6,98');
    fireEvent.blur(campoDoPreco('Espaguete zeta'));
    expect(await janela.findByText('Salvo')).toBeInTheDocument();
    await waitFor(() => expect(dado(janela, 'Custo líquido')).toHaveTextContent('R$ 7,12'));
    expect(guardado('Espaguete zeta')).toMatchObject({ precoPorEmbalagem: 6.98, quantidadeNaEmbalagem: 1, precoDefinido: true });
    expect(guardado('Espaguete zeta')).not.toHaveProperty('semPreco');
    await fecharJanela();
    expect(botaoDe('Espaguete zeta')).toHaveTextContent('R$ 6,98 / kg');

    buscar('Penne zeta');
    clicar(botaoDe('Penne zeta'));
    janela = janelaDe('Penne zeta');
    digitar(campoDoPreco('Penne zeta'), '6');
    fireEvent.keyDown(campoDoPreco('Penne zeta'), { key: 'Enter' });
    // Enter sai do campo (blur), e o blur grava
    campoDoPreco('Penne zeta').focus();
    fireEvent.blur(campoDoPreco('Penne zeta'));
    await waitFor(() => expect(dado(janela, 'Custo líquido')).toHaveTextContent('R$ 3,24'));
    expect(campoDoPreco('Penne zeta')).toHaveValue('6,00');
    expect(guardado('Penne zeta')).toMatchObject({ precoPorEmbalagem: 6, precoDefinido: true });
  });

  it('Preço de referência vem marcado; ao digitar outro valor a marca some e o preço é da dona; "Confirmar este preço" também', async () => {
    servidor.insumos = [comPrecoDeBase('Espaguete zeta', 6.98), comPrecoDeBase('Penne zeta', 6)];
    await abrir();
    buscar('Espaguete zeta');
    clicar(botaoDe('Espaguete zeta'));
    const janela = janelaDe('Espaguete zeta');
    expect(janela.getByText('Preço de referência', { selector: '.sr-only' })).toBeInTheDocument();
    // sair do campo sem mexer não grava nem tira a marca
    fireEvent.blur(campoDoPreco('Espaguete zeta'));
    expect(chamadasDe('insumos', 'salvar')).toHaveLength(0);
    expect(guardado('Espaguete zeta')).toMatchObject({ precoDeBase: { fonte: 'Mercado Zeta', data: '2026-10-10' }, precoDefinido: false });

    digitar(campoDoPreco('Espaguete zeta'), '7,50');
    fireEvent.blur(campoDoPreco('Espaguete zeta'));
    await waitFor(() => expect(janela.queryByText('Preço de referência', { selector: '.sr-only' })).toBeNull());
    expect(guardado('Espaguete zeta')).toMatchObject({ precoPorEmbalagem: 7.5, precoDefinido: true });
    expect(guardado('Espaguete zeta')).not.toHaveProperty('precoDeBase');
    await fecharJanela();
    expect(linhaDe('Espaguete zeta').querySelector('[data-preco-de-referencia]')).toBeNull();

    buscar('Penne zeta');
    clicar(botaoDe('Penne zeta'));
    const penne = janelaDe('Penne zeta');
    clicar(penne.getByRole('button', { name: 'Confirmar este preço' }));
    expect(await penne.findByText('Preço confirmado.')).toBeInTheDocument();
    await waitFor(() => expect(penne.queryByRole('button', { name: 'Confirmar este preço' })).toBeNull());
    expect(guardado('Penne zeta')).toMatchObject({ precoPorEmbalagem: 6, precoDefinido: true });
  });

  it('preço que não é número avisa e não grava; apagar o campo não apaga o preço; a recusa do servidor aparece no campo', async () => {
    servidor.insumos = [insumo('Glucose Zeta')];
    await abrir();
    buscar('Glucose Zeta');
    clicar(botaoDe('Glucose Zeta'));
    const janela = janelaDe('Glucose Zeta');
    digitar(campoDoPreco('Glucose Zeta'), 'doze');
    fireEvent.blur(campoDoPreco('Glucose Zeta'));
    expect(await janela.findByRole('alert')).toHaveTextContent('Informe um preço válido, como 6,98.');
    expect(campoDoPreco('Glucose Zeta')).toHaveAttribute('aria-invalid', 'true');
    digitar(campoDoPreco('Glucose Zeta'), '');
    fireEvent.blur(campoDoPreco('Glucose Zeta'));
    expect(campoDoPreco('Glucose Zeta')).toHaveValue('20,00');
    expect(chamadasDe('insumos', 'salvar')).toHaveLength(0);
    expect(guardado('Glucose Zeta').precoPorEmbalagem).toBe(20);

    servidor.falhas.set('insumos.salvar', { status: 500, mensagem: 'sem conexão' });
    digitar(campoDoPreco('Glucose Zeta'), '25');
    fireEvent.blur(campoDoPreco('Glucose Zeta'));
    expect(await janela.findByRole('alert')).toHaveTextContent('Não foi possível salvar.');
    servidor.falhas.set('insumos.salvar', { status: 400, mensagem: 'O preço de compra não pode ser negativo.', acesso: true });
    digitar(campoDoPreco('Glucose Zeta'), '26');
    fireEvent.blur(campoDoPreco('Glucose Zeta'));
    await waitFor(() => expect(janela.getByRole('alert')).toHaveTextContent('O preço de compra não pode ser negativo.'));
  });

  it('a Descrição e a Categoria se editam na janela; nome repetido é recusado', async () => {
    servidor.insumos = [semPreco('Espaguete zeta'), semPreco('Penne zeta'), semPreco('Licor zeta', { categoria: 'Bebidas alc' })];
    await abrir();
    buscar('Penne zeta');
    clicar(botaoDe('Penne zeta'));
    const janela = janelaDe('Penne zeta');
    digitar(janela.getByLabelText('Descrição'), 'Espaguete zeta');
    fireEvent.blur(janela.getByLabelText('Descrição'));
    expect(await janela.findByRole('alert')).toHaveTextContent('Já existe um insumo com esse nome.');
    digitar(janela.getByLabelText('Descrição'), 'Penne Rigate Zeta');
    fireEvent.keyDown(janela.getByLabelText('Descrição'), { key: 'Enter' });
    fireEvent.blur(janela.getByLabelText('Descrição'));
    await waitFor(() => expect(guardado('Penne Rigate Zeta')).toBeDefined());
    abrirMenu(janela.getByLabelText('Categoria'));
    expect(opcoesDoMenu()).toEqual(['Sem categoria', 'Bebidas alc', 'Massas']);
    escolherNoMenu('Bebidas alc');
    await waitFor(() => expect(guardado('Penne Rigate Zeta').categoria).toBe('Bebidas alc'));
  });

  it('trocar a Unidade grava na hora; com movimentações no estoque, só dentro da mesma medida', async () => {
    servidor.insumos = [semPreco('Licor zeta', { unidade: 'und', categoria: 'Bebidas alc' }), insumo('Glucose Zeta', { unidade: 'g', precoPorEmbalagem: 0.02, saldo: 500, ultimaMovimentacaoEm: '2026-10-01T10:00:00.000Z' })];
    await abrir();
    buscar('Licor zeta');
    clicar(botaoDe('Licor zeta'));
    const licor = janelaDe('Licor zeta');
    abrirMenu(licor.getByRole('button', { name: 'Unidade: Licor zeta' }));
    escolherNoMenu('L');
    expect(await licor.findByText('Salvo')).toBeInTheDocument();
    expect(guardado('Licor zeta')).toMatchObject({ unidade: 'L', semPreco: true });
    await fecharJanela();

    buscar('Glucose Zeta');
    clicar(botaoDe('Glucose Zeta'));
    const glucose = janelaDe('Glucose Zeta');
    abrirMenu(glucose.getByRole('button', { name: 'Unidade: Glucose Zeta' }));
    expect(opcoesDoMenu()).toEqual(['g', 'kg']);
    escolherNoMenu('kg');
    await waitFor(() => expect(campoDoPreco('Glucose Zeta')).toHaveValue('20,00'));
    expect(guardado('Glucose Zeta')).toMatchObject({ unidade: 'kg', quantidadeNaEmbalagem: 1, saldo: 0.5 });
    expect(guardado('Glucose Zeta').precoPorEmbalagem).toBeCloseTo(20, 6);
  });
});

// ================= "Não uso" =================

describe('Insumos: a marca "Não uso"', () => {
  it('na ficha, marcar "Não uso" grava naoUso; desmarcar grava sem o campo', async () => {
    servidor.insumos = [insumo('Leite Teta')];
    await abrir();
    buscar('leite teta');
    clicar(botaoDe('Leite Teta'));
    const janela = janelaDe('Leite Teta');
    expect(janela.getByRole('checkbox', { name: 'Não uso' })).not.toBeChecked();
    clicar(janela.getByRole('checkbox', { name: 'Não uso' }));
    await waitFor(() => expect(guardado('Leite Teta').naoUso).toBe(true));
    await waitFor(() => expect(janela.getByRole('checkbox', { name: 'Não uso' })).toBeChecked());
    expect(janela.getAllByText('Não uso').length).toBeGreaterThan(1); // o selo no alto e na área do estoque
    clicar(janela.getByRole('checkbox', { name: 'Não uso' }));
    await waitFor(() => expect('naoUso' in guardado('Leite Teta')).toBe(false));
    await waitFor(() => expect(janela.getByRole('checkbox', { name: 'Não uso' })).not.toBeChecked());
  });

  it('na lista, o item marcado mostra o selo "Não uso"', async () => {
    servidor.insumos = [insumo('Leite Teta', { naoUso: true }), insumo('Açúcar Teta')];
    await abrir();
    buscar('teta');
    expect(within(linhaDe('Leite Teta')).getByText('Não uso')).toBeInTheDocument();
    expect(within(linhaDe('Açúcar Teta')).queryByText('Não uso')).toBeNull();
  });

  it('o filtro da situação do estoque deixa de fora o item "Não uso" (o selo dele é "Não uso")', async () => {
    servidor.insumos = [insumo('Leite Teta', { naoUso: true }), insumo('Açúcar Teta')];
    await abrir();
    buscar('teta');
    expect(nomesNaLista()).toEqual(['Açúcar Teta', 'Leite Teta']);
    for (const s of ['Estoque zerado', 'Estoque baixo', 'Estoque normal']) {
      abrirMenu(screen.getByRole('button', { name: 'Situação do estoque' }));
      escolherNoMenu(s);
      expect(screen.queryByRole('list', { name: 'Insumos' }) ? nomesNaLista() : []).not.toContain('Leite Teta');
    }
    abrirMenu(screen.getByRole('button', { name: 'Situação do estoque' }));
    escolherNoMenu('Estoque zerado');
    expect(nomesNaLista()).toContain('Açúcar Teta');
  });

  it('no Novo insumo, a caixa "Não uso" já grava o item marcado', async () => {
    await abrir();
    clicar(screen.getByRole('button', { name: 'Novo insumo' }));
    const janela = janelaDe('Novo insumo');
    digitar(janela.getByLabelText('Descrição'), 'Chocolate Teta');
    abrirMenu(within(janela.getByRole('group', { name: 'Unidade' })).getByRole('button'));
    escolherNoMenu('kg');
    clicar(janela.getByRole('checkbox', { name: 'Não uso' }));
    clicar(janela.getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Insumo salvo.');
    expect(guardado('Chocolate Teta')).toMatchObject({ naoUso: true });
  });
});

// ================= Novo insumo =================

describe('Insumos: Novo insumo', () => {
  async function abrirNovo() {
    const tela = await abrir();
    clicar(screen.getByRole('button', { name: 'Novo insumo' }));
    return { ...tela, janela: janelaDe('Novo insumo') };
  }

  it('pede só Descrição, Unidade, Preço de compra, Categoria (das que existem) e Fator de correção; sem preço, o item nasce "Sem preço"', async () => {
    servidor.insumos = [semPreco('Espaguete zeta'), semPreco('Licor zeta', { categoria: 'Bebidas alc' })];
    const { janela } = await abrirNovo();
    for (const antigo of [/Embalagem/, /Peso/, /Mínima/, /Subcategoria/, /Saldo/, /Quantidade da compra/]) expect(janela.queryByLabelText(antigo)).toBeNull();
    digitar(janela.getByLabelText('Descrição'), 'Fusilli Zeta');
    abrirMenu(within(janela.getByRole('group', { name: 'Unidade' })).getByRole('button'));
    expect(opcoesDoMenu()).toEqual(['Escolha', 'g', 'kg', 'ml', 'L', 'und']);
    escolherNoMenu('kg');
    abrirMenu(within(janela.getByRole('group', { name: 'Categoria (opcional)' })).getByRole('button'));
    expect(opcoesDoMenu()).toEqual(['Sem categoria', 'Bebidas alc', 'Massas']);
    escolherNoMenu('Massas');
    digitar(janela.getByLabelText('Fator de correção (opcional)'), '1,02');
    clicar(janela.getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Insumo salvo.');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(guardado('Fusilli Zeta')).toMatchObject({ categoria: 'Massas', unidade: 'kg', fc: 1.02, semPreco: true, precoDefinido: false, quantidadeNaEmbalagem: 1, saldo: 0 });
    await waitFor(() => expect(nomesNaLista()).toContain('Fusilli Zeta'));
  });

  it('com preço, ele já é da dona; mostra as mensagens das regras e não grava (obrigatórios, preço negativo, FC zero e nome repetido)', async () => {
    servidor.insumos = [semPreco('Manteiga sem sal')];
    const { janela } = await abrirNovo();
    clicar(janela.getByRole('button', { name: 'Salvar' }));
    const erros = within(await janela.findByRole('alert'));
    expect(erros.getByText('Informe o nome.')).toBeInTheDocument();
    expect(erros.getByText('Informe a unidade (g, kg, ml, L ou und).')).toBeInTheDocument();

    digitar(janela.getByLabelText('Descrição'), 'manteiga SEM sal');
    abrirMenu(within(janela.getByRole('group', { name: 'Unidade' })).getByRole('button'));
    escolherNoMenu('g');
    digitar(janela.getByLabelText('Preço de compra por unidade (R$) (opcional)'), '-5');
    digitar(janela.getByLabelText('Fator de correção (opcional)'), '0');
    clicar(janela.getByRole('button', { name: 'Salvar' }));
    expect(await janela.findByText('O preço de compra não pode ser negativo.')).toBeInTheDocument();
    expect(janela.getByText('O fator de correção precisa ser maior que zero.')).toBeInTheDocument();
    expect(janela.getByText('Já existe um insumo com esse nome.')).toBeInTheDocument();
    expect(chamadasDe('insumos', 'salvar')).toHaveLength(0);

    digitar(janela.getByLabelText('Descrição'), 'Glucose Zeta');
    digitar(janela.getByLabelText('Preço de compra por unidade (R$) (opcional)'), '0,02');
    digitar(janela.getByLabelText('Fator de correção (opcional)'), '');
    clicar(janela.getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Insumo salvo.');
    expect(guardado('Glucose Zeta')).toMatchObject({ unidade: 'g', precoPorEmbalagem: 0.02, precoDefinido: true, categoria: '' });
  });

  it('a recusa do servidor aparece na janela, e o botão volta', async () => {
    const { janela } = await abrirNovo();
    servidor.falhas.set('insumos.salvar', { status: 400, mensagem: 'Já existe um insumo com esse nome.', acesso: true });
    digitar(janela.getByLabelText('Descrição'), 'Glucose Zeta');
    abrirMenu(within(janela.getByRole('group', { name: 'Unidade' })).getByRole('button'));
    escolherNoMenu('kg');
    clicar(janela.getByRole('button', { name: 'Salvar' }));
    expect(await janela.findByRole('alert')).toHaveTextContent('Já existe um insumo com esse nome.');
    servidor.falhas.set('insumos.salvar', { status: 500, mensagem: 'caiu' });
    clicar(janela.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(janela.getByRole('alert')).toHaveTextContent('Não foi possível salvar o insumo.'));
    expect(janela.getByRole('button', { name: 'Salvar' })).toBeEnabled();
  });

  it('o rodapé cobre o conteúdo e a janela não rola para o lado', async () => {
    await abrir();
    clicar(screen.getByRole('button', { name: 'Novo insumo' }));
    const dialogo = await screen.findByRole('dialog');
    expect(dialogo.className).toMatch(/sm:p-0/);
    const rodape = within(dialogo).getByRole('button', { name: 'Cancelar' }).parentElement as HTMLElement;
    expect(rodape.className).toMatch(/sticky bottom-0/);
    expect(rodape.className).toMatch(/-mx-6/);
    expect(dialogo.querySelector('form')!.className).toMatch(/px-6/);
    expect(dialogo.className).not.toMatch(/overflow-x-(auto|scroll)/);
  });
});

// ================= o estoque na janela =================

describe('Insumos: a janela (estoque)', () => {
  it('o aviso do estoque é opcional e aceita uma unidade da mesma medida: 0,5 kg num insumo em g fica 500 g; desligar apaga', async () => {
    servidor.insumos = [insumo('Glucose Zeta', { unidade: 'g', saldo: 500, ultimaMovimentacaoEm: '2026-10-01T10:00:00.000Z', precoPorEmbalagem: 20 })];
    await abrir();
    buscar('Glucose Zeta');
    clicar(botaoDe('Glucose Zeta'));
    const janela = janelaDe('Glucose Zeta');
    const estoque = within(janela.getByRole('region', { name: 'Estoque' }));
    expect(saldoDe('Glucose Zeta')).toHaveTextContent('500 g');
    const chave = estoque.getByRole('switch', { name: 'Avisar quando estiver acabando' });
    expect(chave).toHaveAttribute('aria-checked', 'false');

    clicar(chave);
    clicar(estoque.getByRole('button', { name: 'Salvar aviso' }));
    expect(await estoque.findByRole('alert')).toHaveTextContent('Informe quanto pode restar, como 2.');
    abrirMenu(estoque.getByRole('button', { name: 'Unidade do aviso' }));
    expect(opcoesDoMenu()).toEqual(['g', 'kg']);
    escolherNoMenu('kg');
    digitar(estoque.getByLabelText('Avisar quando restarem'), '0,5');
    expect(estoque.getByText('Você será avisada quando restarem 0,5 kg.')).toBeInTheDocument();
    clicar(estoque.getByRole('button', { name: 'Salvar aviso' }));
    expect(await estoque.findByText('Aviso salvo.')).toBeInTheDocument();
    await waitFor(() => expect(estoque.getByText('Baixo')).toBeInTheDocument());
    expect(guardado('Glucose Zeta')).toMatchObject({ estoqueMinimo: 500, unidadeDoAviso: 'kg', alertaQuando: 'atingir', saldo: 500 });

    clicar(chave);
    expect(await estoque.findByText('Aviso desligado.')).toBeInTheDocument();
    expect(guardado('Glucose Zeta')).not.toHaveProperty('estoqueMinimo');
    expect(guardado('Glucose Zeta')).not.toHaveProperty('unidadeDoAviso');
  });

  it('Entrada e Perda (sem Ajuste): cada um diz o que faz, o painel mostra o saldo novo antes de confirmar; a Perda pede motivo e responsável; o histórico mostra tudo', async () => {
    estado.nomeNoMetadata = ''; // sem nome de quem entrou, o painel pede o responsável
    servidor.insumos = [insumo('Glucose Zeta', { unidade: 'g' })];
    servidor.movimentacoes = [];
    const alvo = servidor.insumos[0];
    // o Ajuste saiu da janela do insumo (16/10/2026), mas o ajuste lançado antes continua legível no histórico
    lancar({ alvo: 'insumo', alvoId: alvo.id, tipo: 'ajuste', quantidade: 0, saldoContado: 0.5, unidade: 'kg', responsavel: 'Bia', motivo: 'Contagem do estoque', chaveDaOperacao: 'a-1' });
    await abrir();
    buscar('Glucose Zeta');
    clicar(botaoDe('Glucose Zeta'));
    const janela = janelaDe('Glucose Zeta');
    const botoes = within(janela.getByRole('group', { name: 'Lançar no estoque' })).getAllByRole('button');
    expect(botoes.map((b) => b.textContent)).toEqual(['EntradaSoma ao saldo', 'PerdaTira do saldo']);
    expect(janela.queryByRole('button', { name: /^Ajuste/ })).toBeNull();
    for (const b of botoes) expect(b.querySelector('svg')).not.toBeNull();

    // entrada (recebimento ou compra) de 2 kg num insumo guardado em gramas
    clicar(botoes[0]);
    let painel = within(janela.getByRole('region', { name: 'Entrada: Glucose Zeta' }));
    expect(painel.getByText(/Recebimento ou compra/)).toBeInTheDocument();
    abrirMenu(within(painel.getByRole('group', { name: 'Unidade' })).getByRole('button'));
    expect(opcoesDoMenu()).toEqual(['g', 'kg']);
    escolherNoMenu('kg');
    digitar(painel.getByLabelText('Quantidade recebida'), '2');
    expect(painel.getByRole('group', { name: 'O que vai mudar' })).toHaveTextContent('Saldo atual500 gNovo saldo2.500 g+2.000 g');
    clicar(painel.getByRole('button', { name: 'Confirmar entrada' }));
    await waitFor(() => expect(saldoDe('Glucose Zeta')).toHaveTextContent('2.500 g'));
    expect(janela.getByText('Movimentação lançada.')).toBeInTheDocument();

    // perda: maior que o saldo já avisa na prévia; sem responsável e sem motivo é recusada
    clicar(janela.getByRole('button', { name: /^Perda/ }));
    painel = within(janela.getByRole('region', { name: 'Perda: Glucose Zeta' }));
    digitar(painel.getByLabelText('Quantidade perdida'), '5000');
    expect(painel.getByRole('group', { name: 'O que vai mudar' })).toHaveTextContent('A perda é maior que o saldo em estoque (2500 g).');
    digitar(painel.getByLabelText('Quantidade perdida'), '200');
    expect(painel.getByRole('group', { name: 'O que vai mudar' })).toHaveTextContent('Novo saldo2.300 g−200 g');
    clicar(painel.getByRole('button', { name: 'Confirmar perda' }));
    expect(await painel.findByRole('alert')).toHaveTextContent('Informe o nome de quem está fazendo o ajuste ou a perda.');
    digitar(painel.getByLabelText('Responsável'), 'Bia');
    clicar(painel.getByRole('button', { name: 'Confirmar perda' }));
    await waitFor(() => expect(painel.getByRole('alert')).toHaveTextContent('Informe o motivo da perda.'));
    abrirMenu(within(painel.getByRole('group', { name: 'Motivo da perda' })).getByRole('button'));
    expect(opcoesDoMenu()).toEqual(['Escolha', 'Descarte', 'Vencimento', 'Deterioração', 'Outro motivo']);
    escolherNoMenu('Deterioração');
    digitar(painel.getByLabelText('Detalhe do motivo (opcional)'), 'mofo');
    digitar(painel.getByLabelText('Observação (opcional)'), 'Caiu no chão');
    clicar(painel.getByRole('button', { name: 'Confirmar perda' }));
    await waitFor(() => expect(saldoDe('Glucose Zeta')).toHaveTextContent('2.300 g'));

    // o histórico do item, na mesma janela
    const historico = within(janela.getByRole('region', { name: 'Histórico' }));
    await waitFor(() => expect(within(historico.getByRole('list', { name: 'Movimentações' })).getAllByRole('listitem')).toHaveLength(3));
    const linhas = within(historico.getByRole('list', { name: 'Movimentações' })).getAllByRole('listitem');
    expect(linhas[0]).toHaveTextContent('Perda');
    expect(linhas[0]).toHaveTextContent('Motivo: Deterioração: mofo');
    expect(linhas[0]).toHaveTextContent('Observação: Caiu no chão');
    expect(linhas[1]).toHaveTextContent('Entrada (compra)');
    expect(linhas[1]).toHaveTextContent('+2 kg');
    expect(linhas[2]).toHaveTextContent('Ajuste');
    expect(linhas[2]).toHaveTextContent('Motivo: Contagem do estoque');
    expect(linhas[2]).toHaveTextContent('Responsável: Bia');
    // as duas recusas (sem responsável e sem motivo) não lançaram nada: o ajuste de antes, a entrada e a perda
    expect(servidor.movimentacoes).toHaveLength(3);
  });

  it('lançar relê o saldo e os alertas da Lista de compras', async () => {
    servidor.insumos = [insumo('Glucose Zeta', { unidade: 'g', saldo: 100, ultimaMovimentacaoEm: '2026-10-01T10:00:00.000Z' })];
    await abrir({ comAlertas: true });
    await waitFor(() => expect(screen.getByTestId('alertas')).toHaveTextContent('0 alertas'));
    buscar('Glucose Zeta');
    clicar(botaoDe('Glucose Zeta'));
    const janela = janelaDe('Glucose Zeta');
    clicar(janela.getByRole('button', { name: /^Perda/ }));
    const painel = within(janela.getByRole('region', { name: 'Perda: Glucose Zeta' }));
    abrirMenu(within(painel.getByRole('group', { name: 'Motivo da perda' })).getByRole('button'));
    escolherNoMenu('Descarte');
    digitar(painel.getByLabelText('Quantidade perdida'), '100');
    clicar(painel.getByRole('button', { name: 'Confirmar perda' }));
    // zerou: o saldo e o alerta da Lista de compras mudam sem recarregar a página
    await waitFor(() => expect(saldoDe('Glucose Zeta')).toHaveTextContent('0 g'));
    await waitFor(() => expect(screen.getByTestId('alertas')).toHaveTextContent('1 alertas'));
    expect(chamadasDe('compras', 'listar').length).toBeGreaterThanOrEqual(2);
  });

  it('clicar duas vezes em Confirmar lança uma vez só; a resposta perdida, tentada de novo no mesmo painel, usa a mesma chave', async () => {
    servidor.insumos = [insumo('Glucose Zeta', { unidade: 'g' })];
    await abrir();
    buscar('Glucose Zeta');
    clicar(botaoDe('Glucose Zeta'));
    const janela = janelaDe('Glucose Zeta');
    clicar(janela.getByRole('button', { name: /^Entrada/ }));
    let painel = within(janela.getByRole('region', { name: 'Entrada: Glucose Zeta' }));
    digitar(painel.getByLabelText('Quantidade recebida'), '500');
    const confirmar = painel.getByRole('button', { name: 'Confirmar entrada' });
    clicar(confirmar);
    clicar(confirmar);
    await waitFor(() => expect(janela.queryByRole('region', { name: 'Entrada: Glucose Zeta' })).toBeNull());
    expect(new Set(chamadasDe('estoque', 'lancar').map((c) => (c.args[0] as NovaMovimentacao).chaveDaOperacao)).size).toBe(1);
    expect(servidor.movimentacoes).toHaveLength(1);

    clicar(janela.getByRole('button', { name: /^Entrada/ }));
    painel = within(janela.getByRole('region', { name: 'Entrada: Glucose Zeta' }));
    digitar(painel.getByLabelText('Quantidade recebida'), '100');
    servidor.falhas.set('estoque.lancar', { status: 500, mensagem: 'sem conexão' });
    clicar(painel.getByRole('button', { name: 'Confirmar entrada' }));
    expect(await painel.findByRole('alert')).toHaveTextContent('Não foi possível lançar a movimentação.');
    servidor.falhas.delete('estoque.lancar');
    clicar(painel.getByRole('button', { name: 'Confirmar entrada' }));
    await waitFor(() => expect(janela.queryByRole('region', { name: 'Entrada: Glucose Zeta' })).toBeNull());
    const chaves = chamadasDe('estoque', 'lancar').map((c) => (c.args[0] as NovaMovimentacao).chaveDaOperacao);
    expect(chaves.at(-1)).toBe(chaves.at(-2));
    expect(chaves.at(-1)).not.toBe(chaves[0]);
    expect(servidor.movimentacoes).toHaveLength(2);
    await waitFor(() => expect(saldoDe('Glucose Zeta')).toHaveTextContent('600 g'));
  });
});

// ================= Excluir e Desativar =================

describe('Insumos: Excluir e Desativar', () => {
  it('sem ligação nenhuma: "Excluir" confere e exclui de vez', async () => {
    servidor.insumos = [insumo('Glucose Zeta')];
    await abrir();
    buscar('Glucose Zeta');
    clicar(botaoDe('Glucose Zeta'));
    const janela = janelaDe('Glucose Zeta');
    clicar(janela.getByRole('button', { name: 'Excluir' }));
    const exclusao = within(await janela.findByRole('region', { name: 'Excluir insumo' }));
    expect(exclusao.getByText('Excluir este insumo de vez?')).toBeInTheDocument();
    expect(exclusao.getByText('Ele não tem receita, histórico nem lista de compras. Esta ação não pode ser desfeita.')).toBeInTheDocument();
    clicar(exclusao.getByRole('button', { name: 'Excluir de vez' }));
    expect(await screen.findByText('Insumo excluído.')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(servidor.insumos.find((i) => i.nome === 'Glucose Zeta')).toBeUndefined();
  });

  it('Cancelar na pergunta não exclui nada', async () => {
    servidor.insumos = [insumo('Glucose Zeta')];
    await abrir();
    buscar('Glucose Zeta');
    clicar(botaoDe('Glucose Zeta'));
    const janela = janelaDe('Glucose Zeta');
    clicar(janela.getByRole('button', { name: 'Excluir' }));
    const exclusao = within(await janela.findByRole('region', { name: 'Excluir insumo' }));
    clicar(exclusao.getByRole('button', { name: 'Cancelar' }));
    expect(janela.queryByRole('region', { name: 'Excluir insumo' })).toBeNull();
    expect(chamadasDe('insumos', 'excluir')).toHaveLength(0);
  });

  it('com histórico e receita: recusa, diz as ligações e oferece "Desativar"; o desativado some da lista e pode ser reativado', async () => {
    const glucose = insumo('Glucose Zeta', { unidade: 'g', saldo: 500, ultimaMovimentacaoEm: '2026-10-01T10:00:00.000Z' });
    servidor.insumos = [glucose, insumo('Farinha Zeta')];
    servidor.receitas = [{ id: 'r1', titulo: 'Brigadeiro', blocos: [], componentes: [{ tipo: 'insumo', id: glucose.id }] }];
    await abrir();
    buscar('Glucose Zeta');
    clicar(botaoDe('Glucose Zeta'));
    const janela = janelaDe('Glucose Zeta');
    clicar(janela.getByRole('button', { name: 'Excluir' }));
    const exclusao = within(await janela.findByRole('region', { name: 'Excluir insumo' }));
    expect(exclusao.getByText('Este insumo não pode ser excluído.')).toBeInTheDocument();
    const ligacoesDoInsumo = exclusao.getByRole('list', { name: 'Ligações do insumo' });
    expect(ligacoesDoInsumo).toHaveTextContent('Usado na receita Brigadeiro.');
    expect(ligacoesDoInsumo).toHaveTextContent('Tem histórico de movimentações.');
    expect(exclusao.queryByRole('button', { name: 'Excluir de vez' })).toBeNull();
    clicar(exclusao.getByRole('button', { name: 'Desativar' }));
    expect(await janela.findByText('Insumo desativado.')).toBeInTheDocument();
    expect(guardado('Glucose Zeta')).toMatchObject({ ativo: false, saldo: 500 });
    await fecharJanela();

    buscar('glucose zeta');
    expect(screen.getByText('Nenhum insumo encontrado.')).toBeInTheDocument();
    clicar(screen.getByRole('checkbox', { name: 'Mostrar inativos (1)' }));
    expect(linhaDe('Glucose Zeta')).toHaveTextContent('Inativo');
    clicar(botaoDe('Glucose Zeta'));
    const deNovo = janelaDe('Glucose Zeta');
    expect(deNovo.getAllByText('Inativo').length).toBeGreaterThan(0);
    clicar(deNovo.getByRole('button', { name: 'Reativar' }));
    expect(await deNovo.findByText('Insumo reativado.')).toBeInTheDocument();
    expect(guardado('Glucose Zeta')).not.toHaveProperty('ativo');
  });

  it('o insumo que está na lista de compras mostra essa ligação e a exclusão é recusada com o texto de sempre', async () => {
    const farinha = insumo('Farinha Zeta');
    servidor.insumos = [farinha];
    servidor.listaDeCompras = [{ chave: chaveDoInsumo(farinha.nome), nome: farinha.nome, partes: [{ origem: 'manual', unidade: 'kg', quantidade: 2 }] } as ItemDaLista];
    await abrir();
    buscar('Farinha Zeta');
    clicar(botaoDe('Farinha Zeta'));
    const janela = janelaDe('Farinha Zeta');
    clicar(janela.getByRole('button', { name: 'Excluir' }));
    const exclusao = within(await janela.findByRole('region', { name: 'Excluir insumo' }));
    expect(exclusao.getByText('Este insumo não pode ser excluído.')).toBeInTheDocument();
    expect(exclusao.getByRole('list', { name: 'Ligações do insumo' })).toHaveTextContent('Está na lista de compras.');
    expect(exclusao.queryByRole('button', { name: 'Excluir de vez' })).toBeNull();
    // a regra do servidor também recusa (o texto de sempre)
    const resposta = await fetchFalso('http://servidor/api/repositorio', { method: 'POST', body: JSON.stringify({ grupo: 'insumos', metodo: 'excluir', args: [farinha.id] }) });
    expect(resposta.status).toBe(400);
    expect(await resposta.json()).toEqual({ erro: MENSAGEM_INSUMO_EM_USO, acesso: true });
    expect(servidor.insumos).toHaveLength(1);
  });

  it('a recusa do servidor na hora de excluir aparece na janela e o insumo fica', async () => {
    servidor.insumos = [insumo('Glucose Zeta')];
    await abrir();
    buscar('Glucose Zeta');
    clicar(botaoDe('Glucose Zeta'));
    const janela = janelaDe('Glucose Zeta');
    clicar(janela.getByRole('button', { name: 'Excluir' }));
    const exclusao = within(await janela.findByRole('region', { name: 'Excluir insumo' }));
    // entre a conferência e a exclusão, o insumo ganhou histórico
    servidor.insumos = servidor.insumos.map((i) => ({ ...i, saldo: 1, ultimaMovimentacaoEm: '2026-10-02T10:00:00.000Z' }));
    clicar(exclusao.getByRole('button', { name: 'Excluir de vez' }));
    expect(await exclusao.findByRole('alert')).toHaveTextContent(MENSAGEM_INSUMO_EM_USO);
    expect(servidor.insumos).toHaveLength(1);
  });

  it('a falha ao conferir as ligações avisa', async () => {
    servidor.insumos = [insumo('Glucose Zeta')];
    await abrir();
    buscar('Glucose Zeta');
    clicar(botaoDe('Glucose Zeta'));
    const janela = janelaDe('Glucose Zeta');
    servidor.falhas.set('insumos.usos', { status: 500, mensagem: 'caiu' });
    clicar(janela.getByRole('button', { name: 'Excluir' }));
    expect(await janela.findByText('Não foi possível conferir as ligações do insumo.')).toBeInTheDocument();
  });
});

// ================= a contagem do estoque (Inventário) =================

describe('Insumos: o Inventário (a contagem do estoque)', () => {
  const janela = () => within(screen.getByRole('dialog', { name: 'Inventário' }));
  const linhas = () => within(janela().getByRole('list', { name: 'Inventário' }));
  const linhaDaContagem = (nome: string) => linhas().getByText(nome).closest('li') as HTMLElement;
  const contado = (nome: string) => janela().getByRole('textbox', { name: `Contado: ${nome}` });
  const nomesDaContagem = () => [...janela().getByRole('list', { name: 'Inventário' }).querySelectorAll(':scope > li')].map((li) => li.querySelector('[data-nome]')?.textContent);
  const buscarNaContagem = (texto: string) => digitar(janela().getByRole('searchbox', { name: 'Buscar por nome ou código' }), texto);
  const salvarContagem = () => clicar(janela().getByRole('button', { name: 'Salvar inventário' }));

  /** Leite e Açúcar contáveis (o Leite com 500 g; o Açúcar nunca informado), o Sal marcado "Não uso" e o Fubá desativado. */
  async function preparar(opcoes: Parameters<typeof montar>[0] = {}) {
    estado.inventarioNaTela = true;
    const leite = insumo('Leite Teta', { unidade: 'g' });
    const acucar = insumo('Açúcar Teta', { unidade: 'g' });
    servidor.insumos = [leite, acucar, insumo('Sal Teta', { naoUso: true }), insumo('Fubá Teta', { ativo: false })];
    lancar({ alvo: 'insumo', alvoId: leite.id, tipo: 'compra', quantidade: 500, unidade: 'g', chaveDaOperacao: 'compra-1' });
    const tela = await abrir(opcoes);
    clicar(screen.getByRole('button', { name: 'Inventário' }));
    await screen.findByRole('dialog', { name: 'Inventário' });
    buscarNaContagem('teta');
    return { ...tela, leite: guardado('Leite Teta'), acucar: guardado('Açúcar Teta') };
  }

  it('lista os insumos ativos e sem "Não uso", com o Saldo atual ("—" quando nunca informado) e o Contado em branco; a busca filtra', async () => {
    await preparar();
    expect(janela().getByText('Insumo')).toBeInTheDocument();
    expect(janela().getByText('Saldo atual')).toBeInTheDocument();
    expect(janela().getByText('Contado')).toBeInTheDocument();
    expect(nomesDaContagem()).toEqual(['Açúcar Teta', 'Leite Teta']);
    expect(linhaDaContagem('Leite Teta')).toHaveTextContent('500 g');
    expect(linhaDaContagem('Açúcar Teta')).toHaveTextContent('—');
    expect(contado('Leite Teta')).toHaveValue('');
    expect(contado('Leite Teta')).toHaveAttribute('inputmode', 'decimal');
    buscarNaContagem('leite teta');
    expect(nomesDaContagem()).toEqual(['Leite Teta']);
  });

  it('0 no Leite e 3 no Açúcar: "Salvar inventário" manda só essas duas linhas com o nome de quem entrou, avisa e leva o saldo ao contado, com o motivo "Inventário"', async () => {
    const { leite, acucar } = await preparar();
    digitar(contado('Leite Teta'), '0');
    digitar(contado('Açúcar Teta'), '3');
    salvarContagem();
    expect(await janela().findByRole('status')).toHaveTextContent('Inventário salvo: 2 itens ajustados.');
    expect(chamadasDe('estoque', 'inventario')).toHaveLength(1);
    const enviado = chamadasDe('estoque', 'inventario')[0].args[0] as { inventarioId: string; responsavel: string; linhas: LinhaDoInventario[] };
    expect(enviado.inventarioId).toBeTruthy();
    expect(enviado.responsavel).toBe('Dona');
    expect(enviado.linhas).toEqual([
      { insumoId: acucar.id, contado: 3, unidade: 'g' },
      { insumoId: leite.id, contado: 0, unidade: 'g' },
    ]);
    expect(guardado('Leite Teta').saldo).toBe(0);
    expect(guardado('Açúcar Teta').saldo).toBe(3);
    // o lançamento é um ajuste com o motivo "Inventário", da origem "inventario"
    expect(servidor.movimentacoes.filter((m) => m.origem === 'inventario')).toEqual([
      expect.objectContaining({ alvoId: acucar.id, tipo: 'ajuste', motivo: 'Inventário', responsavel: 'Dona' }),
      expect.objectContaining({ alvoId: leite.id, tipo: 'ajuste', motivo: 'Inventário', responsavel: 'Dona' }),
    ]);
    // as linhas salvas saem do formulário
    await waitFor(() => expect(contado('Leite Teta')).toHaveValue(''));
    expect(contado('Açúcar Teta')).toHaveValue('');
  });

  it('depois de gravar, o saldo da lista e os alertas da Lista de compras são relidos (zerar o Leite levanta o alerta)', async () => {
    await preparar({ comAlertas: true });
    await waitFor(() => expect(screen.getByTestId('alertas')).toHaveTextContent('0 alertas'));
    const lidasAntes = chamadasDe('insumos', 'listar').length;
    digitar(contado('Leite Teta'), '0');
    salvarContagem();
    expect(await janela().findByRole('status')).toHaveTextContent('Inventário salvo: 1 itens ajustados.');
    await waitFor(() => expect(screen.getByTestId('alertas')).toHaveTextContent('1 alertas'));
    expect(chamadasDe('insumos', 'listar').length).toBeGreaterThan(lidasAntes);
    expect(chamadasDe('compras', 'listar').length).toBeGreaterThanOrEqual(2);
    // o saldo novo vem na própria contagem (a linha mostra o saldo relido)
    await waitFor(() => expect(linhaDaContagem('Leite Teta')).toHaveTextContent('0 g'));
  });

  it('a vírgula vale como decimal; Enter passa para o próximo Contado', async () => {
    const { acucar } = await preparar();
    digitar(contado('Açúcar Teta'), '2,5');
    fireEvent.keyDown(contado('Açúcar Teta'), { key: 'Enter' });
    expect(contado('Leite Teta')).toHaveFocus();
    salvarContagem();
    await janela().findByRole('status');
    expect((chamadasDe('estoque', 'inventario')[0].args[0] as { linhas: LinhaDoInventario[] }).linhas).toEqual([{ insumoId: acucar.id, contado: 2.5, unidade: 'g' }]);
  });

  it('tudo em branco: avisa para preencher e não manda nada', async () => {
    await preparar();
    salvarContagem();
    expect(await janela().findByText('Preencha a quantidade contada de pelo menos um item.')).toBeInTheDocument();
    expect(chamadasDe('estoque', 'inventario')).toHaveLength(0);
  });

  it('a linha recusada fica com a mensagem dela; as salvas somem; salvar de novo é outro inventário', async () => {
    const { leite, acucar } = await preparar();
    servidor.trocas.set('estoque.inventario', { ajustados: 1, iguais: 0, recusados: [{ insumoId: acucar.id, erro: 'Insumo não encontrado.' }] });
    digitar(contado('Leite Teta'), '0');
    digitar(contado('Açúcar Teta'), '3');
    // a busca esconde o Açúcar; a recusa limpa a busca para a linha recusada aparecer com a mensagem
    buscarNaContagem('leite teta');
    expect(nomesDaContagem()).toEqual(['Leite Teta']);
    salvarContagem();
    expect(await janela().findByRole('status')).toHaveTextContent('Inventário salvo: 1 itens ajustados.');
    expect(janela().getByRole('searchbox', { name: 'Buscar por nome ou código' })).toHaveValue('');
    await waitFor(() => expect(nomesDaContagem()).toContain('Açúcar Teta'));
    expect(within(linhaDaContagem('Açúcar Teta')).getByText('Insumo não encontrado.')).toBeInTheDocument();
    expect(contado('Açúcar Teta')).toHaveValue('3');
    expect(contado('Leite Teta')).toHaveValue('');
    salvarContagem();
    await waitFor(() => expect(chamadasDe('estoque', 'inventario')).toHaveLength(2));
    const [primeira, segunda] = chamadasDe('estoque', 'inventario').map((c) => c.args[0] as { inventarioId: string; linhas: LinhaDoInventario[] });
    expect(segunda.linhas).toEqual([{ insumoId: acucar.id, contado: 3, unidade: 'g' }]);
    expect(segunda.inventarioId).not.toBe(primeira.inventarioId);
    expect(primeira.linhas.map((l) => l.insumoId)).toContain(leite.id);
  });

  it('a linha recusada pelo servidor de verdade (insumo que ficou "Não uso") fica com a mensagem e as outras são lançadas', async () => {
    const { acucar } = await preparar();
    servidor.insumos = servidor.insumos.map((i) => (i.id === acucar.id ? { ...i, naoUso: true as const } : i));
    digitar(contado('Leite Teta'), '0');
    digitar(contado('Açúcar Teta'), '3');
    salvarContagem();
    expect(await janela().findByRole('status')).toHaveTextContent('Inventário salvo: 1 itens ajustados.');
    await waitFor(() => expect(within(linhaDaContagem('Açúcar Teta')).getByText('Insumo não encontrado.')).toBeInTheDocument());
    expect(guardado('Leite Teta').saldo).toBe(0);
  });

  it('a falha ao gravar mostra o erro e guarda o que foi digitado; tentar de novo é o mesmo inventário', async () => {
    await preparar();
    servidor.falhas.set('estoque.inventario', { status: 500, mensagem: 'caiu' });
    digitar(contado('Leite Teta'), '0');
    salvarContagem();
    expect(await janela().findByText('Não foi possível salvar.')).toBeInTheDocument();
    expect(contado('Leite Teta')).toHaveValue('0');
    servidor.falhas.delete('estoque.inventario');
    salvarContagem();
    expect(await janela().findByRole('status')).toHaveTextContent('Inventário salvo: 1 itens ajustados.');
    const ids = chamadasDe('estoque', 'inventario').map((c) => (c.args[0] as { inventarioId: string }).inventarioId);
    expect(ids).toHaveLength(2);
    expect(ids[1]).toBe(ids[0]);
  });

  it('a recusa de regra do servidor (400) mostra a mensagem dela', async () => {
    await preparar();
    servidor.falhas.set('estoque.inventario', { status: 400, mensagem: 'Informe o nome de quem está fazendo o ajuste ou a perda.', acesso: true });
    digitar(contado('Leite Teta'), '0');
    salvarContagem();
    expect(await janela().findByText('Informe o nome de quem está fazendo o ajuste ou a perda.')).toBeInTheDocument();
  });

  it('corrigir a contagem depois de uma falha é outro inventário: o valor corrigido nunca é ignorado', async () => {
    const { leite } = await preparar();
    servidor.falhas.set('estoque.inventario', { status: 500, mensagem: 'caiu' });
    digitar(contado('Leite Teta'), '0');
    salvarContagem();
    expect(await janela().findByText('Não foi possível salvar.')).toBeInTheDocument();
    servidor.falhas.delete('estoque.inventario');
    digitar(contado('Leite Teta'), '2');
    salvarContagem();
    expect(await janela().findByRole('status')).toHaveTextContent('Inventário salvo: 1 itens ajustados.');
    const [primeira, segunda] = chamadasDe('estoque', 'inventario').map((c) => c.args[0] as { inventarioId: string; linhas: LinhaDoInventario[] });
    expect(segunda.linhas).toEqual([{ insumoId: leite.id, contado: 2, unidade: 'g' }]);
    expect(segunda.inventarioId).not.toBe(primeira.inventarioId);
  });

  it('sem o nome de quem entrou, a janela pede o Responsável (e só depois de ler o perfil)', async () => {
    estado.nomeNoMetadata = '';
    estado.inventarioNaTela = true;
    servidor.insumos = [insumo('Leite Teta', { unidade: 'g' })];
    await abrir();
    clicar(screen.getByRole('button', { name: 'Inventário' }));
    await screen.findByRole('dialog', { name: 'Inventário' });
    const responsavel = await janela().findByRole('textbox', { name: 'Responsável' });
    digitar(contado('Leite Teta'), '1');
    digitar(responsavel, 'Ana');
    salvarContagem();
    expect(await janela().findByRole('status')).toBeInTheDocument();
    expect((chamadasDe('estoque', 'inventario')[0].args[0] as { responsavel: string }).responsavel).toBe('Ana');
  });

  it('a janela não alarga a página e o rodapé cobre o conteúdo', async () => {
    await preparar();
    const dialogo = screen.getByRole('dialog', { name: 'Inventário' });
    expect(dialogo.className).toMatch(/sm:p-0/);
    const rodape = within(dialogo).getByRole('button', { name: 'Cancelar' }).parentElement as HTMLElement;
    expect(rodape.className).toMatch(/sticky bottom-0/);
    expect(rodape.className).toMatch(/-mx-6/);
    expect(dialogo.querySelector('form')!.className).toMatch(/px-6/);
    expect(janela().getByRole('list', { name: 'Inventário' }).closest('fieldset')!.className).toMatch(/overflow-hidden/);
  });
});

// ================= o papel `leitura` =================

describe('Insumos: o papel leitura', () => {
  it('vê a lista e a ficha, e nada que grava: sem Novo insumo, Importar planilha, Inventário, "Não uso", lançamentos, aviso, Excluir nem Confirmar este preço', async () => {
    estado.inventarioNaTela = true;
    servidor.papel = 'leitura';
    servidor.insumos = [comPrecoDeBase('Espaguete zeta', 6.98, '2026-10-10', { fc: 1.02, saldo: 500, unidade: 'g', ultimaMovimentacaoEm: '2026-10-01T10:00:00.000Z' }), insumo('Glucose Zeta', { ativo: false })];
    const { qc } = montar();
    await screen.findByRole('list', { name: 'Insumos' });
    await esperarOPapel(qc);
    expect(qc.getQueryData(['encomendas', 'entrada', 'u1'])).toMatchObject({ papel: 'leitura' });
    for (const nome of ['Novo insumo', 'Inventário']) expect(screen.queryByRole('button', { name: nome })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Importar planilha' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Importar planilha' })).toBeNull();

    buscar('Espaguete zeta');
    clicar(botaoDe('Espaguete zeta'));
    const janela = janelaDe('Espaguete zeta');
    expect(janela.getByLabelText('Descrição')).toHaveAttribute('readonly');
    expect(campoDoPreco('Espaguete zeta')).toHaveAttribute('readonly');
    expect(janela.getByRole('button', { name: 'Unidade: Espaguete zeta' })).toBeDisabled();
    expect(dado(janela, 'Custo líquido')).toHaveTextContent('R$ 7,12');
    expect(saldoDe('Espaguete zeta')).toHaveTextContent('500 g');
    expect(janela.getByRole('region', { name: 'Histórico' })).toBeInTheDocument();
    expect(janela.queryByRole('checkbox', { name: 'Não uso' })).toBeNull();
    expect(janela.queryByRole('group', { name: 'Lançar no estoque' })).toBeNull();
    expect(janela.queryByRole('switch')).toBeNull();
    expect(janela.queryByRole('button', { name: 'Excluir' })).toBeNull();
    expect(janela.queryByRole('button', { name: 'Reativar' })).toBeNull();
    expect(janela.queryByRole('button', { name: 'Confirmar este preço' })).toBeNull();
    expect(janela.getAllByRole('button', { name: 'Fechar' }).length).toBeGreaterThan(0);

    // sair do campo sem mexer, ou até digitando, não grava
    digitar(campoDoPreco('Espaguete zeta'), '9');
    fireEvent.blur(campoDoPreco('Espaguete zeta'));
    expect(chamadasDe('insumos', 'salvar')).toHaveLength(0);
    expect(chamadasDe('estoque', 'lancar')).toHaveLength(0);
  });

  it('enquanto o papel não chegou, nada que grava aparece (leitura até saber)', async () => {
    servidor.insumos = [insumo('Farinha Zeta')];
    const original = fetchFalso.getMockImplementation()!;
    let soltar: () => void = () => undefined;
    const preso = new Promise<void>((resolve) => (soltar = resolve));
    fetchFalso.mockImplementation(async (url: string, init?: RequestInit) => {
      if (new URL(url).pathname === '/api/regramais/entrada') await preso;
      return original(url, init);
    });
    const { qc } = montar();
    await screen.findByRole('list', { name: 'Insumos' });
    expect(screen.queryByRole('button', { name: 'Novo insumo' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Importar planilha' })).toBeNull();
    soltar();
    await esperarOPapel(qc);
    expect(await screen.findByRole('button', { name: 'Novo insumo' })).toBeInTheDocument();
  });
});
