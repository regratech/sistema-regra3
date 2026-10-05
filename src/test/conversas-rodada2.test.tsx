// Central de conversas, rodada 2 (01/10/2026): troca de número e foto do
// contato, do lado da tela.
//
// O que este teste guarda:
//   1. a lista pede as colunas novas e filtra pelo número do buffet; com o
//      banco ainda sem a migração 20261001150000 (a coluna não existe), a
//      consulta sai de novo sem elas e sem o filtro, e a sessão lembra (sem
//      pagar a recusa a cada página). Erro que não é de coluna nova sobe;
//   2. numerosDoBuffet (a RPC), buscarFotos e trocarNumero (a Edge Function);
//   3. as fotos da lista: um pedido por lote de até 30, nunca em laço, só com
//      o número conectado, nada antes da migração, e a foto que não carrega
//      pede de novo uma vez só;
//   4. o diálogo do número: "Trocar de número" solta o celular, pede o
//      checklist do número novo e só então o QR do outro; o número conectado
//      sem o checklist (troca sem o botão) mostra o aviso e "Confirmar
//      checklist", sem QR; o status antigo da trava aparece como desconectado.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createElement, type ReactNode } from 'react';
import { act, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

type Chamada = [string, unknown[]];
interface Consulta { tabela: string; chamadas: Chamada[] }
type Resposta = { data: unknown; error: unknown };

const sb = vi.hoisted(() => {
  const estado = {
    consultas: [] as Array<{ tabela: string; chamadas: Array<[string, unknown[]]> }>,
    responder: (_c: { tabela: string; chamadas: Array<[string, unknown[]]> }): { data: unknown; error: unknown } =>
      ({ data: [], error: null }),
    rpc: vi.fn(async (_nome: string): Promise<{ data: unknown; error: unknown }> => ({ data: [], error: null })),
    invoke: vi.fn(async (_nome: string, _opcoes: { body: Record<string, unknown> }): Promise<{ data: unknown; error: unknown }> =>
      ({ data: {}, error: null })),
  };
  /** O construtor de consulta do postgrest-js, de mentira: guarda cada chamada e responde no await. */
  function from(tabela: string) {
    const consulta = { tabela, chamadas: [] as Array<[string, unknown[]]> };
    estado.consultas.push(consulta);
    const q: unknown = new Proxy({}, {
      get(_alvo, prop) {
        if (prop === 'then') {
          return (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) =>
            Promise.resolve().then(() => estado.responder(consulta)).then(ok, ko);
        }
        return (...args: unknown[]) => {
          consulta.chamadas.push([String(prop), args]);
          return q;
        };
      },
    });
    return q;
  }
  return { estado, from };
});
vi.mock('@/integrations/supabase/client', () => ({
  supabase: { functions: { invoke: sb.estado.invoke } },
  db: () => ({ from: sb.from, rpc: sb.estado.rpc }),
  cal: () => ({}),
}));
const toast = vi.hoisted(() => Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }));
vi.mock('sonner', () => ({ toast }));

import {
  LIMITE_FOTOS, buscarConversa, buscarFotos, chavesConversas, esquecerColunasNovas, listarConversas,
  listarMensagens, numerosDoBuffet, trocarNumero, type Conversa, type NumeroWhatsApp,
} from '@/lib/conversas';
import { ESPERA_DAS_FOTOS_QUE_FALHARAM_MS, useFotosDasConversas } from '@/hooks/use-fotos-das-conversas';
import DialogoDoNumero from '@/components/conversas/DialogoDoNumero';

const selects = () => sb.estado.consultas.map((c) => c.chamadas.find(([m]) => m === 'select')?.[1][0] as string);
const chamou = (c: Consulta, metodo: string, ...args: unknown[]) =>
  c.chamadas.some(([m, a]) => m === metodo && JSON.stringify(a) === JSON.stringify(args));

/** O banco da rodada 1: o PostgREST recusa as colunas novas como o Postgres faz. */
function bancoSemAMigracao(c: Consulta): Resposta {
  const colunas = (c.chamadas.find(([m]) => m === 'select')?.[1][0] as string) ?? '';
  const nova = ['telefone_do_buffet', 'foto_url', 'editada_sem_texto'].find((n) => colunas.includes(n));
  if (nova) return { data: null, error: { code: '42703', message: `column whatsapp_x.${nova} does not exist` } };
  return { data: [{ id: 'c-1' }], error: null };
}

beforeEach(() => {
  esquecerColunasNovas();
  sb.estado.consultas.length = 0;
  sb.estado.responder = () => ({ data: [], error: null });
  sb.estado.rpc.mockReset();
  sb.estado.invoke.mockReset();
  sb.estado.invoke.mockImplementation(async () => ({ data: {}, error: null }));
  toast.success.mockClear();
  toast.error.mockClear();
});

describe('a lista e o banco (com e sem a migração da rodada 2)', () => {
  it('pede as colunas novas e só as conversas do número do buffet', async () => {
    await listarConversas({ telefoneDoBuffet: '551133334444' });
    expect(sb.estado.consultas).toHaveLength(1);
    const [c] = sb.estado.consultas;
    expect(c.tabela).toBe('whatsapp_conversa');
    expect(selects()[0]).toContain('telefone_do_buffet, foto_url, foto_expira_em, foto_buscada_em');
    expect(chamou(c, 'eq', 'telefone_do_buffet', '551133334444')).toBe(true);
  });

  it('sem número gravado, sem o filtro de número', async () => {
    await listarConversas({ telefoneDoBuffet: null });
    expect(sb.estado.consultas[0].chamadas.some(([m, a]) => m === 'eq' && a[0] === 'telefone_do_buffet')).toBe(false);
  });

  it('banco sem a migração: a lista sai de novo sem as colunas novas e sem o filtro, e a sessão lembra', async () => {
    sb.estado.responder = bancoSemAMigracao;
    expect(await listarConversas({ telefoneDoBuffet: '551133334444' })).toEqual([{ id: 'c-1' }]);
    expect(sb.estado.consultas).toHaveLength(2);
    const segunda = sb.estado.consultas[1];
    expect(selects()[1]).not.toContain('telefone_do_buffet');
    expect(selects()[1]).not.toContain('foto_url');
    expect(segunda.chamadas.some(([m, a]) => m === 'eq' && a[0] === 'telefone_do_buffet')).toBe(false);
    // A próxima página e a conversa aberta já vão direto sem as colunas novas.
    await listarConversas({ telefoneDoBuffet: '551133334444' });
    await buscarConversa('c-1');
    expect(sb.estado.consultas).toHaveLength(4);
    expect(selects().slice(2).every((s) => !s.includes('foto_url'))).toBe(true);
  });

  it('as mensagens também: sem editada_sem_texto, a conversa abre do mesmo jeito', async () => {
    sb.estado.responder = bancoSemAMigracao;
    expect(await listarMensagens('c-1')).toEqual([{ id: 'c-1' }]);
    expect(selects()[0]).toContain('editada_sem_texto');
    expect(selects()[1]).not.toContain('editada_sem_texto');
  });

  it('o erro que não é de coluna nova sobe, sem tentar de novo', async () => {
    sb.estado.responder = () => ({ data: null, error: { code: '42501', message: 'permission denied for table whatsapp_conversa' } });
    await expect(listarConversas()).rejects.toMatchObject({ code: '42501' });
    expect(sb.estado.consultas).toHaveLength(1);
    // Coluna que não existe, mas que não é nova: é defeito, e sobe.
    sb.estado.responder = () => ({ data: null, error: { code: '42703', message: 'column whatsapp_conversa.outra does not exist' } });
    await expect(listarConversas()).rejects.toMatchObject({ code: '42703' });
  });
});

describe('os números do buffet, as fotos e a troca', () => {
  it('numerosDoBuffet: o atual primeiro, depois o anterior mais recente; linha sem telefone fica de fora', async () => {
    sb.estado.rpc.mockResolvedValueOnce({
      data: [
        { telefone: '552100000001', atual: false, conversas: 4, ultima_mensagem_em: '2026-09-01T10:00:00Z' },
        { telefone: '', atual: false, conversas: 1, ultima_mensagem_em: null },
        { telefone: '551133334444', atual: true, conversas: '2', ultima_mensagem_em: null },
        { telefone: '552100000002', atual: false, conversas: 9, ultima_mensagem_em: '2026-09-20T10:00:00Z' },
      ],
      error: null,
    });
    const numeros = await numerosDoBuffet();
    expect(sb.estado.rpc).toHaveBeenCalledWith('whatsapp_numeros_do_buffet');
    expect(numeros.map((n) => n.telefone)).toEqual(['551133334444', '552100000002', '552100000001']);
    expect(numeros[0]).toEqual({ telefone: '551133334444', atual: true, conversas: 2, ultima_mensagem_em: null });
  });

  it('numerosDoBuffet: a função ainda não existe no banco, o erro sobe (a página trata como um número só)', async () => {
    sb.estado.rpc.mockResolvedValueOnce({ data: null, error: { code: 'PGRST202', message: 'Could not find the function' } });
    await expect(numerosDoBuffet()).rejects.toMatchObject({ code: 'PGRST202' });
  });

  it('buscarFotos: ação fotos com até 30 conversas, sem repetir; lista vazia nem chama', async () => {
    sb.estado.invoke.mockResolvedValueOnce({ data: { atualizadas: 2, sem_foto: 1 }, error: null });
    const ids = Array.from({ length: 40 }, (_, i) => `c-${i % 35}`);
    expect(await buscarFotos(ids)).toEqual({ atualizadas: 2, sem_foto: 1 });
    const corpo = sb.estado.invoke.mock.calls[0][1].body as { acao: string; conversas: string[] };
    expect(sb.estado.invoke.mock.calls[0][0]).toBe('whatsapp-instancia');
    expect(corpo.acao).toBe('fotos');
    expect(corpo.conversas).toHaveLength(LIMITE_FOTOS);
    expect(new Set(corpo.conversas).size).toBe(LIMITE_FOTOS);
    sb.estado.invoke.mockClear();
    expect(await buscarFotos([])).toEqual({ atualizadas: 0, sem_foto: 0 });
    expect(sb.estado.invoke).not.toHaveBeenCalled();
  });

  it('trocarNumero: ação trocar_numero; o erro da função chega legível', async () => {
    await trocarNumero();
    expect(sb.estado.invoke.mock.calls[0][1].body).toEqual({ acao: 'trocar_numero' });
    sb.estado.invoke.mockResolvedValueOnce({ data: { erro: 'Só quem administra troca o número.' }, error: null });
    await expect(trocarNumero()).rejects.toThrow('Só quem administra troca o número.');
  });
});

describe('as fotos da lista (useFotosDasConversas)', () => {
  const conversa = (id: string, p: Partial<Conversa> = {}): Conversa => ({
    id, empresa_id: 'emp-1', numero_id: 'num-1', jid: `${id}@s.whatsapp.net`, telefone: null, lid: null,
    nome_contato: null, cliente_id: null, lead_id: null, estado: 'equipe', assumida_por: null, assumida_em: null,
    ultima_mensagem_em: '2026-10-01T10:00:00Z', ultima_mensagem_previa: 'Oi', ultima_do_cliente_em: null,
    ultima_da_equipe_em: null, existia_antes: false, ignorada: false, criado_em: '2026-10-01T09:00:00Z',
    telefone_do_buffet: '551133334444', foto_url: null, foto_expira_em: null, foto_buscada_em: null,
    ...p,
  });
  const recente = () => new Date(Date.now() - 60_000).toISOString();

  function montar(inicial: { ligado: boolean; conversas: Conversa[] }) {
    const qc = new QueryClient();
    const invalidar = vi.spyOn(qc, 'invalidateQueries');
    const wrapper = ({ children }: { children: ReactNode }) => createElement(QueryClientProvider, { client: qc }, children);
    const r = renderHook(
      (p: { ligado: boolean; conversas: Conversa[] }) => useFotosDasConversas('emp-1', p.ligado, p.conversas),
      { wrapper, initialProps: inicial },
    );
    return { ...r, invalidar };
  }
  const pedidos = () => sb.estado.invoke.mock.calls
    .map((c) => c[1].body)
    .filter((b) => b.acao === 'fotos')
    .map((b) => b.conversas as string[]);

  it('um pedido com as que precisam; quando volta, busca a lista de novo; a lista de volta não pede outra vez', async () => {
    sb.estado.invoke.mockResolvedValue({ data: { atualizadas: 1, sem_foto: 1 }, error: null });
    const lista = [
      conversa('a'),
      conversa('b', { foto_buscada_em: recente() }), // buscada há um minuto
      conversa('c', { foto_url: 'https://pps.whatsapp.net/c.jpg', foto_expira_em: new Date(Date.now() + 86_400_000).toISOString() }),
      conversa('d'),
    ];
    const { rerender, invalidar } = montar({ ligado: true, conversas: lista });
    await waitFor(() => expect(pedidos()).toEqual([['a', 'd']]));
    await waitFor(() => expect(invalidar).toHaveBeenCalledWith({ queryKey: chavesConversas.listas('emp-1') }));
    // A lista que voltou ainda diz que "a" precisa (o servidor não gravou a busca): nada de laço.
    rerender({ ligado: true, conversas: lista.map((c) => ({ ...c })) });
    await act(async () => {});
    expect(pedidos()).toHaveLength(1);
    // Página nova: só as dela.
    rerender({ ligado: true, conversas: [...lista, conversa('e')] });
    await waitFor(() => expect(pedidos()).toEqual([['a', 'd'], ['e']]));
  });

  it('até 30 por pedido', async () => {
    const lista = Array.from({ length: 40 }, (_, i) => conversa(`c${i}`));
    montar({ ligado: true, conversas: lista });
    await waitFor(() => expect(pedidos()[0]).toHaveLength(LIMITE_FOTOS));
  });

  it('número desconectado não pede; ao reconectar, pede', async () => {
    const { rerender } = montar({ ligado: false, conversas: [conversa('a')] });
    await act(async () => {});
    expect(pedidos()).toHaveLength(0);
    rerender({ ligado: true, conversas: [conversa('a')] });
    await waitFor(() => expect(pedidos()).toEqual([['a']]));
  });

  it('banco antes da migração (sem a coluna da busca): nenhum pedido', async () => {
    const { foto_buscada_em: _b, foto_url: _u, foto_expira_em: _e, ...semColunas } = conversa('a');
    montar({ ligado: true, conversas: [semColunas as Conversa] });
    await act(async () => {});
    expect(pedidos()).toHaveLength(0);
  });

  it('o pedido que falha não quebra nada nem vira laço', async () => {
    sb.estado.invoke.mockResolvedValue({ data: { erro: 'Ação inválida' }, error: null });
    const { rerender, invalidar } = montar({ ligado: true, conversas: [conversa('a')] });
    await waitFor(() => expect(pedidos()).toHaveLength(1));
    rerender({ ligado: true, conversas: [conversa('a')] });
    await act(async () => {});
    expect(pedidos()).toHaveLength(1);
    expect(invalidar).not.toHaveBeenCalled();
  });

  it('a foto que não carrega pede de novo uma vez só, avisando que não abriu', async () => {
    const { result } = montar({ ligado: true, conversas: [] });
    act(() => {
      result.current.fotoFalhou('x');
      result.current.fotoFalhou('x');
    });
    await waitFor(() => expect(pedidos()).toEqual([['x']]), { timeout: ESPERA_DAS_FOTOS_QUE_FALHARAM_MS + 2_000 });
    // Sem o aviso o servidor pularia: a foto que falhou ainda está no prazo.
    const corpo = sb.estado.invoke.mock.calls.map((c) => c[1].body).find((b) => b.acao === 'fotos');
    expect(corpo).toEqual({ acao: 'fotos', conversas: ['x'], nao_abriu: true });
  });

  it('as fotos que falham juntas viram um pedido só (até 30); o lote seguinte espera o anterior voltar', async () => {
    vi.useFakeTimers();
    try {
      let soltar: () => void = () => {};
      sb.estado.invoke.mockImplementation(() => new Promise((ok) => { soltar = () => ok({ data: {}, error: null }); }));
      const { result } = montar({ ligado: true, conversas: [] });
      // A página inteira numa rede que bloqueia as fotos do WhatsApp.
      const ids = Array.from({ length: 35 }, (_, i) => `f${i}`);
      act(() => { ids.forEach((id) => result.current.fotoFalhou(id)); });
      expect(pedidos()).toHaveLength(0);
      await act(async () => { vi.advanceTimersByTime(ESPERA_DAS_FOTOS_QUE_FALHARAM_MS); });
      expect(pedidos()).toEqual([ids.slice(0, LIMITE_FOTOS)]);
      // Enquanto o primeiro lote não volta, o resto espera.
      await act(async () => { vi.advanceTimersByTime(10_000); });
      expect(pedidos()).toHaveLength(1);
      await act(async () => { soltar(); });
      await act(async () => { vi.advanceTimersByTime(ESPERA_DAS_FOTOS_QUE_FALHARAM_MS); });
      expect(pedidos()).toEqual([ids.slice(0, LIMITE_FOTOS), ids.slice(LIMITE_FOTOS)]);
      expect(sb.estado.invoke.mock.calls.every((c) => c[1].body.nao_abriu === true)).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it('o pedido da página não leva o aviso de foto que não abriu', async () => {
    montar({ ligado: true, conversas: [conversa('a')] });
    await waitFor(() => expect(pedidos()).toEqual([['a']]));
    const corpo = sb.estado.invoke.mock.calls.map((c) => c[1].body).find((b) => b.acao === 'fotos');
    expect(corpo).toEqual({ acao: 'fotos', conversas: ['a'] });
  });
});

describe('DialogoDoNumero: trocar de número', () => {
  const NUMERO: NumeroWhatsApp = {
    id: 'num-1', empresa_id: 'emp-1', telefone: '551133334444', nome_perfil: 'Buffet Alegria',
    status: 'conectado', status_em: '2026-10-01T08:00:00Z', status_motivo: null, robo_ligado: false,
    checklist_aceito_em: '2026-10-01T07:00:00Z', criado_em: '2026-10-01T07:00:00Z', atualizado_em: '2026-10-01T08:00:00Z',
  };

  const acoes = () => sb.estado.invoke.mock.calls.map((c) => c[1].body.acao);

  function abrir(numero: NumeroWhatsApp = NUMERO) {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(
      <QueryClientProvider client={qc}>
        <DialogoDoNumero aberto onFechar={() => {}} empresa="emp-1" numero={numero} ehDono />
      </QueryClientProvider>,
    );
  }

  /** Marca os 6 itens do checklist (o botão só libera com todos). */
  const marcarChecklist = () => {
    const itens = screen.getAllByRole('checkbox');
    expect(itens).toHaveLength(6);
    for (const item of itens) fireEvent.click(item);
  };

  /** A função de mentira: a troca zera o checklist, como a de verdade. */
  const comTroca = (extra: Record<string, { data: unknown; error: unknown }> = {}) =>
    sb.estado.invoke.mockImplementation(async (_n, { body }) => {
      if (extra[body.acao as string]) return extra[body.acao as string];
      if (body.acao === 'status') return { data: { existe: true, status: 'conectado' }, error: null };
      if (body.acao === 'trocar_numero') {
        return { data: { existe: true, status: 'desconectado', status_motivo: 'Troca de número', checklist_aceito_em: null }, error: null };
      }
      if (body.acao === 'aceitar_checklist') {
        return { data: { existe: true, status: 'desconectado', checklist_aceito_em: '2026-10-01T09:00:00Z' }, error: null };
      }
      if (body.acao === 'conectar') return { data: { status: 'aguardando_qr', qr_base64: 'QUJD' }, error: null };
      return { data: {}, error: null };
    });

  it('conectado: "Trocar de número" confirma, solta o celular, pede o checklist do número novo e só então o QR', async () => {
    comTroca();
    abrir();
    fireEvent.click(await screen.findByRole('button', { name: 'Trocar de número' }));
    const confirmacao = await screen.findByRole('dialog', { name: 'Trocar o número do WhatsApp?' });
    expect(confirmacao).toHaveTextContent(
      'As conversas do número atual ficam guardadas e aparecem no filtro de número. Depois você confirma o checklist do número novo e lê o QR.',
    );
    fireEvent.click(within(confirmacao).getByRole('button', { name: 'Trocar de número' }));

    // O checklist do número novo, antes de qualquer QR (o número em cache ainda tem o aceite antigo).
    expect(await screen.findByText('Antes de conectar o número novo')).toBeInTheDocument();
    expect(screen.queryByAltText('QR code para conectar o WhatsApp')).toBeNull();
    expect(acoes()).not.toContain('conectar');
    const aceitar = screen.getByRole('button', { name: 'Aceitar e continuar' });
    expect(aceitar).toBeDisabled();
    marcarChecklist();
    fireEvent.click(aceitar);

    expect(await screen.findByAltText('QR code para conectar o WhatsApp')).toHaveAttribute('src', 'data:image/png;base64,QUJD');
    expect(screen.getByText('No celular do número novo: WhatsApp, Aparelhos conectados, Conectar um aparelho.')).toBeInTheDocument();
    expect(screen.queryByText('Antes de conectar o número novo')).toBeNull();
    const ordem = acoes();
    expect(ordem.indexOf('trocar_numero')).toBeGreaterThan(-1);
    expect(ordem.indexOf('aceitar_checklist')).toBeGreaterThan(ordem.indexOf('trocar_numero'));
    expect(ordem.indexOf('conectar')).toBeGreaterThan(ordem.indexOf('aceitar_checklist'));
  });

  it('primeira conexão: aceitar o checklist já mostra o QR, sem outro clique, e a janela não fala da Evolution API', async () => {
    sb.estado.invoke.mockImplementation(async (_n, { body }) => {
      if (body.acao === 'status') return { data: { existe: false }, error: null };
      if (body.acao === 'aceitar_checklist') {
        return { data: { existe: true, status: 'nao_conectado', checklist_aceito_em: '2026-10-05T09:00:00Z' }, error: null };
      }
      if (body.acao === 'conectar') return { data: { status: 'aguardando_qr', qr_base64: 'QUJD' }, error: null };
      return { data: {}, error: null };
    });
    abrir(null as unknown as NumeroWhatsApp);
    expect(await screen.findByText('Antes de conectar')).toBeInTheDocument();
    marcarChecklist();
    fireEvent.click(screen.getByRole('button', { name: 'Aceitar e continuar' }));

    expect(await screen.findByAltText('QR code para conectar o WhatsApp')).toHaveAttribute('src', 'data:image/png;base64,QUJD');
    const ordem = acoes();
    expect(ordem.indexOf('conectar')).toBeGreaterThan(ordem.indexOf('aceitar_checklist'));
    expect(screen.queryByText(/Evolution API/)).toBeNull();
  });

  it('na troca, o código de pareamento também manda digitar no celular do número novo', async () => {
    comTroca({ codigo_pareamento: { data: { codigo: 'ABCD1234' }, error: null } });
    abrir();
    fireEvent.click(await screen.findByRole('button', { name: 'Trocar de número' }));
    const confirmacao = await screen.findByRole('dialog', { name: 'Trocar o número do WhatsApp?' });
    fireEvent.click(within(confirmacao).getByRole('button', { name: 'Trocar de número' }));
    await screen.findByText('Antes de conectar o número novo');
    marcarChecklist();
    fireEvent.click(screen.getByRole('button', { name: 'Aceitar e continuar' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Conectar com código' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Número do WhatsApp do buffet' }), { target: { value: '+55 21 98888-7777' } });
    fireEvent.click(screen.getByRole('button', { name: 'Gerar código' }));
    expect(await screen.findByText('ABCD1234')).toBeInTheDocument();
    expect(screen.getByText(/^No celular do número novo: .*Conectar com número de telefone\. Digite o código:$/)).toBeInTheDocument();
    expect(screen.queryByText(/No celular do buffet/)).toBeNull();
  });

  it('a troca que falha avisa, não pede QR e o número segue conectado, sem checklist', async () => {
    sb.estado.invoke.mockImplementation(async (_n, { body }) => {
      if (body.acao === 'trocar_numero') return { data: { erro: 'A Evolution não respondeu.' }, error: null };
      return { data: { existe: true, status: 'conectado' }, error: null };
    });
    abrir();
    fireEvent.click(await screen.findByRole('button', { name: 'Trocar de número' }));
    const confirmacao = await screen.findByRole('dialog', { name: 'Trocar o número do WhatsApp?' });
    fireEvent.click(within(confirmacao).getByRole('button', { name: 'Trocar de número' }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('A Evolution não respondeu.'));
    expect(acoes()).not.toContain('conectar');
    expect(screen.queryByText('Antes de conectar o número novo')).toBeNull();
    expect(screen.getByRole('button', { name: 'Trocar de número' })).toBeInTheDocument();
  });

  it('conectado com o checklist pendente: aviso, checklist e "Confirmar checklist", sem QR e sem desconectar', async () => {
    sb.estado.invoke.mockImplementation(async (_n, { body }) => {
      if (body.acao === 'aceitar_checklist') {
        return { data: { existe: true, status: 'conectado', checklist_aceito_em: '2026-10-01T09:00:00Z' }, error: null };
      }
      return { data: { existe: true, status: 'conectado' }, error: null };
    });
    abrir({ ...NUMERO, telefone: '5521988887777', checklist_aceito_em: null });
    expect(await screen.findByText('Número novo conectado sem o checklist')).toBeInTheDocument();
    expect(screen.getByText('Checklist deste número')).toBeInTheDocument();
    // O chip do diálogo diz qual número conectou.
    expect(screen.getByRole('status')).toHaveTextContent('Conectado · (21) 98888-7777');
    expect(screen.queryByAltText('QR code para conectar o WhatsApp')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Trocar de número' })).toBeNull();
    // O número que não é do buffet sai sem confirmar.
    expect(screen.getByRole('button', { name: 'Desconectar' })).toBeInTheDocument();
    const confirmar = screen.getByRole('button', { name: 'Confirmar checklist' });
    expect(confirmar).toBeDisabled();
    marcarChecklist();
    fireEvent.click(confirmar);

    // Confirmado: o painel de sempre, sem conectar nem soltar o celular.
    expect(await screen.findByRole('button', { name: 'Trocar de número' })).toBeInTheDocument();
    expect(screen.queryByText('Número novo conectado sem o checklist')).toBeNull();
    expect(toast.success).toHaveBeenCalledWith('Checklist confirmado');
    expect(acoes().filter((a) => a !== 'status')).toEqual(['aceitar_checklist']);
  });

  it('desconectado não tem "Trocar de número": é só conectar com o outro celular', async () => {
    abrir({ ...NUMERO, status: 'desconectado' });
    expect(await screen.findByRole('button', { name: 'Conectar de novo' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Trocar de número' })).toBeNull();
  });

  it('a linha antiga da trava aparece como desconectada, sem o motivo da trava', async () => {
    abrir({
      ...NUMERO,
      status: 'numero_diferente',
      status_motivo: 'O celular conectado não é o número deste buffet. A conexão foi desfeita.',
    });
    expect(await screen.findByRole('button', { name: 'Conectar de novo' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Desconectado');
    expect(screen.queryByText(/não é o número deste buffet/)).toBeNull();
    expect(screen.queryByText('Outro número conectado')).toBeNull();
  });
});
