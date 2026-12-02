/**
 * Os anexos dos avisos da plataforma (pedido da dona de 11/11/2026): no "Novo aviso" e na janela "Compartilhar", a
 * administradora da plataforma junta fotos, vídeos, links e arquivos PDF. Os limites são os de sempre: a foto como a dos
 * produtos (1 MB depois de reduzida), o vídeo como o dos produtos (20 MB) e o PDF como o comprovante (2 MB, o limite que o
 * envio de arquivos já aceita), no máximo `MAXIMO_DE_ANEXOS` por aviso. O link só com http:// ou https://.
 *
 * Os arquivos sobem pelo envio de sempre (`/api/envios`, direto ao Storage) e ficam nos dados do Regra 3, um por chave
 * (`PREFIXO_DOS_ANEXOS` + id, no Storage como as fotos dos produtos); o aviso guarda só a lista (`AnexoDoAviso`). A loja
 * baixa cada arquivo por uma rota que confere que o aviso é para ela.
 */
import { TAMANHO_MAXIMO_DO_COMPROVANTE } from '@/encomendas/dominio/pedidos';
import { TAMANHO_MAXIMO_DA_IMAGEM, TAMANHO_MAXIMO_DO_VIDEO, TIPOS_DA_IMAGEM, TIPOS_DO_VIDEO } from '@/encomendas/dominio/produtos';

export const PREFIXO_DOS_ANEXOS = 'encomendas:aviso-anexo:';
export const MAXIMO_DE_ANEXOS = 5;
export const TAMANHO_MAXIMO_DA_FOTO_DO_AVISO = TAMANHO_MAXIMO_DA_IMAGEM;
export const TAMANHO_MAXIMO_DO_VIDEO_DO_AVISO = TAMANHO_MAXIMO_DO_VIDEO;
export const TAMANHO_MAXIMO_DO_ARQUIVO_DO_AVISO = TAMANHO_MAXIMO_DO_COMPROVANTE;
export const TIPOS_DO_ARQUIVO_DO_AVISO: readonly string[] = ['application/pdf'];
export const MAXIMO_DO_LINK = 500;
export const MAXIMO_DO_NOME_DO_ANEXO = 80;

export type TipoDoAnexo = 'foto' | 'video' | 'arquivo' | 'link';

/** Um anexo guardado no aviso. Foto, vídeo e arquivo: o tipo do arquivo e o tamanho; link: o endereço. */
export interface AnexoDoAviso {
  id: string;
  tipo: TipoDoAnexo;
  /** O nome do arquivo ou o texto do botão do link (opcional). */
  nome?: string;
  mime?: string;
  tamanho?: number;
  url?: string;
}

/** O anexo que a tela manda: o arquivo (a referência `envio:<id>`, ou a data URL antes de subir) ou o link. */
export interface AnexoPedido {
  tipo: TipoDoAnexo;
  arquivo?: string;
  nome?: string;
  url?: string;
}

const emMB = (bytes: number) => String(bytes / (1024 * 1024)).replace('.', ',');

/** TEXTOS PARA A DONA APROVAR (anexos dos avisos). */
export const MENSAGEM_MAXIMO_DE_ANEXOS = `Um aviso pode ter até ${MAXIMO_DE_ANEXOS} anexos.`;
export const MENSAGEM_TIPO_DO_ANEXO = 'Envie foto (JPG, PNG ou WebP), vídeo (MP4 ou WebM) ou arquivo PDF.';
export const MENSAGEM_TAMANHO_DA_FOTO_DO_AVISO = `Cada foto pode ter até ${emMB(TAMANHO_MAXIMO_DA_FOTO_DO_AVISO)} MB.`;
export const MENSAGEM_TAMANHO_DO_VIDEO_DO_AVISO = `Cada vídeo pode ter até ${emMB(TAMANHO_MAXIMO_DO_VIDEO_DO_AVISO)} MB.`;
export const MENSAGEM_TAMANHO_DO_ARQUIVO_DO_AVISO = `Cada arquivo PDF pode ter até ${emMB(TAMANHO_MAXIMO_DO_ARQUIVO_DO_AVISO)} MB.`;
export const MENSAGEM_LINK_INVALIDO = 'Confira o link: ele precisa começar com http:// ou https://.';
export const MENSAGEM_ANEXO_INVALIDO = 'Um dos anexos não foi aceito. Tire e anexe de novo.';
/** Os limites, para a tela mostrar antes de escolher. */
export const LIMITES_DOS_ANEXOS = `Até ${MAXIMO_DE_ANEXOS} anexos: fotos de até ${emMB(TAMANHO_MAXIMO_DA_FOTO_DO_AVISO)} MB (as grandes são reduzidas), vídeos de até ${emMB(TAMANHO_MAXIMO_DO_VIDEO_DO_AVISO)} MB, PDF de até ${emMB(TAMANHO_MAXIMO_DO_ARQUIVO_DO_AVISO)} MB e links.`;

/** O tipo do anexo pelo tipo do arquivo (ou `undefined`: não aceito). */
export function tipoDoAnexoPeloArquivo(mime: string): Exclude<TipoDoAnexo, 'link'> | undefined {
  if (TIPOS_DA_IMAGEM.includes(mime)) return 'foto';
  if (TIPOS_DO_VIDEO.includes(mime)) return 'video';
  if (TIPOS_DO_ARQUIVO_DO_AVISO.includes(mime)) return 'arquivo';
  return undefined;
}

/** O que impede este arquivo como anexo (o tipo precisa bater com o do anexo e caber no limite dele); vazio quando pode. */
export function recusaDoArquivoDoAnexo(tipo: TipoDoAnexo, mime: string, tamanho: number): string {
  if (tipo === 'link' || tipoDoAnexoPeloArquivo(mime) !== tipo) return MENSAGEM_TIPO_DO_ANEXO;
  if (tipo === 'foto' && tamanho > TAMANHO_MAXIMO_DA_FOTO_DO_AVISO) return MENSAGEM_TAMANHO_DA_FOTO_DO_AVISO;
  if (tipo === 'video' && tamanho > TAMANHO_MAXIMO_DO_VIDEO_DO_AVISO) return MENSAGEM_TAMANHO_DO_VIDEO_DO_AVISO;
  if (tipo === 'arquivo' && tamanho > TAMANHO_MAXIMO_DO_ARQUIVO_DO_AVISO) return MENSAGEM_TAMANHO_DO_ARQUIVO_DO_AVISO;
  return '';
}

/** O link conferido (só http:// e https://, com o endereço de um site), ou `undefined`. */
export function linkConferido(texto: unknown): string | undefined {
  if (typeof texto !== 'string') return undefined;
  const limpo = texto.trim();
  if (!limpo || limpo.length > MAXIMO_DO_LINK) return undefined;
  try {
    const url = new URL(limpo);
    if ((url.protocol !== 'http:' && url.protocol !== 'https:') || !url.hostname || url.username || url.password) return undefined;
    return url.href;
  } catch {
    return undefined;
  }
}

/** O nome do anexo sem os espaços das pontas e cortado no máximo (vazio sai). */
export const nomeDoAnexo = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v.trim().slice(0, MAXIMO_DO_NOME_DO_ANEXO) : undefined);

/** Os anexos guardados num aviso (o aviso antigo não tem: nenhum); o que não é um anexo conhecido fica de fora. */
export function anexosDoAviso(aviso: { anexos?: unknown }): AnexoDoAviso[] {
  if (!Array.isArray(aviso.anexos)) return [];
  return aviso.anexos.filter(
    (a): a is AnexoDoAviso =>
      !!a && typeof a === 'object' && typeof (a as AnexoDoAviso).id === 'string' && ['foto', 'video', 'arquivo', 'link'].includes((a as AnexoDoAviso).tipo) && ((a as AnexoDoAviso).tipo !== 'link' || !!linkConferido((a as AnexoDoAviso).url)),
  );
}

/** O texto do botão de um link: o nome escrito ou o site (sem "www."). */
export function rotuloDoLink(a: Pick<AnexoDoAviso, 'nome' | 'url'>): string {
  if (a.nome) return a.nome;
  try {
    return new URL(a.url ?? '').hostname.replace(/^www\./, '');
  } catch {
    return a.url ?? '';
  }
}
