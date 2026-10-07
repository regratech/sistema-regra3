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
//   `sort_order`     — a ação dentro do bloco. Pelo arrastar e pelo diálogo,
//     o administrador mexe em qualquer uma; o buffet, só nas que ele mesmo
//     criou (podendo encaixá-las entre as do método, que é o ponto). Pelo
//     clique no cabeçalho (desde 06/10/2026), quem pode ordenar o calendário
//     (dono, admin da equipe, admin) arruma a etapa INTEIRA por uma coluna,
//     ações do método inclusive: ordenar por data é pedir todas por data.
//
// Quem grava é `calendario.ordenar_bloco_evento` (src/lib/ordem-propria.ts):
// no calendário de um buffet ordenar marca a etapa, que deixa de seguir a
// ordem do admin; no calendário do admin ordenar publica para os outros.
//
// A data volta a pesar num ponto só, desde 06/10/2026: a ação NOVA entra no
// lugar do prazo dela (o que vence antes no topo), e não no fim. "Por padrão
// deixa sempre na ordem do mais recente para o mais distante as ações, mesmo
// quando ele cria um ou quando um adm cria" (o dono, 06/10/2026).
//
// Vale em QUALQUER etapa, inclusive na que não está toda em ordem de entrega:
// a nova entra depois da última que vence antes ou no mesmo dia que ela. Até a
// parte 3 a regra só valia na etapa que já estava em ordem de entrega, e na
// outra a nova ia para o fim. Foi o caso da etapa Comercial do dono (tipo
// Social): 45, 45, a de 50 no fim e depois a de 20 também (45, 45, 50, 20),
// porque a etapa já estava fora de ordem. Não há mais essa pré-condição.
//
// A exceção é uma só: a etapa tem uma ordem escolhida de propósito por OUTRA
// coluna (a seta ou a marca no cabeçalho de "O que fazer", "Responsável", da
// entrega ao contrário...). Aí a nova vai para o fim, para não desfazer a
// ordem que alguém acabou de pedir. Ordem feita no arrastar ou no diálogo não
// é exceção: não diz por qual coluna, e a nova entra pelo prazo. Ver
// escolheuOutraColuna e posicaoPelaEntrega.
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
  /** Desempate da vaga atual, igual ao do banco (sort_order, created_at, id). */
  created_at?: string | null;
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

/** A vaga de cada ação hoje, com o mesmo desempate da consulta e do banco. */
function porVagaAtual(a: AcaoOrdenavel, b: AcaoOrdenavel): number {
  const x = a.sort_order ?? Number.POSITIVE_INFINITY;
  const y = b.sort_order ?? Number.POSITIVE_INFINITY;
  if (x !== y) return x < y ? -1 : 1;
  const ca = a.created_at ?? '';
  const cb = b.created_at ?? '';
  if (ca !== cb) return ca < cb ? -1 : 1;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/**
 * A etapa INTEIRA na sequência que o banco vai gravar.
 *
 * Primeiro as ações pedidas, na ordem pedida; depois as que não vieram (as
 * ocultas, que não aparecem na tabela), na ordem em que estavam. É a conta de
 * `calendario.ordenar_bloco_evento`, repetida aqui para a tela já mostrar o
 * número que o banco vai gravar: numerar só as pedidas deixaria a oculta com
 * o número antigo, repetindo o de uma visível até a próxima recarga.
 */
export function sequenciaDoBloco(
  acoesDoBloco: readonly AcaoOrdenavel[],
  idsNaOrdem: readonly string[],
): string[] {
  const doBloco = new Set(acoesDoBloco.map((a) => a.id));
  const pedidas = [...new Set(idsNaOrdem)].filter((id) => doBloco.has(id));
  const vieram = new Set(pedidas);
  const resto = acoesDoBloco
    .filter((a) => !vieram.has(a.id))
    .sort(porVagaAtual)
    .map((a) => a.id);
  return [...pedidas, ...resto];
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

// ── A ordem de entrega ────────────────────────────────────────────────────
//
// Ordem de entrega = o que vence antes primeiro: mais dias antes do evento no
// topo, o que é depois do evento (número negativo) mais embaixo, sem prazo no
// fim e empate pela ordem atual. Em data de entrega é a data mais cedo
// primeiro, que é a mesma ordem. É o que o dono pediu desde o começo
// ("colocar ações na ordem de entrega") e o primeiro clique em "Dias" ou
// "Entrega" (ver valorDaColuna).

/** Prazo que conta para a ordem: número de verdade ou nada. */
const prazoQueConta = (d: number | null | undefined): number | null =>
  typeof d === 'number' && Number.isFinite(d) ? d : null;

/**
 * A etapa está em ordem de entrega? `dias` é o prazo de cada ação NA ORDEM EM
 * QUE A ETAPA ESTÁ (a da tela ou a gravada, quem chama decide).
 *
 * Até a parte 3 era a pergunta antes de encaixar a ação nova (fora de ordem, a
 * nova ia para o fim). Desde a parte 4 a nova entra pelo prazo em qualquer
 * etapa e a pergunta saiu dali; fica como régua para conferir uma etapa (os
 * testes e quem mais quiser saber). Etapa vazia ou com uma ação só conta como
 * em ordem.
 */
export function estaNaOrdemDeEntrega(dias: ReadonlyArray<number | null | undefined>): boolean {
  for (let i = 1; i < dias.length; i++) {
    const antes = prazoQueConta(dias[i - 1]);
    const depois = prazoQueConta(dias[i]);
    // Sem prazo só pode ter sem prazo depois dele.
    if (antes === null) {
      if (depois !== null) return false;
      continue;
    }
    // Empate pode (fica a ordem atual); vencer depois e aparecer abaixo também.
    if (depois !== null && depois > antes) return false;
  }
  return true;
}

/**
 * Onde a ação nova entra pelo prazo: o índice na lista `dias` (a etapa na
 * ordem atual) que ela passa a ocupar.
 *
 * Depois da ÚLTIMA que vence antes ou no mesmo dia (`dias >= novo`): no empate
 * a nova é a mais recente, e a ordem atual manda. Sem prazo, vai para o fim; a
 * nova com prazo entra antes das sem prazo. Serve também à etapa que não está
 * toda em ordem de entrega: 45, 45, 50, 20 recebe a de 30 depois da de 50.
 * Quem decide se a etapa tem outra ordem escolhida (e a nova vai para o fim) é
 * escolheuOutraColuna, não esta conta.
 */
export function posicaoPelaEntrega(
  dias: ReadonlyArray<number | null | undefined>,
  novo: number | null | undefined,
): number {
  const prazo = prazoQueConta(novo);
  if (prazo === null) return dias.length;
  let posicao = 0;
  dias.forEach((d, i) => {
    const v = prazoQueConta(d);
    if (v !== null && v >= prazo) posicao = i + 1;
  });
  return posicao;
}

/**
 * A ação de prazo `novo`, na posição `indice` da etapa, já está no lugar do
 * prazo? `dias` é a etapa na ordem atual SEM ela (o índice é o que ela ocupa
 * entre as outras).
 *
 * É a pergunta antes de mudar a linha de lugar quando o prazo muda: o lugar do
 * prazo nem sempre é um ponto só. No empate qualquer vaga entre as que vencem
 * no mesmo dia serve, e a linha que já está numa delas fica: o dono já
 * reclamou de linha fugindo enquanto montava o cronograma (15/09/2026). Fora
 * do lugar, o lugar certo é posicaoPelaEntrega.
 *
 * Com prazo: qualquer vaga depois da última que vence antes dela e até a vaga
 * de posicaoPelaEntrega (logo depois da última que vence antes ou junto). Sem
 * prazo: só sem prazo depois dela.
 */
export function estaNoLugarDoPrazo(
  dias: ReadonlyArray<number | null | undefined>,
  indice: number,
  novo: number | null | undefined,
): boolean {
  const prazo = prazoQueConta(novo);
  const depois = dias.slice(indice).map(prazoQueConta);
  if (prazo === null) return depois.every((d) => d === null);
  // A primeira vaga possível: logo depois da última que vence ANTES dela.
  let de = 0;
  dias.forEach((d, i) => {
    const v = prazoQueConta(d);
    if (v !== null && v > prazo) de = i + 1;
  });
  return indice >= de && indice <= posicaoPelaEntrega(dias, prazo);
}

/**
 * A etapa tem uma ordem escolhida de propósito por OUTRA coluna? É a única
 * exceção à regra da ação nova pelo prazo (ver o começo do arquivo): aí a nova
 * vai para o fim e, nas telas de modelo, o prazo mudado não mexe na linha.
 *
 * Serve à seta local (`colunaId`, a das telas) e à marca gravada no banco
 * (`coluna`, de calendario.ordem_propria). Quem traduz o id da coluna na chave
 * ('data', 'dias', 'what_to_do'...) é a tela, que conhece as colunas: passe
 * `chave` quando tiver. Sem `chave`, conta o próprio id (nas telas de modelo o
 * id da coluna de prazo é 'dias'). `chave: null` é coluna personalizada.
 *
 * Seta em 'data' ou 'dias' crescente é a própria ordem de entrega: não é
 * exceção. Em decrescente é (alguém pediu o que vence depois no topo). Marca
 * sem coluna (arrastar, diálogo) também não é: não diz por qual coluna, e a
 * nova entra pelo prazo. Conta mesmo quando a ordem escolhida coincide com a
 * de entrega (o "O que fazer" que por acaso deixou 50, 45, 20): a regra não
 * desfaz a ordem que o cabeçalho ainda mostra.
 */
export function escolheuOutraColuna(
  o: {
    colunaId?: string | null;
    chave?: string | null;
    coluna?: string | null;
    direcao?: Direcao | null;
  } | null | undefined,
): boolean {
  if (!o) return false;
  const id = o.coluna ?? o.colunaId ?? null;
  // A chave que a tela traduziu manda; sem ela, o próprio id.
  const chave = o.chave !== undefined ? o.chave : id;
  if (!id && !chave) return false;
  const daEntrega = chave === 'data' || chave === 'dias';
  return !daEntrega || o.direcao === 'desc';
}

// ── Quem pode mover o quê ─────────────────────────────────────────────────

/**
 * Pode arrastar ESTA ação (ou movê-la no diálogo)?
 *
 * O administrador, qualquer uma — a sequência do método é decisão dele. O
 * buffet, só as que ele mesmo criou: "fazer faxina" ele posiciona onde quiser,
 * inclusive no meio das ações do método; o que é do método, ele não remaneja
 * uma a uma. (O clique no cabeçalho é outra porta: ordena a etapa inteira por
 * uma coluna e não passa por aqui.)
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

/**
 * O bastante de uma coluna para ordenar por ela. `tipo` e `opcoes` só pesam
 * na coluna de lista; quem passa só `id` e `chave` continua valendo.
 */
export type ColunaDeOrdenar =
  Pick<ColunaPersonalizada, 'id' | 'chave'> & Partial<Pick<ColunaPersonalizada, 'tipo' | 'opcoes'>>;

/**
 * Valor de coluna de lista que não está mais entre as opções (opção renomeada
 * ou apagada depois de escolhida). Guarda o texto para desempatar entre eles.
 */
interface ForaDaLista { foraDaLista: string }

const ehForaDaLista = (v: unknown): v is ForaDaLista =>
  typeof v === 'object' && v !== null && 'foraDaLista' in v;

/** O valor que a coluna mostra, no tipo que dá para comparar. */
function valorDaColuna(
  a: AcaoOrdenavel,
  c: ColunaDeOrdenar,
): string | number | boolean | ForaDaLista | null | undefined {
  switch (c.chave) {
    case 'what_to_do': return a.what_to_do;
    case 'responsavel': return a.responsible;
    // Crescente é "vence antes primeiro", igual à coluna de data e às telas de
    // modelo (valorNoModelo em supabase-store.ts): mais dias antes do evento
    // no topo, o que é depois do evento (negativo) embaixo. O número cru poria
    // no topo a ação da véspera, e "Dias" e "Entrega" discordariam no
    // primeiro clique.
    case 'dias': return prazoQueConta(a.days_to_delivery) === null ? null : -(a.days_to_delivery as number);
    case 'data': return a.delivery_date;
    case 'status': {
      const i = ORDEM_DO_STATUS.indexOf(a.status ?? '');
      return i < 0 ? ORDEM_DO_STATUS.length : i;
    }
    default: {
      const valor = (a.campos_extras ?? {})[c.id];
      // Coluna de lista ordena pela ordem das OPÇÕES, como o status: o admin
      // escreveu "A fazer, Em aprovação, Aprovado" nessa sequência porque é a
      // sequência do trabalho, e o alfabeto poria "Aprovado" na frente. Valor
      // que saiu da lista não tem lugar nessa sequência: vai depois das
      // opções que existem, nas duas direções (ver ordenarPorColuna).
      if (c.tipo === 'dropdown' && !vazio(valor)) {
        const i = (c.opcoes ?? []).indexOf(String(valor));
        return i < 0 ? { foraDaLista: String(valor) } : i;
      }
      return valor;
    }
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
 * Pelo mesmo motivo, na coluna de lista o valor que saiu das opções fica logo
 * antes do vazio nas duas direções: na decrescente ele subiria acima de
 * todas as opções válidas.
 */
export function ordenarPorColuna(
  acoes: readonly AcaoOrdenavel[],
  coluna: ColunaDeOrdenar,
  direcao: Direcao = 'asc',
): AcaoOrdenavel[] {
  const sinal = direcao === 'asc' ? 1 : -1;
  /** 0 = valor normal, 1 = fora da lista, 2 = vazio. Não inverte com a direção. */
  const noFim = (v: unknown): number => (vazio(v) ? 2 : ehForaDaLista(v) ? 1 : 0);
  return [...acoes].sort((a, b) => {
    const x = valorDaColuna(a, coluna);
    const y = valorDaColuna(b, coluna);
    const fx = noFim(x);
    const fy = noFim(y);
    if (fx !== fy) return fx - fy;
    if (fx === 2) return 0;
    // Entre os que saíram da lista, o texto desempata (na direção pedida).
    if (ehForaDaLista(x) && ehForaDaLista(y)) return sinal * compararCheios(x.foraDaLista, y.foraDaLista);
    return sinal * compararCheios(x, y);
  });
}

/** A próxima direção do clique no mesmo cabeçalho (sobe → desce → sobe). */
export const proximaDirecao = (atual: OrdenacaoDoBloco | null, colunaId: string): Direcao =>
  atual?.colunaId === colunaId && atual.direcao === 'asc' ? 'desc' : 'asc';
