// A tela de Preparos prontos das Encomendas dentro do Regra+ (/encomendas/preparos): os casos de
// adm/preparos-e-movimentacoes.test.tsx (cadastrar, a capa do cartão, excluir/desativar/reativar, editar com a receita de
// origem, Entrada/Perda/Ajuste na janela do preparo, o histórico), com um servidor de mentira no lugar do repositório local.
// O servidor de mentira devolve a FORMA REAL do repositório das Encomendas (o `ErroDeAcesso` vira 400 `{ erro, acesso: true }`)
// e monta `preparos.*`, `estoque.lancar` e `preparos.produzir` com as funções reais do domínio (validarPreparo, custoDoPreparo,
// usosDoPreparo, planejarProducao, aplicarMovimentacao). Casos novos do Regra+: o papel `leitura`, o link "Ver receita" para
// /encomendas/receitas/:id, `?preparo=<id>` e as chaves de estoque e de compras relidas depois de lançar (Review Focus 2).
//
// ATENÇÃO: a origem NÃO tem "Produzir" na tela desde 03/11/2026 (pedido da dona: o preparo pronto é só para armazenar; os testes
// da origem conferem que o botão não existe). Por isso a produção entra aqui só pelo servidor (`preparos.produzir`, como a
// cozinha a usa) e os testes conferem o que a tela mostra depois dela e que nenhuma tela oferece "Produzir".
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ErroDeAcesso } from '@/encomendas/dominio/erros';
import { verificarInsumoNaLista, type ItemDaLista } from '@/encomendas/dominio/compras';
import {
  MENSAGEM_PREPARO_EM_USO,
  aplicarMovimentacao,
  usosDoPreparo,
  validarPreparo,
  type DadosDoPreparo,
  type Movimentacao,
  type NovaMovimentacao,
  type Preparo,
  type PreparoComCusto,
} from '@/encomendas/dominio/estoque';
import { custoDoPreparo } from '@/encomendas/dominio/fichas';
import { novoInsumo, precoPorUnidade, MENSAGEM_UNIDADE_COM_MOVIMENTACAO, criarId, converter, mesmaGrandeza, type Insumo } from '@/encomendas/dominio/insumos';
import {
  chaveDaBaixaDaProducao,
  ondeOPreparoEUsado,
  origemDaProducaoDoPreparo,
  planejarProducao,
  rendimentoDoPreparo,
  resumoDoPreparo,
  type DadosDaProducao,
} from '@/encomendas/dominio/preparos';
import type { Receita } from '@/encomendas/dominio/produtos';
import { useListaDeCompras } from '@/encomendas/dados/consultas-da-producao';

vi.setConfig({ testTimeout: 20_000 });

const estado = vi.hoisted(() => ({ token: 'token-da-sessao' as string | null, nomeDoPerfil: null as string | null, nomeNoMetadata: 'Dona' }));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: { auth: { getSession: async () => ({ data: { session: estado.token ? { access_token: estado.token } : null } }) } },
  cal: () => ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: estado.nomeDoPerfil === null ? null : { name: estado.nomeDoPerfil, avatar_url: null }, error: null }) }) }) }) }),
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1', user_metadata: { nome: estado.nomeNoMetadata } } }) }));
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

const { default: PreparosPage } = await import('@/pages/encomendas/PreparosPage');

// ---------- dados de teste ----------

/** Uma receita da planilha com dois preparos (blocos): só os nomes importam para a tela. */
const bloco = (nome: string) => ({ nome, meta: {}, ingredientes: [], ligacoes: [], total: 0, resumo: [], passos: [], observacoes: [] });
const receitaDaPlanilha = (id: string, titulo: string): Receita => ({ id, titulo, categoria: 'Tortas', blocos: [bloco('Massa'), bloco('Recheio')] as Receita['blocos'] });

// ---------- o servidor de mentira (POST /api/repositorio, GET /api/regramais/entrada) ----------

const servidor = {
  insumos: [] as Insumo[],
  preparos: [] as Preparo[],
  receitas: [] as Receita[],
  movimentacoes: [] as Movimentacao[],
  /** A Lista de compras guardada: o repositório a mantém com `verificarInsumoNaLista` depois de cada lançamento de insumo. */
  listaDeCompras: [] as ItemDaLista[],
  papel: 'adm' as 'adm' | 'leitura',
  chamadas: [] as { grupo: string; metodo: string; args: unknown[] }[],
  falhas: new Map<string, { status: number; mensagem: string; acesso?: boolean }>(),
  demoraDoPreparosListar: false,
};

const json = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status });
const erro = (mensagem: string, status = 400) => json({ erro: mensagem }, status);
/** Como o servidor devolve um `ErroDeAcesso` do repositório (server/app.ts da origem): 400 com `acesso: true`. */
const erroDeAcesso = (mensagem: string) => json({ erro: mensagem, acesso: true }, 400);
const chamadasDe = (grupo: string, metodo: string) => servidor.chamadas.filter((c) => c.grupo === grupo && c.metodo === metodo);
const exigir = (erros: string[]) => {
  if (erros.length) throw new ErroDeAcesso(erros.join(' '));
};
const cadastro = () => ({ insumos: servidor.insumos, preparos: servidor.preparos, receitas: servidor.receitas });
const guardarPreparo = (p: Preparo) => {
  servidor.preparos = servidor.preparos.some((x) => x.id === p.id) ? servidor.preparos.map((x) => (x.id === p.id ? p : x)) : [...servidor.preparos, p];
};
const guardarInsumo = (i: Insumo) => {
  servidor.insumos = servidor.insumos.map((x) => (x.id === i.id ? i : x));
};
let relogio = 0;
/** `lancar` do repositório da origem: a regra é a do domínio (`aplicarMovimentacao`); o saldo e a data vão para o alvo. */
function lancar(nova: NovaMovimentacao): Movimentacao {
  const doInsumo = nova?.alvo === 'insumo';
  const lista: (Insumo | Preparo)[] = doInsumo ? servidor.insumos : servidor.preparos;
  const alvo = lista.find((x) => x.id === nova?.alvoId);
  if (!alvo) throw new ErroDeAcesso(doInsumo ? 'Insumo não encontrado.' : 'Preparo pronto não encontrado.');
  const custoGuardado = doInsumo ? precoPorUnidade(alvo as Insumo) : custoDoPreparo(alvo as Preparo, cadastro()).custoUnitario;
  const { movimentacao, saldo, repetida } = aplicarMovimentacao(
    { saldo: alvo.saldo, unidade: alvo.unidade, ultimaMovimentacaoEm: alvo.ultimaMovimentacaoEm },
    servidor.movimentacoes,
    nova,
    { id: `m-${++relogio}`, data: new Date(2026, 10, 1, 10, relogio).toISOString(), custoUnitario: custoGuardado },
  );
  if (repetida) return movimentacao;
  servidor.movimentacoes = [...servidor.movimentacoes, movimentacao];
  const atualizado = { ...alvo, saldo, ultimaMovimentacaoEm: movimentacao.data };
  if (doInsumo) {
    guardarInsumo(atualizado as Insumo);
    servidor.listaDeCompras = verificarInsumoNaLista(servidor.listaDeCompras, atualizado as Insumo);
  } else guardarPreparo(atualizado as Preparo);
  return movimentacao;
}

/** `preparos.produzir` da origem (repositorios.ts): confere tudo antes (`planejarProducao`), baixa os insumos e põe no saldo. */
function produzir(dados: DadosDaProducao) {
  const chave = (dados?.chaveDaOperacao ?? '').trim();
  if (!chave) throw new ErroDeAcesso('A produção precisa da chave da operação.');
  const ja = servidor.movimentacoes.find((m) => m.chaveDaOperacao === chave);
  if (ja) return { producao: ja, baixas: servidor.movimentacoes.filter((m) => m.chaveDaOperacao.startsWith(`${chave}|baixa|`)), custoUnitario: ja.custoUnitario, repetida: true };
  const plano = planejarProducao(dados, cadastro());
  const origem = origemDaProducaoDoPreparo(plano.preparo.id);
  const baixas = plano.baixas.map((b) =>
    lancar({ alvo: b.tipo, alvoId: b.id!, tipo: 'consumo', quantidade: b.quantidade, unidade: b.unidade as never, origem, chaveDaOperacao: chaveDaBaixaDaProducao(chave, b.tipo, b.id!), responsavel: dados.responsavel }),
  );
  const producao = lancar({
    alvo: 'preparo',
    alvoId: plano.preparo.id,
    tipo: 'producao',
    quantidade: plano.produzido,
    unidade: plano.preparo.unidade,
    origem,
    chaveDaOperacao: chave,
    responsavel: dados.responsavel,
    ...(plano.custoUnitario !== null ? { custoUnitario: plano.custoUnitario } : {}),
  });
  return { producao, baixas, custoUnitario: producao.custoUnitario, repetida: false };
}

/** `preparos.listar` da origem: o preparo com o custo em uso, o que o impede de ser excluído, o resumo e onde é usado. */
function listarPreparos(): PreparoComCusto[] {
  return servidor.preparos.map((p) => {
    const { custoUnitario, calculado, origem } = custoDoPreparo(p, cadastro());
    return {
      ...p,
      custoAtual: custoUnitario,
      custoCalculado: calculado,
      origemDoCusto: origem,
      usos: usosDoPreparo(p, servidor.receitas, servidor.movimentacoes),
      rendimento: rendimentoDoPreparo(p, servidor.receitas),
      usadoEm: ondeOPreparoEUsado(p, servidor.receitas, []),
      demanda: 0,
      resumo: resumoDoPreparo(p, servidor.movimentacoes),
    };
  });
}

async function repositorio(grupo: string, metodo: string, args: unknown[]): Promise<Response> {
  servidor.chamadas.push({ grupo, metodo, args });
  const quem = `${grupo}.${metodo}`;
  const falha = servidor.falhas.get(quem);
  if (falha) return falha.acesso ? erroDeAcesso(falha.mensagem) : erro(falha.mensagem, falha.status);
  const resposta = (resultado: unknown) => json(resultado === undefined ? { vazio: true, versao: 1 } : { resultado, versao: 1 });
  try {
    if (quem === 'preparos.listar') {
      if (servidor.demoraDoPreparosListar) return new Promise<Response>(() => undefined);
      return resposta(listarPreparos());
    }
    if (quem === 'preparos.salvar') {
      const dados = args[0] as DadosDoPreparo;
      exigir(validarPreparo(dados ?? {}, servidor.preparos));
      const atual = dados.id === undefined ? undefined : servidor.preparos.find((x) => x.id === dados.id);
      if (dados.id !== undefined && !atual) throw new ErroDeAcesso('Preparo pronto não encontrado.');
      const receita = dados.receitaId ? servidor.receitas.find((r) => r.id === dados.receitaId) : undefined;
      if (dados.receitaId && !receita) throw new ErroDeAcesso('A receita deste preparo não existe mais.');
      if (receita && dados.blocoDaReceita !== undefined && !receita.blocos[dados.blocoDaReceita]) throw new ErroDeAcesso('Preparo da receita inválido.');
      const mesma = !atual || mesmaGrandeza(atual.unidade, dados.unidade);
      if (atual && !mesma && atual.ultimaMovimentacaoEm !== undefined) throw new ErroDeAcesso(MENSAGEM_UNIDADE_COM_MOVIMENTACAO.replace('insumo', 'preparo'));
      const validade = dados.validade?.trim();
      const armazenamento = dados.armazenamento?.trim();
      const salvo: Preparo = {
        id: atual?.id ?? criarId(dados.nome, servidor.preparos.map((x) => x.id), 'preparo'),
        nome: dados.nome.replace(/\s+/g, ' ').trim(),
        unidade: dados.unidade,
        ...(receita ? { receitaId: receita.id } : {}),
        ...(receita && dados.blocoDaReceita !== undefined ? { blocoDaReceita: dados.blocoDaReceita } : {}),
        custoUnitario: dados.custoUnitario ?? atual?.custoUnitario ?? 0,
        ...(validade ? { validade } : {}),
        ...(armazenamento ? { armazenamento } : {}),
        saldo: atual && mesma ? converter(atual.saldo, atual.unidade, dados.unidade) : 0,
        ...(atual?.ultimaMovimentacaoEm !== undefined ? { ultimaMovimentacaoEm: atual.ultimaMovimentacaoEm } : {}),
        ...(atual?.ativo === false ? { ativo: false } : {}),
      };
      guardarPreparo(salvo);
      return resposta(salvo);
    }
    if (quem === 'preparos.excluir') {
      const preparo = servidor.preparos.find((p) => p.id === String(args[0]));
      if (!preparo) throw new ErroDeAcesso('Preparo pronto não encontrado.');
      if (usosDoPreparo(preparo, servidor.receitas, servidor.movimentacoes).length) throw new ErroDeAcesso(MENSAGEM_PREPARO_EM_USO);
      servidor.preparos = servidor.preparos.filter((p) => p.id !== preparo.id);
      return resposta(undefined);
    }
    if (quem === 'preparos.definirAtivo') {
      const atual = servidor.preparos.find((p) => p.id === String(args[0]));
      if (!atual) throw new ErroDeAcesso('Preparo pronto não encontrado.');
      const { ativo: _antigo, ...semMarca } = atual;
      const salvo: Preparo = args[1] === false ? { ...semMarca, ativo: false } : semMarca;
      guardarPreparo(salvo);
      return resposta(salvo);
    }
    if (quem === 'preparos.produzir') return resposta(produzir(args[0] as DadosDaProducao));
    if (quem === 'estoque.movimentacoes') {
      const filtro = args[0] as { alvo?: string; alvoId?: string } | undefined;
      return resposta([...servidor.movimentacoes].filter((m) => (filtro?.alvo === undefined || m.alvo === filtro.alvo) && (filtro?.alvoId === undefined || m.alvoId === filtro.alvoId)).reverse());
    }
    if (quem === 'estoque.lancar') return resposta(lancar(args[0] as NovaMovimentacao));
    if (quem === 'insumos.listar') return resposta(servidor.insumos);
    if (quem === 'receitas.listar') return resposta(servidor.receitas);
    if (quem === 'compras.listar') return resposta(servidor.listaDeCompras);
    if (quem === 'produtos.listar') return resposta([]);
    if (quem === 'precos.obter') return resposta({});
  } catch (e) {
    if (e instanceof ErroDeAcesso) return erroDeAcesso(e.message);
    throw e;
  }
  return erro(`Método desconhecido: ${quem}`, 404);
}

const respostaDoFetch = async (url: string, init?: RequestInit) => {
  const caminho = new URL(url).pathname;
  if (caminho === '/api/regramais/entrada') return json({ loja: { id: 'l1', nome: 'Festa Salva', endereco: 'menu.festasalva.com.br/festa-salva' }, papel: servidor.papel, plataforma: false });
  if (caminho === '/api/repositorio') {
    const { grupo, metodo, args } = JSON.parse(String(init?.body));
    return repositorio(grupo, metodo, args);
  }
  return erro('Não encontrado.', 404);
};
const fetchFalso = vi.fn(respostaDoFetch);

// ---------- montagem e atalhos ----------

/** O que a Lista de compras mostraria: um observador da mesma consulta (os alertas do estoque), para ver a releitura. */
function AlertasDaListaDeCompras() {
  const { data } = useListaDeCompras();
  return <p data-testid="alertas">{data ? `${data.length} alertas` : 'lendo'}</p>;
}

function montar(opcoes: { endereco?: string; comAlertas?: boolean } = {}) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const tela = render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[opcoes.endereco ?? '/encomendas/preparos']}>
        {opcoes.comAlertas && <AlertasDaListaDeCompras />}
        <PreparosPage />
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
/** Abre o filtro do campo (o grupo leva o nome do campo) e escolhe a opção. */
const escolherNoCampo = (janela: ReturnType<typeof within>, campo: string, opcao: string) => {
  abrirMenu(within(janela.getByRole('group', { name: campo })).getByRole('button'));
  escolherNoMenu(opcao);
};

// com a janela aberta, o fundo fica oculto para a leitura de tela: `hidden` deixa conferir o cartão por trás
const lista = () => screen.getByRole('list', { name: 'Preparos prontos', hidden: true });
const cartaoDe = (nome: string) => within(lista()).getByRole('listitem', { name: nome, hidden: true });
const janelaDe = (nome: string) => within(screen.getByRole('dialog', { name: nome }));
const dado = (onde: ReturnType<typeof within>, rotulo: string) => onde.getByText(rotulo, { selector: 'dt' }).nextElementSibling as HTMLElement;
/** Toca no cartão e devolve a janela com tudo do preparo (a capa só tem nome, saldo e custo; pedido de 16/10/2026). */
async function verTudo(nome: string) {
  clicar(screen.getByRole('button', { name: `Ver tudo: ${nome}` }));
  return within(await screen.findByRole('dialog', { name: nome }));
}

/** Abre a tela (como ADM) e espera a lista e o papel. */
async function abrir(opcoes: Parameters<typeof montar>[0] = {}) {
  const tela = montar(opcoes);
  if (servidor.preparos.length) await screen.findByRole('list', { name: 'Preparos prontos' });
  else await screen.findByText('Nenhum preparo pronto cadastrado.');
  await esperarOPapel(tela.qc);
  return tela;
}

let contador = 0;
/** Um insumo do cadastro (criado pelo domínio, com saldo inicial). */
const criarInsumo = (nome: string, extra: Partial<Insumo> = {}): Insumo => {
  const base = novoInsumo({ nome, categoria: 'Massas', unidade: 'kg', precoPorEmbalagem: 20, quantidadeNaEmbalagem: 1, alertaQuando: 'atingir', ...extra }, servidor.insumos.map((i) => i.id));
  return { ...base, id: `i-${++contador}`, ...extra, saldo: extra.saldo ?? 0 };
};
const novoPreparo = (nome: string, extra: Partial<Preparo> = {}): Preparo => ({ id: `p-${++contador}-${nome.toLocaleLowerCase('pt-BR').replace(/[^a-z0-9]+/g, '-')}`, nome, unidade: 'kg', custoUnitario: 12.5, saldo: 0, ...extra });
/** Um preparo com histórico (uma produção sem receita), para o teste do "usado". */
const comProducao = (nome: string, quantidade: number): Preparo => {
  const p = novoPreparo(nome);
  servidor.preparos.push(p);
  lancar({ alvo: 'preparo', alvoId: p.id, tipo: 'producao', quantidade, unidade: 'kg', chaveDaOperacao: `seed-${p.id}` });
  return servidor.preparos.find((x) => x.id === p.id)!;
};

beforeEach(() => {
  contador = 0;
  relogio = 0;
  servidor.insumos = [];
  servidor.preparos = [];
  servidor.receitas = [];
  servidor.movimentacoes = [];
  servidor.listaDeCompras = [];
  servidor.papel = 'adm';
  servidor.chamadas = [];
  servidor.falhas = new Map();
  servidor.demoraDoPreparosListar = false;
  fetchFalso.mockReset();
  fetchFalso.mockImplementation(respostaDoFetch);
  estado.token = 'token-da-sessao';
  estado.nomeDoPerfil = null;
  estado.nomeNoMetadata = 'Dona';
  vi.stubGlobal('fetch', fetchFalso);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

// ================= ADM: Preparos prontos =================

describe('Preparos prontos: a lista e o cadastro', () => {
  it('sem preparos, avisa; cadastrar mostra na lista com unidade, custo registrado, formato de armazenamento, validade e saldo zero', async () => {
    await abrir();
    expect(await screen.findByText('Nenhum preparo pronto cadastrado.')).toBeInTheDocument();
    // a tela não escreve título: ele vem do cabeçalho do Regra+
    expect(screen.queryByRole('heading', { level: 1 })).toBeNull();

    clicar(screen.getByRole('button', { name: 'Novo preparo' }));
    const janela = janelaDe('Novo preparo');
    // as regras do domínio aparecem na tela
    clicar(janela.getByRole('button', { name: 'Salvar' }));
    expect(await janela.findByText('Informe o nome.')).toBeInTheDocument();
    expect(janela.getByText('Informe a unidade (g, kg, ml, L ou und).')).toBeInTheDocument();
    expect(chamadasDe('preparos', 'salvar')).toHaveLength(0);

    digitar(janela.getByLabelText('Nome'), 'Creme Zeta');
    escolherNoCampo(janela, 'Unidade de controle', 'kg');
    expect(within(janela.getByRole('group', { name: 'Receita de origem (opcional)' })).getByRole('button')).toHaveTextContent('Sem receita');
    digitar(janela.getByLabelText('Custo registrado (R$)'), '12,5');
    digitar(janela.getByLabelText('Formato de armazenamento (opcional)'), 'Geladeira');
    digitar(janela.getByLabelText('Validade (opcional)'), '3 dias');
    expect(janela.queryByLabelText(/Saldo/)).toBeNull();
    clicar(janela.getByRole('button', { name: 'Salvar' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Preparo salvo.');
    expect(chamadasDe('preparos', 'salvar')[0].args[0]).toMatchObject({ nome: 'Creme Zeta', unidade: 'kg', custoUnitario: 12.5, armazenamento: 'Geladeira', validade: '3 dias' });
    // a capa: só o nome, o saldo e o custo
    const cartao = within(cartaoDe('Creme Zeta'));
    expect(cartao.getByText(/^Saldo:/)).toHaveTextContent('Saldo: 0 kg');
    expect(cartao.getByText('Custo: R$ 12,50 / kg')).toBeInTheDocument();
    for (const fora of ['Unidade de controle', 'Formato de armazenamento', 'Validade', 'Sem receita · Preparo pronto independente']) expect(cartao.queryByText(fora)).toBeNull();
    // tocando no cartão, a janela mostra tudo
    const tudo = await verTudo('Creme Zeta');
    expect(dado(tudo, 'Unidade de controle')).toHaveTextContent('kg');
    expect(dado(tudo, 'Custo registrado')).toHaveTextContent('R$ 12,50 / kg');
    expect(tudo.getByText('Sem receita · Preparo pronto independente')).toBeInTheDocument();
    expect(dado(tudo, 'Formato de armazenamento')).toHaveTextContent('Geladeira');
    expect(dado(tudo, 'Validade')).toHaveTextContent('3 dias');
    expect(dado(tudo, 'Saldo')).toHaveTextContent('0 kg');
    expect(servidor.preparos).toMatchObject([{ nome: 'Creme Zeta', unidade: 'kg', custoUnitario: 12.5, armazenamento: 'Geladeira', validade: '3 dias', saldo: 0 }]);
  });

  it('as ações da capa são Editar e Excluir (sem Produzir, sem "Estoque e Histórico", sem o filtro "Com Saldo"); o saldo muda pelas movimentações', async () => {
    const preparo = comProducao('Creme Zeta', 4);
    await abrir();
    const cartao = within(cartaoDe('Creme Zeta'));
    expect(cartao.getByText(/^Saldo:/)).toHaveTextContent('Saldo: 4 kg');
    expect(cartao.getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual(['Ver tudo: Creme Zeta', 'Editar: Creme Zeta', 'Excluir: Creme Zeta']);
    expect(cartao.queryByRole('button', { name: /Estoque e Histórico/ })).toBeNull();
    expect(screen.queryByRole('group', { name: 'Mostrar' })).toBeNull();
    for (const acao of ['Registrar Pronto', 'Consumo', 'Entrada']) expect(cartao.queryByRole('button', { name: new RegExp(acao) })).toBeNull();
    expect(preparo.saldo).toBe(4);
  });

  it('nada de "Precisa produzir" nem de "Produzir" (a origem tirou em 03 e 04/11/2026): nem aviso, nem selo, nem botão, nem estoque mínimo na ficha', async () => {
    const farinha = criarInsumo('Farinha Zeta', { saldo: 2 });
    servidor.insumos = [farinha];
    servidor.receitas = [
      { id: 'massa-zeta', titulo: 'Massa Zeta', categoria: 'Bases', blocos: [], componentes: [{ tipo: 'insumo', id: farinha.id, quantidade: 500, unidade: 'g' }], rendimento: { quantidade: 1, unidade: 'kg' } },
    ];
    servidor.preparos = [novoPreparo('Massa Zeta Pronta', { unidade: 'g', receitaId: 'massa-zeta', estoqueMinimo: 500 })];
    await abrir();
    expect(screen.queryByText(/precisa produzir/i)).toBeNull();
    expect(screen.queryByRole('button', { name: /produzir/i })).toBeNull();
    clicar(screen.getByRole('button', { name: 'Editar: Massa Zeta Pronta' }));
    const janela = janelaDe('Editar preparo');
    expect(janela.queryByLabelText(/estoque mínimo/i)).toBeNull();
    clicar(janela.getByRole('button', { name: 'Cancelar' }));
    const tudo = await verTudo('Massa Zeta Pronta');
    expect(tudo.queryByRole('button', { name: /produzir/i })).toBeNull();
  });

  it('a lista busca por nome (sem acento), os inativos vão para o fim e a busca sem resultado avisa', async () => {
    servidor.preparos = [novoPreparo('Recheio de Limão'), novoPreparo('Creme de Maçã', { ativo: false }), novoPreparo('Calda de Açúcar')];
    await abrir();
    expect([...lista().querySelectorAll(':scope > li')].map((li) => li.getAttribute('aria-label'))).toEqual(['Calda de Açúcar', 'Recheio de Limão', 'Creme de Maçã']);
    digitar(screen.getByRole('searchbox', { name: 'Buscar preparo' }), 'acucar');
    expect([...lista().querySelectorAll(':scope > li')].map((li) => li.getAttribute('aria-label'))).toEqual(['Calda de Açúcar']);
    digitar(screen.getByRole('searchbox', { name: 'Buscar preparo' }), 'nada disso');
    expect(screen.getByText('Nenhum preparo encontrado.')).toBeInTheDocument();
  });

  it('o erro de leitura avisa, e o carregamento mostra o aviso de espera', async () => {
    servidor.falhas.set('preparos.listar', { status: 500, mensagem: 'Falhou.' });
    montar();
    expect(await screen.findByText('Não foi possível carregar os preparos prontos.')).toBeInTheDocument();
    cleanup();
    servidor.falhas = new Map();
    servidor.demoraDoPreparosListar = true;
    montar();
    expect(await screen.findByLabelText('Carregando')).toBeInTheDocument();
  });

  it('o preparo sem receita precisa de um nome claro; o servidor recusa e a mensagem aparece na janela, que fica aberta', async () => {
    await abrir();
    clicar(screen.getByRole('button', { name: 'Novo preparo' }));
    const janela = janelaDe('Novo preparo');
    digitar(janela.getByLabelText('Nome'), 'X1');
    escolherNoCampo(janela, 'Unidade de controle', 'kg');
    clicar(janela.getByRole('button', { name: 'Salvar' }));
    expect(await janela.findByText('Sem receita, dê ao preparo um nome claro, que diga o que ele é (pelo menos 3 letras).')).toBeInTheDocument();
    expect(chamadasDe('preparos', 'salvar')).toHaveLength(0);

    digitar(janela.getByLabelText('Nome'), 'Creme Zeta');
    servidor.falhas.set('preparos.salvar', { status: 400, mensagem: 'Já existe um preparo pronto com esse nome.', acesso: true });
    clicar(janela.getByRole('button', { name: 'Salvar' }));
    expect(await janela.findByText('Já existe um preparo pronto com esse nome.')).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Novo preparo' })).toBeInTheDocument();

    servidor.falhas.set('preparos.salvar', { status: 500, mensagem: 'Erro interno.' });
    clicar(janela.getByRole('button', { name: 'Salvar' }));
    expect(await janela.findByText('Não foi possível salvar o preparo.')).toBeInTheDocument();
  });

  it('Salvar relê o estoque inteiro (preparos, insumos, movimentações, lista de compras, preços, receitas e produtos)', async () => {
    servidor.preparos = [novoPreparo('Creme Zeta')];
    await abrir({ comAlertas: true });
    clicar(screen.getByRole('button', { name: 'Editar: Creme Zeta' }));
    const janela = janelaDe('Editar preparo');
    digitar(janela.getByLabelText('Validade (opcional)'), '5 dias');
    const antes = { preparos: chamadasDe('preparos', 'listar').length, compras: chamadasDe('compras', 'listar').length, receitas: chamadasDe('receitas', 'listar').length };
    clicar(janela.getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Preparo salvo.');
    await waitFor(() => expect(chamadasDe('preparos', 'listar').length).toBeGreaterThan(antes.preparos));
    await waitFor(() => expect(chamadasDe('compras', 'listar').length).toBeGreaterThan(antes.compras));
    await waitFor(() => expect(chamadasDe('receitas', 'listar').length).toBeGreaterThan(antes.receitas));
  });
});

describe('Preparos prontos: excluir, desativar e reativar', () => {
  it('o preparo nunca usado sai de vez, com confirmação; o que tem histórico não sai e pode ser desativado e reativado', async () => {
    servidor.preparos = [novoPreparo('Creme Novo', { custoUnitario: 1 })];
    comProducao('Creme Usado', 1);
    await abrir();

    clicar(screen.getByRole('button', { name: 'Excluir: Creme Novo' }));
    const confirmar = janelaDe('Excluir: Creme Novo');
    expect(confirmar.getByText(/será excluído de vez/)).toBeInTheDocument();
    clicar(confirmar.getByRole('button', { name: 'Excluir' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Preparo excluído.');
    expect(chamadasDe('preparos', 'excluir')[0].args).toEqual([expect.stringMatching(/^p-\d+-creme-novo$/)]);
    expect(servidor.preparos.map((p) => p.nome)).toEqual(['Creme Usado']);

    clicar(screen.getByRole('button', { name: 'Excluir: Creme Usado' }));
    const recusa = janelaDe('Excluir: Creme Usado');
    expect(recusa.getByText('Este preparo não pode ser excluído.')).toBeInTheDocument();
    expect(recusa.getByText('Tem histórico de movimentações.')).toBeInTheDocument();
    expect(recusa.queryByRole('button', { name: 'Excluir' })).toBeNull();
    clicar(recusa.getByRole('button', { name: 'Desativar' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Preparo desativado.');
    // desativar usa definirAtivo(id, false), nunca excluir
    expect(chamadasDe('preparos', 'definirAtivo')[0].args).toEqual([servidor.preparos[0].id, false]);
    expect(within(cartaoDe('Creme Usado')).getByText('Inativo')).toBeInTheDocument();
    expect(servidor.preparos[0]).toMatchObject({ ativo: false, saldo: 1 });

    clicar(screen.getByRole('button', { name: 'Reativar: Creme Usado' }));
    expect(await screen.findByText('Preparo reativado.')).toBeInTheDocument();
    expect(chamadasDe('preparos', 'definirAtivo')[1].args).toEqual([servidor.preparos[0].id, true]);
    expect(servidor.preparos[0].ativo).toBeUndefined();
  });

  it('o preparo usado por uma receita lista a receita; o já desativado só tem Voltar', async () => {
    const usado = novoPreparo('Creme Zeta', { ativo: false });
    servidor.preparos = [usado];
    servidor.receitas = [{ id: 'torta', titulo: 'Torta Zeta', categoria: 'Tortas', blocos: [], componentes: [{ tipo: 'preparo', id: usado.id, quantidade: 1, unidade: 'kg' }], rendimento: { quantidade: 1, unidade: 'kg' } }];
    await abrir();
    clicar(screen.getByRole('button', { name: 'Excluir: Creme Zeta' }));
    const janela = janelaDe('Excluir: Creme Zeta');
    expect(janela.getByText('Usado na receita Torta Zeta.')).toBeInTheDocument();
    expect(janela.getByText('Ele já está desativado: o histórico fica guardado.')).toBeInTheDocument();
    expect(janela.queryByRole('button', { name: 'Desativar' })).toBeNull();
    expect(janela.queryByRole('button', { name: 'Excluir' })).toBeNull();
    clicar(janela.getByRole('button', { name: 'Voltar' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('o servidor recusa excluir (o preparo passou a ser usado): a mensagem aparece e a janela fica aberta', async () => {
    servidor.preparos = [novoPreparo('Creme Novo')];
    await abrir();
    clicar(screen.getByRole('button', { name: 'Excluir: Creme Novo' }));
    // enquanto a janela está aberta, outra pessoa lança um histórico
    lancar({ alvo: 'preparo', alvoId: servidor.preparos[0].id, tipo: 'producao', quantidade: 1, unidade: 'kg', chaveDaOperacao: 'por-fora' });
    const janela = janelaDe('Excluir: Creme Novo');
    clicar(janela.getByRole('button', { name: 'Excluir' }));
    expect(await janela.findByText(MENSAGEM_PREPARO_EM_USO)).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Excluir: Creme Novo' })).toBeInTheDocument();
    expect(servidor.preparos).toHaveLength(1);
  });
});

describe('Preparos prontos: editar com a receita de origem', () => {
  it('escolher a receita de origem liga o preparo a ela, com o preparo (bloco) da receita, e a janela mostra a receita', async () => {
    servidor.preparos = [novoPreparo('Creme Zeta')];
    servidor.receitas = [receitaDaPlanilha('torta-de-limao-e-merengue', 'Torta de Limão e Merengue')];
    await abrir();
    clicar(screen.getByRole('button', { name: 'Editar: Creme Zeta' }));
    const janela = janelaDe('Editar preparo');
    expect(janela.getByLabelText('Nome')).toHaveValue('Creme Zeta');
    expect(janela.getByLabelText('Custo registrado (R$)')).toHaveValue('12,5');
    expect(dado(janela, 'Saldo em estoque')).toHaveTextContent('0 kg');
    expect(janela.queryByRole('group', { name: 'Preparo da receita' })).toBeNull();
    escolherNoCampo(janela, 'Receita de origem (opcional)', 'Torta de Limão e Merengue');
    // receita da planilha com mais de um preparo: escolhe-se qual
    escolherNoCampo(janela, 'Preparo da receita', 'Recheio');
    clicar(janela.getByRole('button', { name: 'Salvar' }));

    await waitFor(() => expect(servidor.preparos[0]).toMatchObject({ receitaId: 'torta-de-limao-e-merengue', blocoDaReceita: 1 }));
    await screen.findByRole('status');
    const tudo = await verTudo('Creme Zeta');
    expect(tudo.getByText('Receita: Torta de Limão e Merengue · Preparo pronto: Recheio')).toBeInTheDocument();
    // o link para a receita é o do Regra+
    const ver = tudo.getByRole('link', { name: 'Ver receita' });
    expect(ver).toHaveAttribute('href', '/encomendas/receitas/torta-de-limao-e-merengue');
    expect(tudo.getByText('Sem rendimento')).toBeInTheDocument();
  });

  it('o preparo cuja receita foi apagada ainda abre, sem o link para a receita', async () => {
    servidor.preparos = [novoPreparo('Creme Zeta', { receitaId: 'sumiu' })];
    await abrir();
    const tudo = await verTudo('Creme Zeta');
    expect(tudo.getByText('Preparo pronto: Creme Zeta')).toBeInTheDocument();
    expect(tudo.queryByRole('link', { name: 'Ver receita' })).toBeNull();
  });

  it('"Usado em" lista as receitas e produtos que usam o preparo', async () => {
    const usado = novoPreparo('Creme Zeta');
    servidor.preparos = [usado];
    servidor.receitas = [{ id: 'torta', titulo: 'Torta Zeta', categoria: 'Tortas', blocos: [], componentes: [{ tipo: 'preparo', id: usado.id, quantidade: 1, unidade: 'kg' }], rendimento: { quantidade: 1, unidade: 'kg' } }];
    await abrir();
    const tudo = await verTudo('Creme Zeta');
    expect(tudo.getByText('Usado em: Receita: Torta Zeta.')).toBeInTheDocument();
  });

  it('o endereço com ?preparo=<id> (o "Ver preparo pronto" da receita) abre o preparo inteiro', async () => {
    servidor.preparos = [novoPreparo('Creme Zeta', { id: 'creme-zeta' })];
    montar({ endereco: '/encomendas/preparos?preparo=creme-zeta' });
    expect(await screen.findByRole('dialog', { name: 'Creme Zeta' })).toBeInTheDocument();
  });
});

describe('Preparos prontos: Entrada, Perda e Ajuste, e a produção que vem do servidor', () => {
  /** Massa: 500 g de farinha (R$ 20/kg) e 2 ovos (R$ 1), rende 1 kg; estoque de 2 kg de farinha e 10 ovos. */
  function comMassa() {
    const farinha = criarInsumo('Farinha Zeta', { unidade: 'kg', saldo: 2 });
    const ovo = criarInsumo('Ovo Zeta', { unidade: 'und', precoPorEmbalagem: 1, saldo: 10 });
    servidor.insumos = [farinha, ovo];
    servidor.receitas = [
      {
        id: 'massa-zeta',
        titulo: 'Massa Zeta',
        categoria: 'Bases',
        blocos: [],
        componentes: [
          { tipo: 'insumo', id: farinha.id, quantidade: 500, unidade: 'g' },
          { tipo: 'insumo', id: ovo.id, quantidade: 2, unidade: 'und' },
        ],
        rendimento: { quantidade: 1, unidade: 'kg' },
      },
    ];
    const preparo = novoPreparo('Massa Zeta Pronta', { unidade: 'g', receitaId: 'massa-zeta' });
    servidor.preparos = [preparo];
    return { farinha, ovo, preparo };
  }

  it('depois de produzir (pelo servidor): os insumos são baixados, o preparo ganha o saldo e a janela mostra o resumo e a origem', async () => {
    const { farinha, ovo, preparo } = comMassa();
    produzir({ preparoId: preparo.id, vezes: 1, quantidadeProduzida: 1000, chaveDaOperacao: 'p-1' });
    // a baixa foi pelo domínio: 500 g de farinha e 2 ovos
    expect(servidor.insumos.find((i) => i.id === farinha.id)!.saldo).toBeCloseTo(1.5);
    expect(servidor.insumos.find((i) => i.id === ovo.id)!.saldo).toBe(8);
    await abrir();
    expect(within(cartaoDe('Massa Zeta Pronta')).getByText(/^Saldo:/)).toHaveTextContent('Saldo: 1.000 g');
    const janela = await verTudo('Massa Zeta Pronta');
    expect(dado(janela, 'Produzido · Consumido · Perdido')).toHaveTextContent('1.000 · 0 · 0 g');
    expect(dado(janela, 'Rendimento da receita')).toHaveTextContent('1.000 g');
    const linhas = within(await janela.findByRole('list', { name: 'Movimentações' })).getAllByRole('listitem');
    expect(linhas).toHaveLength(1);
    expect(linhas[0]).toHaveTextContent('Origem: Produção do preparo');
  });

  it('o servidor recusa produzir sem insumo (a mensagem diz o que falta) e nada muda', async () => {
    const { preparo, farinha } = comMassa();
    servidor.insumos = servidor.insumos.map((i) => (i.id === farinha.id ? { ...i, saldo: 0.1 } : i));
    const resposta = await fetchFalso('http://localhost/api/repositorio', {
      method: 'POST',
      body: JSON.stringify({ grupo: 'preparos', metodo: 'produzir', args: [{ preparoId: preparo.id, vezes: 1, quantidadeProduzida: 1000, chaveDaOperacao: 'p-falta' }] }),
    });
    expect(resposta.status).toBe(400);
    const corpo = await resposta.json();
    expect(corpo.acesso).toBe(true);
    expect(corpo.erro).toMatch(/^Falta no estoque para produzir: Farinha Zeta/);
    expect(servidor.movimentacoes).toHaveLength(0);
    expect(servidor.insumos.find((i) => i.id === farinha.id)!.saldo).toBe(0.1);
  });

  it('na janela do preparo (tocar no cartão): Entrada, Perda e Ajuste, com motivo; o histórico mostra tudo', async () => {
    const { preparo } = comMassa();
    produzir({ preparoId: preparo.id, vezes: 1, quantidadeProduzida: 1000, chaveDaOperacao: 'p-1' });
    await abrir();
    const janela = await verTudo('Massa Zeta Pronta');
    expect(within(janela.getByRole('group', { name: 'Lançar no estoque' })).getAllByRole('button').map((b) => b.textContent)).toEqual([
      expect.stringMatching(/^Entrada/),
      expect.stringMatching(/^Perda/),
      expect.stringMatching(/^Ajuste/),
    ]);
    clicar(janela.getByRole('button', { name: /^Perda/ }));
    const painel = within(janela.getByRole('region', { name: 'Perda: Massa Zeta Pronta' }));
    digitar(painel.getByLabelText('Quantidade perdida'), '100');
    escolherNoCampo(painel, 'Motivo da perda', 'Vencimento');
    // o responsável é quem entrou (o nome do perfil), sem campo para digitar
    expect(painel.getByText('Dona')).toBeInTheDocument();
    expect(painel.queryByLabelText('Responsável')).toBeNull();
    clicar(painel.getByRole('button', { name: 'Confirmar perda' }));
    expect(await janela.findByText('Movimentação lançada.')).toBeInTheDocument();
    const linhas = within(janela.getByRole('list', { name: 'Movimentações' }));
    await waitFor(() => expect(linhas.getAllByRole('listitem')).toHaveLength(2));
    expect(linhas.getAllByRole('listitem')[0]).toHaveTextContent('Motivo: Vencimento');
    expect(linhas.getAllByRole('listitem')[1]).toHaveTextContent('Origem: Produção do preparo');
    expect(servidor.preparos[0]).toMatchObject({ saldo: 900 });
    expect(dado(janela, 'Produzido · Consumido · Perdido')).toHaveTextContent('1.000 · 0 · 100 g');
    expect(chamadasDe('estoque', 'lancar')[0].args[0]).toMatchObject({ alvo: 'preparo', alvoId: preparo.id, tipo: 'perda', quantidade: 100, unidade: 'g', responsavel: 'Dona', motivo: 'Vencimento' });
  });

  it('a Entrada do que foi feito soma ao saldo e relê os preparos, as movimentações e a Lista de compras (Review Focus 2)', async () => {
    const { preparo } = comMassa();
    await abrir({ comAlertas: true });
    await waitFor(() => expect(screen.getByTestId('alertas')).toHaveTextContent('0 alertas'));
    const janela = await verTudo('Massa Zeta Pronta');
    clicar(janela.getByRole('button', { name: /^Entrada/ }));
    const painel = within(janela.getByRole('region', { name: 'Entrada: Massa Zeta Pronta' }));
    const antes = { preparos: chamadasDe('preparos', 'listar').length, compras: chamadasDe('compras', 'listar').length, movs: chamadasDe('estoque', 'movimentacoes').length };
    digitar(painel.getByLabelText('Quantidade recebida'), '300');
    clicar(painel.getByRole('button', { name: 'Confirmar entrada' }));
    expect(await janela.findByText('Movimentação lançada.')).toBeInTheDocument();
    expect(servidor.preparos[0]).toMatchObject({ id: preparo.id, saldo: 300 });
    await waitFor(() => expect(chamadasDe('preparos', 'listar').length).toBeGreaterThan(antes.preparos));
    await waitFor(() => expect(chamadasDe('compras', 'listar').length).toBeGreaterThan(antes.compras));
    await waitFor(() => expect(chamadasDe('estoque', 'movimentacoes').length).toBeGreaterThan(antes.movs));
    expect(within(cartaoDe('Massa Zeta Pronta')).getByText(/^Saldo:/)).toHaveTextContent('Saldo: 300 g');
    // o histórico mostra a entrada
    expect(await within(janela.getByRole('list', { name: 'Movimentações' })).findAllByRole('listitem')).toHaveLength(1);
  });

  it('a Perda maior que o saldo: a mensagem do servidor aparece e a janela fica aberta, sem lançar', async () => {
    const { preparo } = comMassa();
    produzir({ preparoId: preparo.id, vezes: 1, quantidadeProduzida: 100, chaveDaOperacao: 'p-2' });
    await abrir();
    const janela = await verTudo('Massa Zeta Pronta');
    clicar(janela.getByRole('button', { name: /^Perda/ }));
    const painel = within(janela.getByRole('region', { name: 'Perda: Massa Zeta Pronta' }));
    digitar(painel.getByLabelText('Quantidade perdida'), '500');
    escolherNoCampo(painel, 'Motivo da perda', 'Vencimento');
    clicar(painel.getByRole('button', { name: 'Confirmar perda' }));
    expect(await painel.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Massa Zeta Pronta' })).toBeInTheDocument();
    expect(servidor.preparos[0].saldo).toBe(100);
  });

  it('o Ajuste grava o saldo contado (a diferença é do servidor)', async () => {
    const { preparo } = comMassa();
    produzir({ preparoId: preparo.id, vezes: 1, quantidadeProduzida: 1000, chaveDaOperacao: 'p-3' });
    await abrir();
    const janela = await verTudo('Massa Zeta Pronta');
    clicar(janela.getByRole('button', { name: /^Ajuste/ }));
    const painel = within(janela.getByRole('region', { name: 'Ajuste: Massa Zeta Pronta' }));
    digitar(painel.getByLabelText('Quantidade contada (final)'), '800');
    digitar(painel.getByLabelText('Motivo do ajuste'), 'contagem');
    clicar(painel.getByRole('button', { name: 'Confirmar ajuste' }));
    expect(await janela.findByText('Movimentação lançada.')).toBeInTheDocument();
    expect(chamadasDe('estoque', 'lancar')[0].args[0]).toMatchObject({ tipo: 'ajuste', saldoContado: 800, alvo: 'preparo' });
    expect(servidor.preparos[0].saldo).toBe(800);
  });

  it('o preparo desativado não oferece lançamentos', async () => {
    servidor.preparos = [novoPreparo('Creme Zeta', { ativo: false })];
    await abrir();
    const janela = await verTudo('Creme Zeta');
    expect(janela.queryByRole('group', { name: 'Lançar no estoque' })).toBeNull();
    expect(janela.getByText('Nenhuma movimentação.')).toBeInTheDocument();
  });
});

describe('Preparos prontos: as janelas não alargam a página', () => {
  it('a janela do preparo, o formulário e o Excluir: sem rolagem lateral e com o cabeçalho e o rodapé de borda a borda', async () => {
    servidor.preparos = [novoPreparo('Creme Zeta com um nome muito comprido para conferir a quebra de linha na janela do preparo')];
    const nome = servidor.preparos[0].nome;
    await abrir();
    const ver = await verTudo(nome);
    void ver;
    for (const dialogo of [screen.getByRole('dialog')]) {
      expect(dialogo.className).toMatch(/(^| )p-0( |$)/);
      expect(dialogo.className).toMatch(/sm:p-0/);
      expect(dialogo.className).toMatch(/overflow-x-hidden/);
    }
    expect(within(screen.getByRole('dialog')).getByRole('heading', { name: /^Creme Zeta com um nome/ }).className).toMatch(/break-words/);
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    clicar(screen.getByRole('button', { name: `Editar: ${nome}` }));
    const formulario = await screen.findByRole('dialog', { name: 'Editar preparo' });
    expect(formulario.className).toMatch(/sm:p-0/);
    const rodape = within(formulario).getByRole('button', { name: 'Salvar' }).parentElement as HTMLElement;
    expect(rodape.className).toMatch(/sticky/);
    expect(rodape.className).toMatch(/-mx-6/);
    expect((formulario.querySelector('form') as HTMLElement).className).toMatch(/px-6/);
    clicar(within(formulario).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    clicar(screen.getByRole('button', { name: `Excluir: ${nome}` }));
    const exclusao = await screen.findByRole('dialog', { name: /^Excluir: / });
    expect(exclusao.className).toMatch(/sm:p-0/);
    expect(within(exclusao).getByRole('button', { name: 'Voltar' }).parentElement!.className).toMatch(/-mx-6/);
  });
});

// ================= o papel `leitura` =================

describe('Preparos prontos: o papel leitura', () => {
  it('vê a lista e a janela do preparo (com o histórico e o link da receita), sem nada que grava', async () => {
    const preparo = comProducao('Creme Zeta', 4);
    servidor.preparos = servidor.preparos.map((p) => ({ ...p, receitaId: 'torta-zeta', blocoDaReceita: 1 }));
    servidor.receitas = [receitaDaPlanilha('torta-zeta', 'Torta Zeta')];
    servidor.preparos.push(novoPreparo('Creme Velho', { ativo: false }));
    servidor.papel = 'leitura';
    const { qc } = montar();
    await screen.findByRole('list', { name: 'Preparos prontos' });
    await esperarOPapel(qc);
    expect(qc.getQueryData(['encomendas', 'entrada', 'u1'])).toMatchObject({ papel: 'leitura' });

    expect(screen.queryByRole('button', { name: 'Novo preparo' })).toBeNull();
    for (const acao of ['Editar', 'Excluir', 'Reativar']) expect(screen.queryByRole('button', { name: new RegExp(`^${acao}`) })).toBeNull();
    expect(within(cartaoDe('Creme Zeta')).getByText(/^Saldo:/)).toHaveTextContent('Saldo: 4 kg');

    const tudo = await verTudo('Creme Zeta');
    expect(tudo.getByRole('link', { name: 'Ver receita' })).toHaveAttribute('href', '/encomendas/receitas/torta-zeta');
    expect(tudo.queryByRole('group', { name: 'Lançar no estoque' })).toBeNull();
    for (const acao of ['Entrada', 'Perda', 'Ajuste', 'Produzir']) expect(tudo.queryByRole('button', { name: new RegExp(acao) })).toBeNull();
    const linhas = within(await tudo.findByRole('list', { name: 'Movimentações' })).getAllByRole('listitem');
    expect(linhas).toHaveLength(1);
    expect(preparo.saldo).toBe(4);
    // nenhuma chamada que grava
    for (const [grupo, metodo] of [['preparos', 'salvar'], ['preparos', 'excluir'], ['preparos', 'definirAtivo'], ['preparos', 'produzir'], ['estoque', 'lancar']]) expect(chamadasDe(grupo, metodo)).toHaveLength(0);
  });

  it('o endereço com ?preparo= abre o preparo inteiro também para a leitura, e o desativado não tem Reativar', async () => {
    servidor.preparos = [novoPreparo('Creme Velho', { id: 'creme-velho', ativo: false })];
    servidor.papel = 'leitura';
    const { qc } = montar({ endereco: '/encomendas/preparos?preparo=creme-velho' });
    await screen.findByRole('dialog', { name: 'Creme Velho' });
    await esperarOPapel(qc);
    expect(screen.queryByRole('button', { name: /Reativar|Entrada|Perda|Ajuste/ })).toBeNull();
  });

  it('enquanto o papel não chegou, nada que grava aparece (leitura até saber)', async () => {
    servidor.preparos = [novoPreparo('Creme Zeta')];
    let liberar: (r: Response) => void = () => undefined;
    const entrada = new Promise<Response>((resolve) => (liberar = resolve));
    const original = fetchFalso.getMockImplementation()!;
    fetchFalso.mockImplementation(async (url: string, init?: RequestInit) => (new URL(url).pathname === '/api/regramais/entrada' ? entrada : original(url, init)));
    const { qc } = montar();
    await screen.findByRole('list', { name: 'Preparos prontos' });
    expect(screen.queryByRole('button', { name: 'Novo preparo' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Editar: Creme Zeta' })).toBeNull();
    liberar(json({ loja: { id: 'l1', nome: 'Festa Salva', endereco: 'x' }, papel: 'adm', plataforma: false }));
    await esperarOPapel(qc);
    expect(await screen.findByRole('button', { name: 'Novo preparo' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Editar: Creme Zeta' })).toBeInTheDocument();
  });
});

describe('Preparos prontos: a página', () => {
  it('não escreve <h1> e usa a largura e o espaço do Regra+', async () => {
    servidor.preparos = [novoPreparo('Creme Zeta')];
    const { container } = await abrir();
    expect(container.querySelector('h1')).toBeNull();
    const pagina = container.firstElementChild as HTMLElement;
    expect(pagina.className).toMatch(/max-w-7xl/);
    expect(pagina.className).toMatch(/px-4/);
    expect(pagina.className).toMatch(/md:px-8/);
    expect(pagina.className).not.toMatch(/mx-auto/);
  });
});
