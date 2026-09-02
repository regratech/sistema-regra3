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
    raiz.style.colorScheme = 'dark';
    // O fundo da raiz acompanha: há versões do Chrome que tiram a cor da
    // barra de navegação dele (e o overscroll fica no tom da tela).
    raiz.style.background = COR_ESCURA;

    // Num F5 direto no /login o index.html já criou esta meta durante o
    // parse (a cor precisa existir ANTES de o React montar) — reusa.
    let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (!meta) {
      meta = document.createElement('meta');
      meta.name = 'theme-color';
      document.head.appendChild(meta);
    }
    meta.setAttribute('content', COR_ESCURA);

    // A saída é sempre para o CLARO — o único contexto escuro do app é este.
    // "Restaurar o valor anterior" devolveria o escuro do próprio index.html
    // e as telas claras herdariam a barra preta.
    return () => {
      raiz.style.colorScheme = '';
      raiz.style.background = '';
      meta.remove();
    };
  }, []);
}
