import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/contexts/AuthContext';
import { donoDoCache } from '@/encomendas/dados/dono-do-cache';
import { chamarRepositorioDaConta, chavesDasEncomendas } from '@/encomendas/dados/repositorio';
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

/** O conjunto que vale na tela: o escolhido aqui; sem escolha (ou se ele foi excluído, aqui ou em outro aparelho), o guardado. */
export function conjuntoEscolhido(escolhido: string | undefined, guardado: IdentidadeVisual): string {
  const existe = CONJUNTOS_LEGIVEIS.some((c) => c.id === escolhido) || (guardado.proprios ?? []).some((p) => p.id === escolhido);
  return escolhido !== undefined && existe ? escolhido : guardado.conjunto;
}

/**
 * As gravações da identidade (`salvar`, `salvarConjunto`, `removerConjunto`), presas à conta e à loja de quando a tela
 * abriu: com outra conta na sessão, nada é enviado; e a resposta que chega depois de o cache trocar de dono não entra nele.
 */
export function useIdentidadeDaConta() {
  const consultas = useQueryClient();
  const usuarioId = useAuth().user?.id;
  const [conta] = useState(usuarioId);
  const [dono] = useState(() => donoDoCache(consultas));
  return {
    gravar: <T>(metodo: 'salvar' | 'salvarConjunto' | 'removerConjunto', dados: unknown) => chamarRepositorioDaConta<T>(conta, 'identidade', metodo, dados),
    guardarNoCache: (nova: IdentidadeVisual) => {
      if (donoDoCache(consultas) === dono) consultas.setQueryData(chavesDasEncomendas.identidade, nova);
    },
  };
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

/** O que muda na tela até o Salvar; `undefined`: fica o guardado. */
export interface MudancasDaIdentidade {
  conjunto?: string;
  /** `null`: tirar o logo; texto: o arquivo novo (dataURL). Um para cada fundo. */
  logo?: string | null;
  logoEscuro?: string | null;
  banner?: BannerEmEdicao;
  frase?: string;
}

/** As mudanças sem o que é igual ao guardado: voltar atrás é não ter mudado (uma releitura não liga o Salvar sozinha). */
export const soOQueMudou = (m: MudancasDaIdentidade, guardado: IdentidadeVisual): MudancasDaIdentidade => ({
  ...m,
  conjunto: m.conjunto === guardado.conjunto ? undefined : m.conjunto,
  logo: m.logo === null && !guardado.logo ? undefined : m.logo,
  logoEscuro: m.logoEscuro === null && !guardado.logoEscuro ? undefined : m.logoEscuro,
  frase: m.frase === (guardado.fraseDaVitrine ?? '') ? undefined : m.frase,
});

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
