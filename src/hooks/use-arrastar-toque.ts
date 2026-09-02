import { useCallback, useEffect, useRef } from 'react';

/**
 * Arrastar cartão de kanban COM O DEDO.
 *
 * O drag and drop nativo do HTML (`draggable` + `dragstart`/`drop`) só existe
 * para mouse — no celular ele simplesmente não dispara. Este hook cobre o
 * toque: segurar o cartão por um instante começa o arrasto, um "fantasma"
 * acompanha o dedo e soltar em cima de outra coluna dispara a mudança.
 *
 * Como usar:
 *
 * ```tsx
 * const arrasto = useArrastarToque((id, coluna) => mudarStatus(id, coluna));
 * <div data-faixa-kanban>                     // a faixa que rola de lado
 *   <div data-coluna="Pendente">              // cada coluna
 *     <div {...arrasto.props(acao.id)} />     // cada cartão
 * ```
 *
 * O mouse continua no caminho nativo: aqui só entram eventos de toque.
 */

/** Tempo segurando o cartão antes de virar arrasto — abaixo disso é rolagem. */
const ATRASO_MS = 200;
/** Movimento tolerado durante a espera: passou disso, o gesto era rolar. */
const TOLERANCIA_PX = 12;
/** Faixa perto da borda em que a lista começa a andar sozinha. */
const BORDA_AUTOSCROLL = 48;
const PASSO_AUTOSCROLL = 14;

type AoSoltar = (id: string, coluna: string) => void;

export function useArrastarToque(aoSoltar: AoSoltar, ativo = true) {
  const ref = useRef({
    id: null as string | null,
    origem: null as HTMLElement | null,
    fantasma: null as HTMLElement | null,
    alvo: null as HTMLElement | null,
    faixa: null as HTMLElement | null,
    timer: 0,
    quadro: 0,
    x0: 0,
    y0: 0,
    x: 0,
    y: 0,
    arrastando: false,
    // Instante em que o arrasto terminou: serve para o cartão ignorar o
    // clique que o navegador dispara logo depois de soltar.
    fimEm: 0,
  });

  // Enquanto arrasta, a página não pode rolar junto. `touchmove` precisa ser
  // não-passivo para que `preventDefault` valha.
  const travarRolagem = useCallback((e: TouchEvent) => e.preventDefault(), []);

  const limpar = useCallback(() => {
    const e = ref.current;
    if (e.timer) { window.clearTimeout(e.timer); e.timer = 0; }
    if (e.quadro) { cancelAnimationFrame(e.quadro); e.quadro = 0; }
    if (e.fantasma) { e.fantasma.remove(); e.fantasma = null; }
    if (e.origem) { e.origem.style.opacity = ''; e.origem = null; }
    if (e.alvo) { e.alvo.classList.remove('coluna-alvo'); e.alvo = null; }
    document.removeEventListener('touchmove', travarRolagem);
    document.body.style.removeProperty('user-select');
    e.id = null;
    e.faixa = null;
    e.arrastando = false;
  }, [travarRolagem]);

  // Faixa anda sozinha quando o dedo encosta na borda — sem isso não dá para
  // levar um cartão até uma coluna que está fora da tela.
  const rolarSePreciso = useCallback(() => {
    const e = ref.current;
    if (!e.arrastando || !e.faixa) return;
    const r = e.faixa.getBoundingClientRect();
    if (e.x < r.left + BORDA_AUTOSCROLL) e.faixa.scrollLeft -= PASSO_AUTOSCROLL;
    else if (e.x > r.right - BORDA_AUTOSCROLL) e.faixa.scrollLeft += PASSO_AUTOSCROLL;
    e.quadro = requestAnimationFrame(rolarSePreciso);
  }, []);

  const comecar = useCallback(() => {
    const e = ref.current;
    if (!e.origem) return;
    e.arrastando = true;

    const r = e.origem.getBoundingClientRect();
    const clone = e.origem.cloneNode(true) as HTMLElement;
    clone.style.position = 'fixed';
    clone.style.left = `${r.left}px`;
    clone.style.top = `${r.top}px`;
    clone.style.width = `${r.width}px`;
    clone.style.height = `${r.height}px`;
    clone.style.margin = '0';
    clone.style.pointerEvents = 'none';
    clone.style.zIndex = '60';
    clone.style.opacity = '0.96';
    clone.style.transform = 'scale(1.04)';
    clone.style.boxShadow = '0 14px 28px rgba(0,0,0,.22)';
    document.body.appendChild(clone);

    e.fantasma = clone;
    e.origem.style.opacity = '0.3';
    e.faixa = e.origem.closest<HTMLElement>('[data-faixa-kanban]');

    document.addEventListener('touchmove', travarRolagem, { passive: false });
    document.body.style.setProperty('user-select', 'none');
    if ('vibrate' in navigator) navigator.vibrate?.(12);
    e.quadro = requestAnimationFrame(rolarSePreciso);
  }, [rolarSePreciso, travarRolagem]);

  const aoMover = useCallback((ev: PointerEvent) => {
    const e = ref.current;
    if (!e.id) return;
    e.x = ev.clientX;
    e.y = ev.clientY;

    // Ainda na contagem: se o dedo andou, o gesto era rolar a tela.
    if (!e.arrastando) {
      if (Math.abs(ev.clientX - e.x0) > TOLERANCIA_PX || Math.abs(ev.clientY - e.y0) > TOLERANCIA_PX) limpar();
      return;
    }

    if (e.fantasma) {
      e.fantasma.style.transform = `translate(${ev.clientX - e.x0}px, ${ev.clientY - e.y0}px) scale(1.04)`;
    }

    // O fantasma não recebe ponteiro, então isto acha a coluna de baixo.
    const sob = document.elementFromPoint(ev.clientX, ev.clientY);
    const coluna = sob?.closest<HTMLElement>('[data-coluna]') ?? null;
    if (coluna !== e.alvo) {
      e.alvo?.classList.remove('coluna-alvo');
      coluna?.classList.add('coluna-alvo');
      e.alvo = coluna;
    }
  }, [limpar]);

  const aoSoltarPonteiro = useCallback(() => {
    const e = ref.current;
    const { id, alvo, arrastando } = e;
    const coluna = alvo?.dataset.coluna;
    if (arrastando) e.fimEm = Date.now();
    limpar();
    if (arrastando && id && coluna) aoSoltar(id, coluna);
  }, [aoSoltar, limpar]);

  useEffect(() => {
    document.addEventListener('pointermove', aoMover);
    document.addEventListener('pointerup', aoSoltarPonteiro);
    document.addEventListener('pointercancel', limpar);
    return () => {
      document.removeEventListener('pointermove', aoMover);
      document.removeEventListener('pointerup', aoSoltarPonteiro);
      document.removeEventListener('pointercancel', limpar);
      limpar();
    };
  }, [aoMover, aoSoltarPonteiro, limpar]);

  const props = useCallback((id: string) => ({
    'data-cartao-kanban': '',
    onPointerDown: (ev: React.PointerEvent<HTMLElement>) => {
      // Mouse segue pelo caminho nativo (draggable/onDragStart).
      if (!ativo || ev.pointerType === 'mouse') return;
      const e = ref.current;
      limpar();
      e.id = id;
      e.origem = ev.currentTarget as HTMLElement;
      e.x0 = e.x = ev.clientX;
      e.y0 = e.y = ev.clientY;
      e.timer = window.setTimeout(comecar, ATRASO_MS);
    },
  }), [ativo, comecar, limpar]);

  /** Houve arrasto agora há pouco? O cartão usa para não abrir ao soltar. */
  const acabouDeArrastar = useCallback(() => Date.now() - ref.current.fimEm < 400, []);

  return { props, acabouDeArrastar };
}
