// Os dados de mentira da prévia dos cardápios (harness-cardapios.html): três cardápios prontos (o almoço no Modelo 01 completo,
// o coffee e o bar no Modelo Bar) e duas propostas de cliente (uma completa, com adicionais, e uma nova, sem nada),
// montados com os comandos de verdade sobre o catálogo real, mais um segundo buffet para o admin "ver como buffet".
// As fotos e os logos são os PNG de __harness_cardapios_imagens.ts (o harness grava os bytes no servidor em memória).
// Puro (sem React, sem rede e sem node:): o harness e o teste src/test/cardapios-harness.test.ts usam este arquivo.
import { BIBLIOTECA_DE_ADICIONAIS_INICIAL } from '@/cardapios/nucleo/adicionais';
import { BUFFET_PADRAO } from '@/cardapios/nucleo/buffet';
import { calcularCardapio } from '@/cardapios/nucleo/calculo/cardapio';
import { indexarCatalogo, produtosDasFontes, type IndiceCatalogo } from '@/cardapios/nucleo/catalogo';
import { aplicarComando } from '@/cardapios/nucleo/comandos/aplicar';
import type { Comando } from '@/cardapios/nucleo/comandos/tipos';
import { copiarParaCliente, nomeDaProposta } from '@/cardapios/nucleo/copia-para-cliente';
import { criarCardapio } from '@/cardapios/nucleo/criar-cardapio';
import type { Cardapio, Catalogo } from '@/cardapios/nucleo/modelo';
import { titulosDaEstrutura } from '@/cardapios/nucleo/proposta/momentos';
import { FOTO_FRIA, FOTO_QUENTE } from './__harness_cardapios_imagens';

export const ID_DO_ALMOCO = 'demo-almoco';
export const ID_DO_COFFEE = 'demo-coffee';
export const ID_DO_BAR = 'demo-bar';
export const ID_DA_PROPOSTA = 'demo-proposta';
/** A proposta de cliente recém-criada (só a cópia do almoço): serve para passar pelo passo Cliente. */
export const ID_DA_PROPOSTA_NOVA = 'demo-proposta-nova';
export const ID_DO_CARDAPIO_DO_BUFFET = 'demo-buffet-cardapio';
export const BUFFET_DE_EXEMPLO = { empresa_id: 'buffet-sabor', dono_user_id: 'usuario-sabor', nome: 'Buffet Sabor & Arte', email: 'contato@saborearte.example', avatar_url: null };

/** Quantos itens de cada parte entram nos cardápios de exemplo. */
const ITENS_POR_PARTE = 3;

/**
 * Aplica comandos de verdade a um cardápio, um a um, com os ids novos numerados em sequência (o exemplo que não passa pelas
 * regras estoura aqui, não na tela).
 */
function criarAplicador(inicial: Cardapio, indice: IndiceCatalogo, agora: string) {
  let sequencia = 0;
  const contexto = { indice, agora, novoId: () => `${inicial.id}-${++sequencia}` };
  let atual = inicial;
  return {
    atual: () => atual,
    aplicar: (...comandos: readonly Comando[]) => {
      for (const comando of comandos) {
        const resultado = aplicarComando(atual, comando, contexto);
        if (!resultado.ok) throw new Error(`Exemplo "${inicial.nome}": ${comando.tipo}: ${(resultado as { erro: string }).erro}`);
        atual = resultado.cardapio;
      }
    },
  };
}

/** As fotos de cada modelo (os ids dos espaços do manifesto) e o que mais o modelo pede para ficar completo. */
const ESPACOS_DE_FOTO: Record<string, readonly string[]> = {
  'modelo-01': ['capa', 'historia', 'saudacao1', 'saudacao2', 'saudacao3', 'evento', 'investimento', 'sobreNos'],
  'modelo-02': [],
  'modelo-bar': ['capa', 'evento'],
};

/**
 * O modelo escolhido com as fotos nos espaços do modelo e nos três primeiros espaços de cada título do cardápio, duas
 * fotos que se alternam (a quente e a fria), para dar para ver foto na prévia e na impressão.
 */
function comModelo(modeloId: string, indice: IndiceCatalogo, cardapio: Cardapio): Comando[] {
  const comandos: Comando[] = [{ tipo: 'escolherTemplate', templateId: modeloId, buffet: BUFFET_PADRAO }];
  (ESPACOS_DE_FOTO[modeloId] ?? []).forEach((espaco, i) => comandos.push({ tipo: 'definirFotoProposta', espaco, arquivo: i % 2 === 0 ? FOTO_QUENTE : FOTO_FRIA }));
  titulosDaEstrutura(cardapio, indice).forEach((titulo, t) => {
    for (let posicao = 0; posicao < 3; posicao++) comandos.push({ tipo: 'definirFotoMomento', momentoId: titulo.id, posicao, arquivo: (t + posicao) % 2 === 0 ? FOTO_QUENTE : FOTO_FRIA });
    if (t === 0) comandos.push({ tipo: 'definirMomento', momentoId: titulo.id, campo: 'chamada', valor: 'O MOMENTO MAIS ESPERADO DA FESTA!' });
  });
  return comandos;
}

function montar(indice: IndiceCatalogo, id: string, nome: string, convidados: number, agora: string, comandos: readonly Comando[], modeloId: string | null = null): Cardapio {
  const { aplicar, atual: cardapioAtual } = criarAplicador(criarCardapio({ id, nome, agora, convidados }, indice.catalogo.regras), indice, agora);
  aplicar(...comandos);
  // Os primeiros itens de cada parte, na ordem do catálogo
  for (const secao of cardapioAtual().secoes) {
    const origem = secao.origem;
    const produtos =
      origem.tipo === 'bloco'
        ? indice.catalogo.produtos.filter((produto) => produto.blocoId === origem.blocoId)
        : produtosDasFontes(indice, indice.catalogo.tipos.flatMap((tipo) => tipo.grupos).find((grupo) => grupo.id === origem.grupoId)?.fontes ?? []);
    for (const produto of produtos.slice(0, ITENS_POR_PARTE)) aplicar({ tipo: 'adicionarItem', secaoId: secao.id, produtoId: produto.id });
  }
  if (modeloId) aplicar(...comModelo(modeloId, indice, cardapioAtual()));
  aplicar({ tipo: 'irParaEtapa', etapa: 4 });
  return { ...cardapioAtual(), status: 'pronto' };
}

/** Os cardápios de exemplo do Regra 3: o almoço (Modelo 01 completo), o coffee break e o bar (Modelo Bar), e as propostas feitas do almoço. */
export function cardapiosDeExemplo(catalogo: Catalogo): Cardapio[] {
  const indice = indexarCatalogo(catalogo);
  const almoco = montar(
    indice, ID_DO_ALMOCO, 'Almoço da diretoria', 80, '2026-11-20T12:00:00.000Z',
    [{ tipo: 'escolherServico', servicoId: 'almoco-jantar' }, { tipo: 'escolherTipo', tipoId: 'almoco-jantar-tipo-2' }],
    'modelo-01',
  );
  const coffee = montar(indice, ID_DO_COFFEE, 'Coffee break de congresso', 150, '2026-11-22T09:30:00.000Z', [
    { tipo: 'escolherServico', servicoId: 'coffee-break' },
    { tipo: 'escolherTipo', tipoId: 'coffee-break-tipo-1' },
  ]);
  const bar = montar(
    indice, ID_DO_BAR, 'Bar do casamento', 120, '2026-11-23T18:00:00.000Z',
    [{ tipo: 'escolherServico', servicoId: 'coffee-break' }, { tipo: 'escolherTipo', tipoId: 'coffee-break-tipo-2' }],
    'modelo-bar',
  );
  const agora = '2026-11-25T15:00:00.000Z';
  // A proposta completa: cliente e evento preenchidos (passa direto pelo passo Cliente) e dois adicionais do banco, um com texto e foto
  const copia = copiarParaCliente(almoco, { id: ID_DA_PROPOSTA, agora });
  const { aplicar, atual } = criarAplicador({ ...copia, nome: nomeDaProposta(almoco.nome, 'Ana e Léo') }, indice, agora);
  const [primeiro, segundo] = BIBLIOTECA_DE_ADICIONAIS_INICIAL.adicionais;
  aplicar(
    { tipo: 'definirConvidados', convidados: 80 },
    { tipo: 'definirEvento', campo: 'cliente', valor: 'Ana e Léo' },
    { tipo: 'definirEvento', campo: 'telefone', valor: '(19) 98888-1234' },
    { tipo: 'definirEvento', campo: 'email', valor: 'ana.leo@exemplo.com' },
    { tipo: 'definirEvento', campo: 'tipoEvento', valor: 'Casamento' },
    { tipo: 'definirEvento', campo: 'data', valor: '2027-03-20' },
    { tipo: 'definirEvento', campo: 'horario', valor: '19:00' },
    { tipo: 'definirEvento', campo: 'horarioFim', valor: '23:30' },
    { tipo: 'definirEvento', campo: 'local', valor: 'Espaço Jardim das Palmeiras' },
    { tipo: 'definirEvento', campo: 'cidade', valor: 'Campinas' },
    { tipo: 'escolherAdicional', adicional: primeiro, usar: true },
    { tipo: 'escolherAdicional', adicional: segundo, usar: true },
    { tipo: 'definirAdicionalProposta', secaoId: primeiro.id, campo: 'descricao', valor: 'Servido na hora, ao lado da pista, por dois atendentes.' },
    { tipo: 'definirAdicionalProposta', secaoId: primeiro.id, campo: 'foto', valor: FOTO_FRIA },
  );
  const { resumo, convidados } = calcularCardapio(atual(), indice);
  const proposta: Cardapio = {
    ...atual(),
    ultimoCalculo: { convidados, subtotal: resumo.subtotal, total: resumo.preco, porConvidado: resumo.porConvidado, calculadoEm: agora },
  };
  // A proposta nova: só a cópia do almoço, sem cliente nem convidados (abre no passo Cliente)
  const nova = copiarParaCliente(almoco, { id: ID_DA_PROPOSTA_NOVA, agora });
  return [almoco, coffee, bar, proposta, nova];
}

/** O cardápio do segundo buffet (o que o admin vê ao escolher "Buffet Sabor & Arte" no seletor). */
export function cardapiosDoBuffetDeExemplo(catalogo: Catalogo): Cardapio[] {
  const indice = indexarCatalogo(catalogo);
  return [
    montar(indice, ID_DO_CARDAPIO_DO_BUFFET, 'Coffee do Sabor & Arte', 60, '2026-11-18T10:00:00.000Z', [
      { tipo: 'escolherServico', servicoId: 'coffee-break' },
      { tipo: 'escolherTipo', tipoId: 'coffee-break-tipo-2' },
    ], 'modelo-02'),
  ];
}
