// As telas que editam PESSOAS avisam todas as outras. O menu lê a fonte
// (pedido do dono em 29/09/2026, depois de trocar o nome em Meus dados e o
// histórico continuar com o antigo).
//
// O que este teste guarda:
//   1. salvar em Meus dados grava o valor novo em ['profile-me'] e chama o
//      invalidarPessoas; se uma das duas gravações falhar, a tela avisa;
//   2. o campo do nome acompanha o servidor enquanto a pessoa não mexeu nele
//      (antes ele ficava preso no primeiro valor do cache);
//   3. o menu lateral mostra o nome e a foto de calendario.profiles e não os
//      do metadata da sessão (que só vale enquanto a leitura não chega);
//   4. renomear alguém em Minha equipe chama o invalidarPessoas, inclusive
//      quando a gravação falha no meio (o que já foi gravado aparece);
//   5. quem saiu da equipe continua com o nome na ação de operação que era
//      dele, sem ser oferecido a mais ninguém.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() }));
vi.mock('@/hooks/use-abas-do-menu', () => ({ useAbasDoMenu: () => ({ estados: new Map(), carregando: false }), useLigarAba: () => ({ mutate: () => {} }) }));
vi.mock('sonner', () => ({ toast }));

// O banco: a leitura do perfil (com uma trava para segurar a resposta), a
// gravação no perfil e a cópia no login.
const banco = vi.hoisted(() => ({
  perfil: null as { name: string | null; avatar_url: string | null } | null,
  segurar: null as Promise<void> | null,
  erroNaLeitura: null as unknown,
  segurarGravacao: null as Promise<void> | null,
  erroNoPerfil: null as unknown,
  gravacoes: [] as unknown[],
  updateUser: vi.fn(async (_dados: unknown) => ({ data: {}, error: null as unknown })),
}));
vi.mock('@/integrations/supabase/client', () => {
  const profiles = {
    select: () => ({
      eq: () => ({
        maybeSingle: async () => {
          if (banco.segurar) await banco.segurar;
          if (banco.erroNaLeitura) return { data: null, error: banco.erroNaLeitura };
          return { data: banco.perfil, error: null };
        },
      }),
    }),
    update: (patch: Record<string, unknown>) => ({
      eq: async () => {
        if (banco.segurarGravacao) await banco.segurarGravacao;
        // Gravou: a próxima leitura já traz o valor novo, como no banco.
        if (!banco.erroNoPerfil) {
          banco.gravacoes.push(patch);
          banco.perfil = { name: null, avatar_url: null, ...banco.perfil, ...patch };
        }
        return { error: banco.erroNoPerfil };
      },
    }),
  };
  return { cal: () => ({ from: () => profiles }), supabase: { auth: { updateUser: banco.updateUser }, storage: {} } };
});

// O metadata da sessão ficou com o nome antigo: é o caso de quem foi
// renomeado por outra pessoa (o admin, o dono da equipe).
const METADATA_VELHO = { nome: 'Nome Velho do Login', avatar_url: 'https://foto/velha.png' };
const sessao = vi.hoisted(() => ({ metadata: {} as Record<string, unknown> }));
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    user: {
      id: 'u1', email: 'dona@exemplo.com.br', created_at: '2026-01-10T12:00:00Z',
      user_metadata: sessao.metadata,
    },
    signOut: vi.fn(),
  }),
}));
vi.mock('@/hooks/use-acesso', () => ({
  useAcesso: () => ({ isAdmin: false, loading: false, grupos: [], pode: () => true }),
}));
vi.mock('@/lib/permissoes', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/permissoes')>()),
  listarMeuAcesso: vi.fn(async () => []),
}));
vi.mock('@/hooks/use-is-admin', () => ({ useIsAdmin: () => ({ isAdmin: false, loading: false }) }));
vi.mock('@/hooks/use-membership', () => ({ useMembership: () => ({ isMember: false, loading: false }) }));
vi.mock('@/hooks/use-buffet-name', () => ({ useBuffetName: () => null }));

const loja = vi.hoisted(() => ({
  editMember: vi.fn(async (_id: string, _dados: unknown) => undefined),
  getMyMembers: vi.fn(async (_dono: string) => [] as unknown[]),
}));
vi.mock('@/lib/supabase-store', () => ({
  sendRecoveryEmail: vi.fn(),
  getMyMembers: loja.getMyMembers,
  getCargos: vi.fn(async () => []),
  addMember: vi.fn(), deleteMember: vi.fn(), deleteMemberWithLogin: vi.fn(),
  convidarMembro: vi.fn(), bloquearMembro: vi.fn(), liberarMembro: vi.fn(),
  editMember: loja.editMember,
  setMemberRole: vi.fn(), setMemberCargo: vi.fn(), criarCargo: vi.fn(),
}));

// O helper de verdade, espiado: o teste confere que a tela chama E que as
// chaves ficam velhas no cache.
vi.mock('@/lib/cadastro-sync', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/lib/cadastro-sync')>();
  return { ...real, invalidarPessoas: vi.fn(real.invalidarPessoas) };
});

const { default: MeusDadosPage } = await import('@/pages/MeusDadosPage');
const { default: Sidebar } = await import('@/components/Sidebar');
const { default: TeamManager } = await import('@/components/TeamManager');
const { default: ResponsavelPicker } = await import('@/components/ResponsavelPicker');
const { invalidarPessoas } = await import('@/lib/cadastro-sync');

const ESPERA = { timeout: 8000 };
const novoQc = () => new QueryClient({ defaultOptions: { queries: { retry: false } } });

/** Uma resposta do banco que só chega quando o teste solta. */
function segurarLeitura() {
  let soltar = () => {};
  banco.segurar = new Promise<void>((r) => { soltar = r; });
  return () => { banco.segurar = null; soltar(); };
}

/** Uma gravação no perfil que só responde quando o teste solta. */
function segurarGravacao() {
  let soltar = () => {};
  banco.segurarGravacao = new Promise<void>((r) => { soltar = r; });
  return () => { banco.segurarGravacao = null; soltar(); };
}

beforeEach(() => {
  vi.clearAllMocks();
  banco.perfil = { name: 'Nome do Perfil', avatar_url: 'https://foto/nova.png' };
  banco.segurar = null;
  banco.erroNaLeitura = null;
  banco.segurarGravacao = null;
  banco.erroNoPerfil = null;
  banco.gravacoes = [];
  banco.updateUser.mockImplementation(async () => ({ data: {}, error: null }));
  sessao.metadata = { ...METADATA_VELHO };
  loja.editMember.mockImplementation(async () => undefined);
  loja.getMyMembers.mockImplementation(async () => []);
});

describe('Meus dados: salvar o nome', { timeout: 20_000 }, () => {
  const abrir = (qc = novoQc()) => {
    render(<QueryClientProvider client={qc}><MeusDadosPage /></QueryClientProvider>);
    return qc;
  };
  const campo = () => screen.getByPlaceholderText('Seu nome') as HTMLInputElement;
  const salvar = () => fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));

  it('o campo abre com o nome do perfil e não com o do login', async () => {
    abrir();
    await waitFor(() => expect(campo().value).toBe('Nome do Perfil'), ESPERA);
  });

  it("grava o valor novo em ['profile-me'] e avisa todas as telas de pessoas", async () => {
    const qc = novoQc();
    // Telas que mostram a pessoa, já no cache: precisam ficar velhas.
    qc.setQueryData(['crm', 'pessoas-do-buffet', 'emp-1'], []);
    qc.setQueryData(['crm', 'leads', 'historico', 'lead-1'], []);
    qc.setQueryData(['members', 'u1'], []);
    abrir(qc);
    await waitFor(() => expect(campo().value).toBe('Nome do Perfil'), ESPERA);

    fireEvent.change(campo(), { target: { value: '  Nome Novo  ' } });
    salvar();

    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Nome atualizado com sucesso'), ESPERA);
    expect(banco.gravacoes).toEqual([{ name: 'Nome Novo' }]);
    expect(qc.getQueryData<{ name: string }>(['profile-me', 'u1'])?.name).toBe('Nome Novo');
    expect(invalidarPessoas).toHaveBeenCalledWith(qc);
    for (const chave of [['crm', 'pessoas-do-buffet', 'emp-1'], ['crm', 'leads', 'historico', 'lead-1'], ['members', 'u1']]) {
      expect(qc.getQueryState(chave)?.isInvalidated).toBe(true);
    }
    // A cópia do login também vai (os e-mails usam o nome dela).
    expect(banco.updateUser).toHaveBeenCalledWith({ data: { nome: 'Nome Novo' } });
  });

  it('o perfil recusou: avisa em português e não finge que salvou', async () => {
    banco.erroNoPerfil = { message: 'permission denied' };
    const qc = abrir();
    await waitFor(() => expect(campo().value).toBe('Nome do Perfil'), ESPERA);
    fireEvent.change(campo(), { target: { value: 'Nome Novo' } });
    salvar();
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Não foi possível salvar o nome. Tente de novo.'), ESPERA);
    expect(toast.success).not.toHaveBeenCalled();
    expect(invalidarPessoas).not.toHaveBeenCalled();
    expect(qc.getQueryData<{ name: string }>(['profile-me', 'u1'])?.name).toBe('Nome do Perfil');
    expect(banco.updateUser).not.toHaveBeenCalled();
  });

  it('nome de outra pessoa da mesma equipe: o motivo do banco aparece, e nada fica salvo', async () => {
    banco.erroNoPerfil = {
      code: '23505',
      message: 'Já existe outra pessoa com o nome Elias Campolina nesta equipe. Escolha um nome diferente.',
    };
    const qc = abrir();
    await waitFor(() => expect(campo().value).toBe('Nome do Perfil'), ESPERA);
    fireEvent.change(campo(), { target: { value: 'Elias Campolina' } });
    salvar();
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(
      'Já existe outra pessoa com o nome Elias Campolina nesta equipe. Escolha um nome diferente.',
    ), ESPERA);
    expect(invalidarPessoas).not.toHaveBeenCalled();
    expect(qc.getQueryData<{ name: string }>(['profile-me', 'u1'])?.name).toBe('Nome do Perfil');
  });

  it('o login recusou a cópia: o nome fica salvo e a tela diz o que ficou para trás', async () => {
    banco.updateUser.mockImplementation(async () => ({ data: {}, error: { message: 'rede' } }));
    const qc = abrir();
    await waitFor(() => expect(campo().value).toBe('Nome do Perfil'), ESPERA);
    fireEvent.change(campo(), { target: { value: 'Nome Novo' } });
    salvar();
    await waitFor(() => expect(toast.warning).toHaveBeenCalled(), ESPERA);
    expect(toast.warning.mock.calls[0][0]).toBe('O nome foi salvo, mas o login ficou com o antigo.');
    expect(toast.success).not.toHaveBeenCalled();
    expect(invalidarPessoas).toHaveBeenCalledWith(qc);
    expect(qc.getQueryData<{ name: string }>(['profile-me', 'u1'])?.name).toBe('Nome Novo');
  });
});

describe('Meus dados: o campo acompanha o servidor', { timeout: 20_000 }, () => {
  const campo = () => screen.getByPlaceholderText('Seu nome') as HTMLInputElement;

  it('volta à tela com o nome velho no cache: a releitura troca o campo (o defeito de 29/09)', async () => {
    const qc = novoQc();
    qc.setQueryData(['profile-me', 'u1'], { name: 'Nome Antigo no Cache', avatar_url: null });
    const soltar = segurarLeitura();
    render(<QueryClientProvider client={qc}><MeusDadosPage /></QueryClientProvider>);
    await waitFor(() => expect(campo().value).toBe('Nome Antigo no Cache'), ESPERA);
    soltar();
    await waitFor(() => expect(campo().value).toBe('Nome do Perfil'), ESPERA);
  });

  it('quem já mexeu no campo não perde o que digitou quando a releitura chega', async () => {
    const qc = novoQc();
    qc.setQueryData(['profile-me', 'u1'], { name: 'Nome Antigo no Cache', avatar_url: null });
    const soltar = segurarLeitura();
    render(<QueryClientProvider client={qc}><MeusDadosPage /></QueryClientProvider>);
    await waitFor(() => expect(campo().value).toBe('Nome Antigo no Cache'), ESPERA);
    fireEvent.change(campo(), { target: { value: 'Estou digitando' } });
    soltar();
    await waitFor(() => expect(qc.getQueryData<{ name: string }>(['profile-me', 'u1'])?.name).toBe('Nome do Perfil'), ESPERA);
    expect(campo().value).toBe('Estou digitando');
  });

  it('quem continua digitando enquanto grava não perde o texto quando a resposta chega', async () => {
    const qc = novoQc();
    render(<QueryClientProvider client={qc}><MeusDadosPage /></QueryClientProvider>);
    await waitFor(() => expect(campo().value).toBe('Nome do Perfil'), ESPERA);
    fireEvent.change(campo(), { target: { value: 'Nome Novo' } });
    const soltar = segurarGravacao();
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    // A resposta demora e a pessoa segue escrevendo.
    fireEvent.change(campo(), { target: { value: 'Nome Novo Completo' } });
    soltar();
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Nome atualizado com sucesso'), ESPERA);
    expect(banco.gravacoes).toEqual([{ name: 'Nome Novo' }]);
    // O que foi salvo vai para o cache (o menu mostra); o campo fica com o que
    // ela digitou depois, mesmo com a releitura chegando.
    await waitFor(() => expect(qc.getQueryState(['profile-me', 'u1'])?.isInvalidated).toBe(false), ESPERA);
    expect(qc.getQueryData<{ name: string }>(['profile-me', 'u1'])?.name).toBe('Nome Novo');
    expect(campo().value).toBe('Nome Novo Completo');
  });

  it('sem ninguém digitando, o campo fica com o que foi salvo', async () => {
    const qc = novoQc();
    render(<QueryClientProvider client={qc}><MeusDadosPage /></QueryClientProvider>);
    await waitFor(() => expect(campo().value).toBe('Nome do Perfil'), ESPERA);
    fireEvent.change(campo(), { target: { value: '  Nome Novo  ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Nome atualizado com sucesso'), ESPERA);
    expect(campo().value).toBe('Nome Novo');
  });

  it('a leitura do perfil falhou: o campo abre com o nome do login e não vazio', async () => {
    banco.erroNaLeitura = { message: 'rede' };
    render(<QueryClientProvider client={novoQc()}><MeusDadosPage /></QueryClientProvider>);
    await waitFor(() => expect(campo().value).toBe('Nome Velho do Login'), ESPERA);
  });
});

describe('menu lateral: nome e foto da fonte', { timeout: 20_000 }, () => {
  const abrir = (qc = novoQc()) => render(
    <MemoryRouter initialEntries={['/eventos']}>
      <QueryClientProvider client={qc}><Sidebar /></QueryClientProvider>
    </MemoryRouter>,
  );

  it('mostra o nome e a foto de calendario.profiles e não os do metadata', async () => {
    const { container } = abrir();
    await waitFor(() => expect(screen.getAllByText('Nome do Perfil').length).toBeGreaterThan(0), ESPERA);
    expect(screen.queryByText('Nome Velho do Login')).not.toBeInTheDocument();
    const fotos = Array.from(container.querySelectorAll('img')).map((i) => i.getAttribute('src'));
    expect(fotos).toContain('https://foto/nova.png');
    expect(fotos).not.toContain('https://foto/velha.png');
  });

  it('enquanto a leitura não chega, o metadata é a reserva', async () => {
    const soltar = segurarLeitura();
    abrir();
    expect(screen.getAllByText('Nome Velho do Login').length).toBeGreaterThan(0);
    soltar();
    await waitFor(() => expect(screen.getAllByText('Nome do Perfil').length).toBeGreaterThan(0), ESPERA);
  });

  it('carregando sem nome no login: não pisca o pedaço do e-mail nem "Usuário"', async () => {
    sessao.metadata = {};
    const soltar = segurarLeitura();
    abrir();
    expect(screen.queryByText('dona')).not.toBeInTheDocument();
    expect(screen.queryByText('Usuário')).not.toBeInTheDocument();
    soltar();
    await waitFor(() => expect(screen.getAllByText('Nome do Perfil').length).toBeGreaterThan(0), ESPERA);
  });

  it('perfil sem nome e login sem nome: o pedaço do e-mail entra depois que a leitura chega', async () => {
    sessao.metadata = {};
    banco.perfil = { name: null, avatar_url: null };
    abrir();
    await waitFor(() => expect(screen.getAllByText('dona').length).toBeGreaterThan(0), ESPERA);
  });

  it('salvar em Meus dados troca o nome do menu na hora (mesma chave)', async () => {
    const qc = novoQc();
    abrir(qc);
    await waitFor(() => expect(screen.getAllByText('Nome do Perfil').length).toBeGreaterThan(0), ESPERA);
    // É o que o salvar de Meus dados faz no cache.
    qc.setQueryData(['profile-me', 'u1'], { name: 'Nome Salvo Agora', avatar_url: null });
    await waitFor(() => expect(screen.getAllByText('Nome Salvo Agora').length).toBeGreaterThan(0), ESPERA);
  });
});

describe('Minha equipe: renomear avisa todas as telas de pessoas', { timeout: 20_000 }, () => {
  it('salvar a ficha com o nome novo chama o invalidarPessoas', async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
    qc.setQueryData(['members', 'dono-1'], [{
      id: 'm1', owner_id: 'dono-1', member_user_id: null, name: 'Patrícia', email: 'patricia.nogueira@demo.regra3.com.br',
      permissions: { role: 'editor' }, cargo_id: null, created_at: '2026-09-28T17:40:00Z', updated_at: '2026-09-28T17:40:00Z',
    }]);
    qc.setQueryData(['cargos', 'dono-1'], []);
    qc.setQueryData(['crm', 'pessoas-do-buffet', 'emp-1'], []);
    render(<QueryClientProvider client={qc}><TeamManager ownerId="dono-1" /></QueryClientProvider>);

    fireEvent.click(screen.getByTitle('Editar usuário'));
    const ficha = screen.getByRole('dialog');
    fireEvent.change(within(ficha).getAllByRole('textbox')[0], { target: { value: 'Patrícia Nogueira' } });
    fireEvent.click(within(ficha).getByRole('button', { name: 'Salvar' }));

    await waitFor(() => expect(loja.editMember).toHaveBeenCalledWith('m1', { name: 'Patrícia Nogueira', email: 'patricia.nogueira@demo.regra3.com.br' }), ESPERA);
    await waitFor(() => expect(invalidarPessoas).toHaveBeenCalledWith(qc), ESPERA);
    expect(qc.getQueryState(['crm', 'pessoas-do-buffet', 'emp-1'])?.isInvalidated).toBe(true);
    // A tabela da equipe está aberta: ela busca de novo na hora.
    await waitFor(() => expect(loja.getMyMembers).toHaveBeenCalledWith('dono-1'), ESPERA);
  });

  it('a gravação falhou no meio: as telas buscam de novo mesmo assim e a ficha fica aberta', async () => {
    // A editar-membro grava o login, a equipe e as ações, nessa ordem: o erro
    // pode chegar depois de o nome já estar gravado.
    loja.editMember.mockImplementation(async () => { throw new Error('Não foi possível trocar o responsável das ações.'); });
    const patricia = {
      id: 'm1', owner_id: 'dono-1', member_user_id: null, name: 'Patrícia', email: 'patricia.nogueira@demo.regra3.com.br',
      permissions: { role: 'editor' }, cargo_id: null, created_at: '2026-09-28T17:40:00Z', updated_at: '2026-09-28T17:40:00Z',
    };
    loja.getMyMembers.mockImplementation(async () => [patricia]);
    const qc = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
    qc.setQueryData(['members', 'dono-1'], [patricia]);
    qc.setQueryData(['cargos', 'dono-1'], []);
    qc.setQueryData(['crm', 'pessoas-do-buffet', 'emp-1'], []);
    render(<QueryClientProvider client={qc}><TeamManager ownerId="dono-1" /></QueryClientProvider>);

    fireEvent.click(screen.getByTitle('Editar usuário'));
    const ficha = screen.getByRole('dialog');
    fireEvent.change(within(ficha).getAllByRole('textbox')[0], { target: { value: 'Patrícia Nogueira' } });
    fireEvent.click(within(ficha).getByRole('button', { name: 'Salvar' }));

    await waitFor(() => expect(toast.error).toHaveBeenCalled(), ESPERA);
    expect(invalidarPessoas).toHaveBeenCalledWith(qc);
    expect(qc.getQueryState(['crm', 'pessoas-do-buffet', 'emp-1'])?.isInvalidated).toBe(true);
    // Quem digitou não perde a ficha: dá para tentar de novo.
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(within(screen.getByRole('dialog')).getAllByRole('textbox')[0]).toHaveValue('Patrícia Nogueira');
  });
});

describe('operações: quem saiu da equipe continua com o nome na ação', () => {
  // A equipe de operações só tem quem entra no sistema.
  const equipe = [{ id: 'u-ana', nome: 'Ana' }];

  it('o campo mostra o nome que a ação traz e escolher de novo mantém o vínculo', async () => {
    const onChange = vi.fn();
    render(<ResponsavelPicker value="u-aline" pessoas={equipe} nomeAtual="Aline" onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: /Aline \(sem acesso\)/ }));
    fireEvent.click(await screen.findByRole('option', { name: /Aline \(sem acesso\)/ }));
    expect(onChange).toHaveBeenCalledWith('u-aline');
  });

  it('trocar por alguém da equipe grava o id dele', async () => {
    const onChange = vi.fn();
    render(<ResponsavelPicker value="u-aline" pessoas={equipe} nomeAtual="Aline" onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: /Aline \(sem acesso\)/ }));
    fireEvent.click(await screen.findByRole('option', { name: /Ana/ }));
    expect(onChange).toHaveBeenCalledWith('u-ana');
  });

  it('somente leitura também mostra o nome', () => {
    render(<ResponsavelPicker value="u-aline" pessoas={equipe} nomeAtual="Aline" onChange={vi.fn()} canEdit={false} />);
    expect(screen.getByText('Aline (sem acesso)')).toBeInTheDocument();
  });

  it('não é oferecida em outra ação', async () => {
    render(<ResponsavelPicker value="" pessoas={equipe} nomeAtual="" onChange={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /Atribuir/ }));
    expect(await screen.findByRole('option', { name: /Ana/ })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /Aline/ })).not.toBeInTheDocument();
  });
});
