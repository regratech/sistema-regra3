// TEXTO NOVO: o app usa BrowserRouter (não é um roteador de dados). O gerador usava `useBlocker`, que lança fora de um roteador
// de dados: abrir qualquer cardápio caía. Aqui o cardápio abre num MemoryRouter comum, como no app, e o aviso de saída segura
// os links internos quando há o que perder.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, configure, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode } from 'react';
import { describe, expect, it } from 'vitest';
import { BrowserRouter, Link, MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { ligarServidor, ligarUrls } from '@/cardapios/dados/api';
import { cardapioDeTeste, catalogoGravado, ALMOCO_TIPO_2 } from '@/cardapios/testes/catalogo-gravado';
import { criarServidorEmMemoria } from '@/cardapios/testes/repositorios-em-memoria';
import { pedirParaSair } from '@/cardapios/lib/guarda-de-saida';
import { copiarParaCliente } from '@/cardapios/nucleo/copia-para-cliente';
import { abrirApp, passoAberto, prepararApi, ProvedorDeAcoesDeTeste } from '../testes-apoio/telas-apoio';
import { MeusCardapios } from '../inicio/meus-cardapios';
import { RotaDaProposta } from '../proposta-cliente/pagina-proposta';
import { caminhos } from '../caminhos';
import { RotaDoCardapio } from './pagina-cardapio';
import { marcarComoNovo } from './salvamento';

// Reabrir o cardápio (catálogo, leitura, editor) passa do 1 s padrão do findBy com a máquina carregada
configure({ asyncUtilTimeout: 5000 });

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

/**
 * O servidor em memória com um relógio que anda a cada gravação, como o de verdade (o `prepararApi` usa a hora fixa).
 * `segurar` prende os próximos pedidos que batem com o padrão até `soltar`.
 */
let criados = 0;
function prepararComRelogio() {
  let minuto = 0;
  const servidor = criarServidorEmMemoria({
    catalogo: catalogoGravado(),
    agora: () => new Date(Date.UTC(2026, 8, 17, 10, minuto++)).toISOString(),
    novoId: () => `novo-com-relogio-${++criados}`, // um por teste: "novo" e "mexido" ficam na memória da janela
  });
  const pedidos: string[] = [];
  let preso: { padrao: RegExp; solto: Promise<void> } | null = null;
  let falhando = false;
  ligarServidor({
    request: async (entrada, opcoes) => {
      const pedido = `${(opcoes as RequestInit | undefined)?.method ?? 'GET'} ${String(entrada)}`;
      pedidos.push(pedido);
      if (preso?.padrao.test(pedido)) await preso.solto;
      if (falhando && pedido.startsWith('PUT')) return Response.json({ erro: 'Sem conexão' }, { status: 500 });
      return servidor.app.request(String(entrada), opcoes as RequestInit | undefined);
    },
  });
  ligarUrls(async () => new Map());
  const segurar = (padrao: RegExp) => {
    let soltar = () => {};
    preso = { padrao, solto: new Promise<void>((ok) => (soltar = ok)) };
    return () => {
      preso = null;
      soltar();
    };
  };
  const comMetodo = (metodo: string) => pedidos.filter((pedido) => pedido.startsWith(`${metodo} `));
  return { ...servidor, descartes: () => comMetodo('DELETE'), gravacoes: () => comMetodo('PUT'), segurar, falharGravacoes: () => void (falhando = true) };
}

/** A lista e o cardápio de verdade, no histórico do navegador. */
function abrirAListaNoNavegador() {
  window.history.pushState(null, '', '/cardapios');
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <BrowserRouter>
        <ProvedorDeAcoesDeTeste antes={<Link to="/cardapios">Meus cardápios</Link>}>
          <Onde />
          <Routes>
            <Route path="/cardapios" element={<MeusCardapios />} />
            <Route path="/cardapios/:id" element={<RotaDoCardapio />} />
          </Routes>
        </ProvedorDeAcoesDeTeste>
      </BrowserRouter>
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

  it('cardápio que já existia: uma mudança só, o salvamento falha e o Voltar pergunta "Sair sem salvar?"', async () => {
    const usuario = userEvent.setup();
    const api = prepararApi([cardapioDeTeste(ALMOCO_TIPO_2, { id: 'antigo', nome: 'Almoço da diretoria' })]);
    api.interceptar((_caminho, opcoes) => (opcoes.method === 'PUT' ? Response.json({ erro: 'Sem conexão' }, { status: 500 }) : undefined));
    abrirNoNavegador('/cardapios/antigo');
    await usuario.click(await screen.findByRole('navigation', { name: 'Etapas do cardápio' })); // um toque antes de haver o que perder
    await usuario.click(screen.getByRole('button', { name: '2. Serviços' })); // a mudança (o passo fica guardado)
    expect(await screen.findByText(/Não salvo/, {}, { timeout: 3_000 })).toBeInTheDocument();

    act(() => window.history.back());
    const aviso = await screen.findByRole('dialog');
    expect(within(aviso).getByRole('heading', { name: 'Sair sem salvar?' })).toBeInTheDocument();
    await usuario.click(within(aviso).getByRole('button', { name: 'Sair mesmo assim' }));
    expect(await screen.findByText('Lista')).toBeInTheDocument();
    expect(api.cardapios.has('antigo')).toBe(true);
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

  // TEXTO NOVO (parte 3, revisão final): a moldura da proposta remonta ao trocar `?dados=cliente` por outro endereço da mesma
  // proposta; sem ler o cardápio de novo, a versão de base ficava a da loja (hora do computador) e todo salvamento dava 409
  describe('da tela "Alterar dados do cliente" para a proposta', () => {
    const abrirOsDados = async (navegador = false) => {
      const servidor = prepararComRelogio();
      const base = cardapioDeTeste(ALMOCO_TIPO_2, { id: 'festa', nome: 'Festa' });
      servidor.cardapios.set('p-dados', {
        ...copiarParaCliente(base, { id: 'p-dados', agora: '2026-09-17T09:00:00.000Z' }),
        convidados: 100,
        evento: { cliente: 'Ana Souza', horario: '19:30', horarioFim: '23:00' },
      });
      (navegador ? abrirNoNavegador : abrir)('/cardapios/propostas/p-dados?dados=cliente');
      const usuario = userEvent.setup();
      await usuario.type(await screen.findByRole('textbox', { name: 'Cidade' }), 'Campinas');
      return { servidor, usuario };
    };
    const renomear = async (usuario: ReturnType<typeof userEvent.setup>, nome: string) => {
      const campo = await screen.findByRole('textbox', { name: 'Nome da proposta' });
      await usuario.clear(campo);
      await usuario.type(campo, nome);
      await usuario.tab();
    };

    it('mudar um dado, "Abrir a proposta" e mudar outra coisa: as duas mudanças são gravadas, sem "mudado em outra aba"', async () => {
      const { servidor, usuario } = await abrirOsDados();
      await usuario.click(screen.getByRole('link', { name: 'Abrir a proposta' }));
      await renomear(usuario, 'Festa da Ana');
      await waitFor(() => expect(servidor.cardapios.get('p-dados')?.nome).toBe('Festa da Ana'));
      expect(servidor.cardapios.get('p-dados')?.evento.cidade).toBe('Campinas');
      expect(screen.queryByText(/mudado em outra aba/)).not.toBeInTheDocument();
    });

    it('com o histórico do navegador: ir à proposta e o Voltar para os dados leem o guardado de novo, e o salvamento segue', async () => {
      const { servidor, usuario } = await abrirOsDados(true);
      await usuario.click(screen.getByRole('link', { name: 'Abrir a proposta' }));
      await renomear(usuario, 'Festa da Ana');
      act(() => window.history.back()); // com o nome novo ainda por enviar
      const cidade = await screen.findByRole('textbox', { name: 'Cidade' });
      expect(cidade).toHaveValue('Campinas');
      await usuario.type(cidade, ' SP');
      await usuario.tab();
      await waitFor(() => expect(servidor.cardapios.get('p-dados')).toMatchObject({ nome: 'Festa da Ana', evento: { cidade: 'Campinas SP' } }));
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('se o salvamento falha, "Abrir a proposta" não troca de tela: o que foi escrito não se perde', async () => {
      const { servidor, usuario } = await abrirOsDados();
      servidor.falharGravacoes();
      await usuario.click(screen.getByRole('link', { name: 'Abrir a proposta' }));
      expect(await screen.findByText(/Não foi possível salvar/)).toBeInTheDocument();
      expect(screen.getByTestId('onde')).toHaveTextContent('p-dados?dados=cliente');
      expect(screen.getByRole('textbox', { name: 'Cidade' })).toHaveValue('Campinas');
    });

    it('proposta nova: trocar de tela não a descarta, e a guarda do Voltar continua a perguntar', async () => {
      const usuario = userEvent.setup();
      const base = cardapioDeTeste(ALMOCO_TIPO_2, { id: 'festa', nome: 'Festa' });
      const api = prepararApi([
        base,
        { ...copiarParaCliente(base, { id: 'p-nova-dados', agora: '2026-09-20T15:00:00.000Z' }), convidados: 100, evento: { cliente: 'Ana', horario: '19:30', horarioFim: '23:00' } },
      ]);
      marcarComoNovo('p-nova-dados');
      abrirNoNavegador('/cardapios/propostas/p-nova-dados?dados=cliente');
      await usuario.click(await screen.findByRole('link', { name: 'Abrir a proposta' }));
      await screen.findByRole('navigation', { name: 'Passos da proposta' });
      await act(() => new Promise((ok) => setTimeout(ok, 150)));
      expect(api.cardapios.has('p-nova-dados')).toBe(true);
      expect(api.pedidos.filter((pedido) => pedido.startsWith('DELETE'))).toEqual([]);

      act(() => window.history.back()); // volta aos dados (mesma proposta): não pergunta
      await screen.findByRole('textbox', { name: 'Cidade' });
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      act(() => window.history.back()); // agora sai da proposta: pergunta
      const aviso = await screen.findByRole('dialog');
      await usuario.click(within(aviso).getByRole('button', { name: 'Sair mesmo assim' }));
      expect(await screen.findByText('Lista')).toBeInTheDocument();
      expect(api.cardapios.has('p-nova-dados')).toBe(false);
    });
  });

  // TEXTO NOVO (parte 3, revisão final): "Sair mesmo assim" só apaga de vez a versão que esta janela conhece
  describe('"Sair mesmo assim" num cardápio novo', () => {
    const criarEMexer = async (usuario: ReturnType<typeof userEvent.setup>) => {
      const servidor = prepararComRelogio();
      abrirAListaNoNavegador();
      await usuario.click(await screen.findByRole('button', { name: 'Criar novo cardápio' }));
      await usuario.click(await screen.findByRole('button', { name: '2. Serviços' }));
      const id = [...servidor.cardapios.keys()][0];
      await waitFor(() => expect(servidor.cardapios.get(id)?.etapa).toBe(2)); // o salvamento automático desta janela
      await waitFor(() => expect(screen.getAllByRole('status')[0]).toHaveTextContent('Salvo'));
      return { servidor, id };
    };
    const sairMesmoAssim = async (usuario: ReturnType<typeof userEvent.setup>) => {
      await usuario.click(screen.getByRole('link', { name: 'Meus cardápios' }));
      await usuario.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Sair mesmo assim' }));
      expect(await screen.findByRole('button', { name: 'Criar novo cardápio' })).toBeInTheDocument();
    };

    it('mudado só aqui (e já gravado): sai da lista e da Lixeira', async () => {
      const usuario = userEvent.setup();
      const { servidor, id } = await criarEMexer(usuario);
      await sairMesmoAssim(usuario);
      expect(servidor.cardapios.has(id)).toBe(false);
      expect(servidor.lixeira.size).toBe(0);
    });

    it('com a gravação daqui ainda em andamento: espera por ela, e sai da lista e da Lixeira', async () => {
      const usuario = userEvent.setup();
      const { servidor, id } = await criarEMexer(usuario);
      const soltar = servidor.segurar(/^PUT /);
      await usuario.click(screen.getByRole('button', { name: '1. Modelo' }));
      await waitFor(() => expect(servidor.gravacoes()).toHaveLength(2));
      await usuario.click(screen.getByRole('link', { name: 'Meus cardápios' }));
      await usuario.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Sair mesmo assim' }));
      soltar();
      expect(await screen.findByRole('button', { name: 'Criar novo cardápio' })).toBeInTheDocument();
      expect(servidor.cardapios.has(id)).toBe(false);
      expect(servidor.lixeira.size).toBe(0);
    });

    it('mudado em outra janela: para na Lixeira, com o que a outra janela gravou', async () => {
      const usuario = userEvent.setup();
      const { servidor, id } = await criarEMexer(usuario);
      const resposta = await servidor.app.request(`/api/cardapios/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...servidor.cardapios.get(id)!, convidados: 80 }),
      });
      expect(resposta.status).toBe(200);
      await sairMesmoAssim(usuario);
      expect(servidor.cardapios.has(id)).toBe(false);
      expect([...servidor.lixeira.values()].map((cardapio) => cardapio.convidados)).toEqual([80]);
    });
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

    /** Cria pela lista e sai enquanto o cardápio ainda está abrindo: ele fica na lista, ainda "novo" nesta janela. */
    const criarESairAbrindo = async (servidor: ReturnType<typeof prepararComRelogio>, usuario: ReturnType<typeof userEvent.setup>) => {
      abrirAListaNoNavegador();
      const soltar = servidor.segurar(/^GET \/api\/cardapios\/./);
      await usuario.click(await screen.findByRole('button', { name: 'Criar novo cardápio' }));
      expect(await screen.findByText('Abrindo o cardápio…')).toBeInTheDocument();
      await usuario.click(screen.getByRole('link', { name: 'Meus cardápios' }));
      expect(await screen.findByRole('link', { name: 'Abrir Novo cardápio' })).toBeInTheDocument();
      soltar();
      return [...servidor.cardapios.keys()][0];
    };
    const abrirPelaListaEVoltar = async (usuario: ReturnType<typeof userEvent.setup>, nome: string) => {
      await usuario.click(await screen.findByRole('link', { name: `Abrir ${nome}` }));
      await screen.findByRole('navigation', { name: 'Etapas do cardápio' });
      act(() => window.history.back());
      expect(await screen.findByRole('button', { name: 'Criar novo cardápio' })).toBeInTheDocument();
      await esperarUmPouco();
    };

    it('novo, renomeado pela lista e aberto de novo sem mexer: o Voltar não o apaga', async () => {
      const usuario = userEvent.setup();
      const servidor = prepararComRelogio();
      const id = await criarESairAbrindo(servidor, usuario);
      await usuario.click(screen.getByRole('button', { name: 'Renomear Novo cardápio' }));
      const campo = screen.getByRole('textbox', { name: 'Novo nome de Novo cardápio' });
      await usuario.clear(campo);
      await usuario.type(campo, 'Casamento Ana{Enter}');
      await waitFor(() => expect(servidor.cardapios.get(id)?.nome).toBe('Casamento Ana'));

      await abrirPelaListaEVoltar(usuario, 'Casamento Ana');
      expect(servidor.descartes()).toEqual([]);
      expect(servidor.cardapios.get(id)?.nome).toBe('Casamento Ana');
    });

    it('novo, mudado em outra janela e só depois aberto aqui sem mexer: não é apagado', async () => {
      const usuario = userEvent.setup();
      const servidor = prepararComRelogio();
      const id = await criarESairAbrindo(servidor, usuario);
      // A outra janela fala com o mesmo servidor, sem passar pela api desta
      const resposta = await servidor.app.request(`/api/cardapios/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...servidor.cardapios.get(id)!, convidados: 80 }),
      });
      expect(resposta.status).toBe(200);

      await abrirPelaListaEVoltar(usuario, 'Novo cardápio');
      expect(servidor.descartes()).toEqual([]);
      expect(servidor.cardapios.get(id)?.convidados).toBe(80);
    });

    it('novo e nunca mudado, aberto de novo pela lista sem mexer: o Voltar o descarta', async () => {
      const usuario = userEvent.setup();
      const servidor = prepararComRelogio();
      const id = await criarESairAbrindo(servidor, usuario);
      await abrirPelaListaEVoltar(usuario, 'Novo cardápio');
      await waitFor(() => expect(servidor.descartes()).toHaveLength(2));
      expect(servidor.cardapios.has(id)).toBe(false);
    });

    // TEXTO NOVO (parte 3, revisão final): abrir espera o descarte em andamento, e não abre um cardápio que vai sumir
    it.each([
      ['a leitura', /^GET \/api\/cardapios\/./],
      ['o arquivamento', /^DELETE \/api\/cardapios\/./],
      ['o apagar de vez', /^DELETE \/api\/lixeira\/./],
    ])('aberto de novo enquanto é descartado (com %s ainda em andamento): diz que não existe', async (_qual, padrao) => {
      const usuario = userEvent.setup();
      const servidor = prepararComRelogio();
      const id = await criarESairAbrindo(servidor, usuario);
      await usuario.click(await screen.findByRole('link', { name: 'Abrir Novo cardápio' }));
      await screen.findByRole('navigation', { name: 'Etapas do cardápio' });
      const soltar = servidor.segurar(padrao);
      act(() => window.history.back());
      await screen.findByRole('button', { name: 'Criar novo cardápio' });
      await esperarUmPouco();
      act(() => window.history.forward());
      expect(await screen.findByText('Abrindo o cardápio…')).toBeInTheDocument();
      await esperarUmPouco();
      expect(screen.getByText('Abrindo o cardápio…')).toBeInTheDocument();
      soltar();
      expect(await screen.findByText('Este cardápio não existe ou foi arquivado.')).toBeInTheDocument();
      expect(servidor.cardapios.has(id)).toBe(false);
      expect(servidor.lixeira.size).toBe(0);
    });

    it('gravado em outra janela entre a conferência e o arquivamento: para na Lixeira, não é apagado de vez', async () => {
      const usuario = userEvent.setup();
      const servidor = prepararComRelogio();
      const id = await criarESairAbrindo(servidor, usuario);
      await usuario.click(await screen.findByRole('link', { name: 'Abrir Novo cardápio' }));
      await screen.findByRole('navigation', { name: 'Etapas do cardápio' });
      const soltar = servidor.segurar(/^DELETE \/api\/cardapios\/./);
      act(() => window.history.back());
      await waitFor(() => expect(servidor.descartes()).toHaveLength(1));
      servidor.cardapios.set(id, { ...servidor.cardapios.get(id)!, convidados: 80, atualizadoEm: '2030-01-01T00:00:00.000Z' });
      soltar();
      await waitFor(() => expect(servidor.cardapios.has(id)).toBe(false));
      await esperarUmPouco();
      expect([...servidor.lixeira.values()].map((cardapio) => cardapio.convidados)).toEqual([80]);
    });

    // A rede só descarta com `atualizadoEm === criadoEm`: os dois jeitos de criar têm que gravar a mesma hora nos dois campos
    it('"Criar novo" e "Usar para um cliente" gravam criadoEm e atualizadoEm no mesmo instante', async () => {
      const { app, cardapios } = prepararComRelogio();
      const enviar = (caminho: string, corpo: unknown) =>
        app.request(caminho, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) });
      const novo = await (await enviar('/api/cardapios', { nome: 'Novo', convidados: null })).json();
      const copia = await (await enviar(`/api/cardapios/${novo.id}/copia`, {})).json();
      expect(copia.uso).toBe('cliente');
      for (const { id } of [novo, copia]) {
        const guardado = cardapios.get(id)!;
        expect(guardado.atualizadoEm).toBe(guardado.criadoEm);
      }
      expect(copia.criadoEm).not.toBe(novo.criadoEm); // o relógio andou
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
