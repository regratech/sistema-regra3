/**
 * Apoio dos testes de tela: a mesma API do servidor, com dados em memória e o catálogo gravado;
 * a api passa a responder por ela. O app abre com as rotas de verdade.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect } from 'vitest';
import { useState, type ReactNode } from 'react';
import { Link, MemoryRouter, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { AcoesDaMoldura } from '@/cardapios/componentes/acoes-da-moldura';
import { ligarServidor, ligarUrls } from '@/cardapios/dados/api';
import { criarServidorEmMemoria, type OpcoesDoServidorEmMemoria, type ServidorEmMemoria } from '@/cardapios/testes/repositorios-em-memoria';
import { catalogoGravado } from '@/cardapios/testes/catalogo-gravado';
import { caminhos } from '../caminhos';
import { RotaDoCardapio } from '../cardapio/pagina-cardapio';
import { MeuBuffet } from '../buffet/meu-buffet'; // MUDANÇA NO REGRA+
import { RotaDeImpressao } from '../proposta/impressao'; // MUDANÇA NO REGRA+
import { RotaDoResumoImpresso } from '../proposta-cliente/resumo-impresso'; // MUDANÇA NO REGRA+
import { RotaDaProposta } from '../proposta-cliente/pagina-proposta'; // MUDANÇA NO REGRA+
import { MeusCardapios } from '../inicio/meus-cardapios';
import { BancoDeItens } from '../itens/banco-de-itens'; // MUDANÇA NO REGRA+
// MUDANÇA NO REGRA+: no gerador o vitest carregava este arquivo como setup das telas; aqui o setup do app é um só.
import './preparar-telas';

/** Os argumentos de `prepararApi`, na ordem do gerador. */
type PosicionaisDoGerador = [
  cardapios?: OpcoesDoServidorEmMemoria['cardapios'],
  formatos?: OpcoesDoServidorEmMemoria['formatos'],
  itens?: OpcoesDoServidorEmMemoria['itens'],
  pastas?: OpcoesDoServidorEmMemoria['pastas'],
  paletas?: OpcoesDoServidorEmMemoria['paletas'],
  buffet?: OpcoesDoServidorEmMemoria['buffet'],
  servicos?: OpcoesDoServidorEmMemoria['servicos'],
  adicionais?: OpcoesDoServidorEmMemoria['adicionais'],
];

// MUDANÇA NO REGRA+: `ApiDeTeste` e `prepararApi` não ligam mais `fetch`: ligam o app em memória à api (`ligarServidor`),
// porque a api chama `app.request`. Os repositórios em memória moraram em testes/repositorios-em-memoria.ts.
export interface ApiDeTeste extends Omit<ServidorEmMemoria, 'app'> {
  /** Pedidos que a tela fez, como "PUT /api/formatos". */
  pedidos: string[];
  /**
   * Faz um pedido responder de outro jeito (falha de rede, upload): devolve a resposta no lugar da do app, `undefined`
   * para seguir para o app, ou lança para simular o servidor fora do ar. No gerador os testes trocavam o `fetch` global.
   */
  interceptar: (resposta: (caminho: string, opcoes: RequestInit) => Response | Promise<Response | undefined> | undefined) => void;
}

/**
 * Liga a api a um servidor em memória que começa com os cardápios, a biblioteca de formatos, os itens da equipe, as
 * pastas, os conjuntos de cores e o Meu buffet pedidos.
 */
export function prepararApi(...iniciais: PosicionaisDoGerador): ApiDeTeste {
  const [cardapios, formatos, itens, pastas, paletas, buffet, servicos, adicionais] = iniciais;
  // MUDANÇA NO REGRA+: o servidor em memória recebe um objeto de opções (o catálogo vem daqui, para o módulo não ler arquivos)
  const { app, ...estado } = criarServidorEmMemoria({ catalogo: catalogoGravado(), cardapios, formatos, itens, pastas, paletas, buffet, servicos, adicionais });
  const pedidos: string[] = [];
  let interceptador: Parameters<ApiDeTeste['interceptar']>[0] | null = null;
  ligarServidor({
    request: async (entrada, opcoes) => {
      const caminho = String(entrada);
      const resto: RequestInit = { ...(opcoes as RequestInit | undefined) };
      pedidos.push(`${resto.method ?? 'GET'} ${new URL(caminho, 'http://localhost').pathname}`);
      const trocada = await interceptador?.(caminho, resto);
      return trocada ?? app.request(caminho, resto);
    },
  });
  // As fotos enviadas aparecem no endereço que o gerador servia (/api/uploads/<arquivo>)
  ligarUrls(async (arquivos) => new Map(arquivos.map((arquivo) => [arquivo, `/api/uploads/${arquivo}`])));
  return { ...estado, pedidos, interceptar: (resposta) => (interceptador = resposta) };
}

/**
 * MUDANÇA NO REGRA+: o lugar da ação da tela. No app, a moldura (LayoutDosCardapios) leva a ação ao cabeçalho do app;
 * aqui ela aparece num cabeçalho de teste, para os botões do topo (ex.: "Criar novo cardápio") continuarem ao alcance.
 */
/** MUDANÇA NO REGRA+: o cabeçalho de teste que mostra a ação que a tela pede à moldura (no app, ela vai ao cabeçalho do app). */
export function ProvedorDeAcoesDeTeste({ antes, children }: { antes?: ReactNode; children: ReactNode }) {
  const [acao, setAcao] = useState<ReactNode>(null);
  return (
    <AcoesDaMoldura.Provider value={setAcao}>
      <header>
        {antes}
        {acao}
      </header>
      {children}
    </AcoesDaMoldura.Provider>
  );
}

function MoldeDeTeste() {
  return (
    <ProvedorDeAcoesDeTeste
      // A aba "Meus cardápios" da moldura (LayoutDosCardapios): era o link do topo do gerador, por onde os testes saem do cardápio
      antes={<Link to={caminhos.inicio}>Meus cardápios</Link>}
    >
      <Outlet />
    </ProvedorDeAcoesDeTeste>
  );
}

/** As telas desta parte, nos mesmos endereços do app; a proposta só diz onde chegou. */
// MUDANÇA NO REGRA+: em JSX (e não numa lista de rotas) porque o roteador é o comum, como o do app (ver abrirApp)
const rotas = (
  <Routes>
    <Route element={<MoldeDeTeste />}>
      <Route path={caminhos.inicio} element={<MeusCardapios />} />
      {/* MUDANÇA NO REGRA+: o Banco de itens e o Meu buffet (Task 8) nos endereços do app */}
      <Route path={caminhos.bancoDeItens} element={<BancoDeItens />} />
      <Route path={caminhos.meuBuffet} element={<MeuBuffet />} />
      <Route path="/cardapios/propostas/:id" element={<RotaDaProposta />} />
      {/* MUDANÇA NO REGRA+: as impressões (cardápio em PDF e resumo da proposta) de verdade (padrões de rota: `caminhos` codifica o id) */}
      <Route path="/cardapios/:id/imprimir" element={<RotaDeImpressao />} />
      <Route path="/cardapios/propostas/:id/resumo" element={<RotaDoResumoImpresso />} />
      {/* MUDANÇA NO REGRA+: a rota do cardápio é a de verdade (Task 5) e a da proposta também (parte 3, Task 3) */}
      <Route path="/cardapios/:id" element={<RotaDoCardapio />} />
    </Route>
  </Routes>
);

/**
 * Abre o app no endereço pedido, com as rotas desta parte e o roteador comum do app, mas com o histórico na memória.
 * `endereco()` devolve o caminho atual do roteador.
 */
export function abrirApp(enderecoInicial: string) {
  const cliente = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const usuario = userEvent.setup();
  // MUDANÇA NO REGRA+: sem `FUTURO_DO_ROTEADOR` nem `v7_startTransition` do gerador: o Regra+ não liga flags futuras do roteador.
  // MUDANÇA NO REGRA+: o roteador é o comum (MemoryRouter), o mesmo tipo do BrowserRouter do app; o do gerador era um roteador
  // de dados, onde `useBlocker` funciona e que o Regra+ não usa.
  let caminhoAtual = enderecoInicial.split('?')[0];
  function Local() {
    caminhoAtual = useLocation().pathname;
    return null;
  }
  const tela = render(
    <QueryClientProvider client={cliente}>
      <MemoryRouter initialEntries={[enderecoInicial]}>
        <Local />
        {rotas}
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return { usuario, endereco: () => caminhoAtual, ...tela };
}

/**
 * MUDANÇA NO REGRA+: o gerador achava o passo aberto pelo título do corpo (`heading`); no Regra+ o título vai para o cabeçalho
 * do app e o corpo não o repete. O passo aberto é o da trilha de passos ("3. Formato"), o que está com `aria-current="step"`.
 */
export async function passoAberto(rotulo: string, infoDica?: string): Promise<void> {
  await waitFor(() => expect(screen.getByRole('button', { name: rotulo })).toHaveAttribute('aria-current', 'step'));
  // Onde a tela tem `texto`, o título virou o "i" (InfoDica): ele distingue as telas que a trilha sozinha não distingue
  if (infoDica) expect(await screen.findByRole('button', { name: `Sobre ${infoDica}` })).toBeInTheDocument();
}
