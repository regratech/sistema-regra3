// A ordem do checklist — quem decide é gente, não a data.
//
// Antes esta regra não existia: a consulta trazia as ações por
// `days_to_delivery` e pronto. O efeito prático era que mexer na data de UMA
// ação mudava o lugar dela (e, quando ela era a de prazo mais distante, o lugar
// do BLOCO inteiro). Quem estava montando o cronograma via a linha fugir
// enquanto digitava.
//
// Agora a posição mora em duas colunas de `calendario.actions`:
//   `category_order` — o bloco de etapa ("Criação de cardápio exclusivo" antes
//     de "Criação da ativação de venda"). Todas as ações do bloco levam o mesmo
//     número. Só o administrador mexe: a sequência do método é dele.
//   `sort_order`     — a ação dentro do bloco. O administrador mexe em
//     qualquer uma; o buffet, só nas que ele mesmo criou (podendo encaixá-las
//     entre as do método, que é o ponto).
//
// Este arquivo é só decisão — nada de Supabase, nada de React. É o que permite
// testar a ordenação sem subir tela nem banco.
import type { ColunaPersonalizada } from '@/lib/colunas-store';
import { acaoDaCasa, type AcaoTravavel } from '@/lib/acoes-trava';

/**
 * Espaço entre uma posição e a seguinte.
 *
 * Numerar de 10 em 10 (e não 1, 2, 3) deixa buraco entre as linhas: a ação que
 * o buffet cria entra no fim do bloco, e a que a propagação do admin repõe
 * encontra lugar, sem precisar renumerar o bloco inteiro a cada inserção.
 */
export const PASSO_DA_ORDEM = 10;

/** O bastante de uma ação para decidir posição. Serve à linha do banco inteira. */
export interface AcaoOrdenavel extends AcaoTravavel {
  id: string;
  what_to_do: string;
  days_to_delivery?: number | null;
  delivery_date?: string | null;
  status?: string | null;
  responsible?: string | null;
  sort_order?: number | null;
  category_order?: number | null;
  campos_extras?: Record<string, string | number | boolean | null> | null;
}

/** Status na ordem do TRABALHO, não do alfabeto (concluído é o fim da fila). */
const ORDEM_DO_STATUS = ['Pendente', 'Iniciado', 'Concluído'];

// ── Mover e numerar ───────────────────────────────────────────────────────

/**
 * Tira o item da posição `de` e o encaixa na posição `para`.
 *
 * É a conta tanto do arrastar quanto das setas do diálogo de ordenar — uma só,
 * para as duas portas não discordarem sobre o que "mover para cima" significa.
 */
export function moverItem<T>(lista: readonly T[], de: number, para: number): T[] {
  const nova = [...lista];
  if (de < 0 || para < 0 || de >= nova.length || para >= nova.length || de === para) return nova;
  const [movido] = nova.splice(de, 1);
  nova.splice(para, 0, movido);
  return nova;
}

/** A lista já reordenada vira posições para gravar. */
export function numerarOrdem(ids: readonly string[]): Array<{ id: string; ordem: number }> {
  return ids.map((id, i) => ({ id, ordem: (i + 1) * PASSO_DA_ORDEM }));
}

/** Posição de uma ação nova: o fim do bloco. */
export function proximaOrdemNoBloco(acoesDoBloco: readonly AcaoOrdenavel[]): number {
  const maior = acoesDoBloco.reduce((m, a) => Math.max(m, a.sort_order ?? 0), 0);
  return maior + PASSO_DA_ORDEM;
}

/** Posição de um bloco novo: o fim da tela, nunca o topo. */
export function proximaOrdemDeBloco(acoes: readonly AcaoOrdenavel[]): number {
  return acoes.reduce((m, a) => Math.max(m, a.category_order ?? 0), 0) + 1;
}

// ── Quem pode mover o quê ─────────────────────────────────────────────────

/**
 * Pode arrastar ESTA ação?
 *
 * O administrador, qualquer uma — a sequência do método é decisão dele. O
 * buffet, só as que ele mesmo criou: "fazer faxina" ele posiciona onde quiser,
 * inclusive no meio das ações do método; o que é do método, ele não remaneja.
 *
 * Note que o alvo do arrasto não tem essa restrição: a ação da casa pode ser
 * SOLTA entre duas ações do admin. O que se protege é quem é levantado, não
 * quem é ultrapassado.
 */
export const podeArrastarAcao = (a: AcaoTravavel, isAdmin: boolean): boolean =>
  isAdmin || acaoDaCasa(a);

// ── Ordenar por uma coluna (o clique no cabeçalho) ────────────────────────

export type Direcao = 'asc' | 'desc';

/** Qual coluna está mandando na ordem deste bloco agora. */
export interface OrdenacaoDoBloco {
  colunaId: string;
  direcao: Direcao;
}

const vazio = (v: unknown): boolean => v === null || v === undefined || v === '';

/** O valor que a coluna mostra, no tipo que dá para comparar. */
function valorDaColuna(
  a: AcaoOrdenavel,
  c: Pick<ColunaPersonalizada, 'id' | 'chave'>,
): string | number | boolean | null | undefined {
  switch (c.chave) {
    case 'what_to_do': return a.what_to_do;
    case 'responsavel': return a.responsible;
    case 'dias': return a.days_to_delivery;
    case 'data': return a.delivery_date;
    case 'status': {
      const i = ORDEM_DO_STATUS.indexOf(a.status ?? '');
      return i < 0 ? ORDEM_DO_STATUS.length : i;
    }
    default: return (a.campos_extras ?? {})[c.id];
  }
}

/** Compara dois valores JÁ PREENCHIDOS (o vazio é tratado fora daqui). */
function compararCheios(x: unknown, y: unknown): number {
  if (typeof x === 'number' && typeof y === 'number') return x - y;
  if (typeof x === 'boolean' || typeof y === 'boolean') return (x ? 1 : 0) - (y ? 1 : 0);
  // `numeric` para "Ação 2" vir antes de "Ação 10"; `base` para acento e caixa
  // não criarem uma segunda ordem alfabética.
  return String(x).localeCompare(String(y), 'pt-BR', { sensitivity: 'base', numeric: true });
}

/**
 * Ordena as ações de UM bloco por uma coluna.
 *
 * Célula vazia vai sempre para o fim, nas duas direções: inverter a ordem é
 * pedido para ver o maior primeiro, não para encher a tela de linha em branco.
 */
export function ordenarPorColuna(
  acoes: readonly AcaoOrdenavel[],
  coluna: Pick<ColunaPersonalizada, 'id' | 'chave'>,
  direcao: Direcao = 'asc',
): AcaoOrdenavel[] {
  const sinal = direcao === 'asc' ? 1 : -1;
  return [...acoes].sort((a, b) => {
    const x = valorDaColuna(a, coluna);
    const y = valorDaColuna(b, coluna);
    if (vazio(x) || vazio(y)) return (vazio(x) ? 1 : 0) - (vazio(y) ? 1 : 0);
    return sinal * compararCheios(x, y);
  });
}

/** A próxima direção do clique no mesmo cabeçalho (sobe → desce → sobe). */
export const proximaDirecao = (atual: OrdenacaoDoBloco | null, colunaId: string): Direcao =>
  atual?.colunaId === colunaId && atual.direcao === 'asc' ? 'desc' : 'asc';
