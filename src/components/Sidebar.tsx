import React from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { useIsAdmin } from '@/hooks/use-is-admin';
import { cn } from '@/lib/utils';
import { CalendarDays, ListChecks, Lightbulb, User, LogOut, Menu, X } from 'lucide-react';

const NAV = [
  { label: 'Ver Campanhas', href: '/eventos', icon: CalendarDays },
  { label: 'Próximas Ações', href: '/proximas-acoes', icon: ListChecks },
  { label: 'Soluções Regra 3', href: '/nossas-solucoes', icon: Lightbulb },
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
  const initial = displayName.charAt(0).toUpperCase();

  const handleLogout = async () => {
    await signOut();
    navigate('/login', { replace: true });
  };

  const isActive = (href: string) =>
    location.pathname === href || location.pathname.startsWith(href + '/');

  const NavItems = ({ expanded }: { expanded: boolean }) => (
    <nav className="flex flex-col gap-0.5 px-2">
      {NAV.map((item) => {
        const Icon = item.icon;
        const active = isActive(item.href);
        return (
          <Link
            key={item.href}
            to={item.href}
            onClick={() => setOpen(false)}
            title={item.label}
            className={cn(
              'flex h-9 items-center gap-3 rounded-lg px-2.5 text-[13px] font-medium transition-colors',
              active
                ? 'bg-primary/10 text-primary'
                : 'text-sidebar-foreground hover:bg-[hsl(220_14%_92%)] hover:text-foreground'
            )}
          >
            <Icon className="h-[18px] w-[18px] shrink-0" strokeWidth={2} />
            <span
              className={cn(
                'whitespace-nowrap transition-opacity duration-150',
                expanded ? 'opacity-100' : 'opacity-0'
              )}
            >
              {item.label}
            </span>
          </Link>
        );
      })}
    </nav>
  );

  const Brand = ({ expanded }: { expanded: boolean }) => (
    <div className="flex h-14 items-center gap-2.5 px-3.5">
      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary font-display text-lg font-bold text-primary-foreground">
        3
      </div>
      <span
        className={cn(
          'font-display whitespace-nowrap text-sm font-bold text-foreground transition-opacity duration-150',
          expanded ? 'opacity-100' : 'opacity-0'
        )}
      >
        Regra 3
      </span>
    </div>
  );

  const UserFooter = ({ expanded }: { expanded: boolean }) => (
    <div className="border-t border-sidebar-border p-2">
      <div className="flex h-11 items-center gap-2.5 rounded-lg px-2">
        <div
          className={cn(
            'flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[13px] font-semibold',
            isAdmin
              ? 'bg-primary/15 text-primary ring-2 ring-primary/40'
              : 'bg-[hsl(220_14%_90%)] text-sidebar-foreground'
          )}
        >
          {initial}
        </div>
        <div
          className={cn(
            'min-w-0 flex-1 transition-opacity duration-150',
            expanded ? 'opacity-100' : 'opacity-0'
          )}
        >
          <p className="truncate text-[13px] font-semibold text-foreground">{displayName}</p>
          <p className={cn('truncate text-[11px]', isAdmin ? 'text-primary' : 'text-muted-foreground')}>
            {isAdmin ? 'Administrador' : 'Buffet'}
          </p>
        </div>
        <button
          type="button"
          onClick={handleLogout}
          title="Sair"
          className={cn(
            'shrink-0 rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive',
            expanded ? 'opacity-100' : 'opacity-0'
          )}
        >
          <LogOut className="h-[18px] w-[18px]" />
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Barra superior (mobile) */}
      <div className="flex items-center justify-between border-b border-border bg-[hsl(220_16%_96%)] px-4 py-2.5 lg:hidden">
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary font-display text-base font-bold text-primary-foreground">3</div>
          <span className="font-display text-sm font-bold">Regra 3</span>
        </div>
        <button type="button" onClick={() => setOpen(true)} aria-label="Abrir menu" className="rounded-lg p-2 text-muted-foreground hover:text-foreground">
          <Menu className="h-5 w-5" />
        </button>
      </div>

      {/* Rail (desktop) — colapsado com ícones, expande no hover (estilo Supabase) */}
      <aside className="group fixed inset-y-0 left-0 z-40 hidden w-14 flex-col border-r border-sidebar-border bg-[hsl(220_16%_96%)] transition-[width] duration-200 ease-out hover:w-56 hover:shadow-xl lg:flex overflow-hidden">
        <Brand expanded={false} />
        <div className="absolute inset-x-0 top-0 h-14 opacity-0 transition-opacity duration-150 group-hover:opacity-100 pointer-events-none">
          <Brand expanded={true} />
        </div>
        <div className="flex-1 pt-1">
          {/* rótulos aparecem no hover via group */}
          <RailNav isActive={isActive} setOpen={setOpen} />
        </div>
        <RailFooter isAdmin={isAdmin} initial={initial} displayName={displayName} onLogout={handleLogout} />
      </aside>

      {/* Drawer (mobile) */}
      {open && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-black/40" onClick={() => setOpen(false)} />
          <div className="absolute inset-y-0 left-0 flex w-60 flex-col border-r border-sidebar-border bg-[hsl(220_16%_96%)] animate-in slide-in-from-left duration-200">
            <div className="flex items-center justify-between pr-2">
              <Brand expanded={true} />
              <button type="button" onClick={() => setOpen(false)} aria-label="Fechar" className="rounded-md p-1.5 text-muted-foreground hover:text-foreground">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex-1 pt-1"><NavItems expanded={true} /></div>
            <UserFooter expanded={true} />
          </div>
        </div>
      )}
    </>
  );
}

/* Rail com rótulos controlados pelo hover do grupo (via classes group-hover) */
function RailNav({ isActive, setOpen }: { isActive: (h: string) => boolean; setOpen: (v: boolean) => void }) {
  return (
    <nav className="flex flex-col gap-0.5 px-2">
      {NAV.map((item) => {
        const Icon = item.icon;
        const active = isActive(item.href);
        return (
          <Link
            key={item.href}
            to={item.href}
            onClick={() => setOpen(false)}
            title={item.label}
            className={cn(
              'flex h-9 items-center gap-3 rounded-lg px-2.5 text-[13px] font-medium transition-colors',
              active ? 'bg-primary/10 text-primary' : 'text-sidebar-foreground hover:bg-[hsl(220_14%_92%)] hover:text-foreground'
            )}
          >
            <Icon className="h-[18px] w-[18px] shrink-0" strokeWidth={2} />
            <span className="whitespace-nowrap opacity-0 transition-opacity duration-150 group-hover:opacity-100">
              {item.label}
            </span>
          </Link>
        );
      })}
    </nav>
  );
}

function RailFooter({ isAdmin, initial, displayName, onLogout }: { isAdmin: boolean; initial: string; displayName: string; onLogout: () => void }) {
  return (
    <div className="border-t border-sidebar-border p-2">
      <div className="flex h-11 items-center gap-2.5 rounded-lg px-1.5">
        <div className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[13px] font-semibold', isAdmin ? 'bg-primary/15 text-primary ring-2 ring-primary/40' : 'bg-[hsl(220_14%_90%)] text-sidebar-foreground')}>
          {initial}
        </div>
        <div className="min-w-0 flex-1 opacity-0 transition-opacity duration-150 group-hover:opacity-100">
          <p className="truncate text-[13px] font-semibold text-foreground">{displayName}</p>
          <p className={cn('truncate text-[11px]', isAdmin ? 'text-primary' : 'text-muted-foreground')}>{isAdmin ? 'Administrador' : 'Buffet'}</p>
        </div>
        <button type="button" onClick={onLogout} title="Sair" className="shrink-0 rounded-md p-1.5 text-muted-foreground opacity-0 transition-all duration-150 hover:bg-destructive/10 hover:text-destructive group-hover:opacity-100">
          <LogOut className="h-[18px] w-[18px]" />
        </button>
      </div>
    </div>
  );
}
