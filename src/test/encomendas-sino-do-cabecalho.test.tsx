// O sino no cabeçalho quando o pedaço dele não carrega (rede caída, versão nova publicada): o cabeçalho continua
// inteiro. E fora das telas das Encomendas o pedaço nem é pedido.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const estado = vi.hoisted(() => ({ pode: true, pedacoPedido: 0 }));
vi.mock('@/hooks/use-acesso', () => ({ useAcesso: () => ({ pode: (k: string) => k !== 'encomendas' || estado.pode }) }));
vi.mock('@/encomendas/telas/caixa/sino-da-caixa', () => {
  estado.pedacoPedido += 1;
  throw new Error('Failed to fetch dynamically imported module');
});

const { default: TopBar } = await import('@/components/TopBar');

const esperarUmPouco = () => act(() => new Promise<void>((ok) => { setTimeout(ok, 100); }));
const abrirEm = (rota: string) => render(<MemoryRouter initialEntries={[rota]}><TopBar /></MemoryRouter>);

beforeEach(() => {
  estado.pode = true;
  // o React escreve no console o erro que a barreira segurou
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('o pedaço do sino', () => {
  // Estes vêm antes do que pede o pedaço: depois de pedido, ele fica guardado.
  it.each(['/eventos', '/admin/encomendas', '/encomendas-antigas'])('não é pedido em %s', async (rota) => {
    abrirEm(rota);
    await esperarUmPouco();
    expect(estado.pedacoPedido).toBe(0);
  });

  it('não é pedido sem a liberação', async () => {
    estado.pode = false;
    abrirEm('/encomendas');
    await esperarUmPouco();
    expect(estado.pedacoPedido).toBe(0);
  });

  it('não carregou: o cabeçalho continua, só sem o sino', async () => {
    abrirEm('/encomendas/entregas');
    await vi.waitFor(() => expect(estado.pedacoPedido).toBeGreaterThan(0));
    await esperarUmPouco();
    expect(screen.getByRole('heading', { level: 1, name: 'Entregas' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ir para a Agenda' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /^Caixa de entrada/ })).toBeNull();
  });
});
