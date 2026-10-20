// O abrir e fechar dos blocos por categoria das listas de Produtos e de
// Receitas (as peças de tela estão em src/components/produtos/Blocos.tsx).
//
// A lista nasce recolhida, só com os títulos e a contagem, porque as bases têm
// mais de cem itens. Com busca ou filtro o bloco abre à força: recolhido, o
// resultado ficaria escondido atrás do título e pareceria que não achou nada.
import { useEstadoPersistente } from '@/hooks/use-estado-persistente';

/**
 * @param chave onde o "o que está aberto" fica guardado enquanto a aba do navegador vive.
 * @param categorias as categorias que estão na lista agora, na ordem da tela.
 */
export function useBlocos(chave: string, categorias: string[], filtrando: boolean) {
  const [abertas, setAbertas] = useEstadoPersistente<Record<string, boolean>>(chave, {});
  const todasAbertas = categorias.length > 0 && categorias.every((c) => abertas[c]);
  return {
    aberto: (categoria: string) => filtrando || !!abertas[categoria],
    alternar: (categoria: string) => setAbertas((m) => ({ ...m, [categoria]: !m[categoria] })),
    todasAbertas,
    alternarTodas: () =>
      setAbertas(todasAbertas ? {} : Object.fromEntries(categorias.map((c) => [c, true]))),
  };
}
