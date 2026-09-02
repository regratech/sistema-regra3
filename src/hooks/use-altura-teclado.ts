// Quanto da tela o teclado do celular está ocupando, em pixels.
//
// Serve para os menus suspensos: sem isso, quem posiciona a lista (Radix)
// acredita que a tela inteira está livre e coloca o menu embaixo do campo —
// exatamente onde o teclado acabou de subir. O menu "some".
//
// A conta é a diferença entre a janela (`innerHeight`) e a parte realmente
// visível (`visualViewport.height`). Ela funciona nos dois mundos:
//   • iPhone/Safari: a janela não muda de tamanho e a área visível encolhe —
//     a diferença é a altura do teclado.
//   • Android com `interactive-widget=resizes-content` (ver index.html): as
//     duas encolhem juntas, a diferença dá ~0, e quem já resolveu foi o
//     próprio navegador. Nada é contado duas vezes.
import { useEffect, useState } from 'react';

/** Abaixo disso é ruído (barra de endereço recolhendo, arredondamento). */
const MINIMO = 120;

export function useAlturaTeclado(): number {
  const [altura, setAltura] = useState(0);

  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;

    const medir = () => {
      const diferenca = window.innerHeight - vv.height - vv.offsetTop;
      setAltura(diferenca > MINIMO ? Math.round(diferenca) : 0);
    };

    medir();
    vv.addEventListener('resize', medir);
    vv.addEventListener('scroll', medir);
    return () => {
      vv.removeEventListener('resize', medir);
      vv.removeEventListener('scroll', medir);
    };
  }, []);

  return altura;
}
