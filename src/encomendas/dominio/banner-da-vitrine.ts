/**
 * O banner da vitrine (pedido da dona de 10/11/2026): a faixa larga no alto da loja, que antes era só a foto de capa.
 *
 *  - "Estático": uma mídia, foto OU vídeo; o vídeo toca sem som, em volta.
 *  - "Carrossel": até 3 mídias, cada uma foto ou vídeo. Na passagem "Automática" a foto fica 4 segundos (6 até 11/11/2026) e o vídeo passa
 *    quando termina (toca uma vez); na "Manual" quem passa é a pessoa, pelas setas dos lados (ou arrastando no celular),
 *    e o vídeo fica em volta.
 *
 * Foto até 1 MB (como a capa de antes, JPG, PNG ou WEBP); vídeo até 15 MB (MP4 ou WEBM), sempre sem som. Os arquivos
 * ficam como as mídias dos produtos (`PREFIXO_DAS_MIDIAS` + id, servidos por `/api/midia/:id`, com os trechos de
 * `Range` dos vídeos). A foto de capa de antes (a chave da capa) continua valendo: sem banner guardado, ela é o banner
 * estático; e ela pode ficar no banner novo pelo id `ID_DA_CAPA` (o arquivo continua onde está).
 */
// Regra+: no lugar do `enderecoDaApi` da origem (a loja da aba), o endereço completo da loja da entrada
import { enderecoDaMidia } from '@/encomendas/dados/midias';
import { lerDataUrl } from './cadastro-de-produto';
import { TIPOS_DA_IMAGEM, TIPOS_DO_VIDEO } from './produtos';

export type ModoDoBanner = 'estatico' | 'carrossel';
export type PassagemDoBanner = 'automatica' | 'manual';

/** Uma mídia guardada do banner: o id do arquivo e o tipo (foto ou vídeo). */
export interface MidiaDoBanner {
  id: string;
  tipo: string;
}

export interface BannerDaVitrine {
  modo: ModoDoBanner;
  passagem: PassagemDoBanner;
  midias: MidiaDoBanner[];
}

/** O que a tela manda gravar: cada mídia é uma guardada (`id`) ou um arquivo novo (`conteudo`, em dataURL). */
export interface NovoBanner {
  modo: ModoDoBanner;
  passagem: PassagemDoBanner;
  midias: ({ id: string } | { conteudo: string })[];
}

/** O id que, no banner, aponta para a foto de capa de antes (guardada na chave da capa). */
export const ID_DA_CAPA = 'capa';
export const MAXIMO_DE_MIDIAS_DO_BANNER = 3;
export const TAMANHO_MAXIMO_DA_FOTO_DO_BANNER = 1024 * 1024;
export const TAMANHO_MAXIMO_DO_VIDEO_DO_BANNER = 15 * 1024 * 1024;
/** Quanto tempo uma foto fica no carrossel automático. */
export const TEMPO_DA_FOTO_NO_CARROSSEL = 4000;
export const TIPOS_DA_MIDIA_DO_BANNER: readonly string[] = [...TIPOS_DA_IMAGEM, ...TIPOS_DO_VIDEO];

export const MENSAGEM_BANNER_INVALIDO = 'Escolha como o banner aparece.';
export const MENSAGEM_MAXIMO_DO_BANNER = 'O banner tem no máximo 3 mídias.';
export const MENSAGEM_ESTATICO_COM_UMA = 'No banner estático, use uma mídia só.';
export const MENSAGEM_TIPO_DA_MIDIA_DO_BANNER = 'Envie uma foto em JPG, PNG ou WEBP ou um vídeo em MP4 ou WEBM.';
export const MENSAGEM_TAMANHO_DA_FOTO_DO_BANNER = 'A foto pode ter no máximo 1 MB.';
export const MENSAGEM_TAMANHO_DO_VIDEO_DO_BANNER = 'O vídeo pode ter no máximo 15 MB.';
export const MENSAGEM_MIDIA_DO_BANNER_SUMIU = 'Uma das mídias do banner não foi encontrada. Escolha novamente.';

export const ehVideo = (tipo: string) => tipo.startsWith('video/');

/** Um arquivo escolhido serve para o banner? Foto até 1 MB, vídeo até 15 MB. Devolve a mensagem do que está errado. */
export function erroDaMidiaDoBanner(tipo: string, tamanho: number): string | undefined {
  if (!TIPOS_DA_MIDIA_DO_BANNER.includes(tipo)) return MENSAGEM_TIPO_DA_MIDIA_DO_BANNER;
  if (ehVideo(tipo)) return tamanho > TAMANHO_MAXIMO_DO_VIDEO_DO_BANNER ? MENSAGEM_TAMANHO_DO_VIDEO_DO_BANNER : undefined;
  if (tamanho > TAMANHO_MAXIMO_DA_FOTO_DO_BANNER) return MENSAGEM_TAMANHO_DA_FOTO_DO_BANNER;
}

/**
 * O que impede gravar este banner (vale na tela e no servidor): o modo e a passagem, no máximo 3 mídias (no estático,
 * uma), os arquivos novos pelas regras de foto e vídeo e as guardadas que existem de verdade (`guardadas`: os ids das
 * mídias do banner guardado e, se houver a foto de capa de antes, `ID_DA_CAPA`).
 */
export function errosDoBanner(banner: unknown, guardadas: readonly string[] = []): string[] {
  if (banner === undefined) return [];
  const b = banner as Partial<NovoBanner> | null;
  if (!b || typeof b !== 'object' || (b.modo !== 'estatico' && b.modo !== 'carrossel') || (b.passagem !== 'automatica' && b.passagem !== 'manual') || !Array.isArray(b.midias))
    return [MENSAGEM_BANNER_INVALIDO];
  const erros: string[] = [];
  const juntar = (erro: string | undefined) => erro && !erros.includes(erro) && erros.push(erro);
  if (b.midias.length > MAXIMO_DE_MIDIAS_DO_BANNER) juntar(MENSAGEM_MAXIMO_DO_BANNER);
  if (b.modo === 'estatico' && b.midias.length > 1) juntar(MENSAGEM_ESTATICO_COM_UMA);
  for (const m of b.midias as unknown[]) {
    const midia = m as { id?: unknown; conteudo?: unknown } | null;
    if (midia && typeof midia.conteudo === 'string') {
      const lido = lerDataUrl(midia.conteudo);
      juntar(lido ? erroDaMidiaDoBanner(lido.tipo, lido.tamanho) : MENSAGEM_TIPO_DA_MIDIA_DO_BANNER);
    } else if (!midia || typeof midia.id !== 'string' || !guardadas.includes(midia.id)) juntar(MENSAGEM_MIDIA_DO_BANNER_SUMIU);
  }
  return erros;
}

/** Só um banner guardado bem formado (o que vier estragado do armazenamento fica de fora). */
export function bannerValido(b: unknown): BannerDaVitrine | undefined {
  const banner = b as Partial<BannerDaVitrine> | null | undefined;
  if (!banner || (banner.modo !== 'estatico' && banner.modo !== 'carrossel') || !Array.isArray(banner.midias)) return undefined;
  const midias = banner.midias.filter((m): m is MidiaDoBanner => !!m && typeof m.id === 'string' && typeof m.tipo === 'string' && TIPOS_DA_MIDIA_DO_BANNER.includes(m.tipo));
  return { modo: banner.modo, passagem: banner.passagem === 'manual' ? 'manual' : 'automatica', midias: midias.slice(0, MAXIMO_DE_MIDIAS_DO_BANNER) };
}

/** Uma mídia pronta para a tela: o endereço do arquivo e se é vídeo. */
export interface MidiaNaTela {
  id: string;
  src: string;
  video: boolean;
}

/** De onde a tela busca o arquivo de uma mídia guardada do banner. */
export function enderecoDaMidiaDoBanner(m: MidiaDoBanner, capa?: { versao: string }): string {
  if (m.id === ID_DA_CAPA) return enderecoDaMidia(`/api/capa-do-buffet?v=${encodeURIComponent(capa?.versao ?? '')}`);
  return enderecoDaMidia(`/api/midia/${encodeURIComponent(m.id)}`);
}

/**
 * O banner como as telas mostram: o guardado ou, nos buffets de antes (sem banner), a foto de capa como banner estático.
 * Sem nada, nenhuma mídia (a vitrine mostra a faixa na cor de destaque, como antes).
 */
export function bannerNaTela(identidade: { banner?: BannerDaVitrine; capa?: { tipo: string; versao: string } } | undefined): { modo: ModoDoBanner; passagem: PassagemDoBanner; midias: MidiaNaTela[] } {
  const banner = identidade?.banner ?? { modo: 'estatico' as const, passagem: 'automatica' as const, midias: identidade?.capa ? [{ id: ID_DA_CAPA, tipo: identidade.capa.tipo }] : [] };
  const midias = banner.midias
    .filter((m) => m.id !== ID_DA_CAPA || identidade?.capa)
    .map((m) => ({ id: m.id, src: enderecoDaMidiaDoBanner(m, identidade?.capa), video: ehVideo(m.tipo) }));
  return { modo: banner.modo, passagem: banner.passagem, midias: banner.modo === 'estatico' ? midias.slice(0, 1) : midias };
}
