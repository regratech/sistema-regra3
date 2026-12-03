// Identidade visual e Produtos na loja (Configurações da loja): os casos de identidade-visual, conjuntos-proprios,
// banner-reduzido e todas-na-vitrine da origem que são desta tela, com o que muda no Regra+ (a prévia nos dois modos, as
// cores do Regra+ sem mudar, a leitura só vendo). O servidor e o armazenamento dos envios são de mentira, com as regras
// e as respostas do repositório de verdade.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import {
  bannerValido,
  errosDoBanner,
  ID_DA_CAPA,
  MENSAGEM_TAMANHO_DA_FOTO_DO_BANNER,
  MENSAGEM_TAMANHO_DO_VIDEO_DO_BANNER,
  MENSAGEM_TIPO_DA_MIDIA_DO_BANNER,
  TAMANHO_MAXIMO_DA_FOTO_DO_BANNER,
  TAMANHO_MAXIMO_DO_VIDEO_DO_BANNER,
  type MidiaDoBanner,
} from '@/encomendas/dominio/banner-da-vitrine';
import {
  conjuntoDeCores,
  CONJUNTOS_DE_CORES,
  CORES_FIXAS,
  derivarCores,
  errosDaIdentidade,
  errosDoConjuntoProprio,
  hslParaHex,
  MENSAGEM_TAMANHO_DO_LOGO,
  MENSAGEM_TIPO_DO_LOGO,
  TAMANHO_MAXIMO_DO_LOGO,
  type ConjuntoProprio,
  type IdentidadeVisual,
  type NovaIdentidadeVisual,
} from '@/encomendas/dominio/identidade-visual';
import { ORIENTACAO_DA_FOTO_DO_BANNER, ORIENTACAO_DO_LOGO, ORIENTACAO_DO_VIDEO_DO_BANNER } from '@/encomendas/dominio/orientacao-do-envio';
import { LADO_MAXIMO_DO_LOGO, limitesDoConteudo, medidasDoLogoAparado } from '@/encomendas/lib/aparar-logo';
import { LARGURA_MAXIMA_DA_FOTO_DO_BANNER, medidasPelaLargura } from '@/encomendas/lib/comprimir-imagem';
import { ALTURA_DO_ALTO, fatorDaAltura, LARGURA_MAXIMA_DO_LOGO, medidasDoLogo } from '@/encomendas/lib/medidas-do-logo';
import LayoutDasEncomendas from '@/encomendas/telas/LayoutDasEncomendas';
import { IdentidadeVisualDaLoja } from '@/encomendas/telas/configuracoes/identidade-visual';
import type { FotoPronta } from '@/encomendas/telas/produtos/comprimir-imagem';
import { ID_DA_LOJA_REGRA_3 } from '@/encomendas/telas/produtos/produtos-regras';

vi.setConfig({ testTimeout: 20_000 });

const sessao = vi.hoisted(() => ({ conta: 'u1' }));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: { auth: { getSession: async () => ({ data: { session: { access_token: 't', user: { id: sessao.conta } } } }) } },
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: sessao.conta } }) }));
/** A redução da foto do banner: a de verdade, menos nos testes que dão outra. */
const reducao = vi.hoisted(() => ({ outra: undefined as undefined | ((arquivo: File) => Promise<unknown>), chamadas: [] as File[] }));
vi.mock('@/encomendas/lib/comprimir-imagem', async (original) => {
  const real = await original<typeof import('@/encomendas/lib/comprimir-imagem')>();
  return {
    ...real,
    prepararFotoDoBanner: (arquivo: File) => {
      reducao.chamadas.push(arquivo);
      return (reducao.outra ?? real.prepararFotoDoBanner)(arquivo);
    },
  };
});

const API = 'https://menu.festasalva.com.br';
const LOJA = `${API}/loja-um`;
const ARMAZENAMENTO = 'https://armazenamento.teste';
const json = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status });

const servidor = {
  papel: 'adm' as 'adm' | 'leitura',
  lojaId: 'l1',
  endereco: LOJA,
  identidade: { conjunto: 'ocre' } as IdentidadeVisual,
  configuracao: {} as Record<string, unknown>,
  /** Os arquivos enviados: a referência → o tipo. */
  envios: new Map<string, string>(),
  chamadas: [] as { metodo: string; args: unknown[] }[],
  contador: 0,
  antesDeLerAConfiguracao: undefined as Promise<void> | undefined,
  antesDeSalvar: undefined as Promise<void> | undefined,
  antesDeReceberOArquivo: undefined as Promise<void> | undefined,
  /** A resposta das gravações, no lugar da de sempre. */
  recusa: undefined as { corpo: unknown; status: number } | undefined,
  falhaDoEnvio: false,
};
const gravacoes = () => servidor.chamadas.filter((c) => !c.metodo.endsWith('.obter'));
const ultima = (metodo: string) => servidor.chamadas.filter((c) => c.metodo === metodo).slice(-1)[0]?.args[0];

/** O grupo `identidade` do servidor (src/dados/repositorios.ts), com as referências `envio:` no lugar dos arquivos. */
function repositorioDaIdentidade(metodo: string, arg: unknown): Response {
  const recusar = (erros: string[]) => json({ erro: erros.join(' '), acesso: true }, 400);
  const responder = (resultado: unknown) => json({ resultado, vazio: false });
  const atual = servidor.identidade;
  const proprios = atual.proprios ?? [];
  const arquivo = (v: unknown) => (typeof v === 'string' ? `data:${servidor.envios.get(v) ?? 'nada/nada'};base64,AAAA` : v);
  if (metodo === 'obter') return responder(atual);
  if (metodo === 'salvar') {
    const nova = arg as NovaIdentidadeVisual;
    const erros = errosDaIdentidade({ ...nova, logo: arquivo(nova.logo), logoEscuro: arquivo(nova.logoEscuro) }, proprios);
    if (erros.length) return recusar(erros);
    const trocar = (v: string | null | undefined, guardado: IdentidadeVisual['logo']) =>
      v === null ? undefined : typeof v === 'string' ? { tipo: servidor.envios.get(v)!, versao: `v${++servidor.contador}` } : guardado;
    const logo = trocar(nova.logo, atual.logo);
    const logoEscuro = trocar(nova.logoEscuro, atual.logoEscuro);
    let { capa, banner } = atual;
    if (nova.banner !== undefined) {
      const guardadas = [...(atual.banner?.midias ?? []), ...(capa ? [{ id: ID_DA_CAPA, tipo: capa.tipo }] : [])];
      const comArquivos = { ...nova.banner, midias: nova.banner.midias.map((m) => ('id' in m ? m : { conteudo: arquivo(m.conteudo) })) };
      const errosDele = errosDoBanner(comArquivos, guardadas.map((g) => g.id));
      if (errosDele.length) return recusar(errosDele);
      const midias = nova.banner.midias.map((m): MidiaDoBanner =>
        'id' in m ? guardadas.find((g) => g.id === m.id)! : { id: `m${++servidor.contador}`, tipo: servidor.envios.get(m.conteudo)! },
      );
      if (!midias.some((m) => m.id === ID_DA_CAPA)) capa = undefined;
      banner = bannerValido({ ...nova.banner, midias });
    }
    const frase = nova.fraseDaVitrine === undefined ? atual.fraseDaVitrine : nova.fraseDaVitrine.trim();
    servidor.identidade = {
      conjunto: nova.conjunto,
      ...(proprios.length > 0 && { proprios }),
      ...(logo && { logo }),
      ...(logoEscuro && { logoEscuro }),
      ...(capa && { capa }),
      ...(frase && { fraseDaVitrine: frase }),
      ...(banner && { banner }),
    };
    return responder(servidor.identidade);
  }
  if (metodo === 'salvarConjunto') {
    const dados = arg as { id?: string; nome: string; cor: string };
    const erros = errosDoConjuntoProprio(dados, proprios);
    if (erros.length) return recusar(erros);
    const conjunto: ConjuntoProprio = { id: dados.id ?? `c${++servidor.contador}`, nome: dados.nome.trim(), cor: dados.cor };
    servidor.identidade = { ...atual, proprios: dados.id ? proprios.map((p) => (p.id === dados.id ? conjunto : p)) : [...proprios, conjunto] };
    return responder({ conjunto, identidade: servidor.identidade });
  }
  if (metodo === 'removerConjunto') {
    const ficam = proprios.filter((p) => p.id !== arg);
    const nova: IdentidadeVisual = { ...atual, conjunto: atual.conjunto === arg ? 'ocre' : atual.conjunto, proprios: ficam };
    if (!ficam.length) delete nova.proprios;
    servidor.identidade = nova;
    return responder(nova);
  }
  return json({ erro: 'não esperado' }, 500);
}

beforeEach(() => {
  Object.assign(servidor, {
    papel: 'adm',
    lojaId: 'l1',
    endereco: LOJA,
    identidade: { conjunto: 'ocre' },
    // `campoNovo`: o que o servidor guarda e esta versão das telas não conhece
    configuracao: { chavePix: 'pix', whatsapp: '119', campoNovo: { x: 1 } },
    envios: new Map(),
    chamadas: [],
    contador: 0,
    antesDeLerAConfiguracao: undefined,
    antesDeSalvar: undefined,
    antesDeReceberOArquivo: undefined,
    recusa: undefined,
    falhaDoEnvio: false,
  });
  sessao.conta = 'u1';
  reducao.outra = undefined;
  reducao.chamadas = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: { body?: string } = {}) => {
      if (url.startsWith(ARMAZENAMENTO)) await servidor.antesDeReceberOArquivo;
      if (url.startsWith(ARMAZENAMENTO)) return new Response(null, { status: servidor.falhaDoEnvio ? 500 : 200 });
      const caminho = url.replace(API, '');
      if (caminho === '/api/regramais/entrada') return json({ loja: { id: servidor.lojaId, nome: 'Festa Boa', endereco: servidor.endereco }, papel: servidor.papel, plataforma: false });
      if (caminho === '/api/envios') {
        const { tipo } = JSON.parse(init.body!) as { tipo: string };
        const referencia = `envio:${++servidor.contador}`;
        servidor.envios.set(referencia, tipo);
        return json({ referencia, metodo: 'PUT', url: `${ARMAZENAMENTO}/${servidor.contador}`, cabecalhos: { 'Content-Type': tipo } });
      }
      if (caminho === '/api/repositorio') {
        const { grupo, metodo, args } = JSON.parse(init.body!) as { grupo: string; metodo: string; args: unknown[] };
        servidor.chamadas.push({ metodo: `${grupo}.${metodo}`, args });
        if (metodo !== 'obter') {
          if (servidor.papel !== 'adm') return json({ erro: 'Sem acesso.', acesso: true }, 403);
          if (servidor.antesDeSalvar) await servidor.antesDeSalvar;
          if (servidor.recusa) return json(servidor.recusa.corpo, servidor.recusa.status);
        }
        if (grupo === 'identidade') return repositorioDaIdentidade(metodo, args[0]);
        if (grupo === 'configuracao' && metodo === 'obter') {
          if (servidor.antesDeLerAConfiguracao) await servidor.antesDeLerAConfiguracao;
          return json({ resultado: servidor.configuracao, vazio: false });
        }
        if (grupo === 'configuracao' && metodo === 'salvar') {
          servidor.configuracao = args[0] as Record<string, unknown>;
          return json({ vazio: true });
        }
      }
      return json({ erro: 'não esperado' }, 500);
    }),
  );
});
afterEach(() => vi.unstubAllGlobals());

function montar() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <IdentidadeVisualDaLoja />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return qc;
}
async function abrir(u = userEvent.setup()) {
  const qc = montar();
  const secao = await screen.findByRole('region', { name: 'Identidade visual' });
  await within(secao).findByRole('radio', { name: 'Ocre' });
  await waitFor(() => expect(qc.getQueryState(['encomendas', 'entrada', 'u1'])?.status).toBe('success'));
  if (servidor.papel === 'adm') await within(secao).findByRole('button', { name: 'Salvar identidade visual' });
  const previa = within(secao).getByRole('group', { name: 'Prévia' });
  return { u, qc, secao, previa };
}
type Aberta = Awaited<ReturnType<typeof abrir>>;

const png = (nome = 'logo.png', bytes = 200) => new File([new Uint8Array(bytes)], nome, { type: 'image/png' });
const mp4 = (bytes = 200) => new File([new Uint8Array(bytes)], 'video.mp4', { type: 'video/mp4' });
const pdf = () => new File(['%PDF'], 'logo.pdf', { type: 'application/pdf' });
const svg = () => new File(['<svg xmlns="http://www.w3.org/2000/svg"/>'], 'logo.svg', { type: 'image/svg+xml' });
const grupo = (secao: HTMLElement, nome: string) => within(within(secao).getByRole('group', { name: nome }));
const claro = (secao: HTMLElement) => grupo(secao, 'Logo para fundo claro');
const escuro = (secao: HTMLElement) => grupo(secao, 'Logo para fundo escuro');
const campoDoBanner = (secao: HTMLElement) => grupo(secao, 'Banner');
const miniaturas = (secao: HTMLElement) => within(secao).getByRole('group', { name: 'Banner' }).querySelectorAll('[data-miniatura-do-banner]');
const botaoSalvar = (secao: HTMLElement) => within(secao).getByRole('button', { name: 'Salvar identidade visual' });
const caixa = (previa: HTMLElement, modo: 'Modo claro' | 'Modo escuro') => within(previa).getByRole('group', { name: modo });
const cor = (el: Element, variavel: string) => getComputedStyle(el).getPropertyValue(variavel).trim();
/** Uma espera que o teste solta. */
function segurar() {
  let soltar: () => void = () => undefined;
  const espera = new Promise<void>((r) => (soltar = r));
  return { espera, soltar };
}
async function salvar({ u, secao }: Aberta) {
  await u.click(botaoSalvar(secao));
  await within(secao).findByText('Salvo');
}

// ---------- as cores e a prévia ----------

describe('os conjuntos de cores e a prévia', () => {
  it('os conjuntos da lista, com o guardado marcado; os grupos com título e um Salvar só; nada a salvar ainda', async () => {
    const { secao, previa } = await abrir();
    const opcoes = within(within(secao).getByRole('group', { name: 'Conjunto de cores' })).getAllByRole('radio');
    expect(opcoes.map((o) => o.closest('label')!.textContent)).toEqual(CONJUNTOS_DE_CORES.map((c) => c.nome));
    expect(within(secao).getByRole('radio', { name: 'Ocre' })).toBeChecked();
    expect(within(secao).getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual(['Logos', 'Cores', 'Prévia', 'Banner', 'Vitrine']);
    expect(within(secao).getAllByRole('button', { name: /^salvar/i }).map((b) => b.textContent)).toEqual(['Salvar identidade visual']);
    expect(botaoSalvar(secao)).toBeDisabled();
    expect(within(secao).getByText('As telas já usam este conjunto e este logo.')).toBeInTheDocument();
    for (const modo of ['Modo claro', 'Modo escuro'] as const) {
      const c = within(caixa(previa, modo));
      expect(c.getByRole('button', { name: 'Botão principal' })).toBeEnabled();
      expect(c.getByRole('button', { name: 'Botão secundário' })).toBeEnabled();
      expect(c.getByRole('button', { name: 'Desativado' })).toBeDisabled();
      expect(c.getByText('Selo de exemplo')).toBeInTheDocument();
      expect(c.getByRole('link', { name: 'Link de exemplo' })).toBeInTheDocument();
      expect(c.getByText('Exemplo de cartão')).toBeInTheDocument();
    }
  });

  it('escolher um conjunto pinta só as caixas da prévia, no claro e no escuro; o Regra+ em volta e o guardado não mudam', async () => {
    const { u, secao, previa } = await abrir();
    await u.click(within(secao).getByRole('radio', { name: 'Vinho' }));
    const vinho = conjuntoDeCores('vinho');
    for (const [modo, tema] of [
      ['Modo claro', 'claro'],
      ['Modo escuro', 'escuro'],
    ] as const) {
      const c = caixa(previa, modo);
      expect(c).toHaveAttribute('data-previa-da-identidade', 'vinho');
      expect(cor(c, '--destaque')).toBe(vinho[tema].destaque);
      expect(cor(c, '--destaque-forte')).toBe(vinho[tema].destaqueForte);
      expect(cor(c, '--destaque-suave')).toBe(vinho[tema].destaqueSuave);
      expect(cor(c, '--sobre-destaque')).toBe(vinho[tema].sobreDestaque);
      // os fundos e os textos da loja, fixos em cada modo
      expect(cor(c, '--fundo')).toBe(CORES_FIXAS[tema].fundo);
      expect(cor(c, '--folha')).toBe(CORES_FIXAS[tema].folha);
      expect(cor(c, '--tinta')).toBe(CORES_FIXAS[tema].tinta);
      expect(within(c).getByRole('button', { name: 'Botão principal' }).className).toContain('bg-[hsl(var(--destaque))]');
      // nenhuma peça da prévia usa as cores do Regra+
      for (const el of [c, ...c.querySelectorAll('*')]) expect(el.getAttribute('class') ?? '').not.toMatch(/(^|[\s:])(bg|text|border|ring)-(primary|accent|card|background|foreground|muted|input|border|success)\b/);
    }
    for (const fora of [document.documentElement, document.body, secao]) expect(cor(fora, '--destaque')).toBe('');
    expect(document.documentElement).not.toHaveClass('dark');
    expect([...secao.querySelectorAll('style')].map((s) => s.textContent).join('')).not.toContain(':root');
    expect(within(secao).getByText('A prévia mostra a escolha. As telas só mudam ao salvar.')).toBeInTheDocument();
    expect(gravacoes()).toEqual([]);
  });

  it('trocar só as cores não apaga o logo, o banner, a capa nem a frase', async () => {
    const guardado: IdentidadeVisual = {
      conjunto: 'ocre',
      logo: { tipo: 'image/png', versao: 'a' },
      logoEscuro: { tipo: 'image/png', versao: 'b' },
      capa: { tipo: 'image/png', versao: 'c' },
      banner: {
        modo: 'carrossel',
        passagem: 'manual',
        midias: [
          { id: 'm1', tipo: 'image/png' },
          { id: ID_DA_CAPA, tipo: 'image/png' },
        ],
      },
      fraseDaVitrine: 'Natal',
    };
    servidor.identidade = guardado;
    const tela = await abrir();
    await tela.u.click(within(tela.secao).getByRole('radio', { name: 'Azul petróleo' }));
    await salvar(tela);
    expect(ultima('identidade.salvar')).toEqual({ conjunto: 'azul-petroleo' });
    expect(servidor.identidade).toEqual({ ...guardado, conjunto: 'azul-petroleo' });
    expect(servidor.envios.size).toBe(0);
    expect(tela.qc.getQueryData(['encomendas', 'identidade'])).toEqual(servidor.identidade);
    expect(botaoSalvar(tela.secao)).toBeDisabled();
  });

  it('a recusa do servidor aparece com o texto dele e a escolha fica; a falha sem regra, com o texto da tela', async () => {
    servidor.recusa = { corpo: { erro: 'Escolha um dos conjuntos de cores da lista.', acesso: true }, status: 400 };
    const { u, secao } = await abrir();
    await u.click(within(secao).getByRole('radio', { name: 'Vinho' }));
    await u.click(botaoSalvar(secao));
    expect(await within(secao).findByRole('alert')).toHaveTextContent('Escolha um dos conjuntos de cores da lista.');
    servidor.recusa = { corpo: { erro: 'erro interno' }, status: 500 };
    await u.click(botaoSalvar(secao));
    await waitFor(() => expect(within(secao).getByRole('alert')).toHaveTextContent('Não foi possível salvar.'));
    expect(within(secao).getByRole('radio', { name: 'Vinho' })).toBeChecked();
    expect(servidor.identidade).toEqual({ conjunto: 'ocre' });
  });

  it('uma releitura e uma gravação em andamento não apagam o que está sendo digitado', async () => {
    const { u, qc, secao } = await abrir();
    const frase = within(secao).getByLabelText('Frase da vitrine');
    await u.type(frase, 'Natal');
    servidor.identidade = { conjunto: 'ocre', fraseDaVitrine: 'De outro aparelho' };
    await qc.invalidateQueries({ queryKey: ['encomendas', 'identidade'] });
    expect(frase).toHaveValue('Natal');

    let liberar: () => void = () => undefined;
    servidor.antesDeSalvar = new Promise((r) => (liberar = r));
    await u.click(botaoSalvar(secao));
    await u.type(frase, ' em casa');
    liberar();
    await waitFor(() => expect(servidor.identidade.fraseDaVitrine).toBe('Natal'));
    await waitFor(() => expect(botaoSalvar(secao)).toBeEnabled());
    expect(frase).toHaveValue('Natal em casa');
  });

  it('as cores trocadas em outro aparelho: sem escolha aqui, a tela acompanha, o Salvar não liga e salvar a frase não as desfaz', async () => {
    const { u, qc, secao, previa } = await abrir();
    // escolher e voltar para o guardado é não ter escolhido
    await u.click(within(secao).getByRole('radio', { name: 'Roxo' }));
    await u.click(within(secao).getByRole('radio', { name: 'Ocre' }));
    servidor.identidade = { conjunto: 'vinho' };
    await qc.invalidateQueries({ queryKey: ['encomendas', 'identidade'] });
    await waitFor(() => expect(within(secao).getByRole('radio', { name: 'Vinho' })).toBeChecked());
    expect(caixa(previa, 'Modo claro')).toHaveAttribute('data-previa-da-identidade', 'vinho');
    expect(botaoSalvar(secao)).toBeDisabled();
    await u.type(within(secao).getByLabelText('Frase da vitrine'), 'Natal');
    await u.click(botaoSalvar(secao));
    await within(secao).findByText('Salvo');
    expect(servidor.identidade).toEqual({ conjunto: 'vinho', fraseDaVitrine: 'Natal' });
  });

  it('o conjunto escolhido aqui continua escolhido depois de uma releitura, e voltar atrás enquanto grava também fica', async () => {
    const { u, qc, secao } = await abrir();
    await u.click(within(secao).getByRole('radio', { name: 'Roxo' }));
    servidor.identidade = { conjunto: 'vinho' };
    await qc.invalidateQueries({ queryKey: ['encomendas', 'identidade'] });
    expect(within(secao).getByRole('radio', { name: 'Roxo' })).toBeChecked();
    const { espera, soltar } = segurar();
    servidor.antesDeSalvar = espera;
    await u.click(botaoSalvar(secao));
    await u.click(within(secao).getByRole('radio', { name: 'Vinho' }));
    soltar();
    await waitFor(() => expect(servidor.identidade.conjunto).toBe('roxo'));
    await waitFor(() => expect(botaoSalvar(secao)).toBeEnabled());
    expect(within(secao).getByRole('radio', { name: 'Vinho' })).toBeChecked();
  });

  it('sem conseguir carregar: o aviso, sem campos e sem Salvar', async () => {
    vi.mocked(fetch).mockImplementation(async () => json({ erro: 'x' }, 500));
    montar();
    expect(await screen.findByText('Não foi possível carregar a identidade visual.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Salvar identidade visual' })).toBeNull();
  });
});

// ---------- os conjuntos próprios ----------

async function digitarHex(u: Aberta['u'], formulario: HTMLElement, hex: string) {
  const campo = within(formulario).getByLabelText('Código HEX');
  await u.clear(campo);
  await u.type(campo, hex);
}

describe('os conjuntos de cores próprios', () => {
  it('criar: nome e cor (seletor ou HEX), a prévia do rascunho; fica marcado e só vale com o "Salvar identidade visual"', async () => {
    const tela = await abrir();
    const { u, secao, previa } = tela;
    await u.click(within(secao).getByRole('button', { name: 'Novo conjunto de cores' }));
    const formulario = within(secao).getByRole('form', { name: 'Novo conjunto de cores' });
    expect(within(formulario).getByLabelText('Código HEX')).toHaveValue('#9D6715'); // a cor do conjunto marcado (Ocre)
    await u.type(within(formulario).getByLabelText('Nome do conjunto'), 'Rosa da Casa');
    fireEvent.change(within(formulario).getByLabelText('Cor principal'), { target: { value: '#1b5e74' } });
    expect(within(formulario).getByLabelText('Código HEX')).toHaveValue('#1B5E74');
    await digitarHex(u, formulario, 'b03060');
    expect(within(formulario).getByLabelText('Cor principal')).toHaveValue('#b03060');

    const rosa = derivarCores('#b03060');
    expect(caixa(previa, 'Modo claro')).toHaveAttribute('data-previa-da-identidade', 'rascunho');
    expect(cor(caixa(previa, 'Modo claro'), '--destaque')).toBe(rosa.claro.destaque);
    expect(cor(caixa(previa, 'Modo escuro'), '--destaque')).toBe(rosa.escuro.destaque);
    expect(within(secao).getByText('A prévia mostra o conjunto que você está montando.')).toBeInTheDocument();
    expect(within(formulario).queryByText(/O tom foi ajustado/)).toBeNull();

    await u.click(within(formulario).getByRole('button', { name: 'Salvar conjunto' }));
    expect(await within(secao).findByRole('radio', { name: 'Rosa da Casa' })).toBeChecked();
    expect(within(secao).queryByRole('form')).toBeNull();
    const id = servidor.identidade.proprios![0].id;
    expect(servidor.identidade).toEqual({ conjunto: 'ocre', proprios: [{ id, nome: 'Rosa da Casa', cor: '#b03060' }] });
    expect(within(secao).getByRole('button', { name: 'Excluir o conjunto Rosa da Casa' })).toBeInTheDocument();
    expect(within(secao).queryByRole('button', { name: 'Editar o conjunto Ocre' })).toBeNull();
    await salvar(tela);
    expect(servidor.identidade.conjunto).toBe(id);
  });

  it('cor clara demais: o tom é ajustado e a tela avisa; nada é bloqueado', async () => {
    const { u, secao, previa } = await abrir();
    await u.click(within(secao).getByRole('button', { name: 'Novo conjunto de cores' }));
    const formulario = within(secao).getByRole('form', { name: 'Novo conjunto de cores' });
    await u.type(within(formulario).getByLabelText('Nome do conjunto'), 'Amarelo');
    await digitarHex(u, formulario, '#FFE600');
    const amarelo = derivarCores('#ffe600');
    expect(within(formulario).getByRole('status')).toHaveTextContent(`O tom foi ajustado para garantir a leitura: de #FFE600 para ${amarelo.corUsada.toUpperCase()}.`);
    expect(cor(caixa(previa, 'Modo claro'), '--destaque')).toBe(amarelo.claro.destaque);
    await u.click(within(formulario).getByRole('button', { name: 'Salvar conjunto' }));
    expect(await within(secao).findByRole('radio', { name: 'Amarelo' })).toBeChecked();
    expect(servidor.identidade.proprios).toMatchObject([{ nome: 'Amarelo', cor: '#ffe600' }]);
  });

  it('sem nome, com nome repetido ou com HEX incompleto não grava e diz o motivo; cancelar fecha', async () => {
    const { u, secao, previa } = await abrir();
    await u.click(within(secao).getByRole('button', { name: 'Novo conjunto de cores' }));
    const formulario = within(secao).getByRole('form', { name: 'Novo conjunto de cores' });
    const enviar = () => u.click(within(formulario).getByRole('button', { name: 'Salvar conjunto' }));
    const nome = within(formulario).getByLabelText('Nome do conjunto');
    await enviar();
    expect(within(formulario).getByRole('alert')).toHaveTextContent('Dê um nome ao conjunto de cores.');
    await u.type(nome, 'verde oliva');
    await enviar();
    expect(within(formulario).getByRole('alert')).toHaveTextContent('Já existe um conjunto de cores com esse nome.');
    await u.clear(nome);
    await u.type(nome, 'Meu Verde');
    await digitarHex(u, formulario, '#12');
    expect(within(formulario).getByLabelText('Código HEX')).toHaveAttribute('aria-invalid', 'true');
    // com o HEX incompleto não há rascunho: a prévia volta para o conjunto marcado
    expect(caixa(previa, 'Modo claro')).toHaveAttribute('data-previa-da-identidade', 'ocre');
    await enviar();
    expect(within(formulario).getByRole('alert')).toHaveTextContent('Informe uma cor como #A87A2A.');
    await u.click(within(formulario).getByRole('button', { name: 'Cancelar' }));
    expect(within(secao).queryByRole('form')).toBeNull();
    expect(gravacoes()).toEqual([]);
  });

  it('editar o conjunto em uso; a recusa do servidor fica no formulário aberto', async () => {
    servidor.identidade = { conjunto: 'c9', proprios: [{ id: 'c9', nome: 'Rosa', cor: '#b03060' }] };
    const { u, secao, previa } = await abrir();
    await u.click(within(secao).getByRole('button', { name: 'Editar o conjunto Rosa' }));
    const formulario = within(secao).getByRole('form', { name: 'Editar conjunto de cores' });
    expect(within(formulario).getByLabelText('Código HEX')).toHaveValue('#B03060');
    await u.type(within(formulario).getByLabelText('Nome do conjunto'), ' Forte');
    await digitarHex(u, formulario, '#900040');
    servidor.recusa = { corpo: { erro: 'Conjunto de cores não encontrado.', acesso: true }, status: 400 };
    await u.click(within(formulario).getByRole('button', { name: 'Salvar conjunto' }));
    expect(await within(formulario).findByRole('alert')).toHaveTextContent('Conjunto de cores não encontrado.');
    servidor.recusa = undefined;
    await u.click(within(formulario).getByRole('button', { name: 'Salvar conjunto' }));
    expect(await within(secao).findByRole('radio', { name: 'Rosa Forte' })).toBeChecked();
    expect(servidor.identidade).toEqual({ conjunto: 'c9', proprios: [{ id: 'c9', nome: 'Rosa Forte', cor: '#900040' }] });
    expect(cor(caixa(previa, 'Modo claro'), '--destaque')).toBe(derivarCores('#900040').claro.destaque);
  });

  it('excluir pede confirmação; o conjunto em uso avisa e volta para o Ocre', async () => {
    servidor.identidade = {
      conjunto: 'c1',
      proprios: [
        { id: 'c1', nome: 'Rosa', cor: '#b03060' },
        { id: 'c2', nome: 'Mar', cor: '#1b5e74' },
      ],
    };
    const { u, secao } = await abrir();
    const pergunta = (nome: string) => within(secao).getByRole('group', { name: `Excluir o conjunto ${nome}?` });
    await u.click(within(secao).getByRole('button', { name: 'Excluir o conjunto Mar' }));
    expect(pergunta('Mar')).not.toHaveTextContent('voltam para o Ocre');
    await u.click(within(pergunta('Mar')).getByRole('button', { name: 'Cancelar' }));
    expect(gravacoes()).toEqual([]);
    await u.click(within(secao).getByRole('button', { name: 'Excluir o conjunto Mar' }));
    await u.click(within(pergunta('Mar')).getByRole('button', { name: 'Excluir' }));
    await waitFor(() => expect(within(secao).queryByRole('radio', { name: 'Mar' })).toBeNull());
    await u.click(within(secao).getByRole('button', { name: 'Excluir o conjunto Rosa' }));
    expect(pergunta('Rosa')).toHaveTextContent('Excluir o conjunto Rosa? As telas usam este conjunto e voltam para o Ocre.');
    await u.click(within(pergunta('Rosa')).getByRole('button', { name: 'Excluir' }));
    await waitFor(() => expect(within(secao).queryByRole('radio', { name: 'Rosa' })).toBeNull());
    expect(servidor.identidade).toEqual({ conjunto: 'ocre' });
    await waitFor(() => expect(within(secao).getByRole('radio', { name: 'Ocre' })).toBeChecked());
  });
});

// ---------- os logos ----------

describe('os dois logos', () => {
  it('na loja Regra 3, sem logo próprio, o logo do sistema na versão de cada fundo', async () => {
    servidor.lojaId = ID_DA_LOJA_REGRA_3;
    const { secao, previa } = await abrir();
    expect(await claro(secao).findByRole('img', { name: 'Regra 3' })).toHaveAttribute('src', `${API}/logo-regra3-escuro.png`);
    expect(escuro(secao).getByRole('img', { name: 'Regra 3' })).toHaveAttribute('src', `${API}/logo-regra3-claro.png`);
    expect(within(caixa(previa, 'Modo escuro')).getByRole('img', { name: 'Regra 3' })).toHaveAttribute('src', `${API}/logo-regra3-claro.png`);
    expect(claro(secao).getByText('Aparece no modo claro. Sem logo próprio, aparece o logo do sistema.')).toBeInTheDocument();
    expect(escuro(secao).getByText('Opcional. Aparece no modo escuro. Sem ele, aparece o logo do sistema.')).toBeInTheDocument();
  });

  it('nas outras lojas, nunca o logo do Regra 3: "Importar logo" e a dica do nome da loja', async () => {
    const { secao, previa } = await abrir();
    expect(within(secao).queryByRole('img', { name: 'Regra 3' })).toBeNull();
    expect(claro(secao).getByRole('link', { name: 'Importar logo' })).toHaveAttribute('href', '/encomendas/configuracoes?aba=identidade-visual');
    expect(within(caixa(previa, 'Modo claro')).getByRole('link', { name: 'Importar logo' })).toBeInTheDocument();
    expect(claro(secao).getByText('Aparece no modo claro. Sem logo próprio, aparece o nome da loja.')).toBeInTheDocument();
    for (const [nome, tema] of [
      ['Logo para fundo claro', 'claro'],
      ['Logo para fundo escuro', 'escuro'],
    ] as const) {
      const g = within(secao).getByRole('group', { name: nome });
      expect(g.querySelector(`[data-previa-do-logo="${tema}"]`)).toHaveStyle({ backgroundColor: hslParaHex(CORES_FIXAS[tema].folha) });
      expect(within(g).getByText(ORIENTACAO_DO_LOGO)).toHaveAttribute('data-orientacao-do-envio');
      expect(within(g).getByLabelText('Enviar logo')).toHaveAttribute('accept', 'image/jpeg,image/png,image/webp');
    }
  });

  it('enviar o logo mostra na prévia (no escuro, na etiqueta clara); salvar manda `envio:` e a tela passa ao endereço da loja', async () => {
    const tela = await abrir();
    const { u, secao, previa } = tela;
    await u.upload(claro(secao).getByLabelText('Enviar logo'), png());
    expect((await within(caixa(previa, 'Modo claro')).findByRole('img', { name: 'Logo da loja' })).getAttribute('src')).toMatch(/^data:image\/png;base64,/);
    expect(within(caixa(previa, 'Modo escuro')).getByRole('img', { name: 'Logo da loja' })).toHaveAttribute('data-etiqueta-clara');
    expect(escuro(secao).getByRole('img', { name: 'Logo da loja' })).toHaveAttribute('data-etiqueta-clara');
    expect(escuro(secao).getByText('Opcional. Aparece no modo escuro. Sem ele, o modo escuro usa o logo para fundo claro sobre uma etiqueta clara.')).toBeInTheDocument();
    expect(escuro(secao).queryByRole('button', { name: 'Remover logo' })).toBeNull();
    expect(gravacoes()).toEqual([]);

    await salvar(tela);
    expect(ultima('identidade.salvar')).toEqual({ conjunto: 'ocre', logo: 'envio:1' });
    expect(claro(secao).getByRole('img', { name: 'Logo da loja' })).toHaveAttribute('src', `${LOJA}/api/logo-do-buffet?v=${servidor.identidade.logo!.versao}`);
    expect(claro(secao).getByLabelText('Trocar logo')).toBeInTheDocument();
  });

  it('o de fundo escuro: enviar e depois remover mexem só nele', async () => {
    const logo = { tipo: 'image/png', versao: 'a' };
    servidor.identidade = { conjunto: 'ocre', logo };
    const tela = await abrir();
    const { u, secao } = tela;
    await u.upload(escuro(secao).getByLabelText('Enviar logo'), png('escuro.png'));
    await waitFor(() => expect(escuro(secao).getByRole('img', { name: 'Logo da loja' })).not.toHaveAttribute('data-etiqueta-clara'));
    expect(escuro(secao).getByText('Aparece no modo escuro.')).toBeInTheDocument();
    await salvar(tela);
    expect(servidor.identidade).toEqual({ conjunto: 'ocre', logo, logoEscuro: { tipo: 'image/png', versao: expect.any(String) as string } });
    expect(escuro(secao).getByRole('img', { name: 'Logo da loja' })).toHaveAttribute('src', `${LOJA}/api/logo-escuro-do-buffet?v=${servidor.identidade.logoEscuro!.versao}`);

    await u.click(escuro(secao).getByRole('button', { name: 'Remover logo' }));
    expect(escuro(secao).getByRole('img', { name: 'Logo da loja' })).toHaveAttribute('data-etiqueta-clara');
    await salvar(tela);
    expect(ultima('identidade.salvar')).toEqual({ conjunto: 'ocre', logoEscuro: null });
    expect(servidor.identidade).toEqual({ conjunto: 'ocre', logo });
  });

  it('o logo guardado de fundo claro: trocar e depois remover mexem só nele; sem ele, volta o logo do sistema', async () => {
    servidor.lojaId = ID_DA_LOJA_REGRA_3;
    const logoEscuro = { tipo: 'image/png', versao: 'b' };
    servidor.identidade = { conjunto: 'ocre', logo: { tipo: 'image/png', versao: 'a' }, logoEscuro };
    const tela = await abrir();
    const { u, secao, previa } = tela;
    await u.upload(claro(secao).getByLabelText('Trocar logo'), png('novo.png'));
    await waitFor(() => expect(claro(secao).getByRole('img', { name: 'Logo da loja' }).getAttribute('src')).toMatch(/^data:/));
    await salvar(tela);
    expect(ultima('identidade.salvar')).toEqual({ conjunto: 'ocre', logo: 'envio:1' });
    expect(servidor.identidade.logo!.versao).not.toBe('a');

    await u.click(claro(secao).getByRole('button', { name: 'Remover logo' }));
    expect(within(caixa(previa, 'Modo claro')).getByRole('img', { name: 'Regra 3' })).toBeInTheDocument();
    await salvar(tela);
    expect(ultima('identidade.salvar')).toEqual({ conjunto: 'ocre', logo: null });
    expect(servidor.identidade).toEqual({ conjunto: 'ocre', logoEscuro });
    expect(claro(secao).getByRole('img', { name: 'Regra 3' })).toBeInTheDocument();
    expect(claro(secao).getByLabelText('Enviar logo')).toBeInTheDocument();
  });

  it.each([
    ['Logo para fundo claro', 'logo'],
    ['Logo para fundo escuro', 'logoEscuro'],
  ] as const)('%s: remover o logo novo enquanto ele é gravado fica para o próximo Salvar', async (nome, campo) => {
    const tela = await abrir();
    const { u, secao } = tela;
    await u.upload(grupo(secao, nome).getByLabelText('Enviar logo'), png());
    await grupo(secao, nome).findByRole('button', { name: 'Remover logo' });
    const { espera, soltar } = segurar();
    servidor.antesDeSalvar = espera;
    await u.click(botaoSalvar(secao));
    await u.click(grupo(secao, nome).getByRole('button', { name: 'Remover logo' }));
    soltar();
    await waitFor(() => expect(servidor.identidade[campo]).toBeDefined());
    await waitFor(() => expect(botaoSalvar(secao)).toBeEnabled());
    expect(grupo(secao, nome).queryByRole('button', { name: 'Remover logo' })).toBeNull();
    await salvar(tela);
    expect(ultima('identidade.salvar')).toEqual({ conjunto: 'ocre', [campo]: null });
    expect(servidor.identidade).toEqual({ conjunto: 'ocre' });
  });

  it('remover o logo novo enquanto ele é gravado, e a gravação falha: não sobra nada para salvar', async () => {
    const { u, secao } = await abrir();
    await u.upload(claro(secao).getByLabelText('Enviar logo'), png());
    await claro(secao).findByRole('button', { name: 'Remover logo' });
    const { espera, soltar } = segurar();
    servidor.antesDeSalvar = espera;
    servidor.recusa = { corpo: { erro: 'x' }, status: 500 };
    await u.click(botaoSalvar(secao));
    await u.click(claro(secao).getByRole('button', { name: 'Remover logo' }));
    soltar();
    await within(secao).findByRole('alert');
    expect(botaoSalvar(secao)).toBeDisabled();
  });

  it('desistir de um logo recém-escolhido (sem logo guardado) não deixa nada para salvar', async () => {
    const { u, secao } = await abrir();
    await u.upload(claro(secao).getByLabelText('Enviar logo'), png());
    await u.click(await claro(secao).findByRole('button', { name: 'Remover logo' }));
    expect(botaoSalvar(secao)).toBeDisabled();
  });

  it('o arquivo recusado (tipo ou mais de 500 KB) mostra o motivo no próprio campo e nada é gravado; no limite, passa', async () => {
    const { u, secao } = await abrir(userEvent.setup({ applyAccept: false }));
    for (const campo of [claro, escuro]) {
      await u.upload(campo(secao).getByLabelText('Enviar logo'), svg());
      expect(await campo(secao).findByRole('alert')).toHaveTextContent(MENSAGEM_TIPO_DO_LOGO);
      await u.upload(campo(secao).getByLabelText('Enviar logo'), pdf());
      expect(campo(secao).getByRole('alert')).toHaveTextContent('Envie o logo em JPG, PNG ou WEBP.');
      if (campo === claro) expect(escuro(secao).queryByRole('alert')).toBeNull();
      await u.upload(campo(secao).getByLabelText('Enviar logo'), png('grande.png', TAMANHO_MAXIMO_DO_LOGO + 1));
      await waitFor(() => expect(campo(secao).getByRole('alert')).toHaveTextContent(MENSAGEM_TAMANHO_DO_LOGO));
    }
    expect(botaoSalvar(secao)).toBeDisabled();
    expect(servidor.envios.size).toBe(0);
    expect(gravacoes()).toEqual([]);
    await u.upload(claro(secao).getByLabelText('Enviar logo'), png('no-limite.png', TAMANHO_MAXIMO_DO_LOGO));
    await claro(secao).findByRole('img', { name: 'Logo da loja' });
    expect(claro(secao).queryByRole('alert')).toBeNull();
  });

  it('o envio que falha não grava nada e o logo escolhido continua na tela', async () => {
    servidor.falhaDoEnvio = true;
    const { u, secao } = await abrir();
    await u.upload(claro(secao).getByLabelText('Enviar logo'), png());
    await claro(secao).findByRole('img', { name: 'Logo da loja' });
    await u.click(botaoSalvar(secao));
    expect(await within(secao).findByRole('alert')).toHaveTextContent('Não foi possível salvar.');
    expect(gravacoes()).toEqual([]);
    expect(claro(secao).getByRole('img', { name: 'Logo da loja' })).toBeInTheDocument();
  });

  it('carregado, o logo fica no tamanho equilibrado pelo formato, sem esticar', async () => {
    servidor.identidade = { conjunto: 'ocre', logo: { tipo: 'image/png', versao: 'a' } };
    const { previa } = await abrir();
    const img = within(caixa(previa, 'Modo claro')).getByRole('img', { name: 'Logo da loja' });
    expect(img).toHaveClass('object-contain');
    expect(img.style.height).toBe('22px');
    Object.defineProperty(img, 'naturalWidth', { configurable: true, value: 500 });
    Object.defineProperty(img, 'naturalHeight', { configurable: true, value: 500 });
    fireEvent.load(img);
    expect(Number.parseFloat(img.style.height)).toBeCloseTo(22 * 1.35, 3);
    expect(Number.parseFloat(img.style.width)).toBeCloseTo(22 * 1.35, 3);
  });

  it('o endereço da loja muda (o nome mudou): os logos e o banner, também o que está em edição, passam ao novo', async () => {
    servidor.identidade = { conjunto: 'ocre', logo: { tipo: 'image/png', versao: 'a' }, banner: { modo: 'estatico', passagem: 'automatica', midias: [{ id: 'm1', tipo: 'image/png' }] } };
    const { u, qc, secao } = await abrir();
    await u.click(campoDoBanner(secao).getByRole('radio', { name: 'Carrossel' }));
    expect(miniaturas(secao)[0].querySelector('img')).toHaveAttribute('src', `${LOJA}/api/midia/m1`);
    servidor.endereco = `${API}/nome-novo`;
    await qc.invalidateQueries({ queryKey: ['encomendas', 'entrada'] });
    await waitFor(() => expect(claro(secao).getByRole('img', { name: 'Logo da loja' })).toHaveAttribute('src', `${API}/nome-novo/api/logo-do-buffet?v=a`));
    expect(miniaturas(secao)[0].querySelector('img')).toHaveAttribute('src', `${API}/nome-novo/api/midia/m1`);
  });
});

// ---------- o banner e a frase ----------

describe('o banner e a frase da vitrine', () => {
  it('estático: a foto e a frase só valem ao salvar; tirar a mídia e salvar deixa sem banner e com a frase', async () => {
    const tela = await abrir();
    const { u, secao } = tela;
    expect(campoDoBanner(secao).getByRole('radio', { name: 'Estático' })).toBeChecked();
    expect(campoDoBanner(secao).queryByRole('radio', { name: 'Automática' })).toBeNull();
    expect(campoDoBanner(secao).getByText('Enviar foto')).toBeInTheDocument();
    expect(campoDoBanner(secao).getByText(ORIENTACAO_DA_FOTO_DO_BANNER)).toHaveAttribute('data-orientacao-do-envio');
    expect(campoDoBanner(secao).getByText(ORIENTACAO_DO_VIDEO_DO_BANNER)).toHaveAttribute('data-orientacao-do-envio');
    await u.upload(campoDoBanner(secao).getByLabelText('Adicionar mídia'), png('capa.png'));
    await waitFor(() => expect(miniaturas(secao)).toHaveLength(1));
    // no estático cabe uma: o botão some
    expect(campoDoBanner(secao).queryByText('Adicionar mídia')).toBeNull();
    const frase = within(secao).getByLabelText('Frase da vitrine');
    expect(frase).toHaveAttribute('maxlength', '140');
    await u.type(frase, 'Encomendas de Natal');
    expect(gravacoes()).toEqual([]);
    await salvar(tela);
    expect(ultima('identidade.salvar')).toEqual({
      conjunto: 'ocre',
      banner: { modo: 'estatico', passagem: 'automatica', midias: [{ conteudo: 'envio:1' }] },
      fraseDaVitrine: 'Encomendas de Natal',
    });
    expect(miniaturas(secao)[0].querySelector('img')).toHaveAttribute('src', `${LOJA}/api/midia/${servidor.identidade.banner!.midias[0].id}`);

    await u.click(campoDoBanner(secao).getByRole('button', { name: 'Remover mídia' }));
    await salvar(tela);
    expect(servidor.identidade).toEqual({ conjunto: 'ocre', fraseDaVitrine: 'Encomendas de Natal', banner: { modo: 'estatico', passagem: 'automatica', midias: [] } });
  });

  it('a loja de antes, com a foto de capa: ela é o banner estático e continua guardada ao salvar outra coisa', async () => {
    servidor.identidade = { conjunto: 'ocre', capa: { tipo: 'image/png', versao: 'c' } };
    const tela = await abrir();
    expect(miniaturas(tela.secao)[0].querySelector('img')).toHaveAttribute('src', `${LOJA}/api/capa-do-buffet?v=c`);
    await tela.u.type(within(tela.secao).getByLabelText('Frase da vitrine'), 'Natal');
    await salvar(tela);
    expect(servidor.identidade).toEqual({ conjunto: 'ocre', capa: { tipo: 'image/png', versao: 'c' }, fraseDaVitrine: 'Natal' });
  });

  it('carrossel: até 3, fotos ou vídeos, automática ou manual; a guardada vai pelo id; voltar ao estático fica com a primeira', async () => {
    servidor.identidade = { conjunto: 'ocre', banner: { modo: 'estatico', passagem: 'automatica', midias: [{ id: 'antiga', tipo: 'image/png' }] } };
    const tela = await abrir();
    const { u, secao } = tela;
    await u.click(campoDoBanner(secao).getByRole('radio', { name: 'Carrossel' }));
    expect(campoDoBanner(secao).getByRole('radio', { name: 'Automática' })).toBeChecked();
    expect(campoDoBanner(secao).getByText('Até 3 mídias. Foto ou vídeo.')).toBeInTheDocument();
    await u.click(campoDoBanner(secao).getByRole('radio', { name: 'Manual' }));
    await u.upload(campoDoBanner(secao).getByLabelText('Adicionar mídia'), mp4());
    await waitFor(() => expect(miniaturas(secao)).toHaveLength(2));
    await u.upload(campoDoBanner(secao).getByLabelText('Adicionar mídia'), png('c.png'));
    await waitFor(() => expect(miniaturas(secao)).toHaveLength(3));
    expect(miniaturas(secao)[1].querySelector('video')).not.toBeNull();
    expect(campoDoBanner(secao).queryByText('Adicionar mídia')).toBeNull();
    await salvar(tela);
    const envio = { conteudo: expect.stringMatching(/^envio:/) as string };
    expect((ultima('identidade.salvar') as NovaIdentidadeVisual).banner).toEqual({ modo: 'carrossel', passagem: 'manual', midias: [{ id: 'antiga' }, envio, envio] });
    expect(servidor.identidade.banner!.midias.map((m) => m.tipo)).toEqual(['image/png', 'video/mp4', 'image/png']);
    await u.click(campoDoBanner(secao).getByRole('radio', { name: 'Estático' }));
    expect(miniaturas(secao)).toHaveLength(1);
  });

  it('foto até 1 MB, vídeo até 15 MB, só foto ou vídeo: o motivo aparece e nada é gravado', async () => {
    const { u, secao } = await abrir(userEvent.setup({ applyAccept: false }));
    const campo = campoDoBanner(secao).getByLabelText('Adicionar mídia');
    expect(campo).toHaveAttribute('accept', 'image/jpeg,image/png,image/webp,video/mp4,video/webm');
    await u.upload(campo, svg());
    expect(await campoDoBanner(secao).findByRole('alert')).toHaveTextContent(MENSAGEM_TIPO_DA_MIDIA_DO_BANNER);
    await u.upload(campo, png('grande.png', TAMANHO_MAXIMO_DA_FOTO_DO_BANNER + 1));
    await waitFor(() => expect(campoDoBanner(secao).getByRole('alert')).toHaveTextContent(MENSAGEM_TAMANHO_DA_FOTO_DO_BANNER));
    await u.upload(campo, mp4(TAMANHO_MAXIMO_DO_VIDEO_DO_BANNER + 1));
    await waitFor(() => expect(campoDoBanner(secao).getByRole('alert')).toHaveTextContent(MENSAGEM_TAMANHO_DO_VIDEO_DO_BANNER));
    expect(botaoSalvar(secao)).toBeDisabled();
    expect(gravacoes()).toEqual([]);
    // 600 KB passa (o logo, não)
    await u.upload(campo, png('media.png', 600 * 1024));
    await waitFor(() => expect(miniaturas(secao)).toHaveLength(1));
    expect(campoDoBanner(secao).queryByRole('alert')).toBeNull();
  });

  it('a foto grande é reduzida antes de conferir o 1 MB; o vídeo não passa pela redução', async () => {
    const conteudo = `data:image/webp;base64,${'A'.repeat(40)}`;
    reducao.outra = async () => ({ tipo: 'image/webp', conteudo, tamanho: 300 * 1024 });
    const { u, secao } = await abrir();
    const grande = png('celular.png', 3 * 1024 * 1024);
    await u.click(campoDoBanner(secao).getByRole('radio', { name: 'Carrossel' }));
    await u.upload(campoDoBanner(secao).getByLabelText('Adicionar mídia'), grande);
    await waitFor(() => expect(miniaturas(secao)[0]?.querySelector('img')).toHaveAttribute('src', conteudo));
    expect(reducao.chamadas).toEqual([grande]);
    reducao.outra = async () => ({ tipo: 'image/webp', conteudo, tamanho: TAMANHO_MAXIMO_DA_FOTO_DO_BANNER + 1 });
    await u.upload(campoDoBanner(secao).getByLabelText('Adicionar mídia'), png());
    expect(await campoDoBanner(secao).findByRole('alert')).toHaveTextContent('1 MB');
    await u.upload(campoDoBanner(secao).getByLabelText('Adicionar mídia'), mp4());
    await waitFor(() => expect(miniaturas(secao)).toHaveLength(2));
    expect(reducao.chamadas).toHaveLength(2);
  });

  it('mudar a passagem enquanto a foto é preparada: as duas mudanças ficam', async () => {
    let entregar: (foto: FotoPronta) => void = () => undefined;
    reducao.outra = () => new Promise<FotoPronta>((r) => (entregar = r));
    const { u, secao } = await abrir();
    await u.click(campoDoBanner(secao).getByRole('radio', { name: 'Carrossel' }));
    await u.upload(campoDoBanner(secao).getByLabelText('Adicionar mídia'), png());
    await u.click(campoDoBanner(secao).getByRole('radio', { name: 'Manual' }));
    entregar({ tipo: 'image/webp', conteudo: 'data:image/webp;base64,AAAA', tamanho: 4 });
    await waitFor(() => expect(miniaturas(secao)).toHaveLength(1));
    expect(campoDoBanner(secao).getByRole('radio', { name: 'Manual' })).toBeChecked();
  });

  it('salvar enquanto outra foto é preparada: ela entra no banner que acabou de ser gravado', async () => {
    const tela = await abrir();
    const { u, secao } = tela;
    await u.click(campoDoBanner(secao).getByRole('radio', { name: 'Carrossel' }));
    await u.upload(campoDoBanner(secao).getByLabelText('Adicionar mídia'), png('a.png'));
    await waitFor(() => expect(miniaturas(secao)).toHaveLength(1));
    let entregar: (foto: FotoPronta) => void = () => undefined;
    reducao.outra = () => new Promise<FotoPronta>((r) => (entregar = r));
    await u.upload(campoDoBanner(secao).getByLabelText('Adicionar mídia'), png('b.png'));
    await salvar(tela);
    const idDaPrimeira = servidor.identidade.banner!.midias[0].id;
    entregar({ tipo: 'image/webp', conteudo: 'data:image/webp;base64,AAAA', tamanho: 4 });
    await waitFor(() => expect(miniaturas(secao)).toHaveLength(2));
    expect(campoDoBanner(secao).getByRole('radio', { name: 'Carrossel' })).toBeChecked();
    await salvar(tela);
    expect(servidor.identidade.banner).toMatchObject({ modo: 'carrossel', midias: [{ id: idDaPrimeira, tipo: 'image/png' }, { tipo: 'image/webp' }] });
  });
});

// ---------- Produtos na loja ----------

describe('Produtos na loja', () => {
  const abrirProdutos = async () => {
    const tela = await abrir();
    const produtos = screen.getByRole('region', { name: 'Produtos na loja' });
    return { ...tela, produtos, salvarProdutos: await within(produtos).findByRole('button', { name: 'Salvar produtos na loja' }) };
  };
  const opcao = (secao: HTMLElement, rotulo: string, nome: string | RegExp) => within(within(secao).getByRole('radiogroup', { name: rotulo })).getByRole('radio', { name: nome });

  it('as lojas de antes: lista nos dois e "Com Ver todas"; salvar grava só a parte dela e o resto fica', async () => {
    const { u, produtos, salvarProdutos } = await abrirProdutos();
    await waitFor(() => expect(salvarProdutos).toBeEnabled());
    expect(opcao(produtos, 'No computador', 'Lista')).toBeChecked();
    expect(opcao(produtos, 'No celular', 'Lista')).toBeChecked();
    expect(opcao(produtos, 'Como mostrar os produtos', /Com “Ver todas”/)).toBeChecked();
    await u.click(opcao(produtos, 'No celular', 'Cartões'));
    await u.click(opcao(produtos, 'Como mostrar os produtos', /Cardápio completo/));
    // outra parte acabou de ser gravada por outra pessoa
    servidor.configuracao = { ...servidor.configuracao, chavePix: 'nova' };
    await u.click(salvarProdutos);
    expect(await within(produtos).findByText('Salvo')).toBeInTheDocument();
    expect(servidor.configuracao).toEqual({
      chavePix: 'nova',
      whatsapp: '119',
      campoNovo: { x: 1 },
      modoDaVitrine: { computador: 'lista', celular: 'cartoes' },
      comoMostrarTodas: 'cardapio-completo',
    });
  });

  it('antes de a configuração chegar, o Salvar fica desligado; depois mostra o guardado, e uma releitura não troca o escolhido', async () => {
    servidor.configuracao = { ...servidor.configuracao, modoDaVitrine: { computador: 'cartoes', celular: 'lista' }, comoMostrarTodas: 'cardapio-completo' };
    let liberar: () => void = () => undefined;
    servidor.antesDeLerAConfiguracao = new Promise((r) => (liberar = r));
    const { u, qc, produtos, salvarProdutos } = await abrirProdutos();
    expect(salvarProdutos).toBeDisabled();
    liberar();
    await waitFor(() => expect(opcao(produtos, 'No computador', 'Cartões')).toBeChecked());
    expect(salvarProdutos).toBeEnabled();
    expect(opcao(produtos, 'Como mostrar os produtos', /Cardápio completo/)).toBeChecked();
    await u.click(opcao(produtos, 'No celular', 'Cartões'));
    servidor.configuracao = { ...servidor.configuracao, chavePix: 'outra' };
    await qc.invalidateQueries({ queryKey: ['encomendas', 'configuracao'] });
    expect(opcao(produtos, 'No celular', 'Cartões')).toBeChecked();
  });

  it('o cartão escolhido tem um contorno fino, e o foco do teclado aparece por fora dele', async () => {
    const { produtos } = await abrirProdutos();
    for (const cartao of [opcao(produtos, 'No celular', 'Lista'), opcao(produtos, 'Como mostrar os produtos', /Com “Ver todas”/)].map((r) => r.closest('label')!)) {
      expect(cartao).toHaveClass('border-primary', 'ring-1', 'ring-primary');
      expect(cartao).toHaveClass('has-[:focus-visible]:outline-2', 'has-[:focus-visible]:outline-offset-2', 'has-[:focus-visible]:outline-foreground');
      expect(cartao.className).not.toMatch(/ring-\[3px\]|focus-within:/);
    }
  });

  it('a falha ao salvar aparece no cartão', async () => {
    const { u, produtos, salvarProdutos } = await abrirProdutos();
    servidor.recusa = { corpo: { erro: 'x', acesso: true }, status: 400 };
    await waitFor(() => expect(salvarProdutos).toBeEnabled());
    await u.click(salvarProdutos);
    expect(await within(produtos).findByRole('alert')).toHaveTextContent('Não foi possível salvar.');
  });
});

// ---------- outra conta na mesma aba ----------

describe('a conta troca na mesma aba enquanto uma gravação está no meio', () => {
  async function abrirNoLayout() {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 60_000 } } });
    const arvore = () => (
      <QueryClientProvider client={qc}>
        <MemoryRouter>
          <Routes>
            <Route element={<LayoutDasEncomendas />}>
              <Route path="*" element={<IdentidadeVisualDaLoja />} />
            </Route>
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );
    const { rerender } = render(arvore());
    const pronta = async () => {
      const secao = await screen.findByRole('region', { name: 'Identidade visual' });
      await within(secao).findByRole('button', { name: 'Salvar identidade visual' });
      return secao;
    };
    const secao = await pronta();
    const trocarDeConta = async () => {
      sessao.conta = 'u2';
      rerender(arvore());
      await waitFor(() => expect(secao).not.toBeInTheDocument());
      return pronta();
    };
    return { u: userEvent.setup(), qc, secao, trocarDeConta };
  }
  const guardadoNaAba = (qc: QueryClient) => qc.getQueryData(['encomendas', 'identidade']);
  const PROPRIOS = [{ id: 'c1', nome: 'Rosa', cor: '#b03060' }];

  it('o arquivo ainda estava sendo enviado: nada é gravado com a sessão da outra conta', async () => {
    const { u, secao, trocarDeConta } = await abrirNoLayout();
    await u.upload(claro(secao).getByLabelText('Enviar logo'), png());
    await claro(secao).findByRole('button', { name: 'Remover logo' });
    const { espera, soltar } = segurar();
    servidor.antesDeReceberOArquivo = espera;
    await u.click(botaoSalvar(secao));
    await waitFor(() => expect(servidor.envios.size).toBe(1));
    await trocarDeConta();
    soltar();
    await new Promise((r) => setTimeout(r, 50));
    expect(gravacoes()).toEqual([]);
  });

  it.each([
    [
      'identidade.salvar',
      async (u: Aberta['u'], secao: HTMLElement) => {
        await u.click(within(secao).getByRole('radio', { name: 'Vinho' }));
        await u.click(botaoSalvar(secao));
      },
    ],
    [
      'identidade.salvarConjunto',
      async (u: Aberta['u'], secao: HTMLElement) => {
        await u.click(within(secao).getByRole('button', { name: 'Novo conjunto de cores' }));
        await u.type(within(secao).getByLabelText('Nome do conjunto'), 'Mar');
        await u.click(within(secao).getByRole('button', { name: 'Salvar conjunto' }));
      },
    ],
    [
      'identidade.removerConjunto',
      async (u: Aberta['u'], secao: HTMLElement) => {
        await u.click(within(secao).getByRole('button', { name: 'Excluir o conjunto Rosa' }));
        await u.click(within(secao).getByRole('button', { name: 'Excluir' }));
      },
    ],
  ] as const)('%s: a resposta atrasada não entra no que a outra conta vê', async (metodo, gravar) => {
    servidor.identidade = { conjunto: 'ocre', proprios: PROPRIOS };
    const { u, qc, secao, trocarDeConta } = await abrirNoLayout();
    const { espera, soltar } = segurar();
    servidor.antesDeSalvar = espera;
    await gravar(u, secao);
    await waitFor(() => expect(gravacoes().map((g) => g.metodo)).toEqual([metodo]));
    await trocarDeConta();
    const daOutra = guardadoNaAba(qc);
    expect(daOutra).toEqual({ conjunto: 'ocre', proprios: PROPRIOS });
    soltar();
    await waitFor(() => expect(servidor.identidade).not.toEqual(daOutra));
    await new Promise((r) => setTimeout(r, 50));
    expect(guardadoNaAba(qc)).toBe(daOutra);
  });
});

// ---------- a leitura ----------

describe('a leitura', () => {
  it('vê tudo e não muda nada: campos travados, sem enviar, remover, criar, editar, excluir nem salvar', async () => {
    servidor.papel = 'leitura';
    servidor.identidade = {
      conjunto: 'c1',
      proprios: [{ id: 'c1', nome: 'Rosa', cor: '#b03060' }],
      logo: { tipo: 'image/png', versao: 'a' },
      banner: { modo: 'carrossel', passagem: 'manual', midias: [{ id: 'm1', tipo: 'image/png' }] },
      fraseDaVitrine: 'Natal',
    };
    const { secao, previa } = await abrir();
    expect(within(secao).getByRole('radio', { name: 'Rosa' })).toBeChecked();
    expect(claro(secao).getByRole('img', { name: 'Logo da loja' })).toBeInTheDocument();
    expect(miniaturas(secao)).toHaveLength(1);
    expect(within(secao).getByLabelText('Frase da vitrine')).toHaveValue('Natal');
    expect(cor(caixa(previa, 'Modo claro'), '--destaque')).toBe(derivarCores('#b03060').claro.destaque);

    for (const campo of [...screen.getAllByRole('radio'), within(secao).getByLabelText('Frase da vitrine')]) expect(campo).toBeDisabled();
    expect(document.querySelectorAll('input[type="file"]')).toHaveLength(0);
    for (const nome of [/salvar/i, /remover/i, /excluir/i, /editar/i, /novo conjunto/i]) expect(screen.queryByRole('button', { name: nome })).toBeNull();
    expect(screen.queryByText(/Enviar logo|Trocar logo|Enviar foto|Adicionar mídia/)).toBeNull();
    expect(gravacoes()).toEqual([]);
  });

  it('sem logo e sem banner: o nome da loja escrito, sem "Importar logo" nem "Enviar foto"', async () => {
    servidor.papel = 'leitura';
    const { secao, previa } = await abrir();
    expect(await claro(secao).findByText('Festa Boa')).toBeInTheDocument();
    expect(within(caixa(previa, 'Modo escuro')).getByText('Festa Boa')).toBeInTheDocument();
    expect(screen.queryByText('Importar logo')).toBeNull();
    expect(screen.queryByText('Enviar foto')).toBeNull();
  });
});

// ---------- as contas das imagens (os testes de aparar-logo, medidas-do-logo e comprimir-imagem da origem) ----------

describe('aparar as margens vazias do logo', () => {
  /** Uma imagem RGBA de `l`×`a` com fundo `fundo` e um retângulo `tinta` de (x0,y0) a (x1,y1), inclusive. */
  function imagem(l: number, a: number, fundo: number[], tinta: number[], [x0, y0, x1, y1]: number[]) {
    const dados = new Uint8ClampedArray(l * a * 4);
    for (let y = 0; y < a; y++) for (let x = 0; x < l; x++) dados.set(x >= x0 && x <= x1 && y >= y0 && y <= y1 ? tinta : fundo, (y * l + x) * 4);
    return dados;
  }
  const TRANSPARENTE = [0, 0, 0, 0];
  const BRANCO = [255, 255, 255, 255];
  const PRETO = [20, 20, 20, 255];

  it('corta o transparente ou o branco em volta, com uma folga; o logo branco em fundo transparente fica inteiro', () => {
    expect(limitesDoConteudo(imagem(100, 100, TRANSPARENTE, PRETO, [30, 40, 69, 59]), 100, 100)).toEqual({ x: 28, y: 38, largura: 44, altura: 24 });
    expect(limitesDoConteudo(imagem(100, 100, TRANSPARENTE, BRANCO, [10, 10, 89, 89]), 100, 100)).toEqual({ x: 8, y: 8, largura: 84, altura: 84 });
    expect(limitesDoConteudo(imagem(200, 100, [250, 250, 250, 255], PRETO, [50, 20, 149, 79]), 200, 100)).toEqual({ x: 46, y: 16, largura: 108, altura: 68 });
  });

  it('fundo colorido, imagem toda vazia ou sem margem: nada a cortar', () => {
    expect(limitesDoConteudo(imagem(100, 100, [200, 30, 30, 255], PRETO, [30, 30, 69, 69]), 100, 100)).toBeNull();
    expect(limitesDoConteudo(imagem(10, 10, TRANSPARENTE, TRANSPARENTE, [0, 0, 0, 0]), 10, 10)).toBeNull();
    expect(limitesDoConteudo(imagem(10, 10, PRETO, PRETO, [0, 0, 9, 9]), 10, 10)).toBeNull();
  });

  it('o lado maior fica em até 1200 px, sem aumentar', () => {
    expect(LADO_MAXIMO_DO_LOGO).toBe(1200);
    expect(medidasDoLogoAparado(2400, 600)).toEqual({ largura: 1200, altura: 300 });
    expect(medidasDoLogoAparado(300, 200)).toEqual({ largura: 300, altura: 200 });
  });
});

describe('as medidas das imagens', () => {
  it('o logo: o largo 1,1 vez a altura do lugar, o quadrado 1,35, o alto 1,75; sem distorcer e até 7 alturas de largura', () => {
    const largo = medidasDoLogo(900, 220, 24)!;
    expect(largo.altura).toBeCloseTo(24 * 1.1, 5);
    expect(largo.largura / largo.altura).toBeCloseTo(900 / 220, 5);
    expect(medidasDoLogo(500, 500, 24)!.altura).toBeCloseTo(24 * 1.35, 5);
    expect(medidasDoLogo(300, 900, 24)!.altura).toBeCloseTo(24 * ALTURA_DO_ALTO, 5);
    const fatores = [4, 3, 2, 1.5, 1, 0.75, 0.5, 0.3].map(fatorDaAltura);
    for (let i = 1; i < fatores.length; i++) expect(fatores[i]).toBeGreaterThanOrEqual(fatores[i - 1]);
    const muitoLargo = medidasDoLogo(3000, 200, 24)!;
    expect(muitoLargo.largura).toBeCloseTo(LARGURA_MAXIMA_DO_LOGO * 24, 5);
    expect(muitoLargo.altura).toBeCloseTo(muitoLargo.largura / 15, 5);
    expect(medidasDoLogo(0, 0, 24)).toBeUndefined();
  });

  it('a foto do banner: no máximo 2400 px de largura, mantendo a proporção; a menor fica como está', () => {
    expect(LARGURA_MAXIMA_DA_FOTO_DO_BANNER).toBe(2400);
    expect(medidasPelaLargura(4000, 3000, 2400)).toEqual({ largura: 2400, altura: 1800 });
    expect(medidasPelaLargura(3024, 4032, 2400)).toEqual({ largura: 2400, altura: 3200 });
    expect(medidasPelaLargura(1600, 400, 2400)).toEqual({ largura: 1600, altura: 400 });
  });
});
