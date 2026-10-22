// O passo Adicionais da proposta (trazido do gerador de cardápios em
// 16/10/2026): marcar guarda a cópia e soma o valor; desmarcar tira; o banco
// vazio começa com os sugeridos; sem buffet não há banco; o formulário só
// salva com o nome.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState } from 'react';
import type { PropostaVisual } from '@/lib/proposta-store';
import { ADICIONAIS_DAS_PLANILHAS, formatarDinheiro } from '@/proposta/nucleo';

// O Intl põe um espaço não separável depois do R$; o toHaveTextContent compara com espaço comum.
const dinheiro = (v: number) => formatarDinheiro(v).replace(/\s/g, ' ');

vi.mock('@/integrations/supabase/client', () => ({ supabase: {}, cal: () => ({}), db: () => ({}) }));

const listarAdicionais = vi.fn(async (_empresaId: string) => [] as { id: string; dados: Record<string, unknown> & { nome: string }; ordem: number }[]);
const salvarAdicional = vi.fn(async (..._a: unknown[]) => 'novo-id');
const excluirAdicional = vi.fn(async (_id: string) => {});
vi.mock('@/lib/proposta-store', () => ({
  listarAdicionais: (empresaId: string) => listarAdicionais(empresaId),
  salvarAdicional: (...a: unknown[]) => salvarAdicional(...a),
  excluirAdicional: (id: string) => excluirAdicional(id),
}));

import PassoAdicionais from '@/components/proposta/PassoAdicionais';
import AdicionalForm from '@/components/proposta/AdicionalForm';

const visualVazio = (): PropostaVisual => ({
  orcamento_id: 'orc-1', modelo_id: null, documento: 'modelo', paginas_desligadas: [], momentos: [], textos: {}, fotos: {}, cores: {},
  adicionais: {}, selos: {}, evento: {}, adicionais_escolhidos: [],
});

const PAELLA = { id: 'r1', dados: { nome: 'Paella espanhola', grupo: 'Estações Gastronômicas', porConvidado: 25, inclui: ['Paella valenciana'] }, ordem: 0 };
const CHURROS = { id: 'r2', dados: { nome: 'Carrinho de churros', grupo: 'Carrinhos Gourmet', porConvidado: 15 }, ordem: 1 };

function montar(props: { empresaId?: string | null; inicial?: PropostaVisual; onMudar?: (v: PropostaVisual) => void } = {}) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  function Casca() {
    const [visual, setVisual] = useState(props.inicial ?? visualVazio());
    return (
      <PassoAdicionais
        empresaId={props.empresaId === undefined ? 'emp1' : props.empresaId}
        convidados={100}
        visual={visual}
        podeEditar
        porConvidadoDoCardapio={150}
        onMudar={(v) => { props.onMudar?.(v); setVisual(v); }}
      />
    );
  }
  return render(<QueryClientProvider client={qc}><Casca /></QueryClientProvider>);
}

beforeEach(() => {
  listarAdicionais.mockReset();
  salvarAdicional.mockReset();
  excluirAdicional.mockReset();
  salvarAdicional.mockResolvedValue('novo-id');
});

describe('PassoAdicionais', () => {
  it('marcar guarda a cópia do adicional e soma o valor; desmarcar tira', { timeout: 30_000 }, async () => {
    listarAdicionais.mockResolvedValue([PAELLA, CHURROS]);
    const onMudar = vi.fn();
    montar({ onMudar });

    const caixa = await screen.findByRole('checkbox', { name: 'Paella espanhola' });
    expect(screen.getByText('Estações gastronômicas')).toBeInTheDocument();
    expect(screen.getByText('Carrinhos gourmet')).toBeInTheDocument();
    fireEvent.click(caixa);

    const marcado = onMudar.mock.calls.at(-1)![0] as PropostaVisual;
    expect(marcado.adicionais_escolhidos).toHaveLength(1);
    expect(marcado.adicionais_escolhidos[0]).toMatchObject({ id: 'r1', nome: 'Paella espanhola', porConvidado: 25 });
    // A barra de baixo: o adicional entra no total (150 + 25).
    const barra = screen.getByLabelText('Total dos adicionais');
    expect(barra).toHaveTextContent('1 adicional marcado');
    expect(barra).toHaveTextContent(dinheiro(25));
    expect(barra).toHaveTextContent(dinheiro(175));
    expect(barra).toHaveTextContent(dinheiro(2500));

    fireEvent.click(screen.getByRole('checkbox', { name: 'Paella espanhola' }));
    const desmarcado = onMudar.mock.calls.at(-1)![0] as PropostaVisual;
    expect(desmarcado.adicionais_escolhidos).toEqual([]);
    expect(screen.getByLabelText('Total dos adicionais')).toHaveTextContent('0 adicionais marcados');
  });

  it('o adicional que saiu do banco continua na proposta pela cópia', { timeout: 30_000 }, async () => {
    listarAdicionais.mockResolvedValue([CHURROS]);
    const inicial = { ...visualVazio(), adicionais_escolhidos: [{ ...PAELLA.dados, id: 'r1' }] };
    montar({ inicial });
    expect(await screen.findByRole('checkbox', { name: 'Paella espanhola' })).toBeChecked();
    expect(screen.getByText(/só nesta proposta/)).toBeInTheDocument();
  });

  it('"Ver" abre a conta do adicional', { timeout: 30_000 }, async () => {
    listarAdicionais.mockResolvedValue([PAELLA]);
    montar();
    fireEvent.click(await screen.findByRole('button', { name: 'Ver Paella espanhola' }));
    expect(await screen.findByLabelText('Conta do adicional')).toHaveTextContent(dinheiro(2500));
    expect(screen.getByText('Paella valenciana')).toBeInTheDocument();
  });

  it('banco vazio: "Começar com os sugeridos" põe os sugeridos no banco, na ordem', { timeout: 30_000 }, async () => {
    listarAdicionais.mockResolvedValue([]);
    montar();
    fireEvent.click(await screen.findByRole('button', { name: /Começar com os sugeridos/ }));
    await waitFor(() => expect(salvarAdicional).toHaveBeenCalledTimes(ADICIONAIS_DAS_PLANILHAS.length));
    ADICIONAIS_DAS_PLANILHAS.forEach((a, i) => {
      expect(salvarAdicional.mock.calls[i][0]).toBe('emp1');
      expect(salvarAdicional.mock.calls[i][1]).toMatchObject({ nome: a.nome, grupo: a.grupo });
    });
    // Depois de semear, o banco é lido de novo.
    await waitFor(() => expect(listarAdicionais.mock.calls.length).toBeGreaterThanOrEqual(2));
  });

  it('sem buffet (orçamento da Regra 3) não há banco', { timeout: 30_000 }, async () => {
    montar({ empresaId: null });
    expect(screen.getByText('Sem banco de adicionais neste orçamento')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Novo adicional/ })).toBeNull();
    expect(listarAdicionais).not.toHaveBeenCalled();
  });
});

describe('AdicionalForm', () => {
  it('Salvar só libera com o nome preenchido', { timeout: 30_000 }, async () => {
    const onSalvar = vi.fn();
    render(<AdicionalForm aberto adicional={null} onSalvar={onSalvar} onFechar={() => {}} />);

    const salvar = screen.getByRole('button', { name: /Salvar/ });
    expect(salvar).toBeDisabled();
    expect(salvar.parentElement).toHaveAttribute('title', 'Preencha os campos com borda vermelha');
    // A borda vermelha desde a abertura.
    expect(screen.getByLabelText('Nome do adicional').closest('label')).toHaveAttribute('data-falta', 'true');

    fireEvent.change(screen.getByTitle('Valor por convidado'), { target: { value: '4500' } });
    expect(salvar).toBeDisabled();

    fireEvent.change(screen.getByLabelText('Nome do adicional'), { target: { value: 'Estação de risotos' } });
    expect(salvar).toBeEnabled();
    fireEvent.click(salvar);
    expect(onSalvar).toHaveBeenCalledTimes(1);
    expect(onSalvar.mock.calls[0][0]).toMatchObject({ nome: 'Estação de risotos', porConvidado: 45, grupo: 'Estações Gastronômicas', itens: [] });
  });

  it('com a conta, salva os itens e os percentuais', { timeout: 30_000 }, async () => {
    const onSalvar = vi.fn();
    render(<AdicionalForm aberto adicional={null} onSalvar={onSalvar} onFechar={() => {}} />);
    fireEvent.change(screen.getByLabelText('Nome do adicional'), { target: { value: 'Ilha de queijos' } });
    fireEvent.click(screen.getByRole('radio', { name: 'Conta do adicional' }));
    const salvar = screen.getByRole('button', { name: /Salvar/ });
    // A linha nova do item ainda sem nome trava o Salvar.
    expect(salvar).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Nome do item 1'), { target: { value: 'Brie' } });
    fireEvent.change(screen.getByTitle('Custo do item 1'), { target: { value: '100000' } });
    fireEvent.change(screen.getByLabelText('Margem do adicional'), { target: { value: '50' } });
    fireEvent.change(screen.getByLabelText('Comissão do adicional'), { target: { value: '0' } });
    fireEvent.change(screen.getByLabelText('Imposto do adicional'), { target: { value: '0' } });
    expect(screen.getByLabelText('Prévia da conta')).toHaveTextContent(dinheiro(20));
    fireEvent.click(salvar);
    const salvo = onSalvar.mock.calls[0][0];
    expect(salvo).toMatchObject({ nome: 'Ilha de queijos', pax: 100, margemPct: 50, itens: [{ nome: 'Brie', custo: 1000 }] });
    expect(salvo.porConvidado).toBeUndefined();
  });

  it('o adicional novo nasce com margem de 40% e a comissão e o imposto do buffet, não com 0', () => {
    const { unmount } = render(<AdicionalForm aberto adicional={null} onSalvar={() => {}} onFechar={() => {}} />);
    fireEvent.click(screen.getByRole('radio', { name: 'Conta do adicional' }));
    expect(screen.getByLabelText('Margem do adicional')).toHaveValue('40');
    expect(screen.getByLabelText('Comissão do adicional')).toHaveValue('2');
    expect(screen.getByLabelText('Imposto do adicional')).toHaveValue('18');
    unmount();
    render(<AdicionalForm aberto adicional={null} percentuais={{ comissao: 1, imposto: 6 }} onSalvar={() => {}} onFechar={() => {}} />);
    fireEvent.click(screen.getByRole('radio', { name: 'Conta do adicional' }));
    expect(screen.getByLabelText('Comissão do adicional')).toHaveValue('1');
    expect(screen.getByLabelText('Imposto do adicional')).toHaveValue('6');
  });
});
