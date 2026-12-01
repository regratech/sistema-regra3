// TEXTO NOVO: o aviso segura o clique no link interno sem engolir o `onClick` do próprio link (a gaveta do menu no celular
// fecha nele) e sem deixar o roteador navegar.
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode, useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BrowserRouter, Link, MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import '@/cardapios/telas/testes-apoio/preparar-telas';
import { pedirParaSair } from '@/cardapios/lib/guarda-de-saida';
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

// TEXTO NOVO (parte 3, Task 4): o Voltar do navegador com o roteador do app (BrowserRouter) sobre o histórico de verdade.
// A sentinela não pode deixar entrada a mais: sair por um link ou pelo código e voltar cai na página de antes.
const guarda = { ativo: true };
const aoSairMesmoAssim = vi.fn(async () => {});

function Onde() {
  return <p data-testid="onde">{useLocation().pathname}</p>;
}

function TelaNoNavegador() {
  const navegar = useNavigate();
  return (
    <>
      <Link to="/outra">Ir para outra</Link>
      <button type="button" onClick={() => navegar('/outra')}>
        Ir pelo código
      </button>
      <AvisoDeSaida ativo={() => guarda.ativo} antesDeSair={async () => false} texto="Ainda não foi concluído." aoSairMesmoAssim={aoSairMesmoAssim} />
    </>
  );
}

/** Vem de /antes para /aqui (a tela com o aviso), como quem abriu o cardápio pela lista. */
function abrirNoNavegador({ estrito = false } = {}) {
  window.history.replaceState(null, '', '/antes');
  window.history.pushState(null, '', '/aqui');
  const arvore = (
    <BrowserRouter>
      <Onde />
      <Routes>
        <Route path="/aqui" element={<TelaNoNavegador />} />
        <Route path="*" element={null} />
      </Routes>
    </BrowserRouter>
  );
  const semSentinela = window.history.length;
  render(estrito ? <StrictMode>{arvore}</StrictMode> : arvore);
  return { semSentinela };
}

const onde = () => screen.getByTestId('onde');
const voltar = () => act(() => window.history.back());

describe('AvisoDeSaida e o Voltar do navegador', () => {
  beforeEach(() => {
    guarda.ativo = true;
    aoSairMesmoAssim.mockClear();
  });

  it('com a guarda ativa, o Voltar pergunta: "Continuar aqui" fica (e o próximo Voltar pergunta de novo); "Sair mesmo assim" volta à página de antes', async () => {
    const usuario = userEvent.setup();
    abrirNoNavegador();
    voltar();
    await usuario.click(await screen.findByRole('button', { name: 'Continuar aqui' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(onde()).toHaveTextContent('/aqui');

    voltar();
    await usuario.click(await screen.findByRole('button', { name: 'Sair mesmo assim' }));
    await waitFor(() => expect(onde()).toHaveTextContent('/antes'));
    expect(aoSairMesmoAssim).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('sair pelo link (aviso → "Sair mesmo assim") não deixa entrada a mais: o Voltar volta ao cardápio e depois à página de antes', async () => {
    const usuario = userEvent.setup();
    abrirNoNavegador();
    const entradas = window.history.length;
    await usuario.click(screen.getByRole('link', { name: 'Ir para outra' }));
    await usuario.click(await screen.findByRole('button', { name: 'Sair mesmo assim' }));
    await waitFor(() => expect(onde()).toHaveTextContent('/outra'));
    expect(window.history.length).toBe(entradas); // a sentinela virou /outra

    guarda.ativo = false; // o cardápio de volta já não tem o que perder: sem sentinela, o Voltar é o de sempre
    voltar();
    await waitFor(() => expect(onde()).toHaveTextContent('/aqui'));
    voltar();
    await waitFor(() => expect(onde()).toHaveTextContent('/antes'));
  });

  it('sair pelo código da tela (navigate) também troca a sentinela em vez de empilhar', async () => {
    const usuario = userEvent.setup();
    abrirNoNavegador();
    const entradas = window.history.length;
    await usuario.click(screen.getByRole('button', { name: 'Ir pelo código' }));
    await waitFor(() => expect(onde()).toHaveTextContent('/outra'));
    expect(window.history.length).toBe(entradas);
    guarda.ativo = false;
    voltar();
    await waitFor(() => expect(onde()).toHaveTextContent('/aqui'));
    voltar();
    await waitFor(() => expect(onde()).toHaveTextContent('/antes'));
  });

  it('a guarda que deixou de valer (o cardápio já não é novo) não segura: um toque no Voltar volta uma página', async () => {
    abrirNoNavegador();
    guarda.ativo = false;
    voltar();
    await waitFor(() => expect(onde()).toHaveTextContent('/antes'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(aoSairMesmoAssim).not.toHaveBeenCalled();
  });

  it('sem a guarda ativa ao abrir, não há sentinela: o Voltar é o de sempre', async () => {
    guarda.ativo = false;
    const { semSentinela } = abrirNoNavegador();
    expect(window.history.length).toBe(semSentinela);
    voltar();
    await waitFor(() => expect(onde()).toHaveTextContent('/antes'));
  });

  it('no React StrictMode (montar duas vezes) empurra uma sentinela só', async () => {
    const usuario = userEvent.setup();
    const { semSentinela } = abrirNoNavegador({ estrito: true });
    expect(window.history.length).toBe(semSentinela + 1); // uma sentinela só
    voltar();
    await usuario.click(await screen.findByRole('button', { name: 'Sair mesmo assim' }));
    await waitFor(() => expect(onde()).toHaveTextContent('/antes'));
  });

  it('pedirParaSair (troca de buffet, Sair): "Sair mesmo assim" tira a sentinela antes de responder true', async () => {
    const usuario = userEvent.setup();
    abrirNoNavegador();
    let resposta: Promise<boolean> = Promise.resolve(false);
    act(() => {
      resposta = pedirParaSair();
    });
    await usuario.click(await screen.findByRole('button', { name: 'Sair mesmo assim' }));
    await expect(resposta).resolves.toBe(true);
    expect(aoSairMesmoAssim).toHaveBeenCalledTimes(1);
    expect(onde()).toHaveTextContent('/aqui');
    expect(window.history.state?.r3SentinelaDoCardapio).toBeUndefined(); // na gêmea: quem sai troca esta entrada
  });
});
