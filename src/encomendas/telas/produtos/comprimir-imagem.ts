import { LADO_DA_MINIATURA, LADO_MAXIMO_DA_FOTO } from '@/encomendas/dominio/produtos';
import { lerComoDataUrl } from '../embalagens/embalagens-regras';

// A redução das fotos do produto antes de enviar: a de `lib/comprimir-imagem.ts` da origem (só a das fotos do produto;
// a do banner da vitrine fica para a tela que a usar).

/** A qualidade das fotos reduzidas (WebP ou, no navegador que não gera WebP, JPEG). */
export const QUALIDADE_DA_FOTO = 0.82;

/** A foto pronta para enviar: a grande (até `LADO_MAXIMO_DA_FOTO` px) e, quando deu, a pequena da lista da loja. */
export interface FotoPronta {
  tipo: string;
  conteudo: string;
  tamanho: number;
  miniatura?: string;
}

/** O tamanho final (px) para caber em `lado` no lado maior, sem aumentar. */
export function medidasReduzidas(largura: number, altura: number, lado: number): { largura: number; altura: number } {
  const escala = Math.min(1, lado / Math.max(largura, altura));
  return { largura: Math.max(1, Math.round(largura * escala)), altura: Math.max(1, Math.round(altura * escala)) };
}

/** A imagem desenhada no tamanho pedido, em WebP (ou JPEG, se o navegador não gerar WebP); `null` se não der. */
async function redesenhar(imagem: ImageBitmap, lado: number): Promise<Blob | null> {
  const { largura, altura } = medidasReduzidas(imagem.width, imagem.height, lado);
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
 * Prepara a foto escolhida no cadastro do produto (26/10/2026): reduz para no máximo `LADO_MAXIMO_DA_FOTO` px no lado
 * maior (WebP, qualidade 0,82) e faz a versão pequena da lista da loja. Fica com o arquivo original quando ele já é
 * menor que o reduzido, e sem versão pequena (só a grande, como antes) no navegador que não consegue desenhar a imagem.
 * O limite de 1 MB vale para o que vai ser enviado (quem confere é quem chama).
 */
export async function prepararFoto(arquivo: File): Promise<FotoPronta> {
  const original = async (): Promise<FotoPronta> => ({ tipo: arquivo.type, conteudo: await lerComoDataUrl(arquivo), tamanho: arquivo.size });
  if (typeof createImageBitmap !== 'function' || typeof document === 'undefined') return original();
  let imagem: ImageBitmap;
  try {
    imagem = await createImageBitmap(arquivo);
  } catch {
    return original();
  }
  try {
    const grande = await redesenhar(imagem, LADO_MAXIMO_DA_FOTO);
    const pequena = Math.max(imagem.width, imagem.height) > LADO_DA_MINIATURA ? await redesenhar(imagem, LADO_DA_MINIATURA) : null;
    const usarOriginal = !grande || (grande.size >= arquivo.size && Math.max(imagem.width, imagem.height) <= LADO_MAXIMO_DA_FOTO);
    const foto: FotoPronta = usarOriginal ? await original() : { tipo: grande.type, conteudo: await lerComoDataUrl(grande), tamanho: grande.size };
    return pequena ? { ...foto, miniatura: await lerComoDataUrl(pequena) } : foto;
  } catch {
    return original();
  } finally {
    imagem.close();
  }
}
