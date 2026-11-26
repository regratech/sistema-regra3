/** Apoio para os testes dos comandos: contexto com relógio fixo e ids em sequência, aplicação em série. */
import type { IndiceCatalogo } from '@/cardapios/nucleo/catalogo';
import { aplicarComando } from '@/cardapios/nucleo/comandos/aplicar';
import type { Comando, ContextoComando } from '@/cardapios/nucleo/comandos/tipos';
import type { Cardapio } from '@/cardapios/nucleo/modelo';

export const AGORA = '2026-09-17T10:00:00.000Z';

/** Contexto com ids "id-1", "id-2"… (use um contexto por teste). */
export function contextoDeTeste(indice: IndiceCatalogo): ContextoComando {
  let sequencia = 0;
  return { indice, agora: AGORA, novoId: () => `id-${++sequencia}` };
}

/** Aplica os comandos em ordem; falha com a mensagem do primeiro comando recusado. */
export function aplicarTodos(cardapio: Cardapio, comandos: readonly Comando[], contexto: ContextoComando): Cardapio {
  let atual = cardapio;
  for (const comando of comandos) {
    const resultado = aplicarComando(atual, comando, contexto);
    if (!resultado.ok) throw new Error(`${comando.tipo}: ${resultado.erro}`);
    atual = resultado.cardapio;
  }
  return atual;
}

/** Mensagem de erro do comando (null quando ele é aceito). */
export function erroDe(cardapio: Cardapio, comando: Comando, contexto: ContextoComando): string | null {
  const resultado = aplicarComando(cardapio, comando, contexto);
  return resultado.ok ? null : resultado.erro;
}
