// A página da central (Comercial > Conversas) na rodada 2: o filtro de número
// e o "Trocar de número".
//
// O que este teste guarda:
//   1. com um número só, nada de filtro de número, e a lista pede as
//      conversas do número atual;
//   2. a função dos números ainda não existe no banco (a migração nova não foi
//      aplicada): vale como "um número só", sem aviso de erro, e a lista abre;
//   3. com mais de um número, o filtro aparece no número atual e escolher o
//      anterior pede as conversas dele;
//   4. o "WhatsApp do buffet" (e com ele o "Trocar de número") só existe para
//      quem administra as conversas;
//   5. a busca de novo dos números que falha em segundo plano não apaga o
//      filtro (a lista não troca sozinha de número);
//   6. com o número religando ("Reconectando") a tela não pede fotos: a
//      Evolution responderia "sem foto" para todas;
//   7. o número conectado sem o checklist (troca sem o botão): a pendência
//      aparece só para quem administra e abre o checklist, sem QR.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

vi.mock('@/integrations/supabase/client', () => ({ supabase: {}, db: () => ({}), cal: () => ({}) }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u-1' } }) }));
vi.mock('@/hooks/use-acesso', () => ({ useAcesso: () => ({ pode: () => true }) }));
// O ao vivo tem o próprio teste (conversas-lista): aqui ele só não atrapalha.
vi.mock('@/hooks/use-conversas-ao-vivo', () => ({ useConversasAoVivo: () => {} }));
vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));

const banco = vi.hoisted(() => ({
  nivel: 'administra' as string,
  motivo: null as string | null,
  checklist: '2026-10-01T07:00:00Z' as string | null,
  numeros: vi.fn(async (): Promise<unknown[]> => []),
  pagina: vi.fn(async (_opcoes: Record<string, unknown>): Promise<unknown[]> => []),
  invocar: vi.fn(async (acao: string): Promise<unknown> => (acao === 'status' ? { existe: true, status: 'conectado' } : {})),
  fotos: vi.fn(async () => ({ atualizadas: 0, sem_foto: 0 })),
}));
vi.mock('@/lib/conversas', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/lib/conversas')>();
  return {
    ...real,
    meuAcessoConversas: vi.fn(async () => ({
      nivel: banco.nivel, empresa_id: 'emp-1', perfil: 'dono', eh_dono: banco.nivel === 'administra',
    })),
    buscarNumero: vi.fn(async () => ({
      id: 'num-1', empresa_id: 'emp-1', telefone: '551133334444', nome_perfil: 'Buffet Alegria',
      status: 'conectado', status_em: '2026-10-01T08:00:00Z', status_motivo: banco.motivo, robo_ligado: false,
      checklist_aceito_em: banco.checklist, criado_em: '2026-10-01T07:00:00Z', atualizado_em: '2026-10-01T08:00:00Z',
    })),
    numerosDoBuffet: banco.numeros,
    paginaDeConversas: banco.pagina,
    invocarNumero: banco.invocar,
    buscarFotos: banco.fotos,
  };
});

import ConversasPage from '@/pages/comercial/ConversasPage';

const conversa = (id: string, nome: string, telefoneDoBuffet: string) => ({
  id, empresa_id: 'emp-1', numero_id: 'num-1', jid: `${id}@s.whatsapp.net`, telefone: null, lid: null,
  nome_contato: nome, cliente_id: null, lead_id: null, estado: 'equipe', assumida_por: null, assumida_em: null,
  ultima_mensagem_em: '2026-10-01T10:00:00Z', ultima_mensagem_previa: 'Oi', ultima_do_cliente_em: null,
  ultima_da_equipe_em: null, existia_antes: false, ignorada: false, criado_em: '2026-10-01T09:00:00Z',
  // Foto buscada há uma hora, relativa a hoje: com uma data fixa, dias depois
  // a tela via a busca como vencida (mais de 24 h), pedia as fotos de novo e
  // recarregava a lista, e o teste quebrava só pela passagem do tempo.
  telefone_do_buffet: telefoneDoBuffet, foto_url: null, foto_expira_em: null,
  foto_buscada_em: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
  lida_ate: null,
});

function abrir() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const tela = render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/comercial/conversas']}>
        <Routes>
          <Route path="/comercial/conversas" element={<ConversasPage />} />
          <Route path="/comercial/conversas/:conversaId" element={<ConversasPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return { ...tela, qc };
}

const pedidoDaLista = () => banco.pagina.mock.calls.map((c) => c[0].telefoneDoBuffet);

beforeEach(() => {
  banco.nivel = 'administra';
  banco.motivo = null;
  banco.checklist = '2026-10-01T07:00:00Z';
  banco.fotos.mockClear();
  banco.numeros.mockReset();
  banco.pagina.mockReset();
  banco.pagina.mockImplementation(async (opcoes) => (opcoes.telefoneDoBuffet === '552122223333'
    ? [conversa('velha', 'Carla do número antigo', '552122223333')]
    : [conversa('nova', 'Ana do número atual', '551133334444')]));
});

describe('ConversasPage: o número do buffet', () => {
  it('com um número só, sem filtro de número; a lista é a do número atual', async () => {
    banco.numeros.mockResolvedValue([{ telefone: '551133334444', atual: true, conversas: 1, ultima_mensagem_em: null }]);
    abrir();
    expect(await screen.findByText('Ana do número atual')).toBeInTheDocument();
    await waitFor(() => expect(banco.numeros).toHaveBeenCalled());
    expect(screen.queryByTitle('Escolher o número do buffet')).toBeNull();
    expect(pedidoDaLista()).toEqual(['551133334444']);
  });

  it('a função dos números ainda não existe no banco: vale como um número só, sem aviso de erro', async () => {
    banco.numeros.mockRejectedValue({ code: 'PGRST202', message: 'Could not find the function public.whatsapp_numeros_do_buffet' });
    abrir();
    expect(await screen.findByText('Ana do número atual')).toBeInTheDocument();
    await waitFor(() => expect(banco.numeros).toHaveBeenCalled());
    expect(screen.queryByTitle('Escolher o número do buffet')).toBeNull();
    expect(screen.queryByText(/ainda não está disponível/)).toBeNull();
    expect(screen.queryByText(/Não foi possível/)).toBeNull();
  });

  it('com mais de um número: o filtro abre no atual e escolher o anterior mostra as conversas dele', async () => {
    banco.numeros.mockResolvedValue([
      { telefone: '551133334444', atual: true, conversas: 1, ultima_mensagem_em: '2026-10-01T10:00:00Z' },
      { telefone: '552122223333', atual: false, conversas: 80, ultima_mensagem_em: '2026-09-30T10:00:00Z' },
    ]);
    abrir();
    const filtro = await screen.findByTitle('Escolher o número do buffet');
    expect(filtro).toHaveTextContent('Número atual · (11) 3333-4444');
    expect(screen.getByText('Ana do número atual')).toBeInTheDocument();
    fireEvent.keyDown(filtro, { key: 'Enter' });
    fireEvent.click(screen.getByRole('menuitemcheckbox', { name: '(21) 2222-3333 · anterior' }));
    expect(await screen.findByText('Carla do número antigo')).toBeInTheDocument();
    expect(screen.queryByText('Ana do número atual')).toBeNull();
    expect(pedidoDaLista()).toContain('552122223333');
  });

  it('a busca de novo dos números que falha em segundo plano mantém o filtro e o número escolhido', async () => {
    banco.numeros.mockResolvedValue([
      { telefone: '551133334444', atual: true, conversas: 1, ultima_mensagem_em: '2026-10-01T10:00:00Z' },
      { telefone: '552122223333', atual: false, conversas: 80, ultima_mensagem_em: '2026-09-30T10:00:00Z' },
    ]);
    const { qc } = abrir();
    const filtro = await screen.findByTitle('Escolher o número do buffet');
    fireEvent.keyDown(filtro, { key: 'Enter' });
    fireEvent.click(screen.getByRole('menuitemcheckbox', { name: '(21) 2222-3333 · anterior' }));
    expect(await screen.findByText('Carla do número antigo')).toBeInTheDocument();
    // O celular desbloqueado: o ao vivo invalida tudo antes de a rede voltar.
    banco.numeros.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await act(async () => { await qc.invalidateQueries({ queryKey: ['conversas', 'emp-1', 'numeros'] }); });
    expect(qc.getQueryState(['conversas', 'emp-1', 'numeros'])?.status).toBe('error');
    // O React Query avisa a tela num setTimeout: espera o aviso e a lista que viria depois dele.
    await act(async () => { await new Promise((ok) => setTimeout(ok, 50)); });
    expect(screen.getByTitle('Escolher o número do buffet')).toBeInTheDocument();
    expect(screen.getByText('Carla do número antigo')).toBeInTheDocument();
    expect(pedidoDaLista().at(-1)).toBe('552122223333');
  });
});

describe('ConversasPage: as fotos dos contatos', () => {
  const semBusca = () => banco.pagina.mockImplementation(async () => [
    { ...conversa('nova', 'Ana do número atual', '551133334444'), foto_buscada_em: null },
  ]);

  it('com o número conectado, a página pede as fotos que faltam', async () => {
    banco.numeros.mockResolvedValue([]);
    semBusca();
    abrir();
    expect(await screen.findByText('Ana do número atual')).toBeInTheDocument();
    await waitFor(() => expect(banco.fotos).toHaveBeenCalledWith(['nova'], { naoAbriu: false }));
  });

  it('religando (conectado com "Reconectando"), não pede: a Evolution diria "sem foto" para todas', async () => {
    banco.motivo = 'Reconectando';
    banco.numeros.mockResolvedValue([]);
    semBusca();
    abrir();
    expect(await screen.findByText('Ana do número atual')).toBeInTheDocument();
    await act(async () => {});
    expect(banco.fotos).not.toHaveBeenCalled();
  });
});

describe('ConversasPage: trocar de número só para quem administra', () => {
  it('quem administra abre o WhatsApp do buffet e vê "Trocar de número"', async () => {
    banco.numeros.mockResolvedValue([]);
    abrir();
    fireEvent.click(await screen.findByRole('button', { name: 'WhatsApp do buffet' }));
    expect(await screen.findByRole('button', { name: 'Trocar de número' })).toBeInTheDocument();
  });

  it('quem só vê as conversas não tem o botão do número nem a troca', async () => {
    banco.nivel = 've';
    banco.numeros.mockResolvedValue([]);
    abrir();
    expect(await screen.findByText('Ana do número atual')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'WhatsApp do buffet' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Trocar de número' })).toBeNull();
  });
});

describe('ConversasPage: o checklist pendente do número novo', () => {
  it('quem administra vê a pendência no chip, que abre o diálogo com o checklist e sem QR', async () => {
    banco.checklist = null;
    banco.numeros.mockResolvedValue([]);
    abrir();
    // A lista continua: o número segue conectado e recebendo.
    expect(await screen.findByText('Ana do número atual')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Conectado · checklist pendente' }));
    expect(await screen.findByText('Número novo conectado sem o checklist')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Confirmar checklist' })).toBeInTheDocument();
    expect(screen.queryByAltText('QR code para conectar o WhatsApp')).toBeNull();
    expect(banco.invocar.mock.calls.map((c) => c[0])).not.toContain('conectar');
  });

  it('quem só vê as conversas não vê a pendência: só o número conectado', async () => {
    banco.nivel = 've';
    banco.checklist = null;
    banco.numeros.mockResolvedValue([]);
    abrir();
    expect(await screen.findByText('Ana do número atual')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Conectado · (11) 3333-4444');
    expect(screen.queryByText(/checklist pendente/)).toBeNull();
    expect(screen.queryByText('Número novo conectado sem o checklist')).toBeNull();
  });
});
