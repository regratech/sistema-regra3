// A cor do retângulo da ação, num lugar só.
//
// Eram quatro cópias da mesma decisão (calendário, operação e as duas telas de
// Próximas Ações) e elas já discordavam entre si. Com a regra repetida, mexer
// numa tela deixava as outras para trás — e cor é linguagem: a mesma ação não
// pode ser amarela numa tela e vermelha na outra.
//
// O ATRASO ENTRA NA COR. Até aqui a linha olhava só o status, e a data vencida
// aparecia apenas em vermelho no texto — trocar a data por uma futura não
// mudava nada no retângulo, o que fazia a tela parecer travada. Agora a linha
// acompanha o prazo, que é o que o comentário antigo do código já prometia
// ("vermelho SÓ quando Pendente e vencido").
//
// Quem decide se a ação está atrasada é QUEM CHAMA, mas a conta é a mesma nas
// quatro telas: NÃO CONCLUÍDA e com a entrega vencida.
//
// Repare que esse critério é diferente do que escolhe a COLUNA "Atrasado" do
// quadro, que só aceita Pendente. É de propósito: a coluna é um lugar onde a
// ação mora (e para onde ela é arrastada), a cor é um aviso de prazo. Uma ação
// "Iniciada" e vencida continua na coluna "Iniciado" — mas fica tijolo, porque
// o prazo estourou do mesmo jeito.

/**
 * ATRASADA: não concluída e com a entrega vencida. Uma regra só, para o app
 * inteiro.
 *
 * Existiam SETE contas de atraso espalhadas, em duas famílias. As telas de
 * detalhe e os contadores usavam esta; a coluna "Atrasado" do quadro, a cor da
 * data e o calendário exigiam status "Pendente" — então uma ação Iniciada e
 * vencida era atrasada num canto da tela e não era no canto ao lado. Alguém
 * tinha começado a fazer a tarefa e o sistema parava de cobrar o prazo, o que
 * não é o que "atrasado" quer dizer para quem toca o buffet.
 *
 * `hoje` entra por parâmetro (formato 'yyyy-MM-dd', data LOCAL): quem chama já
 * o calcula uma vez por render, e receber de fora deixa a função testável sem
 * depender do relógio.
 */
export const acaoAtrasada = (
  status: string,
  entrega: string | null | undefined,
  hoje: string,
): boolean => status !== 'Concluído' && !!entrega && entrega < hoje;

/** As quatro colunas do quadro, na ordem em que aparecem. */
export const COLUNAS_DO_QUADRO = ['Atrasado', 'Pendente', 'Iniciado', 'Concluído'] as const;
export type ColunaDoQuadro = (typeof COLUNAS_DO_QUADRO)[number];

/**
 * ONDE A AÇÃO MORA no quadro (e nos grupos da lista). Diferente de `acaoAtrasada`,
 * e a diferença não é detalhe: é o que faz o arrastar funcionar.
 *
 * "Atrasado" é a única coluna que não é um status. Ela é um apelido para
 * "Pendente e vencido" — ou seja, empresta cartões só da coluna Pendente.
 * Quem já COMEÇOU a tarefa mora em "Iniciado", vencida ou não.
 *
 * Por que tem de ser assim: arrastar um cartão de "Atrasado" para "Iniciado"
 * grava status='Iniciado', mas a data continua vencida. Se a moradia usasse a
 * conta ampla do aviso, o cartão voltaria na hora para "Atrasado" e o arrastar
 * pareceria não funcionar — foi exatamente o que aconteceu quando as duas
 * contas viraram uma só.
 *
 * O ATRASO NÃO SE PERDE nesse cartão: ele continua tijolo, com a data em
 * vermelho e o selo de atrasado, porque isso sai de `acaoAtrasada`. Moradia
 * responde "onde está"; aviso responde "está devendo alguma coisa".
 */
export function colunaDoQuadro(
  status: string,
  entrega: string | null | undefined,
  hoje: string,
): ColunaDoQuadro {
  if (status === 'Concluído') return 'Concluído';
  if (status === 'Iniciado') return 'Iniciado';
  // Sobra Pendente (e qualquer status estranho, que cai aqui em vez de sumir).
  return acaoAtrasada(status, entrega, hoje) ? 'Atrasado' : 'Pendente';
}

/**
 * O status que uma coluna representa, para quando o cartão é SOLTO nela.
 *
 * "Atrasado" não é status: soltar lá quer dizer "devolve para Pendente".
 */
export const statusDaColuna = (coluna: ColunaDoQuadro): string =>
  coluna === 'Atrasado' ? 'Pendente' : coluna;

/** Situação da ação para efeito de COR. Derivada, nunca gravada. */
export type SituacaoDaAcao = 'concluida' | 'atrasada' | 'pendente' | 'iniciada';

export function situacaoDaAcao(status: string, atrasada: boolean): SituacaoDaAcao {
  // Concluído vem primeiro: entregue é entregue, ainda que fora do prazo. A cor
  // vermelha existe para dizer "isto ainda te deve alguma coisa".
  if (status === 'Concluído') return 'concluida';
  if (atrasada) return 'atrasada';
  if (status === 'Iniciado') return 'iniciada';
  return 'pendente';
}

const CLASSES: Record<SituacaoDaAcao, string> = {
  concluida: 'row-concluido',
  atrasada: 'row-atrasado',
  // Iniciada fica sem cor: é a linha "normal", o trabalho está andando.
  iniciada: '',
  pendente: 'row-pendente',
};

/**
 * A classe CSS do retângulo da ação (ver `.row-*` em src/index.css).
 *
 * `atrasada` vem de fora porque cada tela já tem a sua conta de prazo — e é
 * essa mesma conta que pinta a data. Passar `false` dá a cor só por status,
 * que é o que o quadro (kanban) quer: lá a coluna "Atrasado" já diz o que a
 * cor diria, e pintar o cartão de vermelho dentro dela é dizer duas vezes.
 */
export const classeDaLinha = (status: string, atrasada: boolean): string =>
  CLASSES[situacaoDaAcao(status, atrasada)];
