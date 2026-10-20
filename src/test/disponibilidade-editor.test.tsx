// A disponibilidade da agenda na tela (pedido da dona, 19/10/2026).
//
// O que este teste guarda:
//   1. o editor abre no horário comercial para quem nunca salvou, põe e tira
//      período, pinta de vermelho o período que entra em outro e segura o
//      Salvar com "Preencha os campos com borda vermelha";
//   2. Salvar manda a agenda ligada, os horários (fim 00:00 vira 24:00), a
//      duração e a folga para a pessoa certa;
//   3. na ficha do membro (Minha equipe), "Horários livres" abre a
//      disponibilidade da pessoa do Comercial ligada ao membro
//      (usuario.member_id), e o interruptor grava na hora;
//   4. o membro sem pessoa no Comercial mostra "Sem agenda".
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() } }));

// O cliente do banco não entra no teste.
const { clienteFalso } = vi.hoisted(() => {
  const cadeia = (): unknown => new Proxy(() => {}, {
    get: (_a, prop) => (prop === 'then' ? (ok: (v: unknown) => void) => ok({ data: null, error: null }) : cadeia),
    apply: () => cadeia(),
  });
  const c: Record<string, unknown> = { from: () => cadeia(), rpc: () => cadeia(), auth: { getUser: async () => ({ data: { user: null } }) } };
  c.schema = () => c;
  return { clienteFalso: c };
});
vi.mock('@/integrations/supabase/client', () => ({
  supabase: clienteFalso, cal: () => clienteFalso, db: () => clienteFalso, urlDaTelaDeSenha: () => '',
}));

// O banco da disponibilidade é de mentira; as regras puras são as de verdade.
const banco = vi.hoisted(() => ({
  obterDisponibilidade: vi.fn(async (_id: string) => null as unknown),
  salvarDisponibilidade: vi.fn(async (id: string, dados: Record<string, unknown>, empresa?: string | null) => ({
    usuario_id: id, empresa_id: empresa ?? '', ...dados,
  })),
  pessoaDoMembro: vi.fn(async (_m: string) => null as unknown),
}));
vi.mock('@/lib/disponibilidade', async (original) => ({
  ...(await original<typeof import('@/lib/disponibilidade')>()),
  obterDisponibilidade: banco.obterDisponibilidade,
  salvarDisponibilidade: banco.salvarDisponibilidade,
  pessoaDoMembro: banco.pessoaDoMembro,
  listarDisponibilidades: vi.fn(async () => []),
}));

// Minha equipe: o que a ficha precisa e nada mais.
vi.mock('@/lib/supabase-store', () => ({
  getMyMembers: vi.fn(async () => []),
  getCargos: vi.fn(async () => []),
  addMember: vi.fn(), deleteMember: vi.fn(), deleteMemberWithLogin: vi.fn(),
  convidarMembro: vi.fn(), bloquearMembro: vi.fn(), liberarMembro: vi.fn(),
  editMember: vi.fn(), sendRecoveryEmail: vi.fn(), setMemberRole: vi.fn(),
  setMemberCargo: vi.fn(), criarCargo: vi.fn(),
}));
vi.mock('@/hooks/use-is-admin', () => ({ useIsAdmin: () => ({ isAdmin: false, loading: false }) }));
vi.mock('@/components/conversas/NivelDeConversas', () => ({ default: () => null }));

import DisponibilidadeEditor from '@/components/crm/DisponibilidadeEditor';
import TeamManager from '@/components/TeamManager';

const comCliente = (ui: ReactNode, qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })) =>
  render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);

const linhaDoDia = (dia: number) => document.querySelector(`[data-dia-semana="${dia}"]`) as HTMLElement;
const salvar = () => screen.getByRole('button', { name: 'Salvar' });
const digitar = (rotulo: string, valor: string, indice = 0) =>
  fireEvent.change(screen.getAllByLabelText(rotulo)[indice], { target: { value: valor } });

beforeEach(() => {
  vi.clearAllMocks();
  banco.obterDisponibilidade.mockResolvedValue(null);
  banco.pessoaDoMembro.mockResolvedValue(null);
});

describe('Editor da disponibilidade', { timeout: 60_000 }, () => {
  it('abre no horário comercial, põe e tira período e segura o Salvar com período sobreposto', async () => {
    comCliente(<DisponibilidadeEditor usuarioId="u-1" empresaId="emp-1" />);

    // Quem nunca salvou começa em segunda a sexta, 9h às 18h.
    await screen.findByLabelText('Início do período de Segunda');
    expect(within(linhaDoDia(1)).getAllByRole('textbox').map((i) => (i as HTMLInputElement).value)).toEqual(['09:00', '18:00']);
    expect(within(linhaDoDia(0)).getByText('Indisponível')).toBeInTheDocument();
    expect(within(linhaDoDia(6)).getByText('Indisponível')).toBeInTheDocument();
    expect(salvar()).toBeEnabled();

    // Mais um período na segunda, que entra no das 9h às 18h.
    fireEvent.click(screen.getByRole('button', { name: 'Mais um período em Segunda' }));
    expect(within(linhaDoDia(1)).getAllByRole('textbox')).toHaveLength(4);
    digitar('Início do período de Segunda', '1700', 1);
    const periodos = linhaDoDia(1).querySelectorAll('[data-periodo]');
    expect(periodos[0].getAttribute('data-problema')).toBe('sobreposto');
    expect(periodos[1].getAttribute('data-problema')).toBe('sobreposto');
    expect(periodos[1].querySelector('div.\\[\\&_input\\.glass-input\\]\\:\\!border-destructive')).not.toBeNull();
    expect(salvar()).toBeDisabled();
    expect(salvar().getAttribute('title')).toBe('Preencha os campos com borda vermelha');

    // Fim antes do início também segura.
    digitar('Início do período de Segunda', '2200', 1);
    digitar('Fim do período de Segunda', '2100', 1);
    expect(linhaDoDia(1).querySelectorAll('[data-periodo]')[1].getAttribute('data-problema')).toBe('fim_antes');
    expect(salvar()).toBeDisabled();

    // Tirar o período errado libera.
    fireEvent.click(within(linhaDoDia(1)).getAllByRole('button', { name: 'Tirar o período de Segunda' })[1]);
    expect(within(linhaDoDia(1)).getAllByRole('textbox')).toHaveLength(2);
    expect(salvar()).toBeEnabled();

    // Tirar o último período desliga o dia.
    fireEvent.click(within(linhaDoDia(1)).getByRole('button', { name: 'Tirar o período de Segunda' }));
    expect(within(linhaDoDia(1)).getByText('Indisponível')).toBeInTheDocument();
  });

  it('salva a agenda ligada, os horários, a duração e a folga da pessoa', async () => {
    const onSalvo = vi.fn();
    comCliente(<DisponibilidadeEditor usuarioId="u-1" empresaId="emp-1" onSalvo={onSalvo} />);
    await screen.findByLabelText('Início do período de Segunda');

    fireEvent.click(screen.getByRole('switch', { name: 'Agenda ligada para o agente' }));
    // Sábado das 08:00 à meia-noite (00:00 no fim quer dizer até o fim do dia).
    fireEvent.click(screen.getByRole('switch', { name: 'Sábado com horário livre' }));
    digitar('Início do período de Sábado', '0800');
    digitar('Fim do período de Sábado', '0000');
    // Sexta só de manhã e de tarde, com intervalo.
    digitar('Fim do período de Sexta', '1200');
    fireEvent.click(screen.getByRole('button', { name: 'Mais um período em Sexta' }));
    digitar('Início do período de Sexta', '1400', 1);
    digitar('Fim do período de Sexta', '1800', 1);

    await act(async () => { fireEvent.click(salvar()); });
    await waitFor(() => expect(banco.salvarDisponibilidade).toHaveBeenCalledTimes(1));
    const [id, dados, empresa] = banco.salvarDisponibilidade.mock.calls[0];
    expect(id).toBe('u-1');
    expect(empresa).toBe('emp-1');
    expect(dados).toEqual({
      agenda_ligada: true,
      horarios: [
        { dia: 1, inicio: '09:00', fim: '18:00' },
        { dia: 2, inicio: '09:00', fim: '18:00' },
        { dia: 3, inicio: '09:00', fim: '18:00' },
        { dia: 4, inicio: '09:00', fim: '18:00' },
        { dia: 5, inicio: '09:00', fim: '12:00' },
        { dia: 5, inicio: '14:00', fim: '18:00' },
        { dia: 6, inicio: '08:00', fim: '24:00' },
      ],
      duracao_min: 60,
      intervalo_min: 0,
    });
    await waitFor(() => expect(onSalvo).toHaveBeenCalled());
  });

  it('abre com o que já foi salvo e copia o primeiro dia para os outros ligados', async () => {
    banco.obterDisponibilidade.mockResolvedValue({
      usuario_id: 'u-1', empresa_id: 'emp-1', agenda_ligada: true, duracao_min: 30, intervalo_min: 15,
      horarios: [
        { dia: 1, inicio: '08:00', fim: '11:00' },
        { dia: 1, inicio: '13:00', fim: '17:00' },
        { dia: 3, inicio: '10:00', fim: '12:00' },
      ],
    });
    comCliente(<DisponibilidadeEditor usuarioId="u-1" />);
    await screen.findByLabelText('Início do período de Quarta');
    expect(screen.getByRole('switch', { name: 'Agenda ligada para o agente' })).toHaveAttribute('data-state', 'checked');
    expect(within(linhaDoDia(2)).getByText('Indisponível')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Copiar para todos os dias/ }));
    expect(within(linhaDoDia(3)).getAllByRole('textbox').map((i) => (i as HTMLInputElement).value))
      .toEqual(['08:00', '11:00', '13:00', '17:00']);
    // O dia desligado continua desligado.
    expect(within(linhaDoDia(2)).getByText('Indisponível')).toBeInTheDocument();

    await act(async () => { fireEvent.click(salvar()); });
    await waitFor(() => expect(banco.salvarDisponibilidade).toHaveBeenCalled());
    expect(banco.salvarDisponibilidade.mock.calls[0][1]).toMatchObject({ duracao_min: 30, intervalo_min: 15 });
  });
});

describe('Ficha do membro: a linha Agenda', { timeout: 60_000 }, () => {
  const DONO = 'dono-1';
  const membro = (id: string, name: string) => ({
    id, owner_id: DONO, member_user_id: `u-${id}`, name, email: `${id}@demo.regra3.com.br`,
    permissions: { role: 'editor' }, cargo_id: null,
    created_at: '2026-09-28T17:40:00Z', updated_at: '2026-09-28T17:43:46Z',
  });

  function montar() {
    const qc = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
    qc.setQueryData(['members', DONO], [membro('m1', 'Patrícia Nogueira'), membro('m2', 'Elias Campolina')]);
    qc.setQueryData(['cargos', DONO], []);
    banco.pessoaDoMembro.mockImplementation(async (m: string) => (m === 'm1'
      ? { id: 'u-patricia', nome: 'Patrícia Nogueira', empresa_id: 'emp-1' }
      : null));
    return comCliente(<TeamManager ownerId={DONO} />, qc);
  }

  const abrirFicha = (nome: string) => {
    const linha = screen.getAllByText(nome)[0].closest('tr') as HTMLElement;
    fireEvent.click(within(linha).getByTitle('Editar usuário'));
  };

  it('"Horários livres" abre a disponibilidade da pessoa do Comercial ligada ao membro', async () => {
    montar();
    abrirFicha('Patrícia Nogueira');

    fireEvent.click(await screen.findByRole('button', { name: /Horários livres/ }));
    expect(banco.pessoaDoMembro).toHaveBeenCalledWith('m1');
    expect(await screen.findByText('Disponibilidade de Patrícia Nogueira')).toBeInTheDocument();
    await screen.findByLabelText('Início do período de Segunda');
    expect(banco.obterDisponibilidade).toHaveBeenCalledWith('u-patricia');

    await act(async () => { fireEvent.click(salvar()); });
    await waitFor(() => expect(banco.salvarDisponibilidade).toHaveBeenCalled());
    expect(banco.salvarDisponibilidade.mock.calls[0][0]).toBe('u-patricia');
    expect(banco.salvarDisponibilidade.mock.calls[0][2]).toBe('emp-1');
  });

  it('o interruptor grava na hora quando já há horário salvo', async () => {
    banco.obterDisponibilidade.mockResolvedValue({
      usuario_id: 'u-patricia', empresa_id: 'emp-1', agenda_ligada: false, duracao_min: 45, intervalo_min: 0,
      horarios: [{ dia: 2, inicio: '10:00', fim: '16:00' }],
    });
    montar();
    abrirFicha('Patrícia Nogueira');
    await screen.findByRole('button', { name: /Horários livres/ });
    // Espera a disponibilidade chegar antes de ligar.
    await waitFor(() => expect(banco.obterDisponibilidade).toHaveBeenCalledWith('u-patricia'));
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });

    await act(async () => { fireEvent.click(screen.getByRole('switch', { name: 'Agenda ligada para o agente' })); });
    await waitFor(() => expect(banco.salvarDisponibilidade).toHaveBeenCalledTimes(1));
    expect(banco.salvarDisponibilidade).toHaveBeenCalledWith('u-patricia', {
      agenda_ligada: true, horarios: [{ dia: 2, inicio: '10:00', fim: '16:00' }], duracao_min: 45, intervalo_min: 0,
    }, 'emp-1');
  });

  it('sem horário salvo, ligar abre os horários com a agenda já ligada', async () => {
    montar();
    abrirFicha('Patrícia Nogueira');
    await screen.findByRole('button', { name: /Horários livres/ });
    await waitFor(() => expect(banco.obterDisponibilidade).toHaveBeenCalledWith('u-patricia'));
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });

    fireEvent.click(screen.getByRole('switch', { name: 'Agenda ligada para o agente' }));
    expect(await screen.findByText('Disponibilidade de Patrícia Nogueira')).toBeInTheDocument();
    expect(banco.salvarDisponibilidade).not.toHaveBeenCalled();
    const dialogo = screen.getByRole('dialog', { name: /Disponibilidade de Patrícia/ });
    await within(dialogo).findByLabelText('Início do período de Segunda');
    expect(within(dialogo).getByRole('switch', { name: 'Agenda ligada para o agente' })).toHaveAttribute('data-state', 'checked');
  });

  it('o membro sem pessoa no Comercial mostra "Sem agenda"', async () => {
    montar();
    abrirFicha('Elias Campolina');
    expect(await screen.findByText('Sem agenda')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Horários livres/ })).toBeNull();
  });
});
