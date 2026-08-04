import React from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { useIsAdmin } from '@/hooks/use-is-admin';
import { useMembership } from '@/hooks/use-membership';
import { useBuffetName } from '@/hooks/use-buffet-name';
import { cn } from '@/lib/utils';
import logoRegra3 from '@/assets/logo-regra3.png';
import logoRSelo from '@/assets/logo-r-selo.png';
import { CalendarDays, ListChecks, Lightbulb, LogOut, Menu, X, Settings, FolderCog, Contact } from 'lucide-react';

const NAV = [
  { label: 'Ver Campanhas', href: '/eventos', icon: CalendarDays },
  { label: 'Próximas Ações', href: '/proximas-acoes', icon: ListChecks },
  { label: 'CRM', href: '/crm', icon: Contact },
  { label: 'Soluções Regra 3', href: '/nossas-solucoes', icon: Lightbulb },
];

// O item "Configurações" depende do papel:
// - admin: painel de administração (/admin) — o admin não tem equipe própria;
// - usuário comum: a própria equipe (/configuracoes).

const SIDEBAR = 'bg-[hsl(var(--sidebar-background))] border-[hsl(var(--sidebar-border))]';

export default function Sidebar() {
  const { user, signOut } = useAuth();
  const { isAdmin } = useIsAdmin();
  const { isMember } = useMembership();
  const buffetName = useBuffetName();
  const roleLabel = isAdmin ? 'Administrador' : (buffetName || 'Buffet');
  const location = useLocation();
  const navigate = useNavigate();
  const [open, setOpen] = React.useState(false);

  const displayName =
    (user?.user_metadata?.nome as string) || user?.email?.split('@')[0] || 'Usuário';
  const initial = displayName.charAt(0).toUpperCase();
  const avatarUrl = user?.user_metadata?.avatar_url as string | undefined;

  const handleLogout = async () => {
    await signOut();
    navigate('/login', { replace: true });
  };

  const isActive = (href: string) =>
    location.pathname === href || location.pathname.startsWith(href + '/');

  // Membros não têm aba de Configurações (a gestão de equipe é do dono/admin).
  // Admin ganha também "Gerenciar Eventos" (categorias, pacotes e sugestões).
  const navItems = [
    ...NAV,
    ...(isAdmin ? [{ label: 'Gerenciar Eventos', href: '/gerenciar-eventos', icon: FolderCog }] : []),
    ...(isMember
      ? []
      : [isAdmin
          ? { label: 'Configurações', href: '/admin', icon: Settings }
          : { label: 'Configurações', href: '/configuracoes', icon: Settings }]),
  ];

  // ── RAIL (desktop): colapsado centralizado, expande no hover ──
  const railNav = (
    <nav className="flex flex-col gap-0.5 px-1.5">
      {navItems.map((item) => {
        const Icon = item.icon;
        const active = isActive(item.href);
        return (
          <Link
            key={item.href}
            to={item.href}
            title={item.label}
            className={cn(
              'flex h-10 items-center justify-center rounded-md px-0 transition-all group-hover:justify-start group-hover:px-3',
              active
                ? 'bg-primary/15 text-primary'
                : 'text-[hsl(var(--sidebar-foreground))] hover:bg-[hsl(var(--sidebar-accent))] hover:text-[hsl(var(--sidebar-accent-foreground))]'
            )}
          >
            <Icon className="h-5 w-5 shrink-0" strokeWidth={2} />
            <span className="ml-0 w-0 overflow-hidden whitespace-nowrap text-[13.5px] font-medium opacity-0 transition-all duration-150 group-hover:ml-3 group-hover:w-auto group-hover:opacity-100">
              {item.label}
            </span>
          </Link>
        );
      })}
    </nav>
  );

  // ── DRAWER (mobile): tudo visível ──
  const drawerNav = (
    <nav className="flex flex-col gap-0.5 px-2">
      {navItems.map((item) => {
        const Icon = item.icon;
        const active = isActive(item.href);
        return (
          <Link
            key={item.href}
            to={item.href}
            onClick={() => setOpen(false)}
            className={cn(
              'flex h-9 items-center gap-2.5 rounded-[5px] px-2.5 text-[13px] font-medium',
              active
                ? 'bg-primary/15 text-primary'
                : 'text-[hsl(var(--sidebar-foreground))] hover:bg-[hsl(var(--sidebar-accent))] hover:text-[hsl(var(--sidebar-accent-foreground))]'
            )}
          >
            <Icon className="h-[18px] w-[18px] shrink-0" strokeWidth={2} />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );

  const avatar = avatarUrl ? (
    <img src={avatarUrl} alt="" className="h-7 w-7 shrink-0 rounded-full object-cover ring-2 ring-primary/50" />
  ) : (
    <div
      className={cn(
        'flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[12px] font-semibold',
        isAdmin ? 'bg-primary/20 text-primary ring-2 ring-primary/50' : 'bg-[hsl(var(--sidebar-accent))] text-[hsl(var(--sidebar-accent-foreground))]'
      )}
    >
      {initial}
    </div>
  );

  return (
    <>
      {/* Barra superior (mobile) — fixa, para a marca e o menu continuarem à
          mão ao rolar qualquer tela. Mesma altura do TopBar do desktop (h-14),
          e é por isso que o <main> reserva `pt-14` em todos os tamanhos. */}
      <div className={cn('fixed inset-x-0 top-0 z-40 flex h-14 items-center justify-between border-b px-4 lg:hidden', SIDEBAR)}>
        <img src={logoRegra3} alt="Regra 3" className="logo-dark h-8 w-auto" />
        <button type="button" onClick={() => setOpen(true)} aria-label="Abrir menu" className="rounded-md p-2 text-[hsl(var(--sidebar-foreground))] hover:text-white">
          <Menu className="h-5 w-5" />
        </button>
      </div>

      {/* Rail (desktop) — 46px colapsado, expande no hover; logo/ícones centralizados */}
      <aside className={cn('group fixed inset-y-0 left-0 z-40 hidden w-[56px] flex-col overflow-hidden border-r transition-[width] duration-200 ease-out hover:w-[240px] hover:shadow-2xl lg:flex', SIDEBAR)}>
        {/* Marca centralizada: selo "3" (colapsado) / logo (expandido) */}
        <div className="relative flex h-20 items-center justify-center pt-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-primary transition-opacity duration-150 group-hover:opacity-0">
            <img src={logoRSelo} alt="Regra 3" className="h-6 w-6 object-contain" />
          </div>
          <img
            src={logoRegra3}
            alt="Regra 3 — Escola de Buffet"
            className="logo-dark absolute left-1/2 h-10 w-auto max-w-[190px] -translate-x-1/2 opacity-0 transition-opacity duration-150 group-hover:opacity-100"
          />
        </div>

        <div className="flex-1 pt-1">{railNav}</div>

        {/* Conta do usuário no rodapé do menu (clique no nome → Meus Dados) */}
        <div className="border-t border-[hsl(var(--sidebar-border))] p-2">
          <div className="flex h-9 items-center justify-center px-0 group-hover:justify-start group-hover:px-1">
            <Link to="/meus-dados" title="Meus Dados" className="flex min-w-0 items-center group-hover:flex-1">
              {avatar}
              <div className="ml-0 w-0 min-w-0 overflow-hidden opacity-0 transition-all duration-150 group-hover:ml-2.5 group-hover:w-auto group-hover:opacity-100">
                <p className="truncate text-[12.5px] font-semibold text-[hsl(var(--sidebar-accent-foreground))]">{displayName}</p>
                <p className={cn('truncate text-[10.5px]', isAdmin ? 'text-primary' : 'text-[hsl(var(--sidebar-foreground))]')}>{roleLabel}</p>
              </div>
            </Link>
            <button type="button" onClick={handleLogout} title="Sair" className="ml-0 hidden shrink-0 rounded-md p-1.5 text-[hsl(var(--sidebar-foreground))] hover:bg-destructive/20 hover:text-destructive group-hover:ml-1 group-hover:inline-flex">
              <LogOut className="h-[17px] w-[17px]" />
            </button>
          </div>
        </div>
      </aside>

      {/* Drawer (mobile) */}
      {open && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-black/50" onClick={() => setOpen(false)} />
          <div className={cn('absolute inset-y-0 left-0 flex w-56 flex-col border-r animate-in slide-in-from-left duration-200', SIDEBAR)}>
            <div className="flex h-14 items-center justify-between px-3">
              <img src={logoRegra3} alt="Regra 3" className="logo-dark h-8 w-auto" />
              <button type="button" onClick={() => setOpen(false)} aria-label="Fechar" className="rounded-md p-1.5 text-[hsl(var(--sidebar-foreground))] hover:text-white">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex-1 pt-1">{drawerNav}</div>
            <div className="border-t border-[hsl(var(--sidebar-border))] p-2">
              <div className="flex items-center gap-2.5 px-1.5 py-1">
                <Link to="/meus-dados" onClick={() => setOpen(false)} title="Meus Dados" className="flex min-w-0 flex-1 items-center gap-2.5">
                  {avatar}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] font-semibold text-[hsl(var(--sidebar-accent-foreground))]">{displayName}</p>
                    <p className={cn('truncate text-[11px]', isAdmin ? 'text-primary' : 'text-[hsl(var(--sidebar-foreground))]')}>{roleLabel}</p>
                  </div>
                </Link>
                <button type="button" onClick={handleLogout} title="Sair" className="shrink-0 rounded-md p-1.5 text-[hsl(var(--sidebar-foreground))] hover:bg-destructive/20 hover:text-destructive">
                  <LogOut className="h-[18px] w-[18px]" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
