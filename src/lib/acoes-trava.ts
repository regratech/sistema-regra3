// A trava que o administrador põe na ação do método — num lugar só.
//
// A regra, na palavra do dono do produto: numa ação travada pelo admin, o
// usuário só troca o STATUS. Não edita, não oculta e não exclui.
//
// Por que um arquivo em vez de repetir o `if` nas telas: as duas telas que
// mostram checklist (evento e operação) chegaram a ler o MESMO campo de dois
// jeitos opostos — uma tratava `editable` ausente como "editável", a outra como
// "travada". Com a regra em dois lugares, corrigir um não corrigia o outro, e é
// assim que um furo sobrevive a três revisões.
//
// Isto aqui é a CAMADA DE TELA: ela decide o que aparece desabilitado. Quem
// impede de verdade é o banco (trigger `calendario.acao_trava_do_admin`), porque
// esconder o botão nunca foi trava — é enfeite.

/**
 * O bastante de uma ação para decidir a trava. Serve para a ação de evento
 * (`calendario.actions`) e para a de operação (`calendario.operacao_acoes`),
 * que têm estas três colunas com o mesmo significado.
 */
export interface AcaoTravavel {
  /** O admin deixou o usuário mexer no conteúdo? */
  editable?: boolean | null;
  /** O usuário pode tirar esta ação do checklist? */
  hideable?: boolean | null;
  /** Foi o próprio buffet que criou esta ação? */
  is_user_created?: boolean | null;
}

/**
 * Ausente conta como TRAVADA, de propósito.
 *
 * As colunas são `not null default true` e todas as consultas trazem a linha
 * inteira, então na prática isto não muda nada hoje. Muda no dia em que algum
 * caminho novo esquecer a coluna: nesse dia a ação do método aparece travada
 * (chato, visível, reclamado na hora) em vez de aparecer liberada (silencioso,
 * e o método vira rascunho na mão de 1.900 clientes).
 */
export const travadaPeloAdmin = (a: AcaoTravavel): boolean => a.editable !== true;

/** Ação que o próprio buffet criou: é dele, a trava do método não a alcança. */
export const acaoDaCasa = (a: AcaoTravavel): boolean => a.is_user_created === true;

/** Pode mexer no conteúdo (texto, prazo do método)? */
export const podeEditarConteudo = (a: AcaoTravavel, isAdmin: boolean): boolean =>
  isAdmin || acaoDaCasa(a) || !travadaPeloAdmin(a);

/**
 * Pode tirar do checklist?
 *
 * A trava manda no ocultar. Antes eram dois interruptores independentes, e o
 * estado normal do banco era `editable=false` COM `hideable=true`: o usuário não
 * conseguia mudar o texto da ação obrigatória, mas desligava o "Visível" e ela
 * sumia — o mesmo efeito de excluir, pela porta dos fundos.
 */
export const podeOcultar = (a: AcaoTravavel, isAdmin: boolean): boolean =>
  isAdmin || acaoDaCasa(a) || (!travadaPeloAdmin(a) && a.hideable !== false);

/**
 * Pode excluir de vez? Só o que é da casa (e o admin, que manda no método).
 *
 * Sem conferir a trava de novo aqui, de propósito: quem é da casa é da casa. A
 * versão anterior exigia também `!travadaPeloAdmin(a)` e ficava MAIS restrita
 * que o banco — o trigger libera a ação do buffet antes de olhar o cadeado. Duas
 * regras diferentes para a mesma pergunta é como um furo nasce.
 */
export const podeExcluirAcao = (a: AcaoTravavel, isAdmin: boolean): boolean =>
  isAdmin || acaoDaCasa(a);

/**
 * O que o usuário pode gravar numa ação TRAVADA.
 *
 * É o preenchimento da execução — de quem faz o trabalho —, não o método:
 * status, responsável, notas e as colunas personalizadas. `delivery_date` entra
 * porque ela é DERIVADA da data do evento: quando o buffet muda a data, a tela
 * recalcula a entrega de todas as ações, e travar esta coluna congelaria a data
 * errada na ação obrigatória. O número do método (`days_to_delivery`) fica de
 * fora, protegido aqui e no banco.
 */
export const CAMPOS_DA_EXECUCAO = [
  'status', 'responsible', 'responsavel_usuario_id', 'notes', 'campos_extras', 'delivery_date',
] as const;

/** Este campo pode ser gravado mesmo com a ação travada? */
export const campoDaExecucao = (campo: string): boolean =>
  (CAMPOS_DA_EXECUCAO as readonly string[]).includes(campo);
