// TEXTO NOVO: o app usa BrowserRouter (não é um roteador de dados). O gerador usava `useBlocker`, que lança fora de um roteador
// de dados: abrir qualquer cardápio caía. Aqui o cardápio abre num MemoryRouter comum, como no app, e o aviso de saída segura
// os links internos quando há o que perder.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { BrowserRouter, Link, MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { cardapioDeTeste, ALMOCO_TIPO_2 } from '@/cardapios/testes/catalogo-gravado';
import { pedirParaSair } from '@/cardapios/lib/guarda-de-saida';
import { prepararApi } from '../testes-apoio/telas-apoio';
import { RotaDoCardapio } from './pagina-cardapio';
import { marcarComoNovo } from './salvamento';

function Onde() {
  return <p data-testid="onde">{useLocation().pathname}</p>;
}

const rotas = (
  <>
    <Link to="/cardapios">Meus cardápios</Link>
    <Onde />
    <Routes>
      <Route path="/cardapios" element={<p>Lista</p>} />
      <Route path="/cardapios/:id" element={<RotaDoCardapio />} />
    </Routes>
  </>
);

function abrir(endereco: string) {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[endereco]}>{rotas}</MemoryRouter>
    </QueryClientProvider>,
  );
}

/** TEXTO NOVO: o roteador do app (BrowserRouter) sobre o histórico do navegador, vindo da lista para o cardápio. */
function abrirNoNavegador(endereco: string) {
  window.history.replaceState(null, '', '/cardapios');
  window.history.pushState(null, '', endereco);
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <BrowserRouter>{rotas}</BrowserRouter>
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

  // TEXTO NOVO (parte 3, Task 4): o gerador segurava toda saída com `useBlocker`; aqui o Voltar do navegador, a troca de
  // buffet e o Sair da conta perguntam como o link interno.
  it('Voltar do navegador num cardápio novo sem nada pergunta; "Sair mesmo assim" o descarta e volta à página de antes', async () => {
    const usuario = userEvent.setup();
    const api = prepararApi([cardapioDeTeste(ALMOCO_TIPO_2, { id: 'novo-voltar', nome: 'Almoço novo' })]);
    marcarComoNovo('novo-voltar');
    abrirNoNavegador('/cardapios/novo-voltar');
    await screen.findByRole('navigation', { name: 'Etapas do cardápio' });

    act(() => window.history.back());
    const aviso = await screen.findByRole('dialog');
    expect(within(aviso).getByRole('heading', { name: 'Sair sem concluir?' })).toBeInTheDocument();
    expect(screen.getByTestId('onde')).toHaveTextContent('/cardapios/novo-voltar');

    await usuario.click(within(aviso).getByRole('button', { name: 'Sair mesmo assim' }));
    await waitFor(() => expect(screen.getByTestId('onde')).toHaveTextContent(/^\/cardapios$/));
    expect(screen.getByText('Lista')).toBeInTheDocument();
    expect(api.cardapios.has('novo-voltar')).toBe(false);
    expect(api.lixeira.size).toBe(0);
    expect(api.pedidos).toContain('DELETE /api/cardapios/novo-voltar');
  });

  it('troca de buffet num cardápio novo: pedirParaSair() pergunta; "Continuar aqui" responde false e o cardápio fica', async () => {
    const usuario = userEvent.setup();
    const api = prepararApi([cardapioDeTeste(ALMOCO_TIPO_2, { id: 'novo-troca', nome: 'Almoço novo' })]);
    marcarComoNovo('novo-troca');
    abrir('/cardapios/novo-troca');
    await screen.findByRole('navigation', { name: 'Etapas do cardápio' });

    let resposta: Promise<boolean> = Promise.resolve(true);
    act(() => {
      resposta = pedirParaSair();
    });
    const aviso = await screen.findByRole('dialog');
    expect(within(aviso).getByRole('heading', { name: 'Sair sem concluir?' })).toBeInTheDocument();
    await usuario.click(within(aviso).getByRole('button', { name: 'Continuar aqui' }));
    await expect(resposta).resolves.toBe(false);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByTestId('onde')).toHaveTextContent('/cardapios/novo-troca');
    expect(api.cardapios.has('novo-troca')).toBe(true);
    expect(api.pedidos).not.toContain('DELETE /api/cardapios/novo-troca');
  });

  it('sem guarda (fora de um cardápio), pedirParaSair() deixa sair na hora, sem aviso', async () => {
    prepararApi();
    abrir('/cardapios');
    expect(await screen.findByText('Lista')).toBeInTheDocument();
    await expect(pedirParaSair()).resolves.toBe(true);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
