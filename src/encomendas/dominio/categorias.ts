/**
 * As categorias da vitrine de cada buffet (pedido da dona de 04/11/2026): o buffet cria, renomeia, exclui e ordena as
 * dele; a ordem da lista é a ordem das abas da vitrine. Buffet sem nada guardado começa com as de fábrica (as 5 de
 * sempre). A lista vale para produtos, receitas, embalagens e a importação de planilhas.
 *
 * Aqui só as regras da lista; trocar o nome nos produtos e receitas é dos repositórios, na mesma gravação.
 */
/** As categorias de quem ainda não mexeu na lista (as que eram fixas no código até 04/11/2026). */
export const CATEGORIAS_DE_FABRICA: readonly string[] = ['Tortas', 'Saladas', 'Pratos Principais', 'Acompanhamentos', 'Sobremesas'] as const;

export const MAXIMO_DO_NOME_DA_CATEGORIA = 40;
export const MENSAGEM_CATEGORIA_SEM_NOME = 'Dê um nome à categoria.';
export const MENSAGEM_CATEGORIA_REPETIDA = 'Já existe uma categoria com esse nome.';
export const MENSAGEM_ESCOLHA_O_DESTINO = 'Escolha para qual categoria os produtos vão.';
export const MENSAGEM_PELO_MENOS_UMA_CATEGORIA = 'A loja precisa ter pelo menos uma categoria.';
/**
 * O texto que já existe para nome longo (o dos conjuntos de cores, `MENSAGEM_NOME_LONGO_DO_CONJUNTO`), também até 40
 * letras. Escrito aqui, sem importar: `produtos.ts` lê este arquivo e a identidade visual lê os produtos.
 */
export const MENSAGEM_NOME_LONGO_DA_CATEGORIA = 'O nome pode ter no máximo 40 letras.';

export type DirecaoDaCategoria = 'acima' | 'abaixo';
type Recusa = { erro: string };

/** O nome como fica guardado: sem espaços nas pontas e sem espaços repetidos no meio. */
const nomeLimpo = (nome: unknown) => (typeof nome === 'string' ? nome.trim().replace(/\s+/g, ' ') : '');
const chave = (nome: unknown) => nomeLimpo(nome).toLocaleLowerCase('pt-BR');

/** O mesmo nome de categoria, sem olhar maiúsculas nem espaços sobrando. */
export const mesmaCategoria = (a: unknown, b: unknown) => chave(a) === chave(b);

/** O nome pronto para guardar, ou a recusa (vazio, longo ou repetido; `ignorar`: a própria, ao renomear). */
function nomeValido(lista: readonly string[], nome: unknown, ignorar?: string): { nome: string } | Recusa {
  const limpo = nomeLimpo(nome);
  if (!limpo) return { erro: MENSAGEM_CATEGORIA_SEM_NOME };
  if (limpo.length > MAXIMO_DO_NOME_DA_CATEGORIA) return { erro: MENSAGEM_NOME_LONGO_DA_CATEGORIA };
  if (lista.some((c) => c !== ignorar && mesmaCategoria(c, limpo))) return { erro: MENSAGEM_CATEGORIA_REPETIDA };
  return { nome: limpo };
}

/** Uma categoria nova, no fim da lista. */
export function criar(lista: readonly string[], nome: unknown): { lista: string[] } | Recusa {
  const valido = nomeValido(lista, nome);
  return 'erro' in valido ? valido : { lista: [...lista, valido.nome] };
}

/**
 * O nome novo no mesmo lugar (só mudar as maiúsculas vale). Devolve também o nome antigo e o novo como ficaram, para
 * trocar nos produtos e receitas. A que não está na lista: nada muda (`novo` igual ao antigo).
 */
export function renomear(lista: readonly string[], antigo: unknown, novo: unknown): { lista: string[]; antigo: string; novo: string } | Recusa {
  const atual = lista.find((c) => mesmaCategoria(c, antigo));
  if (atual === undefined) return { lista: [...lista], antigo: nomeLimpo(antigo), novo: nomeLimpo(antigo) };
  const valido = nomeValido(lista, novo, atual);
  if ('erro' in valido) return valido;
  return { lista: lista.map((c) => (c === atual ? valido.nome : c)), antigo: atual, novo: valido.nome };
}

/**
 * Tira a categoria da lista. Em uso (tem produtos ou receitas), só com um destino que seja outra categoria da lista;
 * `destino` volta escrito como na lista. A última não sai. A que não está na lista: nada muda.
 */
export function excluirMovendo(lista: readonly string[], nome: unknown, emUso: boolean, destino?: unknown): { lista: string[]; destino?: string } | Recusa {
  const atual = lista.find((c) => mesmaCategoria(c, nome));
  if (atual === undefined) return { lista: [...lista] };
  if (lista.length <= 1) return { erro: MENSAGEM_PELO_MENOS_UMA_CATEGORIA };
  const restantes = lista.filter((c) => c !== atual);
  if (!emUso) return { lista: restantes };
  const para = restantes.find((c) => mesmaCategoria(c, destino));
  if (para === undefined) return { erro: MENSAGEM_ESCOLHA_O_DESTINO };
  return { lista: restantes, destino: para };
}

/** Sobe ou desce a categoria uma posição; nas pontas (ou fora da lista) nada muda. */
export function mover(lista: readonly string[], nome: unknown, direcao: unknown): string[] {
  const i = lista.findIndex((c) => mesmaCategoria(c, nome));
  const j = direcao === 'acima' ? i - 1 : direcao === 'abaixo' ? i + 1 : -1;
  if (i < 0 || j < 0 || j >= lista.length) return [...lista];
  const nova = [...lista];
  [nova[i], nova[j]] = [nova[j], nova[i]];
  return nova;
}

/**
 * As categorias para agrupar nas telas: as da lista, na ordem dela; depois as guardadas fora da lista (dado antigo),
 * na ordem em que aparecem, com o nome que estiver gravado. Vitrine: no fim; ADM: cada uma com o nome dela.
 */
export function categoriasDaTela(lista: readonly string[], guardadas: readonly string[]): string[] {
  const fora = guardadas.filter((c, i) => !lista.includes(c) && guardadas.indexOf(c) === i);
  return [...lista, ...fora];
}
