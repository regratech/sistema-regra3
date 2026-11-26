import { valorPorConvidado } from '../adicionais';
import { fraseBrasileira } from '../textos';
import type { IndiceCatalogo } from '../catalogo';
import { tipoDoCardapio } from '../formatos';
import type { Cardapio } from '../modelo';
import { somar } from '../numeros';
import type { Aviso } from './avisos';
import { calcularEquipe, calcularOutrosCustos, type ResultadoEquipe, type ResultadoOutroCusto } from './custos';
import { calcularAdicional, calcularResumo, type ResultadoAdicional, type ResultadoResumo } from './resumo';
import { calcularSecao, type ResultadoSecao } from './secao';

export interface ResultadoCardapio {
  convidados: number;
  secoes: ResultadoSecao[];
  equipe: ResultadoEquipe[];
  outrosCustos: ResultadoOutroCusto[];
  resumo: ResultadoResumo;
  adicionais: ResultadoAdicional[];
  /** Os adicionais do banco escolhidos para a proposta (pedido de 02/10/2026), com o total deles pelos convidados. */
  adicionaisEscolhidos: { id: string; nome: string; porConvidado: number; total: number }[];
  /** O preço do cardápio mais os adicionais escolhidos: o que a proposta mostra ("entram no total", decisão da dona). */
  comAdicionais: { porConvidado: number; total: number };
  /** Gramas das partes principais (sem adicionais), dos blocos que entram no peso. */
  peso: { total: number; porPessoa: number };
  /** Avisos gerais (convidados, equipe, preço); os das partes e itens ficam neles. */
  avisos: Aviso[];
}

/** Função pura: o cardápio guarda escolhas e ajustes; todos os números saem daqui (seção 6). */
export function calcularCardapio(cardapio: Cardapio, indice: IndiceCatalogo): ResultadoCardapio {
  const convidados = cardapio.convidados ?? 0;
  const avisos: Aviso[] = [];
  if (cardapio.convidados === null) avisos.push({ tipo: 'convidadosNaoInformados' });

  const tipo = tipoDoCardapio(cardapio, indice);
  const secoes = cardapio.secoes.map((secao) => calcularSecao(secao, indice, tipo, convidados));
  const principais = secoes.filter((secao) => !secao.adicional);

  const equipe = calcularEquipe(cardapio.equipe, indice.catalogo.regras, convidados);
  avisos.push(...equipe.avisos);
  const outrosCustos = calcularOutrosCustos(cardapio.outrosCustos, convidados);
  const resumo = calcularResumo({
    custoSecoes: somar(principais.map((secao) => secao.custo)),
    equipe: equipe.total,
    outros: outrosCustos,
    percentuais: cardapio.percentuais,
    convidados,
  });
  if (resumo.abaixoDoCusto) avisos.push({ tipo: 'precoAbaixoDoCusto' });

  const pesoTotal = somar(principais.map((secao) => secao.gramas));
  // O valor por convidado de cada adicional sai da conta da planilha dele, para estes convidados (05/10/2026)
  const adicionaisEscolhidos = cardapio.adicionaisEscolhidos.map((adicional) => {
    const porConvidado = valorPorConvidado(adicional, convidados);
    return { id: adicional.id, nome: fraseBrasileira(adicional.nome), porConvidado, total: porConvidado * convidados };
  });
  const extraPorConvidado = somar(adicionaisEscolhidos.map((adicional) => adicional.porConvidado));
  return {
    convidados,
    secoes,
    equipe: equipe.linhas,
    outrosCustos,
    resumo,
    adicionais: secoes.filter((secao) => secao.adicional).map((secao) => calcularAdicional(secao, cardapio.percentuais, convidados)),
    adicionaisEscolhidos,
    comAdicionais: { porConvidado: resumo.porConvidado + extraPorConvidado, total: resumo.preco + extraPorConvidado * convidados },
    peso: { total: pesoTotal, porPessoa: convidados > 0 ? pesoTotal / convidados : 0 },
    avisos,
  };
}
