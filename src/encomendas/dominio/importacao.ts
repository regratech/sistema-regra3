/**
 * Importar a planilha padrão (pedido da dona de 26/10/2026): Insumos, Estoque, Receitas (com o Passo a passo) e Produtos
 * de uma vez, de UMA planilha modelo. Aqui fica o que é comum às quatro: as colunas de cada aba, a leitura das células
 * (texto, dinheiro, quantidade, data), a chave que compara nomes e o formato da prévia e do resumo.
 *
 * As mesmas funções fazem a prévia no navegador e são rodadas DE NOVO no servidor ao aplicar: o servidor nunca confia na
 * prévia que a tela mostrou. Nada se duplica: o mesmo item duas vezes na planilha é erro na segunda linha, e importar a
 * mesma planilha de novo não muda nada (as linhas aparecem em "Sem mudança").
 */
import { normalizarNome } from '@/encomendas/dominio/custos';

/** O que uma célula pode trazer: texto, número ou nada. As datas chegam como texto AAAA-MM-DD. */
export type ValorDaCelula = string | number | null;

/** Uma linha da planilha, pelas colunas do modelo (o id de cada coluna). `linha`: o número da linha na planilha. */
export interface LinhaBruta {
  linha: number;
  celulas: Record<string, ValorDaCelula>;
}

export const TIPOS_DE_IMPORTACAO = ['insumos', 'estoque', 'receitas', 'produtos'] as const;
export type TipoDeImportacao = (typeof TIPOS_DE_IMPORTACAO)[number];
/** As abas lidas: as quatro e o passo a passo das receitas, que vai junto com a aba Receitas. */
export type AbaDoModelo = TipoDeImportacao | 'passos';

export interface ColunaDoModelo {
  id: string;
  titulo: string;
  obrigatoria?: boolean;
}

/** As abas do modelo, na ordem em que a dona importa (Insumos → Estoque → Receitas → Produtos). */
export const ABAS_DO_MODELO: Record<AbaDoModelo, { nome: string; colunas: ColunaDoModelo[]; colunaDoNome: string }> = {
  insumos: {
    nome: 'Insumos',
    colunaDoNome: 'descricao',
    colunas: [
      { id: 'codigo', titulo: 'Código' },
      { id: 'descricao', titulo: 'Descrição', obrigatoria: true },
      { id: 'categoria', titulo: 'Categoria', obrigatoria: true },
      { id: 'unidade', titulo: 'Unidade', obrigatoria: true },
      { id: 'preco', titulo: 'Preço de compra (R$)', obrigatoria: true },
      { id: 'fc', titulo: 'Fator de correção' },
      { id: 'estoqueMinimo', titulo: 'Estoque mínimo' },
    ],
  },
  estoque: {
    nome: 'Estoque',
    colunaDoNome: 'item',
    colunas: [
      { id: 'item', titulo: 'Código ou descrição', obrigatoria: true },
      { id: 'quantidade', titulo: 'Quantidade contada', obrigatoria: true },
      { id: 'unidade', titulo: 'Unidade', obrigatoria: true },
      { id: 'data', titulo: 'Data da contagem' },
    ],
  },
  receitas: {
    nome: 'Receitas',
    colunaDoNome: 'receita',
    colunas: [
      { id: 'receita', titulo: 'Receita', obrigatoria: true },
      { id: 'categoria', titulo: 'Categoria', obrigatoria: true },
      { id: 'rendimento', titulo: 'Rendimento', obrigatoria: true },
      { id: 'unidadeDoRendimento', titulo: 'Unidade do rendimento', obrigatoria: true },
      { id: 'ingrediente', titulo: 'Ingrediente', obrigatoria: true },
      { id: 'quantidade', titulo: 'Quantidade', obrigatoria: true },
      { id: 'unidade', titulo: 'Unidade', obrigatoria: true },
    ],
  },
  passos: {
    nome: 'Passo a passo',
    colunaDoNome: 'receita',
    colunas: [
      { id: 'receita', titulo: 'Receita', obrigatoria: true },
      { id: 'ordem', titulo: 'Ordem', obrigatoria: true },
      { id: 'texto', titulo: 'Texto', obrigatoria: true },
    ],
  },
  produtos: {
    nome: 'Produtos',
    colunaDoNome: 'nome',
    colunas: [
      { id: 'nome', titulo: 'Nome', obrigatoria: true },
      { id: 'categoria', titulo: 'Categoria', obrigatoria: true },
      { id: 'descricao', titulo: 'Descrição' },
      { id: 'preco', titulo: 'Preço de venda (R$)' },
      { id: 'pesoOuQuantidade', titulo: 'Peso ou quantidade' },
      { id: 'servePessoas', titulo: 'Serve quantas pessoas' },
      { id: 'vendidoPor', titulo: 'Vendido por' },
      { id: 'disponibilidade', titulo: 'Disponibilidade' },
      { id: 'receita', titulo: 'Receita' },
    ],
  },
};

/** O cabeçalho como fica no modelo: o título e, na obrigatória, o asterisco. */
export const cabecalhoDaColuna = (c: ColunaDoModelo) => (c.obrigatoria ? `${c.titulo}*` : c.titulo);

/** Quantas linhas uma aba pode ter. */
export const MAXIMO_DE_LINHAS = 5000;
/** O maior texto aceito numa célula (o mesmo limite de um passo da receita). */
export const MAXIMO_DA_CELULA = 1000;
/** O começo do nome que marca a linha de exemplo do modelo: ela nunca é importada. */
export const MARCA_DO_EXEMPLO = 'Exemplo:';

/**
 * A chave que compara nomes: sem acento, sem diferença de maiúsculas, com os espaços repetidos juntados e sem a
 * pontuação do fim ("castanha do pará." = "Castanha do Pará").
 */
export const chaveDeComparacao = (texto: string): string =>
  normalizarNome(texto)
    .replace(/[\s.,;:!?…]+$/u, '')
    .trim();

/**
 * Um índice pelas chaves (de comparação) de cada item: achar pelo nome numa lista de quase dois mil insumos sem
 * percorrer a lista a cada linha da planilha.
 */
export function indicePorChave<T>(itens: readonly T[], chaves: (i: T) => readonly string[]): (chave: string) => T[] {
  const mapa = new Map<string, T[]>();
  for (const item of itens)
    for (const chave of new Set(chaves(item))) {
      if (!chave) continue;
      const lista = mapa.get(chave);
      if (lista) lista.push(item);
      else mapa.set(chave, [item]);
    }
  return (chave) => mapa.get(chave) ?? [];
}

/** A chave de um título de coluna ou de aba: como a de comparação, sem o asterisco e sem o que vem entre parênteses. */
export const chaveDoTitulo = (texto: string): string => chaveDeComparacao(texto.replace(/\*/g, ' ').replace(/\([^)]*\)/g, ' '));

/** A coluna do modelo com este cabeçalho (o asterisco e o "(R$)" não contam); `undefined` para coluna que o modelo não tem. */
export function colunaPeloCabecalho(aba: AbaDoModelo, cabecalho: string): ColunaDoModelo | undefined {
  const chave = chaveDoTitulo(cabecalho);
  return chave ? ABAS_DO_MODELO[aba].colunas.find((c) => chaveDoTitulo(c.titulo) === chave) : undefined;
}

/** A aba do modelo com este nome; `undefined` para as outras ("Como preencher", as listas). */
export function abaPeloNome(nome: string): AbaDoModelo | undefined {
  const chave = chaveDoTitulo(nome);
  return (Object.keys(ABAS_DO_MODELO) as AbaDoModelo[]).find((a) => chaveDoTitulo(ABAS_DO_MODELO[a].nome) === chave);
}

/** O texto da célula, sem os espaços das pontas (e os repetidos); vazio = `''`. Números viram texto com vírgula. */
export function textoDaCelula(v: ValorDaCelula | undefined): string {
  if (v === null || v === undefined) return '';
  if (typeof v === 'number') return Number.isFinite(v) ? String(v).replace('.', ',') : '';
  return String(v).replace(/\s+/g, ' ').trim();
}

export const celulaVazia = (v: ValorDaCelula | undefined) => textoDaCelula(v) === '';

/**
 * Dinheiro ou quantidade escritos de qualquer jeito: "R$ 1.234,56", "1234,56", "1234.56", "1.234.567" ou o número da
 * célula. Com ponto e vírgula juntos, o último é o decimal. Só vírgula: decimal. Só um ponto: decimal (1234.56); mais
 * de um ponto: milhar. `null` quando não é um número.
 */
export function lerNumeroDaCelula(v: ValorDaCelula | undefined): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  let t = textoDaCelula(v).replace(/^R\$\s*/i, '').replace(/\s/g, '');
  if (!t) return null;
  const virgulas = (t.match(/,/g) ?? []).length;
  const pontos = (t.match(/\./g) ?? []).length;
  if (virgulas && pontos) {
    const decimal = t.lastIndexOf(',') > t.lastIndexOf('.') ? ',' : '.';
    const milhar = decimal === ',' ? '.' : ',';
    if ((t.match(new RegExp(`\\${decimal}`, 'g')) ?? []).length > 1) return null;
    t = t.split(milhar).join('').replace(decimal, '.');
  } else if (virgulas) {
    if (virgulas > 1) return null;
    t = t.replace(',', '.');
  } else if (pontos > 1) t = t.split('.').join('');
  if (!/^-?\d+(\.\d+)?$/.test(t)) return null;
  return Number(t);
}

/**
 * Um número opcional da célula: `valor` quando preenchida e válida (pela regra `vale`), `invalido` quando preenchida e
 * não é um número que vale. Vazia: nem um nem outro.
 */
export function numeroOpcional(v: ValorDaCelula | undefined, vale: (n: number) => boolean): { valor?: number; invalido: boolean } {
  if (celulaVazia(v)) return { invalido: false };
  const n = lerNumeroDaCelula(v);
  return n !== null && vale(n) ? { valor: n, invalido: false } : { invalido: true };
}

/** Data da célula (AAAA-MM-DD, DD/MM/AAAA ou DD/MM/AA) como AAAA-MM-DD; `null` quando não é uma data de verdade. */
export function lerDataDaCelula(v: ValorDaCelula | undefined): string | null {
  const t = textoDaCelula(v);
  let a: number, m: number, d: number;
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(t);
  const br = /^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/.exec(t);
  if (iso) [a, m, d] = [Number(iso[1]), Number(iso[2]), Number(iso[3])];
  else if (br) [d, m, a] = [Number(br[1]), Number(br[2]), br[3].length === 2 ? 2000 + Number(br[3]) : Number(br[3])];
  else return null;
  const data = new Date(Date.UTC(a, m - 1, d));
  if (data.getUTCFullYear() !== a || data.getUTCMonth() !== m - 1 || data.getUTCDate() !== d) return null;
  return `${a}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** A linha de exemplo do modelo (o nome começa por "Exemplo:"): nunca é importada. */
export const ehLinhaDeExemplo = (aba: AbaDoModelo, l: LinhaBruta) => chaveDeComparacao(textoDaCelula(l.celulas[ABAS_DO_MODELO[aba].colunaDoNome])).startsWith('exemplo:');

/** Linha sem nada escrito. */
export const ehLinhaVazia = (l: LinhaBruta) => Object.values(l.celulas).every(celulaVazia);

/**
 * As linhas que valem de uma aba, como chegam (da tela ou ao servidor): só as colunas do modelo, cada célula conferida
 * (texto, número ou nada) e cortada no tamanho máximo; sem as vazias e sem as de exemplo. `ignoradas`: quantas saíram.
 */
export function linhasQueValem(aba: AbaDoModelo, linhas: unknown): { linhas: LinhaBruta[]; ignoradas: number; erro?: string } {
  if (!Array.isArray(linhas)) return { linhas: [], ignoradas: 0, erro: 'Planilha inválida.' };
  const ids = new Set(ABAS_DO_MODELO[aba].colunas.map((c) => c.id));
  const limpas: LinhaBruta[] = [];
  let ignoradas = 0;
  for (const bruta of linhas) {
    const l = (bruta ?? {}) as Partial<LinhaBruta>;
    const celulas: Record<string, ValorDaCelula> = {};
    for (const [id, v] of Object.entries(l.celulas && typeof l.celulas === 'object' ? l.celulas : {})) {
      if (!ids.has(id)) continue;
      celulas[id] = typeof v === 'number' ? (Number.isFinite(v) ? v : null) : typeof v === 'string' ? v.slice(0, MAXIMO_DA_CELULA + 1) : null;
    }
    const linha: LinhaBruta = { linha: Number.isInteger(l.linha) ? (l.linha as number) : 0, celulas };
    if (ehLinhaVazia(linha) || ehLinhaDeExemplo(aba, linha)) ignoradas++;
    else limpas.push(linha);
  }
  if (limpas.length > MAXIMO_DE_LINHAS) return { linhas: [], ignoradas, erro: `A aba ${ABAS_DO_MODELO[aba].nome} tem mais de ${MAXIMO_DE_LINHAS.toLocaleString('pt-BR')} linhas.` };
  return { linhas: limpas, ignoradas };
}

/** As células obrigatórias vazias e os textos longos demais da linha, como erros. */
export function errosDasCelulas(aba: AbaDoModelo, l: LinhaBruta, obrigatorias: readonly string[] = ABAS_DO_MODELO[aba].colunas.filter((c) => c.obrigatoria).map((c) => c.id)): string[] {
  const erros: string[] = [];
  for (const c of ABAS_DO_MODELO[aba].colunas) {
    if (obrigatorias.includes(c.id) && celulaVazia(l.celulas[c.id])) erros.push(`${c.titulo.replace(/ \(R\$\)$/, '')} em branco.`);
    if (textoDaCelula(l.celulas[c.id]).length > MAXIMO_DA_CELULA) erros.push(`${c.titulo}: o texto pode ter até ${MAXIMO_DA_CELULA.toLocaleString('pt-BR')} letras.`);
  }
  return erros;
}

export type SituacaoDaLinha = 'novo' | 'atualizar' | 'igual' | 'erro';

/** O que muda num item que já existe: o campo, como está e como fica. */
export interface Mudanca {
  campo: string;
  antes: string;
  depois: string;
}

/** Uma linha da prévia (um item; uma receita junta as linhas dela). `plano`: o que gravar (só para quem aplica). */
export interface LinhaDaPrevia<P = unknown> {
  linhas: number[];
  nome: string;
  situacao: SituacaoDaLinha;
  mudancas: Mudanca[];
  avisos: string[];
  erros: string[];
  plano?: P;
}

export interface Previa<P = unknown> {
  tipo: TipoDeImportacao;
  itens: LinhaDaPrevia<P>[];
  /** Linhas vazias e de exemplo, que não contam. */
  ignoradas: number;
  /** Erro da aba inteira (mais linhas que o limite): nada dela é importado. */
  erro?: string;
}

/** O que a importação fez: quantos criados, atualizados e sem mudança, e os recusados com o motivo. */
export interface ResumoDaImportacao {
  tipo: TipoDeImportacao;
  criados: number;
  atualizados: number;
  semMudanca: number;
  recusados: { linhas: number[]; nome: string; erros: string[] }[];
}

/** O resumo de uma prévia aplicada (os novos foram criados, os de atualizar atualizados, os com erro recusados). */
export function resumoDaPrevia(p: Previa): ResumoDaImportacao {
  const conta = (s: SituacaoDaLinha) => p.itens.filter((i) => i.situacao === s).length;
  return {
    tipo: p.tipo,
    criados: conta('novo'),
    atualizados: conta('atualizar'),
    semMudanca: conta('igual'),
    recusados: [
      ...(p.erro ? [{ linhas: [], nome: ABAS_DO_MODELO[p.tipo].nome, erros: [p.erro] }] : []),
      ...p.itens.filter((i) => i.situacao === 'erro').map((i) => ({ linhas: i.linhas, nome: i.nome, erros: i.erros })),
    ],
  };
}

/** "linha 5" ou "linhas 5 a 9" (ou "linhas 5, 7 e 9"). */
export function rotuloDasLinhas(linhas: readonly number[]): string {
  const ordenadas = [...new Set(linhas)].sort((a, b) => a - b);
  if (!ordenadas.length) return '';
  if (ordenadas.length === 1) return `linha ${ordenadas[0]}`;
  const seguidas = ordenadas.every((n, i) => i === 0 || n === ordenadas[i - 1] + 1);
  if (seguidas) return `linhas ${ordenadas[0]} a ${ordenadas[ordenadas.length - 1]}`;
  return `linhas ${ordenadas.slice(0, -1).join(', ')} e ${ordenadas[ordenadas.length - 1]}`;
}

/** Os recusados como texto, um por linha, para copiar ou baixar. */
export function textoDosRecusados(r: ResumoDaImportacao): string {
  return r.recusados.map((x) => [rotuloDasLinhas(x.linhas), x.nome, x.erros.join(' ')].filter(Boolean).join(' · ')).join('\n');
}

/** A mensagem da linha que repete um item de outra linha da planilha. */
export const mensagemDeRepetido = (linha: number) => `Repetido na planilha (linha ${linha}).`;

/** Número no jeito brasileiro, para a prévia (até 3 casas). */
export const numeroDaPrevia = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 3 });
export const reaisDaPrevia = (n: number) =>
  n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: n !== 0 && Math.abs(n) < 0.1 ? 4 : 2 }).replace(/\u00a0/g, ' '); // Regra+: o espaço sem quebra escrito como \u00a0 (o lint não aceita o caractere solto); o mesmo da origem

/**
 * Um código curto de um arquivo (os bytes), para a chave das linhas do estoque: o mesmo arquivo dá sempre o mesmo
 * código, e importar de novo não lança outra vez (FNV-1a de 32 bits, duas vezes com sementes diferentes).
 */
export function codigoDoArquivo(bytes: Uint8Array): string {
  let a = 0x811c9dc5;
  let b = 0x01000193 ^ bytes.length;
  for (let i = 0; i < bytes.length; i++) {
    a = Math.imul(a ^ bytes[i], 0x01000193) >>> 0;
    b = Math.imul(b ^ bytes[i] ^ (i & 0xff), 0x01000193) >>> 0;
  }
  return a.toString(16).padStart(8, '0') + b.toString(16).padStart(8, '0') + bytes.length.toString(16);
}

/**
 * Uma aba em CSV (uma aba só por arquivo): separador ponto e vírgula ou vírgula (o da primeira linha), aspas duplas
 * para o texto com separador. A primeira linha é o cabeçalho. Devolve as linhas da aba como as do arquivo .xlsx.
 */
export function lerCsv(aba: AbaDoModelo, texto: string): { linhas: LinhaBruta[]; faltando: string[] } {
  const semBom = texto.replace(/^\ufeff/, ''); // Regra+: o BOM escrito como \ufeff (o lint não aceita o caractere solto); o mesmo da origem
  const primeira = semBom.split(/\r?\n/, 1)[0] ?? '';
  const separador = (primeira.match(/;/g) ?? []).length >= (primeira.match(/,/g) ?? []).length ? ';' : ',';
  const registros: string[][] = [];
  let campo = '';
  let registro: string[] = [];
  let aspas = false;
  for (let i = 0; i < semBom.length; i++) {
    const c = semBom[i];
    if (aspas) {
      if (c === '"' && semBom[i + 1] === '"') {
        campo += '"';
        i++;
      } else if (c === '"') aspas = false;
      else campo += c;
    } else if (c === '"') aspas = true;
    else if (c === separador) {
      registro.push(campo);
      campo = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && semBom[i + 1] === '\n') i++;
      registro.push(campo);
      registros.push(registro);
      registro = [];
      campo = '';
    } else campo += c;
  }
  if (campo !== '' || registro.length) {
    registro.push(campo);
    registros.push(registro);
  }
  const [cabecalho = [], ...resto] = registros;
  return linhasPelasColunas(aba, cabecalho, resto.map((valores, i) => ({ numero: i + 2, valores })));
}

/**
 * As linhas da aba pelas colunas do modelo: o cabeçalho diz qual coluna é qual (as que o modelo não tem são
 * ignoradas). `faltando`: as colunas obrigatórias que não estão no cabeçalho.
 */
export function linhasPelasColunas(aba: AbaDoModelo, cabecalho: readonly ValorDaCelula[], linhas: { numero: number; valores: readonly ValorDaCelula[] }[]): { linhas: LinhaBruta[]; faltando: string[] } {
  const colunas = cabecalho.map((c) => colunaPeloCabecalho(aba, textoDaCelula(c))?.id);
  const faltando = ABAS_DO_MODELO[aba].colunas.filter((c) => c.obrigatoria && !colunas.includes(c.id)).map((c) => c.titulo);
  const lidas = linhas.map(({ numero, valores }) => {
    const celulas: Record<string, ValorDaCelula> = {};
    colunas.forEach((id, i) => {
      if (id && celulas[id] === undefined) celulas[id] = valores[i] ?? null;
    });
    return { linha: numero, celulas };
  });
  return { linhas: lidas.filter((l) => !ehLinhaVazia(l)), faltando };
}
