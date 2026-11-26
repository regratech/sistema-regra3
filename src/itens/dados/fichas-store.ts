// Acesso ao banco das fichas técnicas (schema `public`, tabelas cad_ficha e cad_ficha_componente).
//
// O RLS faz o recorte: o buffet lê a biblioteca da Regra 3 e as próprias fichas;
// só o admin escreve na biblioteca. `empresaId` null = biblioteca.
import { db } from '@/integrations/supabase/client';
import type {
  ComponenteDaFicha, DadosDaFicha, DadosDoComponente, FichaTecnica,
} from '@/itens/dominio/fichas';

/* eslint-disable @typescript-eslint/no-explicit-any */
// As tabelas cad_* não estão nos tipos gerados; o cast fica contido neste arquivo.
const t = (nome: string) => db().from(nome) as any;

const numeroOuNulo = (v: unknown): number | null => (v == null ? null : Number(v));

/** Linha do banco para a ficha do app: numeric chega como texto, null continua null, passos nulos viram lista vazia. */
export function fichaDoBanco(linha: Record<string, unknown>): FichaTecnica {
  return {
    ...(linha as unknown as FichaTecnica),
    rendimento_quantidade: Number(linha.rendimento_quantidade),
    porcao_quantidade: numeroOuNulo(linha.porcao_quantidade),
    fator_correcao: Number(linha.fator_correcao),
    custo_informado: numeroOuNulo(linha.custo_informado),
    passos: (linha.passos as string[] | null) ?? [],
  };
}

/** Linha do banco para o componente; o objeto embutido `ficha` (usado só no filtro de dono) fica de fora. */
export function componenteDoBanco(linha: Record<string, unknown>): ComponenteDaFicha {
  const { ficha: _dono, ...resto } = linha;
  return {
    ...(resto as unknown as ComponenteDaFicha),
    quantidade: Number(linha.quantidade),
  };
}

/** Os pratos e preparos de UM dono: o buffet (`empresaId`) ou a biblioteca (`null`). */
export async function listarFichas(empresaId: string | null): Promise<FichaTecnica[]> {
  const PAGINA = 1000;
  const todas: FichaTecnica[] = [];
  for (let de = 0; ; de += PAGINA) {
    const base = t('cad_ficha').select('*');
    const q = empresaId ? base.eq('empresa_id', empresaId) : base.is('empresa_id', null);
    // O desempate por id mantém a ordem estável entre as páginas.
    const { data, error } = await q.order('nome').order('id').range(de, de + PAGINA - 1);
    if (error) throw error;
    const linhas = (data ?? []) as Record<string, unknown>[];
    linhas.forEach((l) => todas.push(fichaDoBanco(l)));
    if (linhas.length < PAGINA) return todas;
  }
}

/** Os componentes de todas as fichas de UM dono; o dono sai da ficha (junção interna). */
export async function listarComponentes(empresaId: string | null): Promise<ComponenteDaFicha[]> {
  const PAGINA = 1000;
  const todos: ComponenteDaFicha[] = [];
  for (let de = 0; ; de += PAGINA) {
    const base = t('cad_ficha_componente').select('*, ficha:cad_ficha!ficha_id!inner(empresa_id)');
    const q = empresaId ? base.eq('ficha.empresa_id', empresaId) : base.is('ficha.empresa_id', null);
    const { data, error } = await q.order('ficha_id').order('ordem').order('id').range(de, de + PAGINA - 1);
    if (error) throw error;
    const linhas = (data ?? []) as Record<string, unknown>[];
    linhas.forEach((l) => todos.push(componenteDoBanco(l)));
    if (linhas.length < PAGINA) return todos;
  }
}

/**
 * Grava a ficha e as linhas de uma vez (função `cad_salvar_ficha`) e devolve o id.
 * A edição troca tudo: manda SEMPRE todos os campos. Versão, origem, legado, custo informado e datas são do banco.
 */
export async function salvarFicha(d: DadosDaFicha, componentes: DadosDoComponente[]): Promise<string> {
  // Ficha nova vai sem `id` (o banco gera); nunca manda `id: undefined`.
  const { id, ...campos } = d;
  const p_ficha = id ? { id, ...campos } : campos;
  const { data, error } = await db().rpc('cad_salvar_ficha', { p_ficha, p_componentes: componentes });
  if (error) throw error;
  return data as string;
}

/**
 * Apaga a ficha (as linhas vão em cascata). O RLS não dá erro quando não deixa apagar: só não apaga nada. Por isso
 * pede a linha apagada de volta e, sem ela, lança — a tela nunca diz "excluída" sem ter excluído.
 */
export async function excluirFicha(id: string): Promise<void> {
  const { data, error } = await t('cad_ficha').delete().eq('id', id).select('id');
  if (error) throw error;
  if (!Array.isArray(data) || data.length === 0) throw new Error('Ficha não encontrada ou sem permissão.'); // TEXTO NOVO
}
