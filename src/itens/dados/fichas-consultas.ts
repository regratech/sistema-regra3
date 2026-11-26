// Consultas (TanStack Query) das fichas técnicas. O escopo é o do módulo Produtos:
// o admin cuida da biblioteca (`empresaId` null), o buffet, das próprias fichas.
import { useMemo } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ProdutosEscopo } from '@/hooks/use-produtos';
import type {
  CadastroDasFichas, ComponenteDaFicha, DadosDaFicha, DadosDoComponente, FichaTecnica,
} from '@/itens/dominio/fichas';
import { useItens } from './consultas';
import { excluirFicha, listarComponentes, listarFichas, salvarFicha } from './fichas-store';

export const chavesDasFichas = {
  fichas: (dono: string) => ['fichas', dono] as const,
  componentes: (dono: string) => ['fichas', 'componentes', dono] as const,
};

/** Dono da lista na chave do cache: o buffet, ou a biblioteca da Regra 3. */
const donoDe = (escopo: ProdutosEscopo) => escopo.empresaId ?? 'regra3';

const SEM_FICHAS: FichaTecnica[] = [];

/**
 * Fichas + componentes + itens dos três tipos do mesmo dono, juntos para as contas.
 * `cadastro` é null enquanto qualquer parte carrega; `erro` é o do escopo ou o primeiro que vier,
 * e com erro não está mais carregando.
 */
export function useCadastroDasFichas(escopo: ProdutosEscopo) {
  const dono = donoDe(escopo);
  const fichasQ = useQuery<FichaTecnica[]>({
    queryKey: chavesDasFichas.fichas(dono),
    enabled: escopo.pronto,
    queryFn: () => listarFichas(escopo.empresaId),
  });
  const componentesQ = useQuery<ComponenteDaFicha[]>({
    queryKey: chavesDasFichas.componentes(dono),
    enabled: escopo.pronto,
    queryFn: () => listarComponentes(escopo.empresaId),
  });
  const alimentos = useItens(escopo, 'alimento');
  const bebidas = useItens(escopo, 'bebida');
  const suprimentos = useItens(escopo, 'suprimento');

  const partes = [fichasQ, componentesQ, alimentos, bebidas, suprimentos];
  // O escopo que falhou nunca fica pronto: sem olhar o erro dele, a tela giraria para sempre.
  const erro: unknown = escopo.erro ?? partes.find((q) => q.error)?.error ?? null;
  const carregando = !erro && (!escopo.pronto || partes.some((q) => q.isLoading));

  const fichasData = fichasQ.data;
  const componentesData = componentesQ.data;
  const alimentosData = alimentos.data;
  const bebidasData = bebidas.data;
  const suprimentosData = suprimentos.data;

  // Os Maps só se refazem quando os dados mudam, para as telas não recalcularem a cada render.
  const cadastro = useMemo<CadastroDasFichas | null>(() => {
    if (!fichasData || !componentesData || !alimentosData || !bebidasData || !suprimentosData) return null;
    const porFicha = new Map<string, ComponenteDaFicha[]>();
    for (const c of componentesData) {
      const lista = porFicha.get(c.ficha_id);
      if (lista) lista.push(c);
      else porFicha.set(c.ficha_id, [c]);
    }
    return {
      itens: new Map([...alimentosData, ...bebidasData, ...suprimentosData].map((i) => [i.id, i])),
      fichas: new Map(fichasData.map((f) => [f.id, f])),
      componentes: porFicha,
    };
  }, [fichasData, componentesData, alimentosData, bebidasData, suprimentosData]);

  return { cadastro, fichas: fichasData ?? SEM_FICHAS, carregando, erro };
}

/** Salvar mexe nas duas listas (a função regrava a ficha e as linhas). */
export function useSalvarFicha(escopo: ProdutosEscopo) {
  const qc = useQueryClient();
  const dono = donoDe(escopo);
  return useMutation<string, Error, { dados: DadosDaFicha; componentes: DadosDoComponente[] }>({
    mutationFn: ({ dados, componentes }) => salvarFicha(dados, componentes),
    onSuccess: () => Promise.all([
      qc.invalidateQueries({ queryKey: chavesDasFichas.fichas(dono) }),
      qc.invalidateQueries({ queryKey: chavesDasFichas.componentes(dono) }),
    ]),
  });
}

/**
 * `aoExcluir` roda logo depois do banco apagar e ANTES de as listas serem relidas: quem está na tela da ficha sai
 * dela ali, senão a lista nova chega primeiro e a tela pisca "Ficha não encontrada.".
 */
export function useExcluirFicha(escopo: ProdutosEscopo, aoExcluir?: (id: string) => void) {
  const qc = useQueryClient();
  const dono = donoDe(escopo);
  return useMutation<void, Error, string>({
    mutationFn: excluirFicha,
    onSuccess: (_nada, id) => {
      aoExcluir?.(id);
      return Promise.all([
        qc.invalidateQueries({ queryKey: chavesDasFichas.fichas(dono) }),
        qc.invalidateQueries({ queryKey: chavesDasFichas.componentes(dono) }),
      ]);
    },
  });
}
