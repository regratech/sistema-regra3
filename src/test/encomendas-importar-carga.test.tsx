// A biblioteca `exceljs` é grande: só pode ser carregada (import dinâmico) quando a pessoa escolhe um .xlsx ou baixa o modelo,
// nunca ao abrir a página nem a janela da importação. O módulo é trocado por um que conta as cargas e devolve o verdadeiro.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

vi.setConfig({ testTimeout: 20_000 });

const carga = vi.hoisted(() => ({ exceljs: 0 }));
vi.mock('exceljs', async (importarOriginal) => {
  carga.exceljs++;
  return importarOriginal();
});
vi.mock('@/integrations/supabase/client', () => ({
  supabase: { auth: { getSession: async () => ({ data: { session: { access_token: 'token-da-sessao' } } }) } },
  cal: () => ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }) }) }),
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1', user_metadata: {} } }) }));
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

const json = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status });
// as listas que a janela lê (a forma real do repositório): tudo vazio, e as categorias do buffet
const fetchFalso = vi.fn(async (url: string, init?: RequestInit) => {
  const caminho = new URL(url).pathname;
  if (caminho === '/api/regramais/entrada') return json({ loja: { id: 'l1', nome: 'Festa Salva', endereco: 'menu.festasalva.com.br/festa-salva' }, papel: 'adm', plataforma: false });
  if (caminho === '/api/repositorio') {
    const { grupo, metodo } = JSON.parse(String(init?.body));
    if (`${grupo}.${metodo}` === 'precos.obter') return json({ resultado: {}, versao: 1 });
    return json({ resultado: grupo === 'categorias' ? ['Sobremesas'] : [], versao: 1 });
  }
  return json({ erro: 'Não encontrado.' }, 404);
});

beforeEach(() => {
  carga.exceljs = 0;
  vi.stubGlobal('fetch', fetchFalso);
  URL.createObjectURL = vi.fn(() => 'blob:modelo');
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function montar(Botao: typeof import('@/encomendas/telas/importar/botao-importar-planilha').BotaoImportarPlanilha, tipos: ('insumos' | 'produtos')[]) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <Botao tipos={tipos} />
    </QueryClientProvider>,
  );
}

describe('Importar planilha: o exceljs só carrega na hora', () => {
  it('não carrega ao abrir a janela nem ao ler um .csv ou recusar outro arquivo; carrega ao escolher um .xlsx', async () => {
    const { BotaoImportarPlanilha } = await import('@/encomendas/telas/importar/botao-importar-planilha');
    montar(BotaoImportarPlanilha, ['produtos']);
    expect(carga.exceljs).toBe(0);
    fireEvent.click(screen.getByRole('button', { name: 'Importar planilha' }));
    const janela = within(await screen.findByRole('dialog', { name: 'Importar planilha' }, { timeout: 10_000 }));
    expect(carga.exceljs).toBe(0);

    // um .csv é lido sem a biblioteca
    fireEvent.change(janela.getByLabelText('Arquivo da planilha'), { target: { files: [new File(['Nome*;Categoria*\nSuco;Sobremesas\n'], 'produtos.csv')] } });
    await janela.findByRole('region', { name: 'Prévia' });
    expect(carga.exceljs).toBe(0);

    // um arquivo de outro tipo é recusado sem a biblioteca
    fireEvent.change(janela.getByLabelText('Arquivo da planilha'), { target: { files: [new File(['x'], 'planilha.txt')] } });
    await janela.findByText("Não foi possível ler o arquivo.", {}, { timeout: 10_000 });
    expect(carga.exceljs).toBe(0);

    // um .xlsx pede a biblioteca
    fireEvent.change(janela.getByLabelText('Arquivo da planilha'), { target: { files: [new File(['x'], 'planilha.xlsx')] } });
    await waitFor(() => expect(carga.exceljs).toBe(1), { timeout: 10_000 });
    await janela.findByText("Não foi possível ler o arquivo.", {}, { timeout: 10_000 });
  });
});
