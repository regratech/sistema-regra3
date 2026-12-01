// Prazo vencido = sem acesso ao sistema (decisão do dono de 16/09/2026).
//
// O login já barrava; aqui fica a sessão que já estava aberta: o acesso é
// relido ao voltar para a aba, ao navegar e no instante do vencimento, e a conta
// comum que venceu sai do sistema e lê a data no login, sem nome de grupo. O
// admin, quem tem acesso vigente e uma falha de rede não derrubam ninguém.
//
// As rotas são as de verdade (AppRoutes com o AuthProvider de verdade); o
// Supabase é um banco de mentira que responde pelo relógio, como o `now()`.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider, focusManager } from '@tanstack/react-query';
import { MemoryRouter, useLocation, useNavigate, useParams } from 'react-router-dom';
import { diaDoVencimento } from '@/lib/permissoes';

const m = vi.hoisted(() => {
  const banco = {
    admin: false,
    /** A conta tem vínculo a um grupo com tela. */
    temGrupo: true,
    /** Fim do vínculo (ms). null = sem prazo. */
    fim: null as number | null,
    /**
     * Prazo contado a partir da primeira leitura (ms): garante que a primeira
     * resposta é de antes do vencimento, mesmo com a máquina lenta.
     */
    venceDepoisDaPrimeiraLeitura: null as number | null,
    statusFalha: false,
    signOutFalha: false,
    /** Demora de meu_acesso (ms): a leitura ainda carregando. */
    atrasoDoAcesso: 0,
  };
  const ouvintes = new Set<(evento: string, sessao: unknown) => void>();
  const estado = { sessao: null as null | { user: { id: string; email: string; user_metadata: Record<string, unknown> } } };
  const sessaoDe = (metadados: Record<string, unknown> = {}) => ({
    user: { id: 'u1', email: 'dona@exemplo.com.br', user_metadata: metadados },
  });

  const vigente = () => banco.temGrupo && (banco.fim === null || Date.now() < banco.fim);
  const fimIso = () => (banco.fim === null ? null : new Date(banco.fim).toISOString());

  const rpc = vi.fn(async (nome: string) => {
    if (nome === 'meu_acesso') {
      if (banco.atrasoDoAcesso) await new Promise((r) => setTimeout(r, banco.atrasoDoAcesso));
      if (banco.venceDepoisDaPrimeiraLeitura !== null && banco.fim === null) {
        banco.fim = Date.now() + banco.venceDepoisDaPrimeiraLeitura;
      }
      if (banco.admin) {
        return { data: { admin: true, grupo: 'Administrador', slug: 'admin', funcionalidades: [], grupos: [], expira_em: null }, error: null };
      }
      if (!vigente()) {
        return { data: { admin: false, funcionalidades: [], grupos: [], expira_em: null, grupo: null, slug: null }, error: null };
      }
      return {
        data: {
          admin: false,
          funcionalidades: ['eventos', 'meus_dados'],
          grupos: [{ id: 'g1', nome: 'Organização 2026', slug: 'organizacao-2026', expira_em: fimIso() }],
          expira_em: fimIso(),
          grupo: 'Organização 2026',
          slug: 'organizacao-2026',
        },
        error: null,
      };
    }
    if (nome === 'meu_status_de_acesso') {
      if (banco.statusFalha) return { data: null, error: { message: 'falha de rede' } };
      if (banco.admin) return { data: { tem_acesso: true, motivo: 'admin' }, error: null };
      if (vigente()) return { data: { tem_acesso: true, motivo: 'ok' }, error: null };
      if (banco.temGrupo && banco.fim !== null) {
        return {
          data: {
            tem_acesso: false, motivo: 'vencido', venceu_em: fimIso(),
            grupos: [{ nome: 'Organização 2026', venceu_em: fimIso() }],
          },
          error: null,
        };
      }
      return { data: { tem_acesso: false, motivo: 'sem_acesso' }, error: null };
    }
    return { data: null, error: { message: `rpc inesperada: ${nome}` } };
  });

  const avisar = (evento: string) => ouvintes.forEach((cb) => cb(evento, estado.sessao));

  const auth = {
    onAuthStateChange: vi.fn((cb: (evento: string, sessao: unknown) => void) => {
      ouvintes.add(cb);
      return { data: { subscription: { unsubscribe: () => ouvintes.delete(cb) } } };
    }),
    getSession: vi.fn(async () => ({ data: { session: estado.sessao }, error: null })),
    signInWithPassword: vi.fn(async () => {
      estado.sessao = sessaoDe();
      avisar('SIGNED_IN');
      return { data: { session: estado.sessao }, error: null };
    }),
    signOut: vi.fn(async () => {
      if (banco.signOutFalha) return { error: new Error('falha de rede') };
      estado.sessao = null;
      avisar('SIGNED_OUT');
      return { error: null };
    }),
    resetPasswordForEmail: vi.fn(async () => ({ error: null })),
  };

  return { banco, estado, sessaoDe, rpc, auth, ouvintes };
});

vi.mock('@/hooks/use-abas-do-menu', () => ({ useAbasDoMenu: () => ({ estados: new Map(), carregando: false }), useLigarAba: () => ({ mutate: () => {} }) }));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: { auth: m.auth },
  cal: () => ({ rpc: m.rpc }),
  urlDaTelaDeSenha: () => 'https://exemplo.com.br/redefinir-senha',
}));
vi.mock('@/components/Sidebar', () => ({ default: () => null }));
vi.mock('@/components/TopBar', () => ({ default: () => null }));
vi.mock('@/hooks/use-acoes-ao-vivo', () => ({ useAcoesAoVivo: () => undefined }));
vi.mock('@/hooks/use-barras-escuras', () => ({ useBarrasEscuras: () => undefined }));
vi.mock('@/pages/EventosPage', () => ({ default: () => <h1>Tela de eventos</h1> }));
vi.mock('@/pages/MeusDadosPage', () => ({ default: () => <h1>Tela de meus dados</h1> }));
vi.mock('@/pages/AdminPage', () => ({
  default: function AdminFalso() {
    const { aba } = useParams();
    return <h1>Configurações, aba {aba}</h1>;
  },
}));

const { AuthProvider } = await import('@/contexts/AuthContext');
const { AppRoutes } = await import('@/App');
const { esperaAteReler } = await import('@/hooks/use-acesso');

const ESPERA = { timeout: 6000 };

let navegar: (para: string) => void = () => {};
let rotas: string[] = [];
function Espiao() {
  const n = useNavigate();
  const { pathname } = useLocation();
  navegar = n;
  if (rotas[rotas.length - 1] !== pathname) rotas.push(pathname);
  return null;
}

function abrir(rota: string) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[rota]}>
        <AuthProvider>
          <AppRoutes />
          <Espiao />
        </AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const chamadas = (nome: string) => m.rpc.mock.calls.filter(([n]) => n === nome).length;
const dataDoRecado = (fim: number) => diaDoVencimento(new Date(fim).toISOString()).split('-').reverse().join('/');
const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Onde o AuthContext guarda o recado para as outras abas (não é exportado). */
const CHAVE_RECADO = 'regra3:recado-de-saida';
const guardarComoOutraAba = (texto: string, ate: number) =>
  localStorage.setItem(CHAVE_RECADO, JSON.stringify({ texto, ate }));

/** Adianta o relógio (do app e do banco de mentira) sem mexer nos timers. */
let relogio: { mockRestore: () => void } | null = null;
function adiantarRelogio(ms: number) {
  const real = Date.now.bind(Date);
  relogio = vi.spyOn(Date, 'now').mockImplementation(() => real() + ms);
}

function voltarParaAba() {
  act(() => {
    focusManager.setFocused(false);
    focusManager.setFocused(true);
  });
}

beforeEach(() => {
  Object.assign(m.banco, {
    admin: false, temGrupo: true, fim: null, venceDepoisDaPrimeiraLeitura: null, statusFalha: false, signOutFalha: false,
    atrasoDoAcesso: 0,
  });
  m.estado.sessao = m.sessaoDe();
  m.rpc.mockClear();
  m.auth.signOut.mockClear();
  m.auth.signInWithPassword.mockClear();
  rotas = [];
  localStorage.removeItem(CHAVE_RECADO);
});

afterEach(() => {
  relogio?.mockRestore();
  relogio = null;
  focusManager.setFocused(undefined);
});

describe('prazo vencido com a sessão aberta', { timeout: 20_000 }, () => {
  it('no instante do vencimento, encerra a sessão e o login mostra a data sem nome de grupo', async () => {
    m.banco.venceDepoisDaPrimeiraLeitura = 500;
    abrir('/eventos');
    expect(await screen.findByText('Tela de eventos', {}, ESPERA)).toBeInTheDocument();
    const fim = m.banco.fim as number;
    // O aviso dos 7 dias também não cita o grupo.
    expect(screen.getByText(/Seu acesso ao sistema vence/)).toBeInTheDocument();
    expect(screen.queryByText(/Organização 2026/)).not.toBeInTheDocument();

    const recado = await screen.findByText(
      `Seu acesso ao sistema venceu em ${dataDoRecado(fim)}. Para voltar a usar, fale com a Regra 3.`, {}, ESPERA,
    );
    expect(recado).toBeInTheDocument();
    expect(m.auth.signOut).toHaveBeenCalledTimes(1);
    expect(rotas[rotas.length - 1]).toBe('/login');
    expect(screen.queryByText(/Organização 2026/)).not.toBeInTheDocument();
    expect(screen.queryByText('Tela de eventos')).not.toBeInTheDocument();
  });

  it('ao voltar para a aba, relê o acesso e encerra a sessão vencida', async () => {
    const fim = Date.now() + 60_000;
    m.banco.fim = fim;
    abrir('/eventos');
    expect(await screen.findByText('Tela de eventos', {}, ESPERA)).toBeInTheDocument();
    expect(chamadas('meu_acesso')).toBe(1);

    adiantarRelogio(120_000);
    voltarParaAba();
    expect(await screen.findByText(new RegExp(`venceu em ${dataDoRecado(fim)}`), {}, ESPERA)).toBeInTheDocument();
    expect(chamadas('meu_acesso')).toBe(2);
    expect(m.auth.signOut).toHaveBeenCalledTimes(1);
  });

  it('ao navegar, relê o acesso e encerra a sessão vencida', async () => {
    const fim = Date.now() + 60_000;
    m.banco.fim = fim;
    abrir('/eventos');
    expect(await screen.findByText('Tela de eventos', {}, ESPERA)).toBeInTheDocument();

    adiantarRelogio(120_000);
    act(() => navegar('/meus-dados'));
    expect(await screen.findByText(new RegExp(`venceu em ${dataDoRecado(fim)}`), {}, ESPERA)).toBeInTheDocument();
    expect(chamadas('meu_acesso')).toBeGreaterThanOrEqual(2);
    expect(m.auth.signOut).toHaveBeenCalledTimes(1);
    expect(rotas[rotas.length - 1]).toBe('/login');
  });

  it('abrir o login com a sessão vencida não manda a pessoa para a tela de sem acesso', async () => {
    const fim = Date.now() - 2 * 86_400_000;
    m.banco.fim = fim;
    abrir('/login');
    expect(await screen.findByText(new RegExp(`venceu em ${dataDoRecado(fim)}`), {}, ESPERA)).toBeInTheDocument();
    expect(m.auth.signOut).toHaveBeenCalledTimes(1);
    expect(rotas).not.toContain('/sem-acesso');
    expect(screen.getByRole('button', { name: 'Entrar' })).toBeInTheDocument();
  });

  it('entrar com a senha de uma conta vencida mostra a data sem nome de grupo', async () => {
    const fim = Date.now() - 86_400_000;
    m.banco.fim = fim;
    m.estado.sessao = null;
    abrir('/login');
    fireEvent.change(await screen.findByLabelText('E-mail', {}, ESPERA), { target: { value: 'dona@exemplo.com.br' } });
    fireEvent.change(screen.getByLabelText('Senha'), { target: { value: 'segredo123' } });
    fireEvent.click(screen.getByRole('button', { name: 'Entrar' }));

    expect(await screen.findByText(new RegExp(`^Seu acesso ao sistema venceu em ${dataDoRecado(fim)}\\.`), {}, ESPERA))
      .toBeInTheDocument();
    expect(screen.queryByText(/Organização 2026/)).not.toBeInTheDocument();
    expect(m.auth.signOut).toHaveBeenCalled();
    await waitFor(() => expect(screen.getByLabelText('Senha')).toHaveValue(''));
  });
});

describe('o que não pode derrubar ninguém', { timeout: 20_000 }, () => {
  it('o admin nunca é deslogado nem consultado', async () => {
    m.banco.admin = true;
    abrir('/admin/usuarios');
    expect(await screen.findByText('Configurações, aba usuarios', {}, ESPERA)).toBeInTheDocument();

    adiantarRelogio(120_000);
    voltarParaAba();
    act(() => navegar('/admin/grupos'));
    expect(await screen.findByText('Configurações, aba grupos', {}, ESPERA)).toBeInTheDocument();
    await act(() => esperar(300));

    expect(m.auth.signOut).not.toHaveBeenCalled();
    expect(chamadas('meu_status_de_acesso')).toBe(0);
    expect(chamadas('meu_acesso')).toBe(1);
  });

  it('conta com acesso vigente relê ao voltar para a aba e ao navegar e continua dentro', async () => {
    abrir('/eventos');
    expect(await screen.findByText('Tela de eventos', {}, ESPERA)).toBeInTheDocument();

    adiantarRelogio(120_000);
    voltarParaAba();
    await waitFor(() => expect(chamadas('meu_acesso')).toBe(2));
    relogio?.mockRestore();
    adiantarRelogio(240_000);
    act(() => navegar('/meus-dados'));
    expect(await screen.findByText('Tela de meus dados', {}, ESPERA)).toBeInTheDocument();
    await waitFor(() => expect(chamadas('meu_acesso')).toBe(3));
    await act(() => esperar(300));

    expect(m.auth.signOut).not.toHaveBeenCalled();
    expect(chamadas('meu_status_de_acesso')).toBe(0);
    expect(screen.getByText('Tela de meus dados')).toBeInTheDocument();
  });

  it('sem acesso por outro motivo: fica na tela de sem acesso, com a sessão', async () => {
    m.banco.temGrupo = false;
    abrir('/eventos');
    expect(await screen.findByText('Acesso não liberado', {}, ESPERA)).toBeInTheDocument();
    expect(screen.getByText('Sua conta ainda não tem acesso liberado. Fale com a Regra 3 para liberar.')).toBeInTheDocument();
    expect(chamadas('meu_status_de_acesso')).toBe(1);
    expect(m.auth.signOut).not.toHaveBeenCalled();
    expect(rotas[rotas.length - 1]).toBe('/sem-acesso');
  });

  it('abrir o login com a sessão sem acesso (não vencida) leva à tela de sem acesso', async () => {
    m.banco.temGrupo = false;
    abrir('/login');
    expect(await screen.findByText('Acesso não liberado', {}, ESPERA)).toBeInTheDocument();
    expect(m.auth.signOut).not.toHaveBeenCalled();
  });

  it('falha ao consultar o status não derruba a sessão', async () => {
    m.banco.fim = Date.now() - 86_400_000;
    m.banco.statusFalha = true;
    abrir('/eventos');
    expect(await screen.findByText('Acesso não liberado', {}, ESPERA)).toBeInTheDocument();
    expect(m.auth.signOut).not.toHaveBeenCalled();
    expect(rotas[rotas.length - 1]).toBe('/sem-acesso');
  });

  it('se encerrar a sessão falhar, o login mostra o recado sem entrar em laço', async () => {
    const fim = Date.now() - 86_400_000;
    m.banco.fim = fim;
    m.banco.signOutFalha = true;
    abrir('/eventos');
    expect(await screen.findByText(new RegExp(`venceu em ${dataDoRecado(fim)}`), {}, ESPERA)).toBeInTheDocument();
    await act(() => esperar(800));
    expect(m.auth.signOut.mock.calls.length).toBeGreaterThanOrEqual(1);
    expect(m.auth.signOut.mock.calls.length).toBeLessThanOrEqual(2);
    expect(chamadas('meu_status_de_acesso')).toBeLessThanOrEqual(2);
    expect(rotas[rotas.length - 1]).toBe('/login');
  });

  it('conta vencida que abre /sem-acesso não lê "ainda não tem acesso" enquanto o acesso carrega', async () => {
    // A rota /sem-acesso não espera o acesso carregar. Antes, a tela mostrava o
    // recado de quem nunca teve acesso até a leitura voltar.
    const fim = Date.now() - 86_400_000;
    m.banco.fim = fim;
    m.banco.atrasoDoAcesso = 1_500;
    abrir('/sem-acesso');
    // A tela já montou (o spinner dela ou o recado) e a leitura não voltou.
    await waitFor(() => expect(
      screen.queryByText(/ainda não tem acesso liberado/) ?? document.querySelector('[aria-busy="true"]'),
    ).not.toBeNull(), ESPERA);
    expect(screen.queryByText(/ainda não tem acesso liberado/)).not.toBeInTheDocument();

    expect(await screen.findByText(new RegExp(`venceu em ${dataDoRecado(fim)}`), {}, ESPERA)).toBeInTheDocument();
    expect(screen.queryByText(/ainda não tem acesso liberado/)).not.toBeInTheDocument();
    expect(m.auth.signOut).toHaveBeenCalledTimes(1);
  });

  it('conta sem senha e vencida fica na tela de criar senha, mesmo passando por outra rota', async () => {
    // O convidado que ainda não criou a senha não perde a sessão do link: sem
    // ela não há como criar a senha. Depois de criada, o login barra quem venceu.
    m.banco.fim = Date.now() - 86_400_000;
    m.estado.sessao = m.sessaoDe({ precisa_definir_senha: true });
    abrir('/');
    expect(await screen.findByRole('button', { name: 'Criar minha senha' }, ESPERA)).toBeInTheDocument();
    expect(rotas[rotas.length - 1]).toBe('/redefinir-senha');
    // O acesso já foi lido e está vencido: é o estado em que a vigia derrubaria
    // uma conta comum.
    await waitFor(() => expect(chamadas('meu_acesso')).toBeGreaterThanOrEqual(1));

    // Voltar no navegador ou digitar outro endereço: o ProtectedRoute devolve
    // para a tela de senha. A vigia não pode agir no caminho.
    act(() => navegar('/eventos'));
    await waitFor(() => expect(rotas.slice(-2)).toEqual(['/eventos', '/redefinir-senha']), ESPERA);
    // O login também devolve, em vez de mostrar a entrada com a sessão aberta.
    act(() => navegar('/login'));
    await waitFor(() => expect(rotas.slice(-2)).toEqual(['/login', '/redefinir-senha']), ESPERA);
    await act(() => esperar(500));

    expect(m.auth.signOut).not.toHaveBeenCalled();
    expect(rotas[rotas.length - 1]).toBe('/redefinir-senha');
    expect(await screen.findByRole('button', { name: 'Criar minha senha' }, ESPERA)).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Mínimo de 6 caracteres')).toBeInTheDocument();
    expect(screen.queryByText(/venceu em/)).not.toBeInTheDocument();
  });

  it('o timer do vencimento morre ao desmontar', async () => {
    // Mede o timer e não o banco: depois de desmontar, a leitura sai do cache
    // (gcTime 0) e um timer vazado relê "nada", sem chamar meu_acesso. O que ele
    // não deixa de fazer é chamar refetchQueries. É isso que se conta aqui.
    // Folga para a primeira tela aparecer antes do instante, mesmo com a
    // máquina ocupada.
    m.banco.venceDepoisDaPrimeiraLeitura = 1_500;
    const releituras = vi.spyOn(QueryClient.prototype, 'refetchQueries');
    try {
      const tela = abrir('/eventos');
      expect(await screen.findByText('Tela de eventos', {}, ESPERA)).toBeInTheDocument();
      const fim = m.banco.fim as number;
      // O timer ainda não disparou: ele é para depois do instante do vencimento.
      expect(Date.now()).toBeLessThan(fim);
      releituras.mockClear();
      tela.unmount();
      // Passa do instante em que o timer dispararia (fim + 1 s de folga).
      await esperar(Math.max(0, fim + 1_000 - Date.now()) + 800);
      expect(releituras).not.toHaveBeenCalled();
      expect(m.auth.signOut).not.toHaveBeenCalled();
    } finally {
      releituras.mockRestore();
    }
  });

  it('vencimento distante não vira releitura sem fim', async () => {
    m.banco.fim = Date.now() + 60 * 86_400_000;
    abrir('/eventos');
    expect(await screen.findByText('Tela de eventos', {}, ESPERA)).toBeInTheDocument();
    await act(() => esperar(400));
    expect(chamadas('meu_acesso')).toBe(1);
  });
});

describe('recado do vencimento nas outras abas', { timeout: 20_000 }, () => {
  it('ao encerrar, o recado é guardado com validade curta e sai ao ser mostrado', async () => {
    const fim = Date.now() - 86_400_000;
    m.banco.fim = fim;
    const gravar = vi.spyOn(Storage.prototype, 'setItem');
    try {
      abrir('/eventos');
      const texto = `Seu acesso ao sistema venceu em ${dataDoRecado(fim)}. Para voltar a usar, fale com a Regra 3.`;
      expect(await screen.findByText(texto, {}, ESPERA)).toBeInTheDocument();
      const guardado = gravar.mock.calls.find(([chave]) => chave === CHAVE_RECADO);
      expect(guardado).toBeDefined();
      const valor = JSON.parse(guardado![1]) as { texto: string; ate: number };
      expect(valor.texto).toBe(texto);
      // Uns 10 minutos: serve só para o encerramento que acabou de acontecer.
      expect(valor.ate - Date.now()).toBeGreaterThan(9 * 60_000);
      expect(valor.ate - Date.now()).toBeLessThanOrEqual(10 * 60_000);
      // A signOut veio depois: as outras abas recebem o recado antes de cair.
      expect(gravar.mock.invocationCallOrder[gravar.mock.calls.indexOf(guardado!)])
        .toBeLessThan(m.auth.signOut.mock.invocationCallOrder[0]);
      // Esta aba mostrou: não fica recado para aparecer de novo.
      await waitFor(() => expect(localStorage.getItem(CHAVE_RECADO)).toBeNull());
    } finally {
      gravar.mockRestore();
    }
  });

  it('a aba de trás cai no login e mostra o recado guardado pela outra, uma vez só', async () => {
    m.estado.sessao = null;
    guardarComoOutraAba('Seu acesso ao sistema venceu em 15/09/2026. Para voltar a usar, fale com a Regra 3.', Date.now() + 60_000);
    const tela = abrir('/login');
    expect(await screen.findByText(/^Seu acesso ao sistema venceu em 15\/09\/2026\./, {}, ESPERA)).toBeInTheDocument();
    expect(localStorage.getItem(CHAVE_RECADO)).toBeNull();
    // Nada foi perguntado ao banco nem encerrado de novo por causa do recado.
    expect(m.auth.signOut).not.toHaveBeenCalled();

    tela.unmount();
    abrir('/login');
    expect(await screen.findByRole('button', { name: 'Entrar' }, ESPERA)).toBeInTheDocument();
    expect(screen.queryByText(/venceu em/)).not.toBeInTheDocument();
  });

  it('o recado chega pelo evento da outra aba e aparece quando a sessão cai aqui', async () => {
    abrir('/eventos');
    expect(await screen.findByText('Tela de eventos', {}, ESPERA)).toBeInTheDocument();
    const texto = 'Seu acesso ao sistema venceu em 15/09/2026. Para voltar a usar, fale com a Regra 3.';
    const valor = JSON.stringify({ texto, ate: Date.now() + 60_000 });
    // A outra aba guardou e, ao mostrar o recado dela, já apagou: o evento
    // ainda traz o valor gravado.
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: CHAVE_RECADO, newValue: valor }));
      window.dispatchEvent(new StorageEvent('storage', { key: CHAVE_RECADO, oldValue: valor, newValue: null }));
    });
    // A sessão continua aberta até o signOut da outra aba chegar.
    expect(screen.getByText('Tela de eventos')).toBeInTheDocument();

    act(() => {
      m.estado.sessao = null;
      m.ouvintes.forEach((cb) => cb('SIGNED_OUT', null));
    });
    expect(await screen.findByText(texto, {}, ESPERA)).toBeInTheDocument();
    expect(rotas[rotas.length - 1]).toBe('/login');
    expect(m.auth.signOut).not.toHaveBeenCalled();
  });

  it('recado guardado vencido, estragado ou de outra chave não aparece', async () => {
    m.estado.sessao = null;
    guardarComoOutraAba('Seu acesso ao sistema venceu em 01/09/2026.', Date.now() - 1);
    const tela = abrir('/login');
    expect(await screen.findByRole('button', { name: 'Entrar' }, ESPERA)).toBeInTheDocument();
    await act(() => esperar(50));
    expect(screen.queryByText(/venceu em/)).not.toBeInTheDocument();
    // O vencido também sai.
    expect(localStorage.getItem(CHAVE_RECADO)).toBeNull();
    tela.unmount();

    localStorage.setItem(CHAVE_RECADO, '{estragado');
    abrir('/login');
    expect(await screen.findByRole('button', { name: 'Entrar' }, ESPERA)).toBeInTheDocument();
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', {
        key: 'outra-chave', newValue: JSON.stringify({ texto: 'Seu acesso ao sistema venceu em 02/09/2026.', ate: Date.now() + 60_000 }),
      }));
      window.dispatchEvent(new StorageEvent('storage', { key: CHAVE_RECADO, newValue: 'lixo' }));
    });
    await act(() => esperar(50));
    expect(screen.queryByText(/venceu em/)).not.toBeInTheDocument();
  });

  it('sair por vontade própria apaga o recado guardado', async () => {
    const { useAuth } = await import('@/contexts/AuthContext');
    let sair: () => Promise<void> = async () => {};
    function Botao() {
      sair = useAuth().signOut;
      return null;
    }
    guardarComoOutraAba('Seu acesso ao sistema venceu em 15/09/2026.', Date.now() + 60_000);
    render(<AuthProvider><Botao /></AuthProvider>);
    await act(() => sair());
    expect(localStorage.getItem(CHAVE_RECADO)).toBeNull();
    expect(m.auth.signOut).toHaveBeenCalledTimes(1);
  });

  it('sem localStorage (aba anônima ou bloqueio), o encerramento segue com o recado da aba', async () => {
    const fim = Date.now() - 86_400_000;
    m.banco.fim = fim;
    const falhas = [
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('bloqueado'); }),
      vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('bloqueado'); }),
      vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => { throw new Error('bloqueado'); }),
    ];
    try {
      abrir('/eventos');
      expect(await screen.findByText(new RegExp(`venceu em ${dataDoRecado(fim)}`), {}, ESPERA)).toBeInTheDocument();
      expect(m.auth.signOut).toHaveBeenCalledTimes(1);
      expect(rotas[rotas.length - 1]).toBe('/login');
    } finally {
      falhas.forEach((f) => f.mockRestore());
    }
  });
});

describe('rota antiga da aba Plataformas', { timeout: 20_000 }, () => {
  it.each(['/admin/guru', '/admin/guru/produtos', '/admin/guru/pendencias/abc'])('%s cai em Configurações, Clientes', async (rota) => {
    m.banco.admin = true;
    abrir(rota);
    expect(await screen.findByText('Configurações, aba clientes', {}, ESPERA)).toBeInTheDocument();
    expect(rotas[rotas.length - 1]).toBe('/admin/clientes');
  });
});

describe('quanto esperar para reler no vencimento', () => {
  const agora = Date.parse('2026-09-16T12:00:00Z');

  it('relê logo depois do instante gravado', () => {
    expect(esperaAteReler('2026-09-16T12:00:05Z', agora)).toBe(6_000);
  });

  it('instante já passado, mas a resposta é de antes dele: relê já', () => {
    // A leitura saiu um pouco antes do vencimento e o timer foi agendado um
    // pouco depois (aparelho lento).
    expect(esperaAteReler('2026-09-16T11:59:59.900Z', agora, agora - 500)).toBe(1_000);
  });

  it('com o relógio do aparelho adiantado, espera com calma', () => {
    // O banco foi perguntado depois do instante e ainda disse que vale.
    expect(esperaAteReler('2026-09-16T11:59:00Z', agora, agora - 1_000)).toBe(30_000);
  });

  it('vencimento distante fica no teto, abaixo do limite do setTimeout', () => {
    expect(esperaAteReler('2026-12-31T23:59:59.999-03:00', agora)).toBe(6 * 60 * 60_000);
  });

  it('data inválida não dispara na hora', () => {
    expect(esperaAteReler('lixo', agora)).toBe(6 * 60 * 60_000);
  });
});
