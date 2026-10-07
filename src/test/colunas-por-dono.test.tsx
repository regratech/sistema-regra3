// A janela "Colunas personalizadas" agrupada por dono (pedido do dono em
// 06/10/2026: "organiza melhor pra saber de qual bloco é").
//
// O caso: as colunas "Função", "Quando" e "Resultado / próximo passo" existem
// nos dois pacotes de degustação (individual e coletiva). Na fila única elas
// apareciam duas vezes cada, lado a lado, com o mesmo "Só num pacote".
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { colunaValeNoEvento, grupoDaColuna, type ColunaPersonalizada } from '@/lib/colunas-store';

vi.mock('@/integrations/supabase/client', () => ({ supabase: {}, cal: () => ({}) }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock('@/hooks/use-event-categories', () => ({
  useEventCategories: () => ({ relacionamento: { label: 'Relacionamento' }, comemorativas: { label: 'Ações datas comemorativas' } }),
}));
vi.mock('@/lib/supabase-store', () => ({
  getSuggestedEventsAdmin: vi.fn(async () => [{ id: 'sug-bf', name: 'Black Friday' }]),
}));
vi.mock('@/lib/operacoes-store', () => ({
  getTipos: vi.fn(async () => [{ key: 'social', label: 'Social' }]),
  OPCOES_STATUS_ACAO: [],
}));

const coluna = (c: Partial<ColunaPersonalizada> & Pick<ColunaPersonalizada, 'id' | 'label'>): ColunaPersonalizada => ({
  tipo: 'texto', opcoes: [], escopo: 'ambos', etapas: [], sort_order: 0, active: true, sistema: false, chave: null,
  suggested_event_id: null, operacao_tipo_key: null, pacote_categoria: null, pacote_subcategoria: null,
  evento_id: null, todas_etapas: false, ...c,
});

const salvarOrdemDasColunas = vi.fn(async (_o: unknown) => {});

const COLUNAS: ColunaPersonalizada[] = [
  coluna({ id: 's1', label: 'O que fazer', sistema: true, chave: 'what_to_do', tipo: 'sistema', sort_order: 10 }),
  coluna({ id: 'f-ind', label: 'Função', tipo: 'dropdown', opcoes: ['A', 'B'], sort_order: 20, todas_etapas: true,
    pacote_categoria: 'relacionamento', pacote_subcategoria: 'Degustação individual' }),
  coluna({ id: 'f-col', label: 'Função', tipo: 'dropdown', opcoes: ['A', 'B'], sort_order: 30, todas_etapas: true,
    pacote_categoria: 'relacionamento', pacote_subcategoria: 'Degustação coletiva' }),
  coluna({ id: 's2', label: 'Entrega', sistema: true, chave: 'dias', tipo: 'sistema', sort_order: 40 }),
  coluna({ id: 'g1', label: 'Aprovação da arte', sort_order: 50, etapas: ['Posts', 'Stories'] }),
  coluna({ id: 'bf', label: 'Link do post', sort_order: 60, suggested_event_id: 'sug-bf', etapas: ['Posts'] }),
  coluna({ id: 'op', label: 'Contrato assinado', sort_order: 70, operacao_tipo_key: 'social', todas_etapas: true }),
];

vi.mock('@/lib/colunas-store', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/colunas-store')>()),
  listarColunas: vi.fn(async () => COLUNAS),
  listarEtapas: vi.fn(async () => []),
  nomesDosEventos: vi.fn(async () => ({})),
  salvarOrdemDasColunas: (o: unknown) => salvarOrdemDasColunas(o),
}));

import ColunasPersonalizadasDialog from '@/components/ColunasPersonalizadasDialog';

describe('grupoDaColuna', () => {
  it('sistema e globais juntas; cada pacote, evento, tipo e buffet no seu grupo', () => {
    const chave = (id: string) => grupoDaColuna(COLUNAS.find((c) => c.id === id)!).chave;
    expect(chave('s1')).toBe('todas');
    expect(chave('g1')).toBe('todas');
    expect(chave('f-ind')).not.toBe(chave('f-col'));
    expect(grupoDaColuna(COLUNAS[1]).dono).toBe('pacote');
    expect(chave('bf')).toBe('sugestao|sug-bf');
    expect(chave('op')).toBe('operacao|social');
    expect(grupoDaColuna(coluna({ id: 'x', label: 'x', evento_id: 'ev1' })).chave).toBe('buffet|ev1');
  });
});

describe('a janela agrupada por dono', () => {
  const abrir = () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <ColunasPersonalizadasDialog aberto onFechar={vi.fn()} />
      </QueryClientProvider>,
    );
  };

  it('cada grupo tem o nome do dono, e as duas "Função" ficam cada uma no seu pacote', async () => {
    abrir();
    const individual = (await screen.findByText('Pacote · Relacionamento › Degustação individual')).closest('section')!;
    const coletiva = screen.getByText('Pacote · Relacionamento › Degustação coletiva').closest('section')!;
    expect(within(individual).getByText('Função')).toBeInTheDocument();
    expect(within(coletiva).getByText('Função')).toBeInTheDocument();
    expect(await screen.findByText('Evento sugerido · Black Friday')).toBeInTheDocument();
    expect(await screen.findByText('Tipo de operação · Social')).toBeInTheDocument();
    // O chip antigo, que não dizia de qual pacote, saiu.
    expect(screen.queryByText('Só num pacote')).toBeNull();
  });

  it('as do sistema e as que valem para todos vêm primeiro, no grupo "Em todas as tabelas"', async () => {
    abrir();
    const secoes = await screen.findAllByRole('heading', { level: 4 });
    expect(secoes[0]).toHaveTextContent('Em todas as tabelas');
    const todas = secoes[0].closest('section')!;
    expect(within(todas).getByText('O que fazer')).toBeInTheDocument();
    expect(within(todas).getByText('Entrega')).toBeInTheDocument();
    expect(within(todas).getByText('Aprovação da arte')).toBeInTheDocument();
    expect(within(todas).queryByText('Função')).toBeNull();
  });

  it('cada coluna diz em quais blocos aparece, pelo nome', async () => {
    abrir();
    expect(await screen.findByText('Blocos: Posts, Stories')).toBeInTheDocument();
    expect(screen.getByText('Bloco: Posts')).toBeInTheDocument();
    expect(screen.getAllByText('Todos os blocos').length).toBeGreaterThan(0);
  });
});

describe('aberta pelo botão "Colunas" de um evento', () => {
  // O evento do print: Casamento Antonio, Ações datas comemorativas › Principais.
  const DO_PACOTE_DO_EVENTO = coluna({
    id: 'cp', label: 'Aprovação do cliente', sort_order: 55, todas_etapas: true,
    pacote_categoria: 'comemorativas', pacote_subcategoria: 'Principais',
  });

  const abrirNoEvento = () => {
    COLUNAS.push(DO_PACOTE_DO_EVENTO);
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <ColunasPersonalizadasDialog
          aberto onFechar={vi.fn()} escopoPadrao="campanha"
          noEvento={{ escopo: 'campanha', nome: 'Casamento Antonio', contexto: {
            sugestaoId: null, categoria: 'comemorativas', subcategoria: 'Principais', eventoId: 'ev-antonio',
          } }}
        />
      </QueryClientProvider>,
    );
  };
  afterEach(() => { COLUNAS.splice(COLUNAS.indexOf(DO_PACOTE_DO_EVENTO), 1); });

  it('mostra só as colunas que valem nele: nada das degustações nem de outro evento ou tipo', async () => {
    abrirNoEvento();
    expect(await screen.findByText('Colunas de Casamento Antonio')).toBeInTheDocument();
    expect(await screen.findByText('Pacote · Ações datas comemorativas › Principais')).toBeInTheDocument();
    expect(screen.getByText('Aprovação do cliente')).toBeInTheDocument();
    expect(screen.getByText('O que fazer')).toBeInTheDocument();
    expect(screen.getByText('Aprovação da arte')).toBeInTheDocument();
    expect(screen.queryByText(/Degustação/)).toBeNull();
    expect(screen.queryByText('Função')).toBeNull();
    expect(screen.queryByText('Link do post')).toBeNull();
    expect(screen.queryByText('Contrato assinado')).toBeNull();
  });

  it('reordenar ali renumera o catálogo inteiro, sem embaralhar as colunas escondidas', async () => {
    abrirNoEvento();
    const origem = (await screen.findByText('Aprovação do cliente')).closest('li')!;
    const destino = screen.getByText('O que fazer').closest('li')!;
    // Grupos diferentes: soltar não faz nada.
    fireEvent.dragStart(origem);
    fireEvent.dragOver(destino);
    fireEvent.drop(destino);
    expect(salvarOrdemDasColunas).not.toHaveBeenCalled();

    // Dentro do grupo "Em todas as tabelas": Aprovação da arte sobe acima de Entrega.
    fireEvent.dragStart(screen.getByText('Aprovação da arte').closest('li')!);
    fireEvent.dragOver(screen.getByText('Entrega').closest('li')!);
    fireEvent.drop(screen.getByText('Entrega').closest('li')!);
    await waitFor(() => expect(salvarOrdemDasColunas).toHaveBeenCalledTimes(1));
    const ordens = salvarOrdemDasColunas.mock.calls[0][0] as Array<{ id: string; ordem: number }>;
    // Todas as colunas do catálogo, inclusive as escondidas (degustações, Black Friday, Social).
    expect(ordens.map((o) => o.id)).toEqual(['s1', 'f-ind', 'f-col', 'g1', 's2', 'bf', 'op', 'cp']);
  });
});

describe('colunaValeNoEvento', () => {
  it('pacote e evento sugerido só no evento deles; global pelo módulo', () => {
    const ctx = { sugestaoId: 'sug-bf', categoria: 'comemorativas', subcategoria: 'Principais', eventoId: 'ev1' };
    const vale = (id: string) => colunaValeNoEvento(COLUNAS.find((c) => c.id === id)!, 'campanha', ctx);
    expect(vale('s1')).toBe(true);
    expect(vale('g1')).toBe(true);
    expect(vale('bf')).toBe(true);
    expect(vale('f-ind')).toBe(false);
    expect(vale('op')).toBe(false);
    expect(colunaValeNoEvento(coluna({ id: 'o', label: 'o', escopo: 'operacao' }), 'campanha', ctx)).toBe(false);
  });
});
