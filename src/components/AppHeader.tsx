import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { MenuToggleIcon } from '@/components/ui/menu-toggle-icon';
import { useScroll } from '@/components/ui/use-scroll';
import { createPortal } from 'react-dom';
import { useAuth } from '@/contexts/AuthContext';
import logoRegra3 from '@/assets/logo-regra3.png';
import { LogOut, User } from 'lucide-react';

export default function AppHeader() {
  const [open, setOpen] = React.useState(false);
  const scrolled = useScroll(10);
  const { signOut } = useAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await signOut();
    navigate('/login', { replace: true });
  };

  const links = [
    { label: 'Ver Campanhas', href: '/eventos' },
    { label: 'Próximas Ações', href: '/proximas-acoes' },
    { label: 'Soluções Regra 3', href: '/nossas-solucoes' },
    { label: 'Meus Dados', href: '/meus-dados' },
  ];

  React.useEffect(() => {
    document.body.style.overflow = open ? 'hidden' : '';
    return () => { document.body.style.overflow = ''; };
  }, [open]);


  return (
    <>
      <header
        className={cn(
          'fixed top-0 left-0 right-0 z-50 transition-all duration-300',
          scrolled ? 'glass-strong shadow-lg' : 'glass-strong'
        )}
      >
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3 md:px-8 md:py-4">
          <Link to="/eventos" className="flex items-center gap-2.5">
            <img src={logoRegra3} alt="Regra 3 · Soluções para buffet" className="h-8 md:h-9 brightness-0 opacity-70" />
          </Link>

          <nav className="hidden items-center gap-1 md:flex">
            {links.map((link) => (
              <Link
                key={link.href}
                to={link.href}
                className="rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground flex items-center gap-1.5"
              >
                {link.href === '/meus-dados' && <User className="h-4 w-4" />}
                {link.label}
              </Link>
            ))}
            <button
              type="button"
              onClick={handleLogout}
              className="rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground flex items-center gap-1.5"
            >
              <LogOut className="h-4 w-4" /> Sair
            </button>
          </nav>

          <div className="flex items-center gap-2 md:hidden">
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setOpen(!open)}
              aria-expanded={open}
              aria-controls="mobile-menu"
              aria-label="Abrir menu"
            >
              <MenuToggleIcon open={open} className="h-5 w-5" />
            </Button>
          </div>
        </div>

        <MobileMenu open={open}>
          <nav className="flex flex-col gap-2 p-6">
            {links.map((link) => (
              <Link
                key={link.href}
                to={link.href}
                className="rounded-lg px-4 py-3 text-base font-medium text-foreground transition-colors hover:bg-accent/10 flex items-center gap-2"
                onClick={() => setOpen(false)}
              >
                {link.href === '/meus-dados' && <User className="h-4 w-4" />}
                {link.label}
              </Link>
            ))}
            <button
              className="rounded-lg px-4 py-3 text-base font-medium text-destructive transition-colors hover:bg-destructive/10 text-left flex items-center gap-2"
              onClick={() => { setOpen(false); handleLogout(); }}
            >
              <LogOut className="h-4 w-4" /> Sair
            </button>
          </nav>
        </MobileMenu>
      </header>

      <div className="h-[60px] md:h-[68px]" />
    </>
  );
}

type MobileMenuProps = React.ComponentProps<'div'> & { open: boolean };

function MobileMenu({ open, children, className, ...props }: MobileMenuProps) {
  if (!open || typeof window === 'undefined') return null;
  return createPortal(
    <div className={cn('fixed inset-0 z-[100] bg-background/80 backdrop-blur-md animate-in fade-in duration-200', className)} {...props}>
      <div className="mt-[60px]">{children}</div>
    </div>,
    document.body
  );
}
