// O histórico do negócio nunca mostra dado velho (pedido do dono, 29/09/2026:
// "Quero que apareça quando ele troca de status e quem trocou").
//
// O que este teste guarda:
//   1. useHistoricoAoVivo assina lead_evento só do negócio aberto, com um canal
//      de nome único por instância (o supabase-js reaproveita o canal de mesmo
//      nome: duas abas abertas se derrubariam);
//   2. o aviso invalida só a chave do histórico, depois de uma espera curta
//      que junta a rajada. Nunca ['crm', 'leads'] inteira: o diálogo aberto
//      seria recarregado por baixo de quem edita;
//   3. a reconexão busca de novo; a primeira conexão não;
//   4. a desmontagem remove o canal e esquece o aviso pendente; sem negócio
//      não assina nada; sem Realtime a aba segue sem quebrar;
//   5. useHistoricoDoLead busca de novo a cada abertura da aba, mesmo com os
//      60 s de staleTime do app.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createElement, type ReactNode } from 'react';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

/** O canal de mentira: guarda o que a aba pediu e deixa o teste mandar o aviso e o status. */
interface CanalFalso {
  nome: string;
  tipo?: string;
  filtro?: Record<string, unknown>;
  avisar: (aviso?: unknown) => void;
  mudarStatus: (status: string) => void;
  on: (tipo: string, filtro: Record<string, unknown>, cb: (aviso: unknown) => void) => CanalFalso;
  subscribe: (cb: (status: string) => void) => CanalFalso;
}

const rt = vi.hoisted(() => {
  const canais: CanalFalso[] = [];
  const channel = vi.fn((nome: string) => {
    let aoAviso: (aviso: unknown) => void = () => {};
    let aoStatus: (status: string) => void = () => {};
    const canal: CanalFalso = {
      nome,
      avisar: (aviso = { eventType: 'INSERT', new: {} }) => aoAviso(aviso),
      mudarStatus: (status) => aoStatus(status),
      on: vi.fn((tipo: string, filtro: Record<string, unknown>, cb: (aviso: unknown) => void) => {
        canal.tipo = tipo;
        canal.filtro = filtro;
        aoAviso = cb;
        return canal;
      }),
      subscribe: vi.fn((cb: (status: string) => void) => {
        aoStatus = cb;
        return canal;
      }),
    };
    canais.push(canal);
    return canal;
  });
  return { canais, channel, removeChannel: vi.fn(async (_c: unknown) => 'ok') };
});
vi.mock('@/integrations/supabase/client', () => ({
  supabase: { channel: rt.channel, removeChannel: rt.removeChannel },
  db: () => ({}),
  cal: () => ({}),
}));

// Para o useHistoricoDoLead de verdade: a empresa já resolvida e a busca contada.
const store = vi.hoisted(() => ({ listarHistoricoDoLead: vi.fn(async (_id: string) => [] as unknown[]) }));
vi.mock('@/lib/crm-store', () => store);
vi.mock('@/hooks/use-crm-empresa', () => ({ useCrm: () => ({ empresaId: 'emp-1' }) }));
vi.mock('@/contexts/CrmEscopoContext', () => ({ useEscopo: () => ({ empresaFiltro: null, empresaAlvo: 'emp-1' }) }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: null }) }));
vi.mock('@/lib/operacoes-store', () => ({ meuUsuarioId: vi.fn() }));

import { ESPERA_DO_HISTORICO_MS, useHistoricoAoVivo } from '@/hooks/use-historico-ao-vivo';
import { useHistoricoDoLead } from '@/hooks/use-crm';
import { TETO_RAJADA_MS } from '@/lib/acoes-ao-vivo';

const CHAVE = ['crm', 'leads', 'historico', 'lead-1'];

function cliente(opcoes: ConstructorParameters<typeof QueryClient>[0] = {}) {
  const qc = new QueryClient(opcoes);
  const invalidar = vi.spyOn(qc, 'invalidateQueries');
  const wrapper = ({ children }: { children: ReactNode }) => createElement(QueryClientProvider, { client: qc }, children);
  return { qc, invalidar, wrapper };
}

beforeEach(() => {
  vi.clearAllMocks();
  rt.canais.length = 0;
});

describe('useHistoricoAoVivo', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-09-29T15:00:00Z'));
  });
  afterEach(() => vi.useRealTimers());

  it('assina lead_evento só deste negócio, cada instância com o seu canal', () => {
    const { wrapper } = cliente();
    renderHook(() => useHistoricoAoVivo('lead-1'), { wrapper });
    renderHook(() => useHistoricoAoVivo('lead-1'), { wrapper });

    expect(rt.channel).toHaveBeenCalledTimes(2);
    const [a, b] = rt.canais;
    expect(a.nome).toContain('lead-1');
    expect(b.nome).toContain('lead-1');
    // O mesmo nome faria o supabase-js devolver o mesmo canal para as duas.
    expect(a.nome).not.toBe(b.nome);
    for (const canal of rt.canais) {
      expect(canal.tipo).toBe('postgres_changes');
      expect(canal.filtro).toEqual({ event: '*', schema: 'public', table: 'lead_evento', filter: 'lead_id=eq.lead-1' });
      expect(canal.subscribe).toHaveBeenCalledTimes(1);
    }
  });

  it('o aviso invalida só a chave do histórico depois da espera; a rajada vira uma busca só', () => {
    const { wrapper, invalidar } = cliente();
    renderHook(() => useHistoricoAoVivo('lead-1'), { wrapper });
    const [canal] = rt.canais;
    canal.mudarStatus('SUBSCRIBED');

    // Salvar o negócio grava a etapa e os campos juntos: três avisos seguidos.
    canal.avisar();
    vi.advanceTimersByTime(100);
    canal.avisar({ eventType: 'INSERT', new: { tipo: 'etapa' } });
    vi.advanceTimersByTime(100);
    canal.avisar({ eventType: 'UPDATE', new: { tipo: 'interacao' } });
    vi.advanceTimersByTime(ESPERA_DO_HISTORICO_MS - 1);
    expect(invalidar).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(invalidar).toHaveBeenCalledTimes(1);
    expect(invalidar).toHaveBeenCalledWith({ queryKey: CHAVE });

    // O aviso seguinte, já fora da rajada, busca de novo.
    canal.avisar();
    vi.advanceTimersByTime(ESPERA_DO_HISTORICO_MS);
    expect(invalidar).toHaveBeenCalledTimes(2);
    // Nunca a raiz dos negócios: o diálogo aberto não pode recarregar.
    for (const [filtro] of invalidar.mock.calls) expect(filtro).toEqual({ queryKey: CHAVE });
  });

  it('a espera é curta; um fluxo sem fim de avisos não empurra a busca além do teto', () => {
    expect(ESPERA_DO_HISTORICO_MS).toBeLessThanOrEqual(500);
    const { wrapper, invalidar } = cliente();
    renderHook(() => useHistoricoAoVivo('lead-1'), { wrapper });
    const [canal] = rt.canais;
    // Um aviso a cada 250 ms: sem o teto, a espera recomeçaria para sempre.
    for (let t = 0; t < TETO_RAJADA_MS; t += 250) {
      canal.avisar();
      vi.advanceTimersByTime(250);
    }
    expect(invalidar).toHaveBeenCalledTimes(1);
  });

  it('a reconexão busca de novo; a primeira conexão não', () => {
    const { wrapper, invalidar } = cliente();
    renderHook(() => useHistoricoAoVivo('lead-1'), { wrapper });
    const [canal] = rt.canais;

    canal.mudarStatus('SUBSCRIBED');
    vi.advanceTimersByTime(5000);
    expect(invalidar).not.toHaveBeenCalled();

    // O socket caiu (celular bloqueado) e voltou: o que mudou no meio não chegou.
    canal.mudarStatus('CHANNEL_ERROR');
    canal.mudarStatus('TIMED_OUT');
    vi.advanceTimersByTime(5000);
    expect(invalidar).not.toHaveBeenCalled();
    canal.mudarStatus('SUBSCRIBED');
    vi.advanceTimersByTime(ESPERA_DO_HISTORICO_MS);
    expect(invalidar).toHaveBeenCalledTimes(1);
    expect(invalidar).toHaveBeenCalledWith({ queryKey: CHAVE });
  });

  it('a desmontagem remove o canal e esquece o aviso pendente', () => {
    const { wrapper, invalidar } = cliente();
    const { unmount } = renderHook(() => useHistoricoAoVivo('lead-1'), { wrapper });
    const [canal] = rt.canais;
    canal.avisar();
    unmount();
    expect(rt.removeChannel).toHaveBeenCalledTimes(1);
    expect(rt.removeChannel).toHaveBeenCalledWith(canal);
    vi.advanceTimersByTime(5000);
    expect(invalidar).not.toHaveBeenCalled();
  });

  it('o aviso ou a reconexão que chegam depois de fechar não buscam nada', () => {
    const { wrapper, invalidar } = cliente();
    const { unmount } = renderHook(() => useHistoricoAoVivo('lead-1'), { wrapper });
    const [canal] = rt.canais;
    canal.mudarStatus('SUBSCRIBED');
    unmount();
    // O socket ainda entrega o que estava a caminho: a aba fechada ignora.
    canal.avisar();
    canal.mudarStatus('SUBSCRIBED');
    vi.advanceTimersByTime(5000);
    expect(invalidar).not.toHaveBeenCalled();
  });

  it('sem negócio não assina nada; trocar de negócio troca o canal', () => {
    const { wrapper } = cliente();
    const { rerender, unmount } = renderHook(({ id }: { id: string | undefined }) => useHistoricoAoVivo(id), {
      wrapper, initialProps: { id: undefined },
    });
    expect(rt.channel).not.toHaveBeenCalled();

    rerender({ id: 'lead-2' });
    expect(rt.canais.map((c) => c.filtro?.filter)).toEqual(['lead_id=eq.lead-2']);
    rerender({ id: 'lead-3' });
    expect(rt.removeChannel).toHaveBeenCalledWith(rt.canais[0]);
    expect(rt.canais.map((c) => c.filtro?.filter)).toEqual(['lead_id=eq.lead-2', 'lead_id=eq.lead-3']);

    rerender({ id: undefined });
    expect(rt.removeChannel).toHaveBeenLastCalledWith(rt.canais[1]);
    expect(rt.channel).toHaveBeenCalledTimes(2);
    unmount();
    expect(rt.removeChannel).toHaveBeenCalledTimes(2);
  });

  it('sem Realtime a aba segue sem ao vivo, sem quebrar', () => {
    const aviso = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      rt.channel.mockImplementationOnce(() => { throw new Error('sem websocket'); });
      const { wrapper, invalidar } = cliente();
      const { unmount } = renderHook(() => useHistoricoAoVivo('lead-1'), { wrapper });
      expect(aviso).toHaveBeenCalled();
      unmount();
      expect(rt.removeChannel).not.toHaveBeenCalled();
      expect(invalidar).not.toHaveBeenCalled();
    } finally {
      aviso.mockRestore();
    }
  });

  it('o canal criado que falha ao assinar é solto na hora, uma vez só', () => {
    const aviso = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      rt.channel.mockImplementationOnce((nome: string) => {
        const quebrado = {
          nome,
          on: vi.fn(() => quebrado),
          subscribe: vi.fn(() => { throw new Error('assinatura recusada'); }),
        };
        return quebrado as unknown as CanalFalso;
      });
      const { wrapper, invalidar } = cliente();
      const { unmount } = renderHook(() => useHistoricoAoVivo('lead-1'), { wrapper });
      expect(aviso).toHaveBeenCalled();
      expect(rt.removeChannel).toHaveBeenCalledTimes(1);
      unmount();
      expect(rt.removeChannel).toHaveBeenCalledTimes(1);
      expect(invalidar).not.toHaveBeenCalled();
    } finally {
      aviso.mockRestore();
    }
  });
});

describe('useHistoricoDoLead', () => {
  it('toda abertura da aba busca de novo, mesmo com os 60 s de staleTime do app', async () => {
    // Os mesmos padrões do App.tsx: sem o staleTime próprio, a segunda
    // abertura usaria o que veio na primeira.
    const { wrapper } = cliente({ defaultOptions: { queries: { staleTime: 60_000, retry: false, refetchOnWindowFocus: false } } });

    const primeira = renderHook(() => useHistoricoDoLead('lead-1'), { wrapper });
    await waitFor(() => expect(primeira.result.current.isSuccess).toBe(true));
    expect(store.listarHistoricoDoLead).toHaveBeenCalledTimes(1);
    expect(store.listarHistoricoDoLead).toHaveBeenCalledWith('lead-1');
    primeira.unmount();

    const segunda = renderHook(() => useHistoricoDoLead('lead-1'), { wrapper });
    await waitFor(() => expect(store.listarHistoricoDoLead).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(segunda.result.current.isFetching).toBe(false));
  });
});
