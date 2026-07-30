import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

// Slot de ações do cabeçalho (TopBar): as páginas colocam aqui seus botões
// primários (ex.: "Novo evento"), que aparecem no header no desktop.
interface HeaderActionsContextType {
  actions: ReactNode;
  setActions: (node: ReactNode) => void;
}

const HeaderActionsContext = createContext<HeaderActionsContextType>({
  actions: null,
  setActions: () => {},
});

export function HeaderActionsProvider({ children }: { children: ReactNode }) {
  const [actions, setActions] = useState<ReactNode>(null);
  return (
    <HeaderActionsContext.Provider value={{ actions, setActions }}>
      {children}
    </HeaderActionsContext.Provider>
  );
}

// Lido pelo TopBar para renderizar as ações da página atual.
export function useHeaderActions() {
  return useContext(HeaderActionsContext).actions;
}

// Usado pelas páginas para definir seus botões no header.
// `deps` deve conter tudo que muda o botão (ex.: [isAdmin, showForm]).
export function useSetHeaderActions(node: ReactNode, deps: unknown[]) {
  const { setActions } = useContext(HeaderActionsContext);
  useEffect(() => {
    setActions(node);
    return () => setActions(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}
