// As BARRAS do celular — a de navegação embaixo (gestos/botões do Android) e a
// de endereço — são pintadas pelo NAVEGADOR conforme o que a página declara.
// O app declara tema claro (color-scheme: light na raiz), então numa tela
// escura como o login a barra de baixo ficava BRANCA, um retângulo aceso
// embaixo de uma tela preta.
//
// Este hook declara "esta tela é escura" enquanto o componente está montado:
// color-scheme: dark na raiz (é o que o Chrome do Android usa para escolher a
// cor da barra de navegação) e um theme-color escuro (a barra de endereço em
// celular claro acompanha). Ao desmontar, desfaz — o resto do app é claro.
import { useEffect } from 'react';

/** O fundo das telas de entrada (--preto do login). */
const COR_ESCURA = '#0c0c0c';

export function useBarrasEscuras() {
  useEffect(() => {
    const raiz = document.documentElement;
    const escopoAnterior = raiz.style.colorScheme;
    raiz.style.colorScheme = 'dark';

    let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    const criada = !meta;
    if (!meta) {
      meta = document.createElement('meta');
      meta.name = 'theme-color';
      document.head.appendChild(meta);
    }
    const corAnterior = meta.getAttribute('content');
    meta.setAttribute('content', COR_ESCURA);

    return () => {
      raiz.style.colorScheme = escopoAnterior;
      if (criada) meta.remove();
      else if (corAnterior) meta.setAttribute('content', corAnterior);
    };
  }, []);
}
