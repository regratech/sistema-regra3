// A Cozinha das Encomendas dentro do Regra+ (/encomendas/cozinha): os mesmos casos das telas de origem
// (adm/cozinha.test.tsx: as comandas, o passo a passo, começar, concluir, cancelar, "Concluir comanda", o responsável de
// cada etapa e a equipe; cozinha/imprimir-comanda.test.tsx: a comanda impressa), com um servidor de mentira no lugar do
// repositório local. Só muda a montagem e a escolha nas listas (FiltroDropdown). Ficaram de fora a tela própria da cozinha
// (/cozinha) e o celular, que continuam no sistema antigo, e o caso da Ordem de produção (outra tela). Casos novos do
// Regra+: o papel `leitura`, a falta recusada pelo servidor, o endereço (?pedido= e ?aba=) e o que é atualizado depois de
// gravar. Na impressão, o jsdom confere o que vai para a impressora (só a comanda, no corpo da página), mas não imprime.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { PRODUTOS_DA_PLANILHA, RECEITAS } from '@/test/fixtures-encomendas/semente';
import { itensDaComanda, pedidoProntoNaCozinha } from '@/encomendas/dominio/comandas';
import type { ComandaDaCozinha, TarefaNoQuadro } from '@/encomendas/dominio/cozinha';
import type { NovoPedido, Pedido } from '@/encomendas/dominio/pedidos';
import { MENSAGEM_FALTA_NO_ESTOQUE, type MembroDaCozinha } from '@/encomendas/dominio/tarefas';

// Telas pesadas (comanda inteira, janelas): com a suíte inteira rodando junto, 5 s não bastam.
vi.setConfig({ testTimeout: 20_000 });

const estado = vi.hoisted(() => ({
  token: 'token-da-sessao' as string | null,
}));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    auth: {
      getSession: async () => ({
        data: { session: estado.token ? { access_token: estado.token } : null },
      }),
    },
  },
}));
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'u1' } }),
}));
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

const { default: CozinhaPage } = await import('@/pages/encomendas/CozinhaPage');
const { ComandaImpressa } = await import('@/encomendas/telas/cozinha/imprimir-comanda');
const { CHAVE_DA_LARGURA_DA_COMANDA, larguraGuardada } = await import('@/encomendas/telas/cozinha/largura-da-comanda');

const LIMAO = {
  produtoId: 'torta-de-limao-com-merengue-tostado-20cm',
  nome: 'Torta de Limão com Merengue Tostado - 20cm',
};
const RECEITA_DO_LIMAO = 'torta-de-limao-e-merengue';
const ETAPA = { montagem: 0, base: 1, creme: 2, merengue: 3 };
const BASE = 'Base doce assada 25cm';
const MONTAGEM = 'Torta de limão com merengue tostado';
const COMPROVANTE = {
  nomeDoArquivo: 'comprovante.png',
  tipo: 'image/png',
  conteudo: '/api/midia/comprovante/p-1',
  enviadoEm: '2026-10-06T12:00:00.000Z',
};
const FARINHA = { id: 'i-farinha', nome: 'Farinha de trigo' };
const PREPARO = {
  id: 'pr-base',
  nome: 'Base doce pronta',
  unidade: 'g' as const,
  receitaId: RECEITA_DO_LIMAO,
  blocoDaReceita: ETAPA.base,
  ativo: true,
};

// ---------- o servidor de mentira (POST /api/repositorio, GET /api/regramais/entrada) ----------

const servidor = {
  pedidos: [] as Pedido[],
  tarefas: [] as TarefaNoQuadro[],
  equipe: [] as MembroDaCozinha[],
  /** O responsável escolhido de cada etapa (`pedido|produto|bloco` → id da pessoa). */
  responsaveis: new Map<string, string>(),
  /** O estoque de farinha não dá para o que a etapa pede. */
  semSaldo: false,
  /** O Preparo Pronto da base, com saldo no estoque (a montagem desconta dele). */
  comPreparoPronto: false,
  papel: 'adm' as 'adm' | 'leitura',
  chamadas: [] as { grupo: string; metodo: string; args: unknown[] }[],
  falhas: new Map<string, { status: number; mensagem: string }>(),
};

const json = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status });
const erro = (mensagem: string, status = 400) => json({ erro: mensagem }, status);
const chamadasDe = (metodo: string) => servidor.chamadas.filter((c) => c.metodo === metodo);

function novo(extra: Partial<NovoPedido> = {}): NovoPedido {
  return {
    contaId: 'conta-ana',
    itens: [
      {
        ...LIMAO,
        modo: 'unidades',
        quantidade: 1,
        precoAplicado: 100,
        valor: 100,
      },
    ],
    subtotal: 100,
    total: 100,
    formaDePagamento: 'pix',
    comprovante: COMPROVANTE,
    situacaoDoPagamento: 'Confirmado',
    situacaoDaEntrega: 'Em preparação',
    dados: {
      nomeCompleto: 'Ana Souza Sigilosa',
      email: 'ana@ex.com',
      whatsapp: '(11) 98765-4321',
    },
    entrega: { tipo: 'retirada' },
    ...extra,
  };
}
function criar(unidades = 1, extra: Partial<NovoPedido> = {}): Pedido {
  const n = servidor.pedidos.length;
  const p: Pedido = {
    ...novo({
      itens: [
        {
          ...LIMAO,
          modo: 'unidades',
          quantidade: unidades,
          precoAplicado: 100,
          valor: 100 * unidades,
        },
      ],
      ...extra,
    }),
    id: `p-${n + 1}`,
    numero: 5400 + n,
    criadoEm: new Date(Date.UTC(2026, 9, 1 + n, 12)).toISOString(),
  };
  servidor.pedidos.push(p);
  return p;
}
const numeroDe = (p: Pedido) => `#${String(p.numero).padStart(4, '0')}`;

const chaveDaEtapa = (pedidoId: string, produtoId: string, bloco: number) => `${pedidoId}|${produtoId}|${bloco}`;

/** As comandas como o servidor as monta: o pedido inteiro, com as etapas das receitas e o que já foi feito. */
function comandas(): ComandaDaCozinha[] {
  const preparos = servidor.comPreparoPronto ? [{ ...PREPARO, saldo: 1000 }] : [];
  const conferir = (d: { quantidade: number; bloco: number }) => ({
    // a montagem, com o Preparo Pronto da base no estoque, usa o preparo (que é descontado) no lugar dos insumos
    linhas:
      servidor.comPreparoPronto && d.bloco === ETAPA.montagem
        ? [
            {
              alvo: 'preparo' as const,
              alvoId: PREPARO.id,
              nome: PREPARO.nome,
              necessario: 233.3,
              unidade: 'g',
              saldo: 1000,
              falta: 0,
            },
          ]
        : [
            {
              alvo: 'insumo' as const,
              alvoId: FARINHA.id,
              nome: FARINHA.nome,
              necessario: d.quantidade,
              unidade: 'g',
              saldo: servidor.semSaldo ? 50 : 50_000,
              falta: servidor.semSaldo ? Math.max(0, d.quantidade - 50) : 0,
            },
          ],
  });
  return servidor.pedidos.map((p) => {
    const itens = itensDaComanda(p, PRODUTOS_DA_PLANILHA, RECEITAS, preparos, servidor.tarefas, conferir).map((i) => ({
      ...i,
      etapas: i.etapas.map((e) => {
        const membro = servidor.equipe.find((m) => m.id === servidor.responsaveis.get(chaveDaEtapa(p.id, i.produtoId, e.bloco)));
        return membro
          ? {
              ...e,
              responsavel: {
                id: membro.id,
                nome: membro.nome,
                funcao: membro.funcao,
              },
            }
          : e;
      }),
    }));
    return {
      pedidoId: p.id,
      numero: p.numero,
      cliente: 'Ana',
      situacao: 'em-producao' as const,
      situacaoDaEntrega: p.situacaoDaEntrega,
      ...(p.entrega?.tipo ? { tipo: p.entrega.tipo } : {}),
      ...(p.entrega?.data ? { data: p.entrega.data } : {}),
      ...(p.entrega?.horario ? { horario: p.entrega.horario } : {}),
      ...(p.horarioParaReceber ? { horarioParaReceber: p.horarioParaReceber } : {}),
      ...(p.observacoes ? { observacoes: p.observacoes } : {}),
      itens,
      pronta: pedidoProntoNaCozinha(p, servidor.tarefas),
    };
  });
}

const FALTA_DE_FARINHA = `${MENSAGEM_FALTA_NO_ESTOQUE}: Farinha de trigo (faltam 100 g).`;

type DadosDaEtapa = {
  pedidoId: string;
  produtoId: string;
  bloco: number;
  seFaltar?: 'baixar-o-que-existe';
};

/** Começa a etapa como o servidor: recusa a falta (se não mandarem seguir), baixa o estoque e abre a tarefa. */
function comecar(d: DadosDaEtapa): TarefaNoQuadro {
  const item = comandas()
    .find((c) => c.pedidoId === d.pedidoId)!
    .itens.find((i) => i.produtoId === d.produtoId)!;
  const e = item.etapas.find((x) => x.bloco === d.bloco)!;
  if (servidor.semSaldo && !d.seFaltar) throw new ErroDoServidor(409, FALTA_DE_FARINHA);
  const pedido = servidor.pedidos.find((p) => p.id === d.pedidoId)!;
  const descontaPreparo = servidor.comPreparoPronto && e.principal;
  const t: TarefaNoQuadro = {
    id: `t-${servidor.tarefas.length + 1}`,
    pedidoId: pedido.id,
    pedidoNumero: pedido.numero,
    produtoId: d.produtoId,
    produtoNome: item.nome,
    receitaId: RECEITA_DO_LIMAO,
    bloco: d.bloco,
    etapa: e.nome,
    principal: e.principal,
    unidades: item.unidades,
    quantidade: e.quantidade,
    unidade: e.unidade,
    estado: 'Em Andamento',
    criadaEm: '2026-10-06T12:00:00.000Z',
    historico: [],
    baixa: {
      em: '2026-10-06T12:00:00.000Z',
      decisao: servidor.semSaldo ? 'baixar-o-que-existe' : 'completa',
      linhas: descontaPreparo
        ? [
            {
              alvo: 'preparo',
              alvoId: PREPARO.id,
              nome: PREPARO.nome,
              necessario: 233.3,
              baixado: 233.3,
              faltou: 0,
              unidade: 'g',
            },
          ]
        : [
            {
              alvo: 'insumo',
              alvoId: FARINHA.id,
              nome: FARINHA.nome,
              necessario: e.quantidade,
              baixado: servidor.semSaldo ? 50 : e.quantidade,
              faltou: servidor.semSaldo ? e.quantidade - 50 : 0,
              unidade: 'g',
            },
          ],
    },
    pedido: { numero: pedido.numero, situacao: 'em-producao' },
  };
  const dono = servidor.responsaveis.get(chaveDaEtapa(d.pedidoId, d.produtoId, d.bloco));
  if (dono) t.responsavelId = dono;
  servidor.tarefas.push(t);
  return t;
}

class ErroDoServidor extends Error {
  constructor(
    readonly status: number,
    mensagem: string,
  ) {
    super(mensagem);
  }
}

async function repositorio(grupo: string, metodo: string, args: unknown[]): Promise<Response> {
  servidor.chamadas.push({ grupo, metodo, args });
  const falha = servidor.falhas.get(`${grupo}.${metodo}`);
  if (falha) return erro(falha.mensagem, falha.status);
  const resposta = (resultado: unknown) => json(resultado === undefined ? { vazio: true, versao: 1 } : { resultado, versao: 1 });
  try {
    if (grupo === 'tarefas') {
      if (metodo === 'comandas') return resposta(comandas());
      if (metodo === 'listar') return resposta(servidor.tarefas);
      if (metodo === 'comecarEtapa') return resposta([comecar(args[0] as DadosDaEtapa)]);
      if (metodo === 'concluirEtapa') {
        const d = args[0] as DadosDaEtapa;
        const feitas = servidor.tarefas.filter((t) => t.pedidoId === d.pedidoId && t.produtoId === d.produtoId && t.bloco === d.bloco && t.estado === 'Em Andamento');
        feitas.forEach((t) => (t.estado = 'Concluída'));
        return resposta(feitas);
      }
      if (metodo === 'concluirComanda') {
        const d = args[0] as {
          pedidoId: string;
          seFaltar?: 'baixar-o-que-existe';
        };
        if (servidor.semSaldo && !d.seFaltar) throw new ErroDoServidor(409, FALTA_DE_FARINHA);
        const feitas: TarefaNoQuadro[] = [];
        // na ordem de fazer: cada etapa começa e termina antes da seguinte
        for (const item of comandas().find((c) => c.pedidoId === d.pedidoId)!.itens)
          for (const e of item.etapas.filter((x) => ['A Fazer', 'Aguardando', 'Em Andamento'].includes(x.situacao))) {
            const t =
              e.situacao === 'Em Andamento'
                ? servidor.tarefas.find((x) => x.pedidoId === d.pedidoId && x.bloco === e.bloco && x.estado === 'Em Andamento')!
                : comecar({
                    pedidoId: d.pedidoId,
                    produtoId: item.produtoId,
                    bloco: e.bloco,
                    ...(d.seFaltar ? { seFaltar: d.seFaltar } : {}),
                  });
            t.estado = 'Concluída';
            feitas.push(t);
          }
        return resposta(feitas);
      }
      if (metodo === 'cancelar') {
        const [id] = args as [string];
        const t = servidor.tarefas.find((x) => x.id === id)!;
        t.estado = 'Cancelada';
        return resposta(undefined);
      }
      if (metodo === 'atribuirEtapa') {
        const d = args[0] as {
          pedidoId: string;
          produtoId: string;
          bloco: number;
          membroId: string | null;
        };
        const chave = chaveDaEtapa(d.pedidoId, d.produtoId, d.bloco);
        if (d.membroId) servidor.responsaveis.set(chave, d.membroId);
        else servidor.responsaveis.delete(chave);
        return resposta(undefined);
      }
    }
    if (grupo === 'equipeDaCozinha') {
      if (metodo === 'listar') return resposta(servidor.equipe);
      if (metodo === 'salvar') {
        const dados = args[0] as {
          id?: string;
          nome: string;
          funcao: string;
          ativo?: boolean;
        };
        const atual = dados.id ? servidor.equipe.find((m) => m.id === dados.id) : undefined;
        if (atual)
          Object.assign(atual, {
            nome: dados.nome,
            funcao: dados.funcao,
            ativo: dados.ativo ?? atual.ativo,
          });
        else
          servidor.equipe.push({
            id: `m-${servidor.equipe.length + 1}`,
            nome: dados.nome,
            funcao: dados.funcao,
            ativo: dados.ativo ?? true,
          });
        return resposta(undefined);
      }
    }
    // o que as consultas de estoque e de pedidos leem depois de gravar (nada disso é a tela)
    if (metodo === 'listar' || metodo === 'faltas' || metodo === 'obter') return resposta(grupo === 'precos' ? {} : []);
  } catch (e) {
    if (e instanceof ErroDoServidor) return erro(e.message, e.status);
    throw e;
  }
  return erro(`Método desconhecido: ${grupo}.${metodo}`, 404);
}

const fetchFalso = vi.fn(async (url: string, init?: RequestInit) => {
  const caminho = new URL(url).pathname;
  if (caminho === '/api/regramais/entrada') {
    return json({
      loja: {
        id: 'l1',
        nome: 'Festa Salva',
        endereco: 'menu.festasalva.com.br/festa-salva',
      },
      papel: servidor.papel,
      plataforma: false,
    });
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

function montar(inicial = '/encomendas/cozinha') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const tela = render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[inicial]}>
        <Routes>
          <Route
            path="/encomendas/cozinha"
            element={
              <>
                <LocalAtual />
                <CozinhaPage />
              </>
            }
          />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return { ...tela, qc };
}

/** Espera a resposta da entrada (o papel) ser aplicada: "sem botão" também vale enquanto o papel ainda carrega. */
const esperarOPapel = (qc: QueryClient) => waitFor(() => expect(qc.getQueryState(['encomendas', 'entrada', 'u1'])?.status).toBe('success'));

beforeEach(() => {
  servidor.pedidos = [];
  servidor.tarefas = [];
  servidor.equipe = [];
  servidor.responsaveis = new Map();
  servidor.semSaldo = false;
  servidor.comPreparoPronto = false;
  servidor.papel = 'adm';
  servidor.chamadas = [];
  servidor.falhas = new Map();
  estado.token = 'token-da-sessao';
  localStorage.clear();
  fetchFalso.mockClear();
  vi.stubGlobal('fetch', fetchFalso);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const clicar = (el: Element) => fireEvent.click(el);
const botao = (nome: string | RegExp) => screen.getByRole('button', { name: nome });
const digitar = (campo: HTMLElement, texto: string) => fireEvent.change(campo, { target: { value: texto } });
const etapa = (nome: string) => within(screen.getByRole('list', { name: `Etapas: ${LIMAO.nome}` })).getByRole('listitem', { name: nome });

/** O botão de uma lista de escolha (cada uma mora num grupo com o nome dela). */
const botaoDoFiltro = (rotulo: string, dentro: HTMLElement | Document = document) =>
  within(dentro as HTMLElement)
    .getByRole('group', { name: rotulo })
    .querySelector('button') as HTMLButtonElement;
const abrirMenu = (b: HTMLElement) => fireEvent.keyDown(b, { key: 'Enter' }); // o jsdom não tem PointerEvent de verdade
function escolher(rotulo: string, nome: string, dentro?: HTMLElement) {
  abrirMenu(botaoDoFiltro(rotulo, dentro));
  const opcao = screen.getAllByRole('menuitemcheckbox').find((o) => o.textContent === nome);
  if (!opcao) throw new Error(`Opção "${nome}" não encontrada em ${rotulo}.`);
  fireEvent.click(opcao);
}
const opcoesDe = (rotulo: string) => {
  abrirMenu(botaoDoFiltro(rotulo));
  return screen.getAllByRole('menuitemcheckbox').map((o) => o.textContent);
};

/** Abre a comanda do pedido (pelo endereço) e espera o passo a passo. */
async function abrirAComanda(p: Pedido, papelEsperado: 'adm' | 'leitura' = 'adm') {
  const { qc } = montar(`/encomendas/cozinha?pedido=${p.id}`);
  await screen.findByRole('list', { name: `Etapas: ${LIMAO.nome}` });
  await esperarOPapel(qc);
  if (papelEsperado === 'adm') await waitFor(() => expect(screen.getAllByRole('button', { name: /^Começar: / }).length).toBeGreaterThan(0));
  return qc;
}

// ================= as comandas =================

describe('Cozinha: as comandas', () => {
  it('sem título repetido, sem <select>, página encostada na esquerda; sem pedidos, avisa; a Equipe fica só aqui e a pessoa nova é salva', async () => {
    montar();
    expect(await screen.findByText('Nenhuma comanda pendente. Os pedidos com pagamento confirmado aparecem aqui automaticamente.')).toBeInTheDocument();
    const pagina = document.querySelector('.max-w-7xl')!;
    expect(pagina).toHaveClass('px-4', 'md:px-8');
    expect(pagina).not.toHaveClass('mx-auto');
    expect(screen.queryByRole('heading', { level: 1 })).toBeNull();
    expect(document.querySelector('select')).toBeNull();
    // sem os seletores antigos (situação e responsável)
    expect(screen.queryByRole('combobox')).toBeNull();

    clicar(botao('Equipe'));
    expect(await screen.findByText('Nenhuma pessoa na equipe.')).toBeInTheDocument();
    expect(await screen.findByTestId('local')).toHaveTextContent('/encomendas/cozinha?aba=equipe');
    await waitFor(() => expect(botao('Nova pessoa')).toBeInTheDocument());
    clicar(botao('Nova pessoa'));
    const janela = within(await screen.findByRole('dialog', { name: 'Nova pessoa' }));
    digitar(janela.getByLabelText('Nome'), 'Bia Lima');
    digitar(janela.getByLabelText('Função'), 'Confeiteira');
    clicar(janela.getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Pessoa salva.');
    expect(chamadasDe('salvar')[0].args).toEqual([{ nome: 'Bia Lima', funcao: 'Confeiteira', ativo: true }]);
    expect(await screen.findByRole('listitem', { name: 'Bia Lima' })).toHaveTextContent('Confeiteira');
  });

  it('o pedido confirmado chega inteiro como comanda; abrir mostra o passo a passo; começar baixa o estoque pelo servidor e concluir não baixa de novo', async () => {
    const p = criar(1, {
      entrega: { tipo: 'retirada', data: '2026-12-24', horario: '10:00' },
      observacoes: 'Sem raspas',
    });
    montar();
    const cartao = await screen.findByRole('button', {
      name: `Abrir a comanda do pedido ${numeroDe(p)}`,
    });
    expect(cartao).toHaveTextContent('Ana');
    expect(cartao).not.toHaveTextContent('Sigilosa');
    expect(cartao).not.toHaveTextContent('R$');
    expect(cartao).toHaveTextContent('Retirada · qui, 24/12 · 10:00');
    expect(cartao).toHaveTextContent(`1 × ${LIMAO.nome}`);
    expect(cartao).toHaveTextContent('0 de 4 etapas prontas');
    clicar(cartao);

    expect(await screen.findByText('Sem raspas')).toBeInTheDocument();
    expect(await screen.findByTestId('local')).toHaveTextContent(`/encomendas/cozinha?pedido=${p.id}`);
    const lista = within(screen.getByRole('list', { name: `Etapas: ${LIMAO.nome}` }));
    expect(lista.getAllByRole('listitem').map((l) => l.getAttribute('aria-label'))).toEqual([BASE, 'Creme de limão', 'Merengue', MONTAGEM]);
    expect(within(etapa(MONTAGEM)).getByText('Antes, termine: Base doce assada 25cm, Creme de limão, Merengue.')).toBeInTheDocument();
    expect(within(etapa(BASE)).getByRole('table', { name: `O que usa: ${BASE}` })).toBeInTheDocument();
    expect(screen.getByText(/Feito em 4 etapas, uma depois da outra/)).toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 1 })).toBeNull();

    await waitFor(() => expect(within(etapa(BASE)).getByRole('button', { name: `Começar: ${BASE}` })).toBeInTheDocument());
    clicar(within(etapa(BASE)).getByRole('button', { name: `Começar: ${BASE}` }));
    const janela = within(await screen.findByRole('dialog', { name: `Começar: ${BASE}` }));
    expect(janela.getByText('Ao começar, o estoque é baixado uma vez só.')).toBeInTheDocument();
    clicar(janela.getByRole('button', { name: 'Começar' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Etapa começada. Estoque baixado.');
    expect(chamadasDe('comecarEtapa')).toHaveLength(1);
    expect(chamadasDe('comecarEtapa')[0].args).toEqual([{ pedidoId: p.id, produtoId: LIMAO.produtoId, bloco: ETAPA.base }]);
    await waitFor(() => expect(within(etapa(BASE)).getByText('Em andamento')).toBeInTheDocument());
    expect(within(etapa(BASE)).queryByRole('button', { name: `Começar: ${BASE}` })).toBeNull();

    clicar(within(etapa(BASE)).getByRole('button', { name: `Concluir: ${BASE}` }));
    const concluir = within(await screen.findByRole('dialog', { name: `Concluir: ${BASE}` }));
    expect(concluir.getByText('Concluir não baixa o estoque de novo.')).toBeInTheDocument();
    clicar(concluir.getByRole('button', { name: 'Concluir etapa' }));
    await waitFor(() => expect(within(etapa(BASE)).getByText('Pronta')).toBeInTheDocument());
    expect(chamadasDe('concluirEtapa')[0].args).toEqual([{ pedidoId: p.id, produtoId: LIMAO.produtoId, bloco: ETAPA.base }]);
    expect(chamadasDe('comecarEtapa')).toHaveLength(1);
    // voltar ao quadro: o progresso aparece no cartão
    clicar(botao('Voltar às comandas'));
    expect(await screen.findByRole('button', { name: /Abrir a comanda/ })).toHaveTextContent('1 de 4 etapas prontas');
    expect(await screen.findByTestId('local')).toHaveTextContent('/encomendas/cozinha');
  });

  it('"Concluir comanda" faz o pedido inteiro de uma vez; etapa por etapa continua; sem histórico na comanda', async () => {
    const p = criar(1);
    await abrirAComanda(p);
    expect(screen.queryByRole('button', { name: /Histórico/ })).toBeNull();

    clicar(botao('Concluir comanda'));
    const janela = within(await screen.findByRole('dialog', { name: 'Concluir comanda' }));
    expect(janela.getByText(MONTAGEM)).toBeInTheDocument();
    clicar(janela.getByRole('button', { name: 'Voltar' }));
    expect(chamadasDe('concluirComanda')).toHaveLength(0);

    clicar(botao('Concluir comanda'));
    clicar(within(await screen.findByRole('dialog', { name: 'Concluir comanda' })).getByRole('button', { name: 'Concluir comanda' }));
    expect(await screen.findByText('Comanda concluída.')).toBeInTheDocument();
    expect(await screen.findByText('Pedido pronto na cozinha.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Concluir comanda' })).toBeNull();
    expect(chamadasDe('concluirComanda')[0].args).toEqual([{ pedidoId: p.id }]);
  });

  it('preparo pronto no estoque: a etapa aparece "Pronto no estoque" e, quando a montagem começa, avisa que foi descontado dos Preparos prontos', async () => {
    servidor.comPreparoPronto = true;
    const p = criar(1);
    for (const bloco of [ETAPA.creme, ETAPA.merengue]) {
      comecar({ pedidoId: p.id, produtoId: LIMAO.produtoId, bloco }).estado = 'Concluída';
    }
    await abrirAComanda(p);
    expect(within(etapa(BASE)).getByText('Pronto no estoque: Base doce pronta')).toBeInTheDocument();
    expect(within(etapa(BASE)).getByText('Será descontado dos preparos prontos quando a etapa seguinte começar.')).toBeInTheDocument();
    expect(within(etapa(BASE)).queryByRole('button', { name: `Começar: ${BASE}` })).toBeNull();

    clicar(
      within(etapa(MONTAGEM)).getByRole('button', {
        name: `Começar: ${MONTAGEM}`,
      }),
    );
    const janela = within(await screen.findByRole('dialog', { name: `Começar: ${MONTAGEM}` }));
    expect(janela.getByText('Os preparos prontos da lista serão descontados do estoque.')).toBeInTheDocument();
    clicar(janela.getByRole('button', { name: 'Começar' }));
    expect(await screen.findByText('Etapa começada. Estoque baixado. Este preparo foi descontado dos preparos prontos.')).toBeInTheDocument();
    await waitFor(() => expect(within(etapa(MONTAGEM)).getByText('Este preparo foi descontado dos preparos prontos.')).toBeInTheDocument());
    expect(within(etapa(BASE)).getByText('Este preparo foi descontado dos preparos prontos.')).toBeInTheDocument();

    clicar(
      within(etapa(MONTAGEM)).getByRole('button', {
        name: `Concluir: ${MONTAGEM}`,
      }),
    );
    clicar(within(await screen.findByRole('dialog', { name: `Concluir: ${MONTAGEM}` })).getByRole('button', { name: 'Concluir etapa' }));
    expect(await screen.findByText('Pedido pronto na cozinha.')).toBeInTheDocument();
  });

  it('sem saldo: avisa, nada é baixado e deixa decidir; o atalho para registrar a entrada abre os insumos em outra aba; cancelar depois da baixa pede quanto volta', async () => {
    servidor.semSaldo = true;
    const p = criar(1);
    await abrirAComanda(p);
    clicar(screen.getByRole('button', { name: `Começar: ${BASE}` }));
    const janela = within(await screen.findByRole('dialog', { name: `Começar: ${BASE}` }));
    expect(janela.getByText('Não há saldo suficiente no estoque.')).toBeInTheDocument();
    const atalho = janela.getByRole('link', {
      name: 'Registrar entrada primeiro',
    });
    expect(atalho).toHaveAttribute('href', 'https://menu.festasalva.com.br/adm/insumos');
    expect(atalho).toHaveAttribute('target', '_blank');
    expect(atalho).toHaveAttribute('rel', 'noopener noreferrer');
    expect(servidor.tarefas).toEqual([]);
    expect(chamadasDe('comecarEtapa')).toHaveLength(0);
    clicar(janela.getByRole('button', { name: 'Prosseguir baixando o que existe' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Etapa começada.');
    expect(chamadasDe('comecarEtapa')[0].args).toEqual([
      {
        pedidoId: p.id,
        produtoId: LIMAO.produtoId,
        bloco: ETAPA.base,
        seFaltar: 'baixar-o-que-existe',
      },
    ]);

    await waitFor(() => expect(within(etapa(BASE)).getByRole('button', { name: `Cancelar: ${BASE}` })).toBeInTheDocument());
    clicar(within(etapa(BASE)).getByRole('button', { name: `Cancelar: ${BASE}` }));
    const cancelar = within(await screen.findByRole('dialog', { name: `Cancelar: ${BASE}` }));
    clicar(cancelar.getByRole('button', { name: 'Cancelar etapa' }));
    expect(await cancelar.findByText('Informe o nome de quem está cancelando.')).toBeInTheDocument();
    expect(chamadasDe('cancelar')).toHaveLength(0);
    digitar(cancelar.getByLabelText(/Volta ao estoque: Farinha de trigo/), '0,05');
    digitar(cancelar.getByLabelText('Responsável pelo cancelamento'), 'Bia');
    clicar(cancelar.getByRole('button', { name: 'Cancelar etapa' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Etapa cancelada. Ela volta para fazer.');
    expect(chamadasDe('cancelar')[0].args).toEqual([
      servidor.tarefas[0].id,
      {
        responsavel: 'Bia',
        motivo: '',
        devolucoes: [
          {
            alvo: 'insumo',
            alvoId: FARINHA.id,
            quantidade: 0.05,
            unidade: 'g',
          },
        ],
      },
    ]);
    await waitFor(() => expect(within(etapa(BASE)).getByRole('button', { name: `Começar: ${BASE}` })).toBeInTheDocument());
  });

  it('"Concluir comanda" sem saldo: avisa antes o que falta e só segue com a decisão; nada é baixado ao voltar', async () => {
    servidor.semSaldo = true;
    const p = criar(1);
    await abrirAComanda(p);
    clicar(botao('Concluir comanda'));
    const janela = within(await screen.findByRole('dialog', { name: 'Concluir comanda' }));
    expect(janela.getByText('Não há saldo suficiente no estoque para concluir a comanda.')).toBeInTheDocument();
    expect(janela.getByText(/^Falta: .*Farinha de trigo \(faltam/)).toBeInTheDocument();
    expect(janela.getByRole('link', { name: 'Registrar entrada primeiro' })).toHaveAttribute('href', 'https://menu.festasalva.com.br/adm/insumos');
    // não há como concluir "sem querer": o botão é a decisão de seguir baixando o que existe
    expect(janela.queryByRole('button', { name: 'Concluir comanda' })).toBeNull();
    clicar(janela.getByRole('button', { name: 'Prosseguir baixando o que existe' }));
    expect(await screen.findByText('Comanda concluída.')).toBeInTheDocument();
    expect(chamadasDe('concluirComanda')[0].args).toEqual([{ pedidoId: p.id, seFaltar: 'baixar-o-que-existe' }]);
  });

  it('o servidor recusa por falta no estoque ao concluir: a janela mostra a mensagem dele e continua aberta', async () => {
    const p = criar(1);
    await abrirAComanda(p);
    clicar(screen.getByRole('button', { name: `Começar: ${BASE}` }));
    clicar(within(await screen.findByRole('dialog', { name: `Começar: ${BASE}` })).getByRole('button', { name: 'Começar' }));
    await screen.findByRole('status');
    await waitFor(() => expect(within(etapa(BASE)).getByRole('button', { name: `Concluir: ${BASE}` })).toBeInTheDocument());

    servidor.falhas.set('tarefas.concluirEtapa', {
      status: 409,
      mensagem: 'Saldo insuficiente para concluir a tarefa: Farinha de trigo (faltam 100 g).',
    });
    clicar(within(etapa(BASE)).getByRole('button', { name: `Concluir: ${BASE}` }));
    const janela = within(await screen.findByRole('dialog', { name: `Concluir: ${BASE}` }));
    clicar(janela.getByRole('button', { name: 'Concluir etapa' }));
    expect(await janela.findByText('Saldo insuficiente para concluir a tarefa: Farinha de trigo (faltam 100 g).')).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: `Concluir: ${BASE}` })).toBeInTheDocument();
    expect(janela.queryByText('Não foi possível concluir.')).toBeNull();
    // erro de rede: a mensagem de sempre
    servidor.falhas.set('tarefas.concluirEtapa', {
      status: 500,
      mensagem: 'boom',
    });
    clicar(janela.getByRole('button', { name: 'Concluir etapa' }));
    expect(await janela.findByText('Não foi possível concluir.')).toBeInTheDocument();
  });

  it('depois de gravar, refaz as tarefas, as comandas, a equipe, o estoque e os pedidos', async () => {
    const p = criar(1);
    const qc = await abrirAComanda(p);
    const invalidadas = vi.spyOn(qc, 'invalidateQueries');
    clicar(screen.getByRole('button', { name: `Começar: ${BASE}` }));
    clicar(within(await screen.findByRole('dialog', { name: `Começar: ${BASE}` })).getByRole('button', { name: 'Começar' }));
    await screen.findByRole('status');
    const chaves = invalidadas.mock.calls.map(([f]) => JSON.stringify((f as { queryKey: unknown }).queryKey));
    for (const chave of ['tarefas', 'comandas', 'equipe-da-cozinha', 'pedidos', 'insumos', 'preparos', 'movimentacoes', 'lista-de-compras', 'precos', 'receitas', 'produtos'])
      expect(chaves, chave).toContain(JSON.stringify(['encomendas', chave]));
  });

  it('o endereço continua o de hoje: ?pedido= abre a comanda e ?aba=equipe abre a equipe; o Voltar do aparelho leva ao quadro', async () => {
    const p = criar(1);
    const { unmount } = montar(`/encomendas/cozinha?pedido=${p.id}`);
    expect(
      await screen.findByRole('article', {
        name: `Comanda do pedido ${numeroDe(p)}`,
      }),
    ).toBeInTheDocument();
    // com a comanda aberta, as abas somem
    expect(screen.queryByRole('button', { name: 'Equipe' })).toBeNull();
    unmount();
    montar('/encomendas/cozinha?aba=equipe');
    expect(await screen.findByText('Nenhuma pessoa na equipe.')).toBeInTheDocument();
  });
});

// ================= responsável de cada etapa =================

describe('Responsável de cada etapa (15/10/2026)', () => {
  const nomeDoFiltro = (nome: string) => `Responsável: ${nome}`;

  it('escolhe o responsável da etapa entre as pessoas ativas da equipe; fica guardado, passa para a tarefa e não começa nem conclui nada', async () => {
    servidor.equipe = [
      { id: 'm-1', nome: 'Bia Lima', funcao: 'Confeiteira', ativo: true },
      { id: 'm-2', nome: 'Caio Reis', funcao: 'Auxiliar', ativo: true },
      { id: 'm-3', nome: 'Davi Fora', funcao: 'Auxiliar', ativo: false },
    ];
    const p = criar(1);
    await abrirAComanda(p);
    expect(document.querySelector('select')).toBeNull();

    // só quem está ativo na equipe; a etapa começa sem responsável
    await waitFor(() => expect(botaoDoFiltro(nomeDoFiltro(BASE), etapa(BASE))).toHaveTextContent('Sem responsável'));
    abrirMenu(botaoDoFiltro(nomeDoFiltro(BASE), etapa(BASE)));
    expect(screen.getAllByRole('menuitemcheckbox').map((o) => o.textContent)).toEqual(['Sem responsável', 'Bia Lima · Confeiteira', 'Caio Reis · Auxiliar']);
    fireEvent.keyDown(document.activeElement ?? document.body, {
      key: 'Escape',
    });
    escolher(nomeDoFiltro(BASE), 'Bia Lima · Confeiteira', etapa(BASE));
    await waitFor(() => expect(botaoDoFiltro(nomeDoFiltro(BASE), etapa(BASE))).toHaveTextContent('Bia Lima · Confeiteira'));
    expect(chamadasDe('atribuirEtapa')[0].args).toEqual([
      {
        pedidoId: p.id,
        produtoId: LIMAO.produtoId,
        bloco: ETAPA.base,
        membroId: 'm-1',
      },
    ]);
    // nada começou nem mudou nas outras etapas
    expect(servidor.tarefas).toEqual([]);
    expect(botaoDoFiltro(nomeDoFiltro('Creme de limão'), etapa('Creme de limão'))).toHaveTextContent('Sem responsável');
    expect(within(etapa(BASE)).getByText('A fazer')).toBeInTheDocument();

    // começar a etapa: a tarefa nasce com o responsável escolhido
    clicar(within(etapa(BASE)).getByRole('button', { name: `Começar: ${BASE}` }));
    clicar(within(await screen.findByRole('dialog', { name: `Começar: ${BASE}` })).getByRole('button', { name: 'Começar' }));
    await waitFor(() => expect(servidor.tarefas.map((t) => [t.etapa, t.estado, t.responsavelId])).toEqual([[BASE, 'Em Andamento', 'm-1']]));

    // trocar e tirar o responsável só muda o responsável (a etapa continua em andamento)
    await waitFor(() => expect(within(etapa(BASE)).getByText('Em andamento')).toBeInTheDocument());
    escolher(nomeDoFiltro(BASE), 'Caio Reis · Auxiliar', etapa(BASE));
    await waitFor(() =>
      expect(chamadasDe('atribuirEtapa')[1].args).toEqual([
        {
          pedidoId: p.id,
          produtoId: LIMAO.produtoId,
          bloco: ETAPA.base,
          membroId: 'm-2',
        },
      ]),
    );
    await waitFor(() => expect(botaoDoFiltro(nomeDoFiltro(BASE), etapa(BASE))).toHaveTextContent('Caio Reis · Auxiliar'));
    escolher(nomeDoFiltro(BASE), 'Sem responsável', etapa(BASE));
    await waitFor(() =>
      expect(chamadasDe('atribuirEtapa')[2].args).toEqual([
        {
          pedidoId: p.id,
          produtoId: LIMAO.produtoId,
          bloco: ETAPA.base,
          membroId: null,
        },
      ]),
    );
    await waitFor(() => expect(botaoDoFiltro(nomeDoFiltro(BASE), etapa(BASE))).toHaveTextContent('Sem responsável'));
    expect(chamadasDe('comecarEtapa')).toHaveLength(1);
    expect(servidor.tarefas.map((t) => t.estado)).toEqual(['Em Andamento']);
  });

  it('sem ninguém na equipe, a etapa avisa; quem já responde e saiu da equipe continua aparecendo; a etapa pronta só mostra o nome', async () => {
    const p = criar(1);
    await abrirAComanda(p);
    expect((await within(etapa(BASE)).findAllByText('Nenhuma pessoa na equipe da cozinha.')).length).toBeGreaterThan(0);
    cleanup();

    servidor.equipe = [{ id: 'm-3', nome: 'Davi Fora', funcao: 'Auxiliar', ativo: false }];
    servidor.responsaveis.set(chaveDaEtapa(p.id, LIMAO.produtoId, ETAPA.base), 'm-3');
    await abrirAComanda(p);
    await waitFor(() => expect(botaoDoFiltro(nomeDoFiltro(BASE), etapa(BASE))).toHaveTextContent('Davi Fora · Auxiliar'));
    cleanup();

    const t = comecar({
      pedidoId: p.id,
      produtoId: LIMAO.produtoId,
      bloco: ETAPA.base,
    });
    t.estado = 'Concluída';
    montar(`/encomendas/cozinha?pedido=${p.id}`);
    await screen.findByRole('list', { name: `Etapas: ${LIMAO.nome}` });
    expect(await within(etapa(BASE)).findByText('Davi Fora')).toBeInTheDocument();
    expect(within(etapa(BASE)).queryByRole('group', { name: nomeDoFiltro(BASE) })).toBeNull();
  });

  it('a equipe mostra as tarefas em curso de cada pessoa, e Editar muda nome, função e se está na equipe', async () => {
    servidor.equipe = [
      { id: 'm-1', nome: 'Bia Lima', funcao: 'Confeiteira', ativo: true },
      { id: 'm-3', nome: 'Davi Fora', funcao: 'Auxiliar', ativo: false },
    ];
    const p = criar(1);
    servidor.responsaveis.set(chaveDaEtapa(p.id, LIMAO.produtoId, ETAPA.base), 'm-1');
    comecar({ pedidoId: p.id, produtoId: LIMAO.produtoId, bloco: ETAPA.base });
    montar('/encomendas/cozinha?aba=equipe');
    const bia = within(await screen.findByRole('listitem', { name: 'Bia Lima' }));
    expect(bia.getByRole('list', { name: 'Tarefas de Bia Lima' })).toHaveTextContent(`Pedido ${numeroDe(p)}`);
    expect(bia.getByRole('list', { name: 'Tarefas de Bia Lima' })).toHaveTextContent('Em andamento');
    expect(within(screen.getByRole('listitem', { name: 'Davi Fora' })).getByText('Fora da equipe')).toBeInTheDocument();
    expect(within(screen.getByRole('listitem', { name: 'Davi Fora' })).getByText('Nenhuma tarefa em curso.')).toBeInTheDocument();

    await waitFor(() => expect(bia.getByRole('button', { name: 'Editar: Bia Lima' })).toBeInTheDocument());
    clicar(bia.getByRole('button', { name: 'Editar: Bia Lima' }));
    const janela = within(await screen.findByRole('dialog', { name: 'Editar pessoa' }));
    expect(janela.getByLabelText('Nome')).toHaveValue('Bia Lima');
    digitar(janela.getByLabelText('Nome'), '');
    clicar(janela.getByRole('button', { name: 'Salvar' }));
    expect(await janela.findByText('Informe o nome.')).toBeInTheDocument();
    expect(chamadasDe('salvar')).toHaveLength(0);
    digitar(janela.getByLabelText('Nome'), 'Bia Lima Souza');
    clicar(
      janela.getByRole('checkbox', {
        name: 'Na equipe (pode receber tarefas)',
      }),
    );
    clicar(janela.getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Pessoa salva.');
    expect(chamadasDe('salvar')[0].args).toEqual([
      {
        id: 'm-1',
        nome: 'Bia Lima Souza',
        funcao: 'Confeiteira',
        ativo: false,
      },
    ]);
  });
});

// ================= papel `leitura` =================

describe('Cozinha: papel leitura', () => {
  it('só vê: sem começar, concluir, cancelar, "Concluir comanda", responsável, nova pessoa nem editar; "Imprimir comanda" continua', async () => {
    servidor.papel = 'leitura';
    servidor.equipe = [{ id: 'm-1', nome: 'Bia Lima', funcao: 'Confeiteira', ativo: true }];
    const p = criar(1);
    servidor.responsaveis.set(chaveDaEtapa(p.id, LIMAO.produtoId, ETAPA.merengue), 'm-1');
    comecar({ pedidoId: p.id, produtoId: LIMAO.produtoId, bloco: ETAPA.base });
    const qc = await abrirAComanda(p, 'leitura');
    // a comanda e o responsável de hoje chegaram (dependem das mesmas respostas do servidor)
    expect(await within(etapa('Merengue')).findByText('Bia Lima')).toBeInTheDocument();
    await esperarOPapel(qc);
    expect(qc.getQueryData<{ papel: string }>(['encomendas', 'entrada', 'u1'])?.papel).toBe('leitura');

    expect(screen.queryByRole('button', { name: /^Começar/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Concluir/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Cancelar/ })).toBeNull();
    expect(screen.queryByRole('group', { name: /^Responsável:/ })).toBeNull();
    expect(document.querySelector('select')).toBeNull();
    expect(screen.getByRole('button', { name: `Imprimir comanda ${numeroDe(p)}` })).toBeInTheDocument();
    // o que já está na tela continua à vista
    expect(within(etapa(BASE)).getByText('Em andamento')).toBeInTheDocument();
  });

  it('na equipe, só vê as pessoas e as tarefas, sem Nova pessoa nem Editar', async () => {
    servidor.papel = 'leitura';
    servidor.equipe = [{ id: 'm-1', nome: 'Bia Lima', funcao: 'Confeiteira', ativo: true }];
    const { qc } = montar('/encomendas/cozinha?aba=equipe');
    expect(await screen.findByRole('listitem', { name: 'Bia Lima' })).toBeInTheDocument();
    await esperarOPapel(qc);
    expect(qc.getQueryData<{ papel: string }>(['encomendas', 'entrada', 'u1'])?.papel).toBe('leitura');
    expect(screen.queryByRole('button', { name: 'Nova pessoa' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Editar/ })).toBeNull();
  });
});

// ================= imprimir a comanda =================

describe('imprimir a comanda', () => {
  const semDadosProibidos = (texto: string) => {
    for (const proibido of ['R$', '100', '200', 'PIX', 'Pagamento', 'Confirmado', 'ana@ex.com', '98765-4321', '97777-6666', 'Ana', 'Souza', 'Sigilosa', 'Carlos', 'Rua Secreta', 'CEP'])
      expect(texto, proibido).not.toContain(proibido);
  };
  const pedidoDeImpressao = () =>
    criar(2, {
      entrega: { tipo: 'entrega' },
      endereco: {
        cep: '01234-567',
        logradouro: 'Rua Secreta',
        numero: '99',
        complemento: '',
        bairro: 'Centro',
        cidade: 'São Paulo',
        uf: 'SP',
      },
      horarioParaReceber: {
        periodo: 'personalizado',
        de: '13:00',
        ate: '15:00',
      },
      responsavelPeloRecebimento: {
        nome: 'Carlos Porteiro',
        contato: '(11) 97777-6666',
      },
      observacoes: 'Sem castanhas, por favor',
    });

  it('o botão "Imprimir comanda" está no cartão e na comanda aberta; a prévia não tem preço nem contato e imprime só a comanda', async () => {
    const imprimir = vi.spyOn(window, 'print').mockImplementation(() => {});
    const p = pedidoDeImpressao();
    montar();
    const n = numeroDe(p);
    const lista = within(await screen.findByRole('list', { name: 'Comandas para fazer' }));
    expect(lista.getByRole('button', { name: `Imprimir comanda ${n}` })).toHaveTextContent('Imprimir comanda');

    // na comanda aberta
    clicar(lista.getByRole('button', { name: `Abrir a comanda do pedido ${n}` }));
    clicar(await screen.findByRole('button', { name: `Imprimir comanda ${n}` }));
    const janela = within(await screen.findByRole('dialog', { name: `Imprimir comanda ${n}` }));
    const previa = janela.getByRole('article', {
      name: `Comanda impressa do pedido ${n}`,
    });
    const texto = previa.textContent ?? '';
    expect(texto).toContain(`Comanda ${n}`);
    expect(texto).toContain('Entrega');
    expect(texto).toContain('Preferência de horário: Das 13:00 às 15:00');
    expect(texto).toContain(`2 × ${LIMAO.nome}`);
    // o passo a passo de cada produto, com quanto fazer
    expect(previa.querySelectorAll('ol li').length).toBeGreaterThan(1);
    expect(texto).toMatch(/\d g/);
    expect(texto).toContain('Observação');
    expect(texto).toContain('Sem castanhas, por favor');
    semDadosProibidos(texto.replace(/\d+(,\d+)? g/g, ''));
    // preto no branco, mesmo no modo escuro
    expect(previa).toHaveStyle({
      color: 'rgb(0, 0, 0)',
      background: 'rgb(255, 255, 255)',
    });

    // enquanto a janela está aberta, a impressão leva só a comanda (o resto da página some: o menu e o topo do Regra+ também)
    const impressao = document.querySelector('[data-impressao-da-comanda]')!;
    expect(impressao.parentElement).toBe(document.body);
    expect(impressao.querySelector('style')!.textContent).toContain('body > *:not([data-impressao-da-comanda]) { display: none !important; }');
    semDadosProibidos((impressao.querySelector('[data-comanda-impressa]')!.textContent ?? '').replace(/\d+(,\d+)? g/g, ''));
    clicar(janela.getByRole('button', { name: 'Imprimir' }));
    expect(imprimir).toHaveBeenCalledTimes(1);

    // fechou: a página volta a imprimir normalmente
    clicar(janela.getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(document.querySelector('[data-impressao-da-comanda]')).toBeNull());
  });

  it('a largura (80 mm, 58 mm ou A4) muda só a largura da impressão e fica guardada neste aparelho', async () => {
    vi.spyOn(window, 'print').mockImplementation(() => {});
    const p = pedidoDeImpressao();
    montar();
    const n = numeroDe(p);
    expect(larguraGuardada()).toBe('80');
    clicar(await screen.findByRole('button', { name: `Imprimir comanda ${n}` }));
    let janela = within(await screen.findByRole('dialog'));
    expect(janela.getByRole('article')).toHaveAttribute('data-comanda-impressa', '80');
    expect(janela.getByRole('article')).toHaveStyle({ width: '72mm' });
    expect(document.querySelector('select')).toBeNull();
    escolher('Largura', '58 mm', screen.getByRole('dialog'));
    expect(janela.getByRole('article')).toHaveStyle({ width: '48mm' });
    expect(document.querySelector('[data-impressao-da-comanda] [data-comanda-impressa]')).toHaveAttribute('data-comanda-impressa', '58');
    expect(document.querySelector('[data-impressao-da-comanda] style')!.textContent).toContain('@page { margin: 1mm; }');
    expect(localStorage.getItem(CHAVE_DA_LARGURA_DA_COMANDA)).toBe('58');
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    // de novo: vem com a largura guardada
    clicar(screen.getByRole('button', { name: `Imprimir comanda ${n}` }));
    janela = within(await screen.findByRole('dialog'));
    expect(botaoDoFiltro('Largura', screen.getByRole('dialog'))).toHaveTextContent('58 mm');
    escolher('Largura', 'A4', screen.getByRole('dialog'));
    expect(document.querySelector('[data-impressao-da-comanda] style')!.textContent).toContain('@page { margin: 15mm; }');
  });

  it('sem acesso ao armazenamento do navegador, vale 80 mm e nada quebra', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('bloqueado');
    });
    expect(larguraGuardada()).toBe('80');
  });

  it('a comanda impressa: nome longo quebra a linha, sem preço nem cliente; pedido antigo por pessoa sem etapas', () => {
    const nomeLongo = 'Torta de Limão com Merengue Tostado e Calda de Frutas Vermelhas Especial da Casa Tamanho Família';
    render(
      <ComandaImpressa
        largura="58"
        comanda={{
          pedidoId: 'p',
          numero: 7,
          cliente: 'Ana',
          situacao: 'em-producao',
          situacaoDaEntrega: 'Em preparação',
          tipo: 'retirada',
          horarioDaRetirada: 'Quinta-feira, 24/12 às 10:30',
          itens: [
            {
              produtoId: 'a',
              nome: nomeLongo,
              unidades: 1,
              pessoas: 0,
              situacao: 'A Fazer',
              etapas: [],
            },
            {
              produtoId: 'b',
              nome: 'Beef Wellington',
              unidades: 0,
              pessoas: 8,
              situacao: 'A Fazer',
              etapas: [],
            },
          ],
          pronta: false,
        }}
      />,
    );
    const comanda = screen.getByRole('article', {
      name: 'Comanda impressa do pedido #0007',
    });
    expect(comanda).toHaveStyle({ width: '48mm', overflowWrap: 'anywhere' });
    expect(comanda).toHaveTextContent('Retirada');
    expect(comanda).toHaveTextContent('Horário da retirada: Quinta-feira, 24/12 às 10:30');
    expect(comanda).toHaveTextContent(`1 × ${nomeLongo}`);
    expect(comanda).toHaveTextContent('8 pessoas · Beef Wellington');
    // o nome do cliente não vai para a comanda impressa
    expect(comanda.textContent).not.toContain('Ana');
  });
});
