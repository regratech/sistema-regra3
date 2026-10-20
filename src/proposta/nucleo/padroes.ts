/**
 * Textos padrão dos modelos de proposta da Regra 3 que os modelos usam quando a proposta não traz o seu.
 *
 * Trazido do gerador de cardápios em 16/10/2026 (src/core/buffet.ts): só as constantes que os modelos e os testes
 * usam; o `meuBuffetSchema` (zod) e as dicas dos campos ficaram lá, porque são da tela do gerador.
 */

/** Textos dos modelos de proposta (seção 5.6): os que todo cardápio recebe na primeira escolha do modelo. */
export interface TextosPadraoDoBuffet {
  /** Frase da capa. */
  frase: string;
  /** Página "Saudação"; {cliente} vira o nome do cliente. */
  saudacao: string;
  /** "Proposta válida por N dias a contar da data de envio." */
  validadeDias: number;
  /** Página "Investimento". */
  formaPagamento: string;
  /** Abertura da página "Adicionais". */
  textoAdicionais: string;
}

/**
 * Valores iniciais: textos dos modelos de proposta da Regra 3 (Modelo 01: capa, saudação, investimento e
 * adicionais; conferidos com o texto do Modelo 03). A forma de pagamento é exemplo nos modelos, então começa vazia
 * e o exemplo vira dica do campo.
 */
export const BUFFET_PADRAO: TextosPadraoDoBuffet = {
  frase: 'Muito mais que comida, são pequenos sonhos em pedaços',
  saudacao: [
    'Olá, {cliente}!',
    '',
    'Agradecemos a oportunidade, será um grande prazer fazer parte do seu evento.',
    '',
    'Preparamos um cardápio com muito carinho para atender às expectativas dos mais diversos gostos.',
    '',
    'Caso tenha qualquer dúvida, estou à sua disposição para esclarecimentos.',
  ].join('\n'),
  validadeDias: 10,
  formaPagamento: '',
  textoAdicionais:
    'Eleve a sua festa com a ilha gastronômica e o bar de coquetéis. Ofereça uma experiência única aos convidados, promovendo momentos memoráveis de sabor e interação.',
};

/** Abertura de "Sobre nós" dos modelos da Regra 3: o começo de cada cardápio, ajustado para o cliente no passo 6. */
export const SOBRE_NOS_PADRAO =
  'Para que conheça um pouco mais sobre a entrega do nosso serviço e condições da contratação, selecionamos pontos importantes para melhorar a nossa comunicação e relacionamento.';

/** As 8 condições dos modelos da Regra 3 (lista com ícones de "Sobre nós"): o começo de cada cardápio. */
export const CONDICOES_PADRAO: readonly string[] = [
  'Estamos à disposição para qualquer tipo de esclarecimento e negociação.',
  'Garantimos a melhor qualidade de nossos produtos.',
  'O Buffet calcula os garçons para comidas, cerveja, água, suco e refrigerante, tendo outras bebidas aconselhamos acréscimo de mais garçons.',
  'Crianças acima de 8 anos pagam o valor integral.',
  'Será de responsabilidade do contratante: quebras e danos materiais, assim como o pagamento se exceder o número total de convidados.',
  'O número menor de convidados presentes em relação ao contratado não resulta em reembolso do valor.',
  'Serão cobradas horas extras para o pessoal em serviço, a partir de 7 horas de festa.',
  'A data somente será reservada com a assinatura do contrato.',
];
