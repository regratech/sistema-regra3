/**
 * O padrão de escrita da dona (docs/padrao-de-escrita.md) nos textos que ENTRAM da planilha (nome, categoria e
 * subcategoria dos insumos): só a primeira letra maiúscula, o resto minúsculo, MENOS marcas, nomes próprios, lugares e
 * variedades que ela escolheu manter. É a mesma regra da conversão dos dados de 06/11/2026
 * (`_trabalho/nomes-padrao-06-11.ts`, a "regra da dona" da 3ª rodada). Só a caixa das letras muda: nada de grafia,
 * espaço ou pontuação, então o nome continua achando o mesmo insumo (`normalizarNome` não olha maiúsculas).
 *
 *   - Texto todo em maiúsculas ("BEBIDAS NÃO ALC"): tudo vai para minúscula, a primeira letra maiúscula, e as palavras
 *     mantidas voltam com a inicial maiúscula ("QUEIJO PEPPER JACK" → "Queijo pepper Jack").
 *   - Texto misturado: a palavra com inicial maiúscula fora do começo vai para minúscula, menos a palavra mantida, a
 *     sigla de `SIGLAS` (LBG, GG) e a letra sozinha (o tamanho M); "E", "A" e "O" sozinhos e "S/" e "C/" são palavras
 *     comuns. "Kg" e "KG" viram "kg". No começo, a maiúscula no meio por engano ("MIlho") sai.
 *   - A palavra toda em maiúsculas dentro de um texto misturado segue o padrão também (decisão da dona, 09/11/2026):
 *     "FARINHA de Trigo" → "Farinha de trigo", "desfiada VAPZA" → "desfiada Vapza"; só a sigla de `SIGLAS` fica.
 */
import { normalizarNome } from '@/encomendas/dominio/custos';

/** Marcas, nomes próprios, lugares e variedades de uma palavra que ficam com a inicial maiúscula. */
export const PALAVRAS_COM_MAIUSCULA: readonly string[] = [
  // as escolhas da dona (06/11/2026) e as do mesmo tipo
  'Wellington', 'Grana', 'Padano', 'Roquefort', 'Argentina', 'Toscana', 'Porto', 'Belo', 'Maisena', 'Seleção', 'Origem',
  'Chardonnay', 'Cabernet', 'Sauvignon', 'Suavignon', 'Blanc', 'Tommy', 'Palmer', 'Gala', 'Crimson', 'Champagne',
  'Curaçao', 'Jack', 'Tanjal', 'Aerata', 'Tours', 'Décor', 'Veggy', 'Staff',
  // marcas que estavam todas em maiúsculas no meio dos nomes (09/11/2026)
  'Egil', 'Equaliv', 'Yopro',
  // marcas do padrão e das conversões
  'Sicao', 'Qualimax', 'Kisabor', 'Nutella', 'Philadelphia', 'Natal', 'Brasil', 'Festa',
  // bebidas
  'Heineken', 'Absolut', 'Aperol', 'Campari', 'Chandon', 'Moet', 'Salton', 'Freixenet', 'Canti', 'Bombay', 'Sapphire', 'Beefeater', 'London',
  'Ballantines', 'Malibu', 'Martini', 'Erdinger', 'Stella', 'Artois', 'Caracu', 'Petra', 'Sagatiba', 'Presidente', 'Isolabella', 'Mandarinetto',
  'Azuma', 'Montila', 'Catena', 'Anduco', 'Lauca', 'Molinero', 'Intruso', 'Baron', 'Lacroix', 'Seillac', 'Bulldog', 'Monin', 'Monim', 'Lirop', 'Kaly',
  'Stock', 'Orso', 'Coca-cola', 'Pepsi', 'Sprite', 'Schweppes', 'Poty', 'Roller', 'Minalba', 'Lindoya', 'Acquissima', 'Levity', 'Pellegrino',
  'Silk', 'Danete', 'Nescau', 'Toddy', 'Choconuts', 'Maguary', 'Speciali', 'Specialy', 'Madeira',
  // comida
  'Nestlé', 'Nestle', 'Ninho', 'Catupiry', 'Sadia', 'Chester', 'Camil', 'Heinz', 'Kellogs', 'Tostines', 'Oreo', 'Lindt', 'Lacta', 'Kitkat', 'Lays',
  'Melita', 'Maldon', 'Hocco', 'Newnutrition', 'Growth', 'Vapza', 'Wessel', 'Ciaball', 'Fabricakes', 'Bubbaloo', 'Gomama', 'Rap', 'Fort',
  'Oatker', 'Dr', 'Silvia', 'Magalhães', 'Justino', 'Gordon',
  // lugares
  'Segóvia',
  // os nomes próprios das telas (scripts/padrao-dos-textos.mjs)
  'Google', 'WhatsApp', 'Supabase', 'Vercel', 'Uber', 'Lalamove', 'iFood', 'Excel', 'Gmail', 'Resend', 'Chrome', 'Android', 'iPhone', 'Safari',
  'Instagram', 'Brasília', 'Fiorino', 'Windows', 'Apple', 'Microsoft', 'Outlook', 'Hotmail', 'Yahoo', 'Facebook', 'Vimeo', 'Waze', 'YouTube', 'TikTok',
];

/** Marcas e nomes de várias palavras (comuns sozinhas): ficam como estão escritos aqui quando aparecem assim. */
export const NOMES_COM_MAIUSCULA: readonly string[] = [
  'Pura Vida', 'Busca Vida', 'Sonho de Valsa', 'Ouro Branco', 'Chico Bento', 'Dois Frades', 'Club Social', 'Natural One', 'Feel Goods', 'Del Valle',
  'Red bull', 'Black Label', 'Grey Groose', 'Vala Real', 'Villa Piva', 'St Pierre', 'Pouso Alto', 'Go Meat', 'Go Mama', 'Moon Sugar', 'Bendita Filó',
  'Tal e Qual', 'Serra da Canastra', 'Le Lirop', 'Dr. Oatker', 'Biscoito Fino', 'Regra 3', 'São Paulo', 'Google Maps',
];

/**
 * Siglas e abreviações que ficam em maiúsculas (as que aparecem nos nomes do Regra 3 em 09/11/2026, e o FC do
 * cadastro): LBG (goma de alfarroba), PCT (pacote), UN (unidades), UP (no peixe), GG e PP (tamanhos, como o M), FC
 * (fator de correção).
 */
export const SIGLAS: readonly string[] = ['LBG', 'PCT', 'UN', 'UP', 'GG', 'PP', 'FC'];

const minuscula = (t: string) => t.toLocaleLowerCase('pt-BR');
const maiuscula = (t: string) => t.toLocaleUpperCase('pt-BR');
const inicialMaiuscula = (t: string) => t.charAt(0).toLocaleUpperCase('pt-BR') + t.slice(1);
const MANTIDAS = new Set(PALAVRAS_COM_MAIUSCULA.map(normalizarNome));
/** A palavra como a conversão dos dados a lê (o "3" de "Regra 3" e o "1L" ficam de fora: não começam por letra). */
const PALAVRA = /(?<![\p{L}\p{N}\p{M}_.@'’\\])\p{L}[\p{L}\p{M}]*(?:-\p{L}[\p{L}\p{M}]*)*(?![\p{L}\p{N}_@'’$])/gu;
const escapar = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const FRASES = NOMES_COM_MAIUSCULA.map((nome) => ({ nome, busca: new RegExp(`(?<![\\p{L}])${escapar(minuscula(nome))}(?![\\p{L}])`, 'gu') }));

const mantida = (palavra: string) => MANTIDAS.has(normalizarNome(palavra));
const ehSigla = (palavra: string) => SIGLAS.includes(palavra);
/** A palavra toda em maiúsculas no padrão: a sigla fica; a mantida com a inicial maiúscula; as outras em minúscula. */
const deUmaPalavraEmMaiusculas = (palavra: string) =>
  ehSigla(palavra) ? palavra : palavra.split('-').map((p) => (mantida(p) ? inicialMaiuscula(minuscula(p)) : minuscula(p))).join('-');

/** As palavras (pela posição no texto) que fazem parte de um dos `NOMES_COM_MAIUSCULA`, escritas como no nome. */
function palavrasDosNomes(texto: string): Map<number, string> {
  const posicoes = new Map<number, string>();
  const baixo = minuscula(texto);
  // só vale quando minúscula não muda o tamanho do texto (sempre, em português)
  if (baixo.length !== texto.length) return posicoes;
  for (const { nome, busca } of FRASES)
    for (const m of baixo.matchAll(busca)) for (const p of m[0].matchAll(PALAVRA)) posicoes.set(m.index! + p.index!, nome.slice(p.index!, p.index! + p[0].length));
  return posicoes;
}

/** "E", "A" e "O" sozinhos são palavras; "S/" e "C/" são "sem" e "com". */
const letraQueEhPalavra = (palavra: string, depois: string) => /^[EAO]$/u.test(palavra) || (/^[SC]$/u.test(palavra) && depois.startsWith('/'));

/** Todo em maiúsculas: lido de novo, com as palavras mantidas voltando com a inicial maiúscula. */
function deMaiusculas(texto: string): string {
  const baixo = minuscula(texto);
  let saida = baixo;
  for (const { nome, busca } of FRASES) saida = saida.replace(busca, (achado) => (achado.length === nome.length ? nome : achado));
  saida = saida.replace(PALAVRA, (palavra, posicao: number, todo: string) => {
    const original = texto.slice(posicao, posicao + palavra.length);
    if (palavra.length === 1) return letraQueEhPalavra(original, todo.slice(posicao + 1)) ? palavra : original; // o tamanho M fica
    if (palavra !== minuscula(palavra)) return palavra; // já veio de um dos nomes
    if (ehSigla(original)) return original;
    if (mantida(palavra)) return inicialMaiuscula(palavra);
    const partes = palavra.split('-');
    return partes.length > 1 ? partes.map((p) => (mantida(p) ? inicialMaiuscula(p) : p)).join('-') : palavra;
  });
  // o L de litro depois do número fica maiúsculo ("1L", "5 L"), como nas unidades do cadastro (g, kg, ml, L, und)
  return primeiraMaiuscula(saida.replace(/(?<=\d ?)l(?![\p{L}\p{N}])/gu, 'L'));
}

const primeiraMaiuscula = (t: string) => t.replace(/\p{L}/u, (letra) => letra.toLocaleUpperCase('pt-BR'));

/** O texto no padrão de escrita da dona (ver o começo do arquivo). */
export function noPadraoDeEscrita(texto: string): string {
  if (!/\p{L}/u.test(texto)) return texto;
  if (texto === maiuscula(texto)) return deMaiusculas(texto);
  const dosNomes = palavrasDosNomes(texto);
  let primeira = true;
  const saida = texto.replace(PALAVRA, (palavra: string, posicao: number, todo: string) => {
    const temMaiusculaNoMeio = /\p{Lu}/u.test(palavra.slice(1).replace(/-\p{Lu}/gu, ''));
    const todaMaiuscula = palavra.length > 1 && palavra === maiuscula(palavra);
    if (primeira) {
      primeira = false;
      // "MIlho", "MIni": a segunda letra maiúscula por engano (a palavra mantida, como WhatsApp, fica)
      if (todaMaiuscula) return deUmaPalavraEmMaiusculas(palavra);
      return temMaiusculaNoMeio && !mantida(palavra) ? palavra.charAt(0) + minuscula(palavra.slice(1)) : palavra;
    }
    const doNome = dosNomes.get(posicao);
    if (doNome !== undefined) return doNome;
    if (!/^\p{Lu}/u.test(palavra)) return palavra;
    if (palavra.length === 1 && letraQueEhPalavra(palavra, todo.slice(posicao + 1))) return minuscula(palavra);
    if (palavra.length === 1) return palavra; // tamanho (G, M, P)
    if (todaMaiuscula) return deUmaPalavraEmMaiusculas(palavra);
    if (mantida(palavra) || palavra.split('-').some(mantida)) return palavra;
    return minuscula(palavra);
  });
  return primeiraMaiuscula(saida);
}
