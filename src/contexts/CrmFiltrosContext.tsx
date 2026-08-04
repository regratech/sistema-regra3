// Slot de filtros do CRM.
//
// Cada sub-tela (Clientes, Fornecedores, Funil…) manda para cá a sua barra de
// busca/filtro e o botão de ação, e quem desenha é o cabeçalho fixo do módulo.
// Assim os filtros ficam sempre à mão ao rolar a lista, e some a linha de
// toolbar que cada tela gastava dentro do conteúdo.
//
// Mesmo desenho do HeaderActionsContext, que já faz isso com os botões do topo.
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

interface CrmFiltrosContextType {
  filtros: ReactNode;
  setFiltros: (node: ReactNode) => void;
}

const CrmFiltrosContext = createContext<CrmFiltrosContextType>({
  filtros: null,
  setFiltros: () => {},
});

export function CrmFiltrosProvider({ children }: { children: ReactNode }) {
  const [filtros, setFiltros] = useState<ReactNode>(null);
  return (
    <CrmFiltrosContext.Provider value={{ filtros, setFiltros }}>
      {children}
    </CrmFiltrosContext.Provider>
  );
}

/** Lido pelo cabeçalho do CRM. */
export function useCrmFiltros() {
  return useContext(CrmFiltrosContext).filtros;
}

/**
 * Usado pelas sub-telas. `deps` precisa conter tudo que muda os controles
 * (valores dos campos, permissão de edição), senão o cabeçalho congela.
 */
export function useSetCrmFiltros(node: ReactNode, deps: unknown[]) {
  const { setFiltros } = useContext(CrmFiltrosContext);
  useEffect(() => {
    setFiltros(node);
    return () => setFiltros(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}
