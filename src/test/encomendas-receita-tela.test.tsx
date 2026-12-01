// A página da receita das Encomendas dentro do Regra+ (/encomendas/receitas/:id): os casos de página de
// adm/receitas.test.tsx (abrir a receita e a escala, o passo a passo um passo de cada vez, preço/kg e custo da linha, a
// linha ligada a outro preparo, ½×/2×/3×, fora da escala 1× nada é editável) e de adm/receitas-passos-e-escala.test.tsx
// (a ficha da receita nova: passo a passo, escala com a falta e a lista de compras, os passos juntos num só), com um
// servidor de mentira (POST /api/repositorio, GET /api/regramais/entrada) que devolve a forma real do repositório.
// Casos novos do Regra+: o papel `leitura` (e o papel ainda não chegado) só vê, e "Enviar para a lista de compras" grava
// `compras.adicionarFaltasDaReceita` e refaz a lista de compras.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RECEITAS } from '@/test/fixtures-encomendas/semente';
import { calcularReceita, normalizarNome } from '@/encomendas/dominio/custos';
import { arredondar, formatarReais } from '@/encomendas/dominio/dinheiro';
import { faltasDaReceita } from '@/encomendas/dominio/fichas';
import type { Insumo } from '@/encomendas/dominio/insumos';
import type { Preparo } from '@/encomendas/dominio/estoque';
import { adicionarNaLista, origemDaReceita, type ItemDaLista } from '@/encomendas/dominio/compras';
import { insumoSemUso } from '@/encomendas/dominio/insumos';
import type { Receita } from '@/encomendas/dominio/produtos';
import type { TabelaDePrecos } from '@/encomendas/dominio/custos';

vi.setConfig({ testTimeout: 20_000 });

const estado = vi.hoisted(() => ({ token: 'token-da-sessao' as string | null }));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: { auth: { getSession: async () => ({ data: { session: estado.token ? { access_token: estado.token } : null } }) } },
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

const { default: ReceitaPage } = await import('@/pages/encomendas/ReceitaPage');

const TORTA = 'torta-de-limao-e-merengue';
const TITULO_DA_TORTA = 'Torta de limão com merengue tostado';

const CHOCOLATE: Insumo = {
  id: 'i-chocolate',
  nome: 'Chocolate do teste',
  categoria: 'Teste',
  unidade: 'kg',
  fc: 1,
  precoPorEmbalagem: 20,
  quantidadeNaEmbalagem: 1,
  alertaQuando: 'atingir',
  saldo: 0.15,
  precoDefinido: true,
};
const OVO: Insumo = { ...CHOCOLATE, id: 'i-ovo', nome: 'Ovo do teste', unidade: 'und', precoPorEmbalagem: 12, quantidadeNaEmbalagem: 12, saldo: 0 };

/** Uma receita nova pronta (100 g de chocolate e 2 ovos, rende 1 kg). */
const BRIGADEIRO: Receita = {
  id: 'r-brigadeiro',
  titulo: 'Brigadeiro do teste',
  categoria: 'Sobremesas',
  blocos: [],
  componentes: [
    { tipo: 'insumo', id: CHOCOLATE.id, quantidade: 100, unidade: 'g' },
    { tipo: 'insumo', id: OVO.id, quantidade: 2, unidade: 'und' },
  ],
  rendimento: { quantidade: 1, unidade: 'kg' },
  passos: ['Derreter o chocolate', 'Misturar', 'Enrolar'],
};

// ---------- o servidor de mentira ----------

const servidor = {
  receitas: [] as Receita[],
  insumos: [] as Insumo[],
  preparos: [] as Preparo[],
  precos: {} as TabelaDePrecos,
  compras: [] as ItemDaLista[],
  papel: 'adm' as 'adm' | 'leitura',
  entradaDemora: false,
  chamadas: [] as { grupo: string; metodo: string; args: unknown[] }[],
  falhas: new Map<string, { status: number; mensagem: string; acesso?: boolean }>(),
};

const json = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status });
const erro = (mensagem: string, status = 400) => json({ erro: mensagem }, status);
/** Como o servidor devolve um `ErroDeAcesso` do repositório (server/app.ts da origem): 400 com `acesso: true`. */
const erroDeAcesso = (mensagem: string) => json({ erro: mensagem, acesso: true }, 400);
const chamadasDe = (grupo: string, metodo: string) => servidor.chamadas.filter((c) => c.grupo === grupo && c.metodo === metodo);
const guardada = (id: string) => servidor.receitas.find((r) => r.id === id)!;

async function repositorio(grupo: string, metodo: string, args: unknown[]): Promise<Response> {
  servidor.chamadas.push({ grupo, metodo, args });
  const quem = `${grupo}.${metodo}`;
  const falha = servidor.falhas.get(quem);
  if (falha) return falha.acesso ? erroDeAcesso(falha.mensagem) : erro(falha.mensagem, falha.status);
  const resposta = (resultado: unknown) => json(resultado === undefined ? { vazio: true, versao: 1 } : { resultado, versao: 1 });
  if (quem === 'receitas.listar') return resposta(servidor.receitas);
  if (quem === 'receitas.salvar') {
    const r = args[0] as Receita;
    servidor.receitas = servidor.receitas.map((x) => (x.id === r.id ? r : x));
    return resposta(undefined);
  }
  if (quem === 'insumos.listar') return resposta(servidor.insumos);
  if (quem === 'preparos.listar') return resposta(servidor.preparos);
  if (quem === 'precos.obter') return resposta(servidor.precos);
  if (quem === 'precos.definir') {
    servidor.precos = { ...servidor.precos, [normalizarNome(String(args[0]))]: Number(args[1]) };
    return resposta(undefined);
  }
  if (quem === 'produtos.listar') return resposta([]);
  if (quem === 'compras.listar') return resposta(servidor.compras);
  if (quem === 'compras.adicionarFaltasDaReceita') {
    const receita = guardada(String(args[0]));
    const fator = Number(args[1]);
    const todas = faltasDaReceita(receita, { insumos: servidor.insumos, preparos: servidor.preparos, receitas: servidor.receitas }, fator);
    // como o repositório: só insumos em falta e que não são "Não uso", pela `adicionarNaLista` do domínio
    servidor.compras = todas
      .filter((f) => f.tipo === 'insumo' && f.falta > 0)
      .filter((f) => !insumoSemUso(servidor.insumos, f.nome))
      .reduce<ItemDaLista[]>((l, f) => adicionarNaLista(l, { nome: f.nome, unidade: f.unidade, quantidade: f.falta }, origemDaReceita(receita.id)), servidor.compras);
    return resposta(todas);
  }
  return erro(`Método desconhecido: ${quem}`, 404);
}

const fetchFalso = vi.fn(async (url: string, init?: RequestInit) => {
  const caminho = new URL(url).pathname;
  if (caminho === '/api/regramais/entrada') {
    if (servidor.entradaDemora) return new Promise<Response>(() => undefined);
    return json({ loja: { id: 'l1', nome: 'Festa Salva', endereco: 'menu.festasalva.com.br/festa-salva' }, papel: servidor.papel, plataforma: false });
  }
  if (caminho === '/api/repositorio') {
    const { grupo, metodo, args } = JSON.parse(String(init?.body));
    return repositorio(grupo, metodo, args);
  }
  return erro('Não encontrado.', 404);
});

// ---------- montagem e atalhos ----------

function montar(id: string) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const tela = render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[`/encomendas/receitas/${id}`]}>
        <Routes>
          <Route path="/encomendas/receitas" element={<p>Lista das receitas</p>} />
          <Route path="/encomendas/receitas/:id" element={<ReceitaPage />} />
          <Route path="/encomendas/receitas/:id/editar" element={<p>Editor da receita</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return { ...tela, qc };
}

const esperarOPapel = (qc: QueryClient) => waitFor(() => expect(qc.getQueryState(['encomendas', 'entrada', 'u1'])?.status).toBe('success'));
const clicar = (el: Element) => fireEvent.click(el);
const digitar = (el: HTMLElement, texto: string) => fireEvent.change(el, { target: { value: texto } });
const limpo = (el: Element) => el.textContent!.replace(/\s/g, ' ').trim();

/** Abre a torta (receita da planilha) e espera a página e o papel. */
async function abrirTorta() {
  const tela = montar(TORTA);
  await screen.findAllByRole('heading', { name: TITULO_DA_TORTA });
  await esperarOPapel(tela.qc);
  return tela;
}

/** Abre o brigadeiro (receita nova) e espera a ficha e o papel. */
async function abrirBrigadeiro() {
  const tela = montar(BRIGADEIRO.id);
  await screen.findByRole('table', { name: 'Ingredientes' });
  await esperarOPapel(tela.qc);
  return tela;
}

beforeEach(() => {
  servidor.receitas = [...RECEITAS.map((r) => ({ ...r })), { ...BRIGADEIRO }];
  servidor.insumos = [CHOCOLATE, OVO].map((i) => ({ ...i }));
  servidor.preparos = [];
  servidor.precos = {};
  servidor.compras = [];
  servidor.papel = 'adm';
  servidor.entradaDemora = false;
  servidor.chamadas = [];
  servidor.falhas = new Map();
  fetchFalso.mockClear();
  estado.token = 'token-da-sessao';
  vi.stubGlobal('fetch', fetchFalso);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

// ================= a receita da planilha =================

describe('Receita da planilha', () => {
  it('abre a receita com o custo do topo, sem <h1>, página encostada na esquerda e o passo a passo à vista', async () => {
    await abrirTorta();
    expect(screen.queryByRole('heading', { level: 1 })).toBeNull();
    const pagina = document.querySelector('.max-w-7xl')!;
    expect(pagina).toHaveClass('px-4', 'md:px-8');
    expect(pagina).not.toHaveClass('mx-auto');
    const topo = screen.getByRole('region', { name: 'Números da receita' });
    expect(within(topo).getByText('R$ 31,38')).toBeInTheDocument();
    expect(screen.getAllByRole('table')).toHaveLength(RECEITAS.find((r) => r.id === TORTA)!.blocos.length);
    expect(screen.getByRole('link', { name: 'Voltar' })).toHaveAttribute('href', '/encomendas/receitas');
    expect(screen.getByRole('button', { name: 'Imprimir' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Excluir receita' })).toBeInTheDocument();
  });

  it('a receita que não existe e a que não carrega avisam', async () => {
    montar('nao-existe');
    expect(await screen.findByText('Receita não encontrada.')).toBeInTheDocument();
    cleanup();
    servidor.falhas.set('receitas.listar', { status: 500, mensagem: 'quebrou' });
    montar(TORTA);
    expect(await screen.findByText('Não foi possível carregar a receita.')).toBeInTheDocument();
  });

  it('o passo a passo é escrito um passo de cada vez, com o número da posição', async () => {
    await abrirTorta();
    const principal = screen.getByRole('region', { name: TITULO_DA_TORTA });
    expect(within(principal).getByText('Passo a passo ainda não cadastrado.')).toBeInTheDocument();
    clicar(within(principal).getByRole('button', { name: 'Adicionar passo' }));
    digitar(within(principal).getByRole('textbox', { name: 'Passo 1' }), 'Assar a base');
    clicar(within(principal).getByRole('button', { name: 'Salvar' }));
    const lista = await within(principal).findByRole('list', { name: 'Passo a passo' });
    expect(within(lista).getByText('Assar a base')).toBeInTheDocument();
    clicar(within(principal).getByRole('button', { name: 'Adicionar passo' }));
    digitar(within(principal).getByRole('textbox', { name: 'Passo 2' }), '2. Rechear');
    clicar(within(principal).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(within(principal).queryByRole('textbox', { name: 'Passo 2' })).toBeNull());
    await waitFor(() => expect(within(lista).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['1Assar a base', '2Rechear']));
    expect(within(principal).queryByText('Passo a passo ainda não cadastrado.')).toBeNull();
    expect(guardada(TORTA).blocos[0].passos).toEqual(['Assar a base', 'Rechear']); // o número digitado sai
    expect(guardada(TORTA).blocos[1].passos).toEqual([]);
  });

  it('Editar abre só aquele passo e Salvar muda só ele; os outros passos, os ingredientes e os outros preparos ficam; Cancelar não grava', async () => {
    const original = guardada(TORTA);
    servidor.receitas = servidor.receitas.map((r) =>
      r.id === TORTA ? { ...original, blocos: original.blocos.map((b, i) => (i === 0 ? { ...b, passos: ['1. Assar a base', '', '2) Rechear', '3 - Cobrir'] } : b)) } : r,
    );
    const antes = guardada(TORTA);
    await abrirTorta();
    const principal = screen.getByRole('region', { name: TITULO_DA_TORTA });
    const lista = within(principal).getByRole('list', { name: 'Passo a passo' });
    expect(within(lista).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['1Assar a base', '2Rechear', '3Cobrir']);

    clicar(within(principal).getByRole('button', { name: 'Editar passo 2' }));
    expect(within(principal).getAllByRole('textbox', { name: /^Passo \d+$/ })).toHaveLength(1);
    const campo = within(principal).getByRole('textbox', { name: 'Passo 2' });
    expect(campo).toHaveValue('Rechear');
    digitar(campo, '2) Rechear com creme');
    clicar(within(principal).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(within(principal).queryByRole('textbox', { name: 'Passo 2' })).toBeNull());
    await waitFor(() => expect(within(lista).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['1Assar a base', '2Rechear com creme', '3Cobrir']));
    const depois = guardada(TORTA);
    expect(depois.blocos[0].passos).toEqual(['1. Assar a base', '', 'Rechear com creme', '3 - Cobrir']);
    expect({ ...depois, blocos: depois.blocos.map((b) => ({ ...b, passos: [] })) }).toEqual({ ...antes, blocos: antes.blocos.map((b) => ({ ...b, passos: [] })) });

    clicar(within(principal).getByRole('button', { name: 'Editar passo 1' }));
    digitar(within(principal).getByRole('textbox', { name: 'Passo 1' }), 'Assar a base mudado');
    clicar(within(principal).getByRole('button', { name: 'Cancelar' }));
    expect(within(lista).getByText('Assar a base')).toBeInTheDocument();
    expect(guardada(TORTA).blocos[0].passos).toEqual(depois.blocos[0].passos);
  });

  it('subir, descer e remover mexem só naquele passo e os números se refazem', async () => {
    const original = guardada(TORTA);
    servidor.receitas = servidor.receitas.map((r) =>
      r.id === TORTA ? { ...original, blocos: original.blocos.map((b, i) => (i === 0 ? { ...b, passos: ['1. Assar a base', '2) Rechear', '3 - Cobrir'] } : b)) } : r,
    );
    await abrirTorta();
    const principal = screen.getByRole('region', { name: TITULO_DA_TORTA });
    const textos = () => within(within(principal).getByRole('list', { name: 'Passo a passo' })).getAllByRole('listitem').map((li) => li.textContent);
    expect(within(principal).getByRole('button', { name: 'Subir passo 1' })).toBeDisabled();
    expect(within(principal).getByRole('button', { name: 'Descer passo 3' })).toBeDisabled();

    clicar(within(principal).getByRole('button', { name: 'Subir passo 3' }));
    await waitFor(() => expect(textos()).toEqual(['1Assar a base', '2Cobrir', '3Rechear']));
    expect(guardada(TORTA).blocos[0].passos).toEqual(['1. Assar a base', '3 - Cobrir', '2) Rechear']);
    clicar(within(principal).getByRole('button', { name: 'Descer passo 1' }));
    await waitFor(() => expect(textos()).toEqual(['1Cobrir', '2Assar a base', '3Rechear']));

    clicar(within(principal).getByRole('button', { name: 'Remover passo 2' }));
    expect(within(principal).getByText('Remover este passo?')).toBeInTheDocument();
    expect(guardada(TORTA).blocos[0].passos).toHaveLength(3); // só pergunta
    clicar(within(principal).getByRole('button', { name: 'Remover' }));
    await waitFor(() => expect(textos()).toEqual(['1Cobrir', '2Rechear']));
    expect(guardada(TORTA).blocos[0].passos).toEqual(['3 - Cobrir', '2) Rechear']);
  });

  it('os passos juntos num só aparecem um por passo no preparo e editar um deles guarda a lista já separada', async () => {
    const original = guardada(TORTA);
    const juntos = ['Levar as frutas para descongelar.', 'Mexer e deixar apurar.' + ' '.repeat(40) + '4. Bater metade do preparo. Levar para refrigerar.'];
    servidor.receitas = servidor.receitas.map((r) => (r.id === TORTA ? { ...original, blocos: original.blocos.map((b, i) => (i === 0 ? { ...b, passos: juntos } : b)) } : r));
    await abrirTorta();
    const principal = screen.getByRole('region', { name: TITULO_DA_TORTA });
    const lista = within(principal).getByRole('list', { name: 'Passo a passo' });
    expect(within(lista).getAllByRole('listitem').map((li) => li.querySelector('span.min-w-0')?.textContent)).toEqual([
      'Levar as frutas para descongelar.',
      'Mexer e deixar apurar.',
      'Bater metade do preparo. Levar para refrigerar.',
    ]);
    clicar(within(lista).getByRole('button', { name: 'Editar passo 3' }));
    digitar(within(lista).getByRole('textbox', { name: 'Passo 3' }), 'Bater tudo.');
    clicar(within(lista).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(guardada(TORTA).blocos[0].passos).toEqual(['Levar as frutas para descongelar.', 'Mexer e deixar apurar.', 'Bater tudo.']));
  });

  it('um passo recusado pelo servidor mostra o motivo e não troca nada', async () => {
    await abrirTorta();
    const principal = screen.getByRole('region', { name: TITULO_DA_TORTA });
    servidor.falhas.set('receitas.salvar', { status: 400, mensagem: 'O passo a passo pode ter até 50 passos.', acesso: true });
    clicar(within(principal).getByRole('button', { name: 'Adicionar passo' }));
    digitar(within(principal).getByRole('textbox', { name: 'Passo 1' }), 'Assar');
    clicar(within(principal).getByRole('button', { name: 'Salvar' }));
    expect(await within(principal).findByText('O passo a passo pode ter até 50 passos.')).toBeInTheDocument();
    expect(within(principal).getByRole('textbox', { name: 'Passo 1' })).toHaveValue('Assar');
  });

  it('mudar o Preço/kg grava na tabela de preços (mesmo preço de antes não grava) e refaz o custo do topo', async () => {
    await abrirTorta();
    const topo = screen.getByRole('region', { name: 'Números da receita' });
    expect(within(topo).getByText('R$ 31,38')).toBeInTheDocument();
    const campo = screen.getByRole('textbox', { name: 'Preço/kg de Manteiga sem sal' });
    digitar(campo, '60');
    fireEvent.blur(campo);
    await waitFor(() => expect(servidor.precos['manteiga sem sal']).toBe(60));
    expect(chamadasDe('precos', 'definir')).toHaveLength(1);
    expect(await within(topo).findByText('R$ 32,38')).toBeInTheDocument();
    expect(screen.getByText('Salvo')).toBeInTheDocument();
    // o aviso some sozinho depois de 2 s
    await waitFor(() => expect(screen.queryByText('Salvo')).not.toBeInTheDocument(), { timeout: 3500 });

    const farinha = screen.getByRole('textbox', { name: 'Preço/kg de Farinha de trigo' });
    const mostrado = (farinha as HTMLInputElement).value;
    digitar(farinha, String(parseFloat(mostrado.replace(',', '.'))));
    fireEvent.blur(farinha);
    await new Promise((r) => setTimeout(r, 50));
    expect(chamadasDe('precos', 'definir')).toHaveLength(1);
  });

  it('mudar o Custo de uma linha grava o preço/kg que dá esse custo', async () => {
    await abrirTorta();
    const campo = screen.getByRole('textbox', { name: 'Custo de Farinha de trigo' });
    digitar(campo, '1,96'); // 200 g por R$ 1,96 = R$ 9,80/kg
    fireEvent.blur(campo);
    await waitFor(() => expect(servidor.precos['farinha de trigo']).toBeCloseTo(9.8, 6));
    await waitFor(() => expect(screen.getByRole('textbox', { name: 'Preço/kg de Farinha de trigo' })).toHaveValue('9,80'));
  });

  it('a linha ligada a outro preparo diz de onde vem e não tem campo', async () => {
    await abrirTorta();
    const linha = screen.getByText('Do preparo Base doce assada 25cm').closest('tr')!;
    expect(within(linha).queryAllByRole('textbox')).toHaveLength(0);
    expect(within(linha).getByText('R$ 18,58')).toBeInTheDocument();
  });

  it('½×, 2× e 3× multiplicam quantidades, custos e totais de cada preparo (arredondados a centavos); o preço/kg não muda', async () => {
    await abrirTorta();
    const preparos = calcularReceita(RECEITAS.find((r) => r.id === TORTA)!, {});
    const qtd = (n: number) => new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 }).format(n);
    const reais = (n: number) => formatarReais(arredondar(n)).replace(/\s/g, ' ');
    const ddDe = (secao: HTMLElement, rotulo: string) => limpo(within(secao).getByText(rotulo).nextElementSibling!);

    for (const [rotulo, k] of [['½×', 0.5], ['2×', 2], ['3×', 3]] as const) {
      clicar(screen.getByRole('button', { name: rotulo }));
      expect(screen.getByRole('button', { name: rotulo })).toHaveAttribute('aria-pressed', 'true');
      const topo = screen.getByRole('region', { name: 'Números da receita' });
      expect(limpo(within(topo).getByText('Rendimento').nextElementSibling!)).toBe(`${qtd(preparos[0].peso * k)} g`);
      expect(limpo(within(topo).getByText('Custo total').nextElementSibling!)).toBe(reais(preparos[0].total * k));
      expect(limpo(within(topo).getByText('Custo por kg').nextElementSibling!)).toBe(reais(preparos[0].custoPorKg));

      const tabelas = screen.getAllByRole('table');
      expect(tabelas).toHaveLength(preparos.length);
      preparos.forEach((preparo, i) => {
        const linhas = within(tabelas[i]).getAllByRole('row').slice(1);
        expect(linhas).toHaveLength(preparo.linhas.length);
        preparo.linhas.forEach((l, j) => {
          const c = [...linhas[j].querySelectorAll('td')].map(limpo);
          expect(c[1]).toBe(l.qtdLiquida === null ? '' : qtd(l.qtdLiquida * k));
          expect(c[4]).toBe(qtd(l.qtdBruta * k));
          expect(c[5]).toBe(reais(l.precoKg));
          expect(c[6]).toBe(reais(l.custo * k));
        });
        const secao = tabelas[i].closest('section')!;
        expect(ddDe(secao, 'Total do preparo')).toBe(reais(preparo.total * k));
        expect(ddDe(secao, 'Custo por kg')).toBe(reais(preparo.custoPorKg));
      });
    }
  });

  it('fora da escala 1× nada é editável', async () => {
    await abrirTorta();
    expect(screen.getAllByRole('textbox').length).toBeGreaterThan(0);
    clicar(screen.getByRole('button', { name: '2×' }));
    expect(screen.queryAllByRole('textbox')).toHaveLength(0);
    expect(screen.queryByRole('button', { name: 'Adicionar passo' })).toBeNull();
    expect(screen.getByText('Para editar, volte à escala 1×.')).toBeInTheDocument();
    const topo = screen.getByRole('region', { name: 'Números da receita' });
    expect(within(topo).getByText('R$ 62,76')).toBeInTheDocument();
  });
});

// ================= a receita nova (a ficha técnica) =================

describe('Receita nova (ficha técnica)', () => {
  const celulas = (nome: RegExp) => [...within(screen.getByRole('table', { name: 'Ingredientes' })).getByRole('row', { name: nome }).querySelectorAll('td')].map(limpo);

  it('mostra a ficha, o Editar leva ao editor, e o passo a passo é editado um passo de cada vez', async () => {
    await abrirBrigadeiro();
    expect(screen.queryByRole('heading', { level: 1 })).toBeNull();
    expect(screen.getByRole('heading', { name: 'Brigadeiro do teste' })).toBeInTheDocument();
    const numeros = within(screen.getByRole('region', { name: 'Números da receita' }));
    expect(numeros.getByText('R$ 4,00')).toBeInTheDocument();
    expect(celulas(/Ovo do teste/)).toEqual(['Ovo do teste', '2 und', 'R$ 1,00/und', 'R$ 2,00', '0 und', '2 und']);
    expect(screen.getByRole('link', { name: 'Editar' })).toHaveAttribute('href', '/encomendas/receitas/r-brigadeiro/editar');

    const secao = screen.getByRole('region', { name: 'Passo a passo' });
    const textos = () => within(within(secao).getByRole('list', { name: 'Passo a passo' })).getAllByRole('listitem').map((li) => li.textContent);
    clicar(within(secao).getByRole('button', { name: 'Editar passo 2' }));
    expect(within(secao).getAllByRole('textbox')).toHaveLength(1);
    digitar(within(secao).getByRole('textbox', { name: 'Passo 2' }), '2. Misturar bem');
    clicar(within(secao).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(textos()).toEqual(['1Derreter o chocolate', '2Misturar bem', '3Enrolar']));
    expect(guardada(BRIGADEIRO.id)).toEqual({ ...BRIGADEIRO, passos: ['Derreter o chocolate', 'Misturar bem', 'Enrolar'] });

    clicar(within(secao).getByRole('button', { name: 'Remover passo 1' }));
    clicar(within(secao).getByRole('button', { name: 'Remover' }));
    await waitFor(() => expect(textos()).toEqual(['1Misturar bem', '2Enrolar']));
    clicar(within(secao).getByRole('button', { name: 'Adicionar passo' }));
    digitar(within(secao).getByRole('textbox', { name: 'Passo 3' }), 'Servir');
    clicar(within(secao).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(textos()).toEqual(['1Misturar bem', '2Enrolar', '3Servir']));
    expect(guardada(BRIGADEIRO.id).passos).toEqual(['Misturar bem', 'Enrolar', 'Servir']);
  });

  it('sem passos a ficha não mostra o bloco', async () => {
    servidor.receitas = servidor.receitas.map((r) => (r.id === BRIGADEIRO.id ? { ...r, passos: undefined } : r));
    await abrirBrigadeiro();
    expect(screen.queryByRole('heading', { name: 'Passo a passo' })).toBeNull();
  });

  it('os passos juntos num só aparecem um por passo; editar um deles guarda a lista já separada', async () => {
    servidor.receitas = servidor.receitas.map((r) =>
      r.id === BRIGADEIRO.id ? { ...r, passos: ['1. Derreter o chocolate. 2. Misturar com o leite.', 'Enrolar.\n4. Passar no granulado.'] } : r,
    );
    await abrirBrigadeiro();
    const secao = screen.getByRole('region', { name: 'Passo a passo' });
    expect(within(within(secao).getByRole('list', { name: 'Passo a passo' })).getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      '1Derreter o chocolate.',
      '2Misturar com o leite.',
      '3Enrolar.',
      '4Passar no granulado.',
    ]);
    clicar(within(secao).getByRole('button', { name: 'Editar passo 4' }));
    digitar(within(secao).getByRole('textbox', { name: 'Passo 4' }), 'Passar no coco.');
    clicar(within(secao).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(guardada(BRIGADEIRO.id).passos).toEqual(['Derreter o chocolate.', 'Misturar com o leite.', 'Enrolar.', 'Passar no coco.']));
  });

  it('½× e 3× multiplicam quantidades, custos, total e rendimento; o custo por unidade fica; só a vista, nada é guardado', async () => {
    await abrirBrigadeiro();
    const numeros = () => within(screen.getByRole('region', { name: 'Números da receita' }));
    expect(screen.getByRole('button', { name: '1×' })).toHaveAttribute('aria-pressed', 'true');
    clicar(screen.getByRole('button', { name: '½×' }));
    expect(celulas(/Chocolate do teste/)).toEqual(['Chocolate do teste', '50 g', 'R$ 0,02/g', 'R$ 1,00', '0,15 kg', '']);
    expect(celulas(/Ovo do teste/)).toEqual(['Ovo do teste', '1 und', 'R$ 1,00/und', 'R$ 1,00', '0 und', '1 und']);
    expect(numeros().getByText('R$ 2,00')).toBeInTheDocument();
    expect(numeros().getByText('0,5 kg')).toBeInTheDocument();
    expect(numeros().getByText('R$ 4,00/kg')).toBeInTheDocument();

    clicar(screen.getByRole('button', { name: '3×' }));
    expect(celulas(/Chocolate do teste/)).toEqual(['Chocolate do teste', '300 g', 'R$ 0,02/g', 'R$ 6,00', '0,15 kg', '0,15 kg']);
    expect(celulas(/Ovo do teste/)).toEqual(['Ovo do teste', '6 und', 'R$ 1,00/und', 'R$ 6,00', '0 und', '6 und']);
    expect(numeros().getByText('R$ 12,00')).toBeInTheDocument();
    expect(numeros().getByText('3 kg')).toBeInTheDocument();
    expect(numeros().getByText('R$ 4,00/kg')).toBeInTheDocument();
    // fora da escala 1× os passos não se editam
    expect(screen.queryByRole('button', { name: /^Editar passo/ })).toBeNull();
    expect(guardada(BRIGADEIRO.id)).toEqual(BRIGADEIRO);
  });

  it('"Enviar para a lista de compras" grava as faltas pela escala, refaz a lista de compras e mostra o atalho', async () => {
    await abrirBrigadeiro();
    expect(screen.getByText('1 item em falta no estoque')).toBeInTheDocument();
    clicar(screen.getByRole('button', { name: '3×' }));
    const listasAntes = chamadasDe('compras', 'listar').length;
    clicar(screen.getByRole('button', { name: 'Enviar para a lista de compras' }));
    expect(await screen.findByText('Itens enviados para a lista de compras')).toBeInTheDocument();
    expect(chamadasDe('compras', 'adicionarFaltasDaReceita').map((c) => c.args)).toEqual([[BRIGADEIRO.id, 3]]);
    expect(servidor.compras.map((i) => [i.nome, i.partes.map((p) => [p.quantidade, p.unidade])])).toEqual([
      ['Chocolate do teste', [[0.15, 'kg']]],
      ['Ovo do teste', [[6, 'und']]],
    ]);
    expect(screen.getByRole('link', { name: 'Ver lista de compras' })).toHaveAttribute('href', '/encomendas/compras');
    // as compras foram invalidadas: a lista é lida de novo e a ficha marca o que já está nela
    await waitFor(() => expect(chamadasDe('compras', 'listar').length).toBeGreaterThan(listasAntes));
    await waitFor(() => expect(within(screen.getByRole('table', { name: 'Ingredientes' })).getAllByText('Na lista de compras')).toHaveLength(2));
  });

  it('o servidor recusar o envio mostra o motivo', async () => {
    await abrirBrigadeiro();
    servidor.falhas.set('compras.adicionarFaltasDaReceita', { status: 400, mensagem: 'A quantidade de receitas precisa ser maior que zero.', acesso: true });
    clicar(screen.getByRole('button', { name: 'Enviar para a lista de compras' }));
    expect(await screen.findByText('A quantidade de receitas precisa ser maior que zero.')).toBeInTheDocument();
  });

  it('insumo marcado como "Não uso" mostra o aviso e não conta como falta nem vai para a lista', async () => {
    servidor.insumos = [CHOCOLATE, { ...OVO, naoUso: true }];
    await abrirBrigadeiro();
    expect(screen.getByText('Este insumo está marcado como "Não uso" e não entra na lista de compras.')).toBeInTheDocument();
    expect(screen.getByText('Nenhum item em falta no estoque')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Enviar para a lista de compras' })).toBeNull();
  });
});

// ================= quem só lê, e o ADM =================

describe('Papéis', () => {
  it('ADM: a receita da planilha mostra Excluir receita; a nova, Editar, Excluir e o envio para a lista de compras', async () => {
    await abrirTorta();
    expect(screen.getByRole('button', { name: 'Excluir receita' })).toBeInTheDocument();
    cleanup();
    await abrirBrigadeiro();
    expect(screen.getByRole('link', { name: 'Editar' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Excluir receita' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Enviar para a lista de compras' })).toBeInTheDocument();
  });

  it('leitura, receita da planilha: vê números, tabelas e passos, sem campos, Excluir, passos que gravam nem aviso de escala', async () => {
    servidor.papel = 'leitura';
    const original = guardada(TORTA);
    servidor.receitas = servidor.receitas.map((r) =>
      r.id === TORTA ? { ...original, blocos: original.blocos.map((b, i) => (i === 0 ? { ...b, passos: ['Assar a base', 'Rechear'] } : b)) } : r,
    );
    const { qc } = await abrirTorta();
    await esperarOPapel(qc);
    expect(qc.getQueryData(['encomendas', 'entrada', 'u1'])).toMatchObject({ papel: 'leitura' });
    expect(within(screen.getByRole('region', { name: 'Números da receita' })).getByText('R$ 31,38')).toBeInTheDocument();
    expect(screen.queryAllByRole('textbox')).toHaveLength(0);
    // preço e custo continuam à vista, como texto
    const farinha = screen.getAllByRole('row', { name: /Farinha de trigo/ })[0];
    const [precoKg, custo] = [...farinha.querySelectorAll('td')].slice(5).map(limpo);
    expect(precoKg).toMatch(/^R\$ \d/);
    expect(custo).toMatch(/^R\$ \d/);
    expect(screen.queryByRole('button', { name: 'Excluir receita' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Adicionar passo' })).toBeNull();
    expect(screen.queryByRole('button', { name: /passo \d/ })).toBeNull();
    const principal = screen.getByRole('region', { name: TITULO_DA_TORTA });
    expect(within(within(principal).getByRole('list', { name: 'Passo a passo' })).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['1Assar a base', '2Rechear']);
    clicar(screen.getByRole('button', { name: '2×' }));
    expect(screen.queryByText('Para editar, volte à escala 1×.')).toBeNull();
    expect(chamadasDe('receitas', 'salvar')).toHaveLength(0);
    expect(chamadasDe('precos', 'definir')).toHaveLength(0);
  });

  it('leitura, receita nova: vê a ficha e os passos, sem Editar, Excluir, passos que gravam nem o envio das faltas', async () => {
    servidor.papel = 'leitura';
    await abrirBrigadeiro();
    expect(screen.getByText('1 item em falta no estoque')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Editar' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Excluir receita' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Enviar para a lista de compras' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Adicionar passo' })).toBeNull();
    expect(screen.queryByRole('button', { name: /passo \d/ })).toBeNull();
    const secao = screen.getByRole('region', { name: 'Passo a passo' });
    expect(within(secao).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['1Derreter o chocolate', '2Misturar', '3Enrolar']);
    expect(chamadasDe('compras', 'adicionarFaltasDaReceita')).toHaveLength(0);
  });

  it('com o papel ainda não chegado a página é só de leitura', async () => {
    servidor.entradaDemora = true;
    montar(TORTA);
    await screen.findAllByRole('heading', { name: TITULO_DA_TORTA });
    expect(screen.queryByRole('button', { name: 'Excluir receita' })).toBeNull();
    expect(screen.queryAllByRole('textbox')).toHaveLength(0);
    expect(screen.queryByRole('button', { name: 'Adicionar passo' })).toBeNull();
  });
});
