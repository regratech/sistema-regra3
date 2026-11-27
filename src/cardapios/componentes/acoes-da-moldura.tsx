// MUDANÇA NO REGRA+: o cabeçalho do app tem um lugar só para as ações (useSetHeaderActions) e, nos Cardápios, o
// seletor de buffet do admin e o botão da tela dividem esse lugar. A moldura (LayoutDosCardapios) é dona do lugar e
// junta o seletor com a ação que a tela pede; a tela entrega a dela por este contexto (ver `Cabecalho`).
import { createContext, useContext, useEffect, type ReactNode } from 'react';

type Definir = (acao: ReactNode) => void;

export const AcoesDaMoldura = createContext<Definir | null>(null);

/** A ação da tela vai para a moldura; sai quando a tela sai. */
export function useAcaoNaMoldura(acao: ReactNode) {
  const definir = useContext(AcoesDaMoldura);
  useEffect(() => {
    definir?.(acao);
    return () => definir?.(null);
  }, [definir, acao]);
}
