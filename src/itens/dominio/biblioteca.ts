// Biblioteca da Regra 3 para os buffets (30/11/2026): quem está atrás da biblioteca e o "antes → depois".
//
// Domínio puro, sem banco e sem tela. As listas de campos espelham `cad_trazer_mudanca`
// (supabase/migrations/20261130120000_biblioteca_para_os_buffets.sql): o que a tela mostra
// é exatamente o que "Trazer a mudança" muda. Nunca entram observações, `ativo` nem
// fornecedores; no Acervo, nunca a quantidade nem o fator de locação.
import { brl } from '@/lib/financeiro';
import type { ItemComprado } from './itens';
import type { ItemDeAcervo } from './acervo';
import type { ComponenteDaFicha, FichaTecnica } from './fichas';

export type TipoDaBiblioteca = 'item' | 'ficha' | 'acervo';

export interface Versionado {
  id: string;
  versao: number;
  origem_id: string | null;
  origem_versao: number | null;
}

/** A Regra 3 mudou o registro de que esta cópia veio? Sem origem, ou origem fora do mapa: não. */
export function estaAtualizadoNaRegra3(meu: Versionado, daBiblioteca: Map<string, Versionado>): boolean {
  if (!meu.origem_id) return false;
  const origem = daBiblioteca.get(meu.origem_id);
  if (!origem) return false;
  // Cópia sem versão de origem (antiga) conta como atrás, igual ao banco.
  return meu.origem_versao == null || origem.versao > meu.origem_versao;
}

export function contarAtualizados(meus: readonly Versionado[], daBiblioteca: Map<string, Versionado>): number {
  return meus.filter((m) => estaAtualizadoNaRegra3(m, daBiblioteca)).length;
}

export interface Diferenca {
  campo: string;
  rotulo: string;
  antes: string;
  depois: string;
  grupo: 'geral' | 'custo' | 'foto';
}

type Valor = string | number | boolean | null | undefined;

const VAZIO = '—';
const numeroPtBr = (n: number) => new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 3 }).format(n);
// O Intl põe um espaço sem quebra depois do R$; na tela e nos testes vale o espaço comum.
const reais = (n: number) => brl(n).replace(/\s/g, ' ');

const texto = (v: Valor): string => (v == null || v === '' ? VAZIO : String(v));
const numero = (v: Valor): string => (typeof v === 'number' ? numeroPtBr(v) : VAZIO);
const dinheiro = (v: Valor): string => (typeof v === 'number' ? reais(v) : VAZIO);
const simNao = (v: Valor): string => (v ? 'sim' : 'não'); // TEXTO NOVO
const comUnidade = (unidade: string) => (v: Valor): string => (typeof v === 'number' ? `${numeroPtBr(v)} ${unidade}` : VAZIO);

interface Campo<T> {
  campo: keyof T & string;
  rotulo: string;
  grupo: Diferenca['grupo'];
  formatar: (v: Valor, linha: T) => string;
}

const igual = (a: unknown, b: unknown): boolean => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

function comparar<T extends object>(campos: readonly Campo<T>[], meu: T, daBiblioteca: T): Diferenca[] {
  const saida: Diferenca[] = [];
  for (const c of campos) {
    const antes = (meu as Record<string, unknown>)[c.campo];
    const depois = (daBiblioteca as Record<string, unknown>)[c.campo];
    if (igual(antes, depois)) continue;
    saida.push({
      campo: c.campo,
      rotulo: c.rotulo,
      antes: c.formatar(antes as Valor, meu),
      depois: c.formatar(depois as Valor, daBiblioteca),
      grupo: c.grupo,
    });
  }
  return saida;
}

// ── Item comprado ────────────────────────────────────────────────────────────
const CAMPOS_DO_ITEM: readonly Campo<ItemComprado>[] = [
  { campo: 'tipo', rotulo: 'Tipo', grupo: 'geral', formatar: texto },
  { campo: 'codigo', rotulo: 'Código', grupo: 'geral', formatar: texto },
  { campo: 'nome', rotulo: 'Nome', grupo: 'geral', formatar: texto },
  { campo: 'categoria', rotulo: 'Categoria', grupo: 'geral', formatar: texto },
  { campo: 'subcategoria', rotulo: 'Subcategoria', grupo: 'geral', formatar: texto },
  { campo: 'fc', rotulo: 'Fator de correção', grupo: 'geral', formatar: numero },
  { campo: 'marca', rotulo: 'Marca', grupo: 'geral', formatar: texto },
  { campo: 'codigo_barras', rotulo: 'Código de barras', grupo: 'geral', formatar: texto },
  // O preço é da embalagem naquela unidade: os quatro andam juntos.
  { campo: 'preco_embalagem', rotulo: 'Preço da embalagem', grupo: 'custo', formatar: dinheiro },
  { campo: 'quantidade_embalagem', rotulo: 'Embalagem', grupo: 'custo', formatar: (v, i) => comUnidade(i.unidade)(v) },
  { campo: 'tipo_embalagem', rotulo: 'Tipo de embalagem', grupo: 'custo', formatar: texto },
  { campo: 'unidade', rotulo: 'Unidade', grupo: 'custo', formatar: texto },
];

export function diferencasDoItem(meu: ItemComprado, daBiblioteca: ItemComprado): Diferenca[] {
  return comparar(CAMPOS_DO_ITEM, meu, daBiblioteca);
}

// ── Material do Acervo ───────────────────────────────────────────────────────
const CAMPOS_DO_ACERVO: readonly Campo<ItemDeAcervo>[] = [
  { campo: 'nome', rotulo: 'Nome', grupo: 'geral', formatar: texto },
  { campo: 'subcategoria', rotulo: 'Subcategoria', grupo: 'geral', formatar: texto },
  { campo: 'cor', rotulo: 'Cor', grupo: 'geral', formatar: texto },
  { campo: 'material', rotulo: 'Material', grupo: 'geral', formatar: texto },
  { campo: 'medidas', rotulo: 'Medidas', grupo: 'geral', formatar: texto },
  { campo: 'diametro_cm', rotulo: 'Diâmetro', grupo: 'geral', formatar: comUnidade('cm') },
  { campo: 'volume_l', rotulo: 'Volume', grupo: 'geral', formatar: comUnidade('L') },
  { campo: 'preco_compra', rotulo: 'Preço de compra', grupo: 'custo', formatar: dinheiro },
];

export const PREFIXO_DA_FOTO_COPIADA = 'r3-';

const nomeDoArquivo = (caminho: string): string => caminho.replace(/^.*\//, '');

/** O caminho que a cópia da foto leva na pasta do buffet. */
export function nomeDaFotoCopiada(fotoDaBiblioteca: string, empresaId: string): string {
  return `${empresaId}/${PREFIXO_DA_FOTO_COPIADA}${nomeDoArquivo(fotoDaBiblioteca)}`;
}

/** A foto do buffet é da Regra 3 (ou não há foto)? A que o buffet subiu nunca é trocada. */
export function fotoVeioDaRegra3(fotoDoBuffet: string | null): boolean {
  return fotoDoBuffet == null || nomeDoArquivo(fotoDoBuffet).startsWith(PREFIXO_DA_FOTO_COPIADA);
}

/** Trazer a mudança mexeria na foto? (a regra do banco, sem olhar de quem é a foto) */
export function fotoMudouNaRegra3(fotoDoBuffet: string | null, fotoDaBiblioteca: string | null): boolean {
  if (fotoDaBiblioteca == null) return fotoDoBuffet != null;
  if (fotoDoBuffet == null) return true;
  return PREFIXO_DA_FOTO_COPIADA + nomeDoArquivo(fotoDaBiblioteca) !== nomeDoArquivo(fotoDoBuffet);
}

export function diferencasDoAcervo(meu: ItemDeAcervo, daBiblioteca: ItemDeAcervo): Diferenca[] {
  const saida = comparar(CAMPOS_DO_ACERVO, meu, daBiblioteca);
  if (fotoVeioDaRegra3(meu.foto_caminho) && fotoMudouNaRegra3(meu.foto_caminho, daBiblioteca.foto_caminho)) {
    saida.push({
      campo: 'foto_caminho',
      rotulo: 'Foto', // TEXTO NOVO
      antes: meu.foto_caminho ? 'Foto da Regra 3' : 'Sem foto', // TEXTO NOVO
      depois: daBiblioteca.foto_caminho ? 'Foto nova da Regra 3' : 'Sem foto', // TEXTO NOVO
      grupo: 'foto',
    });
  }
  return saida;
}

// ── Ficha técnica ────────────────────────────────────────────────────────────
const passos = (v: Valor | readonly string[]): string =>
  Array.isArray(v) && v.length > 0 ? v.map((p, n) => `${n + 1}. ${p}`).join('\n') : VAZIO;

const CAMPOS_DA_FICHA: readonly Campo<FichaTecnica>[] = [
  { campo: 'tipo', rotulo: 'Tipo', grupo: 'geral', formatar: texto },
  { campo: 'nome', rotulo: 'Nome', grupo: 'geral', formatar: texto },
  { campo: 'categoria', rotulo: 'Categoria', grupo: 'geral', formatar: texto },
  { campo: 'descricao', rotulo: 'Descrição', grupo: 'geral', formatar: texto },
  { campo: 'rendimento_quantidade', rotulo: 'Rendimento', grupo: 'geral', formatar: (v, f) => comUnidade(f.rendimento_unidade)(v) },
  { campo: 'rendimento_unidade', rotulo: 'Unidade do rendimento', grupo: 'geral', formatar: texto },
  { campo: 'porcao_quantidade', rotulo: 'Porção', grupo: 'geral', formatar: (v, f) => comUnidade(f.rendimento_unidade)(v) },
  { campo: 'fator_correcao', rotulo: 'Fator de correção', grupo: 'geral', formatar: numero },
  { campo: 'passos', rotulo: 'Modo de preparo', grupo: 'geral', formatar: (v) => passos(v as unknown as readonly string[]) },
  { campo: 'estimada', rotulo: 'Estimada', grupo: 'geral', formatar: simNao },
  { campo: 'custo_informado', rotulo: 'Custo informado', grupo: 'geral', formatar: dinheiro },
];

export function diferencasDaFicha(meu: FichaTecnica, daBiblioteca: FichaTecnica): Diferenca[] {
  return comparar(CAMPOS_DA_FICHA, meu, daBiblioteca);
}

// ── Componentes da ficha ─────────────────────────────────────────────────────
export interface MudancaDosComponentes {
  entram: string[];
  saem: string[];
  mudam: string[];
}

/**
 * Compara pela origem: a linha do buffet aponta para a cópia (`origemDe` devolve o registro da
 * biblioteca de que a cópia veio) e a da biblioteca aponta para o original. Devolve nomes.
 * Linha do buffet sem origem não existe na biblioteca: sai (o banco troca o bloco inteiro).
 */
export function mudancaDosComponentes(
  meus: readonly ComponenteDaFicha[],
  daBiblioteca: readonly ComponenteDaFicha[],
  nomeDe: (c: ComponenteDaFicha) => string,
  origemDe: (c: ComponenteDaFicha) => string | null,
): MudancaDosComponentes {
  const chaveDaBiblioteca = (c: ComponenteDaFicha) => c.item_id ?? c.preparo_id;
  const daOrigem = new Map<string, ComponenteDaFicha>();
  for (const c of daBiblioteca) {
    const k = chaveDaBiblioteca(c);
    if (k) daOrigem.set(k, c);
  }

  const resultado: MudancaDosComponentes = { entram: [], saem: [], mudam: [] };
  const vistos = new Set<string>();
  for (const m of meus) {
    const origem = origemDe(m);
    const l = origem ? daOrigem.get(origem) : undefined;
    if (!origem || !l) {
      resultado.saem.push(nomeDe(m));
      continue;
    }
    vistos.add(origem);
    if (m.quantidade !== l.quantidade || m.unidade !== l.unidade) resultado.mudam.push(nomeDe(l));
  }
  for (const [origem, l] of daOrigem) {
    if (!vistos.has(origem)) resultado.entram.push(nomeDe(l));
  }
  return resultado;
}

/**
 * O custo do item é do buffet (preço digitado por ele, sem fonte)? Então "Trazer" não o troca;
 * só "Usar o da Regra 3". Sem preço ou com preço de base: vem junto. A mesma regra do banco
 * (`cad_trazer_mudanca`): só olha se há preço e se há fonte; a embalagem não entra.
 */
export function custoEhDoBuffet(meu: Pick<ItemComprado, 'preco_embalagem' | 'preco_base_fonte'>): boolean {
  return meu.preco_embalagem != null && meu.preco_base_fonte == null;
}

/** O mesmo para o material do Acervo: preço de compra presente e sem fonte. */
export function custoDoAcervoEhDoBuffet(meu: Pick<ItemDeAcervo, 'preco_compra' | 'preco_base_fonte'>): boolean {
  return meu.preco_compra != null && meu.preco_base_fonte == null;
}

// ── Copiar da biblioteca: o que vem junto e os textos ────────────────────────
export interface Dependencias { itens: number; preparos: number }

/**
 * O que vem junto ao copiar as fichas `fichaIds`: os itens e preparos da biblioteca que elas usam (descendo pelos
 * preparos dentro de preparos) e que o buffet ainda não tem (`origensDoBuffet`) nem já escolheu (`selecionados`).
 * O preparo que o buffet já tem não traz o que está dentro: a cópia aponta para o dele (a regra do banco). Cada um
 * conta uma vez, e o ciclo termina. Preparo que não está na biblioteca não conta (não há o que copiar).
 */
export function dependenciasQueVemJunto(
  fichaIds: readonly string[],
  componentes: readonly ComponenteDaFicha[],
  fichasPorId: ReadonlyMap<string, FichaTecnica>,
  origensDoBuffet: ReadonlySet<string>,
  selecionados: ReadonlySet<string>,
): Dependencias {
  const porFicha = new Map<string, ComponenteDaFicha[]>();
  for (const c of componentes) {
    const lista = porFicha.get(c.ficha_id);
    if (lista) lista.push(c);
    else porFicha.set(c.ficha_id, [c]);
  }
  const itens = new Set<string>();
  const preparos = new Set<string>();
  const visitadas = new Set<string>();
  const pilha = [...fichaIds];
  while (pilha.length) {
    const atual = pilha.pop()!;
    if (visitadas.has(atual)) continue;
    visitadas.add(atual);
    for (const c of porFicha.get(atual) ?? []) {
      if (c.item_id) {
        if (!origensDoBuffet.has(c.item_id) && !selecionados.has(c.item_id)) itens.add(c.item_id);
      } else if (c.preparo_id && fichasPorId.has(c.preparo_id) && !origensDoBuffet.has(c.preparo_id)) {
        if (!selecionados.has(c.preparo_id)) preparos.add(c.preparo_id);
        pilha.push(c.preparo_id);
      }
    }
  }
  return { itens: itens.size, preparos: preparos.size };
}

const contagem = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

/** "9 itens e 1 preparo", "1 item", "2 preparos"; nada: vazio. */
export function textoDasDependencias(d: Dependencias): string {
  const partes = [
    d.itens > 0 ? contagem(d.itens, 'item', 'itens') : null,
    d.preparos > 0 ? contagem(d.preparos, 'preparo', 'preparos') : null,
  ].filter(Boolean);
  return partes.join(' e ');
}

/** "Copiados: 3 (2 que vieram junto) · 1 já estava no seu cadastro". */
export function textoDaCopia(r: { copiados: number; ja_tinha: number; junto: number }): string {
  let texto = `Copiados: ${r.copiados}`; // TEXTO NOVO
  if (r.junto > 0) texto += r.junto === 1 ? ' (1 que veio junto)' : ` (${r.junto} que vieram junto)`; // TEXTO NOVO
  if (r.ja_tinha > 0) {
    texto += r.ja_tinha === 1
      ? ' · 1 já estava no seu cadastro' // TEXTO NOVO
      : ` · ${r.ja_tinha} já estavam no seu cadastro`; // TEXTO NOVO
  }
  return texto;
}

/** "1 foto não veio; …", "3 fotos não vieram; …". */
export function textoDasFotosQueFalharam(n: number): string {
  return n === 1
    ? '1 foto não veio; dá para enviar pelo material.' // TEXTO NOVO
    : `${n} fotos não vieram; dá para enviar pelo material.`; // TEXTO NOVO
}

/** Quantos foram escolhidos de cada tipo da biblioteca (as chaves são as do `?tipo=`). */
export type EscolhidosPorTipo = Partial<Record<'alimento' | 'bebida' | 'suprimento' | 'acervo' | 'preparo' | 'prato', number>>;

const NOMES_DOS_ESCOLHIDOS: [keyof EscolhidosPorTipo, string, string][] = [
  ['alimento', 'alimento', 'alimentos'], // TEXTO NOVO
  ['bebida', 'bebida', 'bebidas'], // TEXTO NOVO
  ['suprimento', 'suprimento', 'suprimentos'], // TEXTO NOVO
  ['acervo', 'material', 'materiais'], // TEXTO NOVO
  ['preparo', 'preparo', 'preparos'], // TEXTO NOVO
  ['prato', 'ficha', 'fichas'], // TEXTO NOVO
];

/** "3 alimentos, 2 materiais, 1 ficha", na ordem das listas; nada escolhido: vazio. */
export function textoDosEscolhidos(c: EscolhidosPorTipo): string {
  return NOMES_DOS_ESCOLHIDOS
    .filter(([tipo]) => (c[tipo] ?? 0) > 0)
    .map(([tipo, um, varios]) => contagem(c[tipo]!, um, varios))
    .join(', ');
}

/** "1 atualizado na Regra 3", "2 atualizadas na Regra 3" (fichas). */
export function rotuloDosAtualizados(n: number, feminino = false): string {
  const palavra = feminino ? (n === 1 ? 'atualizada' : 'atualizadas') : n === 1 ? 'atualizado' : 'atualizados';
  return `${n} ${palavra} na Regra 3`; // TEXTO NOVO
}
