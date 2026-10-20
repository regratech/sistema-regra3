// Escopo e leituras do módulo Produtos e preços.
//
// Dois jeitos de olhar a mesma tela:
//   buffet  vê a base da Regra 3 e os próprios produtos; registra os próprios
//           preços, na região em que compra (prod_config).
//   admin   cuida da BASE: o produto novo dele nasce sem empresa, o preço que
//           ele registra é "da Regra 3", e a região é só a que ele quer
//           conferir (fica no navegador, não no banco).
import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/contexts/AuthContext';
import { useIsAdmin } from '@/hooks/use-is-admin';
import { useMembership } from '@/hooks/use-membership';
import * as store from '@/lib/produtos-store';
import {
  precoDeReferencia, regiaoCompleta, ultimoPrecoPorProduto, type PrecoDeReferencia, type Regiao,
} from '@/lib/produtos';

export interface ProdutosEscopo {
  isAdmin: boolean;
  /** Empresa do buffet. null para o admin (a base não tem empresa). */
  empresaId: string | null;
  podeEditar: boolean;
  /** Dá para consultar: o papel resolveu e, para o buffet, a empresa existe. */
  pronto: boolean;
  carregando: boolean;
  erro: unknown;
}

export function useProdutosEscopo(): ProdutosEscopo {
  const { user } = useAuth();
  const { isAdmin, loading: carregandoPapel } = useIsAdmin();
  const { isMember, canEdit, loading: carregandoMembro } = useMembership();

  // Só o buffet passa pela porta que cria a empresa: chamada pelo admin, ela
  // abriria uma empresa em nome dele sem necessidade.
  const propria = useQuery({
    queryKey: ['prod', 'empresa', user?.id],
    enabled: !!user && !carregandoPapel && !isAdmin,
    staleTime: Infinity,
    queryFn: store.getMinhaEmpresaProdutos,
  });

  const empresaId = isAdmin ? null : propria.data ?? null;
  const carregando = carregandoPapel || carregandoMembro || (!isAdmin && propria.isLoading);

  return {
    isAdmin,
    empresaId,
    // Admin edita a base; no buffet, dono edita sempre e membro pelo papel.
    podeEditar: isAdmin || !isMember || canEdit,
    pronto: !carregando && (isAdmin || !!empresaId),
    carregando,
    erro: propria.error,
  };
}

export function useProdutos(escopo: ProdutosEscopo) {
  return useQuery({
    queryKey: ['prod', 'produtos'],
    enabled: escopo.pronto,
    queryFn: store.listarProdutos,
  });
}

export function useReceitas(escopo: ProdutosEscopo) {
  return useQuery({
    queryKey: ['prod', 'receitas'],
    enabled: escopo.pronto,
    queryFn: store.listarReceitas,
  });
}

/** As fichas técnicas de todas as receitas visíveis, numa leitura só. */
export function useItensDasFichas(escopo: ProdutosEscopo) {
  return useQuery({
    queryKey: ['prod', 'fichas'],
    enabled: escopo.pronto,
    queryFn: store.listarItensDasFichas,
  });
}

/**
 * O preço de referência de cada produto para quem está olhando: o que ele
 * pagou; sem isso, a mediana da cidade, do estado e a geral. É o que a ficha
 * técnica usa para calcular o custo da receita.
 */
export function usePrecosDeReferencia(escopo: ProdutosEscopo) {
  const { regiao } = useRegiao(escopo);
  const produtos = useProdutos(escopo);
  const precos = usePrecos(escopo);
  const referencias = useReferencias(escopo, regiao);

  const porProduto = useMemo(() => {
    const ultimo = ultimoPrecoPorProduto(precos.data ?? []);
    const refs = new Map((referencias.data ?? []).map((r) => [r.produto_id, r]));
    const mapa = new Map<string, PrecoDeReferencia | null>();
    (produtos.data ?? []).forEach((p) => mapa.set(p.id, precoDeReferencia(ultimo.get(p.id), refs.get(p.id))));
    return mapa;
  }, [produtos.data, precos.data, referencias.data]);

  return {
    regiao,
    produtos: produtos.data ?? [],
    porProduto,
    carregando: produtos.isLoading || precos.isLoading || referencias.isLoading,
  };
}

/** Os preços de quem está olhando: os do buffet, ou os da Regra 3 para o admin. */
export function usePrecos(escopo: ProdutosEscopo) {
  return useQuery({
    queryKey: ['prod', 'precos', escopo.empresaId ?? 'regra3'],
    enabled: escopo.pronto,
    queryFn: () => store.listarPrecos(escopo.empresaId),
  });
}

export function useReferencias(escopo: ProdutosEscopo, regiao: Regiao | null) {
  return useQuery({
    queryKey: ['prod', 'referencias', regiao?.uf ?? '', regiao?.cidade ?? ''],
    enabled: escopo.pronto,
    queryFn: () => store.listarReferencias(regiao),
  });
}

export function useNomesDosBuffets(ligado: boolean) {
  return useQuery({
    queryKey: ['prod', 'buffets'],
    enabled: ligado,
    staleTime: 5 * 60_000,
    queryFn: store.nomesDosBuffets,
  });
}

const CHAVE_REGIAO_ADMIN = 'r3.prod.regiaoAdmin';

const lerRegiaoDoAdmin = (): Regiao | null => {
  try {
    const r = JSON.parse(localStorage.getItem(CHAVE_REGIAO_ADMIN) ?? 'null') as Regiao | null;
    return regiaoCompleta(r) ? r : null;
  } catch {
    return null;
  }
};

/**
 * A região em uso e como trocá-la. Para o buffet ela mora no banco e vale para
 * a equipe inteira; para o admin é só o recorte que ele está conferindo.
 */
export function useRegiao(escopo: ProdutosEscopo) {
  const [doAdmin, setDoAdmin] = useState<Regiao | null>(lerRegiaoDoAdmin);
  const doBuffet = useQuery({
    queryKey: ['prod', 'regiao', escopo.empresaId],
    enabled: !!escopo.empresaId,
    queryFn: () => store.getRegiao(escopo.empresaId!),
  });

  useEffect(() => {
    if (!escopo.isAdmin) return;
    try {
      if (doAdmin) localStorage.setItem(CHAVE_REGIAO_ADMIN, JSON.stringify(doAdmin));
      else localStorage.removeItem(CHAVE_REGIAO_ADMIN);
    } catch { /* segue só em memória */ }
  }, [doAdmin, escopo.isAdmin]);

  const salvar = async (regiao: Regiao) => {
    if (escopo.isAdmin) { setDoAdmin(regiao); return; }
    if (!escopo.empresaId) return;
    await store.salvarRegiao(escopo.empresaId, regiao);
    await doBuffet.refetch();
  };

  return {
    regiao: escopo.isAdmin ? doAdmin : doBuffet.data ?? null,
    carregando: !escopo.isAdmin && doBuffet.isLoading,
    salvar,
  };
}
