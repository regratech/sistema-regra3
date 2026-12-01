// TEXTO NOVO: o app usa BrowserRouter (não é um roteador de dados). O gerador usava `useBlocker`, que lança fora de um roteador
// de dados: abrir qualquer cardápio caía. Aqui o cardápio abre num MemoryRouter comum, como no app, e o aviso de saída segura
// os links internos quando há o que perder.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { Link, MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { cardapioDeTeste, ALMOCO_TIPO_2 } from '@/cardapios/testes/catalogo-gravado';
import { prepararApi } from '../testes-apoio/telas-apoio';
import { RotaDoCardapio } from './pagina-cardapio';

function Onde() {
  return <p data-testid="onde">{useLocation().pathname}</p>;
}

function abrir(endereco: string) {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[endereco]}>
        <Link to="/cardapios">Meus cardápios</Link>
        <Onde />
        <Routes>
          <Route path="/cardapios" element={<p>Lista</p>} />
          <Route path="/cardapios/:id" element={<RotaDoCardapio />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('cardápio sob o roteador comum do app (sem roteador de dados)', () => {
  it('abre sem cair e sai sem perguntar quando não há o que perder', async () => {
    const usuario = userEvent.setup();
    prepararApi([cardapioDeTeste(ALMOCO_TIPO_2, { id: 'c1', nome: 'Almoço da diretoria' })]);
    abrir('/cardapios/c1');
    expect(await screen.findByRole('navigation', { name: 'Etapas do cardápio' })).toBeInTheDocument();

    await usuario.click(screen.getByRole('link', { name: 'Meus cardápios' }));
    await waitFor(() => expect(screen.getByTestId('onde')).toHaveTextContent('/cardapios'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('com alteração pendente, o link interno pergunta; "Continuar aqui" fica e "Sair mesmo assim" sai', async () => {
    const usuario = userEvent.setup();
    const api = prepararApi([cardapioDeTeste(ALMOCO_TIPO_2, { id: 'c1', nome: 'Almoço da diretoria' })]);
    // Um salvamento que falha deixa a alteração pendente (e o aviso pergunta, em vez de salvar sozinho)
    api.interceptar((_caminho, opcoes) => (opcoes.method === 'PUT' ? Response.json({ erro: 'Sem conexão' }, { status: 500 }) : undefined));
    abrir('/cardapios/c1');
    await screen.findByRole('navigation', { name: 'Etapas do cardápio' });
    await usuario.click(screen.getByRole('button', { name: '2. Serviços' }));
    const nome = await screen.findByRole('textbox', { name: 'Nome do cardápio' });
    await usuario.clear(nome);
    await usuario.type(nome, 'Outro nome');

    await usuario.click(screen.getByRole('link', { name: 'Meus cardápios' }));
    const aviso = await screen.findByRole('dialog');
    expect(within(aviso).getByRole('heading', { name: 'Sair sem salvar?' })).toBeInTheDocument();
    expect(screen.getByTestId('onde')).toHaveTextContent('/cardapios/c1');

    await usuario.click(within(aviso).getByRole('button', { name: 'Continuar aqui' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByTestId('onde')).toHaveTextContent('/cardapios/c1');

    await usuario.click(screen.getByRole('link', { name: 'Meus cardápios' }));
    await usuario.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Sair mesmo assim' }));
    await waitFor(() => expect(screen.getByTestId('onde')).toHaveTextContent(/^\/cardapios$/));
  });

  // O aviso de recarregar/fechar a aba é o do salvamento (salvamento.ts), como no gerador: o AvisoDeSaida não acrescenta outro
  it('recarregar ou fechar a aba só pede confirmação com alteração por salvar (beforeunload do salvamento)', async () => {
    const usuario = userEvent.setup();
    const api = prepararApi([cardapioDeTeste(ALMOCO_TIPO_2, { id: 'c1', nome: 'Almoço da diretoria' })]);
    api.interceptar((_caminho, opcoes) => (opcoes.method === 'PUT' ? Response.json({ erro: 'Sem conexão' }, { status: 500 }) : undefined));
    abrir('/cardapios/c1');
    await screen.findByRole('navigation', { name: 'Etapas do cardápio' });

    const livre = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(livre);
    expect(livre.defaultPrevented).toBe(false);

    await usuario.click(screen.getByRole('button', { name: '2. Serviços' }));
    const nome = await screen.findByRole('textbox', { name: 'Nome do cardápio' });
    await usuario.clear(nome);
    await usuario.type(nome, 'Outro nome');
    const preso = new Event('beforeunload', { cancelable: true });
    fireEvent(window, preso);
    expect(preso.defaultPrevented).toBe(true);
  });
});
