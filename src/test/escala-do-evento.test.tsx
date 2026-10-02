// Quem trabalha no evento: a escala dentro do negócio.
//
// Pedido do dono em 23/09/2026: "coloca opção para ele selecionar a equipe que
// vai trabalhar nesse evento, pode ser colocado em qualquer fase do funil".
//
// O que este teste guarda:
//   1. a lista oferece os ATIVOS, e o inativo só aparece se já estiver na
//      escala (senão ficava preso no evento, sem jeito de tirar);
//   2. marcar e desmarcar, pelo item e pelo chip;
//   3. a soma das diárias conta só quem tem diária cadastrada;
//   4. o store grava a DIFERENÇA, não apaga tudo para reinserir;
//   5. salvar antes de a escala chegar NÃO apaga a escala do evento.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import EscalaDoEvento from '@/components/crm/EscalaDoEvento';
import type { PessoaEquipe } from '@/lib/crm';

const pessoa = (p: Partial<PessoaEquipe> & { id: string; nome: string }): PessoaEquipe => ({
  sobrenome: null, telefone: null, email: null, funcoes: [], diaria: null,
  observacoes: null, ativo: true, empresa_id: 'emp-1',
  criado_em: '2026-09-23T12:00:00Z', atualizado_em: '2026-09-23T12:00:00Z', ...p,
});

const WESLEY = pessoa({ id: 'p1', nome: 'Wesley', sobrenome: 'Amorim', funcoes: ['Garçom', 'Bartender'], diaria: 220 });
const SANDRA = pessoa({ id: 'p2', nome: 'Sandra', sobrenome: 'Vilela', funcoes: ['Copeiro'], diaria: 180 });
const CLEBER = pessoa({ id: 'p3', nome: 'Cleber', sobrenome: 'Nogueira', funcoes: ['Bartender'] });
const FABIO = pessoa({ id: 'p4', nome: 'Fábio', sobrenome: 'Drummond', ativo: false, funcoes: ['Garçom'] });

const TODOS = [WESLEY, SANDRA, CLEBER, FABIO];

function abrir(valor: string[], pessoas = TODOS) {
  const onChange = vi.fn();
  render(<EscalaDoEvento pessoas={pessoas} valor={valor} onChange={onChange} />);
  fireEvent.click(screen.getByRole('button', { name: 'Escolher quem trabalha no evento' }));
  return { onChange };
}

describe('Escala do evento', () => {
  it('oferece os ativos e deixa o inativo de fora', () => {
    abrir([]);
    // Pelo item da lista, e não pelo texto solto: o nome também aparece no
    // chip de quem já está na escala.
    expect(screen.getByRole('option', { name: /Wesley Amorim/ })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /Fábio Drummond/ })).not.toBeInTheDocument();
  });

  it('inativo que já está na escala continua aparecendo, para poder sair', () => {
    abrir(['p4']);
    expect(screen.getByRole('option', { name: /Fábio Drummond/ })).toBeInTheDocument();
  });

  it('a função aparece junto do nome, que é como se escolhe quem chamar', () => {
    abrir([]);
    expect(screen.getByText(/Garçom, Bartender/)).toBeInTheDocument();
  });

  it('clicar numa pessoa a põe na escala', () => {
    const { onChange } = abrir(['p1']);
    fireEvent.click(screen.getByRole('option', { name: /Sandra Vilela/ }));
    expect(onChange).toHaveBeenCalledWith(['p1', 'p2']);
  });

  it('clicar de novo tira da escala', () => {
    const { onChange } = abrir(['p1', 'p2']);
    fireEvent.click(screen.getByRole('option', { name: /Sandra Vilela/ }));
    expect(onChange).toHaveBeenCalledWith(['p1']);
  });

  it('o x do chip tira a pessoa', () => {
    const onChange = vi.fn();
    render(<EscalaDoEvento pessoas={TODOS} valor={['p1', 'p2']} onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: /Tirar Wesley Amorim da escala/i }));
    expect(onChange).toHaveBeenCalledWith(['p2']);
  });

  it('a soma das diárias diz quantos entraram na conta', () => {
    // Cleber não tem diária: somar 400 e chamar de "a escala" seria mentira.
    render(<EscalaDoEvento pessoas={TODOS} valor={['p1', 'p2', 'p3']} onChange={vi.fn()} />);
    expect(screen.getByText(/Diárias de 2 de 3 somam/)).toBeInTheDocument();
    expect(screen.getByText(/R\$\s?400,00/)).toBeInTheDocument();
  });

  it('sem ninguém cadastrado, manda para o lugar do cadastro', () => {
    abrir([], []);
    expect(screen.getByText(/CRM, Equipe/)).toBeInTheDocument();
  });
});

// ── O store: gravar a escala ──────────────────────────────────────────────

const banco = vi.hoisted(() => ({
  linhas: [] as { pessoa_id: string }[],
  inseridos: [] as unknown[],
  apagados: [] as string[],
  erroAoLer: null as Error | null,
}));

vi.mock('@/integrations/supabase/client', () => {
  const tabela = () => ({
    select: () => ({
      eq: async () => (banco.erroAoLer
        ? { data: null, error: banco.erroAoLer }
        : { data: banco.linhas, error: null }),
    }),
    insert: async (linhas: unknown) => { banco.inseridos.push(linhas); return { error: null }; },
    delete: () => ({
      eq: () => ({
        in: async (_col: string, ids: string[]) => { banco.apagados.push(...ids); return { error: null }; },
      }),
    }),
  });
  const cliente = { from: () => tabela(), rpc: () => tabela(), schema: () => cliente };
  return { supabase: cliente, cal: () => cliente, db: () => cliente, urlDaTelaDeSenha: () => '' };
});

// Só os ids: 1 dia e a diária do cadastro (o que a tela de antes da aba Equipe manda).
const pessoas = (ids: string[]) => ids.map((pessoaId) => ({ pessoaId, dias: 1, diaria: null }));

describe('Gravar a escala', () => {
  beforeEach(() => {
    banco.linhas = []; banco.inseridos = []; banco.apagados = []; banco.erroAoLer = null;
  });

  it('grava só a diferença: entra quem falta e sai quem sobra', async () => {
    const { salvarEquipeDoLead } = await import('@/lib/crm-store');
    banco.linhas = [{ pessoa_id: 'p1' }, { pessoa_id: 'p2' }];
    await salvarEquipeDoLead({ leadId: 'neg-1', empresaId: 'emp-1', pessoas: pessoas(['p2', 'p3']) });

    expect(banco.inseridos).toEqual([[{ lead_id: 'neg-1', empresa_id: 'emp-1', pessoa_id: 'p3' }]]);
    expect(banco.apagados).toEqual(['p1']);
  });

  it('escala igual não toca no banco', async () => {
    const { salvarEquipeDoLead } = await import('@/lib/crm-store');
    banco.linhas = [{ pessoa_id: 'p1' }];
    await salvarEquipeDoLead({ leadId: 'neg-1', empresaId: 'emp-1', pessoas: pessoas(['p1']) });

    expect(banco.inseridos).toEqual([]);
    expect(banco.apagados).toEqual([]);
  });

  it('a mesma pessoa repetida na lista entra uma vez só', async () => {
    const { salvarEquipeDoLead } = await import('@/lib/crm-store');
    await salvarEquipeDoLead({ leadId: 'neg-1', empresaId: 'emp-1', pessoas: pessoas(['p1', 'p1']) });
    expect(banco.inseridos).toEqual([[{ lead_id: 'neg-1', empresa_id: 'emp-1', pessoa_id: 'p1' }]]);
  });

  it('se a leitura falhar, não apaga nada', async () => {
    const { salvarEquipeDoLead } = await import('@/lib/crm-store');
    banco.erroAoLer = new Error('sem rede');
    await expect(
      salvarEquipeDoLead({ leadId: 'neg-1', empresaId: 'emp-1', pessoas: pessoas([]) }),
    ).rejects.toThrow('sem rede');
    expect(banco.apagados).toEqual([]);
  });
});
