/**
 * O vídeo do produto por link (pedido da dona de 26/10/2026): em vez de enviar o arquivo, a dona cola o link do YouTube
 * ou do Vimeo. Guardamos só o provedor e o id (e o código do link privado do Vimeo), nunca o link como veio: a loja
 * monta sozinha o endereço do player, sempre nos domínios que respeitam a privacidade (youtube-nocookie.com e o Vimeo
 * com `dnt=1`), e só depois que o cliente toca no play.
 */
export type ProvedorDeVideo = 'youtube' | 'vimeo';

export interface VideoExterno {
  provedor: ProvedorDeVideo;
  /** YouTube: os 11 caracteres do vídeo. Vimeo: o número do vídeo. */
  id: string;
  /** Só no Vimeo: o código dos vídeos não listados (`vimeo.com/123/abc123`). */
  hash?: string;
}

export const MENSAGEM_LINK_DO_VIDEO = 'Link de vídeo não reconhecido. Use um link do YouTube ou do Vimeo.';

const ID_DO_YOUTUBE = /^[\w-]{11}$/;
const ID_DO_VIMEO = /^\d{1,12}$/;
const HASH_DO_VIMEO = /^[0-9a-f]{6,20}$/i;

/** O endereço como `URL` (aceita sem o https://, como a dona costuma colar), ou `null`. */
function comoUrl(texto: string): URL | null {
  const limpo = texto.trim();
  if (!limpo || /\s/.test(limpo) || limpo.length > 500) return null;
  try {
    const url = new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(limpo) ? limpo : `https://${limpo}`);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url : null;
  } catch {
    return null;
  }
}

const dominio = (url: URL) => url.hostname.toLowerCase().replace(/^(www\.|m\.|music\.)/, '');

/**
 * Lê o link que a dona colou: YouTube (youtube.com/watch?v=, youtu.be/, /shorts/, /embed/, /live/ e o
 * youtube-nocookie.com) ou Vimeo (vimeo.com/123, vimeo.com/123/hash, player.vimeo.com/video/123?h=hash e os links de
 * canal e de grupo). Qualquer outro endereço, `null`.
 */
export function lerLinkDoVideo(texto: string): VideoExterno | null {
  const url = comoUrl(texto);
  if (!url) return null;
  const host = dominio(url);
  const partes = url.pathname.split('/').filter(Boolean);
  if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    const id = partes[0] === 'watch' || partes.length === 0 ? url.searchParams.get('v') : ['shorts', 'embed', 'live', 'v'].includes(partes[0]) ? partes[1] : null;
    return id && ID_DO_YOUTUBE.test(id) ? { provedor: 'youtube', id } : null;
  }
  if (host === 'youtu.be') {
    const id = partes[0];
    return id && ID_DO_YOUTUBE.test(id) ? { provedor: 'youtube', id } : null;
  }
  if (host === 'vimeo.com' || host === 'player.vimeo.com') {
    // o número é a primeira parte só de números (vimeo.com/123, /channels/x/123, /groups/x/videos/123, /video/123)
    const i = partes.findIndex((p) => ID_DO_VIMEO.test(p));
    if (i < 0) return null;
    const hash = url.searchParams.get('h') ?? partes[i + 1];
    return { provedor: 'vimeo', id: partes[i], ...(hash && HASH_DO_VIMEO.test(hash) && { hash: hash.toLowerCase() }) };
  }
  return null;
}

/** O vídeo guardado é válido? (O servidor confere antes de gravar: só o provedor, o id e o código, no formato certo.) */
export function videoExternoValido(v: unknown): v is VideoExterno {
  if (!v || typeof v !== 'object') return false;
  const { provedor, id, hash, ...resto } = v as Record<string, unknown>;
  if (Object.keys(resto).length > 0 || typeof id !== 'string') return false;
  if (provedor === 'youtube') return ID_DO_YOUTUBE.test(id) && hash === undefined;
  if (provedor === 'vimeo') return ID_DO_VIMEO.test(id) && (hash === undefined || (typeof hash === 'string' && HASH_DO_VIMEO.test(hash)));
  return false;
}

/** O link para a dona ver no cadastro (o de sempre do provedor). */
export function linkDoVideoExterno(v: VideoExterno): string {
  if (v.provedor === 'youtube') return `https://www.youtube.com/watch?v=${v.id}`;
  return `https://vimeo.com/${v.id}${v.hash ? `/${v.hash}` : ''}`;
}

/** O endereço do player, já tocando (só se usa depois que o cliente toca no play). */
export function enderecoDoPlayer(v: VideoExterno): string {
  if (v.provedor === 'youtube') return `https://www.youtube-nocookie.com/embed/${v.id}?autoplay=1&rel=0&playsinline=1`;
  return `https://player.vimeo.com/video/${v.id}?autoplay=1&dnt=1${v.hash ? `&h=${v.hash}` : ''}`;
}

/** A imagem de capa do vídeo: a do YouTube (i.ytimg.com); o Vimeo não tem sem chamar a API dele, então nenhuma. */
export function capaDoVideoExterno(v: VideoExterno): string | undefined {
  return v.provedor === 'youtube' ? `https://i.ytimg.com/vi/${v.id}/hqdefault.jpg` : undefined;
}

export const nomeDoProvedor = (v: VideoExterno) => (v.provedor === 'youtube' ? 'YouTube' : 'Vimeo');
