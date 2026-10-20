/**
 * Uma proposta de verdade, montada à mão, para os testes do módulo da proposta (16/10/2026). Os testes que vieram do
 * gerador de cardápios montam as suas; esta é a que o Regra+ vai entregar aos modelos: buffet, evento, três momentos
 * com partes e itens, investimento, dois adicionais e os textos próprios da carta.
 */
import type { DadosProposta, MomentoNaProposta } from '@/proposta/nucleo/dados';
import { dataPorExtenso } from '@/proposta/nucleo/dados';
import { formatarDinheiro } from '@/proposta/nucleo/numeros';
import { CONDICOES_PADRAO, SOBRE_NOS_PADRAO } from '@/proposta/nucleo/padroes';
import { TEXTOS_DOS_MODELOS } from '@/proposta/nucleo/textos-dos-modelos';

const item = (id: string, nome: string, descricao = '', selos: MomentoNaProposta['partes'][number]['itens'][number]['selos'] = []) => ({
  id,
  nome,
  descricao,
  selos,
});

export const MOMENTOS_DA_FIXTURA: MomentoNaProposta[] = [
  {
    id: 'coquetel',
    titulo: 'Coquetel volante',
    horario: 'servido das 19h às 20h30',
    chamada: 'Servido em bandejas pelos nossos atendentes',
    descricao: '',
    observacao: '',
    fotos: [],
    partes: [
      {
        id: 'coquetel-frios',
        titulo: 'Frios',
        itens: [
          item('c1', 'Stick caprese', 'Tomate cereja, muçarela de búfala e manjericão', ['veggie']),
          item('c2', 'Carpaccio', 'Com molho de alcaparras'),
          item('c3', 'Ceviche de tilápia', '', ['semGluten']),
        ],
      },
      {
        id: 'coquetel-quentes',
        titulo: 'Quentes',
        itens: [item('c4', 'Mini quiche de alho-poró', '', ['veggie']), item('c5', 'Coxinha de costela', '', ['favorito']), item('c6', 'Bolinho de bacalhau')],
      },
    ],
  },
  {
    id: 'jantar',
    titulo: 'Jantar',
    horario: 'servido a partir das 21h',
    chamada: '',
    descricao: 'Um jantar franco-americano, para cada convidado montar o seu prato.',
    observacao: 'Opção vegetariana sob consulta.',
    fotos: [],
    partes: [
      { id: 'jantar-entradas', titulo: 'Entradas', itens: [item('j1', 'Salada de folhas com frutas vermelhas', '', ['veggie', 'zeroLactose'])] },
      { id: 'jantar-massas', titulo: 'Massas', itens: [item('j2', 'Sorrentini de ricota', 'Ao molho de tomate fresco'), item('j3', 'Risoto de cogumelos', '', ['veggie'])] },
      { id: 'jantar-carnes', titulo: 'Carnes', itens: [item('j4', 'Filé ao molho madeira'), item('j5', 'Salmão com crosta de ervas', '', ['semGluten'])] },
    ],
  },
  {
    id: 'sobremesa',
    titulo: 'Sobremesa',
    horario: '',
    chamada: '',
    descricao: '',
    observacao: '',
    fotos: [],
    partes: [{ id: 'sobremesa-doces', titulo: 'Doces', itens: [item('s1', 'Pudim de leite'), item('s2', 'Mousse de maracujá'), item('s3', 'Brigadeiro gourmet', '', ['favorito'])] }],
  },
];

/** A proposta inteira, com tudo ligado. `mudar` troca o que o teste precisar. */
export function fixturaDaProposta(mudar: Partial<DadosProposta> = {}): DadosProposta {
  return {
    buffet: { nome: 'Buffet Sabor da Casa', logo: null, instagram: '@sabordacasa', telefone: '(19) 99876-5432' },
    capa: { frase: 'Muito mais que comida, são pequenos sonhos em pedaços', foto: null },
    historia: 'Há 15 anos levamos a cozinha da família para as festas de Campinas e região.',
    saudacao: 'Olá, Mariana!\n\nAgradecemos a oportunidade, será um grande prazer fazer parte do seu evento.',
    evento: {
      cliente: 'Mariana Souza',
      telefone: '(19) 98888-1234',
      email: 'mariana@exemplo.com',
      tipoEvento: 'Casamento',
      data: dataPorExtenso('2026-12-12'),
      horario: '19:00',
      horarioFim: '01:00',
      local: 'Espaço Jardim das Flores',
      tipoRecepcao: 'Coquetel e jantar',
      cerimonial: 'Cerimonial Bem Casados',
      cidade: 'Campinas',
      convidados: '150',
      linhaData: `Campinas, ${dataPorExtenso('2026-10-16')}`,
    },
    momentos: MOMENTOS_DA_FIXTURA,
    investimento: {
      porPessoa: formatarDinheiro(189.9),
      total: formatarDinheiro(28485),
      composicao: `Cardápio ${formatarDinheiro(149.9)} + Paella Espanhola ${formatarDinheiro(25)} + Carrinho de churros ${formatarDinheiro(15)} por pessoa`,
      encargosPct: 15,
      convidados: '150',
      formaPagamento: '30% na assinatura do contrato e o restante em até 5 vezes.',
      validade: 'Proposta válida por 10 dias a contar da data de envio.',
    },
    adicionais: {
      abertura: 'Eleve a sua festa com uma estação gastronômica e um carrinho gourmet.',
      itens: [
        { id: 'estacao-paella', titulo: 'Paella Espanhola', descricao: 'Preparada na hora, na frente dos convidados.', foto: null, porPessoa: formatarDinheiro(25) },
        { id: 'carrinho-churros', titulo: 'Carrinho de churros', descricao: 'Churros recheados de doce de leite e chocolate.', foto: null, porPessoa: formatarDinheiro(15) },
      ],
    },
    sobreNos: { texto: SOBRE_NOS_PADRAO, condicoes: [...CONDICOES_PADRAO] },
    textos: { ...TEXTOS_DOS_MODELOS['modelo-carta'] },
    fotos: {},
    cores: {},
    ...mudar,
  };
}

/** As fotos enviadas são endereços prontos (no Regra+, os do Storage): o apoio devolve o próprio endereço. */
export const APOIO_DA_FIXTURA = { urlDaFoto: (arquivo: string) => arquivo };
