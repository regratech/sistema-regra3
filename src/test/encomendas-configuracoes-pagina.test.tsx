// "Configurações da loja" e o Relatório no app inteiro: cada rota abre a página de verdade, com o título no cabeçalho; as
// seis abas (os casos das páginas de adm/configuracoes.test.tsx e adm/secao-de-configuracao.test.tsx da origem) e o que se
// digita numa aba enquanto outra é salva. Os cartões têm os testes deles. O servidor é de mentira.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { ENDERECO_VAZIO } from '@/encomendas/dominio/contas';
import { configuracaoDoFreteLida } from '@/encomendas/dominio/frete';

vi.setConfig({ testTimeout: 30_000 });

vi.mock('@/integrations/supabase/client', () => ({
  supabase: { auth: { getSession: async () => ({ data: { session: { access_token: 'token', user: { id: 'u1' } } } }) } },
  cal: () => ({}),
}));
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'u1', email: 'a@b.com', user_metadata: { nome: 'Fulana' } }, loading: false, signOut: vi.fn() }),
}));
vi.mock('@/hooks/use-abas-do-menu', () => ({ useAbasDoMenu: () => ({ estados: new Map(), carregando: false }), useLigarAba: () => ({ mutate: () => {} }) }));
vi.mock('@/hooks/use-is-admin', () => ({ useIsAdmin: () => ({ isAdmin: false, loading: false }) }));
vi.mock('@/hooks/use-membership', () => ({ useMembership: () => ({ isMember: false, loading: false }) }));
vi.mock('@/hooks/use-buffet-name', () => ({ useBuffetName: () => null }));
vi.mock('@/hooks/use-meu-perfil', () => ({ useMeuPerfil: () => ({ nome: 'Fulana', avatarUrl: null }) }));
vi.mock('@/hooks/use-acoes-ao-vivo', () => ({ useAcoesAoVivo: () => {} }));
vi.mock('@/hooks/use-acesso', () => ({
  useAcesso: () => ({ isAdmin: false, loading: false, rotaInicial: '/eventos', semTela: false, expiraEm: null, diasParaVencer: null, grupos: [], pode: () => true }),
  useStatusDaSessao: () => ({ isPending: false, data: undefined }),
  useVigiaDoAcesso: () => {},
}));
vi.mock('@/components/AvisoDeVencimento', () => ({ default: () => null }));

const { AppRoutes } = await import('@/App');

const json = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status });
const inicio = () => ({
  papel: 'adm' as 'adm' | 'leitura',
  configuracao: { chavePix: '', whatsapp: '', retirada: ENDERECO_VAZIO, enderecoRetirada: '', campoNovo: 1 } as Record<string, unknown>,
  configuracaoFalha: false,
  /** A leitura da configuração que espera. */
  espera: undefined as Promise<void> | undefined,
  leituras: 0,
});
let servidor = inicio();

const fetchFalso = vi.fn(async (url: string, init: { body?: string } = {}) => {
  const caminho = new URL(url).pathname;
  if (caminho === '/api/versao') return json({ versao: 1 });
  if (caminho === '/api/regramais/entrada')
    return json({ loja: { id: 'l1', nome: 'Festa Salva', endereco: 'https://menu.festasalva.com.br/festa-salva' }, papel: servidor.papel, plataforma: false });
  if (caminho === '/api/caixa-de-entrada') return json({ festaSalva: [], meuBuffet: [], naoLidas: 0 });
  if (caminho !== '/api/repositorio') return json({ erro: 'Não encontrado.' }, 404);
  const { grupo, metodo, args } = JSON.parse(init.body!) as { grupo: string; metodo: string; args: unknown[] };
  const resposta = (resultado: unknown) => json({ resultado, versao: 1 });
  switch (`${grupo}.${metodo}`) {
    case 'configuracao.obter':
      servidor.leituras++;
      await servidor.espera;
      return servidor.configuracaoFalha ? json({ erro: 'Erro interno.' }, 500) : resposta({ ...servidor.configuracao, nomeOficial: 'Festa Salva' });
    case 'configuracao.salvar': {
      if (servidor.papel !== 'adm') return json({ erro: 'Sem permissão.', acesso: true }, 403);
      const guardar = { ...(args[0] as Record<string, unknown>) };
      delete guardar.nomeOficial; // o do cadastro nunca é gravado por aqui
      servidor.configuracao = guardar;
      return json({ vazio: true, versao: 2 });
    }
    case 'frete.obter':
      return resposta(configuracaoDoFreteLida(null));
    case 'identidade.obter':
      return resposta({ conjunto: 'ocre' });
    case 'contatoDoBuffet.obter':
      return resposta(null);
    case 'cupons.listar':
    case 'usuarios.listar':
    case 'entregadores.listar':
    case 'pedidos.listar':
      return resposta([]);
    default:
      return json({ erro: 'Não encontrado.' }, 404);
  }
});

beforeEach(() => {
  servidor = inicio();
  vi.stubGlobal('fetch', fetchFalso);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const NO_PRAZO = { timeout: 15_000 };
const Local = () => {
  const { pathname, search } = useLocation();
  return <p data-testid="local">{pathname + search}</p>;
};
const onde = () => screen.getByTestId('local').textContent;

function abrirApp(caminho: string) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 60_000 } } });
  return { ...render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[caminho]}><Local /><AppRoutes /></MemoryRouter>
    </QueryClientProvider>,
  ), qc };
}
/** Abre as Configurações da loja; `aba` é o que vem em `?aba=`. Espera os cartões. */
async function abrir(aba?: string) {
  const tela = abrirApp(`/encomendas/configuracoes${aba ? `?aba=${aba}` : ''}`);
  await waitFor(() => expect(document.querySelectorAll('[role="tabpanel"]')).toHaveLength(6), NO_PRAZO);
  return tela;
}

const PAGINAS = ['Informações da loja', 'Retirada', 'Frete', 'Cupons de desconto', 'Acessos da equipe', 'Identidade visual'];
const PARTES_DE_CADA_PAGINA: [string, string[]][] = [
  ['Informações da loja', ['Sua vitrine', 'Vitrine aberta', 'Avaliações', 'Mudar nome da loja', 'Pagamento', 'Rodapé da loja', 'Contato do responsável pela loja']],
  ['Retirada', ['Endereço de retirada', 'Horário de funcionamento para retirada']],
  ['Frete', ['Frete']],
  ['Cupons de desconto', ['Cupons de desconto']],
  ['Acessos da equipe', ['Acessos da equipe']],
  ['Identidade visual', ['Identidade visual', 'Produtos na loja']],
];
// só dentro da lista e pelo seletor: procurar por papel na página inteira, com os seis painéis montados, é lento demais
const lista = () => document.querySelector<HTMLElement>('[role="tablist"]')!;
const aba = (titulo: string) => [...lista().querySelectorAll<HTMLElement>('[role="tab"]')].find((a) => a.textContent === titulo)!;
const abrirAba = (titulo: string) => fireEvent.click(aba(titulo));
const painelDa = (titulo: string) => document.getElementById(aba(titulo).getAttribute('aria-controls')!)!;
const paineisAVista = () => [...document.querySelectorAll<HTMLElement>('[role="tabpanel"]:not([hidden])')];
const tituloDaParte = (titulo: string) => [...document.querySelectorAll<HTMLElement>('[role="tabpanel"]:not([hidden]) h2')].find((h) => h.textContent === titulo);
const parte = (titulo: string) => within(tituloDaParte(titulo)!.closest('section')!);
const digitar = (titulo: string, rotulo: string, valor: string) => fireEvent.change(parte(titulo).getByLabelText(rotulo), { target: { value: valor } });
async function salvar(titulo: string, botao: string) {
  const b = await parte(titulo).findByRole('button', { name: botao });
  await waitFor(() => expect(b).toBeEnabled());
  fireEvent.click(b);
  await parte(titulo).findByText('Salvo');
}

describe('Configurações da loja: as abas', () => {
  it('as seis, na ordem; sem ?aba= abre Informações da loja; cada uma mostra só os cartões dela', async () => {
    await abrir();
    expect(lista()).toHaveAttribute('aria-label', 'Páginas das configurações');
    expect([...lista().querySelectorAll('[role="tab"]')].map((a) => a.textContent)).toEqual(PAGINAS);
    expect(aba('Informações da loja')).toHaveAttribute('aria-selected', 'true');
    for (const [pagina, partes] of PARTES_DE_CADA_PAGINA) {
      abrirAba(pagina);
      expect(paineisAVista().map((p) => p.id)).toEqual([painelDa(pagina).id]);
      expect(painelDa(pagina)).toHaveAttribute('aria-labelledby', aba(pagina).id);
      expect([...painelDa(pagina).querySelectorAll('h2')].map((h) => h.textContent)).toEqual(partes);
      // o painel escondido leva o atributo e a classe, sem nenhuma classe que o mostre
      for (const outra of PAGINAS.filter((p) => p !== pagina)) {
        expect(painelDa(outra)).toHaveAttribute('hidden');
        expect(painelDa(outra).className).toBe('hidden');
      }
      expect(painelDa(pagina)).not.toHaveClass('hidden');
    }
  });

  it('a escolhida fica no endereço; a primeira tira o ?aba=', async () => {
    await abrir();
    abrirAba('Cupons de desconto');
    expect(onde()).toBe('/encomendas/configuracoes?aba=cupons-de-desconto');
    abrirAba('Identidade visual');
    expect(onde()).toBe('/encomendas/configuracoes?aba=identidade-visual');
    abrirAba('Informações da loja');
    expect(onde()).toBe('/encomendas/configuracoes');
  });

  it.each([
    ['informacoes-do-buffet', 'Informações da loja'],
    ['retirada', 'Retirada'],
    ['frete', 'Frete'],
    ['cupons-de-desconto', 'Cupons de desconto'],
    ['acessos-da-equipe', 'Acessos da equipe'],
    ['identidade-visual', 'Identidade visual'],
    // os nomes das abas antigas
    ['pagamento', 'Informações da loja'],
    ['contato-do-responsavel-pelo-buffet', 'Informações da loja'],
    ['endereco-de-retirada', 'Retirada'],
    ['horario-de-funcionamento-para-retirada', 'Retirada'],
    ['nao-existe', 'Informações da loja'],
  ])('?aba=%s abre %s', async (nome, pagina) => {
    await abrir(nome);
    expect(aba(pagina)).toHaveAttribute('aria-selected', 'true');
    expect(paineisAVista().map((p) => p.id)).toEqual([painelDa(pagina).id]);
  });

  it('as setas do teclado andam pela lista e abrem a página', async () => {
    await abrir();
    fireEvent.keyDown(aba('Informações da loja'), { key: 'ArrowDown' });
    expect(aba('Retirada')).toHaveFocus();
    expect(aba('Retirada')).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(aba('Retirada'), { key: 'End' });
    expect(aba('Identidade visual')).toHaveAttribute('aria-selected', 'true');
    expect([...lista().querySelectorAll<HTMLElement>('[role="tab"]')].filter((t) => t.tabIndex === 0)).toEqual([aba('Identidade visual')]);
  });

  it('"Editar em Retirada", no Frete, troca de aba', async () => {
    servidor.configuracao.retirada = { ...ENDERECO_VAZIO, logradouro: 'Rua A', numero: '1' };
    await abrir('frete');
    fireEvent.click(await screen.findByText('Editar em Retirada'));
    expect(aba('Retirada')).toHaveAttribute('aria-selected', 'true');
    expect(onde()).toBe('/encomendas/configuracoes?aba=retirada');
  });

  it('na tela larga a lista é uma coluna que para logo abaixo da barra do topo (h-11)', async () => {
    const { container } = await abrir();
    expect(container.querySelector('header')).toHaveClass('h-11');
    expect(lista()).toHaveClass('xl:sticky', 'xl:top-[calc(2.75rem+1.5rem)]', 'xl:grid-cols-1');
    expect(lista().className).not.toMatch(/\blg:/);
  });
});

describe('Configurações da loja: nada se perde entre as abas', () => {
  it('salvar uma aba não grava nem apaga o que está sendo digitado em outra; as duas salvas ficam guardadas', async () => {
    await abrir('retirada');
    digitar('Endereço de retirada', 'Endereço', 'Rua Nova');
    abrirAba('Informações da loja');
    digitar('Rodapé da loja', 'Instagram', '@nova');
    digitar('Pagamento', 'Chave PIX', 'pix@buffet.com');
    const antes = servidor.leituras;
    await salvar('Pagamento', 'Salvar pagamento');
    expect(servidor.configuracao).toMatchObject({ chavePix: 'pix@buffet.com', campoNovo: 1, retirada: ENDERECO_VAZIO });
    expect(servidor.configuracao).not.toHaveProperty('contatoPublico');
    // a releitura depois de salvar chega e não mexe no digitado
    await waitFor(() => expect(servidor.leituras).toBe(antes + 2));
    await act(() => new Promise<void>((r) => { setTimeout(r, 20); }));
    expect(parte('Rodapé da loja').getByLabelText('Instagram')).toHaveValue('@nova');
    abrirAba('Retirada');
    expect(parte('Endereço de retirada').getByLabelText('Endereço')).toHaveValue('Rua Nova');
    expect(parte('Endereço de retirada').queryByText('Salvo')).toBeNull();

    await salvar('Endereço de retirada', 'Salvar endereço');
    expect(servidor.configuracao).toMatchObject({ chavePix: 'pix@buffet.com', campoNovo: 1, retirada: { logradouro: 'Rua Nova' } });
    abrirAba('Informações da loja');
    expect(parte('Rodapé da loja').getByLabelText('Instagram')).toHaveValue('@nova');
  });

  it('a releitura que falha não tira os cartões da tela nem o que está digitado', async () => {
    const { qc } = await abrir();
    digitar('Pagamento', 'Chave PIX', 'pix@buffet.com');
    servidor.configuracaoFalha = true;
    await act(() => qc.invalidateQueries({ queryKey: ['encomendas', 'configuracao'] }));
    await waitFor(() => expect(qc.getQueryState(['encomendas', 'configuracao'])?.status).toBe('error'));
    expect(parte('Pagamento').getByLabelText('Chave PIX')).toHaveValue('pix@buffet.com');
  });
});

describe('Configurações da loja: a página', () => {
  it('encostada na esquerda, sem outro título no corpo; a explicação fica no "i"', async () => {
    await abrir();
    const pagina = lista().closest('.max-w-7xl')!;
    expect(pagina).toHaveClass('px-4', 'md:px-8');
    expect(pagina).not.toHaveClass('mx-auto');
    expect(within(pagina as HTMLElement).queryByRole('heading', { level: 1 })).toBeNull();
    const frase = 'Os dados da loja que aparecem para os clientes e para a equipe.';
    expect(screen.queryByText(frase)).toBeNull();
    fireEvent.click(screen.getByLabelText('Sobre: Configurações da loja'));
    expect(await screen.findByText(frase)).toBeInTheDocument();
  });

  it('enquanto a configuração carrega: as abas e o carregando, sem cartões', async () => {
    let chegar = () => {};
    servidor.espera = new Promise<void>((ok) => { chegar = ok; });
    abrirApp('/encomendas/configuracoes?aba=frete');
    expect(await screen.findByRole('tab', { name: 'Frete' }, NO_PRAZO)).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByLabelText('Carregando')).toBeInTheDocument();
    expect(tituloDaParte('Frete')).toBeUndefined();
    chegar();
    await waitFor(() => expect(tituloDaParte('Frete')).toBeInTheDocument(), NO_PRAZO);
  });

  it('a configuração que não carregou: o aviso e nenhum cartão', async () => {
    servidor.configuracaoFalha = true;
    const { qc } = abrirApp('/encomendas/configuracoes');
    expect(await screen.findByText('Não foi possível carregar.', {}, NO_PRAZO)).toHaveAttribute('role', 'alert');
    expect(document.querySelector('[role="tabpanel"]')).toBeNull();
    expect(screen.queryByLabelText('Carregando')).toBeNull();
    servidor.configuracaoFalha = false;
    await act(() => qc.invalidateQueries({ queryKey: ['encomendas', 'configuracao'] }));
    await waitFor(() => expect(tituloDaParte('Pagamento')).toBeInTheDocument(), NO_PRAZO);
  });

  it('a leitura: troca de aba e vê os cartões, sem nenhum Salvar', async () => {
    servidor.papel = 'leitura';
    await abrir();
    for (const pagina of PAGINAS) {
      abrirAba(pagina);
      expect(aba(pagina)).toHaveAttribute('aria-selected', 'true');
      expect(within(painelDa(pagina)).queryByRole('button', { name: /^(Salvar|Novo|Adicionar)/ })).toBeNull();
    }
  });
});

describe('as rotas', () => {
  const titulos = (container: HTMLElement) =>
    [container.querySelector<HTMLElement>('header')!, container.querySelector<HTMLElement>('div.fixed.inset-x-0.top-0')!].map(
      (c) => within(c).getByRole('heading', { level: 1 }).textContent,
    );

  it('/encomendas/configuracoes leva aos Acessos da equipe, e o Voltar traz de volta', async () => {
    const { container } = await abrir('acessos-da-equipe');
    expect(titulos(container)).toEqual(['Configurações da loja', 'Configurações da loja']);
    fireEvent.click(screen.getByText('Gerenciar acessos'));
    expect(await screen.findByText('Novo acesso', {}, NO_PRAZO)).toBeInTheDocument();
    expect(onde()).toBe('/encomendas/configuracoes/acessos');
    expect(titulos(container)).toEqual(['Acessos da equipe', 'Acessos da equipe']);
    fireEvent.click(screen.getByRole('link', { name: 'Voltar' }));
    await waitFor(() => expect(lista()).toBeInTheDocument(), NO_PRAZO);
  });

  it('/encomendas/relatorio abre o Relatório de verdade', async () => {
    const { container } = abrirApp('/encomendas/relatorio');
    expect(await screen.findByLabelText('De', {}, NO_PRAZO)).toBeInTheDocument();
    expect(titulos(container)).toEqual(['Relatório', 'Relatório']);
  });

  it('as três páginas são carregadas sob demanda', () => {
    const app = readFileSync(join(process.cwd(), 'src', 'App.tsx'), 'utf8');
    for (const pagina of ['ConfiguracoesDaLojaPage', 'AcessosDaEquipePage', 'RelatorioPage']) {
      expect(app).toMatch(new RegExp(`lazy\\(\\(\\) => import\\(["']\\./pages/encomendas/${pagina}["']\\)\\)`));
      expect(app).not.toMatch(new RegExp(`from ["'][^"']*encomendas/${pagina}["']`));
    }
  });
});

it('nenhum link das telas das Encomendas abre as Configurações do endereço antigo', () => {
  const achados: string[] = [];
  const varrer = (pasta: string, antigo: RegExp) => {
    for (const nome of readdirSync(pasta)) {
      const caminho = join(pasta, nome);
      if (statSync(caminho).isDirectory()) varrer(caminho, antigo);
      else if (/\.tsx?$/.test(nome) && antigo.test(readFileSync(caminho, 'utf8'))) achados.push(caminho);
    }
  };
  const src = join(process.cwd(), 'src');
  varrer(join(src, 'encomendas'), /festasalva\.com\.br\/adm\/configuracoes/);
  // o domínio copiado (permissoes, notificacoes) cita os caminhos da origem, sem link; nas telas, nem isso
  for (const pasta of ['encomendas/telas', 'encomendas/dados', 'pages/encomendas']) varrer(join(src, pasta), /\/adm\/configuracoes/);
  expect(achados).toEqual([]);
});
