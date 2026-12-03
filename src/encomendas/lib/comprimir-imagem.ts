// A redução da foto do banner da vitrine: a parte de `lib/comprimir-imagem.ts` da origem que faltava (a das fotos do
// produto está em telas/produtos/comprimir-imagem.ts).
import { lerComoDataUrl } from '@/encomendas/telas/embalagens/embalagens-regras';
import { QUALIDADE_DA_FOTO, type FotoPronta } from '@/encomendas/telas/produtos/comprimir-imagem';

/** A largura máxima das fotos do banner da vitrine (10/11/2026): a faixa é larga, então o limite é pela largura. */
export const LARGURA_MAXIMA_DA_FOTO_DO_BANNER = 2400;

/** O tamanho final (px) para caber em `maxima` de largura, mantendo a proporção, sem aumentar. */
export function medidasPelaLargura(largura: number, altura: number, maxima: number): { largura: number; altura: number } {
  const escala = Math.min(1, maxima / largura);
  return { largura: Math.max(1, Math.round(largura * escala)), altura: Math.max(1, Math.round(altura * escala)) };
}

/** A imagem desenhada na largura do banner, em WebP (ou JPEG, se o navegador não gerar WebP); `null` se não der. */
async function redesenhar(imagem: ImageBitmap): Promise<Blob | null> {
  const { largura, altura } = medidasPelaLargura(imagem.width, imagem.height, LARGURA_MAXIMA_DA_FOTO_DO_BANNER);
  const tela = document.createElement('canvas');
  tela.width = largura;
  tela.height = altura;
  const ctx = tela.getContext('2d');
  if (!ctx) return null;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(imagem, 0, 0, largura, altura);
  const gerar = (tipo: string) => new Promise<Blob | null>((resolver) => tela.toBlob(resolver, tipo, QUALIDADE_DA_FOTO));
  const webp = await gerar('image/webp');
  if (webp?.type === 'image/webp') return webp;
  // sem WebP (Safari antigo): JPEG, com fundo branco no lugar da transparência
  ctx.globalCompositeOperation = 'destination-over';
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, largura, altura);
  const jpeg = await gerar('image/jpeg');
  return jpeg?.type === 'image/jpeg' ? jpeg : null;
}

/**
 * Prepara a foto escolhida para o banner da vitrine (10/11/2026), como as dos produtos: reduz para no máximo
 * `LARGURA_MAXIMA_DA_FOTO_DO_BANNER` px de largura (WebP, qualidade 0,82), sem versão pequena. Fica com o arquivo
 * original quando ele já é menor que o reduzido, ou no navegador que não consegue desenhar a imagem. O limite de 1 MB
 * vale para o que vai ser enviado (quem confere é quem chama). Vídeo não passa por aqui.
 */
export async function prepararFotoDoBanner(arquivo: File): Promise<FotoPronta> {
  const original = async (): Promise<FotoPronta> => ({ tipo: arquivo.type, conteudo: await lerComoDataUrl(arquivo), tamanho: arquivo.size });
  if (typeof createImageBitmap !== 'function' || typeof document === 'undefined') return original();
  let imagem: ImageBitmap;
  try {
    imagem = await createImageBitmap(arquivo);
  } catch {
    return original();
  }
  try {
    const reduzida = await redesenhar(imagem);
    const usarOriginal = !reduzida || (reduzida.size >= arquivo.size && imagem.width <= LARGURA_MAXIMA_DA_FOTO_DO_BANNER);
    return usarOriginal ? await original() : { tipo: reduzida.type, conteudo: await lerComoDataUrl(reduzida), tamanho: reduzida.size };
  } catch {
    return original();
  } finally {
    imagem.close();
  }
}
