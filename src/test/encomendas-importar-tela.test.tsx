// "Importar planilha" dentro do Regra+ (BotaoImportarPlanilha): os casos de adm/importar-planilha.test.tsx da origem (insumos
// com a prévia em grupos, estoque com o responsável, receitas pelo modelo .xlsx com o passo a passo, produtos) e os do
// Regra+: planilha com erro (coluna que falta, linha inválida, arquivo que não é .xlsx/.csv, aba que não está no arquivo)
// mostra os textos de hoje e NADA é gravado até confirmar (Review Focus 4); confirmar chama os `importacao.aplicar*` com os
// mesmos argumentos e relê as mesmas chaves (`invalidarEstoque`); a recusa do servidor aparece sem resumo.
// O servidor de mentira devolve a FORMA REAL do repositório das Encomendas (repositorios-importacao.ts): a mesma prévia do
// domínio rodada de novo ao aplicar, o `ResumoDaImportacao` e o `ErroDeAcesso` como 400 `{ erro, acesso: true }`.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import ExcelJS from 'exceljs';
import { ErroDeAcesso } from '@/encomendas/dominio/erros';
import { aplicarMovimentacao, MENSAGEM_SEM_RESPONSAVEL, type Movimentacao } from '@/encomendas/dominio/estoque';
import { chavesDasMovimentacoes, movimentacaoDaContagem, previaDoEstoque } from '@/encomendas/dominio/importacao-estoque';
import { insumosComAPrevia, previaDosInsumos } from '@/encomendas/dominio/importacao-insumos';
import { previaDosProdutos, produtosComAPrevia } from '@/encomendas/dominio/importacao-produtos';
import { previaDasReceitas, receitasComAPrevia } from '@/encomendas/dominio/importacao-receitas';
import { resumoDaPrevia, type LinhaBruta, type Previa, type TipoDeImportacao } from '@/encomendas/dominio/importacao';
import { precoPorUnidade, type Insumo } from '@/encomendas/dominio/insumos';
import type { Produto, Receita } from '@/encomendas/dominio/produtos';
import { gerarModelo } from '@/encomendas/lib/planilha-de-importacao';

vi.setConfig({ testTimeout: 20_000 });

const estado = vi.hoisted(() => ({ nomeDoPerfil: null as string | null, nomeNoMetadata: '', portaoDoPerfil: null as Promise<void> | null }));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: { auth: { getSession: async () => ({ data: { session: { access_token: 'token-da-sessao' } } }) } },
  cal: () => ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => {
    if (estado.portaoDoPerfil) await estado.portaoDoPerfil;
    return { data: estado.nomeDoPerfil === null ? null : { name: estado.nomeDoPerfil, avatar_url: null }, error: null };
  } }) }) }) }),
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1', user_metadata: { nome: estado.nomeNoMetadata } } }) }));
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

const { BotaoImportarPlanilha } = await import('@/encomendas/telas/importar/botao-importar-planilha');

// ---------- o servidor de mentira ----------

const servidor = {
  insumos: [] as Insumo[],
  movimentacoes: [] as Movimentacao[],
  receitas: [] as Receita[],
  produtos: [] as Produto[],
  categorias: ['Sobremesas', 'Bebidas'] as string[],
  chamadas: [] as { grupo: string; metodo: string; args: unknown[] }[],
  falhas: new Map<string, { status: number; mensagem: string; acesso?: boolean }>(),
};

const json = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status });
/** Como o servidor devolve um `ErroDeAcesso` do repositório (server/app.ts da origem): 400 com `acesso: true`. */
const erroDeAcesso = (mensagem: string) => json({ erro: mensagem, acesso: true }, 400);
const chamadasDe = (grupo: string, metodo: string) => servidor.chamadas.filter((c) => c.grupo === grupo && c.metodo === metodo);
const aplicacoes = () => servidor.chamadas.filter((c) => c.grupo === 'importacao');
const linhasDe = (dados: unknown, campo = 'linhas'): LinhaBruta[] => ((dados as Record<string, unknown>)?.[campo] ?? []) as LinhaBruta[];
const exigirAba = (previa: Previa) => {
  if (previa.erro) throw new ErroDeAcesso(previa.erro);
};
const base: Omit<Insumo, 'id' | 'nome'> = { categoria: 'SECOS', unidade: 'kg', precoPorEmbalagem: 20, quantidadeNaEmbalagem: 1, alertaQuando: 'atingir', saldo: 0, precoDefinido: true };
let contador = 0;
const insumo = (nome: string, extra: Partial<Insumo> = {}): Insumo => ({ ...base, id: `i-${++contador}`, nome, ...extra });
let relogio = 0;

/** `importacao.aplicar*` da origem (repositorios-importacao.ts): a prévia do domínio de novo, gravar o que muda, o resumo. */
function aplicar(metodo: string, dados: unknown) {
  if (metodo === 'aplicarInsumos') {
    const previa = previaDosInsumos(linhasDe(dados), { insumos: servidor.insumos, receitas: servidor.receitas, produtos: servidor.produtos });
    exigirAba(previa);
    servidor.insumos = insumosComAPrevia(servidor.insumos, previa).insumos;
    return resumoDaPrevia(previa);
  }
  if (metodo === 'aplicarEstoque') {
    const d = dados as { arquivo?: string; responsavel?: string };
    const arquivo = typeof d?.arquivo === 'string' ? d.arquivo.trim() : '';
    if (!arquivo) throw new ErroDeAcesso('Planilha inválida.');
    const responsavel = typeof d?.responsavel === 'string' ? d.responsavel.trim() : '';
    const previa = previaDoEstoque(linhasDe(dados), arquivo, { insumos: servidor.insumos, chavesLancadas: chavesDasMovimentacoes(servidor.movimentacoes) });
    exigirAba(previa);
    if (previa.itens.some((i) => i.plano) && !responsavel) throw new ErroDeAcesso(MENSAGEM_SEM_RESPONSAVEL);
    for (const item of previa.itens.filter((i) => i.plano)) {
      const alvo = servidor.insumos.find((i) => i.id === item.plano!.insumoId)!;
      const { movimentacao, saldo } = aplicarMovimentacao({ saldo: alvo.saldo, unidade: alvo.unidade, ultimaMovimentacaoEm: alvo.ultimaMovimentacaoEm }, servidor.movimentacoes, movimentacaoDaContagem(item.plano!, responsavel), {
        id: `m-${++relogio}`,
        data: new Date(2026, 10, 1, 10, relogio).toISOString(),
        custoUnitario: precoPorUnidade(alvo),
      });
      servidor.movimentacoes = [...servidor.movimentacoes, movimentacao];
      servidor.insumos = servidor.insumos.map((i) => (i.id === alvo.id ? { ...alvo, saldo, ultimaMovimentacaoEm: movimentacao.data } : i));
    }
    return resumoDaPrevia(previa);
  }
  if (metodo === 'aplicarReceitas') {
    const cadastro = { insumos: servidor.insumos, preparos: [], receitas: servidor.receitas };
    const previa = previaDasReceitas(linhasDe(dados), linhasDe(dados, 'passos'), cadastro, servidor.categorias);
    exigirAba(previa);
    if (previa.itens.some((i) => i.plano)) servidor.receitas = receitasComAPrevia(servidor.receitas, previa);
    return resumoDaPrevia(previa);
  }
  if (metodo === 'aplicarProdutos') {
    const previa = previaDosProdutos(linhasDe(dados), { produtos: servidor.produtos, receitas: servidor.receitas, categorias: servidor.categorias });
    exigirAba(previa);
    servidor.produtos = produtosComAPrevia(servidor.produtos, previa).produtos;
    return resumoDaPrevia(previa);
  }
  throw new Error(`Método desconhecido: importacao.${metodo}`);
}

async function repositorio(grupo: string, metodo: string, args: unknown[]): Promise<Response> {
  servidor.chamadas.push({ grupo, metodo, args });
  const quem = `${grupo}.${metodo}`;
  const falha = servidor.falhas.get(quem);
  if (falha) return falha.acesso ? erroDeAcesso(falha.mensagem) : json({ erro: falha.mensagem }, falha.status);
  const resposta = (resultado: unknown) => json({ resultado, versao: 1 });
  try {
    if (quem === 'insumos.listar') return resposta(servidor.insumos);
    if (quem === 'preparos.listar') return resposta([]);
    if (quem === 'receitas.listar') return resposta(servidor.receitas);
    if (quem === 'produtos.listar') return resposta(servidor.produtos);
    if (quem === 'precos.obter') return resposta({});
    if (quem === 'categorias.listar') return resposta(servidor.categorias);
    if (quem === 'estoque.movimentacoes') return resposta([...servidor.movimentacoes].reverse());
    if (grupo === 'importacao') return resposta(aplicar(metodo, args[0]));
  } catch (e) {
    if (e instanceof ErroDeAcesso) return erroDeAcesso(e.message);
    throw e;
  }
  return json({ erro: `Método desconhecido: ${quem}` }, 404);
}

const fetchFalso = vi.fn(async (url: string, init?: RequestInit) => {
  const caminho = new URL(url).pathname;
  if (caminho === '/api/regramais/entrada') return json({ loja: { id: 'l1', nome: 'Festa Salva', endereco: 'menu.festasalva.com.br/festa-salva' }, papel: 'adm', plataforma: false });
  if (caminho === '/api/repositorio') {
    const { grupo, metodo, args } = JSON.parse(String(init?.body));
    return repositorio(grupo, metodo, args);
  }
  return json({ erro: 'Não encontrado.' }, 404);
});

// ---------- montagem e atalhos ----------

function montar(tipos: TipoDeImportacao[]) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const tela = render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <BotaoImportarPlanilha tipos={tipos} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return { ...tela, qc };
}

const janela = () => within(screen.getByRole('dialog', { name: 'Importar planilha' }));
const grupo = (nome: string) => within(janela().getByRole('region', { name: nome }));
const clicar = (el: Element) => fireEvent.click(el);
const csv = (nome: string, texto: string) => new File([texto], nome, { type: 'text/csv' });

async function abrirImportacao(tipos: TipoDeImportacao[]) {
  const tela = montar(tipos);
  clicar(screen.getByRole('button', { name: 'Importar planilha' }));
  // a janela carrega ao abrir (import dinâmico)
  await screen.findByRole('dialog', { name: 'Importar planilha' }, { timeout: 10_000 });
  return tela;
}
const escolher = (arquivo: File) => fireEvent.change(janela().getByLabelText('Arquivo da planilha'), { target: { files: [arquivo] } });
async function enviar(arquivo: File) {
  escolher(arquivo);
  await janela().findByRole('region', { name: 'Prévia' });
}

const INSUMOS = [
  'Código;Descrição*;Categoria*;Unidade*;Preço de compra (R$)*;Fator de correção;Estoque mínimo',
  ';Exemplo: Açúcar cristal;SECOS;kg;4,59;;',
  'ZT01;Fava zeta;SECOS;kg;R$ 12,50;1,02;1',
  ';farinha  ZETA.;;;"25,00";;',
  ';Mel zeta;SECOS;pote;10;;',
  ';Fava Zeta;SECOS;kg;12,5;;',
].join('\n');

beforeEach(() => {
  contador = 0;
  relogio = 0;
  servidor.insumos = [];
  servidor.movimentacoes = [];
  servidor.receitas = [];
  servidor.produtos = [];
  servidor.categorias = ['Sobremesas', 'Bebidas'];
  servidor.chamadas = [];
  servidor.falhas = new Map();
  estado.nomeDoPerfil = null;
  estado.nomeNoMetadata = '';
  estado.portaoDoPerfil = null;
  fetchFalso.mockClear();
  vi.stubGlobal('fetch', fetchFalso);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

// ================= os casos de origem =================

describe('Importar planilha: os casos de sempre', () => {
  it('insumos: a prévia em grupos, nada gravado antes de confirmar, o resumo; a mesma planilha de novo fica toda sem mudança', async () => {
    servidor.insumos = [insumo('Farinha zeta', { precoPorEmbalagem: 20 })];
    await abrirImportacao(['insumos', 'estoque']);
    expect(janela().getByRole('button', { name: 'Insumos', pressed: true })).toBeInTheDocument();
    await enviar(csv('insumos.csv', INSUMOS));

    expect(janela().getByLabelText('Contagem da prévia')).toHaveTextContent('1 novo, 1 para atualizar, 2 com erro e 0 sem mudança. 1 linha de exemplo ou vazia ignorada.');
    expect(grupo('Novos').getByText('Fava zeta')).toBeInTheDocument();
    const atualizar = grupo('Atualizar');
    expect(atualizar.getByText('Farinha zeta')).toBeInTheDocument();
    expect(atualizar.getByText('R$ 20,00 / kg')).toBeInTheDocument();
    expect(atualizar.getByText('R$ 25,00 / kg')).toBeInTheDocument();
    expect(grupo('Com erro').getByText('Unidade inválida: pote (use g, kg, ml, L ou und).')).toBeInTheDocument();
    expect(grupo('Com erro').getByText('Repetido na planilha (linha 3).')).toBeInTheDocument();
    // nada foi gravado só por ver a prévia
    expect(aplicacoes()).toHaveLength(0);
    expect(servidor.insumos).toHaveLength(1);

    clicar(janela().getByRole('button', { name: 'Confirmar importação (2)' }));
    const resumo = within(await janela().findByRole('region', { name: 'Resumo da importação' }));
    expect(resumo.getByText('Importação concluída.')).toBeInTheDocument();
    expect(resumo.getByText('Criados').nextElementSibling).toHaveTextContent('1');
    expect(resumo.getByText('Atualizados').nextElementSibling).toHaveTextContent('1');
    expect(resumo.getByText('Recusados').nextElementSibling).toHaveTextContent('2');
    expect(resumo.getByRole('button', { name: 'Copiar erros' })).toBeInTheDocument();
    expect(resumo.getByRole('button', { name: 'Baixar erros' })).toBeInTheDocument();
    expect(servidor.insumos.filter((i) => i.nome === 'Fava zeta')).toEqual([expect.objectContaining({ codigo: 'ZT01', fc: 1.02, estoqueMinimo: 1, precoPorEmbalagem: 12.5 })]);
    expect(servidor.insumos.find((i) => i.nome === 'Farinha zeta')).toMatchObject({ precoPorEmbalagem: 25, precoDefinido: true });

    // a mesma planilha de novo: tudo "Sem mudança" (recolhido) e nada a confirmar
    await enviar(csv('insumos.csv', INSUMOS));
    expect(janela().getByLabelText('Contagem da prévia')).toHaveTextContent('0 novos, 0 para atualizar, 2 com erro e 2 sem mudança');
    const semMudanca = janela().getByRole('region', { name: 'Sem mudança' });
    expect(within(semMudanca).getByRole('button', { name: /Sem mudança/ })).toHaveAttribute('aria-expanded', 'false');
    expect(within(semMudanca).queryByText('Fava zeta')).toBeNull();
    expect(janela().getByRole('button', { name: 'Confirmar importação' })).toBeDisabled();
  });

  it('estoque: a contagem mostra o saldo atual → o novo e vira um ajuste com quem fez', async () => {
    const fava = insumo('Fava zeta', { precoPorEmbalagem: 12 });
    servidor.insumos = [fava];
    await abrirImportacao(['insumos', 'estoque']);
    clicar(janela().getByRole('button', { name: 'Estoque' }));
    await enviar(csv('contagem.csv', 'Código ou descrição*;Quantidade contada*;Unidade*;Data da contagem\nfava zeta;1500;g;20/10/2026\n'));
    expect(grupo('Atualizar').getByText('0 kg')).toBeInTheDocument();
    expect(grupo('Atualizar').getByText('1,5 kg')).toBeInTheDocument();
    const confirmar = janela().getByRole('button', { name: 'Confirmar importação (1)' });
    expect(confirmar).toBeDisabled();
    fireEvent.change(janela().getByLabelText('Quem fez a contagem'), { target: { value: 'Regina' } });
    clicar(confirmar);
    await janela().findByRole('region', { name: 'Resumo da importação' });
    const [mov] = servidor.movimentacoes;
    expect(mov).toMatchObject({ tipo: 'ajuste', quantidade: 1500, unidade: 'g', motivo: 'Importação de planilha', responsavel: 'Regina', observacao: 'Contagem de 20/10/2026.' });
    expect(servidor.insumos.find((i) => i.id === fava.id)!.saldo).toBe(1.5);
    const [chamada] = chamadasDe('importacao', 'aplicarEstoque');
    expect(chamada.args[0]).toMatchObject({ responsavel: 'Regina', arquivo: expect.stringMatching(/^[0-9a-f]+$/) });
  });

  it('estoque: com o nome do perfil, não pergunta quem fez a contagem e manda esse nome', async () => {
    estado.nomeDoPerfil = 'Dona Regina';
    servidor.insumos = [insumo('Fava zeta', { precoPorEmbalagem: 12 })];
    await abrirImportacao(['insumos', 'estoque']);
    clicar(janela().getByRole('button', { name: 'Estoque' }));
    await enviar(csv('contagem.csv', 'Código ou descrição*;Quantidade contada*;Unidade*\nfava zeta;2;kg\n'));
    await waitFor(() => expect(janela().queryByLabelText('Quem fez a contagem')).toBeNull());
    const confirmar = janela().getByRole('button', { name: 'Confirmar importação (1)' });
    await waitFor(() => expect(confirmar).toBeEnabled());
    clicar(confirmar);
    await janela().findByRole('region', { name: 'Resumo da importação' });
    expect(chamadasDe('importacao', 'aplicarEstoque')[0].args[0]).toMatchObject({ responsavel: 'Dona Regina' });
  });

  it('estoque: enquanto o perfil carrega o campo "Quem fez a contagem" não aparece; sem nome depois de carregar, aparece', async () => {
    let liberar!: () => void;
    estado.portaoDoPerfil = new Promise<void>((resolve) => { liberar = resolve; });
    servidor.insumos = [insumo('Fava zeta', { precoPorEmbalagem: 12 })];
    await abrirImportacao(['insumos', 'estoque']);
    clicar(janela().getByRole('button', { name: 'Estoque' }));
    await enviar(csv('contagem.csv', 'Código ou descrição*;Quantidade contada*;Unidade*\nfava zeta;2;kg\n'));
    await janela().findByRole('button', { name: 'Confirmar importação (1)' });
    expect(janela().queryByLabelText('Quem fez a contagem')).toBeNull();
    liberar();
    expect(await janela().findByLabelText('Quem fez a contagem')).toBeInTheDocument();
  });

  it('receitas pelo modelo .xlsx (com o passo a passo); ingrediente que falta recusa só aquela receita', async () => {
    servidor.insumos = [insumo('Fava zeta', { precoPorEmbalagem: 12 })];
    const livro = new ExcelJS.Workbook();
    await livro.xlsx.load(await gerarModelo({ categoriasDosInsumos: [], categoriasDosProdutos: servidor.categorias }));
    livro.getWorksheet('Receitas')!.addRow(['Creme zeta', 'Sobremesas', 1, 'kg', 'Fava zeta', 0.2, 'kg']);
    livro.getWorksheet('Receitas')!.addRow(['Bolo zeta', 'Sobremesas', 1, 'kg', 'Mel silvestre', 1, 'kg']);
    livro.getWorksheet('Passo a passo')!.addRow(['Creme zeta', 1, 'Bata tudo.']);
    const bytes = (await livro.xlsx.writeBuffer()) as ArrayBuffer;
    await abrirImportacao(['receitas']);
    // uma página só com a aba Receitas: sem o seletor de tipo
    expect(janela().queryByRole('group', { name: 'O que importar' })).toBeNull();
    await enviar(new File([bytes], 'receitas.xlsx'));
    expect(grupo('Novos').getByText('Creme zeta')).toBeInTheDocument();
    expect(grupo('Com erro').getByText('Ingrediente não encontrado: Mel silvestre.')).toBeInTheDocument();
    clicar(janela().getByRole('button', { name: 'Confirmar importação (1)' }));
    await janela().findByRole('region', { name: 'Resumo da importação' });
    expect(servidor.receitas.filter((r) => r.titulo === 'Creme zeta')).toEqual([expect.objectContaining({ categoria: 'Sobremesas', passos: ['Bata tudo.'], rendimento: { quantidade: 1, unidade: 'kg' } })]);
    expect(servidor.receitas.some((r) => r.titulo === 'Bolo zeta')).toBe(false);
    // os passos vão no mesmo argumento, como na origem
    const args = chamadasDe('importacao', 'aplicarReceitas')[0].args[0] as { linhas: unknown[]; passos: unknown[] };
    // as linhas de exemplo do modelo seguem junto (a prévia as ignora e o servidor também): 2 do modelo + 2 nossas
    expect(args.linhas).toHaveLength(4);
    expect(args.passos).toHaveLength(2);
    clicar(janela().getByRole('button', { name: 'Concluir' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('produtos: o preço calculado pela planilha é ignorado com aviso; produto existente é atualizado e mantém custo e modo de preço', async () => {
    const torta: Produto = {
      id: 'torta-zeta',
      nome: 'Torta Zeta',
      categoria: 'Sobremesas',
      unidade: 'G',
      porPax: 1,
      pesoUnitario: 100,
      pesoReceita: 1000,
      custo: 12.34,
      percentualVenda: 2,
      embalagemId: '',
      disponibilidade: 'a-venda',
    };
    servidor.produtos = [torta];
    await abrirImportacao(['produtos']);
    await enviar(csv('produtos.csv', 'Nome*;Categoria*;Preço de venda (R$);Disponibilidade\nTORTA ZETA;;99;Esgotado visível\n'));
    const item = grupo('Atualizar');
    expect(item.getByText('Preço calculado pela planilha: coluna ignorada.')).toBeInTheDocument();
    expect(item.getByText('Esgotado visível')).toBeInTheDocument();
    expect(aplicacoes()).toHaveLength(0);
    clicar(janela().getByRole('button', { name: 'Confirmar importação (1)' }));
    await janela().findByRole('region', { name: 'Resumo da importação' });
    const depois = servidor.produtos.filter((p) => p.nome === 'Torta Zeta');
    expect(depois).toEqual([expect.objectContaining({ disponibilidade: 'esgotado', custo: 12.34 })]);
    expect(depois[0].modoDePreco ?? 'calculado').toBe('calculado');
    expect(depois[0].precoInformado).toBeUndefined();
  });

  it('produtos: as colunas que faltam são ditas; a categoria nova do buffet entra; a que não existe é recusada com as categorias do buffet', async () => {
    await abrirImportacao(['produtos']);
    escolher(csv('produtos.csv', 'Nome\nTorta'));
    expect(await janela().findByText('Faltam colunas na aba "Produtos": Categoria.')).toBeInTheDocument();
    await enviar(csv('produtos.csv', 'Nome*;Categoria*;Preço de venda (R$)\nSuco zeta;bebidas;12\nRefri zeta;Refrescos;8\n'));
    expect(grupo('Novos').getByText('Suco zeta')).toBeInTheDocument();
    expect(grupo('Com erro').getByText('Categoria inválida: Refrescos (use Sobremesas, Bebidas).')).toBeInTheDocument();
    clicar(janela().getByRole('button', { name: 'Confirmar importação (1)' }));
    await janela().findByRole('region', { name: 'Resumo da importação' });
    expect(servidor.produtos.find((p) => p.nome === 'Suco zeta')).toMatchObject({ categoria: 'Bebidas' });
    expect(chamadasDe('importacao', 'aplicarProdutos')[0].args[0]).toMatchObject({ linhas: expect.any(Array) });
  });
});

// ================= planilha com erro: nada é gravado até confirmar (Review Focus 4) =================

describe('Importar planilha: planilha com erro', () => {
  it('coluna obrigatória faltando: diz quais faltam e não deixa confirmar', async () => {
    await abrirImportacao(['insumos', 'estoque']);
    escolher(csv('insumos.csv', 'Código;Descrição*;Categoria*;Preço de compra (R$)*\nZT01;Fava zeta;SECOS;12'));
    expect(await janela().findByText('Faltam colunas na aba "Insumos": Unidade.')).toBeInTheDocument();
    expect(janela().queryByRole('region', { name: 'Prévia' })).toBeNull();
    expect(janela().getByRole('button', { name: 'Confirmar importação' })).toBeDisabled();
    expect(aplicacoes()).toHaveLength(0);
  });

  it('linha inválida: vai para "Com erro" com o texto de hoje, só a linha boa é confirmada, a recusada volta no resumo', async () => {
    await abrirImportacao(['insumos', 'estoque']);
    await enviar(csv('insumos.csv', 'Descrição*;Categoria*;Unidade*;Preço de compra (R$)*\nFava zeta;SECOS;kg;12\nMel zeta;SECOS;pote;10\n'));
    expect(grupo('Com erro').getByText('Unidade inválida: pote (use g, kg, ml, L ou und).')).toBeInTheDocument();
    expect(aplicacoes()).toHaveLength(0);
    expect(servidor.insumos).toHaveLength(0);
    clicar(janela().getByRole('button', { name: 'Confirmar importação (1)' }));
    const resumo = within(await janela().findByRole('region', { name: 'Resumo da importação' }));
    expect(resumo.getByText('Recusados').nextElementSibling).toHaveTextContent('1');
    expect(within(resumo.getByRole('list', { name: 'Linhas recusadas' })).getByText('Unidade inválida: pote (use g, kg, ml, L ou und).')).toBeInTheDocument();
    expect(servidor.insumos.map((i) => i.nome)).toEqual(['Fava zeta']);
  });

  it('arquivo que não é .xlsx nem .csv: diz o que escolher e nada é gravado', async () => {
    await abrirImportacao(['insumos', 'estoque']);
    escolher(new File(['x'], 'planilha.txt', { type: 'text/plain' }));
    // como na origem: `mensagemDoErro` só deixa passar o ErroDeAcesso, então o erro de arquivo mostra o texto padrão da janela
    expect(await janela().findByText('Não foi possível ler o arquivo.')).toBeInTheDocument();
    expect(janela().queryByRole('region', { name: 'Prévia' })).toBeNull();
    expect(janela().getByRole('button', { name: 'Confirmar importação' })).toBeDisabled();
    expect(aplicacoes()).toHaveLength(0);
  });

  it('.xlsx que não abre: mostra o texto de hoje', async () => {
    await abrirImportacao(['insumos', 'estoque']);
    escolher(new File(['isto não é um xlsx'], 'quebrado.xlsx'));
    expect(await janela().findByText('Não foi possível ler o arquivo.')).toBeInTheDocument();
    expect(aplicacoes()).toHaveLength(0);
  });

  it('.xlsx sem a aba da página: diz que a aba não está no arquivo', async () => {
    const livro = new ExcelJS.Workbook();
    livro.addWorksheet('Receitas').addRow(['Receita*', 'Categoria*']);
    const bytes = (await livro.xlsx.writeBuffer()) as ArrayBuffer;
    await abrirImportacao(['insumos', 'estoque']);
    escolher(new File([bytes], 'so-receitas.xlsx'));
    expect(await janela().findByText('A aba "Insumos" não está no arquivo.')).toBeInTheDocument();
    expect(aplicacoes()).toHaveLength(0);
  });

  it('a recusa do servidor (ErroDeAcesso, 400 com acesso) aparece na janela, sem resumo', async () => {
    await abrirImportacao(['insumos', 'estoque']);
    await enviar(csv('insumos.csv', 'Descrição*;Categoria*;Unidade*;Preço de compra (R$)*\nFava zeta;SECOS;kg;12\n'));
    servidor.falhas.set('importacao.aplicarInsumos', { status: 400, mensagem: 'Planilha com linhas demais.', acesso: true });
    clicar(janela().getByRole('button', { name: 'Confirmar importação (1)' }));
    expect(await screen.findByText('Planilha com linhas demais.')).toBeInTheDocument();
    expect(janela().queryByRole('region', { name: 'Resumo da importação' })).toBeNull();
    expect(janela().getByRole('button', { name: 'Confirmar importação (1)' })).toBeEnabled();
    expect(servidor.insumos).toHaveLength(0);
  });
});

// ================= confirmar relê as mesmas chaves =================

describe('Importar planilha: depois de confirmar', () => {
  it('relê as chaves do estoque (insumos, preparos, movimentações, lista de compras, preços, receitas e produtos)', async () => {
    const { qc } = await abrirImportacao(['insumos', 'estoque']);
    await enviar(csv('insumos.csv', 'Descrição*;Categoria*;Unidade*;Preço de compra (R$)*\nFava zeta;SECOS;kg;12\n'));
    const invalidadas: string[] = [];
    const original = qc.invalidateQueries.bind(qc);
    qc.invalidateQueries = ((filtro: { queryKey?: readonly unknown[] }) => {
      invalidadas.push(String(filtro?.queryKey?.[1]));
      return original(filtro as never);
    }) as typeof qc.invalidateQueries;
    clicar(janela().getByRole('button', { name: 'Confirmar importação (1)' }));
    await janela().findByRole('region', { name: 'Resumo da importação' });
    await waitFor(() => expect([...invalidadas].sort()).toEqual(['insumos', 'preparos', 'movimentacoes', 'lista-de-compras', 'precos', 'receitas', 'produtos'].sort()));
  });
});

// ================= a janela é a compartilhada e não alarga no celular =================

describe('Importar planilha: a janela', () => {
  it('é a Janela compartilhada: uma rolagem só e nada de rolagem lateral; a prévia quebra o texto comprido; o rodapé cobre o conteúdo', async () => {
    await abrirImportacao(['insumos', 'estoque']);
    const dialogo = screen.getByRole('dialog', { name: 'Importar planilha' });
    expect(dialogo.className).toMatch(/overflow-x-hidden/);
    expect(dialogo.className).toMatch(/overflow-y-auto/);
    await enviar(csv('insumos.csv', 'Descrição*;Categoria*;Unidade*;Preço de compra (R$)*\n' + `${'Nome muito comprido '.repeat(12)};SECOS;kg;12\n`));
    const item = grupo('Novos').getAllByRole('listitem')[0];
    expect(item.className).toMatch(/break-words/);
    expect(item.className).toMatch(/min-w-0/);
    const rodape = janela().getByRole('button', { name: 'Cancelar' }).parentElement as HTMLElement;
    expect(rodape.className).toMatch(/sticky/);
    expect(rodape.className).toMatch(/bg-card/);
    expect(rodape.className).toMatch(/flex-col-reverse/);
  });

  it('Cancelar fecha sem gravar nada', async () => {
    await abrirImportacao(['produtos']);
    await enviar(csv('produtos.csv', 'Nome*;Categoria*\nSuco zeta;Bebidas\n'));
    clicar(janela().getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(aplicacoes()).toHaveLength(0);
    expect(servidor.produtos).toHaveLength(0);
  });
});
