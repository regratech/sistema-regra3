// O funil em lista (pedido do dono, 28/09/2026): a tabela ordena pelas
// colunas, a linha abre o negócio e a etapa troca pela própria linha.
//
// Desde 06/10/2026 a ordem escolhida mora no banco (crm.funil-lista): a do
// usuário, senão a do admin para todos, senão a do funil.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Lead } from '@/lib/crm';

// A ordem guardada (calendario.ordem_tabelas): o RLS devolveria só a linha de
// quem está logado e a do admin.
const banco = vi.hoisted(() => ({
  ordens: [] as Array<{ tabela: string; user_id: string | null; coluna: string; asc: boolean }>,
  rpc: vi.fn(async (_nome: string, _args: Record<string, unknown>) => ({ data: null, error: null })),
}));
vi.mock('@/integrations/supabase/client', () => {
  const cliente = {
    from: () => ({
      select: () => ({
        eq: async (_coluna: string, tabela: string) => ({
          data: banco.ordens.filter((o) => o.tabela === tabela), error: null,
        }),
      }),
    }),
    rpc: (nome: string, args: Record<string, unknown>) => banco.rpc(nome, args),
  };
  return { supabase: cliente, cal: () => cliente, db: () => cliente };
});
const papel = vi.hoisted(() => ({ admin: false }));
vi.mock('@/hooks/use-is-admin', () => ({ useIsAdmin: () => ({ isAdmin: papel.admin, loading: false }) }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const { default: ListaDoFunil } = await import('@/components/crm/ListaDoFunil');
type ProximoDaLista = import('@/components/crm/ListaDoFunil').ProximoDaLista;

beforeEach(() => {
  banco.ordens = [];
  banco.rpc.mockClear();
  papel.admin = false;
});

const HOJE = new Date().toISOString();
const DIAS_ATRAS = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();

function lead(p: Partial<Lead> & { id: string }): Lead {
  return {
    empresa_id: 'emp-1', cliente_id: 'cli-' + p.id, tipo_evento_id: null, etapa_funil: 'novo',
    titulo: null, data_desejada: null, pax_estimado: null, valor_estimado: null,
    responsavel_usuario_id: null, local_evento: null, observacoes: null, motivo_perda: null,
    motivo_perda_outro: null, tipo_evento_outro: null, ordem: 0,
    etapa_alterada_em: HOJE, criado_em: HOJE, atualizado_em: HOJE, cliente: null,
    ...p,
  };
}

const LEADS: Lead[] = [
  lead({ id: 'a', titulo: 'Casamento Ana', etapa_funil: 'negociacao', data_desejada: '2027-03-10', valor_estimado: 30000,
    cliente: { id: 'c1', nome: 'Ana Souza', telefone: null, origem: null } }),
  lead({ id: 'b', titulo: 'Festa Bruno', etapa_funil: 'novo', data_desejada: '2026-12-01', valor_estimado: 8000, pax_estimado: 80 }),
  lead({ id: 'c', titulo: 'Coquetel Clara', etapa_funil: 'novo', data_desejada: '2026-11-05', valor_estimado: null,
    etapa_alterada_em: DIAS_ATRAS(20) }),
  lead({ id: 'd', titulo: 'Bodas Dora', etapa_funil: 'fechado', data_desejada: '2027-01-20', valor_estimado: 50000 }),
];

function montar(extra: Partial<Parameters<typeof ListaDoFunil>[0]> = {}) {
  const onAbrir = vi.fn();
  const onMudarEtapa = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ListaDoFunil
        leads={LEADS}
        proximos={new Map<string, ProximoDaLista>()}
        buffetDe={() => null}
        diasAlerta={7}
        podeEditar
        onAbrir={onAbrir}
        onMudarEtapa={onMudarEtapa}
        {...extra}
      />
    </QueryClientProvider>,
  );
  return { onAbrir, onMudarEtapa };
}

/** Os títulos na ordem em que as linhas aparecem. */
const ordemNaTela = () =>
  screen.getAllByRole('row').slice(1).map((r) => within(r).getAllByText(/Casamento|Festa|Coquetel|Bodas/)[0].textContent);

const cabecalho = (nome: string) => screen.getByRole('button', { name: new RegExp(`^${nome}`, 'i') });

describe('ListaDoFunil', () => {
  it('abre na ordem do funil, e na mesma etapa o evento mais próximo vem primeiro', async () => {
    montar();
    await waitFor(() => expect(ordemNaTela()).toEqual(['Coquetel Clara', 'Festa Bruno', 'Casamento Ana', 'Bodas Dora']));
  });

  it('o cabeçalho ordena pela coluna e o segundo clique inverte', async () => {
    montar();
    fireEvent.click(cabecalho('Valor'));
    // Sem valor vai para o fim nos dois sentidos.
    await waitFor(() => expect(ordemNaTela()).toEqual(['Festa Bruno', 'Casamento Ana', 'Bodas Dora', 'Coquetel Clara']));
    fireEvent.click(cabecalho('Valor'));
    await waitFor(() => expect(ordemNaTela()).toEqual(['Bodas Dora', 'Casamento Ana', 'Festa Bruno', 'Coquetel Clara']));
    fireEvent.click(cabecalho('Negócio'));
    await waitFor(() => expect(ordemNaTela()).toEqual(['Bodas Dora', 'Casamento Ana', 'Coquetel Clara', 'Festa Bruno']));
  });

  it('mostra cliente, data, convidados e valor do negócio', () => {
    montar();
    const linha = screen.getAllByRole('row').find((r) => r.textContent?.includes('Casamento Ana'))!;
    expect(within(linha).getByText('Ana Souza')).toBeInTheDocument();
    expect(within(linha).getAllByText('10/03/2027').length).toBeGreaterThan(0);
    expect(within(linha).getAllByText('R$ 30.000,00').length).toBeGreaterThan(0);
    const bruno = screen.getAllByRole('row').find((r) => r.textContent?.includes('Festa Bruno'))!;
    expect(within(bruno).getByText('80 convidados')).toBeInTheDocument();
  });

  it('clicar na linha abre o negócio', () => {
    const { onAbrir } = montar();
    fireEvent.click(screen.getByText('Festa Bruno'));
    expect(onAbrir).toHaveBeenCalledWith(expect.objectContaining({ id: 'b' }));
  });

  it('a etapa troca pela linha, sem abrir o negócio, um passo por vez', () => {
    const { onAbrir, onMudarEtapa } = montar();
    const [gatilho] = screen.getAllByRole('button', { name: 'Etapa: Negociação. Trocar a etapa' });
    fireEvent.click(gatilho);
    expect(onAbrir).not.toHaveBeenCalled();
    fireEvent.keyDown(gatilho, { key: 'Enter' });
    const menu = screen.getByRole('menu');
    // Só a seguinte, as anteriores (a degustação é opcional) e o Perdido.
    expect(within(menu).getAllByRole('menuitem').map((m) => m.textContent)).toEqual([
      'Fechado', 'Degustação ou visita', 'Qualificado', 'Marcar como perdido',
    ]);
    expect(within(menu).getByText('Avançar para')).toBeInTheDocument();
    expect(within(menu).getByText('Voltar para')).toBeInTheDocument();
    expect(within(menu).queryByRole('menuitem', { name: 'Novo lead' })).toBeNull();
    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Fechado' }));
    expect(onMudarEtapa).toHaveBeenCalledWith(expect.objectContaining({ id: 'a' }), 'fechado');
    expect(onAbrir).not.toHaveBeenCalled();
  });

  it('de Novo lead só vai para Cardápio e orçamento ou Perdido', () => {
    const { onMudarEtapa } = montar();
    const [gatilho] = screen.getAllByRole('button', { name: 'Etapa: Novo lead. Trocar a etapa' });
    fireEvent.keyDown(gatilho, { key: 'Enter' });
    const menu = screen.getByRole('menu');
    expect(within(menu).getAllByRole('menuitem').map((m) => m.textContent)).toEqual([
      'Cardápio e orçamento', 'Marcar como perdido',
    ]);
    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Marcar como perdido' }));
    expect(onMudarEtapa).toHaveBeenCalledWith(expect.anything(), 'perdido');
  });

  it('o negócio perdido reabre onde estava quando foi perdido', () => {
    const perdido = lead({ id: 'p', titulo: 'Bodas Perdidas', etapa_funil: 'perdido' });
    const { onMudarEtapa } = montar({ leads: [perdido], voltas: new Map([['p', 'visita']]) });
    const [gatilho] = screen.getAllByRole('button', { name: 'Etapa: Perdido. Trocar a etapa' });
    fireEvent.keyDown(gatilho, { key: 'Enter' });
    const menu = screen.getByRole('menu');
    expect(within(menu).getByText('Reabrir em')).toBeInTheDocument();
    expect(within(menu).getAllByRole('menuitem').map((m) => m.textContent)).toEqual(['Degustação ou visita']);
    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Degustação ou visita' }));
    expect(onMudarEtapa).toHaveBeenCalledWith(expect.objectContaining({ id: 'p' }), 'visita');
  });

  it('quem só lê vê a etapa, mas não tem o menu para trocar', () => {
    montar({ podeEditar: false });
    expect(screen.queryAllByRole('button', { name: /Trocar a etapa/ })).toHaveLength(0);
    expect(screen.getAllByText('Negociação').length).toBeGreaterThan(0);
  });

  it('parado há mais dias que o alerta acende em terracota', () => {
    montar();
    const clara = screen.getAllByRole('row').find((r) => r.textContent?.includes('Coquetel Clara'))!;
    const [dias] = within(clara).getAllByTitle('Parado há 20 dia(s) nesta etapa');
    expect(dias).toHaveClass('text-warning');
    const bruno = screen.getAllByRole('row').find((r) => r.textContent?.includes('Festa Bruno'))!;
    expect(within(bruno).getAllByTitle('Parado há 0 dia(s) nesta etapa')[0]).not.toHaveClass('text-warning');
  });

  it('agenda: o próximo compromisso, o atrasado em destaque, e "Nada na agenda" sem destaque', () => {
    montar({
      proximos: new Map<string, ProximoDaLista>([
        ['a', { texto: 'Ligar amanhã 10:00', atrasado: false, inicio: '2026-09-29T13:00:00Z' }],
        ['b', { texto: 'Degustação 25/09', atrasado: true, inicio: '2026-09-25T20:00:00Z' }],
      ]),
    });
    const linha = (t: string) => screen.getAllByRole('row').find((r) => r.textContent?.includes(t))!;
    expect(within(linha('Casamento Ana')).getAllByText('Ligar amanhã 10:00').length).toBeGreaterThan(0);
    const atrasado = within(linha('Festa Bruno')).getAllByText(/Atrasado: Degustação 25\/09/)[0];
    expect(atrasado.closest('.text-destructive')).not.toBeNull();
    const nada = within(linha('Coquetel Clara')).getAllByText('Nada na agenda')[0];
    expect(nada).not.toHaveClass('text-destructive');
    // Negócio fechado não pede agenda.
    expect(within(linha('Bodas Dora')).queryByText('Nada na agenda')).not.toBeInTheDocument();
  });

  it('ordena pela agenda: o compromisso mais cedo primeiro, sem compromisso no fim', async () => {
    montar({
      proximos: new Map<string, ProximoDaLista>([
        ['a', { texto: 'Ligar', atrasado: false, inicio: '2026-09-29T13:00:00Z' }],
        ['b', { texto: 'Degustação', atrasado: true, inicio: '2026-09-25T20:00:00Z' }],
      ]),
    });
    fireEvent.click(cabecalho('Agenda'));
    await waitFor(() => expect(ordemNaTela().slice(0, 2)).toEqual(['Festa Bruno', 'Casamento Ana']));
  });

  it('enquanto a agenda carrega, a coluna fica vazia em vez de dizer "Nada na agenda"', () => {
    montar({ proximos: undefined });
    expect(screen.queryByText('Nada na agenda')).not.toBeInTheDocument();
  });

  it('com mais de um buffet na tela, cada linha diz de qual buffet é', () => {
    montar({ buffetDe: () => 'Casa de Arte' });
    expect(screen.getAllByText('Casa de Arte')).toHaveLength(LEADS.length);
  });
});

describe('ListaDoFunil: a ordem guardada', () => {
  const salvou = () => banco.rpc.mock.calls.filter(([nome]) => nome === 'salvar_ordem_tabela').map(([, args]) => args);
  const voltar = () => screen.queryByRole('button', { name: 'Voltar à ordem padrão' });

  it('quem não escolheu vê a ordem que o admin escolheu para todos', async () => {
    banco.ordens = [{ tabela: 'crm.funil-lista', user_id: null, coluna: 'valor', asc: false }];
    montar();
    await waitFor(() => expect(ordemNaTela()).toEqual(['Bodas Dora', 'Casamento Ana', 'Festa Bruno', 'Coquetel Clara']));
    expect(voltar()).toBeNull();
  });

  it('o clique do usuário grava a dele e aparece o "Voltar à ordem padrão"', async () => {
    banco.ordens = [{ tabela: 'crm.funil-lista', user_id: null, coluna: 'valor', asc: false }];
    montar();
    await waitFor(() => expect(ordemNaTela()[0]).toBe('Bodas Dora'));
    fireEvent.click(cabecalho('Negócio'));
    await waitFor(() => expect(ordemNaTela()).toEqual(['Bodas Dora', 'Casamento Ana', 'Coquetel Clara', 'Festa Bruno']));
    await waitFor(() => expect(salvou()).toEqual([
      { _tabela: 'crm.funil-lista', _coluna: 'negocio', _asc: true, _padrao: false },
    ]));
    await waitFor(() => expect(voltar()).toBeInTheDocument());
  });

  it('a escolha do usuário vence a do admin, e voltar apaga a dele', async () => {
    banco.ordens = [
      { tabela: 'crm.funil-lista', user_id: null, coluna: 'valor', asc: false },
      { tabela: 'crm.funil-lista', user_id: 'eu', coluna: 'data', asc: true },
    ];
    montar();
    await waitFor(() => expect(ordemNaTela()).toEqual(['Coquetel Clara', 'Festa Bruno', 'Bodas Dora', 'Casamento Ana']));
    fireEvent.click(voltar()!);
    expect(banco.rpc).toHaveBeenCalledWith('limpar_ordem_tabela', { _tabela: 'crm.funil-lista' });
    await waitFor(() => expect(ordemNaTela()).toEqual(['Bodas Dora', 'Casamento Ana', 'Festa Bruno', 'Coquetel Clara']));
    expect(voltar()).toBeNull();
  });

  it('abaixo do xl o "Ordenar" da ponta oferece todas as colunas e marca a da ordem que vale', async () => {
    banco.ordens = [{ tabela: 'crm.funil-lista', user_id: null, coluna: 'agenda', asc: true }];
    montar();
    // Sem o "voltar", a ponta some na tela larga, onde todas as colunas aparecem.
    const ponta = () => document.querySelectorAll('thead th')[5];
    expect(ponta()).toHaveClass('xl:hidden');
    screen.getAllByRole('row').slice(1).forEach((r) => expect(r.querySelectorAll('td')[5]).toHaveClass('xl:hidden'));

    fireEvent.keyDown(screen.getByRole('button', { name: 'Ordenar' }), { key: 'Enter' });
    const menu = await screen.findByRole('menu');
    expect(within(menu).getAllByRole('menuitem').map((m) => m.textContent)).toEqual(['Negócio', 'Etapa', 'Evento', 'Valor', 'Agenda']);
    await waitFor(() => expect(within(menu).getByRole('menuitem', { name: /Agenda/ })).toHaveAttribute('aria-current', 'true'));
    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Valor' }));
    await waitFor(() => expect(ordemNaTela()).toEqual(['Festa Bruno', 'Casamento Ana', 'Bodas Dora', 'Coquetel Clara']));
    await waitFor(() => expect(salvou()).toEqual([
      { _tabela: 'crm.funil-lista', _coluna: 'valor', _asc: true, _padrao: false },
    ]));
    // Com o "voltar", a ponta fica também na tela larga.
    await waitFor(() => expect(voltar()).toBeInTheDocument());
    expect(ponta()).not.toHaveClass('xl:hidden');
  });

  it('o admin clicando grava o padrão de todos', async () => {
    papel.admin = true;
    montar();
    fireEvent.click(cabecalho('Evento'));
    await waitFor(() => expect(salvou()).toEqual([
      { _tabela: 'crm.funil-lista', _coluna: 'data', _asc: true, _padrao: true },
    ]));
    expect(voltar()).toBeNull();
  });
});
