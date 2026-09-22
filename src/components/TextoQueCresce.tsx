// Texto de uma linha só que QUEBRA e cresce em altura, em vez de sumir cortado.
//
// Nasceu no "O que fazer" da aba Ações padrão: com as colunas do pacote na
// mesma tabela (Função, Quando), a coluna do texto ficou estreita e o <input>
// cortava a frase no meio. Aqui a frase inteira aparece, em quantas linhas
// precisar, e a tabela cabe na tela sem rolagem para o lado.
//
// Continua sendo UMA linha de dado: Enter confirma (sai do campo) e quebra de
// linha colada vira espaço. Grava ao sair do campo, como o input de antes.
import { useCallback, useLayoutEffect, useRef } from 'react';

export default function TextoQueCresce({
  valor, maxLength, onSalvar, className = '', title,
}: {
  valor: string;
  maxLength?: number;
  onSalvar: (valor: string) => void;
  className?: string;
  title?: string;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);

  const ajustar = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, []);

  // A altura depende da LARGURA: a coluna muda quando a janela muda, e a frase
  // que cabia em uma linha passa a precisar de duas. Só a largura interessa;
  // reagir à altura faria o ajuste disparar o próprio observador.
  useLayoutEffect(() => {
    ajustar();
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    let largura = el.clientWidth;
    const obs = new ResizeObserver(() => {
      if (el.clientWidth === largura) return;
      largura = el.clientWidth;
      ajustar();
    });
    obs.observe(el);
    return () => obs.disconnect();
  }, [ajustar]);

  return (
    <textarea
      ref={ref}
      rows={1}
      defaultValue={valor}
      maxLength={maxLength}
      title={title}
      onInput={ajustar}
      onKeyDown={(e) => {
        if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); }
      }}
      onBlur={(e) => {
        const v = e.target.value.replace(/\s*\n\s*/g, ' ').trim();
        if (v && v !== valor) onSalvar(v);
      }}
      className={`block resize-none overflow-hidden ${className}`}
    />
  );
}
