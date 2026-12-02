/**
 * A aba Estoque da planilha padrão: cada linha é uma CONTAGEM de um insumo (pelo código ou pela descrição). Importar
 * lança um "ajuste" que leva o saldo à quantidade contada (o saldo nunca é gravado direto: só por movimentação), com o
 * motivo "Importação de planilha" e o nome de quem entrou. A chave de cada lançamento vem do arquivo e da linha: importar
 * o mesmo arquivo de novo não lança outra vez, e a contagem igual ao saldo não lança nada.
 */
import type { Movimentacao, NovaMovimentacao } from '@/encomendas/dominio/estoque';
import {
  celulaVazia,
  chaveDeComparacao,
  errosDasCelulas,
  indicePorChave,
  lerDataDaCelula,
  numeroOpcional,
  linhasQueValem,
  mensagemDeRepetido,
  numeroDaPrevia,
  textoDaCelula,
  type LinhaDaPrevia,
  type Previa,
} from '@/encomendas/dominio/importacao';
import { converter, lerUnidade, mesmaGrandeza, type Insumo, type Unidade } from '@/encomendas/dominio/insumos';

export const MOTIVO_DA_IMPORTACAO = 'Importação de planilha';
/** A origem das movimentações lançadas pela importação. */
export const ORIGEM_DA_IMPORTACAO = 'importacao';

/** A chave do lançamento de uma linha: o mesmo arquivo e a mesma linha dão sempre a mesma chave. */
export const chaveDaLinhaDoEstoque = (arquivo: string, linha: number) => `importacao:${arquivo}:estoque:${linha}`;

export interface EstadoDoEstoque {
  insumos: readonly Insumo[];
  /** As chaves das movimentações já lançadas (para saber o que já foi importado). */
  chavesLancadas: ReadonlySet<string>;
}

export interface PlanoDaContagem {
  insumoId: string;
  quantidade: number;
  unidade: Unidade;
  chaveDaOperacao: string;
  observacao?: string;
}

const dataBR = (iso: string) => iso.split('-').reverse().join('/');

/** O insumo pelo código (se só um tem) ou pela descrição; `erro` quando o código é de mais de um. */
function achador(insumos: readonly Insumo[]) {
  const pelosCodigos = indicePorChave(insumos, (i) => (i.codigo ? [chaveDeComparacao(i.codigo)] : []));
  const pelosNomes = indicePorChave(insumos, (i) => [i.nome, ...(i.outrosNomes ?? [])].map(chaveDeComparacao));
  return (texto: string) => acharInsumo(texto, pelosCodigos, pelosNomes);
}
function acharInsumo(texto: string, pelosCodigos: (c: string) => Insumo[], pelosNomes: (c: string) => Insumo[]): { insumo?: Insumo; erro?: string } {
  const chave = chaveDeComparacao(texto);
  const porCodigo = pelosCodigos(chave);
  if (porCodigo.length === 1) return { insumo: porCodigo[0] };
  const porNome = pelosNomes(chave)[0];
  if (porNome) return { insumo: porNome };
  if (porCodigo.length > 1) return { erro: `Código usado por mais de um insumo: ${texto}. Escreva a descrição.` };
  return { erro: `Insumo não encontrado: ${texto}.` };
}

/**
 * A prévia da aba Estoque: para cada linha, o saldo atual → o saldo novo (na unidade do insumo). "igual" quando a
 * contagem já é o saldo ou a linha deste arquivo já foi importada. `arquivo`: o código do arquivo (`codigoDoArquivo`).
 */
export function previaDoEstoque(brutas: unknown, arquivo: string, estado: EstadoDoEstoque): Previa<PlanoDaContagem> {
  const { linhas, ignoradas, erro } = linhasQueValem('estoque', brutas);
  if (erro) return { tipo: 'estoque', itens: [], ignoradas, erro };
  const vistos = new Map<string, number>();
  const achar = achador(estado.insumos);
  const itens = linhas.map((l): LinhaDaPrevia<PlanoDaContagem> => {
    const c = l.celulas;
    const texto = textoDaCelula(c.item);
    const item: LinhaDaPrevia<PlanoDaContagem> = { linhas: [l.linha], nome: texto, situacao: 'erro', mudancas: [], avisos: [], erros: errosDasCelulas('estoque', l) };
    const lida = numeroOpcional(c.quantidade, (n) => n >= 0);
    if (lida.invalido) item.erros.push('Informe a quantidade contada (zero ou mais).');
    const quantidade = lida.valor;
    const unidade = celulaVazia(c.unidade) ? undefined : lerUnidade(textoDaCelula(c.unidade));
    if (unidade === null) item.erros.push(`Unidade inválida: ${textoDaCelula(c.unidade)} (use g, kg, ml, L ou und).`);
    const data = celulaVazia(c.data) ? undefined : lerDataDaCelula(c.data);
    if (data === null) item.erros.push(`Data inválida: ${textoDaCelula(c.data)} (use DD/MM/AAAA).`);
    const achado = texto ? achar(texto) : {};
    if (achado.erro) item.erros.push(achado.erro);
    const insumo = achado.insumo;
    if (insumo) item.nome = insumo.nome;

    const chave = insumo ? `id:${insumo.id}` : `texto:${chaveDeComparacao(texto)}`;
    const repetido = vistos.get(chave);
    if (repetido !== undefined) return { ...item, erros: [mensagemDeRepetido(repetido)] };
    vistos.set(chave, l.linha);
    if (item.erros.length || !insumo || quantidade === undefined || !unidade) return item;
    if (!mesmaGrandeza(unidade, insumo.unidade)) return { ...item, erros: [`A unidade ${unidade} é de outra medida: o insumo é em ${insumo.unidade}.`] };

    const chaveDaOperacao = chaveDaLinhaDoEstoque(arquivo, l.linha);
    const novo = converter(quantidade, unidade, insumo.unidade);
    const mudanca = { campo: 'Saldo', antes: `${numeroDaPrevia(insumo.saldo)} ${insumo.unidade}`, depois: `${numeroDaPrevia(novo)} ${insumo.unidade}` };
    if (estado.chavesLancadas.has(chaveDaOperacao)) return { ...item, situacao: 'igual', avisos: ['Esta linha deste arquivo já foi importada.'] };
    if (Math.abs(novo - insumo.saldo) < 1e-9) return { ...item, situacao: 'igual' };
    return {
      ...item,
      situacao: 'atualizar',
      mudancas: [mudanca],
      plano: { insumoId: insumo.id, quantidade, unidade, chaveDaOperacao, ...(data && { observacao: `Contagem de ${dataBR(data)}.` }) },
    };
  });
  return { tipo: 'estoque', itens, ignoradas };
}

/** O lançamento de uma contagem: um ajuste até o saldo contado (quem lança calcula a diferença pelo saldo de agora). */
export const movimentacaoDaContagem = (p: PlanoDaContagem, responsavel: string): NovaMovimentacao => ({
  alvo: 'insumo',
  alvoId: p.insumoId,
  tipo: 'ajuste',
  quantidade: p.quantidade,
  unidade: p.unidade,
  saldoContado: p.quantidade,
  motivo: MOTIVO_DA_IMPORTACAO,
  origem: ORIGEM_DA_IMPORTACAO,
  chaveDaOperacao: p.chaveDaOperacao,
  responsavel,
  ...(p.observacao && { observacao: p.observacao }),
});

/** As chaves já lançadas (o que a prévia precisa saber das movimentações). */
export const chavesDasMovimentacoes = (movimentacoes: readonly Pick<Movimentacao, 'chaveDaOperacao'>[]) => new Set(movimentacoes.map((m) => m.chaveDaOperacao));
