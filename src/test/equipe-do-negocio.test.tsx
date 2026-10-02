// A equipe do evento (aba Interno do negócio) (pedido do dono, 28/09/2026): quem trabalha no
// evento, por quantos dias, a diária de cada um, o total e o custo por
// convidado, e o cadastro rápido de um colaborador.
import { useState } from 'react';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { PessoaEquipe } from '@/lib/crm';

const dados = vi.hoisted(() => ({ equipe: [] as unknown[], noDia: [] as unknown[] }));
const loja = vi.hoisted(() => ({
  salvarPessoaEquipe: vi.fn(async (p: Record<string, unknown>) => ({
    id: 'p-nova', criado_em: '2026-09-28T20:00:00Z', atualizado_em: '2026-09-28T20:00:00Z',
    sobrenome: null, telefone: null, email: null, observacoes: null, funcoes: [], diaria: null, ativo: true,
    ...p,
  })),
}));

vi.mock('@/hooks/use-crm', () => ({
  useEquipe: () => ({ data: dados.equipe, isLoading: false }),
  useEscaladosNoDia: () => ({ data: dados.noDia }),
  // O cadastro da pessoa (EquipeForm), que abre no clique do nome, lê estes dois.
  useCrm: () => ({ empresaId: 'emp-1' }),
}));
vi.mock('@/contexts/CrmEscopoContext', () => ({ useEscopo: () => ({ empresaAlvo: 'emp-1' }) }));
vi.mock('@/lib/crm-store', () => ({ salvarPessoaEquipe: loja.salvarPessoaEquipe }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const { default: EquipeDoNegocio } = await import('@/components/crm/EquipeDoNegocio');

const pessoa = (id: string, nome: string, sobrenome: string, funcoes: string[], diaria: number | null, extra: Partial<PessoaEquipe> = {}): PessoaEquipe => ({
  id, empresa_id: 'emp-1', nome, sobrenome, funcoes, diaria, ativo: true,
  telefone: null, email: null, observacoes: null,
  criado_em: '2026-09-23T12:00:00Z', atualizado_em: '2026-09-23T12:00:00Z', ...extra,
});

type Item = { pessoaId: string; dias: number; diaria: number | null };

/** O componente é controlado: aqui a lista vive num estado, como no LeadForm. */
function Montar({ inicial, convidados = 100, somenteLeitura = false, aoMudar }: {
  inicial: Item[]; convidados?: number | null; somenteLeitura?: boolean; aoMudar?: (v: Item[]) => void;
}) {
  const [valor, setValor] = useState(inicial);
  return (
    <EquipeDoNegocio
      empresaId="emp-1"
      convidados={convidados}
      valor={valor}
      onChange={(v) => { setValor(v); aoMudar?.(v); }}
      somenteLeitura={somenteLeitura}
    />
  );
}

const abrir = (props: Parameters<typeof Montar>[0]) => render(
  <QueryClientProvider client={new QueryClient()}><Montar {...props} /></QueryClientProvider>,
);

// O leitor da tela troca o espaço fixo do R$ por um espaço comum; o esperado faz o mesmo.
const moeda = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }).replace(/\u00a0/g, ' ');

beforeEach(() => {
  vi.clearAllMocks();
  dados.noDia = [];
  dados.equipe = [
    pessoa('p1', 'Wesley', 'Amorim', ['Garçom'], 200),
    pessoa('p2', 'Tatiane', 'Rezende', ['Maître'], 300),
    pessoa('p3', 'Cleber', 'Nogueira', ['Bartender'], null),
    pessoa('p4', 'Fábio', 'Drummond', ['Garçom'], 180, { ativo: false }),
    pessoa('p9', 'Outro', 'Buffet', ['Garçom'], 999, { empresa_id: 'emp-2' }),
  ];
});

describe('EquipeDoNegocio: o resumo', () => {
  it('soma diária vezes dias e divide pelos convidados', () => {
    abrir({ inicial: [{ pessoaId: 'p1', dias: 2, diaria: null }, { pessoaId: 'p2', dias: 1, diaria: null }] });
    expect(screen.getByText('100 convidados')).toBeInTheDocument();
    // 2 x 200 + 1 x 300 = 700; 700 / 100 = 7 por convidado.
    expect(screen.getByText(`2 pessoas · total ${moeda(700)} · ${moeda(7)} por convidado`)).toBeInTheDocument();
  });

  it('sem convidados informados, diz isso e não calcula o custo por convidado', () => {
    abrir({ inicial: [{ pessoaId: 'p1', dias: 1, diaria: null }], convidados: null });
    expect(screen.getByText('Convidados ainda não informados')).toBeInTheDocument();
    expect(screen.getByText(`1 pessoa · total ${moeda(200)}`)).toBeInTheDocument();
  });

  it('quem não tem diária aparece como sem diária e conta zero', () => {
    abrir({ inicial: [{ pessoaId: 'p1', dias: 1, diaria: null }, { pessoaId: 'p3', dias: 3, diaria: null }] });
    expect(screen.getByText(`2 pessoas · total ${moeda(200)} · ${moeda(2)} por convidado · 1 sem diária`)).toBeInTheDocument();
  });
});

describe('EquipeDoNegocio: dias e diária de cada pessoa', () => {
  it('mais um dia sobe o subtotal e o total', () => {
    const aoMudar = vi.fn();
    abrir({ inicial: [{ pessoaId: 'p1', dias: 1, diaria: null }], aoMudar });
    fireEvent.click(screen.getByRole('button', { name: 'Um dia a mais para Wesley Amorim' }));
    expect(aoMudar).toHaveBeenLastCalledWith([{ pessoaId: 'p1', dias: 2, diaria: null }]);
    expect(screen.getByText(`1 pessoa · total ${moeda(400)} · ${moeda(4)} por convidado`)).toBeInTheDocument();
  });

  it('a diária deste evento pode ser outra; igual à do cadastro volta a ser a do cadastro', () => {
    const aoMudar = vi.fn();
    abrir({ inicial: [{ pessoaId: 'p1', dias: 1, diaria: null }], aoMudar });
    const diaria = screen.getByLabelText('Diária de Wesley Amorim');
    fireEvent.change(diaria, { target: { value: '25000' } });
    expect(aoMudar).toHaveBeenLastCalledWith([{ pessoaId: 'p1', dias: 1, diaria: 250 }]);
    expect(screen.getByText(`Diária do cadastro: ${moeda(200)}`)).toBeInTheDocument();
    // Voltou para o valor do cadastro: grava nulo, e um reajuste no cadastro continua valendo.
    fireEvent.change(diaria, { target: { value: '20000' } });
    expect(aoMudar).toHaveBeenLastCalledWith([{ pessoaId: 'p1', dias: 1, diaria: null }]);
  });

  it('tirar a pessoa da equipe do evento', () => {
    const aoMudar = vi.fn();
    abrir({ inicial: [{ pessoaId: 'p1', dias: 1, diaria: null }, { pessoaId: 'p2', dias: 1, diaria: null }], aoMudar });
    fireEvent.click(screen.getByRole('button', { name: 'Tirar Wesley Amorim da equipe do evento' }));
    expect(aoMudar).toHaveBeenLastCalledWith([{ pessoaId: 'p2', dias: 1, diaria: null }]);
  });
});

describe('EquipeDoNegocio: escolher e cadastrar', () => {
  it('a lista oferece só gente ativa do buffet do negócio', async () => {
    abrir({ inicial: [] });
    fireEvent.click(screen.getByRole('button', { name: 'Escolher quem trabalha no evento' }));
    const lista = await screen.findByRole('listbox');
    expect(within(lista).getByText(/Wesley Amorim/)).toBeInTheDocument();
    expect(within(lista).getByText(/Tatiane Rezende/)).toBeInTheDocument();
    expect(within(lista).queryByText(/Fábio Drummond/)).not.toBeInTheDocument();
    expect(within(lista).queryByText(/Outro Buffet/)).not.toBeInTheDocument();
  });

  it('escolher inclui a pessoa com 1 dia e a diária do cadastro', async () => {
    const aoMudar = vi.fn();
    abrir({ inicial: [], aoMudar });
    fireEvent.click(screen.getByRole('button', { name: 'Escolher quem trabalha no evento' }));
    fireEvent.click(await screen.findByText(/Tatiane Rezende/));
    expect(aoMudar).toHaveBeenLastCalledWith([{ pessoaId: 'p2', dias: 1, diaria: null }]);
  });

  it('cadastrar um colaborador grava no cadastro do buffet e já inclui no evento', async () => {
    const aoMudar = vi.fn();
    abrir({ inicial: [], aoMudar });
    fireEvent.click(screen.getByRole('button', { name: 'Cadastrar colaborador' }));
    fireEvent.change(screen.getByLabelText('Nome *'), { target: { value: 'Neide' } });
    fireEvent.click(screen.getByRole('button', { name: 'Cadastrar e incluir' }));
    await waitFor(() => expect(loja.salvarPessoaEquipe).toHaveBeenCalled());
    expect(loja.salvarPessoaEquipe.mock.calls[0][0]).toMatchObject({ empresa_id: 'emp-1', nome: 'Neide', ativo: true });
    await waitFor(() => expect(aoMudar).toHaveBeenLastCalledWith([{ pessoaId: 'p-nova', dias: 1, diaria: null }]));
  });

  it('cadastrar sem nome não grava', () => {
    abrir({ inicial: [] });
    fireEvent.click(screen.getByRole('button', { name: 'Cadastrar colaborador' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cadastrar e incluir' }));
    expect(loja.salvarPessoaEquipe).not.toHaveBeenCalled();
  });
});

describe('EquipeDoNegocio: só leitura', () => {
  it('mostra a equipe e o total sem nenhum controle de edição', () => {
    abrir({ inicial: [{ pessoaId: 'p1', dias: 2, diaria: null }], somenteLeitura: true });
    expect(screen.getByText('Wesley Amorim')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Escolher quem trabalha no evento' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cadastrar colaborador' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Tirar/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Um dia a mais/ })).not.toBeInTheDocument();
  });
});

describe('EquipeDoNegocio: editar o colaborador', () => {
  it('clicar no nome abre o cadastro da pessoa para editar', async () => {
    abrir({ inicial: [{ pessoaId: 'p1', dias: 1, diaria: null }] });
    fireEvent.click(screen.getByRole('button', { name: 'Wesley Amorim' }));
    expect(await screen.findByText('Editar pessoa da equipe')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Wesley')).toBeInTheDocument();
  });

  it('em só leitura o nome não abre nada', () => {
    abrir({ inicial: [{ pessoaId: 'p1', dias: 1, diaria: null }], somenteLeitura: true });
    expect(screen.queryByRole('button', { name: 'Wesley Amorim' })).not.toBeInTheDocument();
  });
});

describe('EquipeDoNegocio: quem já está em outro evento no mesmo dia', () => {
  beforeEach(() => {
    dados.noDia = [
      { pessoa_id: 'p1', lead_id: 'outro-1', evento: 'Festa junina Pedra Lume' },
      { pessoa_id: 'p1', lead_id: 'outro-2', evento: 'Casamento Júlia & Bernardo' },
    ];
  });

  it('a linha da pessoa avisa em quais eventos ela já está', () => {
    abrir({ inicial: [{ pessoaId: 'p1', dias: 1, diaria: null }, { pessoaId: 'p2', dias: 1, diaria: null }] });
    expect(screen.getByText('Também em: Festa junina Pedra Lume, Casamento Júlia & Bernardo')).toBeInTheDocument();
    // Só quem está em outro evento ganha o aviso.
    expect(screen.getAllByText(/Também em:/)).toHaveLength(1);
    expect(screen.getByText(/1 em outro evento no dia/)).toBeInTheDocument();
  });

  it('a lista de escolha avisa antes de incluir', async () => {
    abrir({ inicial: [] });
    fireEvent.click(screen.getByRole('button', { name: 'Escolher quem trabalha no evento' }));
    const lista = await screen.findByRole('listbox');
    const wesley = within(lista).getByText(/Wesley Amorim/).closest('[cmdk-item]') as HTMLElement;
    expect(within(wesley).getByText('Em outro evento')).toBeInTheDocument();
    const tatiane = within(lista).getByText(/Tatiane Rezende/).closest('[cmdk-item]') as HTMLElement;
    expect(within(tatiane).queryByText('Em outro evento')).not.toBeInTheDocument();
  });

  it('sem ninguém em outro evento, nada de aviso', () => {
    dados.noDia = [];
    abrir({ inicial: [{ pessoaId: 'p1', dias: 1, diaria: null }] });
    expect(screen.queryByText(/Também em:/)).not.toBeInTheDocument();
    expect(screen.queryByText(/em outro evento no dia/)).not.toBeInTheDocument();
  });
});

describe('nomeDoEvento: o outro evento com o nome do cliente', () => {
  it('título com o cliente entre parênteses; sem título, o cliente; igual, uma vez só', async () => {
    const { nomeDoEvento } = await vi.importActual<typeof import('@/lib/crm')>('@/lib/crm');
    expect(nomeDoEvento('Festa junina Pedra Lume 2027', 'Colégio Pedra Lume')).toBe('Festa junina Pedra Lume 2027 (Colégio Pedra Lume)');
    expect(nomeDoEvento(null, 'Colégio Pedra Lume')).toBe('Colégio Pedra Lume');
    expect(nomeDoEvento('  ', 'Ana Souza')).toBe('Ana Souza');
    expect(nomeDoEvento('Ana Souza', 'ana souza')).toBe('Ana Souza');
    expect(nomeDoEvento('Casamento', null)).toBe('Casamento');
    expect(nomeDoEvento(null, null)).toBe('Outro evento');
  });
});
