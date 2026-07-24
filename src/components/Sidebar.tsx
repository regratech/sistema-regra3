import React from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { useIsAdmin } from '@/hooks/use-is-admin';
import { cn } from '@/lib/utils';
import logoRegra3 from '@/assets/logo-regra3.png';
import { CalendarDays, ListChecks, Lightbulb, User, LogOut, Shield, Menu, X } from 'lucide-react';

const NAV = [
  { label: 'Ver Campanhas', href: '/eventos', icon: CalendarDays },
  { label: 'Próximas Ações', href: '/proximas-acoes', icon: ListChecks },
  { label: 'Soluções Regra 3', href: '/nossas-solucoes', icon: Lightbulb, adminTool: true },
  { label: 'Meus Dados', href: '/meus-dados', icon: User },
];

export default function Sidebar() {
  const { user, signOut } = useAuth();
  const { isAdmin } = useIsAdmin();
  const location = useLocation();
  const navigate = useNavigate();
  const [open, setOpen] = React.useState(false);

  const displayName =
    (user?.user_metadata?.nome as string) || user?.email?.split('@')[0] || 'Usuário';

  const handleLogout = async () => {
    await signOut();
    navigate('/login', { replace: true });
  };

  const isActive = (href: string) =>
    location.pathname === href || location.pathname.startsWith(href + '/');

  const panel = (
    <aside
      className={cn(
        'flex h-full w-64 flex-col bg-[hsl(0_0%_7%)] text-sidebar-foreground',
        // Admin tem uma borda dourada de destaque; usuário uma borda neutra.
        isAdmin ? 'border-r-2 border-primary/50' : 'border-r border-border'
      )}
    >
      {/* Faixa superior de destaque (só admin) */}
      {isAdmin && <div className="h-1 w-full bg-gradient-to-r from-primary to-primary/40" />}

      {/* Logo */}
      <div className="flex items-center gap-2 px-5 pb-4 pt-6">
        <img src={logoRegra3} alt="Regra 3" className="logo-dark h-9 w-auto" />
      </div>

      {/* Identidade do painel — DIFERENTE por papel */}
      <div className="mx-4 mb-4">
        {isAdmin ? (
          <div className="rounded-xl border border-primary/40 bg-primary/10 px-3 py-2.5">
            <div className="flex items-center gap-1.5 text-primary">
              <Shield className="h-3.5 w-3.5" />
              <span className="text-[11px] font-bold uppercase tracking-widest">Administrador</span>
            </div>
            <p className="mt-1 truncate text-xs text-muted-foreground">{displayName}</p>
          </div>
        ) : (
          <div className="px-1">
            <p className="text-[11px] font-semibold uppercase tracking-widest text-primary/70">
              Painel do Buffet
            </p>
            <p className="font-display truncate text-base text-foreground">{displayName}</p>
          </div>
        )}
      </div>

      {/* Navegação */}
      <nav className="flex-1 space-y-1 px-3">
        {NAV.map((item) => {
          const Icon = item.icon;
          const active = isActive(item.href);
          return (
            <Link
              key={item.href}
              to={item.href}
              onClick={() => setOpen(false)}
              className={cn(
                'group flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors',
                active
                  ? isAdmin
                    ? 'bg-primary text-primary-foreground shadow-[0_8px_20px_-8px_hsl(37_79%_57%/0.6)]'
                    : 'border-l-2 border-primary bg-primary/10 text-foreground'
                  : 'text-muted-foreground hover:bg-white/5 hover:text-foreground'
              )}
            >
              <Icon className={cn('h-4 w-4 shrink-0', active && isAdmin && 'text-primary-foreground')} />
              <span className="flex-1">{item.label}</span>
              {isAdmin && item.adminTool && (
                <span className={cn(
                  'rounded px-1.5 py-0.5 text-[9px] font-bold uppercase',
                  active ? 'bg-black/20 text-primary-foreground' : 'bg-primary/15 text-primary'
                )}>
                  Admin
                </span>
              )}
            </Link>
          );
        })}
      </nav>

      {/* Rodapé: e-mail + sair */}
      <div className="border-t border-border p-3">
        <p className="truncate px-2 pb-2 text-xs text-muted-foreground">{user?.email}</p>
        <button
          type="button"
          onClick={handleLogout}
          className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
        >
          <LogOut className="h-4 w-4" /> Sair
        </button>
      </div>
    </aside>
  );

  return (
    <>
      {/* Barra superior (mobile) */}
      <div className="flex items-center justify-between border-b border-border bg-[hsl(0_0%_7%)] px-4 py-3 lg:hidden">
        <img src={logoRegra3} alt="Regra 3" className="logo-dark h-7 w-auto" />
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Abrir menu"
          className="rounded-lg p-2 text-muted-foreground hover:text-foreground"
        >
          <Menu className="h-5 w-5" />
        </button>
      </div>

      {/* Sidebar fixa (desktop) */}
      <div className="fixed inset-y-0 left-0 z-40 hidden lg:block">{panel}</div>

      {/* Drawer (mobile) */}
      {open && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-black/60" onClick={() => setOpen(false)} />
          <div className="absolute inset-y-0 left-0 animate-in slide-in-from-left duration-200">
            {panel}
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Fechar menu"
              className="absolute right-3 top-4 rounded-lg p-1 text-muted-foreground hover:text-foreground"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>
      )}
    </>
  );
}
