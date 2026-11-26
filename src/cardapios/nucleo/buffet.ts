import { z } from 'zod';

/**
 * Textos dos modelos de proposta (seção 5.6; a aba "Textos padrão" saiu no Plano 6): os textos que todo cardápio
 * recebe na primeira escolha do modelo e muda no passo 6. Nome, logo, contatos, cidade, história, "Sobre nós" e
 * condições são de cada cardápio (passos 1 e 6).
 */
export const meuBuffetSchema = z.object({
  /** Frase da capa. */
  frase: z.string(),
  /** Página "Saudação"; {cliente} vira o nome do cliente. */
  saudacao: z.string(),
  /** "Proposta válida por N dias a contar da data de envio." */
  validadeDias: z.number().int().min(1),
  /** Página "Investimento". */
  formaPagamento: z.string(),
  /** Abertura da página "Adicionais". */
  textoAdicionais: z.string(),
});
export type MeuBuffet = z.infer<typeof meuBuffetSchema>;

/**
 * Valores iniciais: textos dos modelos de proposta da Regra 3 (Modelo 01: capa, saudação, investimento e
 * adicionais; conferidos com o texto do Modelo 03). A forma de pagamento é exemplo nos modelos, então começa vazia
 * e o exemplo vira dica do campo.
 */
export const BUFFET_PADRAO: MeuBuffet = {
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

/** Dicas dos campos: exemplos e orientações dos modelos, que não vão para a proposta. */
export const DICAS_BUFFET = {
  nome: 'Nome do buffet/chef',
  instagram: '@seuinstagram',
  telefone: '(00) 0000-1111',
  historia:
    'Descrever pontos como: tempo de experiência, história com a gastronomia, tipos de serviços já realizados, empresas/pessoas que já atendeu. Demonstrar proximidade, conhecimento e experiência.',
  saudacao: 'Escreva {cliente} onde deve entrar o nome do cliente.',
  formaPagamento: 'Como o cliente paga (aparece na página Investimento).',
} as const;
