// Trazido do gerador de cardápios em 16/10/2026 (src/dev/exemplo-02.ts): lá era da bancada de modelos; aqui só os testes usam.
/**
 * Proposta de exemplo do Modelo 02 na bancada, com o conteúdo de exemplo do arquivo da Regra 3
 * (docs/superpowers/specs/modelos/modelo-02.md): os seis momentos das páginas O evento e Corpo, e o adicional
 * "Bar de coquetéis". Só a bancada usa este arquivo; o app não.
 */
import type { DadosProposta } from '@/proposta/nucleo/dados';
import { BASE_DOS_EXEMPLOS, momentoDeExemplo } from '@/test/proposta/exemplos/exemplos-base';

export const EXEMPLO_02: DadosProposta = {
  ...BASE_DOS_EXEMPLOS,
  // Na página O evento do modelo, os rótulos estão sem valor; a data aparece na capa.
  evento: { ...BASE_DOS_EXEMPLOS.evento, cliente: '' },
  momentos: [
    momentoDeExemplo('coquetel', 'Coquetel volante', [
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
    ]),
    momentoDeExemplo(
      'ilha',
      'Ilha Gastronômica',
      [
        [
          'Ilha Gastronômica',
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
          'Experiência gastronômica, repleta de variedade onde os sabores se encontram.\nOfereça uma experiência única aos convidados, promovendo momentos memoráveis.',
      },
    ),
    momentoDeExemplo('jantar', 'Jantar', [
      ['Entrada', ['Mix de verdes com manga, gorgonzola ao molho mostarda.', 'Salada caprese.']],
      ['Acompanhamentos', ['Risoto de aspargos.', 'Batatas bravas.']],
      ['Carne', ['Medalhão de mignon ao molho madeira.']],
    ]),
    momentoDeExemplo('sobremesas', 'Sobremesas', [
      ['Sobremesas', ['Carpaccio de frutas', 'Cheesecake com calda de frutas vermelhas', 'Mini brownie', 'Sorvete de pistache']],
    ]),
    momentoDeExemplo('saida', 'Saida', [['Saida', ['Café no samovar', 'Petit four', 'Trio de brigadeiro de colher']]], {
      descricao:
        'A mesa de saída traz aos convidados uma despedida acolhedora e atenciosa, para desfrutarem de um momento final de sabor e conforto antes de deixarem a festa.',
    }),
    momentoDeExemplo(
      'bebidas',
      'Bebidas',
      [
        ['Sem álcool', ['Água natural e com gás', 'Refrigerante normal e zero', 'Suco de abacaxi com gengibre', 'Suco de melancia com canela']],
        ['Com álcool', ['Vinho tinto X', 'Whisky X', 'Cerveja X']],
      ],
      { observacao: 'Bebidas alcoólicas são fornecidas pelo cliente.' },
    ),
  ],
  // O modelo mostra um adicional só e não tem texto de abertura.
  adicionais: {
    abertura: '',
    itens: [
      {
        id: 'bar',
        titulo: 'Bar de coquetéis',
        descricao: 'Transforme a sua festa em um evento inesquecível, encantando os convidados e proporcionando um ambiente animado e elegante.',
        foto: null,
        porPessoa: 'R$ 000',
      },
    ],
  },
};
