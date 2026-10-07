// A validação do endereço nas telas: "Esqueci minha senha" e Novo usuário.
//
// PEDIDO DO DONO (15/09/2026): evitar ao máximo e-mail que volta. O servidor é a
// trava de verdade; a tela confere o mesmo endereço antes (validarEndereco) para
// o recado aparecer na hora, com o endereço certo a um clique. Este arquivo
// prova três coisas que um refactor quebraria calado:
//   . endereço que com certeza volta nem chega ao Supabase;
//   . a tela de entrada NUNCA diz se a conta existe (a frase de sucesso é a
//     mesma de antes, e o recado depende só do que foi digitado);
//   . o motivo que só o servidor sabe (DNS, lista de bloqueio) chega ao campo do
//     Novo usuário com a sugestão, em vez de virar um toast genérico.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

const m = vi.hoisted(() => ({
  resetPasswordForEmail: vi.fn(),
  criarUsuario: vi.fn(),
  toastError: vi.fn(),
  toastSuccess: vi.fn(),
}));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: { auth: { resetPasswordForEmail: m.resetPasswordForEmail } },
  cal: () => ({}),
  urlDaTelaDeSenha: (tipo?: string, origem?: string) =>
    `https://regramais.regra3.com.br/redefinir-senha?${new URLSearchParams({ ...(tipo ? { tipo } : {}), ...(origem ? { origem } : {}) })}`,
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ signIn: vi.fn() }) }));
vi.mock('@/hooks/use-barras-escuras', () => ({ useBarrasEscuras: () => undefined }));
vi.mock('sonner', () => ({ toast: { error: m.toastError, success: m.toastSuccess, info: vi.fn(), warning: vi.fn() } }));

// O Novo usuário mora no AdminPage, que carrega todas as telas de
// Configurações. As outras viram nada: aqui só interessa o diálogo.
vi.mock('@/hooks/use-is-admin', () => ({ useIsAdmin: () => ({ isAdmin: true, loading: false }) }));
vi.mock('@/components/TeamManager', () => ({ default: () => null }));
vi.mock('@/components/admin/GruposAcesso', () => ({ default: () => null }));
vi.mock('@/components/admin/ClientesOfertas', () => ({ default: () => null }));
vi.mock('@/components/admin/EmailsAba', () => ({ default: () => null }));
vi.mock('@/components/admin/GrupoAcessoDialog', () => ({ default: () => null }));
vi.mock('@/components/admin/GruposDoUsuarioDialog', () => ({ default: () => null }));
// A situação dos buffets (bloquear, ativar, excluir) não é assunto daqui.
vi.mock('@/lib/buffet-situacao', async (o) => ({ ...(await o<typeof import('@/lib/buffet-situacao')>()), listarSituacaoDosBuffets: vi.fn(async () => []), previaDaExclusao: vi.fn() }));
vi.mock('@/components/admin/GrupoPicker', () => ({
  default: ({ value, onChange }: { value: string; onChange: (v: string) => void }) => (
    <select aria-label="Grupo de acesso" value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">Escolha</option>
      <option value="g1">Organização 2026</option>
    </select>
  ),
}));
vi.mock('@/lib/supabase-store', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/supabase-store')>()),
  getAllOwners: vi.fn(async () => []),
  getAllMembers: vi.fn(async () => []),
  criarUsuario: (...args: unknown[]) => m.criarUsuario(...args),
}));
vi.mock('@/lib/permissoes', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/permissoes')>()),
  listarGrupos: vi.fn(async () => [{ id: 'g1', name: 'Organização 2026', features: ['eventos'] }]),
  getVinculosDosUsuarios: vi.fn(async () => ({})),
}));

const { default: LoginPage } = await import('@/pages/LoginPage');
const { default: AdminPage } = await import('@/pages/AdminPage');
const { MENSAGEM_DO_MOTIVO } = await import('@/lib/email-envio');

const SUCESSO = 'Se este e-mail tiver uma conta, você receberá um link para redefinir a senha.';

function abrirLogin() {
  render(<MemoryRouter><LoginPage /></MemoryRouter>);
  return {
    campo: screen.getByLabelText('E-mail') as HTMLInputElement,
    esqueci: () => fireEvent.click(screen.getByText('Esqueci minha senha')),
  };
}

describe('Esqueci minha senha', () => {
  beforeEach(() => {
    m.resetPasswordForEmail.mockReset();
    m.resetPasswordForEmail.mockResolvedValue({ data: {}, error: null });
  });

  it('domínio de teste (@teste.local): recado na hora e nada vai para o Supabase', () => {
    const { campo, esqueci } = abrirLogin();
    fireEvent.change(campo, { target: { value: 'marinabarbosa.ntnbx@teste.local' } });
    esqueci();
    expect(screen.getByRole('alert')).toHaveTextContent('O domínio .local é de uso interno e não recebe e-mail de fora.');
    expect(screen.queryByText(SUCESSO)).not.toBeInTheDocument();
    expect(m.resetPasswordForEmail).not.toHaveBeenCalled();
  });

  it('gmial.com: sugere o certo, troca com um clique e o pedido sai com ele', async () => {
    const { campo, esqueci } = abrirLogin();
    fireEvent.change(campo, { target: { value: 'MariaSilva@gmial.com ' } });
    esqueci();
    expect(screen.getByRole('alert')).toHaveTextContent('Você quis dizer mariasilva@gmail.com?');
    expect(m.resetPasswordForEmail).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Usar mariasilva@gmail.com' }));
    expect(campo.value).toBe('mariasilva@gmail.com');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    esqueci();
    await waitFor(() => expect(m.resetPasswordForEmail).toHaveBeenCalledWith(
      'mariasilva@gmail.com', { redirectTo: 'https://regramais.regra3.com.br/redefinir-senha?origem=esqueci_senha' },
    ));
    expect(await screen.findByText(SUCESSO)).toBeInTheDocument();
  });

  it('endereço bom: a mesma frase de sempre, que não diz se a conta existe', async () => {
    const { campo, esqueci } = abrirLogin();
    fireEvent.change(campo, { target: { value: 'contato@buffetalegria.com.br' } });
    esqueci();
    expect(await screen.findByRole('status')).toHaveTextContent(SUCESSO);
    expect(screen.queryByRole('button', { name: /^Usar / })).not.toBeInTheDocument();
    expect(m.resetPasswordForEmail).toHaveBeenCalledWith('contato@buffetalegria.com.br', expect.anything());
  });

  it('gm.com: o pedido sai, e o recado lembra de conferir com o certo a um clique', async () => {
    const { campo, esqueci } = abrirLogin();
    fireEvent.change(campo, { target: { value: 'joaopedro@gm.com' } });
    esqueci();
    const recado = await screen.findByRole('status');
    expect(recado).toHaveTextContent(SUCESSO);
    expect(recado).toHaveTextContent('Confira se não era joaopedro@gmail.com.');
    expect(m.resetPasswordForEmail).toHaveBeenCalledWith('joaopedro@gm.com', expect.anything());
    fireEvent.click(screen.getByRole('button', { name: 'Usar joaopedro@gmail.com' }));
    expect(campo.value).toBe('joaopedro@gmail.com');
  });
});

function abrirNovoUsuario() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/admin/usuarios']}>
        <Routes><Route path="/admin/:aba" element={<AdminPage />} /></Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  fireEvent.click(screen.getByTitle('Novo usuário'));
  const campo = screen.getByPlaceholderText('email@exemplo.com') as HTMLInputElement;
  fireEvent.change(screen.getByLabelText('Grupo de acesso'), { target: { value: 'g1' } });
  return { campo, criar: () => fireEvent.click(screen.getByRole('button', { name: 'Criar e enviar convite' })) };
}

describe('Novo usuário', () => {
  beforeEach(() => {
    m.criarUsuario.mockReset();
    m.toastError.mockReset();
    m.toastSuccess.mockReset();
  });

  it('não acende o recado enquanto digita; ao sair do campo mostra o motivo e a troca', () => {
    const { campo, criar } = abrirNovoUsuario();
    fireEvent.change(campo, { target: { value: 'casadearte@hotmial.com' } });
    expect(screen.queryByText(/Você quis dizer/)).not.toBeInTheDocument();

    fireEvent.blur(campo);
    expect(screen.getByText(/Você quis dizer casadearte@hotmail\.com\?/)).toBeInTheDocument();
    expect(campo).toHaveAttribute('aria-invalid', 'true');

    criar();
    expect(m.criarUsuario).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Usar casadearte@hotmail.com' }));
    expect(campo.value).toBe('casadearte@hotmail.com');
    expect(screen.queryByText(/Você quis dizer/)).not.toBeInTheDocument();
  });

  it('tentar criar com endereço de teste mostra o motivo sem ter saído do campo', () => {
    const { campo, criar } = abrirNovoUsuario();
    fireEvent.change(campo, { target: { value: 'novo@regra3.local' } });
    criar();
    expect(screen.getByText('O domínio .local é de uso interno e não recebe e-mail de fora.')).toBeInTheDocument();
    expect(m.criarUsuario).not.toHaveBeenCalled();
  });

  it('o motivo que só o servidor sabe fica colado no campo, com a sugestão', async () => {
    m.criarUsuario.mockRejectedValue(Object.assign(new Error(MENSAGEM_DO_MOTIVO.dominio_nao_existe), {
      codigo: 'dominio_nao_existe', sugestao: null,
    }));
    const { campo, criar } = abrirNovoUsuario();
    fireEvent.change(campo, { target: { value: 'Contato@BuffetQueNaoExiste.com.br' } });
    criar();
    await waitFor(() => expect(m.criarUsuario).toHaveBeenCalledWith({
      name: '', email: 'contato@buffetquenaoexiste.com.br', groupId: 'g1',
    }));
    expect(await screen.findByText(MENSAGEM_DO_MOTIVO.dominio_nao_existe)).toBeInTheDocument();
    expect(m.toastError).not.toHaveBeenCalled();
    // A janela continua aberta, e o recado some quando o e-mail muda.
    fireEvent.change(campo, { target: { value: 'contato@buffetalegria.com.br' } });
    expect(screen.queryByText(MENSAGEM_DO_MOTIVO.dominio_nao_existe)).not.toBeInTheDocument();
  });

  it('erro sem código continua indo para o toast', async () => {
    m.criarUsuario.mockRejectedValue(new Error('Já existe uma conta com esse e-mail.'));
    const { campo, criar } = abrirNovoUsuario();
    fireEvent.change(campo, { target: { value: 'contato@buffetalegria.com.br' } });
    criar();
    await waitFor(() => expect(m.toastError).toHaveBeenCalledWith('Já existe uma conta com esse e-mail.'));
  });

  it('gm.com: aviso com a troca, sem travar a criação', async () => {
    m.criarUsuario.mockResolvedValue({ ok: true, user_id: 'u1', grupo: 'Organização 2026' });
    const { campo, criar } = abrirNovoUsuario();
    fireEvent.change(campo, { target: { value: 'joaopedro@gm.com' } });
    expect(screen.getByText(/Confira se não era joaopedro@gmail\.com\./)).toBeInTheDocument();
    criar();
    await waitFor(() => expect(m.criarUsuario).toHaveBeenCalledWith(expect.objectContaining({ email: 'joaopedro@gm.com' })));
  });
});
