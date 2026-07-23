import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import AppHeader from "./components/AppHeader";
import EventosPage from "./pages/EventosPage";
import EventoFormPage from "./pages/EventoFormPage";
import EventoDetalhePage from "./pages/EventoDetalhePage";
import ProximasAcoesPage from "./pages/ProximasAcoesPage";
import NossasSolucoesPage from "./pages/NossasSolucoesPage";
import MeusDadosPage from "./pages/MeusDadosPage";
import LoginPage from "./pages/LoginPage";
import NotFound from "./pages/NotFound";

const queryClient = new QueryClient();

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
    <>
      {user && <AppHeader />}
      <main className={user ? "min-h-[calc(100vh-80px)]" : ""}>
        <Routes>
          <Route path="/login" element={<PublicRoute><LoginPage /></PublicRoute>} />
          <Route path="/criar-conta" element={<Navigate to="/login" replace />} />
          <Route path="/" element={<Navigate to="/eventos" replace />} />
          <Route path="/eventos" element={<ProtectedRoute><EventosPage /></ProtectedRoute>} />
          <Route path="/eventos/novo" element={<ProtectedRoute><EventoFormPage /></ProtectedRoute>} />
          <Route path="/eventos/:id" element={<ProtectedRoute><EventoDetalhePage /></ProtectedRoute>} />
          <Route path="/eventos/:id/editar" element={<ProtectedRoute><EventoFormPage /></ProtectedRoute>} />
          <Route path="/proximas-acoes" element={<ProtectedRoute><ProximasAcoesPage /></ProtectedRoute>} />
          <Route path="/meu-progresso" element={<Navigate to="/eventos" replace />} />
          <Route path="/nossas-solucoes" element={<ProtectedRoute><NossasSolucoesPage /></ProtectedRoute>} />
          <Route path="/meus-dados" element={<ProtectedRoute><MeusDadosPage /></ProtectedRoute>} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </main>
    </>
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
