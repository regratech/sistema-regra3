import type { DadosProposta } from '@/cardapios/nucleo/proposta/dados';

/**
 * Fotos do próprio modelo (pedido de 30/09/2026): cada modelo guarda as fotos do arquivo original da Regra 3, ligadas
 * à página ou seção em que aparecem (Modelo → Página/Seção → Imagem). Elas aparecem sozinhas enquanto a pessoa não
 * envia a dela, e todas ficam guardadas no modelo mesmo quando um cardápio não usa todas as páginas: a página que
 * entrar depois recebe a foto que é dela.
 */

/** Uma foto do modelo para uma página de cardápio ou um adicional. */
export interface FotoDeSecao {
  /** Nome da página no arquivo original ("Sobremesa"). */
  pagina: string;
  /** Palavras que ligam um título a esta foto ("sobremesa", "doce"), sem acento e em minúsculas. */
  palavras: readonly string[];
  /** Endereço da imagem. */
  foto: string;
}

export interface FotosDoModelo {
  /** Espaço de foto do modelo (o id do manifesto) → imagem. */
  espacos: Readonly<Record<string, string>>;
  /** Fotos das páginas de cardápio, na ordem do arquivo original. */
  cardapio: readonly FotoDeSecao[];
  /** Fotos dos adicionais, na ordem do arquivo original. */
  adicionais: readonly FotoDeSecao[];
}

/** Minúsculas e sem acento, para comparar títulos. */
export const simples = (texto: string): string =>
  texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();

/** O título tem uma das palavras ("sobremesa", "doce"…), sem acento e em minúsculas. */
export const temPalavra = (titulo: string, palavras: readonly string[]): boolean => {
  const nome = simples(titulo);
  return palavras.some((palavra) => nome.includes(palavra));
};

/** A foto do modelo cujo nome bate com o título; null quando nenhuma bate. */
export const fotoPeloNome = (titulo: string, fotos: readonly FotoDeSecao[]): string | null =>
  fotos.find((foto) => temPalavra(titulo, foto.palavras))?.foto ?? null;

/**
 * A foto de cada título, na ordem dos títulos: primeiro pelo nome (o título que tem uma das palavras da foto); os
 * outros títulos recebem, em ordem, as fotos do modelo que ninguém pegou pelo nome (decisão da dona de 02/10/2026:
 * "não precisa sumir com as fotos que já tinham"). Só sem foto sobrando fica null: o espaço vazio, com a câmera.
 */
export function fotosPorTitulo(titulos: readonly string[], fotos: readonly FotoDeSecao[]): (string | null)[] {
  const peloNome = titulos.map((titulo) => fotos.find((foto) => temPalavra(titulo, foto.palavras)) ?? null);
  const livres = fotos.filter((foto) => !peloNome.includes(foto));
  return peloNome.map((foto) => (foto ?? livres.shift() ?? null)?.foto ?? null);
}

/**
 * A foto do modelo de cada espaço da proposta, pelo nome do campo do editor ("foto.capa", "momento.<id>.foto.0",
 * "adicional.<id>.foto"): o que as páginas mostram quando a pessoa não enviou a foto daquele espaço.
 */
export function fotosDoModeloNaProposta(fotos: FotosDoModelo, dados: DadosProposta): Record<string, string> {
  const porCampo: Record<string, string> = {};
  for (const [espaco, foto] of Object.entries(fotos.espacos)) porCampo[`foto.${espaco}`] = foto;
  fotosPorTitulo(
    dados.momentos.map((momento) => momento.titulo),
    fotos.cardapio,
  ).forEach((foto, i) => {
    if (foto) porCampo[`momento.${dados.momentos[i].id}.foto.0`] = foto;
  });
  const adicionais = dados.adicionais?.itens ?? [];
  fotosPorTitulo(
    adicionais.map((adicional) => adicional.titulo),
    fotos.adicionais,
  ).forEach((foto, i) => {
    if (foto) porCampo[`adicional.${adicionais[i].id}.foto`] = foto;
  });
  return porCampo;
}
