// Trazido do gerador de cardápios em 16/10/2026 (src/dev/exemplos-base.ts): lá era da bancada de modelos; aqui só os testes usam.
/**
 * Partes comuns das propostas de exemplo da bancada de modelos (dev-modelos.html), com o conteúdo de exemplo dos arquivos da
 * Regra 3, para comparar cada modelo com o original. Só a bancada usa este arquivo; o app não.
 */
import { BUFFET_PADRAO, CONDICOES_PADRAO, SOBRE_NOS_PADRAO } from '@/proposta/nucleo/padroes';
import type { DadosProposta, ItemDaProposta, MomentoNaProposta } from '@/proposta/nucleo/dados';

export const itensDeExemplo = (prefixo: string, nomes: readonly string[]): ItemDaProposta[] =>
  nomes.map((nome, i) => ({ id: `${prefixo}-${i + 1}`, nome, descricao: '', selos: [] }));

export function momentoDeExemplo(id: string, titulo: string, partes: [string, readonly string[]][], extras: Partial<MomentoNaProposta> = {}): MomentoNaProposta {
  return {
    id,
    titulo,
    horario: '',
    chamada: '',
    descricao: '',
    observacao: '',
    fotos: [],
    partes: partes.map(([parte, nomes], i) => ({ id: `${id}-${i + 1}`, titulo: parte, itens: itensDeExemplo(`${id}-${i + 1}`, nomes) })),
    ...extras,
  };
}

export const BASE_DOS_EXEMPLOS: Omit<DadosProposta, 'momentos'> = {
  buffet: { nome: 'Nome do buffet/chef', logo: null, instagram: '@seuinstagram', telefone: '(00) 0000-1111' },
  capa: { frase: BUFFET_PADRAO.frase, foto: null },
  historia:
    'Tempo de experiência\nHistória com a gastronomia\nTipos de serviços já realizados\nEmpresas/pessoas que já atendeu\n\nDemonstrar proximidade, conhecimento e experiência.',
  // O Regra+ compila para ES2020 (sem replaceAll): split/join faz o mesmo.
  saudacao:BUFFET_PADRAO.saudacao.split('{cliente}').join('[NOME DO CLIENTE]'),
  evento: {
    cliente: 'Nome do cliente',
    telefone: '',
    email: '',
    tipoEvento: '',
    data: '22 de dezembro de 20...',
    horarioFim: '',
    horario: '',
    local: '',
    tipoRecepcao: '',
    cerimonial: '',
    cidade: 'São Paulo',
    convidados: '',
    linhaData: 'São Paulo, 22 de dezembro de 20...',
  },
  investimento: {
    porPessoa: 'R$ xx,xx',
    total: 'R$ xx,xxx,xx',
    encargosPct: 15,
    convidados: 'XXX',
    formaPagamento: 'xxxxxxxxxx',
    validade: 'Proposta válida por 10 dias a contar da data de envio.',
  },
  adicionais: {
    abertura: BUFFET_PADRAO.textoAdicionais,
    itens: [
      {
        id: 'ilha',
        titulo: 'Ilha gastronômica',
        descricao: 'Experiência gastronômica, repleta de variedade onde os sabores se encontram.',
        foto: null,
        porPessoa: 'R$ 000',
      },
      {
        id: 'bar',
        titulo: 'Bar de coquetéis',
        descricao: 'Transforme a sua festa em um evento inesquecível, encantando os convidados e proporcionando um ambiente animado e elegante.',
        foto: null,
        porPessoa: 'R$ 000',
      },
    ],
  },
  sobreNos: { texto: SOBRE_NOS_PADRAO, condicoes: [...CONDICOES_PADRAO] },
  textos: {},
  fotos: {},
  cores: {},
};

/** Modelo 01: os seis momentos das páginas "Corpo" do arquivo. */
export const MOMENTOS_DO_MODELO_01: MomentoNaProposta[] = [
  momentoDeExemplo(
    'bebidas',
    'Bebidas',
    [
      ['Bebidas sem álcool', ['Água natural e com gás', 'Refrigerante normal e zero', 'Suco de abacaxi com gengibre', 'Suco de melancia com canela']],
      ['Bebidas alcoólicas', ['Vinho tinto X', 'Whisky X', 'Cerveja X']],
    ],
    { observacao: 'Bebidas alcoólicas são fornecidas pelo cliente.' },
  ),
  momentoDeExemplo(
    'coquetel',
    'Coquetel volante',
    [
      ['Itens frios', ['Rolinho de berinjela com tomate seco', 'Stick caprese', 'Terrine de gorgonzola com pera ao vinho', 'Carpaccio com molho de alcaparras']],
      [
        'Itens quentes',
        ['Dadinho de tapioca com geleia de pimenta', 'Kafta com mel de hortelã', 'Mini quiche de brie com damasco', 'Arancini de costela', 'Éclair de alho poró com crisps de parma'],
      ],
    ],
    {
      horario: 'Servido das 18h às 19h20',
      descricao:
        'O coquetel volante, servido em bandejas personalizadas pelos nossos atendentes, leva comodidade e sofisticação à festa, garantindo uma experiência gastronômica única, sem interromper a diversão de seus convidados.',
    },
  ),
  momentoDeExemplo(
    'jantar',
    'Jantar franco-americano',
    [
      ['Entradas', ['Mix de verdes com manga, gorgonzola ao molho mostarda', 'Salada caprese']],
      ['Acompanhamentos', ['Risoto de aspargos', 'Batatas bravas']],
      ['Massa', ['Sorrentini de ricota com carne seca na manteiga de sálvia.']],
      ['Carne', ['Medalhão de mignon ao molho madeira.']],
    ],
    {
      horario: 'Das 19h30 às 21h\nCom 1 hora e meia de duração',
      descricao:
        'O jantar franco-americano oferece personalização e liberdade aos convidados, permitindo que escolham como servir o seu prato, tornando a experiência agradável e harmoniosa.',
    },
  ),
  momentoDeExemplo('sobremesa', 'Sobremesa', [['Sobremesa', ['Carpaccio de frutas', 'Cheesecake com calda de frutas vermelhas', 'Mini brownie', 'Sorvete de pistache']]], {
    horario: 'Das 21h às 22h30',
    chamada: 'O momento mais esperado da festa!',
    descricao:
      'Delicie-se com nossas irresistíveis criações de confeitaria, onde cada doce é uma obra-prima de sabor e textura, garantindo prazer e satisfação em cada colherada.',
  }),
  momentoDeExemplo('lanche', 'Lanche da madrugada', [['Lanche da madrugada', ['Mini cheeseburguer', 'Milkshake de Ovomaltine']]], {
    horario: 'Das 21h às 22h30',
    chamada: 'O momento de repor as energias.',
    descricao:
      'Surpreenda seus convidados com um lanche da madrugada repleto de sabores e energia, mantendo a festa animada até o último momento.',
  }),
  momentoDeExemplo('saida', 'Mesa de saída', [['Mesa de saída', ['Café no samovar', 'Petit four', 'Trio de brigadeiro de colher']]], {
    horario: 'Das 19h30 às 21h\nCom 1 hora e meia de duração',
    chamada: 'Café para finalizar',
    descricao:
      'A mesa de saída traz aos convidados uma despedida acolhedora e atenciosa, para desfrutarem de um momento final de sabor e conforto antes de deixarem a festa.',
  }),
];

