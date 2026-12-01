// Os dados de mentira da prévia dos cardápios (harness-cardapios.html): dois cardápios prontos e uma proposta de cliente,
// montados com os comandos de verdade sobre o catálogo real, mais um segundo buffet para o admin "ver como buffet".
// Puro (sem React, sem rede e sem node:): o harness e o teste src/test/cardapios-harness.test.ts usam este arquivo.
import { calcularCardapio } from '@/cardapios/nucleo/calculo/cardapio';
import { indexarCatalogo, produtosDasFontes, type IndiceCatalogo } from '@/cardapios/nucleo/catalogo';
import { aplicarComando } from '@/cardapios/nucleo/comandos/aplicar';
import type { Comando } from '@/cardapios/nucleo/comandos/tipos';
import { copiarParaCliente, nomeDaProposta } from '@/cardapios/nucleo/copia-para-cliente';
import { criarCardapio } from '@/cardapios/nucleo/criar-cardapio';
import type { Cardapio, Catalogo } from '@/cardapios/nucleo/modelo';

export const ID_DO_ALMOCO = 'demo-almoco';
export const ID_DO_COFFEE = 'demo-coffee';
export const ID_DA_PROPOSTA = 'demo-proposta';
export const ID_DO_CARDAPIO_DO_BUFFET = 'demo-buffet-cardapio';
export const BUFFET_DE_EXEMPLO = { empresa_id: 'buffet-sabor', dono_user_id: 'usuario-sabor', nome: 'Buffet Sabor & Arte', email: 'contato@saborearte.example', avatar_url: null };

/** Quantos itens de cada parte entram nos cardápios de exemplo. */
const ITENS_POR_PARTE = 3;

function montar(indice: IndiceCatalogo, id: string, nome: string, convidados: number, agora: string, comandos: readonly Comando[]): Cardapio {
  let sequencia = 0;
  const contexto = { indice, agora, novoId: () => `${id}-${++sequencia}` };
  let atual = criarCardapio({ id, nome, agora, convidados }, indice.catalogo.regras);
  const aplicar = (comando: Comando) => {
    const resultado = aplicarComando(atual, comando, contexto);
    if (!resultado.ok) throw new Error(`Exemplo "${nome}": ${comando.tipo}: ${(resultado as { erro: string }).erro}`);
    atual = resultado.cardapio;
  };
  for (const comando of comandos) aplicar(comando);
  // Os primeiros itens de cada parte, na ordem do catálogo
  for (const secao of atual.secoes) {
    const origem = secao.origem;
    const produtos =
      origem.tipo === 'bloco'
        ? indice.catalogo.produtos.filter((produto) => produto.blocoId === origem.blocoId)
        : produtosDasFontes(indice, indice.catalogo.tipos.flatMap((tipo) => tipo.grupos).find((grupo) => grupo.id === origem.grupoId)?.fontes ?? []);
    for (const produto of produtos.slice(0, ITENS_POR_PARTE)) aplicar({ tipo: 'adicionarItem', secaoId: secao.id, produtoId: produto.id });
  }
  aplicar({ tipo: 'irParaEtapa', etapa: 4 });
  return { ...atual, status: 'pronto' };
}

/** Os cardápios de exemplo do Regra 3: o almoço e o coffee break prontos, e a proposta de um cliente feita do almoço. */
export function cardapiosDeExemplo(catalogo: Catalogo): Cardapio[] {
  const indice = indexarCatalogo(catalogo);
  const almoco = montar(indice, ID_DO_ALMOCO, 'Almoço da diretoria', 80, '2026-11-20T12:00:00.000Z', [
    { tipo: 'escolherServico', servicoId: 'almoco-jantar' },
    { tipo: 'escolherTipo', tipoId: 'almoco-jantar-tipo-2' },
  ]);
  const coffee = montar(indice, ID_DO_COFFEE, 'Coffee break de congresso', 150, '2026-11-22T09:30:00.000Z', [
    { tipo: 'escolherServico', servicoId: 'coffee-break' },
    { tipo: 'escolherTipo', tipoId: 'coffee-break-tipo-1' },
  ]);
  const agora = '2026-11-25T15:00:00.000Z';
  const copia = copiarParaCliente(almoco, { id: ID_DA_PROPOSTA, agora });
  const evento = { ...copia.evento, cliente: 'Ana e Léo' };
  const comCliente: Cardapio = { ...copia, evento, nome: nomeDaProposta(almoco.nome, 'Ana e Léo') };
  const { resumo, convidados } = calcularCardapio(comCliente, indice);
  const proposta: Cardapio = {
    ...comCliente,
    ultimoCalculo: { convidados, subtotal: resumo.subtotal, total: resumo.preco, porConvidado: resumo.porConvidado, calculadoEm: agora },
  };
  return [almoco, coffee, proposta];
}

/** O cardápio do segundo buffet (o que o admin vê ao escolher "Buffet Sabor & Arte" no seletor). */
export function cardapiosDoBuffetDeExemplo(catalogo: Catalogo): Cardapio[] {
  const indice = indexarCatalogo(catalogo);
  return [
    montar(indice, ID_DO_CARDAPIO_DO_BUFFET, 'Coffee do Sabor & Arte', 60, '2026-11-18T10:00:00.000Z', [
      { tipo: 'escolherServico', servicoId: 'coffee-break' },
      { tipo: 'escolherTipo', tipoId: 'coffee-break-tipo-2' },
    ]),
  ];
}
