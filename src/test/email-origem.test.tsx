// A origem que o site declara no endereço de volta dos e-mails do Auth.
//
// O gancho de envio lê `?origem=` do `redirect_to` para a subaba Enviados. O
// risco aqui é o contrário do rótulo: um parâmetro a mais na query quebrar a
// tela /redefinir-senha, que é por onde a pessoa cria ou troca a senha. Por isso
// o teste abre a tela de verdade com a origem junto do `tipo=convite`.
import { describe, it, expect, vi, beforeAll } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

type SessaoFalsa = { access_token: string; user: { id: string; email: string; user_metadata: Record<string, unknown> } };
const getSession = vi.fn(async (): Promise<{ data: { session: SessaoFalsa | null } }> => ({ data: { session: null } }));
const signOut = vi.fn(async (_?: { scope?: string }) => ({ error: null }));
// Link de mentira: o servidor recusa, e a tela cai no recado de link vencido.
const verifyOtp = vi.fn(async (_: { token_hash: string; type: string }) => ({
  data: { session: null }, error: new Error('Token has expired or is invalid'),
}));

vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({ auth: { getSession, verifyOtp, signOut }, schema: vi.fn() }),
}));

let urlDaTelaDeSenha: typeof import('@/integrations/supabase/client').urlDaTelaDeSenha;
let RedefinirSenhaPage: typeof import('@/pages/RedefinirSenhaPage').default;
const { origemDoRedirect, linkDaTelaDeSenha } = await import('@/lib/email-envio');

beforeAll(async () => {
  // O cliente recusa subir sem as variáveis do .env; aqui elas são de mentira.
  vi.stubEnv('VITE_SUPABASE_URL', 'https://exemplo.supabase.co');
  vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', 'chave-de-teste');
  ({ urlDaTelaDeSenha } = await import('@/integrations/supabase/client'));
  ({ default: RedefinirSenhaPage } = await import('@/pages/RedefinirSenhaPage'));
});

describe('urlDaTelaDeSenha com origem', () => {
  // O jsdom roda em http://localhost: fora do https o endereço é o do site no ar.
  const SITE = 'https://regramais.regra3.com.br/redefinir-senha';

  it('sem nada continua o endereço puro', () => {
    expect(urlDaTelaDeSenha()).toBe(SITE);
    expect(urlDaTelaDeSenha('convite')).toBe(`${SITE}?tipo=convite`);
  });

  it('cada ponto de disparo declara a sua origem, e o gancho lê a mesma', () => {
    const casos = [
      [urlDaTelaDeSenha(undefined, 'esqueci_senha'), `${SITE}?origem=esqueci_senha`, 'esqueci_senha'],
      [urlDaTelaDeSenha(undefined, 'reenvio_envelope'), `${SITE}?origem=reenvio_envelope`, 'reenvio_envelope'],
      [urlDaTelaDeSenha(undefined, 'meus_dados'), `${SITE}?origem=meus_dados`, 'meus_dados'],
      [urlDaTelaDeSenha('convite', 'convite_usuario'), `${SITE}?tipo=convite&origem=convite_usuario`, 'convite_usuario'],
    ] as const;
    for (const [url, esperado, origem] of casos) {
      expect(url).toBe(esperado);
      expect(origemDoRedirect(url)).toBe(origem);
    }
  });

  it('o link que o gancho monta leva a origem e o tipo juntos, sem perder o token', () => {
    const link = new URL(linkDaTelaDeSenha(
      'https://regramais.regra3.com.br', 'hash123', 'invite',
      urlDaTelaDeSenha('convite', 'convite_usuario'), true,
    ));
    expect(link.searchParams.get('tipo')).toBe('convite');
    expect(link.searchParams.get('origem')).toBe('convite_usuario');
    expect(link.searchParams.get('token_hash')).toBe('hash123');
    expect(link.searchParams.get('type')).toBe('invite');
  });
});

describe('/redefinir-senha ignora a origem', () => {
  const abrir = (query: string) => {
    window.history.replaceState(null, '', `/redefinir-senha${query}`);
    const w = window as { __authSearch?: string; __authHash?: string };
    w.__authSearch = query;
    w.__authHash = '';
    render(<MemoryRouter><RedefinirSenhaPage /></MemoryRouter>);
  };

  // Sem a tela de Continuar (pedido do dono em 15/09/2026): o token é conferido
  // ao abrir, com o tipo certo e sem a origem atrapalhar.
  it('recuperação com origem confere o link na hora', async () => {
    verifyOtp.mockClear();
    abrir('?origem=esqueci_senha&token_hash=abc&type=recovery');
    expect(await screen.findByText(/^Este link expirou ou já foi usado/)).toBeInTheDocument();
    expect(verifyOtp).toHaveBeenCalledWith({ token_hash: 'abc', type: 'recovery' });
    expect(screen.getByText('Redefinir senha')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Continuar' })).not.toBeInTheDocument();
  });

  it('convite com origem continua sendo convite', async () => {
    verifyOtp.mockClear();
    abrir('?tipo=convite&origem=convite_usuario&token_hash=abc&type=invite');
    expect(await screen.findByText(/^Este link de convite expirou/)).toBeInTheDocument();
    expect(verifyOtp).toHaveBeenCalledWith({ token_hash: 'abc', type: 'invite' });
    expect(screen.getByText('Bem-vindo(a) à Regra 3')).toBeInTheDocument();
  });

  // Pedido do dono em 16/09/2026: link vencido não pode parecer que conectou.
  describe('link vencido com o navegador já conectado', () => {
    const sessao = (semSenha: boolean): SessaoFalsa => ({
      access_token: 'outro',
      user: { id: 'u1', email: 'dona@exemplo.com.br', user_metadata: semSenha ? { precisa_definir_senha: true } : {} },
    });

    it('conta com senha: a sessão deste navegador é encerrada e a tela não mostra ninguém conectado', async () => {
      signOut.mockClear();
      getSession.mockResolvedValue({ data: { session: sessao(false) } });
      abrir('?origem=esqueci_senha&token_hash=abc&type=recovery');
      expect(await screen.findByText(/^Este link expirou ou já foi usado/)).toBeInTheDocument();
      expect(signOut).toHaveBeenCalledWith({ scope: 'local' });
      expect(screen.queryByText(/Conectado como/)).not.toBeInTheDocument();
      expect(screen.queryByText('dona@exemplo.com.br')).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Ir para a tela de entrada' })).toBeInTheDocument();
      getSession.mockResolvedValue({ data: { session: null } });
    });

    it('conta ainda sem senha (o convidado clicando de novo): continua conectada e vê o formulário', async () => {
      signOut.mockClear();
      getSession.mockResolvedValue({ data: { session: sessao(true) } });
      abrir('?tipo=convite&origem=convite_usuario&token_hash=abc&type=invite');
      expect(await screen.findByText(/Escolha a senha que você vai usar para entrar/)).toBeInTheDocument();
      expect(signOut).not.toHaveBeenCalled();
      getSession.mockResolvedValue({ data: { session: null } });
    });
  });
});
