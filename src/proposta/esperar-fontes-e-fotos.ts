/**
 * Trazido do gerador de cardápios em 16/10/2026 (src/features/proposta/impressao.tsx), sem mudanças.
 *
 * Espera as fontes da página e as fotos (as de <img> e as de <image> dos SVG); uma foto que não carrega espera até 10 s.
 * A impressão só abre depois disso: sem esperar, o PDF sai com a letra do sistema e os espaços de foto vazios.
 */
export async function esperarFontesEFotos(): Promise<void> {
  await document.fonts?.ready;
  const enderecos = new Set<string>();
  document.querySelectorAll('img').forEach((imagem) => enderecos.add(imagem.currentSrc || imagem.src));
  document.querySelectorAll('image').forEach((imagem) => {
    const endereco = imagem.getAttribute('href');
    if (endereco) enderecos.add(endereco);
  });
  await Promise.all(
    [...enderecos].map(
      (endereco) =>
        new Promise<void>((pronto) => {
          const imagem = new Image();
          imagem.onload = () => pronto();
          imagem.onerror = () => pronto();
          setTimeout(pronto, 10_000);
          imagem.src = endereco;
        }),
    ),
  );
  await document.fonts?.ready;
}
