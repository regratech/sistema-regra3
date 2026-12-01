// TEXTO NOVO: o aviso segura o clique no link interno sem engolir o `onClick` do próprio link (a gaveta do menu no celular
// fecha nele) e sem deixar o roteador navegar.
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { Link, MemoryRouter, useLocation } from 'react-router-dom';
import '@/cardapios/telas/testes-apoio/preparar-telas';
import { AvisoDeSaida } from './aviso-de-saida';

function Tela() {
  const [gavetaAberta, setGavetaAberta] = useState(true);
  return (
    <>
      <p data-testid="onde">{useLocation().pathname}</p>
      <p>{gavetaAberta ? 'gaveta aberta' : 'gaveta fechada'}</p>
      <Link to="/outra" onClick={() => setGavetaAberta(false)}>
        Ir para outra
      </Link>
      <AvisoDeSaida ativo={() => true} antesDeSair={async () => false} texto="Você tem alterações pendentes." />
    </>
  );
}

describe('AvisoDeSaida e o onClick do link', () => {
  it('o onClick do link roda (fecha a gaveta), o aviso aparece e a rota não muda; "Sair mesmo assim" navega', async () => {
    const usuario = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/aqui']}>
        <Tela />
      </MemoryRouter>,
    );
    await usuario.click(screen.getByRole('link', { name: 'Ir para outra' }));
    expect(screen.getByText('gaveta fechada')).toBeInTheDocument();
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    expect(screen.getByTestId('onde')).toHaveTextContent('/aqui');

    await usuario.click(screen.getByRole('button', { name: 'Sair mesmo assim' }));
    await waitFor(() => expect(screen.getByTestId('onde')).toHaveTextContent('/outra'));
  });
});
