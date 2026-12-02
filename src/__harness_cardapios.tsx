// Prévia dos Cardápios com a moldura de verdade do Regra+ (menu lateral, cabeçalho com o título e o nome do cardápio, tema,
// seletor "ver como buffet" do admin) e as telas de verdade, sobre repositórios EM MEMÓRIA: sem Supabase, sem login e sem
// rede. Serve para olhar e tirar as fotos das telas (não entra em rota do app nem na build).
//
//   npm run dev -- --port 5191 --strictPort
//   http://localhost:5191/harness-cardapios.html?parte=inicio|cardapio-passo1..cardapio-passo6|banco-de-itens|meu-buffet|proposta|celular
//     |imprimir|imprimir-bar|proposta-cliente|proposta-adicionais|resumo|navegador
//
// Partes da parte 3: cardapio-passo6 (Finalizar, Modelo 01 completo, com fotos e logo), imprimir e imprimir-bar (as páginas de
// impressão do almoço e do bar), proposta-cliente (a proposta nova, no passo Cliente), proposta-adicionais (a proposta
// completa, no passo Adicionais) e resumo (o resumo A4). Nas impressões, window.print() só conta (o número aparece no cantinho
// da tela) a menos que a URL traga &imprimir=1.
//
// ?parte=navegador monta as rotas de verdade com BrowserRouter (o endereço vira /cardapios): serve para testar no Chrome o
// botão Voltar, os links, a troca de buffet e o Sair (que só mostra um aviso). Recarregar a página nessa parte não vale.
//
// O usuário é um admin de mentira (o seletor aparece no cabeçalho). Os dados nascem a cada recarga da página: quatro cardápios
// prontos e duas propostas de cliente na Regra 3 e um cardápio no "Buffet Sabor & Arte", com duas fotos e um logo por buffet.
// O Supabase só é importado porque o menu lateral importa o cliente dele; nenhuma consulta sai: todas as que o menu e o
// escopo fazem já nascem preenchidas.
import { lazy, Suspense, useEffect, useMemo, useState, type ComponentProps, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { focusManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from '@/components/ui/toaster';
import { Toaster as Sonner } from '@/components/ui/sonner';
import { TooltipProvider } from '@/components/ui/tooltip';
import Sidebar from '@/components/Sidebar';
import TopBar from '@/components/TopBar';
import { AuthContext } from '@/contexts/AuthContext';
import { HeaderActionsProvider } from '@/contexts/HeaderActionsContext';
import { chaveDoAcesso } from '@/hooks/use-acesso';
import { CHAVE_DAS_ABAS } from '@/hooks/use-abas-do-menu';
import { chaveDoMeuPerfil } from '@/hooks/use-meu-perfil';
import { ROTA_DE_IMPRESSAO } from '@/lib/rota-de-impressao';
import { FonteDoServidorContext, type FonteDoServidor } from '@/cardapios/dados/servidor-do-escopo';
import LayoutDosCardapios from '@/cardapios/telas/LayoutDosCardapios';
import { criarServidorEmMemoria, type ServidorEmMemoria } from '@/cardapios/testes/repositorios-em-memoria';
import { PERFIL_DO_BUFFET_VAZIO } from '@/cardapios/nucleo/meu-buffet';
import {
  BUFFET_DE_EXEMPLO, cardapiosDeExemplo, cardapiosDoBuffetDeExemplo, ID_DA_PROPOSTA, ID_DA_PROPOSTA_NOVA, ID_DO_ALMOCO, ID_DO_BAR,
} from './__harness_cardapios_dados';
import { IMAGENS_DA_PREVIA, LOGO_DA_REGRA3, LOGO_DO_SABOR } from './__harness_cardapios_imagens';
import './index.css';

const MeusCardapiosPage = lazy(() => import('./pages/cardapios/MeusCardapiosPage'));
const CardapioPage = lazy(() => import('./pages/cardapios/CardapioPage'));
const PropostaPage = lazy(() => import('./pages/cardapios/PropostaPage'));
const BancoDeItensPage = lazy(() => import('./pages/cardapios/BancoDeItensPage'));
const MeuBuffetPage = lazy(() => import('./pages/cardapios/MeuBuffetPage'));
const ImpressaoDoCardapioPage = lazy(() => import('./pages/cardapios/ImpressaoDoCardapioPage'));
const ResumoDaPropostaPage = lazy(() => import('./pages/cardapios/ResumoDaPropostaPage'));

// ---- O que a prévia mostra no cantinho: as chamadas de window.print() e o aviso do Sair. ----
const PARAMETROS = new URLSearchParams(window.location.search);
const imprimirDeVerdade = PARAMETROS.get('imprimir') === '1';
let impressoes = 0;
let avisoDoSair = '';
// As páginas de impressão chamam window.print() sozinhas: sem &imprimir=1 só contam, para a página ficar aberta para olhar
if (!imprimirDeVerdade) {
  window.print = () => {
    impressoes += 1;
  };
}

// ---- O usuário de mentira: um admin. ----
const ID_DO_USUARIO = 'harness-admin';
const USUARIO = { id: ID_DO_USUARIO, email: 'admin@previa.example', user_metadata: { nome: 'Admin da prévia' } };
const AUTENTICACAO = {
  user: USUARIO,
  session: null,
  loading: false,
  signIn: async () => ({ error: null }),
  // O Sair de verdade vai ao Supabase; aqui só deixa um aviso no cantinho (o menu depois leva a /login, que a prévia não tem)
  signOut: async () => {
    avisoDoSair = 'Sair da conta foi chamado (a prévia não sai de verdade).';
  },
  encerrarSessao: async () => false,
  avisoDeSaida: null,
  limparAvisoDeSaida: () => {},
  retirarRecadoGuardado: () => null,
} as unknown as ComponentProps<typeof AuthContext.Provider>['value'];

// ---- O cache do app, já preenchido com tudo o que a moldura e o escopo pedem (nada vai à rede). ----
focusManager.setEventListener(() => () => {}); // voltar para a aba não relê o acesso
const qc = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, gcTime: Infinity, retry: false, refetchOnWindowFocus: false } } });
qc.setQueryData(chaveDoAcesso(ID_DO_USUARIO), { admin: true, funcionalidades: [], grupo: null, slug: null });
qc.setQueryData(['membership', ID_DO_USUARIO], null);
qc.setQueryData(chaveDoMeuPerfil(ID_DO_USUARIO), { name: 'Admin da prévia', avatar_url: null });
qc.setQueryData(['crm', 'empresa', ID_DO_USUARIO], 'empresa-regra3');
qc.setQueryData(['crm', 'buffets'], [BUFFET_DE_EXEMPLO]);
// As abas do menu (tabela menu_aba), sem consulta: só o item Cardápios (desligado de padrão) vem ligado, para aparecer na prévia
qc.setQueryData(CHAVE_DAS_ABAS, [{ href: '/cardapios', ligada: true, atualizado_em: '2026-12-02T00:00:00Z' }]);

// ---- Os servidores em memória: um por dono, como os repositórios do Supabase (cada buffet tem os seus dados). ----
const servidores = new Map<string | null, ServidorEmMemoria>();
const fonte: FonteDoServidor = {
  criarApp: (catalogo, dono) => {
    let servidor = servidores.get(dono);
    if (!servidor) {
      servidor = criarServidorEmMemoria({
        catalogo,
        cardapios: dono === null ? cardapiosDeExemplo(catalogo) : dono === BUFFET_DE_EXEMPLO.empresa_id ? cardapiosDoBuffetDeExemplo(catalogo) : [],
        buffet: {
          ...PERFIL_DO_BUFFET_VAZIO,
          logoClaro: dono === null ? LOGO_DA_REGRA3 : dono === BUFFET_DE_EXEMPLO.empresa_id ? LOGO_DO_SABOR : null,
          nome: dono === null ? 'Regra 3' : dono === BUFFET_DE_EXEMPLO.empresa_id ? BUFFET_DE_EXEMPLO.nome : 'Buffet',
          instagram: dono === null ? '@regra3' : '',
          telefone: dono === null ? '(19) 99999-0000' : '',
        },
      });
      // As duas fotos e os dois logos de mentira: o arquivo tem o mesmo nome em todos os servidores
      for (const [arquivo, base64] of Object.entries(IMAGENS_DA_PREVIA)) {
        servidor.imagens.set(arquivo, Uint8Array.from(atob(base64), (letra) => letra.charCodeAt(0)));
      }
      servidores.set(dono, servidor);
    }
    return servidor.app;
  },
  // As fotos enviadas ficam na memória de cada servidor; o endereço de cada uma sai de quem a guardou.
  resolverUrls: async (arquivos) => {
    const urls = new Map<string, string>();
    for (const servidor of servidores.values()) for (const [arquivo, url] of await servidor.urlsEmMemoria(arquivos)) urls.set(arquivo, url);
    return urls;
  },
};

// ---- ?parte= ----
const PARTES: Record<string, string> = {
  inicio: '/cardapios',
  celular: '/cardapios',
  navegador: '/cardapios',
  'banco-de-itens': '/cardapios/banco-de-itens',
  'meu-buffet': '/cardapios/meu-buffet',
  proposta: `/cardapios/propostas/${ID_DA_PROPOSTA}`,
  'proposta-cliente': `/cardapios/propostas/${ID_DA_PROPOSTA_NOVA}?passo=cliente`,
  'proposta-adicionais': `/cardapios/propostas/${ID_DA_PROPOSTA}?passo=adicionais`,
  imprimir: `/cardapios/${ID_DO_ALMOCO}/imprimir`,
  'imprimir-bar': `/cardapios/${ID_DO_BAR}/imprimir`,
  resumo: `/cardapios/propostas/${ID_DA_PROPOSTA}/resumo`,
  ...Object.fromEntries([1, 2, 3, 4, 5, 6].map((passo) => [`cardapio-passo${passo}`, `/cardapios/${ID_DO_ALMOCO}?passo=${passo}`])),
};
const PARTE = PARAMETROS.get('parte') ?? 'inicio';
const ENTRADA = PARTES[PARTE] ?? PARTES.inicio;

/** O cantinho da prévia: as chamadas de window.print(), os cardápios guardados em cada servidor em memória e o aviso do Sair. */
function Cantinho() {
  const [, renovar] = useState(0);
  useEffect(() => {
    const relogio = window.setInterval(() => renovar((n) => n + 1), 300);
    return () => window.clearInterval(relogio);
  }, []);
  const donos = [...servidores].map(([dono, servidor]) => {
    const nome = dono === null ? 'Regra 3' : dono === BUFFET_DE_EXEMPLO.empresa_id ? 'Sabor & Arte' : dono;
    return `${nome}: ${servidor.cardapios.size}`;
  });
  return (
    <div
      data-testid="cantinho-da-previa"
      className="pointer-events-none fixed bottom-2 right-2 z-[100] max-w-[260px] rounded-md bg-black/75 px-2 py-1 text-[11px] leading-snug text-white print:hidden"
    >
      <div>cardápios no servidor: {donos.join(' · ') || 'nenhum servidor ainda'}</div>
      <div>
        window.print() chamado {impressoes}x{imprimirDeVerdade ? ' (de verdade)' : ' (neutralizado)'}
      </div>
      {avisoDoSair !== '' && <div className="text-amber-300">{avisoDoSair}</div>}
    </div>
  );
}

function Girando() {
  return (
    <div className="flex min-h-[60vh] items-center justify-center">
      <div className="h-7 w-7 animate-spin rounded-full border-4 border-primary border-t-transparent" />
    </div>
  );
}

function Rotas() {
  const { pathname } = useLocation();
  const rotas = (
    <Suspense fallback={<Girando />}>
      <Routes>
        {/* As duas impressões ficam fora da moldura, como em src/App.tsx (ROTA_DE_IMPRESSAO tira o menu e o topo) */}
        <Route path="/cardapios/:id/imprimir" element={<ImpressaoDoCardapioPage />} />
        <Route path="/cardapios/propostas/:id/resumo" element={<ResumoDaPropostaPage />} />
        <Route element={<LayoutDosCardapios />}>
          <Route path="/cardapios" element={<MeusCardapiosPage />} />
          <Route path="/cardapios/:id" element={<CardapioPage />} />
          <Route path="/cardapios/banco-de-itens" element={<BancoDeItensPage />} />
          <Route path="/cardapios/meu-buffet" element={<MeuBuffetPage />} />
          <Route path="/cardapios/propostas/:id" element={<PropostaPage />} />
        </Route>
        <Route path="*" element={<p className="px-4 py-6 text-sm md:px-8">Esta prévia só tem as telas dos Cardápios.</p>} />
      </Routes>
    </Suspense>
  );
  if (ROTA_DE_IMPRESSAO.test(pathname)) return rotas;
  // O mesmo encaixe de src/App.tsx: menu, cabeçalho e a coluna do conteúdo.
  return (
    <HeaderActionsProvider>
      <Sidebar />
      <TopBar />
      <main className="min-h-screen pt-14 lg:pl-[48px] lg:pt-11">{rotas}</main>
    </HeaderActionsProvider>
  );
}

function Roteador({ children }: { children: ReactNode }) {
  const memoria = useMemo(() => [ENTRADA], []);
  // ?parte=navegador: o roteador do navegador de verdade (o Voltar, os links e a troca de buffet mexem no histórico do Chrome)
  if (PARTE === 'navegador') return <BrowserRouter>{children}</BrowserRouter>;
  return <MemoryRouter initialEntries={memoria}>{children}</MemoryRouter>;
}

function Previa() {
  return (
    <QueryClientProvider client={qc}>
      <TooltipProvider>
        <Toaster />
        <Sonner />
        <AuthContext.Provider value={AUTENTICACAO}>
          <FonteDoServidorContext.Provider value={fonte}>
            <Roteador>
              <Rotas />
            </Roteador>
            <Cantinho />
          </FonteDoServidorContext.Provider>
        </AuthContext.Provider>
      </TooltipProvider>
    </QueryClientProvider>
  );
}

// O BrowserRouter lê o endereço ao montar: a parte "navegador" começa em /cardapios, como o app
if (PARTE === 'navegador') window.history.replaceState(null, '', '/cardapios');
createRoot(document.getElementById('root')!).render(<Previa />);
