// A faixa da etapa atual com o histórico atrasado, agora com o
// useHistoricoDoLead de verdade (o historico-do-negocio.test.tsx troca o hook
// por um de mentira, sem busca de montagem).
//
// O caso: abrir o negócio, fechar; alguém move o cartão e a pessoa abre de
// novo com o histórico velho no cache. A abertura já busca de novo (staleTime
// 0) e mostra o cache enquanto isso. O pedido de novo do atraso não pode
// cancelar essa busca e começar outra: espera a volta dela e só pede se a
// troca nova ainda não veio.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { EventoDoNegocio } from '@/lib/crm';

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));

const store = vi.hoisted(() => ({
  registrarNoHistorico: vi.fn(),
  enviarAnexoDoHistorico: vi.fn(),
  apagarAnexoOrfao: vi.fn(),
  urlDoDocumento: vi.fn(),
  listarHistoricoDoLead: vi.fn(),
}));
vi.mock('@/lib/crm-store', () => store);

const realtime = vi.hoisted(() => {
  const canal: { on: (...a: unknown[]) => unknown; subscribe: (...a: unknown[]) => unknown } = {
    on: () => canal,
    subscribe: () => canal,
  };
  return { canal, channel: vi.fn(() => canal), removeChannel: vi.fn(async () => 'ok') };
});
vi.mock('@/integrations/supabase/client', () => ({
  supabase: { storage: { from: vi.fn() }, channel: realtime.channel, removeChannel: realtime.removeChannel },
  db: () => ({}),
  cal: () => ({}),
}));
vi.mock('@/hooks/use-crm-empresa', () => ({ useCrm: () => ({ empresaId: 'emp-1' }) }));
vi.mock('@/contexts/CrmEscopoContext', () => ({ useEscopo: () => ({ empresaFiltro: null, empresaAlvo: 'emp-1' }) }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: null }) }));
vi.mock('@/lib/operacoes-store', () => ({ meuUsuarioId: vi.fn() }));

import HistoricoDoNegocio from '@/components/crm/HistoricoDoNegocio';

const CHAVE = ['crm', 'leads', 'historico', 'lead-1'];

function troca(id: string, de: string, para: string, quando: string): EventoDoNegocio {
  return {
    id, empresa_id: 'emp-1', lead_id: 'lead-1', tipo: 'etapa', subtipo: null, texto: null, dados: { de, para },
    origem: 'equipe', ocorrida_em: quando, autor_usuario_id: 'u-1', autor_nome: 'Patrícia Nogueira',
    autor_cargo: 'Comercial', transacao: null, fonte: null, fonte_id: null, criado_em: quando,
  };
}

const VELHA = troca('velha', 'novo', 'proposta', '2026-09-29T14:02:00Z');
const NOVA = troca('nova', 'proposta', 'qualificado', '2026-09-29T14:30:00Z');

/** Cada busca fica no ar até o teste responder. */
let respostas: ((v: EventoDoNegocio[]) => void)[] = [];
const buscas = () => store.listarHistoricoDoLead.mock.calls.length;
const umPouco = () => new Promise((r) => setTimeout(r, 50));

/** A segunda abertura da aba: o cache ainda tem só a troca velha; o negócio já está em Qualificado. */
function reabrir() {
  // Os mesmos padrões do App.tsx.
  const qc = new QueryClient({ defaultOptions: { queries: { staleTime: 60_000, retry: false, refetchOnWindowFocus: false } } });
  qc.setQueryData(CHAVE, [VELHA]);
  return render(
    <QueryClientProvider client={qc}>
      <HistoricoDoNegocio
        leadId="lead-1" empresaId="emp-1" valorDoNegocio={null} podeEditar={false}
        etapaAtual="qualificado" etapaDesde="2026-09-29T14:30:00Z"
      />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  respostas = [];
  store.listarHistoricoDoLead.mockImplementation(() => new Promise<EventoDoNegocio[]>((r) => { respostas.push(r); }));
});

describe('HistoricoDoNegocio: o histórico atrasado com a busca da abertura no ar', () => {
  it('não cancela a busca da abertura: ela traz a troca nova e fica uma busca só', async () => {
    reabrir();
    await waitFor(() => expect(buscas()).toBe(1));
    await umPouco();
    // Com o cache velho na tela, o atraso não pede outra busca por cima da que já está no ar.
    expect(buscas()).toBe(1);

    respostas[0]([NOVA, VELHA]);
    await waitFor(() => expect(screen.getByTestId('etapa-atual-desde')).toHaveTextContent('Patrícia Nogueira'));
    await umPouco();
    expect(buscas()).toBe(1);
  });

  it('a busca da abertura volta sem a troca nova: pede de novo uma vez, depois dela', async () => {
    reabrir();
    await waitFor(() => expect(buscas()).toBe(1));
    respostas[0]([VELHA]);
    await waitFor(() => expect(buscas()).toBe(2));

    // A segunda também não trouxe: a faixa fica só com a etapa, sem ficar buscando.
    respostas[1]([VELHA]);
    await umPouco();
    expect(buscas()).toBe(2);
    expect(screen.getByRole('region', { name: 'Etapa atual' })).toHaveTextContent('Qualificado');
    expect(screen.queryByTestId('etapa-atual-desde')).not.toBeInTheDocument();
  });
});
