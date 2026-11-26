// Fichas técnicas e preparos (26/11/2026): o prato que vai para a mesa e o preparo (sub-receita) que entra em outras fichas.
//
// Domínio puro, sem banco e sem tela. As regras são as do Festa Salva (src/encomendas/dominio/fichas.ts): a quantidade
// escrita na ficha é a LÍQUIDA; o custo da linha é o preço por unidade do item × a quantidade convertida × o FC do item;
// alimento ou bebida sem FC fica sem custo, com erro (spec 5.1: nunca se presume 1); suprimento não tem FC e entra com 1;
// o preparo custa o total dele ÷ o rendimento; ciclo (preparo que usa ele mesmo) é erro da linha, nunca recursão sem fim.
// Os arredondamentos ficam só na tela; as contas usam o número inteiro.
import { CATEGORIAS_RECEITA } from '@/lib/produtos';
import { converter, ehUnidade, mesmaGrandeza, type Unidade } from '@/encomendas/dominio/insumos';
import { chaveDeBusca, precoPorUnidade, type ItemComprado } from './itens';

export type TipoDeFicha = 'prato' | 'preparo';

export interface ComponenteDaFicha {
  id: string;
  ficha_id: string;
  ordem: number;
  item_id: string | null; // exatamente um dos dois: item_id ou preparo_id
  preparo_id: string | null;
  quantidade: number; // LÍQUIDA, na `unidade`
  unidade: Unidade;
}

export interface FichaTecnica {
  id: string;
  empresa_id: string | null; // null = ficha da biblioteca
  tipo: TipoDeFicha;
  nome: string;
  categoria: string;
  descricao: string | null;
  rendimento_quantidade: number; // > 0
  rendimento_unidade: Unidade;
  porcao_quantidade: number | null; // na unidade do rendimento; só o prato usa
  fator_correcao: number; // do prato (padrão 1); as receitas antigas trazem o delas
  passos: string[]; // modo de preparo, na ordem
  observacoes: string | null;
  estimada: boolean;
  ativo: boolean;
  custo_informado: number | null; // custo que veio da planilha antiga (só referência)
  versao: number;
  origem_id: string | null;
  origem_versao: number | null;
  criado_em: string;
  atualizado_em: string;
}

export interface LinhaCalculada {
  componente: ComponenteDaFicha;
  nome: string;
  custo: number | null;
  erro: string | null;
  ehPreparo: boolean;
}

export interface FichaCalculada {
  linhas: LinhaCalculada[];
  total: number | null; // soma das linhas com custo; null se nenhuma tem
  semPreco: number; // linhas sem custo (sem preço ou com erro)
  custoPorUnidade: number | null; // total ÷ rendimento, em R$ por 1 rendimento_unidade
  custoPorConvidado: number | null; // custoPorUnidade × porção × fator_correcao (só prato com porção)
  serve: number | null; // rendimento ÷ porção, arredondado para baixo
}

/** O que as contas precisam; `componentes` é por ficha_id. */
export interface CadastroDasFichas {
  itens: ReadonlyMap<string, ItemComprado>;
  fichas: ReadonlyMap<string, FichaTecnica>;
  componentes: ReadonlyMap<string, readonly ComponenteDaFicha[]>;
}

const ehPositivo = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0;

const mensagemDeUnidade = (nome: string, usada: string, cadastro: string) =>
  `${nome}: a unidade ${usada} não combina com a do cadastro (${cadastro}).`; // TEXTO NOVO
const mensagemDeCiclo = (nome: string) => `${nome}: este preparo usa ele mesmo.`; // TEXTO NOVO
const mensagemSemFc = (nome: string) => `${nome}: sem fator de correção.`; // TEXTO NOVO
const MENSAGEM_ITEM_NAO_ENCONTRADO = 'Item não encontrado no cadastro.'; // TEXTO NOVO
const MENSAGEM_PREPARO_NAO_ENCONTRADO = 'Preparo não encontrado no cadastro.'; // TEXTO NOVO
const MENSAGEM_LINHA_SEM_ITEM = 'Cada linha precisa de um item ou de um preparo.'; // TEXTO NOVO
const MENSAGEM_QUANTIDADE = 'Cada linha precisa de uma quantidade maior que zero.'; // TEXTO NOVO
const NOME_ITEM_NAO_ENCONTRADO = 'Item não encontrado'; // TEXTO NOVO
const NOME_PREPARO_NAO_ENCONTRADO = 'Preparo não encontrado'; // TEXTO NOVO

const componentesDe = (fichaId: string, cadastro: CadastroDasFichas): readonly ComponenteDaFicha[] =>
  cadastro.componentes.get(fichaId) ?? [];

/**
 * O preparo `de` chega ao `alvo` pelos componentes (direto ou por outros preparos)? Busca com visitados: termina
 * mesmo com o cadastro cheio de ciclos.
 */
function chegaEm(de: string, alvo: string, cadastro: CadastroDasFichas): boolean {
  const visitados = new Set<string>();
  const pilha = [de];
  while (pilha.length) {
    const atual = pilha.pop()!;
    if (visitados.has(atual)) continue;
    visitados.add(atual);
    for (const c of componentesDe(atual, cadastro)) {
      if (!c.preparo_id) continue;
      if (c.preparo_id === alvo) return true;
      pilha.push(c.preparo_id);
    }
  }
  return false;
}

function calcularLinha(c: ComponenteDaFicha, cadastro: CadastroDasFichas, emCurso: ReadonlySet<string>): LinhaCalculada {
  const ehPreparo = c.preparo_id != null;
  const falha = (nome: string, erro: string): LinhaCalculada => ({ componente: c, nome, custo: null, erro, ehPreparo });

  if (c.preparo_id != null) {
    const preparo = cadastro.fichas.get(c.preparo_id);
    if (!preparo) return falha(NOME_PREPARO_NAO_ENCONTRADO, MENSAGEM_PREPARO_NAO_ENCONTRADO);
    // em curso (a ficha que está sendo calculada ou uma acima dela) ou que volta a ele mesmo: ciclo
    if (emCurso.has(preparo.id) || chegaEm(preparo.id, preparo.id, cadastro)) return falha(preparo.nome, mensagemDeCiclo(preparo.nome));
    if (!mesmaGrandeza(c.unidade, preparo.rendimento_unidade)) {
      return falha(preparo.nome, mensagemDeUnidade(preparo.nome, c.unidade, preparo.rendimento_unidade));
    }
    if (!ehPositivo(c.quantidade)) return falha(preparo.nome, MENSAGEM_QUANTIDADE);
    const porUnidade = custoPorUnidadeDoPreparo(preparo.id, cadastro, emCurso);
    const custo = porUnidade == null ? null : porUnidade * converter(c.quantidade, c.unidade, preparo.rendimento_unidade);
    return { componente: c, nome: preparo.nome, custo, erro: null, ehPreparo };
  }

  if (c.item_id == null) return falha(NOME_ITEM_NAO_ENCONTRADO, MENSAGEM_LINHA_SEM_ITEM);
  const item = cadastro.itens.get(c.item_id);
  if (!item) return falha(NOME_ITEM_NAO_ENCONTRADO, MENSAGEM_ITEM_NAO_ENCONTRADO);
  if (!mesmaGrandeza(c.unidade, item.unidade)) return falha(item.nome, mensagemDeUnidade(item.nome, c.unidade, item.unidade));
  if (!ehPositivo(c.quantidade)) return falha(item.nome, MENSAGEM_QUANTIDADE);
  // alimento ou bebida sem FC: sem resultado, nunca se presume 1; suprimento não tem FC e entra com fator 1
  let fc = 1;
  if (item.tipo !== 'suprimento') {
    if (!ehPositivo(item.fc)) return falha(item.nome, mensagemSemFc(item.nome));
    fc = item.fc;
  }
  const preco = precoPorUnidade(item);
  const custo = preco == null ? null : preco * converter(c.quantidade, c.unidade, item.unidade) * fc;
  return { componente: c, nome: item.nome, custo, erro: null, ehPreparo };
}

function calcular(ficha: FichaTecnica, cadastro: CadastroDasFichas, emCurso: ReadonlySet<string>): FichaCalculada {
  const dentro = new Set(emCurso).add(ficha.id);
  const linhas = [...componentesDe(ficha.id, cadastro)]
    .sort((a, b) => a.ordem - b.ordem)
    .map((c) => calcularLinha(c, cadastro, dentro));
  const comCusto = linhas.filter((l) => l.custo != null);
  const total = comCusto.length ? comCusto.reduce((s, l) => s + l.custo!, 0) : null;
  const semPreco = linhas.length - comCusto.length;
  const rende = ficha.rendimento_quantidade;
  const custoPorUnidade = total != null && ehPositivo(rende) ? total / rende : null;
  const porcao = ficha.tipo === 'prato' && ehPositivo(ficha.porcao_quantidade) ? ficha.porcao_quantidade : null;
  const fator = ehPositivo(ficha.fator_correcao) ? ficha.fator_correcao : 1;
  const custoPorConvidado = custoPorUnidade != null && porcao != null ? custoPorUnidade * porcao * fator : null;
  // a folga evita que 0,9 ÷ 0,3 = 2,9999… vire 2
  const serve = porcao != null && ehPositivo(rende) ? Math.floor(rende / porcao + 1e-9) : null;
  return { linhas, total, semPreco, custoPorUnidade, custoPorConvidado, serve };
}

const FICHA_VAZIA: FichaCalculada = { linhas: [], total: null, semPreco: 0, custoPorUnidade: null, custoPorConvidado: null, serve: null };

/** O custo de uma ficha pelos preços de agora. Ficha que não existe volta vazia. */
export function calcularFicha(fichaId: string, cadastro: CadastroDasFichas): FichaCalculada {
  const ficha = cadastro.fichas.get(fichaId);
  return ficha ? calcular(ficha, cadastro, new Set()) : { ...FICHA_VAZIA, linhas: [] };
}

/**
 * R$ por 1 `rendimento_unidade` do preparo; `null` quando o total é `null` ou alguma linha ficou sem preço ou com erro
 * (preparo parcial não passa custo errado adiante), e também quando o preparo já está em curso (ciclo).
 */
export function custoPorUnidadeDoPreparo(preparoId: string, cadastro: CadastroDasFichas, emCurso: ReadonlySet<string> = new Set()): number | null {
  const preparo = cadastro.fichas.get(preparoId);
  if (!preparo || emCurso.has(preparoId) || !ehPositivo(preparo.rendimento_quantidade)) return null;
  const r = calcular(preparo, cadastro, emCurso);
  if (r.total == null || r.semPreco > 0) return null;
  return r.total / preparo.rendimento_quantidade;
}

function fichasDistintas(componentes: Iterable<ComponenteDaFicha>, usa: (c: ComponenteDaFicha) => boolean): number {
  const fichas = new Set<string>();
  for (const c of componentes) if (usa(c)) fichas.add(c.ficha_id);
  return fichas.size;
}

/** Em quantas fichas distintas o item entra. */
export const usosDoItem = (itemId: string, componentes: Iterable<ComponenteDaFicha>): number =>
  fichasDistintas(componentes, (c) => c.item_id === itemId);

/** Em quantas fichas distintas o preparo entra. */
export const usosDoPreparo = (preparoId: string, componentes: Iterable<ComponenteDaFicha>): number =>
  fichasDistintas(componentes, (c) => c.preparo_id === preparoId);

export const CATEGORIAS_DE_PREPARO: readonly string[] = ['Molhos', 'Massas e bases', 'Caldos e fundos', 'Recheios', 'Coberturas', 'Outros']; // TEXTO NOVO

export const categoriasDaFicha = (tipo: TipoDeFicha): readonly string[] => (tipo === 'prato' ? CATEGORIAS_RECEITA : CATEGORIAS_DE_PREPARO);

/** A unidade em que o custo aparece na tela: por kg, por L ou por und (nunca por g ou ml). */
export const UNIDADE_DO_CUSTO: Readonly<Record<Unidade, 'kg' | 'L' | 'und'>> = { g: 'kg', kg: 'kg', ml: 'L', L: 'L', und: 'und' };

/**
 * O custo por unidade para a tela. `custoPorUnidade` é em R$ por 1 `rendimento_unidade`: em g ou ml ele
 * arredondaria para R$ 0,00, então passa para kg ou L (a base migrada rende quase tudo em g).
 */
export function custoPorUnidadeDeExibicao(
  calculo: FichaCalculada, ficha: Pick<FichaTecnica, 'rendimento_unidade'>,
): { valor: number; unidade: 'kg' | 'L' | 'und' } | null {
  if (calculo.custoPorUnidade == null) return null;
  const unidade = UNIDADE_DO_CUSTO[ficha.rendimento_unidade];
  // R$ por g × quantos g há em 1 kg = R$ por kg.
  return { valor: calculo.custoPorUnidade * converter(1, unidade, ficha.rendimento_unidade), unidade };
}

/** A quantidade para a tela: 1000 g ou mais vira kg e 1000 ml ou mais vira L; o resto fica como está. */
export function quantidadeDeExibicao(quantidade: number, unidade: Unidade): { quantidade: number; unidade: Unidade } {
  if (unidade === 'g' && quantidade >= 1000) return { quantidade: converter(quantidade, 'g', 'kg'), unidade: 'kg' };
  if (unidade === 'ml' && quantidade >= 1000) return { quantidade: converter(quantidade, 'ml', 'L'), unidade: 'L' };
  return { quantidade, unidade };
}

/**
 * A porção para a tela: a porção é pequena, então menos de 1 kg vira g e menos de 1 L vira ml ("0,05 kg" → "50 g");
 * no resto vale a regra de `quantidadeDeExibicao` (1000 g ou mais sobe para kg).
 */
export function porcaoDeExibicao(quantidade: number, unidade: Unidade): { quantidade: number; unidade: Unidade } {
  if (unidade === 'kg' && quantidade > 0 && quantidade < 1) return { quantidade: converter(quantidade, 'kg', 'g'), unidade: 'g' };
  if (unidade === 'L' && quantidade > 0 && quantidade < 1) return { quantidade: converter(quantidade, 'L', 'ml'), unidade: 'ml' };
  return quantidadeDeExibicao(quantidade, unidade);
}

export interface FiltroDeFichas {
  busca: string;
  categorias: string[];
  situacao: ('estimada' | 'conferida' | 'sem-preco')[];
}

/** Lista vazia de categorias ou de situações não filtra; várias situações valem qualquer uma delas. */
export function filtrarFichas(fichas: readonly FichaTecnica[], f: FiltroDeFichas, calculo: (id: string) => FichaCalculada): FichaTecnica[] {
  const busca = chaveDeBusca(f.busca);
  return fichas.filter((ficha) => {
    if (busca && !chaveDeBusca(ficha.nome).includes(busca)) return false;
    if (f.categorias.length > 0 && !f.categorias.includes(ficha.categoria)) return false;
    if (f.situacao.length > 0) {
      const atende = f.situacao.some((s) => {
        if (s === 'estimada') return ficha.estimada;
        if (s === 'conferida') return !ficha.estimada;
        const r = calculo(ficha.id);
        return r.semPreco > 0 || r.total == null;
      });
      if (!atende) return false;
    }
    return true;
  });
}

const comparar = (a: string, b: string) => a.localeCompare(b, 'pt-BR');

/** Por categoria em ordem alfabética e, dentro dela, por nome; categoria vazia vira "Sem categoria". */
export function agruparFichas(fichas: readonly FichaTecnica[]): { categoria: string; fichas: FichaTecnica[] }[] {
  const grupos = new Map<string, FichaTecnica[]>();
  for (const f of fichas) {
    const categoria = f.categoria.trim() || 'Sem categoria'; // TEXTO NOVO
    const lista = grupos.get(categoria);
    if (lista) lista.push(f);
    else grupos.set(categoria, [f]);
  }
  return [...grupos.entries()]
    .sort(([a], [b]) => comparar(a, b))
    .map(([categoria, lista]) => ({ categoria, fichas: lista.sort((a, b) => comparar(a.nome, b.nome)) }));
}

export type DadosDaFicha = Omit<FichaTecnica, 'id' | 'versao' | 'origem_id' | 'origem_versao' | 'criado_em' | 'atualizado_em' | 'custo_informado'> & { id?: string };
export type DadosDoComponente = Pick<ComponenteDaFicha, 'item_id' | 'preparo_id' | 'quantidade' | 'unidade'>;

/** Lista de mensagens para mostrar ao usuário; vazia = pode gravar. */
export function validarFicha(d: Partial<DadosDaFicha>, componentes: readonly DadosDoComponente[], cadastro: CadastroDasFichas): string[] {
  const erros: string[] = [];
  if (!d.nome || !d.nome.trim()) erros.push('Informe o nome.'); // TEXTO NOVO
  if (!componentes.length) erros.push('Inclua pelo menos um item ou preparo.'); // TEXTO NOVO
  if (!ehPositivo(d.rendimento_quantidade)) erros.push('O rendimento precisa ser maior que zero.'); // TEXTO NOVO
  if (d.rendimento_unidade !== undefined && !ehUnidade(d.rendimento_unidade)) {
    erros.push('Informe a unidade do rendimento (g, kg, ml, L ou und).'); // TEXTO NOVO
  }
  if (d.tipo === 'prato' && d.porcao_quantidade != null && !ehPositivo(d.porcao_quantidade)) {
    erros.push('A porção precisa ser maior que zero.'); // TEXTO NOVO
  }
  if (d.fator_correcao !== undefined && !ehPositivo(d.fator_correcao)) {
    erros.push('O fator de correção precisa ser maior que zero.'); // TEXTO NOVO
  }
  for (const c of componentes) {
    const temItem = c.item_id != null;
    const temPreparo = c.preparo_id != null;
    if (temItem === temPreparo) erros.push(MENSAGEM_LINHA_SEM_ITEM);
    if (!ehPositivo(c.quantidade)) erros.push(MENSAGEM_QUANTIDADE);
    if (!ehUnidade(c.unidade)) {
      erros.push('Informe a unidade de cada linha (g, kg, ml, L ou und).'); // TEXTO NOVO
      continue;
    }
    if (temItem && !temPreparo) {
      const item = cadastro.itens.get(c.item_id!);
      if (!item) erros.push(MENSAGEM_ITEM_NAO_ENCONTRADO);
      else if (!mesmaGrandeza(c.unidade, item.unidade)) erros.push(mensagemDeUnidade(item.nome, c.unidade, item.unidade));
    }
    if (temPreparo && !temItem) {
      const id = c.preparo_id!;
      // direto (a ficha em si) ou por outro preparo que acaba voltando a ela
      if (d.id !== undefined && (id === d.id || chegaEm(id, d.id, cadastro))) {
        erros.push('Um preparo não pode entrar nele mesmo.'); // TEXTO NOVO
        continue;
      }
      const preparo = cadastro.fichas.get(id);
      if (!preparo) erros.push(MENSAGEM_PREPARO_NAO_ENCONTRADO);
      else if (!mesmaGrandeza(c.unidade, preparo.rendimento_unidade)) erros.push(mensagemDeUnidade(preparo.nome, c.unidade, preparo.rendimento_unidade));
    }
  }
  return [...new Set(erros)];
}
