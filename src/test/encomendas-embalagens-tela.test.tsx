// As Embalagens das Encomendas dentro do Regra+ (/encomendas/embalagens): os mesmos casos da tela de origem
// (adm/embalagens.test.tsx: a lista, o cadastro, o custo, a imagem, o fornecedor, "Usar nos produtos", o "Excluir"),
// com um servidor de mentira no lugar do repositório local. Ficaram de fora os casos do armazenamento local (chaves
// próprias da imagem, a recarga do custo na tela de Produtos) e os da biblioteca dos modelos. Casos novos do Regra+: o
// papel `leitura`, a imagem da embalagem pela ponte (`useImagemProtegida`) e o envio da imagem nova.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { PRODUTOS_DA_PLANILHA, RECEITAS } from '@/test/fixtures-encomendas/semente';
import { ORIENTACAO_DA_IMAGEM_DA_EMBALAGEM } from '@/encomendas/dominio/orientacao-do-envio';
import { chavesDasEncomendas } from '@/encomendas/dados/repositorio';
import type { Embalagem, Fornecedor, Produto } from '@/encomendas/dominio/produtos';

vi.setConfig({ testTimeout: 20_000 });

const estado = vi.hoisted(() => ({ token: 'token-da-sessao' as string | null }));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: { auth: { getSession: async () => ({ data: { session: estado.token ? { access_token: estado.token } : null } }) } },
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

const { default: EmbalagensPage } = await import('@/pages/encomendas/EmbalagensPage');
const { mensagemDoErro } = await import('@/encomendas/telas/embalagens/embalagens-regras');
const { EscolhaDaEmbalagem } = await import('@/encomendas/telas/embalagens/escolha-da-embalagem');
const { ErroDasEncomendas } = await import('@/encomendas/dados/api');

const EM_USO = 'Esta embalagem é usada por um produto. Troque a embalagem do produto antes de excluir.';
const PLANILHA: Embalagem = { id: 'embalagem-da-planilha', nome: 'Embalagem da planilha', custo: 10 };
const ALHO = 'torta-mousse-de-alho-poro';

// ---------- o servidor de mentira (POST /api/repositorio, GET /api/regramais/entrada, /api/envios, /api/midia) ----------

const servidor = {
  embalagens: [] as Embalagem[],
  fornecedores: [] as Fornecedor[],
  produtos: [] as Produto[],
  papel: 'adm' as 'adm' | 'leitura',
  chamadas: [] as { grupo: string; metodo: string; args: unknown[] }[],
  falhas: new Map<string, { status: number; mensagem: string }>(),
  envios: [] as { tipo: string; tamanho: number }[],
  puts: [] as string[],
  falhaNoEnvio: false,
  imagensPedidas: [] as { caminho: string; autorizacao: string | null }[],
  /** Enquanto houver uma promessa aqui, a entrada (o papel) não responde. */
  segurarEntrada: undefined as Promise<void> | undefined,
};

const json = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status });
const erro = (mensagem: string, status = 400) => json({ erro: mensagem }, status);
const chamadasDe = (grupo: string, metodo: string) => servidor.chamadas.filter((c) => c.grupo === grupo && c.metodo === metodo);
const embalagemGravada = (nome: string) => servidor.embalagens.find((e) => e.nome === nome);

/** A embalagem como o servidor a devolve: a imagem é só o caminho da ponte. */
const comoVem = (e: Embalagem): Embalagem => (e.imagem ? { ...e, imagem: `/api/midia/embalagem/${e.id}` } : e);

async function repositorio(grupo: string, metodo: string, args: unknown[]): Promise<Response> {
  servidor.chamadas.push({ grupo, metodo, args });
  const falha = servidor.falhas.get(`${grupo}.${metodo}`);
  if (falha) return erro(falha.mensagem, falha.status);
  const resposta = (resultado: unknown) => json(resultado === undefined ? { vazio: true, versao: 1 } : { resultado, versao: 1 });
  if (grupo === 'embalagens' && metodo === 'listar') return resposta(servidor.embalagens.map(comoVem));
  if (grupo === 'embalagens' && metodo === 'salvar') {
    const nova = args[0] as Embalagem;
    // a imagem que já vinha do servidor (o caminho) continua; a enviada vira o caminho; sem imagem, sai
    const imagem = nova.imagem ? (nova.imagem.startsWith('envio:') || nova.imagem.startsWith('/api/') ? 'guardada' : nova.imagem) : undefined;
    const guardada = { ...nova, ...(imagem ? { imagem } : {}) };
    if (!imagem) delete guardada.imagem;
    servidor.embalagens = [...servidor.embalagens.filter((e) => e.id !== nova.id), guardada];
    return resposta(undefined);
  }
  if (grupo === 'embalagens' && metodo === 'excluir') {
    if (servidor.produtos.some((p) => p.embalagemId === args[0])) return erro(EM_USO, 409);
    servidor.embalagens = servidor.embalagens.filter((e) => e.id !== args[0]);
    return resposta(undefined);
  }
  if (grupo === 'fornecedores' && metodo === 'listar') return resposta(servidor.fornecedores);
  if (grupo === 'fornecedores' && metodo === 'garantir') {
    const nome = String(args[0]).trim();
    const chave = (t: string) => t.toLowerCase().replace(/\s+/g, ' ');
    let f = servidor.fornecedores.find((x) => chave(x.nome) === chave(nome));
    if (!f) servidor.fornecedores.push((f = { id: `f-${servidor.fornecedores.length + 1}`, nome }));
    return resposta(f);
  }
  if (grupo === 'produtos' && metodo === 'listar') return resposta(servidor.produtos);
  if (grupo === 'produtos' && metodo === 'salvar') {
    const p = args[0] as Produto;
    servidor.produtos = servidor.produtos.map((x) => (x.id === p.id ? p : x));
    return resposta(undefined);
  }
  if (grupo === 'receitas' && metodo === 'listar') return resposta(RECEITAS);
  if (grupo === 'precos' && metodo === 'obter') return resposta({});
  if (grupo === 'categorias' && metodo === 'listar') return resposta(['Tortas', 'Saladas', 'Pratos Principais', 'Acompanhamentos', 'Sobremesas']);
  return erro(`Método desconhecido: ${grupo}.${metodo}`, 404);
}

const fetchFalso = vi.fn(async (url: string, init?: RequestInit) => {
  const alvo = new URL(url);
  const caminho = alvo.pathname;
  if (caminho === '/api/regramais/entrada') {
    await servidor.segurarEntrada;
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
  if (caminho.startsWith('/api/midia/embalagem/')) {
    servidor.imagensPedidas.push({ caminho, autorizacao: new Headers(init?.headers).get('Authorization') });
    return new Response(new Blob(['x'], { type: 'image/png' }), { status: 200 });
  }
  return erro('Não encontrado.', 404);
});

// ---------- montagem e atalhos ----------

/** Os gestos da pessoa (o projeto não tem o user-event): clicar, digitar no fim do campo, limpar e escolher arquivo. */
function usuario() {
  return {
    click: async (el: Element) => void fireEvent.click(el),
    type: async (el: HTMLElement, texto: string) => void fireEvent.change(el, { target: { value: (el as HTMLInputElement).value + texto } }),
    clear: async (el: HTMLElement) => void fireEvent.change(el, { target: { value: '' } }),
    upload: async (el: HTMLElement, arquivo: File) => void fireEvent.change(el, { target: { files: [arquivo] } }),
  };
}

function montar() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const tela = render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/encomendas/embalagens']}>
        <Routes>
          <Route path="/encomendas/embalagens" element={<EmbalagensPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return { ...tela, qc };
}

/** Espera a resposta da entrada (o papel) ser aplicada: "sem botão" também vale enquanto o papel ainda carrega. */
const esperarOPapel = (qc: QueryClient) => waitFor(() => expect(qc.getQueryState(['encomendas', 'entrada', 'u1'])?.status).toBe('success'));

beforeEach(() => {
  servidor.embalagens = [{ ...PLANILHA }];
  servidor.fornecedores = [];
  servidor.produtos = PRODUTOS_DA_PLANILHA.map((p) => ({ ...p }));
  servidor.papel = 'adm';
  servidor.chamadas = [];
  servidor.falhas = new Map();
  servidor.envios = [];
  servidor.puts = [];
  servidor.falhaNoEnvio = false;
  servidor.imagensPedidas = [];
  servidor.segurarEntrada = undefined;
  estado.token = 'token-da-sessao';
  fetchFalso.mockClear();
  vi.stubGlobal('fetch', fetchFalso);
  URL.createObjectURL = vi.fn(() => 'blob:imagem-da-caixa');
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

let clienteAtual: QueryClient;

/** Abre a tela como ADM e espera o botão que grava (ele só existe com o papel). */
async function abrir() {
  const u = usuario();
  const { qc } = montar();
  clienteAtual = qc;
  await screen.findByRole('list').catch(() => undefined);
  await esperarOPapel(qc);
  await screen.findByRole('button', { name: '+ Cadastrar nova embalagem' });
  return u;
}
const novaJanela = async (u: ReturnType<typeof usuario>) => {
  await u.click(screen.getByRole('button', { name: '+ Cadastrar nova embalagem' }));
  return screen.findByRole('dialog');
};
const fechada = () => waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

// ================= a lista e o cadastro =================

describe('Embalagens: a lista', () => {
  it('a lista começa com "Embalagem da planilha"; página encostada na esquerda, sem título repetido', async () => {
    montar();
    expect(await screen.findByText('Embalagem da planilha')).toBeInTheDocument();
    const pagina = document.querySelector('.max-w-7xl')!;
    expect(pagina).toHaveClass('px-4', 'md:px-8');
    expect(pagina).not.toHaveClass('mx-auto');
    expect(screen.queryByRole('heading', { level: 1 })).toBeNull();
    expect(document.querySelector('select')).toBeNull();
  });

  it('a "Unidade" guardada em embalagens antigas não aparece na lista nem no formulário', async () => {
    servidor.embalagens = [{ id: 'caixa', nome: 'Caixa', custo: 3, unidade: 'pacote' }];
    const u = usuario();
    montar();
    expect(await screen.findByText('Caixa')).toBeInTheDocument();
    expect(screen.queryByText('pacote')).toBeNull();
    expect(screen.queryByText('unidade')).toBeNull();
    await u.click(await screen.findByRole('button', { name: 'Editar Caixa' }));
    expect(within(await screen.findByRole('dialog')).queryByLabelText('Unidade')).toBeNull();
  });

  it('cadastrar "Caixa kraft" a R$ 12,50 aparece na lista e grava pelo repositório', async () => {
    const u = await abrir();
    const janela = await novaJanela(u);
    await u.type(within(janela).getByLabelText('Nome'), 'Caixa kraft');
    await u.type(within(janela).getByLabelText('Custo (R$)'), '12,50');
    await u.type(within(janela).getByLabelText('Descrição (opcional)'), 'Com alça');
    await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByText('Caixa kraft')).toBeInTheDocument();
    expect(screen.getByText('Com alça')).toBeInTheDocument();
    expect(screen.getByText(/R\$\s12,50/)).toBeInTheDocument();
    expect(embalagemGravada('Caixa kraft')?.custo).toBe(12.5);
    const [grava] = chamadasDe('embalagens', 'salvar');
    expect((grava.args[0] as Embalagem).id).toMatch(/^caixa-kraft-[0-9a-f]{6}$/);
  });

  it('exige nome e custo válido e não grava', async () => {
    const u = await abrir();
    const janela = await novaJanela(u);
    expect(within(janela).queryByLabelText('Unidade')).toBeNull();
    await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
    expect(await within(janela).findByText('Informe o nome.')).toBeInTheDocument();
    expect(within(janela).getByText(/Informe o custo/)).toBeInTheDocument();
    expect(chamadasDe('embalagens', 'salvar')).toHaveLength(0);
  });

  it('cadastrar "Caixa kraft" marcando a torta de alho poró passa a torta para a caixa; os outros produtos ficam como estão', async () => {
    const u = await abrir();
    const janela = await novaJanela(u);
    const usar = await within(janela).findByRole('group', { name: 'Usar nos produtos' });
    // nova embalagem: todos os produtos aparecem, nenhum marcado
    await waitFor(() => expect(within(usar).getAllByRole('checkbox')).toHaveLength(14));
    expect(within(usar).queryAllByRole('checkbox', { checked: true })).toHaveLength(0);
    await u.type(within(janela).getByLabelText('Nome'), 'Caixa kraft');
    await u.type(within(janela).getByLabelText('Custo (R$)'), '12');
    await u.click(within(usar).getByRole('checkbox', { name: 'Torta Mousse de Alho Poró' }));
    await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
    await fechada();
    const caixa = embalagemGravada('Caixa kraft')!;
    expect(servidor.produtos.find((p) => p.id === ALHO)?.embalagemId).toBe(caixa.id);
    expect(servidor.produtos.find((p) => p.id === ALHO)?.custo).toBe(PRODUTOS_DA_PLANILHA.find((p) => p.id === ALHO)?.custo); // o custo guardado não muda
    expect(servidor.produtos.filter((p) => p.embalagemId === caixa.id)).toHaveLength(1);
    expect(chamadasDe('produtos', 'salvar')).toHaveLength(1); // só o produto que mudou
  });

  it('a janela não tem o espaço por dentro do Dialog do Regra+ (sm:p-6): o rodapé fixo gruda na borda de baixo, sem a lista passando por baixo dele', async () => {
    const u = await abrir();
    const janela = await novaJanela(u);
    expect(janela).toHaveClass('p-0', 'sm:p-0');
    const cabecalho = within(janela).getByRole('heading', { name: 'Nova embalagem' }).parentElement!;
    expect(cabecalho).toHaveClass('sticky', 'top-0', 'mx-0', 'mt-0', 'sm:top-0', 'sm:mx-0', 'sm:mt-0');
    expect(cabecalho).not.toHaveClass('-mx-4', '-mt-4', '-top-4');
    expect(cabecalho).not.toHaveClass('sm:-mx-6');
    expect(cabecalho).not.toHaveClass('sm:-mt-6');
    const rodape = within(janela).getByRole('button', { name: 'Salvar' }).closest('.sticky')!;
    expect(rodape).toHaveClass('bottom-0', 'bg-card');
  });

  it('editar uma embalagem mostra marcados os produtos que a usam; desmarcar deixa o produto sem embalagem', async () => {
    const u = await abrir();
    await u.click(screen.getByRole('button', { name: 'Editar Embalagem da planilha' }));
    const janela = await screen.findByRole('dialog');
    const usar = await within(janela).findByRole('group', { name: 'Usar nos produtos' });
    await waitFor(() => expect(within(usar).getAllByRole('checkbox', { checked: true })).toHaveLength(14));
    expect(within(usar).getByRole('group', { name: 'Tortas' })).toBeInTheDocument();
    await u.click(within(usar).getByRole('checkbox', { name: 'Torta Mousse de Alho Poró' }));
    await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(servidor.produtos.find((p) => p.id === ALHO)?.embalagemId).toBe(''));
    expect(servidor.produtos.filter((p) => p.embalagemId === 'embalagem-da-planilha')).toHaveLength(13);
  });

  it('editar o custo da embalagem da planilha para 11 grava o novo custo e atualiza a lista', async () => {
    const u = await abrir();
    const invalidar = vi.spyOn(clienteAtual, 'invalidateQueries');
    await u.click(screen.getByRole('button', { name: 'Editar Embalagem da planilha' }));
    const janela = await screen.findByRole('dialog');
    const custo = within(janela).getByLabelText('Custo (R$)');
    await u.clear(custo);
    await u.type(custo, '11');
    await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
    await fechada();
    expect(servidor.embalagens.find((e) => e.id === 'embalagem-da-planilha')?.custo).toBe(11);
    expect(await screen.findByText(/R\$\s11,00/)).toBeInTheDocument();
    // o preço dos produtos é refeito com o novo custo da embalagem
    expect(invalidar).toHaveBeenCalledWith(expect.objectContaining({ queryKey: chavesDasEncomendas.produtos }));
  });

  it('sem imagem a lista mostra o ícone de caixa e não há miniatura', async () => {
    montar();
    await screen.findByText('Embalagem da planilha');
    expect(screen.queryByRole('img', { name: 'Embalagem da planilha' })).not.toBeInTheDocument();
    expect(screen.getByTestId('icone-caixa')).toBeInTheDocument();
  });

  it('ao reabrir a janela não sobra o aviso de erro da vez anterior', async () => {
    servidor.falhas.set('embalagens.salvar', { status: 400, mensagem: 'sem espaço para guardar o arquivo. Tente uma imagem menor.' });
    const u = await abrir();
    let janela = await novaJanela(u);
    await u.type(within(janela).getByLabelText('Nome'), 'Caixa');
    await u.type(within(janela).getByLabelText('Custo (R$)'), '3');
    await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
    expect(await within(janela).findByRole('alert')).toHaveTextContent('Sem espaço para guardar o arquivo.');
    await u.click(within(janela).getByRole('button', { name: 'Cancelar' }));
    await fechada();
    janela = await novaJanela(u);
    expect(within(janela).queryByRole('alert')).not.toBeInTheDocument();
  });

  it('uma falha sem mensagem do servidor mostra o aviso geral do salvamento', async () => {
    servidor.falhas.set('embalagens.salvar', { status: 500, mensagem: 'boom' });
    const u = await abrir();
    const janela = await novaJanela(u);
    await u.type(within(janela).getByLabelText('Nome'), 'Caixa');
    await u.type(within(janela).getByLabelText('Custo (R$)'), '3');
    await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
    expect(await within(janela).findByRole('alert')).toHaveTextContent('Não foi possível salvar a embalagem.');
  });
});

// ================= a imagem =================

describe('Embalagens: a imagem', () => {
  it('a imagem da embalagem aparece pela ponte (com o token), como blob', async () => {
    servidor.embalagens = [{ id: 'caixa', nome: 'Caixa', custo: 3, imagem: 'guardada' }];
    montar();
    const img = await screen.findByRole('img', { name: 'Caixa' });
    await waitFor(() => expect(img).toHaveAttribute('src', 'blob:imagem-da-caixa'));
    expect(servidor.imagensPedidas).toEqual([{ caminho: '/api/midia/embalagem/caixa', autorizacao: 'Bearer token-da-sessao' }]);
    expect(screen.queryByTestId('icone-caixa')).toBeNull();
  });

  it('cadastrar com tamanho e imagem sobe a imagem pelo envio e grava só a referência', async () => {
    const u = await abrir();
    const janela = await novaJanela(u);
    await u.type(within(janela).getByLabelText('Nome'), 'Caixa kraft');
    await u.type(within(janela).getByLabelText('Custo (R$)'), '12,50');
    await u.type(within(janela).getByLabelText('Tamanho (opcional)'), '20 x 20 x 8 cm');
    // antes de escolher, o tamanho recomendado e os formatos
    expect(within(janela).getByText(ORIENTACAO_DA_IMAGEM_DA_EMBALAGEM)).toHaveAttribute('data-orientacao-do-envio');
    await u.upload(within(janela).getByLabelText('Enviar imagem'), new File(['x'], 'caixa.png', { type: 'image/png' }));
    expect(await within(janela).findByRole('img', { name: 'Prévia da imagem' })).toHaveAttribute('src', expect.stringMatching(/^data:image\/png/));
    expect(within(janela).getByLabelText('Trocar imagem')).toBeInTheDocument();
    await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
    await fechada();
    expect(servidor.envios).toEqual([{ tipo: 'image/png', tamanho: 1 }]);
    expect(servidor.puts).toEqual(['/e1|sem-token']); // o endereço assinado não leva o token
    const [grava] = chamadasDe('embalagens', 'salvar');
    expect((grava.args[0] as Embalagem).imagem).toBe('envio:e1');
    expect(JSON.stringify(grava.args)).not.toContain('data:image');
    expect(await screen.findByText('20 x 20 x 8 cm')).toBeInTheDocument();
    expect(await screen.findByRole('img', { name: 'Caixa kraft' })).toBeInTheDocument();
  });

  it('se a subida da imagem falha, aparece o aviso geral do salvamento (como na origem) e nada é gravado', async () => {
    servidor.falhaNoEnvio = true;
    const u = await abrir();
    const janela = await novaJanela(u);
    await u.type(within(janela).getByLabelText('Nome'), 'Caixa kraft');
    await u.type(within(janela).getByLabelText('Custo (R$)'), '12');
    await u.upload(within(janela).getByLabelText('Enviar imagem'), new File(['x'], 'caixa.png', { type: 'image/png' }));
    await within(janela).findByRole('img', { name: 'Prévia da imagem' });
    await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
    expect(await within(janela).findByRole('alert')).toHaveTextContent('Não foi possível salvar a embalagem.');
    expect(chamadasDe('embalagens', 'salvar')).toHaveLength(0);
    expect(embalagemGravada('Caixa kraft')).toBeUndefined();
  });

  it('sem imagem, a janela mostra "Enviar foto", que abre a mesma escolha de arquivo; com imagem, some', async () => {
    const u = await abrir();
    const janela = await novaJanela(u);
    expect(within(janela).getByText('Enviar foto').closest('[data-enviar-foto]')).not.toBeNull();
    expect(within(janela).getByLabelText('Enviar foto')).toBe(within(janela).getByLabelText('Enviar imagem'));
    await u.upload(within(janela).getByLabelText('Enviar foto'), new File(['x'], 'caixa.png', { type: 'image/png' }));
    expect(await within(janela).findByRole('img', { name: 'Prévia da imagem' })).toBeInTheDocument();
    expect(within(janela).queryByText('Enviar foto')).toBeNull();
  });

  it('recusa imagem maior que 1 MB e arquivo que não é imagem', async () => {
    const u = await abrir();
    const janela = await novaJanela(u);
    const campo = within(janela).getByLabelText('Enviar imagem');
    fireEvent.change(campo, { target: { files: [new File([new Uint8Array(1024 * 1024 + 1)], 'grande.png', { type: 'image/png' })] } });
    expect(await within(janela).findByRole('alert')).toHaveTextContent('Imagem maior que 1 MB.');
    expect(within(janela).queryByRole('img', { name: 'Prévia da imagem' })).not.toBeInTheDocument();
    fireEvent.change(campo, { target: { files: [new File(['x'], 'a.pdf', { type: 'application/pdf' })] } });
    expect(await within(janela).findByRole('alert')).toHaveTextContent('Envie uma imagem JPG, PNG ou WEBP.');
  });

  it('enquanto a imagem está sendo lida, o botão Salvar fica desligado até terminar', async () => {
    let terminar!: () => void;
    class LeitorLento {
      result: string | null = null;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      readAsDataURL() {
        terminar = () => {
          this.result = 'data:image/png;base64,AAAA';
          this.onload?.();
        };
      }
    }
    const u = await abrir();
    const janela = await novaJanela(u);
    vi.stubGlobal('FileReader', LeitorLento);
    fireEvent.change(within(janela).getByLabelText('Enviar imagem'), { target: { files: [new File(['x'], 'caixa.png', { type: 'image/png' })] } });
    await waitFor(() => expect(within(janela).getByRole('button', { name: 'Salvar' })).toBeDisabled());
    terminar();
    expect(await within(janela).findByRole('img', { name: 'Prévia da imagem' })).toBeInTheDocument();
    expect(within(janela).getByRole('button', { name: 'Salvar' })).toBeEnabled();
  });

  it('ao editar, a imagem que já existe aparece na prévia; "Remover" a tira e a gravação segue sem imagem', async () => {
    servidor.embalagens = [{ id: 'caixa', nome: 'Caixa', custo: 3, imagem: 'guardada' }];
    const u = await abrir();
    await u.click(await screen.findByRole('button', { name: 'Editar Caixa' }));
    const janela = await screen.findByRole('dialog');
    const previa = await within(janela).findByRole('img', { name: 'Prévia da imagem' });
    await waitFor(() => expect(previa).toHaveAttribute('src', 'blob:imagem-da-caixa'));
    await u.click(within(janela).getByRole('button', { name: 'Remover' }));
    await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
    await fechada();
    expect(embalagemGravada('Caixa')).not.toHaveProperty('imagem');
    expect(screen.queryByRole('img', { name: 'Caixa' })).not.toBeInTheDocument();
  });

  it('salvar sem mexer na imagem devolve o caminho dela (nada sobe de novo)', async () => {
    servidor.embalagens = [{ id: 'caixa', nome: 'Caixa', custo: 3, imagem: 'guardada' }];
    const u = await abrir();
    await u.click(await screen.findByRole('button', { name: 'Editar Caixa' }));
    const janela = await screen.findByRole('dialog');
    await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
    await fechada();
    expect(servidor.envios).toHaveLength(0);
    expect((chamadasDe('embalagens', 'salvar')[0].args[0] as Embalagem).imagem).toBe('/api/midia/embalagem/caixa');
  });
});

// ================= o fornecedor =================

describe('Embalagens: fornecedor', () => {
  const CAMPO = 'Fornecedor (opcional)';
  async function cadastrar(u: ReturnType<typeof usuario>, nome: string, fornecedor: string) {
    const janela = await novaJanela(u);
    await u.type(within(janela).getByLabelText('Nome'), nome);
    await u.type(within(janela).getByLabelText('Custo (R$)'), '5');
    if (fornecedor) await u.type(within(janela).getByLabelText(CAMPO), fornecedor);
    await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
    await fechada();
  }
  const sugestoes = (janela: HTMLElement) => [...janela.querySelectorAll('datalist option')].map((o) => o.getAttribute('value'));

  it('digitar um nome novo cadastra o fornecedor, liga a embalagem a ele e mostra o nome na lista', async () => {
    const u = await abrir();
    await cadastrar(u, 'Caixa kraft', 'Casa das Caixas');
    expect(await screen.findByText('Fornecedor: Casa das Caixas')).toBeInTheDocument();
    expect(servidor.fornecedores.map((f) => f.nome)).toEqual(['Casa das Caixas']);
    expect(embalagemGravada('Caixa kraft')?.fornecedorId).toBe(servidor.fornecedores[0].id);
  });

  it('o campo sugere os fornecedores já cadastrados e o mesmo nome escrito de outro jeito não duplica', async () => {
    const u = await abrir();
    await cadastrar(u, 'Caixa kraft', 'Casa das Caixas');
    const janela = await novaJanela(u);
    await waitFor(() => expect(sugestoes(janela)).toEqual(['Casa das Caixas']));
    expect(within(janela).getByLabelText(CAMPO)).toHaveAttribute('list', janela.querySelector('datalist')!.id);
    await u.type(within(janela).getByLabelText('Nome'), 'Pote');
    await u.type(within(janela).getByLabelText('Custo (R$)'), '2');
    await u.type(within(janela).getByLabelText(CAMPO), '  casa  das caixas ');
    await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
    await fechada();
    await waitFor(() => expect(screen.getAllByText('Fornecedor: Casa das Caixas')).toHaveLength(2));
    expect(servidor.fornecedores).toHaveLength(1);
    expect(new Set(servidor.embalagens.filter((e) => e.nome !== 'Embalagem da planilha').map((e) => e.fornecedorId)).size).toBe(1);
  });

  it('ao editar, o fornecedor volta no campo; dá para trocar por outro e para tirar', async () => {
    servidor.fornecedores = [
      { id: 'f-casa', nome: 'Casa das Caixas' },
      { id: 'f-papelaria', nome: 'Papelaria Central' },
    ];
    servidor.embalagens = [{ id: 'caixa', nome: 'Caixa', custo: 3, fornecedorId: 'f-casa' }];
    const u = await abrir();
    await u.click(await screen.findByRole('button', { name: 'Editar Caixa' }));
    let janela = await screen.findByRole('dialog');
    await waitFor(() => expect(within(janela).getByLabelText(CAMPO)).toHaveValue('Casa das Caixas'));
    expect(sugestoes(janela)).toEqual(['Casa das Caixas', 'Papelaria Central']);
    // salvar sem mexer no fornecedor mantém a ligação
    await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
    await fechada();
    expect(servidor.embalagens.find((e) => e.id === 'caixa')?.fornecedorId).toBe('f-casa');

    await u.click(screen.getByRole('button', { name: 'Editar Caixa' }));
    janela = await screen.findByRole('dialog');
    await u.clear(within(janela).getByLabelText(CAMPO));
    await u.type(within(janela).getByLabelText(CAMPO), 'Papelaria Central');
    await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
    await fechada();
    expect(await screen.findByText('Fornecedor: Papelaria Central')).toBeInTheDocument();
    expect(servidor.embalagens.find((e) => e.id === 'caixa')?.fornecedorId).toBe('f-papelaria');

    await u.click(screen.getByRole('button', { name: 'Editar Caixa' }));
    janela = await screen.findByRole('dialog');
    await u.clear(within(janela).getByLabelText(CAMPO));
    await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
    await fechada();
    await waitFor(() => expect(screen.queryByText(/^Fornecedor:/)).toBeNull());
    expect(servidor.embalagens.find((e) => e.id === 'caixa')).not.toHaveProperty('fornecedorId');
    expect(servidor.fornecedores).toHaveLength(2); // os fornecedores continuam cadastrados
  });

  it('embalagem antiga, sem fornecedor, continua funcionando: nada aparece na lista e salvar não cria fornecedor', async () => {
    const u = await abrir();
    expect(screen.queryByText(/^Fornecedor:/)).toBeNull();
    await u.click(screen.getByRole('button', { name: 'Editar Embalagem da planilha' }));
    const janela = await screen.findByRole('dialog');
    expect(within(janela).getByLabelText(CAMPO)).toHaveValue('');
    await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
    await fechada();
    expect(chamadasDe('fornecedores', 'garantir')).toHaveLength(0);
    expect(servidor.fornecedores).toEqual([]);
    expect(servidor.embalagens[0]).not.toHaveProperty('fornecedorId');
  });
});

// ================= a janela, o "Excluir" e "Usar nos produtos" =================

describe('Embalagens: a janela', () => {
  it('a janela tem uma rolagem só: título e botões fixos, lista de produtos sem rolagem própria', async () => {
    const u = await abrir();
    const janela = await novaJanela(u);
    expect(janela.className).toMatch(/overflow-y-auto/);
    expect(janela.className).toMatch(/max-h-/);
    expect(within(janela).getByText('Nova embalagem').closest('.sticky')).not.toBeNull();
    expect(within(janela).getByRole('button', { name: 'Salvar' }).closest('.sticky')).not.toBeNull();
    const usar = within(janela).getByRole('group', { name: 'Usar nos produtos' });
    expect(usar.querySelector('.overflow-y-auto, .overflow-auto, [class*="max-h-"]')).toBeNull();
  });

  it('a janela é larga no computador e, na loja, tem "Excluir" ao editar; na lista, não; ao cadastrar, não', async () => {
    const u = await abrir();
    await u.click(screen.getByRole('button', { name: 'Editar Embalagem da planilha' }));
    const janela = await screen.findByRole('dialog', { name: 'Editar embalagem' });
    expect(janela.className).toMatch(/max-w-3xl/);
    expect(within(janela).getByRole('button', { name: 'Excluir' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Excluir Embalagem da planilha' })).toBeNull();
    await u.click(within(janela).getByRole('button', { name: 'Cancelar' }));
    await u.click(screen.getByRole('button', { name: '+ Cadastrar nova embalagem' }));
    expect(within(await screen.findByRole('dialog', { name: 'Nova embalagem' })).queryByRole('button', { name: 'Excluir' })).toBeNull();
  });

  it('"Excluir" da janela pergunta antes e apaga a embalagem; a janela fecha', async () => {
    servidor.embalagens = [{ id: 'caixa', nome: 'Caixa kraft', custo: 3, imagem: 'guardada' }];
    const u = await abrir();
    await u.click(await screen.findByRole('button', { name: 'Editar Caixa kraft' }));
    const janela = within(await screen.findByRole('dialog', { name: 'Editar embalagem' }));
    await u.click(janela.getByRole('button', { name: 'Excluir' }));
    const aviso = within(janela.getByRole('alertdialog', { name: 'Excluir embalagem' }));
    expect(aviso.getByText(/Esta ação não pode ser desfeita./)).toBeInTheDocument();
    expect(chamadasDe('embalagens', 'excluir')).toHaveLength(0);
    await u.click(aviso.getByRole('button', { name: 'Excluir' }));
    await fechada();
    expect(chamadasDe('embalagens', 'excluir')[0].args).toEqual(['caixa']);
    expect(servidor.embalagens.some((e) => e.id === 'caixa')).toBe(false);
    await waitFor(() => expect(screen.queryByText('Caixa kraft')).toBeNull());
  });

  it('"Cancelar" da pergunta não apaga nada', async () => {
    servidor.embalagens = [{ id: 'caixa', nome: 'Caixa kraft', custo: 3 }];
    const u = await abrir();
    await u.click(await screen.findByRole('button', { name: 'Editar Caixa kraft' }));
    const janela = within(await screen.findByRole('dialog', { name: 'Editar embalagem' }));
    await u.click(janela.getByRole('button', { name: 'Excluir' }));
    const aviso = within(janela.getByRole('alertdialog', { name: 'Excluir embalagem' }));
    await u.click(aviso.getByRole('button', { name: 'Cancelar' }));
    expect(janela.queryByRole('alertdialog')).toBeNull();
    expect(chamadasDe('embalagens', 'excluir')).toHaveLength(0);
  });

  it('a embalagem que um produto usa recusa o "Excluir" com a mensagem do servidor, e a janela fica', async () => {
    const u = await abrir();
    await u.click(screen.getByRole('button', { name: 'Editar Embalagem da planilha' }));
    const janela = within(await screen.findByRole('dialog', { name: 'Editar embalagem' }));
    await u.click(janela.getByRole('button', { name: 'Excluir' }));
    await u.click(within(janela.getByRole('alertdialog', { name: 'Excluir embalagem' })).getByRole('button', { name: 'Excluir' }));
    expect(await janela.findByText(EM_USO)).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Editar embalagem' })).toBeInTheDocument();
    expect(servidor.embalagens.some((e) => e.id === 'embalagem-da-planilha')).toBe(true);
  });

  it('"Usar nos produtos": a busca pelo nome e "Hoje usa" ao lado do produto de outra embalagem; marcar o passa para esta', async () => {
    servidor.embalagens = [{ ...PLANILHA }, { id: 'pote', nome: 'Pote redondo', custo: 2 }];
    const u = await abrir();
    await u.click(await screen.findByRole('button', { name: 'Editar Pote redondo' }));
    const janela = await screen.findByRole('dialog', { name: 'Editar embalagem' });
    const usar = within(janela).getByRole('group', { name: 'Usar nos produtos' });
    await waitFor(() => expect(within(usar).getAllByText('Hoje usa: Embalagem da planilha')).toHaveLength(14));
    await u.type(within(usar).getByRole('searchbox', { name: 'Buscar produto' }), 'alho poro');
    expect(within(usar).getAllByRole('checkbox')).toHaveLength(1);
    await u.click(within(usar).getByRole('checkbox', { name: 'Torta Mousse de Alho Poró' }));
    await u.clear(within(usar).getByRole('searchbox', { name: 'Buscar produto' }));
    await u.type(within(usar).getByRole('searchbox', { name: 'Buscar produto' }), 'nada assim');
    expect(within(usar).getByText('Nenhum produto encontrado')).toBeInTheDocument();
    await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(servidor.produtos.find((p) => p.id === ALHO)?.embalagemId).toBe('pote'));
    expect(servidor.produtos.filter((p) => p.embalagemId === 'embalagem-da-planilha')).toHaveLength(13);
  });
});

// ================= o papel leitura =================

describe('Embalagens: papel leitura', () => {
  it('vê a lista, mas sem Nova embalagem, Editar, Excluir, Salvar nem enviar imagem', async () => {
    servidor.papel = 'leitura';
    servidor.embalagens = [{ ...PLANILHA }, { id: 'caixa', nome: 'Caixa', custo: 3, imagem: 'guardada', fornecedorId: 'f1' }];
    servidor.fornecedores = [{ id: 'f1', nome: 'Casa das Caixas' }];
    const { qc } = montar();
    expect(await screen.findByText('Embalagem da planilha')).toBeInTheDocument();
    expect(await screen.findByText('Fornecedor: Casa das Caixas')).toBeInTheDocument();
    await esperarOPapel(qc);
    expect(qc.getQueryData<{ papel: string }>(['encomendas', 'entrada', 'u1'])?.papel).toBe('leitura');
    expect(await screen.findByRole('img', { name: 'Caixa' })).toHaveAttribute('src', 'blob:imagem-da-caixa');
    expect(screen.queryByRole('button', { name: '+ Cadastrar nova embalagem' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Editar/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Excluir/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Salvar' })).toBeNull();
    expect(screen.queryByLabelText('Enviar imagem')).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('enquanto o papel não chegou, nada que grava aparece', async () => {
    let liberar!: () => void;
    servidor.segurarEntrada = new Promise<void>((ok) => (liberar = ok));
    montar();
    await screen.findByText('Embalagem da planilha');
    expect(screen.queryByRole('button', { name: '+ Cadastrar nova embalagem' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Editar/ })).toBeNull();
    liberar();
    await screen.findByRole('button', { name: '+ Cadastrar nova embalagem' });
  });
});

// ================= a escolha da embalagem (usada pela janela do produto) =================

describe('EscolhaDaEmbalagem', () => {
  const OUTRA: Embalagem = { id: 'pote', nome: 'Pote redondo', custo: 2, tamanho: '10 cm' };

  function montarEscolha(valor: string, aoMudar = vi.fn()) {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <EscolhaDaEmbalagem embalagens={[PLANILHA, OUTRA]} valor={valor} aoMudar={aoMudar} />
      </QueryClientProvider>,
    );
    return aoMudar;
  }

  it('mostra a escolhida com o preço e abre a lista com a busca; um clique escolhe', async () => {
    const u = usuario();
    const aoMudar = montarEscolha('embalagem-da-planilha');
    expect(screen.getByText('Embalagem da planilha')).toBeInTheDocument();
    await u.click(screen.getByRole('button', { name: 'Trocar' }));
    const janela = await screen.findByRole('dialog', { name: 'Escolher embalagem' });
    await u.type(within(janela).getByRole('searchbox', { name: 'Buscar embalagem' }), 'pote');
    expect(within(janela).queryByRole('button', { name: /Embalagem da planilha/ })).toBeNull();
    expect(within(janela).queryByRole('button', { name: 'Sem embalagem' })).toBeNull(); // com busca, some
    await u.click(within(janela).getByRole('button', { name: /Pote redondo/ }));
    expect(aoMudar).toHaveBeenCalledWith('pote');
  });

  it('"Remover" e "Sem embalagem" devolvem vazio', async () => {
    const u = usuario();
    const aoMudar = montarEscolha('pote');
    await u.click(screen.getByRole('button', { name: 'Remover embalagem' }));
    expect(aoMudar).toHaveBeenLastCalledWith('');
    await u.click(screen.getByRole('button', { name: 'Trocar' }));
    await u.click(await screen.findByRole('button', { name: 'Sem embalagem' }));
    expect(aoMudar).toHaveBeenCalledTimes(2);
  });

  it('sem escolha o botão é "Escolher embalagem"', () => {
    montarEscolha('');
    expect(screen.getByRole('button', { name: 'Escolher embalagem' })).toBeInTheDocument();
  });
});

describe('mensagemDoErro', () => {
  it('a mensagem de uma regra recusada vem do servidor; o resto, o aviso geral', () => {
    expect(mensagemDoErro(new ErroDasEncomendas('o nome já existe.', 409))).toBe('O nome já existe.');
    expect(mensagemDoErro(new ErroDasEncomendas('x', 500))).toBe('Não foi possível salvar a embalagem.');
    expect(mensagemDoErro(new Error('x'))).toBe('Não foi possível salvar a embalagem.');
  });
});
