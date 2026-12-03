import { LADO_MAXIMO_DO_LOGO, limitesDoConteudo, medidasDoLogoAparado } from './aparar-logo';
import { TAMANHO_MAXIMO_DO_LOGO } from '@/encomendas/dominio/identidade-visual';
import { lerComoDataUrl } from '@/encomendas/telas/embalagens/embalagens-regras';

/** A qualidade do JPEG regravado (o PNG e o WEBP sem perda de transparência). */
const QUALIDADE_DO_LOGO = 0.92;

export interface LogoPronto {
  tipo: string;
  conteudo: string;
  tamanho: number;
}

const gerar = (tela: HTMLCanvasElement, tipo: string) => new Promise<Blob | null>((resolver) => tela.toBlob(resolver, tipo, QUALIDADE_DO_LOGO));

/**
 * Prepara o logo escolhido (pedido da dona de 10/11/2026): tira as margens vazias em volta (`limitesDoConteudo`: o
 * transparente, ou o branco de um fundo branco, sem cortar o desenho) e deixa o lado maior em até 1200 px, no mesmo
 * tipo do arquivo (o PNG e o WEBP continuam com a transparência). Sem nada a cortar nem a reduzir, ou no navegador que
 * não desenha a imagem, fica o arquivo original. O limite de 500 KB vale para o que vai ser enviado (quem confere é quem
 * chama); se o regravado passar do limite que o original cumpria, vale o original.
 */
export async function prepararLogo(arquivo: File): Promise<LogoPronto> {
  const original = async (): Promise<LogoPronto> => ({ tipo: arquivo.type, conteudo: await lerComoDataUrl(arquivo), tamanho: arquivo.size });
  if (typeof createImageBitmap !== 'function' || typeof document === 'undefined') return original();
  let imagem: ImageBitmap;
  try {
    imagem = await createImageBitmap(arquivo);
  } catch {
    return original();
  }
  try {
    // a margem é procurada numa cópia de até 1200 px (rápido também num arquivo enorme); o recorte sai do original
    const analise = medidasDoLogoAparado(imagem.width, imagem.height);
    const escala = analise.largura / imagem.width;
    const tela = document.createElement('canvas');
    tela.width = analise.largura;
    tela.height = analise.altura;
    const ctx = tela.getContext('2d', { willReadFrequently: true });
    if (!ctx) return original();
    ctx.drawImage(imagem, 0, 0, analise.largura, analise.altura);
    const limites = limitesDoConteudo(ctx.getImageData(0, 0, analise.largura, analise.altura).data, analise.largura, analise.altura);
    if (!limites && Math.max(imagem.width, imagem.height) <= LADO_MAXIMO_DO_LOGO) return original();
    const sx = limites ? Math.max(0, Math.floor(limites.x / escala)) : 0;
    const sy = limites ? Math.max(0, Math.floor(limites.y / escala)) : 0;
    const sl = limites ? Math.min(imagem.width - sx, Math.ceil(limites.largura / escala)) : imagem.width;
    const sa = limites ? Math.min(imagem.height - sy, Math.ceil(limites.altura / escala)) : imagem.height;
    const final = medidasDoLogoAparado(sl, sa);
    tela.width = final.largura;
    tela.height = final.altura;
    const desenho = tela.getContext('2d')!;
    desenho.imageSmoothingQuality = 'high';
    desenho.clearRect(0, 0, final.largura, final.altura);
    desenho.drawImage(imagem, sx, sy, sl, sa, 0, 0, final.largura, final.altura);
    const blob = await gerar(tela, arquivo.type);
    // o navegador não gerou o mesmo tipo, ou o regravado passou do limite que o original cumpria: fica o original
    if (!blob || blob.type !== arquivo.type || (blob.size > TAMANHO_MAXIMO_DO_LOGO && arquivo.size <= TAMANHO_MAXIMO_DO_LOGO)) return original();
    return { tipo: blob.type, conteudo: await lerComoDataUrl(blob), tamanho: blob.size };
  } catch {
    return original();
  } finally {
    imagem.close();
  }
}
