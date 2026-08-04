import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import { lazy, Suspense } from "react";
import Sidebar from "./components/Sidebar";
import TopBar from "./components/TopBar";
import { HeaderActionsProvider } from "./contexts/HeaderActionsContext";

// Cada tela vira um chunk separado (carregado sob demanda) -> load inicial menor.
const EventosPage = lazy(() => import("./pages/EventosPage"));
const EventoFormPage = lazy(() => import("./pages/EventoFormPage"));
const EventoDetalhePage = lazy(() => import("./pages/EventoDetalhePage"));
const ProximasAcoesPage = lazy(() => import("./pages/ProximasAcoesPage"));
const NossasSolucoesPage = lazy(() => import("./pages/NossasSolucoesPage"));
const MeusDadosPage = lazy(() => import("./pages/MeusDadosPage"));
const ConfiguracoesPage = lazy(() => import("./pages/ConfiguracoesPage"));
const AdminPage = lazy(() => import("./pages/AdminPage"));
const GerenciarEventosPage = lazy(() => import("./pages/GerenciarEventosPage"));
const CrmLayout = lazy(() => import("./pages/crm/CrmLayout"));
const FunilPage = lazy(() => import("./pages/crm/FunilPage"));
const ClientesPage = lazy(() => import("./pages/crm/ClientesPage"));
const ClienteDetalhePage = lazy(() => import("./pages/crm/ClienteDetalhePage"));
const FornecedoresPage = lazy(() => import("./pages/crm/FornecedoresPage"));
const RedefinirSenhaPage = lazy(() => import("./pages/RedefinirSenhaPage"));
const LoginPage = lazy(() => import("./pages/LoginPage"));
const NotFound = lazy(() => import("./pages/NotFound"));

function PageSpinner() {
  return (
    <div className="flex min-h-[60vh] items-center justify-center">
      <div className="h-7 w-7 animate-spin rounded-full border-4 border-primary border-t-transparent" />
    </div>
  );
}

// Cache global: dados não são rebuscados a cada navegação (navegação instantânea).
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000,            // 1 min sem refetch
      gcTime: 5 * 60_000,
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

function PublicRoute({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
      </div>
    );
  }
  if (user) return <Navigate to="/eventos" replace />;
  return <>{children}</>;
}

function AppRoutes() {
  const { user } = useAuth();

  return (
    <HeaderActionsProvider>
      {user && <Sidebar />}
      {user && <TopBar />}
      {/* `pt-14` em todos os tamanhos: no desktop reserva o TopBar, no celular
          a barra da marca/menu — as duas são fixas e têm a mesma altura. */}
      <main className={user ? "min-h-screen pt-14 lg:pl-[56px]" : ""}>
        <Suspense fallback={<PageSpinner />}>
        <Routes>
          <Route path="/login" element={<PublicRoute><LoginPage /></PublicRoute>} />
          <Route path="/redefinir-senha" element={<RedefinirSenhaPage />} />
          <Route path="/criar-conta" element={<Navigate to="/login" replace />} />
          <Route path="/" element={<Navigate to="/eventos" replace />} />
          <Route path="/eventos" element={<ProtectedRoute><EventosPage /></ProtectedRoute>} />
          <Route path="/eventos/novo" element={<ProtectedRoute><EventoFormPage /></ProtectedRoute>} />
          <Route path="/eventos/:id" element={<ProtectedRoute><EventoDetalhePage /></ProtectedRoute>} />
          <Route path="/eventos/:id/editar" element={<ProtectedRoute><EventoFormPage /></ProtectedRoute>} />
          <Route path="/proximas-acoes" element={<ProtectedRoute><ProximasAcoesPage /></ProtectedRoute>} />
          <Route path="/crm" element={<ProtectedRoute><CrmLayout /></ProtectedRoute>}>
            <Route index element={<Navigate to="/crm/funil" replace />} />
            <Route path="funil" element={<FunilPage />} />
            <Route path="clientes" element={<ClientesPage />} />
            <Route path="clientes/:id" element={<ClienteDetalhePage />} />
            <Route path="fornecedores" element={<FornecedoresPage modo="fornecedor" />} />
            <Route path="parceiros" element={<FornecedoresPage modo="parceiro" />} />
          </Route>
          <Route path="/meu-progresso" element={<Navigate to="/eventos" replace />} />
          <Route path="/nossas-solucoes" element={<ProtectedRoute><NossasSolucoesPage /></ProtectedRoute>} />
          <Route path="/meus-dados" element={<ProtectedRoute><MeusDadosPage /></ProtectedRoute>} />
          <Route path="/configuracoes" element={<ProtectedRoute><ConfiguracoesPage /></ProtectedRoute>} />
          <Route path="/admin" element={<ProtectedRoute><AdminPage /></ProtectedRoute>} />
          <Route path="/gerenciar-eventos" element={<ProtectedRoute><GerenciarEventosPage /></ProtectedRoute>} />
          <Route path="*" element={<NotFound />} />
        </Routes>
        </Suspense>
      </main>
    </HeaderActionsProvider>
  );
}

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <BrowserRouter>
        <AuthProvider>
          <AppRoutes />
        </AuthProvider>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
