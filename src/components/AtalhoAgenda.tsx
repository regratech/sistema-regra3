// Atalho para a Agenda comercial no cabeçalho (pedido do dono, 14/10/2026): o
// ícone fica sempre à mão, em qualquer tela, sem abrir o grupo "Comercial" no
// menu. Some para quem o grupo de acesso não libera a Agenda (funcionalidade
// `crm`, a mesma do menu).
import { Link, useLocation } from 'react-router-dom';
import { CalendarClock } from 'lucide-react';
import { useAcesso } from '@/hooks/use-acesso';
import { cn } from '@/lib/utils';

export default function AtalhoAgenda({ className }: { className?: string }) {
  const { pode } = useAcesso();
  const { pathname } = useLocation();
  if (!pode('crm')) return null;

  // Na própria Agenda o ícone fica aceso, em vez de sumir e fazer o resto do
  // cabeçalho pular de lugar.
  const aqui = pathname === '/comercial/agenda';
  return (
    <Link
      to="/comercial/agenda"
      title="Ir para a Agenda"
      aria-label="Ir para a Agenda"
      aria-current={aqui ? 'page' : undefined}
      className={cn('inline-flex shrink-0 items-center justify-center rounded-md transition-colors', className)}
    >
      <CalendarClock className="h-[18px] w-[18px]" aria-hidden />
    </Link>
  );
}
