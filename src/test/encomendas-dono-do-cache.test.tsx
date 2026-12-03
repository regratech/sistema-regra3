// A mesma aba com outra conta ou outra loja: nada do que foi lido das Encomendas para uma aparece para a outra, nas telas
// (o LayoutDasEncomendas) nem no sino do cabeçalho. O nome ou o link novo da mesma loja não apaga nada.
import { useEffect, useRef, useState } from 'react';
import { beforeEach, afterEach, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useEsquecerAsEncomendasAoSair } from '@/encomendas/dados/dono-do-cache';
import { useMarcasDeLido } from '@/encomendas/dados/caixa-de-entrada';
import { chavesDasEncomendas } from '@/encomendas/dados/repositorio';
import LayoutDasEncomendas from '@/encomendas/telas/LayoutDasEncomendas';
import SinoDaCaixa from '@/encomendas/telas/caixa/sino-da-caixa';
import { useConfiguracao } from '@/encomendas/telas/pedido/dados';

vi.setConfig({ testTimeout: 20_000 });

const estado = vi.hoisted(() => ({ conta: 'a' as string | undefined }));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: { auth: { getSession: async () => ({ data: { session: estado.conta ? { access_token: estado.conta, user: { id: estado.conta } } : null } }) } },
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: estado.conta ? { id: estado.conta } : null }) }));

const json = (corpo: unknown) => new Response(JSON.stringify(corpo), { status: 200 });
/** A loja de cada conta, e o que cada loja guarda. */
let lojas: Record<string, { id: string; endereco: string }>;
const pix: Record<string, string> = { la: 'pix da A', lb: 'pix da B' };
const naoLidas: Record<string, number> = { la: 7, lb: 2 };
/** Tudo o que apareceu na tela, em qualquer render. */
let vistos: string[];
let segurarConfiguracao: Promise<void> | undefined;

beforeEach(() => {
  estado.conta = 'a';
  lojas = { a: { id: 'la', endereco: 'https://x.test/loja-a' }, b: { id: 'lb', endereco: 'https://x.test/loja-b' } };
  vistos = [];
  segurarConfiguracao = undefined;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: { headers: Record<string, string> }) => {
      const loja = lojas[init.headers.Authorization.replace('Bearer ', '')];
      if (url.endsWith('/api/versao')) return json({ versao: 1 });
      if (url.endsWith('/api/regramais/entrada')) return json({ loja: { ...loja, nome: loja.id }, papel: 'adm', plataforma: false });
      if (url.endsWith('/api/caixa-de-entrada/lidas')) return json({});
      if (url.endsWith('/api/caixa-de-entrada'))
        return json({ festaSalva: Array.from({ length: naoLidas[loja.id] }, (_, i) => ({ id: `${loja.id}-${i}`, lida: false })), meuBuffet: [], naoLidas: naoLidas[loja.id] });
      await segurarConfiguracao;
      return json({ resultado: { chavePix: pix[loja.id], whatsapp: '' }, vazio: false });
    }),
  );
});
afterEach(() => vi.unstubAllGlobals());

/** Um cartão como os das Configurações: o campo vem do guardado uma vez só. */
function Pagamento() {
  const atual = useConfiguracao();
  const [chave, setChave] = useState('');
  const carregado = useRef(false);
  const { marcarNaTela } = useMarcasDeLido();
  useEffect(() => {
    if (!atual.data || carregado.current) return;
    carregado.current = true;
    setChave(atual.data.chavePix);
  }, [atual.data]);
  vistos.push(chave, atual.data?.chavePix ?? '');
  return (
    <>
      <input aria-label="Chave PIX" value={chave} onChange={(e) => setChave(e.target.value)} />
      <button type="button" onClick={() => marcarNaTela('la-0')}>
        Abrir aviso
      </button>
    </>
  );
}
function App({ layout = true }: { layout?: boolean }) {
  useEsquecerAsEncomendasAoSair();
  if (!estado.conta) return <p>Entrar</p>;
  return (
    <>
      <SinoDaCaixa />
      {layout && (
        <Routes>
          <Route element={<LayoutDasEncomendas />}>
            <Route path="*" element={<Pagamento />} />
          </Route>
        </Routes>
      )}
    </>
  );
}
function montar() {
  // como no app: o que foi lido vale 1 minuto sem pedir de novo
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 60_000 } } });
  const arvore = (layout?: boolean) => (
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <App layout={layout} />
      </MemoryRouter>
    </QueryClientProvider>
  );
  const { rerender } = render(arvore());
  const entrar = (conta: string | undefined) => {
    estado.conta = conta;
    rerender(arvore());
  };
  return { qc, entrar, desenhar: (layout: boolean) => rerender(arvore(layout)) };
}
const campoCom = (valor: string) => waitFor(() => expect(screen.getByLabelText('Chave PIX')).toHaveValue(valor));
const sinoCom = (n: number) => screen.findByRole('link', { name: `Caixa de entrada, ${n} não lidas` });

it('sai a conta A e entra a B na mesma aba: o cartão e o sino só mostram o que é da B', async () => {
  const { qc, entrar } = montar();
  await campoCom('pix da A');
  await sinoCom(7);
  qc.setQueryData(['encomendas', 'admin', 'donos'], ['fica']);
  entrar(undefined);
  expect(screen.getByText('Entrar')).toBeInTheDocument();
  expect(qc.getQueryCache().findAll({ queryKey: ['encomendas'] }).map((q) => q.queryKey)).toEqual([['encomendas', 'admin', 'donos']]);
  vistos = [];
  entrar('b');
  await campoCom('pix da B');
  await sinoCom(2);
  expect(vistos).not.toContain('pix da A');
});

it('a conta troca sem passar pela saída: também nada da A', async () => {
  const { entrar } = montar();
  await campoCom('pix da A');
  vistos = [];
  entrar('b');
  expect(screen.queryByLabelText('Chave PIX')).toBeNull();
  expect(screen.queryByRole('link')).toBeNull();
  await campoCom('pix da B');
  await sinoCom(2);
  expect(vistos).not.toContain('pix da A');
});

it('a resposta da A que chega depois da troca não entra no cache da B', async () => {
  let soltar = () => undefined as void;
  segurarConfiguracao = new Promise((r) => (soltar = r));
  const { entrar } = montar();
  await screen.findByLabelText('Chave PIX');
  await waitFor(() => expect(vi.mocked(fetch).mock.calls.some(([u]) => String(u).endsWith('/api/repositorio'))).toBe(true));
  segurarConfiguracao = undefined;
  entrar('b');
  await campoCom('pix da B');
  await act(async () => soltar());
  await act(() => new Promise((r) => setTimeout(r, 30)));
  await campoCom('pix da B');
  expect(vistos).not.toContain('pix da A');
});

it('a mesma conta passa a ser de outra loja: a tela é montada de novo com os dados dela', async () => {
  const { qc } = montar();
  await campoCom('pix da A');
  vistos = [];
  lojas.a = lojas.b;
  await act(() => qc.refetchQueries({ queryKey: ['encomendas', 'entrada'] }));
  await campoCom('pix da B');
  await sinoCom(2);
  expect(vistos.slice(vistos.indexOf('pix da B'))).not.toContain('pix da A');
});

it('o sino sozinho (a tela ainda não abriu) também troca', async () => {
  const { entrar, desenhar } = montar();
  await sinoCom(7);
  desenhar(false);
  estado.conta = 'b';
  desenhar(false);
  expect(screen.queryByRole('link')).toBeNull();
  await sinoCom(2);
  entrar('b');
  await campoCom('pix da B');
});

it('o nome e o link novos da mesma loja: o que está digitado e a marca de lido pendente ficam', async () => {
  const { qc } = montar();
  await campoCom('pix da A');
  await sinoCom(7);
  const campo = screen.getByLabelText('Chave PIX');
  fireEvent.change(campo, { target: { value: 'digitando' } });
  fireEvent.click(screen.getByRole('button', { name: 'Abrir aviso' }));
  await sinoCom(6);
  lojas.a = { id: 'la', endereco: 'https://x.test/nome-novo' };
  await act(() => qc.refetchQueries({ queryKey: ['encomendas', 'entrada'] }));
  expect(screen.getByLabelText('Chave PIX')).toBe(campo);
  expect(campo).toHaveValue('digitando');
  expect(qc.getQueryData(chavesDasEncomendas.configuracao)).toBeDefined();
  await sinoCom(6);
});
