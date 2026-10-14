// A rolagem de uma área que se esconde e volta (display none).
//
// No celular a caixa de entrada é uma tela de cada vez: a lista, a conversa e
// o contato. A tela escondida com display none perde a rolagem no Chrome e no
// Safari, e voltar para ela caía no topo. O gancho guarda onde a pessoa estava
// enquanto a área está à mostra e devolve quando ela reaparece. Com
// `seguirFim`, quem estava no fim volta no fim (pode ter chegado mensagem
// nesse meio-tempo); o resto volta no mesmo ponto.
import { useCallback, useLayoutEffect, useRef, type RefObject } from 'react';

/** Até esta distância do fim a pessoa "está no fim". */
const PERTO_DO_FIM_PX = 80;

export function useRolagemGuardada<T extends HTMLElement>(
  ref: RefObject<T | null>,
  aVista: boolean,
  seguirFim = false,
) {
  const posicao = useRef(0);
  const noFim = useRef(seguirFim);

  // Para o onScroll da área.
  const aoRolar = useCallback(() => {
    const el = ref.current;
    // Escondida, a área não tem altura: não é a pessoa rolando.
    if (!el || el.clientHeight === 0) return;
    posicao.current = el.scrollTop;
    noFim.current = seguirFim && el.scrollHeight - el.scrollTop - el.clientHeight < PERTO_DO_FIM_PX;
  }, [ref, seguirFim]);

  // Antes de pintar: a área não aparece no topo para depois pular.
  useLayoutEffect(() => {
    if (!aVista) return;
    const el = ref.current;
    if (!el) return;
    const destino = noFim.current ? el.scrollHeight : posicao.current;
    if (el.scrollTop !== destino) el.scrollTop = destino;
  }, [aVista, ref]);

  return aoRolar;
}
