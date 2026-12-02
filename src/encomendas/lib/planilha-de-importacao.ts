/**
 * O arquivo .xlsx da importação (26/10/2026): o modelo para baixar, feito no navegador com as categorias de agora, e a
 * leitura da planilha preenchida. Usa a biblioteca `exceljs`, grande: este arquivo só é carregado na hora (import
 * dinâmico, na janela de importação), para a tela principal não crescer.
 */
import ExcelJS from 'exceljs';
import { DISPONIBILIDADES } from '@/encomendas/dominio/produtos';
import { UNIDADES } from '@/encomendas/dominio/insumos';
import { ABAS_DO_MODELO, abaPeloNome, cabecalhoDaColuna, linhasPelasColunas, MARCA_DO_EXEMPLO, MAXIMO_DE_LINHAS, type AbaDoModelo, type LinhaBruta, type ValorDaCelula } from '@/encomendas/dominio/importacao';

export interface LeituraDaAba {
  linhas: LinhaBruta[];
  /** As colunas obrigatórias que faltam no cabeçalho (a aba não é importada). */
  faltando: string[];
}
export type LeituraDaPlanilha = Partial<Record<AbaDoModelo, LeituraDaAba>>;

/** O nome do arquivo do modelo. */
export const NOME_DO_MODELO = 'modelo-de-importacao.xlsx';

const ORDEM: AbaDoModelo[] = ['insumos', 'estoque', 'receitas', 'passos', 'produtos'];

/** A linha de exemplo de cada aba (o nome começa por "Exemplo:", e ela nunca é importada). */
function exemplos(categoriaDoInsumo: string): Record<AbaDoModelo, ValorDaCelula[][]> {
  // padrão-dos-textos: manter (os nomes dos exemplos vêm depois de "Exemplo:" e são nomes de itens)
  return {
    // padrão-dos-textos: manter
    insumos: [['MP0001', `${MARCA_DO_EXEMPLO} Açúcar cristal`, categoriaDoInsumo, 'kg', 4.59, 1, 5]],
    // padrão-dos-textos: manter
    estoque: [[`${MARCA_DO_EXEMPLO} Açúcar cristal`, 12.5, 'kg', '26/10/2026']],
    receitas: [
      // padrão-dos-textos: manter
      [`${MARCA_DO_EXEMPLO} Bolo simples`, 'Sobremesas', 1.2, 'kg', 'Farinha de trigo', 0.5, 'kg'],
      // padrão-dos-textos: manter
      [`${MARCA_DO_EXEMPLO} Bolo simples`, 'Sobremesas', 1.2, 'kg', 'Ovo', 4, 'und'],
    ],
    // padrão-dos-textos: manter
    passos: [[`${MARCA_DO_EXEMPLO} Bolo simples`, 1, 'Misture os ingredientes secos.']],
    // padrão-dos-textos: manter
    produtos: [[`${MARCA_DO_EXEMPLO} Bolo de cenoura`, 'Sobremesas', 'Bolo com cobertura de chocolate.', 45, '1 kg', 10, 'unidade', 'À venda', `${MARCA_DO_EXEMPLO} Bolo simples`]],
  };
}

/** As instruções da aba "Como preencher", uma por linha (`categoriasDosProdutos`: a lista do buffet, 04/11/2026). */
export function instrucoesDoModelo(categoriasDosProdutos: readonly string[]): string[] {
  const nomes = ORDEM.map((a) => `"${ABAS_DO_MODELO[a].nome}"`);
  return [
    'Como preencher esta planilha',
    `Importe nesta ordem: ${nomes[0]}, ${nomes[1]}, ${nomes[2]} (com o ${nomes[3]}) e ${nomes[4]}. Cada página do sistema importa a sua aba no botão "Importar planilha".`,
    'As colunas com * são obrigatórias para itens novos. Num item que já existe, só as células preenchidas mudam: a célula vazia mantém o que está no sistema.',
    'Não mude a primeira linha de cada aba (os títulos das colunas). Só as colunas do modelo são lidas; as outras são ignoradas.',
    `Cada aba traz uma linha de exemplo, com o nome começando por "${MARCA_DO_EXEMPLO}". Ela nunca é importada: pode apagar ou deixar.`,
    'Os itens são encontrados pelo código ou pelo nome, sem diferença de acentos, maiúsculas, espaços e ponto final. O mesmo item duas vezes na planilha é recusado na segunda linha.',
    `Valores: R$ 1.234,56, 1234,56 ou 1234.56. Unidades: ${UNIDADES.join(', ')}. Até ${MAXIMO_DE_LINHAS.toLocaleString('pt-BR')} linhas por aba.`,
    `${nomes[0]}: o preço de compra é por unidade do insumo (por kg, por L, por unidade). Um preço novo passa a valer no custo das receitas e dos produtos que usam o insumo.`,
    `${nomes[1]}: cada linha é uma contagem. A quantidade contada vira o saldo do insumo (um ajuste com o motivo "Importação de planilha"). Importar o mesmo arquivo de novo não lança outra vez.`,
    `${nomes[2]}: uma linha por ingrediente. O ingrediente precisa estar cadastrado em insumos ou em preparos prontos. Categorias: ${categoriasDosProdutos.join(', ')}.`,
    `${nomes[3]}: uma linha por passo, com o nome da receita e a ordem do passo.`,
    `${nomes[4]}: o produto de mesmo nome é atualizado. O preço de venda só vale para os produtos de preço informado. Disponibilidade: ${DISPONIBILIDADES.map((d) => d.nome).join(', ')}. As fotos não entram pela planilha.`,
  ];
}

type ComValidacoes = ExcelJS.Worksheet & { dataValidations: { add(endereco: string, validacao: ExcelJS.DataValidation): void } };

/** Letra da coluna (1 → A). */
const letra = (n: number) => String.fromCharCode(64 + n);

/** O modelo para baixar: "Como preencher" e uma aba por tipo, com as listas de escolha e uma linha de exemplo. */
export async function gerarModelo(opcoes: { categoriasDosInsumos: readonly string[]; categoriasDosProdutos: readonly string[] }): Promise<ArrayBuffer> {
  const livro = new ExcelJS.Workbook();
  livro.creator = 'Encomendas';
  const como = livro.addWorksheet('Como preencher');
  como.getColumn(1).width = 120;
  instrucoesDoModelo(opcoes.categoriasDosProdutos).forEach((texto, i) => {
    const celula = como.getCell(i + 1, 1);
    celula.value = texto;
    celula.alignment = { wrapText: true, vertical: 'top' };
    if (i === 0) celula.font = { bold: true, size: 14 };
  });

  // as listas das escolhas ficam numa aba escondida (uma lista longa não cabe dentro da validação)
  const categorias = [...new Set(opcoes.categoriasDosInsumos.map((c) => c.trim()).filter(Boolean))];
  const listas = livro.addWorksheet('Listas', { state: 'veryHidden' });
  const colunasDasListas: [string, readonly string[]][] = [
    ['Unidades', UNIDADES],
    ['Categorias dos insumos', categorias.length ? categorias : ['']],
    ['Categorias dos produtos', opcoes.categoriasDosProdutos],
    ['Disponibilidade', DISPONIBILIDADES.map((d) => d.nome)],
  ];
  const faixa: Record<string, string> = {};
  colunasDasListas.forEach(([titulo, valores], i) => {
    listas.getCell(1, i + 1).value = titulo;
    valores.forEach((v, j) => (listas.getCell(j + 2, i + 1).value = v));
    faixa[titulo] = `Listas!$${letra(i + 1)}$2:$${letra(i + 1)}$${valores.length + 1}`;
  });
  const lista = (titulo: string, livre = false): ExcelJS.DataValidation => ({
    type: 'list',
    allowBlank: true,
    formulae: [faixa[titulo]],
    // nas categorias dos insumos a dona pode escrever uma nova (só avisa)
    ...(livre ? { errorStyle: 'warning', showErrorMessage: false } : { showErrorMessage: true, errorTitle: 'Valor fora da lista', error: 'Escolha um valor da lista.' }),
  });
  const escolhas: Partial<Record<AbaDoModelo, Record<string, ExcelJS.DataValidation>>> = {
    insumos: { unidade: lista('Unidades'), categoria: lista('Categorias dos insumos', true) },
    estoque: { unidade: lista('Unidades') },
    receitas: { unidade: lista('Unidades'), unidadeDoRendimento: lista('Unidades'), categoria: lista('Categorias dos produtos') },
    produtos: { categoria: lista('Categorias dos produtos'), disponibilidade: lista('Disponibilidade') },
  };

  const exemplo = exemplos(categorias[0] ?? 'SECOS');
  for (const aba of ORDEM) {
    const { nome, colunas } = ABAS_DO_MODELO[aba];
    const folha = livro.addWorksheet(nome, { views: [{ state: 'frozen', ySplit: 1 }] }) as ComValidacoes;
    folha.addRow(colunas.map(cabecalhoDaColuna));
    folha.getRow(1).font = { bold: true };
    colunas.forEach((c, i) => {
      folha.getColumn(i + 1).width = Math.max(14, cabecalhoDaColuna(c).length + 4, c.id === 'texto' || c.id === 'descricao' ? 40 : 0);
      folha.getCell(1, i + 1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: c.obrigatoria ? 'FFFCE4D6' : 'FFEDEDED' } };
      const validacao = escolhas[aba]?.[c.id];
      if (validacao) folha.dataValidations.add(`${letra(i + 1)}2:${letra(i + 1)}${MAXIMO_DE_LINHAS + 1}`, validacao);
    });
    for (const linha of exemplo[aba]) {
      const row = folha.addRow(linha);
      row.font = { italic: true, color: { argb: 'FF7F7F7F' } };
    }
  }
  livro.views = [{ x: 0, y: 0, width: 20000, height: 12000, firstSheet: 0, activeTab: 0, visibility: 'visible' }];
  return (await livro.xlsx.writeBuffer()) as ArrayBuffer;
}

/** O valor de uma célula do .xlsx como a importação lê: texto, número, data (AAAA-MM-DD) ou nada. */
function valorDaCelula(v: ExcelJS.CellValue): ValorDaCelula {
  if (v === null || v === undefined) return null;
  if (typeof v === 'number' || typeof v === 'string') return v;
  if (typeof v === 'boolean') return v ? 'Sim' : 'Não';
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v.toISOString().slice(0, 10);
  if (typeof v === 'object') {
    if ('richText' in v && Array.isArray(v.richText)) return v.richText.map((t) => t.text).join('');
    if ('result' in v) return valorDaCelula((v as ExcelJS.CellFormulaValue).result as ExcelJS.CellValue);
    if ('text' in v) return String((v as ExcelJS.CellHyperlinkValue).text);
  }
  return null;
}

/** As abas do modelo que estão no arquivo, pelas colunas do cabeçalho (as outras abas são ignoradas). */
export async function lerPlanilha(bytes: ArrayBuffer): Promise<LeituraDaPlanilha> {
  const livro = new ExcelJS.Workbook();
  try {
    await livro.xlsx.load(bytes);
  } catch {
    throw new Error('Não foi possível ler o arquivo. Use o modelo em .xlsx (ou um .csv de uma aba).');
  }
  const leitura: LeituraDaPlanilha = {};
  livro.eachSheet((folha) => {
    const aba = abaPeloNome(folha.name);
    if (!aba || leitura[aba]) return;
    const largura = Math.max(folha.actualColumnCount, folha.columnCount, 1);
    const valores = (r: ExcelJS.Row) => Array.from({ length: largura }, (_, i) => valorDaCelula(r.getCell(i + 1).value));
    const cabecalho = valores(folha.getRow(1));
    const linhas: { numero: number; valores: ValorDaCelula[] }[] = [];
    folha.eachRow({ includeEmpty: false }, (r, numero) => {
      if (numero > 1) linhas.push({ numero, valores: valores(r) });
    });
    leitura[aba] = linhasPelasColunas(aba, cabecalho, linhas);
  });
  return leitura;
}
