// Os orçamentos dentro da operação (pedido da dona, 16/10/2026: "na aba de
// operações pode colocar o orçamento também, se acaso queira fazer por lá").
// A operação lista os orçamentos do negócio (ou, sem negócio, do cliente) e
// o "Novo orçamento" abre a tela do orçamento já ligada ao evento.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { orcamentoNovo, type Orcamento } from '@/lib/precificacao';

let liberadas = new Set<string>(['produtos']);
vi.mock('@/hooks/use-acesso', () => ({ useAcesso: () => ({ pode: (k: string) => liberadas.has(k) }) }));
const orcamento = (extra: Partial<Orcamento>): Orcamento => ({ ...orcamentoNovo({ empresaId: 'emp1' }), ...extra });
const orcamentosDoNegocioOuCliente = vi.fn(async (..._a: unknown[]): Promise<Orcamento[]> => [
  orcamento({ id: 'o2', codigo: 51234, nome: 'Casamento Ana', tipo: 'proposta', versao: 2, convidados: 180, preco_total: 32500, atualizado_em: '2026-10-15T12:00:00Z' }),
  orcamento({ id: 'o1', codigo: 51233, nome: 'Casamento Ana', tipo: 'simulacao', versao: 1, convidados: 150, preco_total: 28000, atualizado_em: '2026-10-10T12:00:00Z' }),
]);
vi.mock('@/lib/precificacao-store', () => ({
  orcamentosDoNegocioOuCliente: (...a: unknown[]) => orcamentosDoNegocioOuCliente(...a),
}));

const { default: OrcamentosDaOperacao, enderecoDoNovoOrcamento } = await import('@/components/operacoes/OrcamentosDaOperacao');

function abrir(props: Partial<Parameters<typeof OrcamentosDaOperacao>[0]> = {}) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <OrcamentosDaOperacao leadId="n1" clienteId="c0" convidados={180} data="2026-11-20" nome="Casamento Ana" podeCriar {...props} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('orçamentos na operação', { timeout: 60_000 }, () => {
  beforeEach(() => {
    liberadas = new Set(['produtos']);
    orcamentosDoNegocioOuCliente.mockClear();
  });

  it('lista os orçamentos do negócio, cada um abre o dele', async () => {
    abrir();
    const quadro = screen.getByRole('region', { name: 'Orçamentos do evento' });
    const linhas = await within(quadro).findAllByRole('link', { name: /Casamento Ana/ });
    expect(orcamentosDoNegocioOuCliente).toHaveBeenCalledWith({ leadId: 'n1', clienteId: 'c0' });
    expect(linhas).toHaveLength(2);
    expect(linhas[0]).toHaveAttribute('href', '/produtos/precificacao/o2');
    expect(linhas[0]).toHaveTextContent('#51234');
    expect(linhas[0]).toHaveTextContent('Proposta');
    expect(linhas[0]).toHaveTextContent('versão 2');
    expect(linhas[0]).toHaveTextContent('180 convidados');
    expect(linhas[0].textContent?.replace(/\s/g, ' ')).toContain('R$ 32.500,00');
    expect(linhas[0]).toHaveTextContent('15/10/2026');
    expect(linhas[1]).toHaveTextContent('Simulação');
    expect(linhas[1]).not.toHaveTextContent('versão');
  });

  it('o Novo orçamento leva o negócio, o cliente, os convidados, a data e o nome', async () => {
    abrir();
    expect(screen.getByRole('link', { name: /Novo orçamento/ })).toHaveAttribute(
      'href', '/produtos/precificacao/novo?lead=n1&cliente=c0&convidados=180&data=2026-11-20&nome=Casamento+Ana',
    );
  });

  it('o endereço do novo só leva o que existe', () => {
    expect(enderecoDoNovoOrcamento({ leadId: null, clienteId: 'c0', convidados: null, data: null, nome: '  ' }))
      .toBe('/produtos/precificacao/novo?cliente=c0');
    expect(enderecoDoNovoOrcamento({ leadId: null, clienteId: null, convidados: 0, data: '', nome: null }))
      .toBe('/produtos/precificacao/novo');
  });

  it('sem negócio, sem cliente: não consulta e mostra que não há orçamento', async () => {
    abrir({ leadId: null, clienteId: null });
    expect(screen.getByText('Nenhum orçamento para este evento ainda.')).toBeInTheDocument();
    expect(orcamentosDoNegocioOuCliente).not.toHaveBeenCalled();
  });

  it('quem só lê não vê o Novo orçamento; sem Produtos e preços, nada aparece', async () => {
    const { unmount } = abrir({ podeCriar: false });
    expect(screen.queryByRole('link', { name: /Novo orçamento/ })).not.toBeInTheDocument();
    await screen.findAllByRole('link', { name: /Casamento Ana/ });
    unmount();
    liberadas = new Set(['operacoes']);
    abrir();
    expect(screen.queryByRole('region', { name: 'Orçamentos do evento' })).not.toBeInTheDocument();
  });
});
