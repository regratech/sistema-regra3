// Equipe de evento no CRM: quem trabalha na festa e quase nunca tem login.
//
// Pedido do dono em 23/09/2026: nome e sobrenome, telefone com as mesmas
// regras do resto do sistema, MAIS DE UMA função por pessoa (bartender e
// garçom), ativo ou não, e filtros no layout de sempre. Extras escolhidos por
// ele: observações, valor da diária e e-mail.
//
// Aqui se prova, sem banco: a regra dos filtros da lista, o que o formulário
// grava e o que ele recusa, e que a aba entrou na navegação.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { filtrarEquipe, funcoesLimpas, nomeInteiro, FUNCOES_EQUIPE, type PessoaEquipe } from '@/lib/crm';

const toast = vi.hoisted(() => ({
  success: vi.fn((_t: string, _o?: { description?: string }) => {}),
  error: vi.fn((_t: string, _o?: { description?: string }) => {}),
  warning: vi.fn(), info: vi.fn(),
}));
vi.mock('sonner', () => ({ toast }));

const cadeia = (): unknown => new Proxy(() => {}, {
  get: (_a, prop) => (prop === 'then' ? (ok: (v: unknown) => void) => ok({ data: null, error: null }) : cadeia),
  apply: () => cadeia(),
});
const cliente = { from: () => cadeia(), rpc: () => cadeia(), schema: () => cliente };
vi.mock('@/integrations/supabase/client', () => ({
  supabase: cliente, cal: () => cliente, db: () => cliente, urlDaTelaDeSenha: () => '',
}));

const store = vi.hoisted(() => ({
  salvarPessoaEquipe: vi.fn(async (p: Record<string, unknown>) => ({ id: 'novo', ...p })),
  listarEquipe: vi.fn(async (_e?: string | null): Promise<unknown[]> => []),
}));
vi.mock('@/lib/crm-store', () => store);
vi.mock('@/hooks/use-crm', () => ({ useCrm: () => ({ empresaId: 'emp-1' }) }));
vi.mock('@/contexts/CrmEscopoContext', () => ({ useEscopo: () => ({ empresaAlvo: 'emp-1' }) }));

const pessoa = (p: Partial<PessoaEquipe> & { nome: string }): PessoaEquipe => ({
  id: p.id ?? '1', empresa_id: 'emp-1', sobrenome: null, telefone: null, email: null,
  funcoes: [], diaria: null, observacoes: null, ativo: true,
  criado_em: '2026-09-23T12:00:00Z', atualizado_em: '2026-09-23T12:00:00Z', ...p,
});

const equipe: PessoaEquipe[] = [
  pessoa({ id: '1', nome: 'Marcos', sobrenome: 'Andrade', telefone: '+5519998877665', funcoes: ['Bartender', 'Garçom'], diaria: 220 }),
  pessoa({ id: '2', nome: 'Juliana', sobrenome: 'Prado', telefone: '+5511987650001', funcoes: ['Maître'], diaria: 350 }),
  pessoa({ id: '3', nome: 'Rodrigo', sobrenome: 'Nunes', funcoes: ['Garçom', 'Apoio'] }),
  pessoa({ id: '4', nome: 'Cida', sobrenome: 'Ferreira', funcoes: ['Cozinheiro'], ativo: false }),
];
const nomes = (l: PessoaEquipe[]) => l.map((p) => p.nome);

describe('filtrarEquipe: a lista da aba', () => {
  it('sem filtro nenhum, mostra todo mundo (ativos e inativos)', () => {
    expect(nomes(filtrarEquipe(equipe, {}))).toEqual(['Marcos', 'Juliana', 'Rodrigo', 'Cida']);
  });

  it('uma função marcada basta: quem é bartender E garçom aparece nas duas', () => {
    expect(nomes(filtrarEquipe(equipe, { funcoes: ['Garçom'] }))).toEqual(['Marcos', 'Rodrigo']);
    expect(nomes(filtrarEquipe(equipe, { funcoes: ['Bartender'] }))).toEqual(['Marcos']);
  });

  it('duas funções marcadas somam as pessoas, sem repetir', () => {
    expect(nomes(filtrarEquipe(equipe, { funcoes: ['Maître', 'Cozinheiro'] })))
      .toEqual(['Juliana', 'Cida']);
  });

  it('situação separa ativos de inativos', () => {
    expect(nomes(filtrarEquipe(equipe, { situacao: ['ativo'] }))).toEqual(['Marcos', 'Juliana', 'Rodrigo']);
    expect(nomes(filtrarEquipe(equipe, { situacao: ['inativo'] }))).toEqual(['Cida']);
  });

  it('a busca ignora acento e caixa, e acha por nome, sobrenome, função ou telefone', () => {
    expect(nomes(filtrarEquipe(equipe, { busca: 'MAITRE' }))).toEqual(['Juliana']);
    expect(nomes(filtrarEquipe(equipe, { busca: 'andrade' }))).toEqual(['Marcos']);
    expect(nomes(filtrarEquipe(equipe, { busca: '98877' }))).toEqual(['Marcos']);
    expect(nomes(filtrarEquipe(equipe, { busca: 'garcom' }))).toEqual(['Marcos', 'Rodrigo']);
  });

  it('função escrita sem acento ou em caixa baixa entra no mesmo filtro', () => {
    // O campo é livre: 'garcom' digitado à mão é o mesmo 'Garçom' da lista.
    const solto = pessoa({ id: '5', nome: 'Edson', funcoes: ['garcom'] });
    expect(nomes(filtrarEquipe([...equipe, solto], { funcoes: ['Garçom'] })))
      .toEqual(['Marcos', 'Rodrigo', 'Edson']);
  });

  it('busca por telefone acha o número do jeito que a tela mostra', () => {
    expect(nomes(filtrarEquipe(equipe, { busca: '(19) 99887' }))).toEqual(['Marcos']);
    expect(nomes(filtrarEquipe(equipe, { busca: '98765-0001' }))).toEqual(['Juliana']);
  });

  it('busca acha pelo e-mail, que o campo promete', () => {
    const comEmail = pessoa({ id: '6', nome: 'Alice', email: 'alice@teste.local' });
    expect(nomes(filtrarEquipe([...equipe, comEmail], { busca: 'alice@teste' }))).toEqual(['Alice']);
  });

  it('funcoesLimpas grava a grafia da lista e tira repetição', () => {
    expect(funcoesLimpas(['garcom', 'Garçom', ' BARTENDER ', 'Cerimonial'])) 
      .toEqual(['Garçom', 'Bartender', 'Cerimonial']);
  });

  it('os filtros se somam', () => {
    expect(nomes(filtrarEquipe(equipe, { funcoes: ['Garçom'], situacao: ['ativo'], busca: 'rodrigo' })))
      .toEqual(['Rodrigo']);
  });

  it('nome inteiro junta nome e sobrenome, e aguenta quem não tem sobrenome', () => {
    expect(nomeInteiro({ nome: 'Marcos', sobrenome: 'Andrade' })).toBe('Marcos Andrade');
    expect(nomeInteiro({ nome: 'Cida', sobrenome: null })).toBe('Cida');
  });

  it('as sugestões de função cobrem o que um buffet usa', () => {
    for (const f of ['Garçom', 'Bartender', 'Copeiro', 'Maître', 'Cozinheiro']) {
      expect(FUNCOES_EQUIPE, f).toContain(f);
    }
  });
});

describe('EquipeForm: o cadastro', () => {
  beforeEach(() => vi.clearAllMocks());

  const abrir = async (item: PessoaEquipe | null = null, funcaoInicial?: string) => {
    const { default: EquipeForm } = await import('@/components/crm/EquipeForm');
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <EquipeForm aberto pessoa={item} onFechar={vi.fn()} funcaoInicial={funcaoInicial} />
      </QueryClientProvider>,
    );
  };
  const salvar = () => fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));

  // Desde 16/10/2026 o Salvar fica travado enquanto falta o obrigatório, e o
  // nome já abre com a borda vermelha (antes o aviso só vinha no clique).
  it('sem nome não grava: o nome abre marcado e o Salvar travado', { timeout: 30_000 }, async () => {
    await abrir();
    const botao = screen.getByRole('button', { name: 'Salvar' });
    expect(botao).toBeDisabled();
    expect(botao).toHaveAttribute('title', 'Preencha os campos com borda vermelha');
    expect(screen.getByText('Nome *').closest('label')).toHaveAttribute('data-falta');
    salvar();
    expect(store.salvarPessoaEquipe).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText(/Nome \*/), { target: { value: 'Ana' } });
    expect(botao).toBeEnabled();
    expect(screen.getByText('Nome *').closest('label')).not.toHaveAttribute('data-falta');
  });

  it('grava nome, sobrenome, funções, diária e ativo', async () => {
    await abrir(equipe[0]);
    salvar();
    await waitFor(() => expect(store.salvarPessoaEquipe).toHaveBeenCalled());
    expect(store.salvarPessoaEquipe.mock.calls[0][0]).toMatchObject({
      empresa_id: 'emp-1', nome: 'Marcos', sobrenome: 'Andrade',
      telefone: '+5519998877665', funcoes: ['Bartender', 'Garçom'], diaria: 220, ativo: true,
    });
  });

  it('pelo orçamento traz quem já é da equipe e só acrescenta a função nova', { timeout: 30_000 }, async () => {
    store.listarEquipe.mockResolvedValueOnce(equipe);
    await abrir(null, 'Coordenador');
    await waitFor(() => expect(screen.getAllByRole('combobox').some((b) => /Já é da equipe/.test(b.textContent ?? ''))).toBe(true), { timeout: 8000 });
    fireEvent.click(screen.getAllByRole('combobox').find((b) => /Já é da equipe/.test(b.textContent ?? ''))!);
    // Quem já faz a função (ativo) não aparece: já está na lista do orçamento.
    fireEvent.click(await screen.findByRole('option', { name: /Marcos Andrade/ }, { timeout: 8000 }));
    expect(await screen.findByText(/Coordenador para Marcos Andrade/)).toBeInTheDocument();
    expect(screen.getByLabelText(/Nome \*/)).toHaveValue('Marcos');
    salvar();
    await waitFor(() => expect(store.salvarPessoaEquipe).toHaveBeenCalled());
    expect(store.salvarPessoaEquipe.mock.calls[0][0]).toMatchObject({
      id: '1', nome: 'Marcos', funcoes: ['Bartender', 'Garçom', 'Coordenador'],
    });
  });

  it('telefone incompleto não passa (mesma regra do resto do sistema)', async () => {
    await abrir(pessoa({ id: '9', nome: 'Teste', telefone: '+5519999' }));
    // Pela metade, o telefone fica vermelho e segura o Salvar (16/10/2026).
    expect(screen.getByRole('button', { name: 'Salvar' })).toBeDisabled();
    expect(screen.getByText('Telefone').closest('label')).toHaveAttribute('data-falta');
    salvar();
    expect(store.salvarPessoaEquipe).not.toHaveBeenCalled();
  });

  it('a planilha de funções aceita mais de uma, e a primeira é a principal', { timeout: 30_000 }, async () => {
    await abrir();
    // "O que faz e quanto cobra" virou uma planilha (15/10/2026): a função
    // entra pela lista no fim dela, e cada linha tem a diária própria.
    const escolher = async (nome: string) => {
      fireEvent.click(screen.getAllByRole('combobox').find((b) => /Adicionar/.test(b.textContent ?? ''))!);
      fireEvent.click(await screen.findByRole('option', { name: nome }, { timeout: 8000 }));
      await waitFor(() => expect(screen.queryByRole('option')).not.toBeInTheDocument(), { timeout: 8000 });
      // Folga para o foco voltar ao campo: com a suíte inteira rodando, 30 ms não bastavam.
      await new Promise((r) => setTimeout(r, 120));
    };
    await escolher('Bartender');
    await escolher('Garçom');
    expect(screen.getByText('principal')).toBeInTheDocument();
    expect(screen.getByTitle('Diária como Garçom')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Nome \*/), { target: { value: 'Novo' } });
    salvar();
    await waitFor(() => expect(store.salvarPessoaEquipe).toHaveBeenCalled());
    expect(store.salvarPessoaEquipe.mock.calls[0][0]).toMatchObject({
      nome: 'Novo', funcoes: ['Bartender', 'Garçom'],
    });
  });
});

describe('A aba entrou na navegação', () => {
  const ler = (c: string) => readFileSync(join(process.cwd(), c), 'utf8').replace(/\r\n/g, '\n');

  it('tem rota, item de menu e título próprio', () => {
    // Desde 27/09/2026 a Equipe mora em Cadastros (o antigo CRM).
    expect(ler('src/App.tsx')).toContain('<Route path="/cadastros/equipe" element={<EquipePage />} />');
    expect(ler('src/components/Sidebar.tsx')).toContain("href: '/cadastros/equipe'");
    expect(ler('src/lib/page-title.ts')).toContain("path.startsWith('/cadastros/equipe') ? 'Equipe' :");
  });

  it('a tabela do banco nasce com as quatro políticas do CRM', () => {
    const sql = ler('supabase/migrations/20260923180000_crm_equipe.sql');
    for (const p of ['crm_leitura', 'crm_escrita', 'crm_admin_leitura', 'crm_admin_escrita']) {
      expect(sql, p).toContain(`create policy ${p} on public.crm_equipe`);
    }
    expect(sql).toContain("funcoes     text[] not null default '{}'");
    expect(sql).toContain('ativo       boolean not null default true');
    expect(sql).not.toContain('—');
  });
});
