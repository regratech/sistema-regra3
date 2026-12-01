// Prévia dos Cardápios com a moldura de verdade do Regra+ (menu lateral, cabeçalho com o título e o nome do cardápio, tema,
// seletor "ver como buffet" do admin) e as telas de verdade, sobre repositórios EM MEMÓRIA: sem Supabase, sem login e sem
// rede. Serve para olhar e tirar as fotos das telas (não entra em rota do app nem na build).
//
//   npm run dev -- --port 5191 --strictPort
//   http://localhost:5191/harness-cardapios.html?parte=inicio|cardapio-passo1..cardapio-passo5|banco-de-itens|meu-buffet|proposta|celular
//
// O usuário é um admin de mentira (o seletor aparece no cabeçalho). Os dados nascem a cada recarga da página: dois cardápios
// prontos e uma proposta de cliente na Regra 3 e um cardápio no "Buffet Sabor & Arte". O Supabase só é importado porque o
// menu lateral importa o cliente dele; nenhuma consulta sai: todas as que o menu e o escopo fazem já nascem preenchidas.
import { lazy, Suspense, useMemo, type ComponentProps } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { focusManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from '@/components/ui/toaster';
import { Toaster as Sonner } from '@/components/ui/sonner';
import { TooltipProvider } from '@/components/ui/tooltip';
import Sidebar from '@/components/Sidebar';
import TopBar from '@/components/TopBar';
import { AuthContext } from '@/contexts/AuthContext';
import { HeaderActionsProvider } from '@/contexts/HeaderActionsContext';
import { chaveDoAcesso } from '@/hooks/use-acesso';
import { chaveDoMeuPerfil } from '@/hooks/use-meu-perfil';
import { FonteDoServidorContext, type FonteDoServidor } from '@/cardapios/dados/servidor-do-escopo';
import LayoutDosCardapios from '@/cardapios/telas/LayoutDosCardapios';
import { criarServidorEmMemoria, type ServidorEmMemoria } from '@/cardapios/testes/repositorios-em-memoria';
import { PERFIL_DO_BUFFET_VAZIO } from '@/cardapios/nucleo/meu-buffet';
import {
  BUFFET_DE_EXEMPLO, cardapiosDeExemplo, cardapiosDoBuffetDeExemplo, ID_DA_PROPOSTA, ID_DO_ALMOCO,
} from './__harness_cardapios_dados';
import './index.css';

const MeusCardapiosPage = lazy(() => import('./pages/cardapios/MeusCardapiosPage'));
const CardapioPage = lazy(() => import('./pages/cardapios/CardapioPage'));
const PropostaPage = lazy(() => import('./pages/cardapios/PropostaPage'));
const BancoDeItensPage = lazy(() => import('./pages/cardapios/BancoDeItensPage'));
const MeuBuffetPage = lazy(() => import('./pages/cardapios/MeuBuffetPage'));

// ---- O usuário de mentira: um admin. ----
const ID_DO_USUARIO = 'harness-admin';
const USUARIO = { id: ID_DO_USUARIO, email: 'admin@previa.example', user_metadata: { nome: 'Admin da prévia' } };
const AUTENTICACAO = {
  user: USUARIO,
  session: null,
  loading: false,
  signIn: async () => ({ error: null }),
  signOut: async () => {},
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
          nome: dono === null ? 'Regra 3' : dono === BUFFET_DE_EXEMPLO.empresa_id ? BUFFET_DE_EXEMPLO.nome : 'Buffet',
          instagram: dono === null ? '@regra3' : '',
          telefone: dono === null ? '(19) 99999-0000' : '',
        },
      });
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
  'banco-de-itens': '/cardapios/banco-de-itens',
  'meu-buffet': '/cardapios/meu-buffet',
  proposta: `/cardapios/propostas/${ID_DA_PROPOSTA}`,
  ...Object.fromEntries([1, 2, 3, 4, 5].map((passo) => [`cardapio-passo${passo}`, `/cardapios/${ID_DO_ALMOCO}?passo=${passo}`])),
};
const PARTE = new URLSearchParams(window.location.search).get('parte') ?? 'inicio';
const ENTRADA = PARTES[PARTE] ?? PARTES.inicio;

function Rotas() {
  // O mesmo encaixe de src/App.tsx: menu, cabeçalho e a coluna do conteúdo.
  return (
    <HeaderActionsProvider>
      <Sidebar />
      <TopBar />
      <main className="min-h-screen pt-14 lg:pl-[48px] lg:pt-11">
        <Suspense fallback={<div className="flex min-h-[60vh] items-center justify-center"><div className="h-7 w-7 animate-spin rounded-full border-4 border-primary border-t-transparent" /></div>}>
          <Routes>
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
      </main>
    </HeaderActionsProvider>
  );
}

function Previa() {
  const memoria = useMemo(() => [ENTRADA], []);
  return (
    <QueryClientProvider client={qc}>
      <TooltipProvider>
        <Toaster />
        <Sonner />
        <AuthContext.Provider value={AUTENTICACAO}>
          <FonteDoServidorContext.Provider value={fonte}>
            <MemoryRouter initialEntries={memoria}>
              <Rotas />
            </MemoryRouter>
          </FonteDoServidorContext.Provider>
        </AuthContext.Provider>
      </TooltipProvider>
    </QueryClientProvider>
  );
}

createRoot(document.getElementById('root')!).render(<Previa />);
