import { Navigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { useIsAdmin } from '@/hooks/use-is-admin';
import TeamManager from '@/components/TeamManager';
import { Users, Lock } from 'lucide-react';

export default function ConfiguracoesPage() {
  const { user } = useAuth();
  const { isAdmin, loading } = useIsAdmin();

  // O admin usa o painel /admin; esta tela ("Minha equipe") é do usuário comum.
  if (loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
      </div>
    );
  }
  if (isAdmin) return <Navigate to="/admin" replace />;

  return (
    <div className="max-w-7xl px-4 py-4 md:px-8 md:py-6 animate-fade-in">
      <h1 className="mb-6 text-2xl font-bold text-foreground md:text-3xl lg:hidden">Configurações</h1>

      <section className="glass-strong mb-6 rounded-2xl p-6 shadow-sm md:p-8">
        <h2 className="mb-1 flex items-center gap-2 text-lg font-semibold text-foreground">
          <Users className="h-5 w-5" /> Minha equipe
        </h2>
        <p className="mb-5 text-sm text-muted-foreground">
          Cadastre os membros da sua equipe. Eles ficam disponíveis para atribuir como
          responsáveis pelas ações dos seus eventos.
        </p>
        {user && <TeamManager ownerId={user.id} />}
      </section>

      <section className="glass-strong rounded-2xl p-6 shadow-sm md:p-8">
        <h2 className="mb-1 flex items-center gap-2 text-lg font-semibold text-foreground">
          <Lock className="h-5 w-5" /> Acesso e papéis
        </h2>
        <p className="text-sm text-muted-foreground">
          Clique em <strong>“sem acesso”</strong> na tabela para criar o login de um membro (ou trocar a senha).
          Quem tem acesso entra com o próprio e-mail e senha e passa a trabalhar no <strong>calendário do buffet</strong>.
          Use a coluna <strong>Papel</strong> para definir o que cada um pode fazer: <em>Somente leitura</em> (só visualiza),
          <em> Editor</em> (edita campanhas e ações) ou <em>Admin da equipe</em> (edita e gerencia a equipe).
        </p>
      </section>
    </div>
  );
}
