// Importação de listas (CSV/XLSX) para o CRM.
//
// A mesma biblioteca lê os dois formatos, então o fluxo é um só: ler → conferir
// as colunas → validar linha a linha → mostrar o que vai entrar → gravar.
// Nada é gravado antes de o usuário ver o resultado da conferência.
import {
  ORIGENS, STATUS_CLIENTE, TIPOS_FORNECEDOR, UFS, soDigitos,
} from './crm';
import { montarTelefone, partesDoTelefone, telefoneValido } from './telefone';
import { CATEGORIAS_PRODUTO } from './produtos';

// A biblioteca de planilha pesa ~440 kB. Só quem for importar uma lista paga
// esse download, então ela entra por import dinâmico na hora do uso.
const carregarXLSX = () => import('xlsx');

/** Compara cabeçalhos ignorando acento, caixa e espaço extra. */
export const normalizarCabecalho = (s: string) =>
  String(s ?? '')
    .trim()
    .toLocaleLowerCase('pt-BR')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/\s+/g, ' ');

/** Converte o texto da célula no valor gravado. Devolve erro em string. */
export interface Conversor {
  (bruto: string): { valor: unknown } | { erro: string };
  /** Presente quando o campo é uma lista fechada: serve para mostrar o rótulo
   *  de volta na prévia, em vez do código gravado. */
  opcoes?: { value: string; label: string }[];
}

export interface Coluna {
  /** Cabeçalho que aparece no modelo e é procurado no arquivo. */
  titulo: string;
  /** Campo correspondente na tabela. */
  campo: string;
  obrigatoria?: boolean;
  exemplo: string;
  converter?: Conversor;
}

/** Como o valor já convertido aparece na prévia da conferência. */
export function textoDoValor(coluna: Coluna, valor: unknown): string {
  if (valor === null || valor === undefined || valor === '') return '';
  if (typeof valor === 'boolean') return valor ? 'sim' : 'não';
  const opcao = coluna.converter?.opcoes?.find((o) => o.value === valor);
  if (opcao) return opcao.label;
  const iso = String(valor).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (iso) return `${iso[3]}/${iso[2]}/${iso[1]}`;
  return String(valor);
}

// ── Conversores reaproveitados ────────────────────────────────────────────

const soTexto = (v: string) => ({ valor: v.trim() || null });

const digitos = (v: string) => ({ valor: soDigitos(v) || null });

/**
 * Telefone da planilha vira E.164, o mesmo formato dos campos da tela.
 * Sem "+" na origem assume Brasil — é o que a planilha de um buffet traz; com
 * "+" o país escrito na célula é respeitado. Número que não passa na regra do
 * país entra como erro na conferência, e não como lixo no banco.
 */
const telefone: Conversor = (bruto: string) => {
  const v = bruto.trim();
  if (!v) return { valor: null };
  const { pais, nacional } = partesDoTelefone(v.startsWith('+') ? v : soDigitos(v));
  const montado = montarTelefone(pais, nacional);
  if (!telefoneValido(montado)) return { erro: 'telefone inválido' };
  return { valor: montado };
};

/**
 * O WhatsApp do cliente: obrigatório e chave única no buffet (decisão do dono
 * de 28/09/2026). Linha sem ele fica de fora, com o motivo na conferência.
 */
const telefoneObrigatorio: Conversor = (bruto: string) =>
  bruto.trim() ? telefone(bruto) : { erro: 'obrigatório para cadastrar o cliente' };

/** Aceita o rótulo ("Instagram") ou o próprio código ("instagram"). */
const daLista = (lista: { value: string; label: string }[], nomeDoCampo: string): Conversor => {
  const conv: Conversor = (bruto: string) => {
    const v = bruto.trim();
    if (!v) return { valor: null };
    const alvo = normalizarCabecalho(v);
    const achado = lista.find(
      (o) => normalizarCabecalho(o.label) === alvo || normalizarCabecalho(o.value) === alvo
    );
    if (!achado) {
      return { erro: `${nomeDoCampo} inválido: "${v}". Use um destes: ${lista.map((o) => o.label).join(', ')}` };
    }
    return { valor: achado.value };
  };
  conv.opcoes = lista;
  return conv;
};

const dataISO = (bruto: string) => {
  const v = bruto.trim();
  if (!v) return { valor: null };
  // dd/mm/aaaa (como o Excel brasileiro exporta) ou aaaa-mm-dd
  const br = v.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (br) return { valor: `${br[3]}-${br[2]}-${br[1]}` };
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return { valor: v };

  // Número de série do Excel (dias desde 30/12/1899). Aparece quando a célula
  // está formatada como data e a planilha não traz o texto.
  if (/^\d+(\.\d+)?$/.test(v)) {
    const dias = Math.floor(Number(v));
    if (dias > 0 && dias < 100000) {
      const d = new Date(Date.UTC(1899, 11, 30) + dias * 86_400_000);
      return { valor: d.toISOString().slice(0, 10) };
    }
  }
  return { erro: `data inválida: "${v}". Use dd/mm/aaaa.` };
};

const numero = (bruto: string) => {
  const v = bruto.trim();
  if (!v) return { valor: null };
  const n = Number(v.replace(/\./g, '').replace(',', '.'));
  if (Number.isNaN(n)) return { erro: `número inválido: "${v}"` };
  return { valor: n };
};

const uf = (bruto: string) => {
  const v = bruto.trim().toUpperCase();
  if (!v) return { valor: null };
  if (!UFS.includes(v)) return { erro: `UF inválida: "${bruto}"` };
  return { valor: v };
};

const simNao = (bruto: string) => {
  const v = normalizarCabecalho(bruto);
  if (!v) return { valor: false };
  if (['sim', 's', 'true', '1', 'x'].includes(v)) return { valor: true };
  if (['nao', 'n', 'false', '0'].includes(v)) return { valor: false };
  return { erro: `use "sim" ou "não" (recebido: "${bruto}")` };
};

// ── Modelos ───────────────────────────────────────────────────────────────

export const COLUNAS_CLIENTE: Coluna[] = [
  { titulo: 'Nome',        campo: 'nome',       obrigatoria: true, exemplo: 'Ana Paula Ribeiro', converter: (v) => (v.trim() ? { valor: v.trim() } : { erro: 'nome é obrigatório' }) },
  { titulo: 'Tipo',        campo: 'tipo_pessoa', exemplo: 'Pessoa física',
    converter: daLista([{ value: 'pf', label: 'Pessoa física' }, { value: 'pj', label: 'Pessoa jurídica' }], 'tipo') },
  { titulo: 'WhatsApp',    campo: 'telefone',   obrigatoria: true, exemplo: '(11) 98765-4321', converter: telefoneObrigatorio },
  { titulo: 'E-mail',      campo: 'email',      exemplo: 'ana@email.com',   converter: soTexto },
  { titulo: 'CPF/CNPJ',    campo: 'documento',  exemplo: '312.456.789-01',  converter: digitos },
  { titulo: 'Nascimento',  campo: 'data_nascimento', exemplo: '12/03/1994', converter: dataISO },
  { titulo: 'Origem',      campo: 'origem',     exemplo: 'Instagram',       converter: daLista(ORIGENS, 'origem') },
  { titulo: 'Status',      campo: 'status',     exemplo: 'Lead',            converter: daLista(STATUS_CLIENTE, 'status') },
  { titulo: 'Cidade',      campo: 'cidade',     exemplo: 'São Paulo',       converter: soTexto },
  { titulo: 'UF',          campo: 'uf',         exemplo: 'SP',              converter: uf },
  { titulo: 'Observações', campo: 'observacoes', exemplo: 'Indicada pela Marina', converter: soTexto },
];

export const COLUNAS_FORNECEDOR: Coluna[] = [
  { titulo: 'Nome',       campo: 'nome',    obrigatoria: true, exemplo: 'Hortifrúti Bom Preço', converter: (v) => (v.trim() ? { valor: v.trim() } : { erro: 'nome é obrigatório' }) },
  { titulo: 'Tipo',       campo: 'tipo',    exemplo: 'Insumo', converter: daLista(TIPOS_FORNECEDOR, 'tipo') },
  { titulo: 'Categoria',  campo: 'categoria', exemplo: 'Hortifrúti', converter: soTexto },
  { titulo: 'CNPJ',       campo: 'cnpj',    exemplo: '11.222.333/0001-44', converter: digitos },
  { titulo: 'Telefone',   campo: 'telefone', exemplo: '(11) 4004-0001', converter: telefone },
  { titulo: 'E-mail',     campo: 'email',   exemplo: 'vendas@bompreco.com.br', converter: soTexto },
  { titulo: 'Vendedor',   campo: 'contato_nome', exemplo: 'Seu Jorge', converter: soTexto },
  { titulo: 'WhatsApp do vendedor', campo: 'contato_telefone', exemplo: '(11) 99111-0001', converter: telefone },
  { titulo: 'Prazo de pagamento (dias)', campo: 'prazo_pagamento_dias', exemplo: '14', converter: numero },
  { titulo: 'Prazo de entrega (dias)',   campo: 'prazo_entrega_dias',   exemplo: '1',  converter: numero },
  { titulo: 'Cidade',     campo: 'cidade', exemplo: 'São Paulo', converter: soTexto },
  { titulo: 'UF',         campo: 'uf',     exemplo: 'SP', converter: uf },
  { titulo: 'Também é parceiro', campo: 'indica_clientes', exemplo: 'não', converter: simNao },
  { titulo: 'Observações', campo: 'observacoes', exemplo: 'Melhor preço de folhas', converter: soTexto },
];

/**
 * Número com casas, maior que zero. Com vírgula é o formato brasileiro
 * ("1.250,5"); sem vírgula o ponto é decimal ("1.25"), que é como o Excel
 * entrega a célula numérica. O `numero` de cima trata todo ponto como milhar,
 * o que serve para dias e não para fator de correção.
 */
const decimalPositivo = (bruto: string) => {
  const v = bruto.trim();
  if (!v) return { valor: null };
  const n = Number(v.includes(',') ? v.replace(/\./g, '').replace(',', '.') : v);
  if (Number.isNaN(n) || n <= 0) return { erro: `número inválido: "${v}". Use um valor maior que zero.` };
  return { valor: n };
};

const categoriaObrigatoria = (lista: readonly string[]): Conversor => {
  const daCategoria = daLista(lista.map((c) => ({ value: c, label: c })), 'categoria');
  const conv: Conversor = (bruto: string) =>
    (bruto.trim() ? daCategoria(bruto) : { erro: 'categoria é obrigatória' });
  conv.opcoes = daCategoria.opcoes;
  return conv;
};

const MEDIDA_DA_PLANILHA = daLista(
  [{ value: 'g', label: 'g' }, { value: 'ml', label: 'ml' }, { value: 'un', label: 'un' }], 'medida');

/** Produtos e preços, aba Produtos. Sem preço: o preço se registra na tela, com data e região. */
export const COLUNAS_PRODUTO: Coluna[] = [
  { titulo: 'Nome',       campo: 'nome',      obrigatoria: true, exemplo: 'Creme de leite fresco', converter: (v) => (v.trim() ? { valor: v.trim() } : { erro: 'nome é obrigatório' }) },
  { titulo: 'Categoria',  campo: 'categoria', obrigatoria: true, exemplo: 'Laticínios', converter: categoriaObrigatoria(CATEGORIAS_PRODUTO) },
  { titulo: 'Marca',      campo: 'marca',     exemplo: 'Fazenda Boa Vista', converter: soTexto },
  { titulo: 'Medida',     campo: 'medida',    exemplo: 'ml', converter: MEDIDA_DA_PLANILHA },
  { titulo: 'Embalagem',  campo: 'embalagem', exemplo: '1000', converter: decimalPositivo },
  { titulo: 'Fator de correção', campo: 'fator_correcao', exemplo: '1', converter: decimalPositivo },
  { titulo: 'Código de barras',  campo: 'codigo_barras',  exemplo: '7891000100103', converter: digitos },
  { titulo: 'Observações', campo: 'observacoes', exemplo: 'Comprar na véspera', converter: soTexto },
];

// ── Modelo para download ──────────────────────────────────────────────────

/** Planilha com os cabeçalhos exatos e uma linha de exemplo para apagar. */
export async function baixarModelo(colunas: Coluna[], nomeArquivo: string) {
  const XLSX = await carregarXLSX();
  const linhas = [
    colunas.map((c) => c.titulo),
    colunas.map((c) => c.exemplo),
    // Aviso na própria planilha, para quem não lê a tela: a linha de cima é
    // demonstração. Ela também é reconhecida e pulada na importação (ver
    // `ehLinhaExemplo`), então esquecer de apagar não cria um cliente falso.
    [AVISO_EXEMPLO],
  ];
  const ws = XLSX.utils.aoa_to_sheet(linhas);
  ws['!cols'] = colunas.map((c) => ({ wch: Math.max(c.titulo.length, c.exemplo.length) + 4 }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Modelo');
  XLSX.writeFile(wb, nomeArquivo);
}

// ── Leitura e conferência ─────────────────────────────────────────────────

/** Texto que o modelo escreve embaixo da linha de demonstração. */
export const AVISO_EXEMPLO = '↑ Esta linha é só um exemplo. Apague antes de importar (se esquecer, ela é ignorada).';

/**
 * A linha é a demonstração que veio no modelo? É quando TODA célula preenchida
 * repete, palavra por palavra, o exemplo daquela coluna. Uma linha de verdade
 * que por acaso tenha um campo igual ao exemplo continua entrando — só a cópia
 * inteira é reconhecida.
 */
function ehLinhaExemplo(bruta: unknown[], colunas: Coluna[], posicao: Map<string, number>): boolean {
  let iguais = 0;
  for (const c of colunas) {
    const idx = posicao.get(c.campo);
    const valor = idx === undefined ? '' : textoDaCelula(bruta[idx]).trim();
    if (valor === '') continue;
    if (valor.toLocaleLowerCase('pt-BR') !== c.exemplo.trim().toLocaleLowerCase('pt-BR')) return false;
    iguais++;
  }
  // Pelo menos dois campos batendo: uma linha com só o nome igual ao exemplo
  // pode ser coincidência, a planilha inteira repetida não é.
  return iguais >= 2;
}

export interface LinhaImportada {
  /** Número da linha na planilha, contando o cabeçalho (para o usuário achar). */
  linha: number;
  dados: Record<string, unknown>;
  erros: string[];
  /** Já existe um cadastro com este telefone/documento. */
  duplicada?: boolean;
  /** A repetição é com OUTRA LINHA do próprio arquivo, não com o cadastro. */
  repetidaNoArquivo?: boolean;
  /** Por que a linha repetida fica de fora ("WhatsApp já está no cadastro de Aline"). */
  motivo?: string;
}

/**
 * Marca as linhas que repetem uma chave, e o porquê de cada uma. São duas
 * repetições diferentes, e as duas ficam de fora na hora de gravar:
 *  1. contra o que JÁ ESTÁ CADASTRADO;
 *  2. contra outra linha DO PRÓPRIO ARQUIVO: a primeira entra, as seguintes
 *     ficam de fora (antes as duas entravam e o cadastro nascia duplicado).
 *
 * Linha com erro não entra, então também não ocupa a chave: a próxima linha
 * com o mesmo número é a que entra.
 *
 * `existentes` como Map leva o nome de quem já tem a chave, para o motivo dizer
 * com quem a linha bate. Uma linha pode ter mais de uma chave (o telefone e o
 * documento, no cliente): qualquer uma que repita já tira a linha.
 */
export function marcarRepetidas(
  linhas: LinhaImportada[],
  existentes: Set<string> | Map<string, string>,
  chavesDaLinha: (dados: Record<string, unknown>) => string | (string | null)[] | null,
  rotuloDaChave?: (chave: string) => string,
): void {
  /** Chave → número da linha do arquivo que ficou com ela. */
  const vistas = new Map<string, number>();
  for (const l of linhas) {
    if (l.erros.length > 0) continue;
    const bruto = chavesDaLinha(l.dados);
    const chaves = (Array.isArray(bruto) ? bruto : [bruto]).filter((k): k is string => !!k);

    for (const k of chaves) {
      const rotulo = rotuloDaChave?.(k);
      if (existentes.has(k)) {
        const dono = existentes instanceof Map ? existentes.get(k) : undefined;
        l.duplicada = true;
        l.motivo = rotulo
          ? `${rotulo} já está no cadastro${dono ? ` de ${dono}` : ''}`
          : `Já está no cadastro${dono ? ` de ${dono}` : ''}`;
        break;
      }
      const primeira = vistas.get(k);
      if (primeira !== undefined) {
        l.duplicada = true;
        l.repetidaNoArquivo = true;
        l.motivo = rotulo ? `${rotulo} igual ao da linha ${primeira}` : `Igual à linha ${primeira}`;
        break;
      }
    }
    if (!l.duplicada) chaves.forEach((k) => vistas.set(k, l.linha));
  }
}

export interface Conferencia {
  /** Quantas linhas de demonstração do modelo foram reconhecidas e puladas. */
  exemplosIgnorados?: number;
  colunasEncontradas: string[];
  colunasFaltando: string[];
  colunasIgnoradas: string[];
  linhas: LinhaImportada[];
  erroGeral?: string;
}

const ehCsv = (f: File) =>
  /\.csv$/i.test(f.name) || f.type === 'text/csv';

/** Texto da célula. Data vira aaaa-mm-dd pelos componentes locais, que são os
 *  que o usuário vê na planilha. */
const textoDaCelula = (v: unknown): string => {
  if (v === null || v === undefined) return '';
  if (v instanceof Date) {
    const p = (n: number) => String(n).padStart(2, '0');
    return `${v.getFullYear()}-${p(v.getMonth() + 1)}-${p(v.getDate())}`;
  }
  return String(v);
};

/**
 * Decodifica o CSV. O Excel do Windows salva em ANSI (windows-1252) por
 * padrão, mas "Salvar como CSV UTF-8" e qualquer sistema web mandam UTF-8 —
 * então tenta UTF-8 primeiro e só cai para o outro se der byte inválido.
 */
function lerTexto(buf: ArrayBuffer): string {
  let texto: string;
  try {
    texto = new TextDecoder('utf-8', { fatal: true }).decode(buf);
  } catch {
    texto = new TextDecoder('windows-1252').decode(buf);
  }
  // BOM que o Excel gruda na frente. Escrito como \uFEFF, e não o caractere
  // em si: ele é invisível, o lint recusa e um editor pode apagá-lo sem aviso.
  return texto.replace(/^\uFEFF/, '');
}

/**
 * Lê o arquivo e confere contra o modelo. Não grava nada — devolve o retrato
 * do que aconteceria, para o usuário decidir.
 */
export async function conferirArquivo(file: File, colunas: Coluna[]): Promise<Conferencia> {
  const vazia = (erro: string): Conferencia =>
    ({ colunasEncontradas: [], colunasFaltando: [], colunasIgnoradas: [], linhas: [], erroGeral: erro });

  let XLSX: Awaited<ReturnType<typeof carregarXLSX>>;
  try {
    XLSX = await carregarXLSX();
  } catch {
    return vazia('Não foi possível carregar o leitor de planilhas. Verifique a conexão e tente de novo.');
  }

  let matriz: unknown[][];
  try {
    const buf = await file.arrayBuffer();
    const wb = ehCsv(file)
      // CSV entra como texto já decodificado (senão acento vira "Ã­") e com
      // raw: true, para "10/05/1990" continuar sendo 10 de maio e não virar
      // número de série na leitura americana.
      ? XLSX.read(lerTexto(buf), { type: 'string', raw: true })
      : XLSX.read(buf, { type: 'array', cellDates: true });
    const primeira = wb.SheetNames[0];
    if (!primeira) return vazia('A planilha está vazia.');
    // raw: true entrega a data como Date em vez de texto no formato da célula
    // (que varia de planilha para planilha, inclusive "3/11/88").
    matriz = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[primeira], {
      header: 1, blankrows: false, defval: '', raw: true,
    });
  } catch {
    return vazia('Não foi possível ler o arquivo. Use .csv ou .xlsx.');
  }

  if (matriz.length === 0) return vazia('A planilha está vazia.');

  const cabecalho = (matriz[0] ?? []).map((c) => textoDaCelula(c).trim());
  const cabecalhoNorm = cabecalho.map(normalizarCabecalho);

  // Cada coluna do modelo procura sua posição no arquivo.
  const posicao = new Map<string, number>();
  colunas.forEach((c) => {
    const i = cabecalhoNorm.indexOf(normalizarCabecalho(c.titulo));
    if (i >= 0) posicao.set(c.campo, i);
  });

  const colunasEncontradas = colunas.filter((c) => posicao.has(c.campo)).map((c) => c.titulo);
  const colunasFaltando = colunas
    .filter((c) => c.obrigatoria && !posicao.has(c.campo))
    .map((c) => c.titulo);
  const titulosConhecidos = colunas.map((c) => normalizarCabecalho(c.titulo));
  const colunasIgnoradas = cabecalho.filter(
    (h, i) => h !== '' && !titulosConhecidos.includes(cabecalhoNorm[i])
  );

  if (colunasFaltando.length > 0) {
    return {
      colunasEncontradas, colunasFaltando, colunasIgnoradas, linhas: [],
      erroGeral: `Faltam colunas obrigatórias: ${colunasFaltando.join(', ')}.`,
    };
  }

  const linhas: LinhaImportada[] = [];
  let exemplosIgnorados = 0;
  for (let i = 1; i < matriz.length; i++) {
    const bruta = matriz[i] ?? [];
    // Linha totalmente vazia é ignorada em silêncio (rodapé de planilha).
    if (bruta.every((c) => textoDaCelula(c).trim() === '')) continue;
    // O aviso que o próprio modelo escreve.
    if (textoDaCelula(bruta[0]).trim().startsWith('↑ Esta linha')) continue;
    // A linha de demonstração do modelo: quem baixa, preenche embaixo e esquece
    // de apagar acabava importando "Ana Paula Ribeiro" como cliente.
    if (ehLinhaExemplo(bruta, colunas, posicao)) { exemplosIgnorados++; continue; }

    const dados: Record<string, unknown> = {};
    const erros: string[] = [];

    colunas.forEach((c) => {
      const idx = posicao.get(c.campo);
      const bruto = idx === undefined ? '' : textoDaCelula(bruta[idx]);
      const r = c.converter ? c.converter(bruto) : { valor: bruto.trim() || null };
      if ('erro' in r) erros.push(`${c.titulo}: ${r.erro}`);
      else if (r.valor !== null && r.valor !== undefined) dados[c.campo] = r.valor;
    });

    linhas.push({ linha: i + 1, dados, erros });
  }

  if (linhas.length === 0) {
    return {
      colunasEncontradas, colunasFaltando, colunasIgnoradas, linhas: [], exemplosIgnorados,
      erroGeral: exemplosIgnorados > 0
        ? 'O arquivo só tem a linha de exemplo do modelo. Preencha com os seus dados e suba de novo.'
        : 'O arquivo não tem nenhuma linha de dados.',
    };
  }

  return { colunasEncontradas, colunasFaltando, colunasIgnoradas, linhas, exemplosIgnorados };
}
