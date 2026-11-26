// SONDA TEMPORÁRIA: prova que o código do app (tsconfig.app.json, não-strict) consome o núcleo (tsconfig.cardapios.json,
// strict) pelos tipos gerados. As próximas tarefas trocam este arquivo por uso real do núcleo.
import { indexarCatalogo, type IndiceCatalogo } from '@/cardapios/nucleo/catalogo';
import { dataPorExtenso, type DadosProposta } from '@/cardapios/nucleo/proposta/dados';

export function sondaDeTipos(indice: IndiceCatalogo, proposta: DadosProposta | undefined): string {
  const de: IndiceCatalogo = indexarCatalogo(indice.catalogo);
  return `${de.produtos.size} ${proposta ? dataPorExtenso('2026-11-26') : ''}`;
}
