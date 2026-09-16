// A lista de quem está num grupo de acesso (Configurações, Grupos de acesso,
// clique no número de usuários). Pedido do dono em 15/09/2026, primeiro passo do
// envio de e-mail em massa para um grupo: o que a lista mostra e o que o "Copiar
// e-mails" leva têm de bater, porque é daí que sai a lista de destinatários.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { GrupoAcesso, UsuarioDoGrupo } from '@/lib/permissoes';

vi.mock('@/integrations/supabase/client', () => ({ supabase: {}, cal: () => ({}) }));

const base: UsuarioDoGrupo = {
  user_id: 'u1', nome: 'Maria Silva', email: 'maria@buffet.com.br', telefone: '11999998888', origem: 'manual',
  data_inicio: '2026-01-01T12:00:00Z', data_fim: null, vigente: true, conta_criada_em: '2026-01-01T12:00:00Z',
  ultimo_acesso: '2026-09-14T12:00:00Z', tem_senha: true, email_confirmado: true, equipe: 3, compras_pagas: 2,
  ultima_compra: '2026-08-01T12:00:00Z', endereco_bloqueado: false,
};
const usuarios: UsuarioDoGrupo[] = [
  base,
  { ...base, user_id: 'u2', nome: 'João Compra', email: 'joao@buffet.com.br', origem: 'guru', data_fim: '2026-12-31T23:59:59.999-03:00',
    ultimo_acesso: null, tem_senha: false, equipe: 0, compras_pagas: 1 },
  { ...base, user_id: 'u3', nome: 'Ana Bloqueada', email: 'ana@devolvido.com', endereco_bloqueado: true, equipe: 0, compras_pagas: 0 },
  { ...base, user_id: 'u4', nome: 'Pedro Vencido', email: 'pedro@buffet.com.br', vigente: false, data_fim: '2026-08-31T23:59:59.999-03:00',
    equipe: 0, compras_pagas: 0 },
];

const listarUsuariosDoGrupo = vi.fn(async (_id: string) => usuarios);
vi.mock('@/lib/permissoes', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/permissoes')>()),
  listarUsuariosDoGrupo: (id: string) => listarUsuariosDoGrupo(id),
}));

const { default: UsuariosDoGrupoDialog } = await import('@/components/admin/UsuariosDoGrupoDialog');

const grupo: GrupoAcesso = {
  id: 'g1', slug: 'organizacao-2026', name: 'Organização 2026', description: '', features: ['eventos'],
  is_system: false, is_default: false, sort_order: 1,
};
const ESPERA = { timeout: 8000 };

function abrir() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={qc}><UsuariosDoGrupoDialog grupo={grupo} onOpenChange={() => {}} /></QueryClientProvider>);
}

describe('usuários de um grupo', { timeout: 20_000 }, () => {
  const writeText = vi.fn(async (_t: string) => {});
  beforeEach(() => {
    writeText.mockClear();
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
  });

  it('abre em quem tem o acesso agora, com as informações de cada conta', async () => {
    abrir();
    expect(await screen.findByText('Usuários de Organização 2026', {}, ESPERA)).toBeInTheDocument();
    expect(await screen.findByText('Maria Silva', {}, ESPERA)).toBeInTheDocument();
    expect(listarUsuariosDoGrupo).toHaveBeenCalledWith('g1');
    // O vencido não aparece no filtro inicial.
    expect(screen.queryByText('Pedro Vencido')).not.toBeInTheDocument();
    expect(screen.getByText('3 contas de 4')).toBeInTheDocument();
    expect(screen.getAllByText('Sem prazo')).toHaveLength(2);
    expect(screen.getByText('Vale até 31/12/2026')).toBeInTheDocument();
    expect(screen.getByText('Compra')).toBeInTheDocument();
    expect(screen.getByText(/Último acesso 14\/09\/26 · Senha criada · Equipe de 3 · 2 compras pagas/)).toBeInTheDocument();
    expect(screen.getByText(/Nunca entrou · Sem senha · 1 compra paga/)).toBeInTheDocument();
    expect(screen.getByText('E-mail bloqueado')).toBeInTheDocument();
  });

  it('copiar e-mails leva os da lista, sem os bloqueados', async () => {
    abrir();
    fireEvent.click(await screen.findByRole('button', { name: /Copiar e-mails/ }, ESPERA));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith('maria@buffet.com.br, joao@buffet.com.br'), ESPERA);
  });

  it('acesso vencido: mostra quem venceu e quando', async () => {
    abrir();
    await screen.findByText('Maria Silva', {}, ESPERA);
    fireEvent.keyDown(screen.getByTitle('Mostrar quem tem o acesso agora, quem venceu ou todas'), { key: 'Enter' });
    fireEvent.click(await screen.findByRole('menuitemcheckbox', { name: 'Acesso vencido' }, ESPERA));
    expect(await screen.findByText('Pedro Vencido', {}, ESPERA)).toBeInTheDocument();
    expect(screen.getByText('Venceu em 31/08/2026')).toBeInTheDocument();
    expect(screen.queryByText('Maria Silva')).not.toBeInTheDocument();
  });
});
