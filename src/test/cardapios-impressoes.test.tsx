// Cardápios (parte 3, Task 2): as duas impressões (cardápio em PDF e resumo da proposta) saem fora da moldura do app, não
// deixam regra de impressão para trás e, para o admin vendo um buffet, imprimem o cardápio daquele buffet.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ROTA_DE_IMPRESSAO } from '@/lib/rota-de-impressao';

vi.setConfig({ testTimeout: 20_000 });

const estado = vi.hoisted(() => ({
  pedidos: [] as { dono: unknown; caminho: string }[],
  /** Ligado só no teste do admin: o catálogo e os repositórios são de mentira (nos outros, o catálogo gravado é o de verdade). */
  mentira: false as boolean,
}));
/** A chave em que o seletor do admin guarda o buffet escolhido (CrmEscopoContext). */
const CHAVE_DO_SELETOR = 'r3.crmEscopo';

// O escopo do admin é o de verdade (o CrmEscopoProvider lê a escolha do localStorage); só as entradas dele são falsas.
vi.mock('@/hooks/use-is-admin', () => ({ useIsAdmin: () => ({ isAdmin: true, loading: false }) }));
vi.mock('@/hooks/use-crm-empresa', () => ({ useCrm: () => ({ empresaId: 'crm-do-admin', podeEditar: true }) }));
vi.mock('@/lib/crm-store', () => ({
  listarBuffets: async () => [{ empresa_id: 'buffet-b', nome: 'Buffet B', email: null, avatar_url: null, dono_user_id: 'usuario-b' }],
  listarPessoasDoBuffet: async () => [],
}));
vi.mock('@/hooks/use-produtos', () => ({
  useProdutosEscopo: () => ({ isAdmin: true, empresaId: null, podeEditar: true, pronto: true, carregando: false, erro: null }),
}));
vi.mock('@/components/crm/BuffetPicker', () => ({ default: () => null }));
vi.mock('@/cardapios/nucleo/validar-catalogo', async (importarOriginal) => {
  const original = await importarOriginal<typeof import('@/cardapios/nucleo/validar-catalogo')>();
  return {
    ...original,
    get PARTES_DO_CATALOGO() {
      return estado.mentira ? [] : original.PARTES_DO_CATALOGO;
    },
    validarCatalogo: (dados: unknown) => (estado.mentira ? {} : original.validarCatalogo(dados as never)),
  };
});
// Os repositórios de um dono levam o dono na própria mão; o app de mentira anota quem pediu o quê.
vi.mock('@/cardapios/dados/repositorios-supabase', () => ({
  repositoriosNoSupabase: (dono: unknown) => ({ dono }),
  resolverUrlsDasFotos: async () => new Map(),
}));
vi.mock('@/cardapios/servidor/app', async (importarOriginal) => {
  const original = await importarOriginal<typeof import('@/cardapios/servidor/app')>();
  return {
    ...original,
    criarApp: (...argumentos: Parameters<typeof original.criarApp>) => {
      if (!estado.mentira) return original.criarApp(...argumentos);
      const { dono } = argumentos[0] as unknown as { dono: unknown };
      return {
        request: async (caminho: string) => {
          estado.pedidos.push({ dono, caminho });
          return new Response(JSON.stringify({ erro: 'não encontrado' }), { status: 404, headers: { 'Content-Type': 'application/json' } });
        },
      } as unknown as ReturnType<typeof original.criarApp>;
    },
  };
});

const { default: ImpressaoDoCardapioPage } = await import('@/pages/cardapios/ImpressaoDoCardapioPage');
const { default: ResumoDaPropostaPage } = await import('@/pages/cardapios/ResumoDaPropostaPage');

/** Os textos de todos os <style> do documento (o de uma tela pode cair no head ou no corpo). */
const estilosDoDocumento = () => [...document.querySelectorAll('style')].map((estilo) => estilo.textContent ?? '').join('\n');
const clienteDeTeste = () => new QueryClient({ defaultOptions: { queries: { retry: false } } });

beforeEach(() => {
  estado.pedidos.length = 0;
  estado.mentira = false;
  localStorage.clear();
  vi.stubGlobal('print', vi.fn());
});

describe('impressões dos Cardápios', () => {
  it('ROTA_DE_IMPRESSAO tira o menu das duas impressões, e só delas', () => {
    expect(ROTA_DE_IMPRESSAO.test('/cardapios/abc/imprimir')).toBe(true);
    expect(ROTA_DE_IMPRESSAO.test('/cardapios/propostas/abc/resumo')).toBe(true);
    expect(ROTA_DE_IMPRESSAO.test('/cardapios/abc')).toBe(false);
    expect(ROTA_DE_IMPRESSAO.test('/cardapios/propostas/abc')).toBe(false);
    expect(ROTA_DE_IMPRESSAO.test('/cardapios/abc/imprimir/outra')).toBe(false);
  });

  it('nenhuma regra de impressão sobra: o @page vive só enquanto a tela está montada e nenhum CSS dos Cardápios tem @page ou @media print solto', async () => {
    const { RotaDoResumoImpresso } = await import('@/cardapios/telas/proposta-cliente/resumo-impresso');
    const { RotaDeImpressao } = await import('@/cardapios/telas/proposta/impressao');
    const { prepararApi } = await import('@/cardapios/telas/testes-apoio/telas-apoio');
    const { cardapioDeTeste, ALMOCO_TIPO_2 } = await import('@/cardapios/testes/catalogo-gravado');
    const { BUFFET_PADRAO } = await import('@/cardapios/nucleo/buffet');
    const { copiarParaCliente } = await import('@/cardapios/nucleo/copia-para-cliente');
    const base = cardapioDeTeste([...ALMOCO_TIPO_2, { tipo: 'escolherTemplate', templateId: 'modelo-01', buffet: BUFFET_PADRAO }], { id: 'c1' });
    prepararApi([base, copiarParaCliente(base, { id: 'p1', agora: '2026-09-20T15:00:00.000Z' })]);

    const telas = [
      { endereco: '/cardapios/c1/imprimir', padrao: '/cardapios/:id/imprimir', tela: <RotaDeImpressao /> },
      { endereco: '/cardapios/propostas/p1/resumo', padrao: '/cardapios/propostas/:id/resumo', tela: <RotaDoResumoImpresso /> },
    ];
    for (const { endereco, padrao, tela } of telas) {
      const { unmount } = render(
        <QueryClientProvider client={clienteDeTeste()}>
          <MemoryRouter initialEntries={[endereco]}>
            <Routes>
              <Route path={padrao} element={tela} />
            </Routes>
          </MemoryRouter>
        </QueryClientProvider>,
      );
      // Com a tela aberta, o @page dela está no documento
      await waitFor(() => expect(estilosDoDocumento()).toContain('@page'), { timeout: 10_000 });
      unmount();
      // Desmontada, não sobra @page nem o fundo branco do papel
      expect(estilosDoDocumento()).not.toContain('@page');
      expect(estilosDoDocumento()).not.toContain('@media print');
    }

    // Nenhuma folha carregada tem @page
    for (const folha of [...document.styleSheets]) {
      for (const regra of [...folha.cssRules]) expect(regra.cssText.startsWith('@page')).toBe(false);
    }
    // E nos arquivos CSS dos Cardápios (o vitest não aplica o CSS): sem @page, e o @media print só toca classes da própria tela
    const css: string[] = [];
    const procurar = (pasta: string) => {
      for (const nome of readdirSync(pasta)) {
        const caminho = join(pasta, nome);
        if (statSync(caminho).isDirectory()) procurar(caminho);
        else if (nome.endsWith('.css')) css.push(caminho);
      }
    };
    procurar(join(process.cwd(), 'src', 'cardapios'));
    expect(css.length).toBeGreaterThan(0);
    for (const arquivo of css) {
      const texto = readFileSync(arquivo, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
      expect(texto, arquivo).not.toContain('@page');
      for (const bloco of texto.matchAll(/@media print\s*\{([\s\S]*?)\n\}/g)) {
        const seletores = [...bloco[1].matchAll(/(?:^|\})\s*([^{}]+)\{/g)].map((m) => m[1].trim());
        expect(seletores.length, arquivo).toBeGreaterThan(0);
        for (const seletor of seletores) expect(seletor, arquivo).toMatch(/^\./);
      }
    }
  });

  it.each([
    ['o cardápio em PDF', '/cardapios/abc/imprimir', '/cardapios/:id/imprimir', ImpressaoDoCardapioPage],
    ['o resumo da proposta', '/cardapios/propostas/abc/resumo', '/cardapios/propostas/:id/resumo', ResumoDaPropostaPage],
  ])('o admin com o buffet B no seletor: %s pede o cardápio pelos repositórios de B, e não pelos da Regra 3', async (_nome, endereco, padrao, Pagina) => {
    estado.mentira = true;
    localStorage.setItem(CHAVE_DO_SELETOR, 'buffet-b');
    render(
      <QueryClientProvider client={clienteDeTeste()}>
        <MemoryRouter initialEntries={[endereco]}>
          <Routes>
            <Route path={padrao} element={<Pagina />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
    // O cardápio não existe no app de mentira (404): a tela mostra o aviso e o botão de volta, sem menu nem moldura
    await screen.findByRole('link', { name: /^Voltar ao / }, { timeout: 15_000 });
    const doCardapio = estado.pedidos.filter((p) => p.caminho === '/api/cardapios/abc');
    expect(doCardapio.length).toBeGreaterThan(0);
    expect(doCardapio.every((p) => p.dono === 'buffet-b')).toBe(true);
    expect(estado.pedidos.some((p) => p.dono === null)).toBe(false);
  });
});
