// TEXTO NOVO: o app usa BrowserRouter (não é um roteador de dados). O gerador usava `useBlocker`, que lança fora de um roteador
// de dados: abrir qualquer cardápio caía. Aqui o cardápio abre num MemoryRouter comum, como no app, e o aviso de saída segura
// os links internos quando há o que perder.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode } from 'react';
import { describe, expect, it } from 'vitest';
import { BrowserRouter, Link, MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { cardapioDeTeste, ALMOCO_TIPO_2 } from '@/cardapios/testes/catalogo-gravado';
import { pedirParaSair } from '@/cardapios/lib/guarda-de-saida';
import { copiarParaCliente } from '@/cardapios/nucleo/copia-para-cliente';
import { abrirApp, passoAberto, prepararApi } from '../testes-apoio/telas-apoio';
import { RotaDaProposta } from '../proposta-cliente/pagina-proposta';
import { caminhos } from '../caminhos';
import { RotaDoCardapio } from './pagina-cardapio';
import { marcarComoNovo } from './salvamento';

function Onde() {
  const { pathname, search } = useLocation();
  return <p data-testid="onde">{pathname + search}</p>;
}

/** Sai sem link nem aviso: é o que sobra quando o Voltar do Chrome pula a sentinela. */
function SairPeloCodigo() {
  const navegar = useNavigate();
  return (
    <>
      <button type="button" onClick={() => navegar('/cardapios')}>
        Sair pelo código
      </button>
      <button type="button" onClick={() => navegar('/cardapios/novo-impressao/imprimir')}>
        Imprimir pelo código
      </button>
    </>
  );
}

const rotas = (
  <>
    <Link to="/cardapios">Meus cardápios</Link>
    <Onde />
    <SairPeloCodigo />
    <Routes>
      <Route path="/cardapios" element={<p>Lista</p>} />
      <Route path="/cardapios/:id/imprimir" element={<p>Impressão</p>} />
      <Route path="/cardapios/propostas/:id" element={<RotaDaProposta />} />
      <Route path="/cardapios/:id" element={<RotaDoCardapio />} />
    </Routes>
  </>
);

function abrir(endereco: string, { estrito = false } = {}) {
  const arvore = (
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[endereco]}>{rotas}</MemoryRouter>
    </QueryClientProvider>
  );
  return render(estrito ? <StrictMode>{arvore}</StrictMode> : arvore);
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
  it('Voltar do navegador num cardápio novo (depois de um toque na tela) pergunta; "Sair mesmo assim" o descarta e volta à página de antes', async () => {
    const usuario = userEvent.setup();
    const api = prepararApi([cardapioDeTeste(ALMOCO_TIPO_2, { id: 'novo-voltar', nome: 'Almoço novo' })]);
    marcarComoNovo('novo-voltar');
    abrirNoNavegador('/cardapios/novo-voltar');
    await usuario.click(await screen.findByRole('navigation', { name: 'Etapas do cardápio' })); // o toque que arma a guarda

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

  it('proposta nova: do passo 3, o Voltar mostra o passo 2 sem perguntar', async () => {
    const usuario = userEvent.setup();
    const base = cardapioDeTeste(ALMOCO_TIPO_2, { id: 'festa', nome: 'Festa' });
    const proposta = { ...copiarParaCliente(base, { id: 'p-nova', agora: '2026-09-20T15:00:00.000Z' }), convidados: 100, evento: { horario: '19:30', horarioFim: '23:00' } };
    prepararApi([base, proposta]);
    marcarComoNovo('p-nova');
    abrirNoNavegador('/cardapios/propostas/p-nova');
    const passo = async (n: number) => within(await screen.findByRole('navigation', { name: 'Passos da proposta' })).getAllByRole('button')[n - 1];
    await usuario.click(await passo(2));
    await waitFor(() => expect(screen.getByTestId('onde')).toHaveTextContent('p-nova?passo=2'));
    await usuario.click(await passo(3));
    await waitFor(() => expect(screen.getByTestId('onde')).toHaveTextContent('p-nova?passo=3'));

    act(() => window.history.back());
    await waitFor(() => expect(screen.getByTestId('onde')).toHaveTextContent('p-nova?passo=2'));
    expect(await passo(2)).toHaveAttribute('aria-current', 'step');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  // A rede de segurança: quem sai sem passar pelo aviso (o Chrome pode pular a sentinela de quem não tocou na tela)
  describe('sair sem passar pelo aviso', () => {
    const abrirNovo = async (id: string, opcoes?: { estrito?: boolean }) => {
      const api = prepararApi([cardapioDeTeste(ALMOCO_TIPO_2, { id, nome: 'Almoço novo' })]);
      marcarComoNovo(id);
      abrir(`/cardapios/${id}`, opcoes);
      await screen.findByRole('navigation', { name: 'Etapas do cardápio' });
      return api;
    };
    /** Tempo para um descarte indevido aparecer. */
    const esperarUmPouco = () => act(() => new Promise((ok) => setTimeout(ok, 150)));
    const descartes = (api: ReturnType<typeof prepararApi>) => api.pedidos.filter((pedido) => pedido.startsWith('DELETE'));

    it('cardápio novo e intocado: é descartado em silêncio, da lista e da Lixeira', async () => {
      const api = await abrirNovo('novo-intocado');
      fireEvent.click(screen.getByRole('button', { name: 'Sair pelo código' }));
      expect(await screen.findByText('Lista')).toBeInTheDocument();
      await waitFor(() => expect(descartes(api)).toHaveLength(2)); // da lista e da Lixeira, uma vez cada
      await waitFor(() => expect(api.lixeira.size).toBe(0));
      expect(api.cardapios.has('novo-intocado')).toBe(false);
      expect(descartes(api)[0]).toBe('DELETE /api/cardapios/novo-intocado');
    });

    it('Voltar do navegador sem nenhum toque: sai sem perguntar e o cardápio novo não fica guardado', async () => {
      const api = prepararApi([cardapioDeTeste(ALMOCO_TIPO_2, { id: 'novo-sem-toque', nome: 'Almoço novo' })]);
      marcarComoNovo('novo-sem-toque');
      abrirNoNavegador('/cardapios/novo-sem-toque');
      await screen.findByRole('navigation', { name: 'Etapas do cardápio' });
      act(() => window.history.back());
      expect(await screen.findByText('Lista')).toBeInTheDocument();
      await waitFor(() => expect(api.cardapios.has('novo-sem-toque')).toBe(false));
    });

    it('cardápio novo em que a pessoa mexeu: nunca é apagado sem o aviso, e a mudança é gravada', async () => {
      const usuario = userEvent.setup();
      const api = await abrirNovo('novo-mexido');
      await usuario.click(screen.getByRole('button', { name: '2. Serviços' }));
      const nome = await screen.findByRole('textbox', { name: 'Nome do cardápio' });
      await usuario.clear(nome);
      await usuario.type(nome, 'Jantar');
      fireEvent.click(screen.getByRole('button', { name: 'Sair pelo código' }));
      await waitFor(() => expect(api.cardapios.get('novo-mexido')?.nome).toBe('Jantar'));
      await esperarUmPouco();
      expect(descartes(api)).toEqual([]);
    });

    it('digitou num campo que ainda não virou mudança do cardápio: também não é apagado', async () => {
      const api = await abrirNovo('novo-digitado');
      fireEvent.input(document.body); // um campo que só vale ao sair dele, ou um valor ainda inválido
      fireEvent.click(screen.getByRole('button', { name: 'Sair pelo código' }));
      expect(await screen.findByText('Lista')).toBeInTheDocument();
      await esperarUmPouco();
      expect(descartes(api)).toEqual([]);
    });

    it('mexido, fechado e aberto de novo sem mexer: continua valendo como mexido', async () => {
      const usuario = userEvent.setup();
      const api = await abrirNovo('novo-reaberto');
      await usuario.click(screen.getByRole('button', { name: '2. Serviços' }));
      fireEvent.click(screen.getByRole('button', { name: 'Sair pelo código' }));
      expect(await screen.findByText('Lista')).toBeInTheDocument();
      cleanup();
      abrir('/cardapios/novo-reaberto');
      await screen.findByRole('navigation', { name: 'Etapas do cardápio' });
      fireEvent.click(screen.getByRole('button', { name: 'Sair pelo código' }));
      expect(await screen.findByText('Lista')).toBeInTheDocument();
      await esperarUmPouco();
      expect(descartes(api)).toEqual([]);
    });

    it('mudado em outra janela enquanto estava aberto aqui: não é apagado', async () => {
      const api = await abrirNovo('novo-outra-janela');
      const guardado = api.cardapios.get('novo-outra-janela')!;
      api.cardapios.set('novo-outra-janela', { ...guardado, nome: 'De outra janela', atualizadoEm: '2030-01-01T00:00:00.000Z' });
      fireEvent.click(screen.getByRole('button', { name: 'Sair pelo código' }));
      expect(await screen.findByText('Lista')).toBeInTheDocument();
      await esperarUmPouco();
      expect(descartes(api)).toEqual([]);
    });

    it('ir para outra tela do mesmo cardápio (a impressão) não o descarta', async () => {
      const api = await abrirNovo('novo-impressao');
      fireEvent.click(screen.getByRole('button', { name: 'Imprimir pelo código' }));
      expect(await screen.findByText('Impressão')).toBeInTheDocument();
      await esperarUmPouco();
      expect(descartes(api)).toEqual([]);
    });

    it('a montagem dupla do React StrictMode não descarta', async () => {
      const api = await abrirNovo('novo-estrito', { estrito: true });
      await esperarUmPouco();
      expect(descartes(api)).toEqual([]);
      expect(api.cardapios.has('novo-estrito')).toBe(true);
    });

    it('depois de Concluir não descarta', async () => {
      const api = prepararApi();
      const { usuario, endereco } = abrirApp(caminhos.inicio);
      await usuario.click(await screen.findByRole('button', { name: 'Criar novo cardápio' }));
      await usuario.click(await screen.findByRole('button', { name: 'Modelo 02' }));
      await usuario.click(screen.getByRole('button', { name: '6. Finalizar' }));
      await passoAberto('6. Finalizar', 'Finalizar proposta');
      await usuario.click(within(screen.getByRole('contentinfo')).getByRole('button', { name: 'Concluir' }));
      await waitFor(() => expect(endereco()).toBe(caminhos.inicio));
      await esperarUmPouco();
      expect(descartes(api)).toEqual([]);
      expect(api.cardapios.get('cardapio-novo-1')?.status).toBe('pronto');
    });
  });
});
