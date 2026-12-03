import { useEffect, useState } from 'react';
import { bannerNaTela, ehVideo, enderecoDaMidiaDoBanner, type ModoDoBanner, type NovoBanner, type PassagemDoBanner } from '@/encomendas/dominio/banner-da-vitrine';
import {
  CONJUNTO_PADRAO,
  CONJUNTOS_DE_CORES,
  conjuntoDeCores,
  conjuntoDoProprio,
  problemasDeContraste,
  type ConjuntoDeCores,
  type ConjuntoProprio,
  type IdentidadeVisual,
} from '@/encomendas/dominio/identidade-visual';

// O que os campos da Identidade visual têm em comum (de adm/identidade-visual.tsx da origem).

export type FundoDoLogo = 'claro' | 'escuro';

/** Só entram na tela os conjuntos que passam na conferência de contraste (hoje, todos: há um teste que garante). */
export const CONJUNTOS_LEGIVEIS = CONJUNTOS_DE_CORES.filter((c) => problemasDeContraste(c).length === 0);

/** O conjunto com este id entre os que a tela mostra (os prontos legíveis e os próprios); sem ele, o padrão. */
export function conjuntoMarcado(id: string, proprios: readonly ConjuntoProprio[]): ConjuntoDeCores {
  return [...CONJUNTOS_LEGIVEIS, ...proprios.map(conjuntoDoProprio)].find((c) => c.id === id) ?? conjuntoDeCores(CONJUNTO_PADRAO);
}

/** O conjunto marcado: começa no guardado e volta para ele quando o marcado é excluído (aqui ou em outro aparelho). */
export function useConjuntoMarcado(guardado: IdentidadeVisual | undefined) {
  const [conjunto, setConjunto] = useState<string>();
  const proprios = guardado?.proprios ?? [];
  const existe = (id: string | undefined) => CONJUNTOS_LEGIVEIS.some((c) => c.id === id) || proprios.some((p) => p.id === id);
  const sumiu = conjunto !== undefined && !!guardado && !existe(conjunto);
  const valorGuardado = guardado?.conjunto;
  useEffect(() => {
    if (valorGuardado !== undefined && (conjunto === undefined || sumiu)) setConjunto(valorGuardado);
  }, [valorGuardado, conjunto, sumiu]);
  return [conjunto, setConjunto] as const;
}

/** Uma mídia do banner na tela de edição: a guardada (`id`) ou o arquivo recém-escolhido (`conteudo`). */
export interface MidiaEmEdicao {
  chave: string;
  id?: string;
  conteudo?: string;
  tipo: string;
}
export interface BannerEmEdicao {
  modo: ModoDoBanner;
  passagem: PassagemDoBanner;
  midias: MidiaEmEdicao[];
}

/** O banner guardado (ou, nas lojas de antes, a foto de capa como banner estático) pronto para editar. */
export function bannerParaEditar(guardado: IdentidadeVisual): BannerEmEdicao {
  const { modo, passagem, midias } = bannerNaTela(guardado);
  return { modo, passagem, midias: midias.map((m) => ({ chave: m.id, id: m.id, tipo: m.video ? 'video/*' : 'image/*' })) };
}

/** O que vai para o servidor: as guardadas pelo id, as novas com o arquivo. */
export const bannerParaGravar = (b: BannerEmEdicao): NovoBanner => ({
  modo: b.modo,
  passagem: b.passagem,
  midias: b.midias.map((m) => (m.conteudo ? { conteudo: m.conteudo } : { id: m.id! })),
});

/** De onde a tela mostra a mídia. Calculado ao desenhar, nunca guardado: o endereço da loja muda com o nome dela. */
export const enderecoDaMidiaEmEdicao = (m: MidiaEmEdicao, capa: IdentidadeVisual['capa']): string => m.conteudo ?? enderecoDaMidiaDoBanner({ id: m.id!, tipo: m.tipo }, capa);
export const midiaEhVideo = (m: MidiaEmEdicao) => ehVideo(m.tipo);
