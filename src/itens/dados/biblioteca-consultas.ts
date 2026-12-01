// Consultas (TanStack Query) da biblioteca da Regra 3 para os buffets. Só o buffet usa: o admin cuida
// da própria biblioteca nas telas de sempre. A biblioteca é lida pelas mesmas listas de sempre (`empresaId` null).
import { useMemo } from 'react';
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import type { ProdutosEscopo } from '@/hooks/use-produtos';
import type { ItemDeAcervo } from '@/itens/dominio/acervo';
import type { TipoDaBiblioteca } from '@/itens/dominio/biblioteca';
import type { ComponenteDaFicha, FichaTecnica } from '@/itens/dominio/fichas';
import type { ItemComprado, TipoDeItem } from '@/itens/dominio/itens';
import { listarAcervo } from './acervo-store';
import { chavesDoAcervo } from './acervo-consultas';
import {
  copiarDaBiblioteca, manterOMeu, trazerMudanca,
  type ResultadoDaCopia, type SelecaoDaBiblioteca,
} from './biblioteca-store';
import { chavesDosItens } from './consultas';
import { chavesDasFichas } from './fichas-consultas';
import { listarComponentes, listarFichas } from './fichas-store';
import { listarItens } from './store';

export const chavesDaBiblioteca = { todos: ['biblioteca'] as const };

const TIPOS: TipoDeItem[] = ['alimento', 'bebida', 'suprimento'];
const BIBLIOTECA = 'regra3';
const SEM_ITENS: ItemComprado[] = [];
const SEM_FICHAS: FichaTecnica[] = [];
const SEM_COMPONENTES: ComponenteDaFicha[] = [];
const SEM_ACERVO: ItemDeAcervo[] = [];

/** Só o buffet (com empresa) lê a biblioteca e os avisos. */
const ehBuffet = (escopo: ProdutosEscopo) => escopo.pronto && !escopo.isAdmin && !!escopo.empresaId;

/** A biblioteca da Regra 3, inteira, para o buffet escolher o que copiar. Desligada para o admin. */
export function useBibliotecaDaRegra3(escopo: ProdutosEscopo) {
  const enabled = ehBuffet(escopo);
  const itensQ = TIPOS.map((tipo) => ({
    queryKey: chavesDosItens.itens(tipo, BIBLIOTECA),
    queryFn: () => listarItens(tipo, null),
  }));
  const alimentos = useQuery<ItemComprado[]>({ ...itensQ[0], enabled });
  const bebidas = useQuery<ItemComprado[]>({ ...itensQ[1], enabled });
  const suprimentos = useQuery<ItemComprado[]>({ ...itensQ[2], enabled });
  const fichasQ = useQuery<FichaTecnica[]>({
    queryKey: chavesDasFichas.fichas(BIBLIOTECA), enabled, queryFn: () => listarFichas(null),
  });
  const componentesQ = useQuery<ComponenteDaFicha[]>({
    queryKey: chavesDasFichas.componentes(BIBLIOTECA), enabled, queryFn: () => listarComponentes(null),
  });
  const acervoQ = useQuery<ItemDeAcervo[]>({
    queryKey: chavesDoAcervo.itens(BIBLIOTECA), enabled, queryFn: () => listarAcervo(null),
  });

  const partes = [alimentos, bebidas, suprimentos, fichasQ, componentesQ, acervoQ];
  const erro = (partes.find((q) => q.error)?.error as Error | undefined) ?? null;
  const carregando = enabled && !erro && partes.some((q) => q.isLoading);

  const a = alimentos.data;
  const b = bebidas.data;
  const s = suprimentos.data;
  const itens = useMemo(() => (a && b && s ? [...a, ...b, ...s] : SEM_ITENS), [a, b, s]);

  return {
    itens,
    fichas: fichasQ.data ?? SEM_FICHAS,
    componentes: componentesQ.data ?? SEM_COMPONENTES,
    acervo: acervoQ.data ?? SEM_ACERVO,
    carregando,
    erro,
  };
}

export interface OrigensDoBuffet {
  /** `origem_id` de tudo o que o buffet já copiou. */
  origens: Set<string>;
  /** As listas do buffet ainda não chegaram: até lá, nada pode parecer "dá para copiar". */
  carregando: boolean;
  erro: Error | null;
}

/**
 * O que o buffet já copiou ("Já está no seu cadastro"). Lê as listas do próprio buffet (mesmas chaves do
 * cadastro, então o cache é compartilhado). Vazio (e sem carregar) para o admin.
 */
export function useOrigensDoBuffet(escopo: ProdutosEscopo): OrigensDoBuffet {
  const enabled = ehBuffet(escopo);
  const dono = escopo.empresaId ?? BIBLIOTECA;
  const alimentos = useQuery<ItemComprado[]>({
    queryKey: chavesDosItens.itens('alimento', dono), enabled, queryFn: () => listarItens('alimento', escopo.empresaId),
  });
  const bebidas = useQuery<ItemComprado[]>({
    queryKey: chavesDosItens.itens('bebida', dono), enabled, queryFn: () => listarItens('bebida', escopo.empresaId),
  });
  const suprimentos = useQuery<ItemComprado[]>({
    queryKey: chavesDosItens.itens('suprimento', dono), enabled, queryFn: () => listarItens('suprimento', escopo.empresaId),
  });
  const fichas = useQuery<FichaTecnica[]>({
    queryKey: chavesDasFichas.fichas(dono), enabled, queryFn: () => listarFichas(escopo.empresaId),
  });
  const acervo = useQuery<ItemDeAcervo[]>({
    queryKey: chavesDoAcervo.itens(dono), enabled, queryFn: () => listarAcervo(escopo.empresaId),
  });
  const partes = [alimentos, bebidas, suprimentos, fichas, acervo];
  const erro = (partes.find((q) => q.error)?.error as Error | undefined) ?? null;
  const carregando = enabled && !erro && partes.some((q) => q.isLoading);

  const a = alimentos.data;
  const b = bebidas.data;
  const s = suprimentos.data;
  const f = fichas.data;
  const m = acervo.data;
  const origens = useMemo(() => {
    const todas = new Set<string>();
    for (const lista of [a, b, s, f, m]) {
      for (const x of lista ?? []) if (x.origem_id) todas.add(x.origem_id);
    }
    return todas;
  }, [a, b, s, f, m]);
  return { origens, carregando, erro };
}

/** Depois de qualquer mudança: as listas do buffet (itens, fichas, acervo) e a biblioteca são relidas. */
function invalidarTudo(qc: QueryClient, escopo: ProdutosEscopo) {
  const dono = escopo.empresaId ?? BIBLIOTECA;
  return Promise.all([
    ...TIPOS.map((tipo) => qc.invalidateQueries({ queryKey: chavesDosItens.itens(tipo, dono) })),
    qc.invalidateQueries({ queryKey: chavesDasFichas.fichas(dono) }),
    qc.invalidateQueries({ queryKey: chavesDasFichas.componentes(dono) }),
    qc.invalidateQueries({ queryKey: chavesDoAcervo.itens(dono) }),
    qc.invalidateQueries({ queryKey: chavesDoAcervo.fotos(dono) }),
    qc.invalidateQueries({ queryKey: chavesDaBiblioteca.todos }),
  ]);
}

const empresaOuErro = (escopo: ProdutosEscopo): string => {
  if (!escopo.empresaId) throw new Error('Só um buffet copia da biblioteca.'); // mesma frase do banco
  return escopo.empresaId;
};

export function useCopiarDaBiblioteca(escopo: ProdutosEscopo) {
  const qc = useQueryClient();
  return useMutation<ResultadoDaCopia, Error, SelecaoDaBiblioteca>({
    mutationFn: (sel) => copiarDaBiblioteca(empresaOuErro(escopo), sel),
    onSuccess: () => invalidarTudo(qc, escopo),
  });
}

export function useTrazerMudanca(escopo: ProdutosEscopo) {
  const qc = useQueryClient();
  return useMutation<{ fotoFalhou: boolean }, Error, { tipo: TipoDaBiblioteca; id: string; usarCusto?: boolean }>({
    mutationFn: ({ tipo, id, usarCusto }) => trazerMudanca(empresaOuErro(escopo), tipo, id, usarCusto),
    onSuccess: () => invalidarTudo(qc, escopo),
  });
}

export interface ResultadoDeTrazerTodas { trazidos: number; fotosQueFalharam: number; erros: string[] }

/**
 * "Trazer todas": a mesma mudança, uma por vez, sem `usarCusto` (o custo que o buffet digitou fica).
 * Uma que falha não para as outras; as listas são relidas uma vez só, no fim.
 */
export function useTrazerTodas(escopo: ProdutosEscopo) {
  const qc = useQueryClient();
  return useMutation<ResultadoDeTrazerTodas, Error, { tipo: TipoDaBiblioteca; ids: string[] }>({
    mutationFn: async ({ tipo, ids }) => {
      const empresaId = empresaOuErro(escopo);
      const r: ResultadoDeTrazerTodas = { trazidos: 0, fotosQueFalharam: 0, erros: [] };
      for (const id of ids) {
        try {
          const { fotoFalhou } = await trazerMudanca(empresaId, tipo, id, false);
          r.trazidos++;
          if (fotoFalhou) r.fotosQueFalharam++;
        } catch (e) {
          r.erros.push((e as Error).message);
        }
      }
      return r;
    },
    onSettled: () => invalidarTudo(qc, escopo),
  });
}

export function useManterOMeu(escopo: ProdutosEscopo) {
  const qc = useQueryClient();
  return useMutation<number, Error, { tipo: TipoDaBiblioteca; ids: string[] }>({
    mutationFn: ({ tipo, ids }) => manterOMeu(tipo, ids),
    onSuccess: () => invalidarTudo(qc, escopo),
  });
}
