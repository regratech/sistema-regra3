import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useState, type ReactNode } from 'react';

// Slot de ações do cabeçalho (TopBar): as páginas colocam aqui seus botões
// primários (ex.: "Novo evento"), que aparecem no header no desktop.
//
// Aqui mora também a LARGURA da tela. Toda tela fica encostada na esquerda e
// para em `max-w-7xl` (pedido do dono, 29/09/2026); a página que precisa da
// largura toda (hoje só o quadro do funil) avisa por `useSetTelaLarga`. Mora
// junto das ações porque quem mais precisa saber é o TopBar: o botão do
// cabeçalho acompanha a borda direita do conteúdo.
//
// Três contextos de propósito: os setters (estáveis) ficam num só, que NÃO muda de valor; `actions` e `larga` ficam
// cada um no seu. Assim, quem só define as ações (useSetHeaderActions, useSetTelaLarga) não re-renderiza quando elas
// mudam, e uma tela que define as ações e também pede a largura não entra em laço.
interface Setters {
  setActions: (node: ReactNode) => void;
  setLarga: (larga: boolean) => void;
}

const SettersContext = createContext<Setters>({ setActions: () => {}, setLarga: () => {} });
const ActionsContext = createContext<ReactNode>(null);
const LargaContext = createContext(false);

export function HeaderActionsProvider({ children }: { children: ReactNode }) {
  const [actions, setActions] = useState<ReactNode>(null);
  const [larga, setLarga] = useState(false);
  const setters = useMemo<Setters>(() => ({ setActions, setLarga }), []);
  return (
    <SettersContext.Provider value={setters}>
      <ActionsContext.Provider value={actions}>
        <LargaContext.Provider value={larga}>{children}</LargaContext.Provider>
      </ActionsContext.Provider>
    </SettersContext.Provider>
  );
}

// Lido pelo TopBar para renderizar as ações da página atual.
export function useHeaderActions() {
  return useContext(ActionsContext);
}

// Usado pelas páginas para definir seus botões no header.
// `deps` deve conter tudo que muda o botão (ex.: [isAdmin, showForm]).
export function useSetHeaderActions(node: ReactNode, deps: unknown[]) {
  const { setActions } = useContext(SettersContext);
  useEffect(() => {
    setActions(node);
    return () => setActions(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}

/** A tela aberta pediu a largura toda? Lido pelo TopBar e pelas cascas. */
export function useTelaLarga() {
  return useContext(LargaContext);
}

/**
 * A página pede a largura toda enquanto `larga` for verdade e devolve o limite
 * ao sair. `useLayoutEffect` de propósito: a troca acontece antes de a tela ser
 * pintada, então o cabeçalho e a barra de filtros não piscam no limite antigo.
 */
export function useSetTelaLarga(larga: boolean) {
  const { setLarga } = useContext(SettersContext);
  useLayoutEffect(() => {
    setLarga(larga);
    return () => setLarga(false);
  }, [larga, setLarga]);
}
