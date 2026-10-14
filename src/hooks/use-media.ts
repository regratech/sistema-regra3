// A janela atende a esta media query agora? Acompanha a mudança de tamanho
// (girar o tablet, arrastar a janela) sem esperar outro desenho.
import { useSyncExternalStore } from 'react';

export function useMedia(consulta: string): boolean {
  return useSyncExternalStore(
    (aviso) => {
      if (typeof window === 'undefined' || !window.matchMedia) return () => {};
      const mq = window.matchMedia(consulta);
      mq.addEventListener?.('change', aviso);
      return () => mq.removeEventListener?.('change', aviso);
    },
    () => (typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia(consulta).matches),
    () => false,
  );
}
