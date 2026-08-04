// Casca do módulo CRM: título, seletor de buffet (admin), sub-abas e a sub-tela.
import { NavLink, Outlet } from 'react-router-dom';
import { KanbanSquare, Users, Truck, Handshake, Eye } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useCrm } from '@/hooks/use-crm-empresa';
import { CrmEscopoProvider, useEscopo } from '@/contexts/CrmEscopoContext';
import { CrmFiltrosProvider, useCrmFiltros } from '@/contexts/CrmFiltrosContext';
import BuffetPicker from '@/components/crm/BuffetPicker';

const ABAS = [
  { to: '/crm/funil',        label: 'Funil',        icon: KanbanSquare },
  { to: '/crm/clientes',     label: 'Clientes',     icon: Users },
  { to: '/crm/fornecedores', label: 'Fornecedores', icon: Truck },
  { to: '/crm/parceiros',    label: 'Parceiros',    icon: Handshake },
];

export default function CrmLayout() {
  return (
    <CrmEscopoProvider>
      <CrmFiltrosProvider>
        <Conteudo />
      </CrmFiltrosProvider>
    </CrmEscopoProvider>
  );
}

function Conteudo() {
  const { loading, error } = useCrm();
  const { ehMeu, verTodos, isAdmin, nomeEscopo, escopoPronto } = useEscopo();
  const filtros = useCrmFiltros();

  return (
    <div className="max-w-7xl animate-fade-in px-4 pb-4 md:px-8 md:pb-6">
      {/* Cabeçalho fixo: abas e filtros continuam à mão ao rolar a lista.
          `top-14` nos dois tamanhos — encosta embaixo do TopBar no desktop e
          embaixo da barra da marca no celular, ambas fixas com h-14. */}
      <div className="sticky top-14 z-20 -mx-4 border-b border-border bg-background/95 px-4 pt-3 backdrop-blur md:-mx-8 md:px-8 md:pt-5">
        {/* Aviso de leitura, seletor de buffet e os filtros da tela dividem a
            mesma linha no desktop. No celular os filtros caem para a linha
            de baixo (ordem `last`), sem duplicar os campos no DOM. */}
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <h1 className="shrink-0 text-xl font-bold text-foreground lg:hidden">CRM</h1>

          {filtros && (
            <div className="order-last w-full min-w-0 lg:order-none lg:w-auto lg:flex-1">
              {filtros}
            </div>
          )}

          {/* Nada de `shrink-0` neste grupo: em tela estreita ele precisa poder
              ceder e truncar, senão empurra o seletor para fora e a página
              passa a rolar de lado. */}
          <div className="ml-auto flex min-w-0 items-center gap-2">
            {isAdmin && !ehMeu && escopoPronto && (
              <span
                className="inline-flex min-w-0 items-center gap-1.5 rounded-lg border border-primary/30 bg-primary/5 px-2 py-1 text-[12.5px] text-foreground"
                title={
                  verTodos
                    ? 'Vendo todos os buffets. Escolha um buffet para cadastrar algo novo.'
                    : `Você está editando o CRM de ${nomeEscopo}`
                }
              >
                <Eye className="h-3.5 w-3.5 shrink-0 text-primary" />
                {/* Abaixo de `sm` sobra só o ícone: o nome do buffet já está
                    no seletor ao lado e a linha inteira precisa caber. */}
                <span className="hidden truncate sm:inline">
                  {verTodos
                    ? 'Todos os buffets · escolha um para cadastrar'
                    : `Editando o CRM de ${nomeEscopo}`}
                </span>
              </span>
            )}
            <BuffetPicker />
          </div>
        </div>

        {/* A linha de base é a borda do cabeçalho fixo; o `-mb-px` faz o traço
            da aba ativa cair em cima dela. A faixa que rola tem o eixo Y
            travado: com `overflow-x-auto` o CSS liga o Y junto, e aí esse
            mesmo 1px viraria uma barra de rolagem vertical. */}
        <nav className="no-scrollbar -mb-px flex gap-1 overflow-x-auto overflow-y-hidden">
          {ABAS.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                cn(
                  // No celular as abas dividem a largura e o ícone sai: com
                  // ícone as quatro não cabem em 390px e "Parceiros" ficava
                  // cortado na borda.
                  'flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap border-b-2 px-2 py-2 text-[12.5px] font-medium transition-colors',
                  'sm:flex-none sm:justify-start sm:px-3 sm:text-[13.5px]',
                  isActive
                    ? 'border-primary text-primary'
                    : 'border-transparent text-muted-foreground hover:text-foreground'
                )
              }
            >
              <Icon className="hidden h-4 w-4 shrink-0 sm:block" />
              {label}
            </NavLink>
          ))}
        </nav>
      </div>

      <div className="pt-4">
      {error ? (
        <p className="rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-[13px] text-destructive">
          Não foi possível abrir o CRM: {(error as Error).message}
        </p>
      ) : loading ? (
        <div className="flex min-h-[40vh] items-center justify-center">
          <div className="h-7 w-7 animate-spin rounded-full border-4 border-primary border-t-transparent" />
        </div>
      ) : (
        <Outlet />
      )}
      </div>
    </div>
  );
}
