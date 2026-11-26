import type { GrupoResumo, LinhaEquipe, OutroCusto, RegrasCusto } from '../modelo';
import { arredondarExcel, somar } from '../numeros';
import type { Aviso } from './avisos';

export interface ResultadoEquipe {
  id: string;
  nome: string;
  quantidade: number;
  /** true = quantidade calculada pela regra (ex.: 1 garçom a cada 20 convidados). */
  automatica: boolean;
  diarias: number;
  valorDiaria: number;
  total: number;
}

/** Equipe (seção 6.3): quantidade fixa ou ARRED(convidados ÷ convidadosPorPessoa). */
export function calcularEquipe(
  linhas: readonly LinhaEquipe[],
  regras: RegrasCusto,
  convidados: number,
): { linhas: ResultadoEquipe[]; total: number; avisos: Aviso[] } {
  const avisos: Aviso[] = [];
  const resultado = linhas.map((linha): ResultadoEquipe => {
    const automatica = linha.quantidade === null;
    let quantidade = linha.quantidade ?? 0;
    if (automatica) {
      const regra = regras.equipe.find((r) => r.id === linha.regraId);
      if (!regra) avisos.push({ tipo: 'regraInexistente', linhaId: linha.id });
      else if (regra.quantidade.tipo === 'porConvidados') quantidade = arredondarExcel(convidados / regra.quantidade.convidadosPorPessoa);
      else quantidade = regra.quantidade.valor;
    }
    return {
      id: linha.id,
      nome: linha.nome,
      quantidade,
      automatica,
      diarias: linha.diarias,
      valorDiaria: linha.valorDiaria,
      total: quantidade * linha.diarias * linha.valorDiaria,
    };
  });
  return { linhas: resultado, total: somar(resultado.map((l) => l.total)), avisos };
}

export interface ResultadoOutroCusto {
  id: string;
  nome: string;
  valor: number;
  porConvidado: boolean;
  grupoResumo: GrupoResumo;
  total: number;
}

/** Outros custos (seção 6.3): valor × convidados quando é por convidado. */
export function calcularOutrosCustos(linhas: readonly OutroCusto[], convidados: number): ResultadoOutroCusto[] {
  return linhas.map((linha) => ({ ...linha, total: linha.valor * (linha.porConvidado ? convidados : 1) }));
}
