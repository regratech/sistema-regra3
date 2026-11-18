/** Número que algumas receitas trazem no começo do passo ("1. ", "2) ", "3 - "). Quantidades como "1,5 kg" ou "3 - 5 minutos" não contam. */
const NUMERO_INICIAL = /^(?:\s*\d+(?:\s*[.)](?!\d)|\s*[-–—:]\s+(?=[^\d\s])))+\s*/;

/** Tira o número do começo do passo: na tela só fica o número do círculo. */
export function semNumeroInicial(passo: string): string {
  return passo.replace(NUMERO_INICIAL, '').trim();
}

/**
 * Os passos juntos num só (pedido da dona de 14/11/2026). Algumas receitas guardaram vários passos numerados num passo
 * só: na mesma linha ("1. Faça X. 2. Faça Y."), um por linha ("1. …\n2. …") ou, depois de o número do começo sair, só o
 * número do passo seguinte no meio ("… deixar apurar.   4. É possível …", o Panettone de Choco FV do Gastrôh).
 *
 * Um número de passo no meio do texto é "N." ou "N)" (até 2 algarismos) depois de um espaço e seguido de espaço e de
 * texto. Ele divide quando vem depois do fim de uma frase (. ! ? ; : …), de uma quebra de linha ou de 2 espaços ou mais
 * (sem número no começo, a partir do 2: um "1." no meio abre uma lista dentro do passo);
 * ou, no passo que começa com o número dele, quando continua a sequência. Com o número no começo, só a sequência divide
 * (1, 2, 3…; "1. … 3. …" não divide). Quantidades e temperaturas ("1.5 kg", "a 180.", "nº 2.") não contam.
 */
const NUMERO_DO_PASSO = /(\d{1,2})[.)](?=[ \t\r\n]+\S)/g;
const FIM_DE_FRASE = /[.!?;:…]$/;

interface Marcador {
  /** Onde o número começa no texto. */
  em: number;
  numero: number;
  /** Depois do fim de uma frase, de uma quebra de linha ou de 2 espaços ou mais. */
  forte: boolean;
}

function marcadores(texto: string): Marcador[] {
  const achados: Marcador[] = [];
  for (const m of texto.matchAll(NUMERO_DO_PASSO)) {
    const em = m.index ?? 0;
    const antes = texto.slice(0, em);
    if (antes.trim() === '') {
      achados.push({ em, numero: Number(m[1]), forte: true });
      continue;
    }
    // o número vem depois de um espaço (nunca colado numa palavra ou noutro número: "1.5", "a180.")
    const espaco = /\s+$/.exec(antes)?.[0];
    if (!espaco) continue;
    const forte = /[\r\n]/.test(espaco) || espaco.length >= 2 || FIM_DE_FRASE.test(antes.trimEnd());
    achados.push({ em, numero: Number(m[1]), forte });
  }
  return achados;
}

/**
 * Um passo guardado como fica na tela: os passos juntos nele, cada um sem o número digitado. Sem passos juntos,
 * `[texto]`, exatamente como estava.
 */
export function dividirPasso(texto: string): string[] {
  const todos = marcadores(texto);
  const doComeco = todos[0] && texto.slice(0, todos[0].em).trim() === '' ? todos[0] : undefined;
  let ultimo = doComeco?.numero;
  const cortes: number[] = [];
  for (const m of todos) {
    if (m === doComeco) continue;
    // sem número no começo, a sequência começa no primeiro número de passo depois do fim de uma frase, a partir do 2 (um
    // "1." no meio do texto abre uma lista dentro do passo: "Erros comuns para evitar: 1. …")
    if (ultimo === undefined ? !m.forte || m.numero < 2 : m.numero !== ultimo + 1 || (!m.forte && !doComeco)) continue;
    cortes.push(m.em);
    ultimo = m.numero;
  }
  if (!cortes.length) return [texto];
  return [0, ...cortes].map((de, i) => semNumeroInicial(texto.slice(de, cortes[i] ?? texto.length))).filter(Boolean);
}

/** Os passos guardados com os passos juntos divididos; os outros ficam exatamente como estavam (até os vazios). */
export const separarPassos = (passos: readonly string[]): string[] => passos.flatMap((p) => dividirPasso(p));

/** Algum passo guardado tem passos juntos (o que `separarPassos` dividiria)? */
export const temPassosJuntos = (passos: readonly string[]): boolean => passos.some((p) => dividirPasso(p).length > 1);

/** O texto digitado como passos: um ou mais (o texto colado com vários passos numerados vira vários), sem o número. */
const passosDoTexto = (texto: string): string[] => dividirPasso(texto).map(semNumeroInicial).filter(Boolean);

/** Os passos como ficam guardados: um por passo, sem o número digitado no começo (o número é o da posição) e sem os vazios. */
export const passosLimpos = (passos: readonly string[]): string[] => separarPassos(passos).map(semNumeroInicial).filter(Boolean);

/** Um passo como aparece na tela: o texto sem o número digitado e a posição dele na lista (com os passos juntos divididos). */
export interface PassoNaTela {
  indice: number;
  texto: string;
}

/**
 * Os passos que aparecem, na ordem guardada: os passos juntos divididos, sem o número digitado no começo e sem os
 * vazios. O número de cada um é o da posição nesta lista (nunca o digitado); `indice` diz qual passo ele é na lista
 * dividida (`separarPassos`), a mesma em que as mudanças abaixo mexem.
 */
export const passosParaMostrar = (passos: readonly string[]): PassoNaTela[] =>
  separarPassos(passos)
    .map((p, indice) => ({ indice, texto: semNumeroInicial(p) }))
    .filter((p) => p.texto !== '');

/**
 * Troca só o passo `indice` (sem o número digitado no começo; o texto com vários passos numerados vira vários); os
 * outros ficam como estavam guardados (os passos juntos, já divididos).
 */
export const comPassoTrocado = (passos: readonly string[], indice: number, texto: string): string[] =>
  separarPassos(passos).flatMap((p, i) => (i === indice ? passosDoTexto(texto) : [p]));

/** Tira só o passo `indice` (da lista com os passos juntos divididos). */
export const semOPasso = (passos: readonly string[], indice: number): string[] => separarPassos(passos).filter((_, i) => i !== indice);

/** Troca o passo `indice` de lugar com o vizinho que aparece na tela (−1 sobe, +1 desce); na ponta, nada muda. */
export function comPassoMovido(passos: readonly string[], indice: number, para: -1 | 1): string[] {
  const novos = separarPassos(passos);
  const naTela = passosParaMostrar(novos);
  const posicao = naTela.findIndex((p) => p.indice === indice);
  const vizinho = posicao < 0 ? undefined : naTela[posicao + para];
  if (!vizinho) return novos;
  [novos[indice], novos[vizinho.indice]] = [novos[vizinho.indice], novos[indice]];
  return novos;
}

/** O passo novo no fim (sem o número digitado; o texto com vários passos numerados vira vários); vazio, nada muda. */
export function comPassoNovo(passos: readonly string[], texto: string): string[] {
  return [...separarPassos(passos), ...passosDoTexto(texto)];
}

/** Limites do passo a passo das receitas novas (pedido da dona de 21/10/2026). */
export const MAXIMO_DE_PASSOS = 50;
export const MAXIMO_DO_PASSO = 1000;

/** Os erros do passo a passo de uma receita nova (vazio = pode salvar); é opcional: nenhum passo também vale. */
export function validarPassos(passos: unknown): string[] {
  if (!Array.isArray(passos) || passos.some((p) => typeof p !== 'string')) return ['Passo a passo inválido.'];
  const limpos = passosLimpos(passos as string[]);
  const erros: string[] = [];
  if (limpos.length > MAXIMO_DE_PASSOS) erros.push(`O passo a passo pode ter até ${MAXIMO_DE_PASSOS} passos.`);
  if (limpos.some((p) => p.length > MAXIMO_DO_PASSO)) erros.push(`Cada passo pode ter até ${MAXIMO_DO_PASSO.toLocaleString('pt-BR')} letras.`);
  return erros;
}
