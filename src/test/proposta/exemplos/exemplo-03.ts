// Trazido do gerador de cardápios em 16/10/2026 (src/dev/exemplo-03.ts): lá era da bancada de modelos; aqui só os testes usam.
/**
 * Proposta de exemplo do Modelo 03 na bancada, com o conteúdo de exemplo do arquivo da Regra 3 (textos da análise,
 * docs/superpowers/specs/modelos/modelo-03.md). Só a bancada usa este arquivo; o app não.
 */
import type { DadosProposta, MomentoNaProposta } from '@/proposta/nucleo/dados';
import { BASE_DOS_EXEMPLOS, itensDeExemplo, momentoDeExemplo } from '@/test/proposta/exemplos/exemplos-base';

/**
 * Os quatro itens da caixa "VEGGIE" do original. No app, a caixa mostra os itens marcados com o selo veggie, que
 * também aparecem na lista do momento deles; aqui eles entram no fim do Lanche da madrugada, a coluna com mais
 * espaço, para a caixa e as páginas de cardápio ficarem como no original.
 */
function comOsItensDaCaixaVeggie(momento: MomentoNaProposta): MomentoNaProposta {
  const [primeira, ...outras] = momento.partes;
  const veggies = itensDeExemplo('veggie', ['Caponata', 'Mini quiche', 'Skordalia', 'Dolmadhes']).map((item) => ({ ...item, selos: ['veggie' as const] }));
  return { ...momento, partes: [{ ...primeira, itens: [...primeira.itens, ...veggies] }, ...outras] };
}

export const MOMENTOS_DO_MODELO_03: MomentoNaProposta[] = [
  momentoDeExemplo(
    'coquetel',
    'Coquetel volante',
    [
      [
        'Coquetel volante',
        [
          'Espetinho de figo com salame',
          'Mini quiche de damasco com creme branco',
          'Mini quiche de tomate seco com alho poro',
          'Mini quiche de banana, queijo e canela',
          'Coxinha cremosa com barbecue',
          'Bodas de mandioca com carne seca',
          'Espetinho franbacon ao molho tártaro',
          'Camarão crocante com molho picante',
        ],
      ],
    ],
    {
      fotos: [
        { arquivo: '', legenda: 'Camarão crocante com molho picante' },
        { arquivo: '', legenda: 'Mini quiche de damasco com creme branco' },
      ],
    },
  ),
  momentoDeExemplo(
    'ilha',
    'Ilha gastronômica',
    [
      [
        'Ilha gastronômica',
        [
          'Pão Italiano',
          'Focaccia de ervas',
          'Grissinis e crostinis',
          'Carpaccio de filé com molho de alcaparras',
          'Trio de bruchettas',
          'Terrine de salame com damasco',
          'Lascas de parmesão com caramelo de aceto balsâmico',
        ],
      ],
    ],
    {
      descricao:
        'Experiência gastronômica, repleta de variedade onde os sabores se encontram. Ofereça uma experiência única aos convidados, promovendo momentos memoráveis.',
    },
  ),
  momentoDeExemplo(
    'jantar',
    'Jantar franco-americano',
    [
      ['ENTRADA', ['Mix de verdes com manga, gorgonzola ao molho mostarda.', 'Salada caprese.']],
      ['ACOMPANHAMENTOS', ['Risoto de aspargos.', 'Batatas bravas.']],
      ['CARNE', ['Medalhão de mignon ao molho madeira.']],
    ],
    {
      descricao:
        'O jantar franco-americano oferece personalização e liberdade aos convidados, permitindo que escolham como servir o seu prato, tornando a experiência agradável e harmoniosa.',
    },
  ),
  momentoDeExemplo('sobremesa', 'Sobremesa', [['Sobremesa', ['Carpaccio de frutas', 'Cheesecake com calda de frutas vermelhas', 'Mini brownie', 'Sorvete de pistache']]], {
    descricao:
      'Delicie-se com nossas irresistíveis criações de confeitaria, onde cada doce é uma obra-prima de sabor e textura, garantindo prazer e satisfação em cada colherada.',
  }),
  comOsItensDaCaixaVeggie(
    momentoDeExemplo('lanche', 'Lanche da madrugada', [['Lanche da madrugada', ['Mini cheeseburguer', 'Milkshake de Ovomaltine']]], {
      descricao:
        'Surpreenda seus convidados com um lanche da madrugada repleto de sabores e energia, mantendo a festa animada até o último momento.',
    }),
  ),
  momentoDeExemplo('saida', 'Saída', [['Saída', ['Café no samovar', 'Petit four', 'Trio de brigadeiro de colher']]], {
    descricao:
      'A mesa de saída traz aos convidados uma despedida acolhedora e atenciosa, para desfrutarem de um momento final de sabor e conforto antes de deixarem a festa.',
  }),
  momentoDeExemplo(
    'bebidas',
    'Bebidas',
    [
      ['SEM ÁLCOOL', ['Água natural e com gás', 'Refrigerante normal e zero', 'Suco de abacaxi com gengibre', 'Suco de melancia com canela']],
      ['COM ÁLCOOL', ['Vinho tinto X', 'Whisky X', 'Cerveja X']],
    ],
    { observacao: 'Bebidas alcoólicas são fornecidas pelo cliente.' },
  ),
];

export const EXEMPLO_03: DadosProposta = {
  ...BASE_DOS_EXEMPLOS,
  buffet: { ...BASE_DOS_EXEMPLOS.buffet, instagram: '@seuinstagramaqui' },
  // O original só tem os rótulos de O evento, sem valores.
  evento: { ...BASE_DOS_EXEMPLOS.evento, cliente: '', data: '' },
  sobreNos: {
    ...BASE_DOS_EXEMPLOS.sobreNos,
    // No original, a quebra depois de "serviço" é digitada.
    texto:
      'Para que conheça um pouco mais sobre a entrega do nosso serviço\ne condições da contratação, selecionamos pontos importantes para melhorar a nossa comunicação e relacionamento.',
  },
  momentos: MOMENTOS_DO_MODELO_03,
};
