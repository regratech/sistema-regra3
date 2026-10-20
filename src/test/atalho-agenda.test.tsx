// O atalho da Agenda comercial no cabeçalho (pedido do dono, 14/10/2026).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const estado = { liberadas: new Set(['crm']) };
vi.mock('@/hooks/use-acesso', () => ({ useAcesso: () => ({ pode: (k: string) => estado.liberadas.has(k) }) }));

const { default: AtalhoAgenda } = await import('@/components/AtalhoAgenda');

const abrirEm = (rota: string) =>
  render(<MemoryRouter initialEntries={[rota]}><AtalhoAgenda /></MemoryRouter>);

describe('atalho da Agenda', () => {
  beforeEach(() => { estado.liberadas = new Set(['crm']); });

  it('leva à Agenda comercial de qualquer tela', () => {
    abrirEm('/produtos/lista');
    const atalho = screen.getByRole('link', { name: 'Ir para a Agenda' });
    expect(atalho).toHaveAttribute('href', '/comercial/agenda');
    expect(atalho).not.toHaveAttribute('aria-current');
  });

  it('na própria Agenda fica aceso, sem sumir', () => {
    abrirEm('/comercial/agenda');
    expect(screen.getByRole('link', { name: 'Ir para a Agenda' })).toHaveAttribute('aria-current', 'page');
  });

  it('some para quem o grupo de acesso não libera a Agenda', () => {
    // Só o Calendário: a Agenda é do Comercial (funcionalidade crm).
    estado.liberadas = new Set(['eventos']);
    abrirEm('/eventos');
    expect(screen.queryByRole('link', { name: 'Ir para a Agenda' })).not.toBeInTheDocument();
  });
});
