import { createContext, useContext, useEffect, useLayoutEffect, useState, type ReactNode } from 'react';

// Slot de ações do cabeçalho (TopBar): as páginas colocam aqui seus botões
// primários (ex.: "Novo evento"), que aparecem no header no desktop.
//
// Aqui mora também a LARGURA da tela. Toda tela fica encostada na esquerda e
// para em `max-w-7xl` (pedido do dono, 29/09/2026); a página que precisa da
// largura toda (hoje só o quadro do funil) avisa por `useSetTelaLarga`. Mora
// junto das ações porque quem mais precisa saber é o TopBar: o botão do
// cabeçalho acompanha a borda direita do conteúdo.
interface HeaderActionsContextType {
  actions: ReactNode;
  setActions: (node: ReactNode) => void;
  larga: boolean;
  setLarga: (larga: boolean) => void;
}

const HeaderActionsContext = createContext<HeaderActionsContextType>({
  actions: null,
  setActions: () => {},
  larga: false,
  setLarga: () => {},
});

export function HeaderActionsProvider({ children }: { children: ReactNode }) {
  const [actions, setActions] = useState<ReactNode>(null);
  const [larga, setLarga] = useState(false);
  return (
    <HeaderActionsContext.Provider value={{ actions, setActions, larga, setLarga }}>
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

/** A tela aberta pediu a largura toda? Lido pelo TopBar e pelas cascas. */
export function useTelaLarga() {
  return useContext(HeaderActionsContext).larga;
}

/**
 * A página pede a largura toda enquanto `larga` for verdade e devolve o limite
 * ao sair. `useLayoutEffect` de propósito: a troca acontece antes de a tela ser
 * pintada, então o cabeçalho e a barra de filtros não piscam no limite antigo.
 */
export function useSetTelaLarga(larga: boolean) {
  const { setLarga } = useContext(HeaderActionsContext);
  useLayoutEffect(() => {
    setLarga(larga);
    return () => setLarga(false);
  }, [larga, setLarga]);
}
