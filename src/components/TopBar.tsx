import { useLocation } from 'react-router-dom';
import { useHeaderActions } from '@/contexts/HeaderActionsContext';

// Header superior (desktop): título da página à esquerda e os botões de ação
// da página à direita (ex.: "Novo evento"). A conta do usuário fica no rodapé
// da barra lateral. No mobile não há este header.
export default function TopBar() {
  const location = useLocation();
  const actions = useHeaderActions();

  const path = location.pathname;
  const pageTitle =
    path.startsWith('/eventos/novo') ? 'Novo Evento' :
    path.includes('/editar') ? 'Editar Evento' :
    path.startsWith('/eventos/') ? 'Evento' :
    path === '/eventos' ? 'Calendário' :
    path.startsWith('/proximas-acoes') ? 'Próximas Ações' :
    path.startsWith('/operacoes-acoes') ? 'Próximas Ações' :
    path.startsWith('/operacoes/nova') ? 'Nova Operação' :
    path.startsWith('/operacoes/') && path.includes('/editar') ? 'Editar Operação' :
    path.startsWith('/operacoes/') ? 'Operação' :
    path.startsWith('/operacoes') ? 'Operações' :
    path.startsWith('/editar-acoes-eventos') ? 'Editar ações de eventos' :
    path.startsWith('/crm') ? 'CRM' :
    path.startsWith('/nossas-solucoes') ? 'Nossas Soluções' :
    path.startsWith('/meus-dados') ? 'Meus Dados' :
    path.startsWith('/gerenciar-eventos') ? 'Editar ações de vendas' :
    path.startsWith('/configuracoes') ? 'Configurações' :
    path.startsWith('/admin') ? 'Configurações' :
    '';

  return (
    <header className="fixed right-0 top-0 z-30 hidden h-14 items-center border-b border-border bg-background/85 backdrop-blur lg:flex lg:left-[56px]">
      {/* Conteúdo limitado à mesma largura/alinhamento dos cards (max-w-7xl à
          esquerda), para o botão de ação não grudar no canto em telas largas. */}
      <div className="flex h-full w-full max-w-7xl items-center justify-between gap-3 px-4 md:px-8">
        <h1 className="truncate text-xl font-bold text-foreground">{pageTitle}</h1>
        <div className="flex items-center gap-2">{actions}</div>
      </div>
    </header>
  );
}
