// Produtos e preços: tipos, listas e as contas da aba Produtos.
//
// PRODUTO é a mercadoria que o buffet compra (arroz, feijão, filé cru, creme
// de leite). O preço mora fora dele: cada compra registrada é uma linha com
// data e região, e a conta usa o preço de referência (ver precoDeReferencia).
//
// RECEITA é o item pronto que entra no cardápio (risoto, filé ao molho,
// sobremesa), com a porção por convidado. Ela é feita de produtos: a FICHA
// TÉCNICA lista cada produto e a quantidade, e o custo da receita sai do preço
// deles (ver custoDaFicha). É a base da precificação do buffet.
// (Correção do dono em 13/10/2026: as bases de cardápio da Regra 3 são
// receitas, não produtos.)
//
// Tudo neste arquivo é puro, com teste em src/test/produtos.test.ts. O acesso
// ao banco está em produtos-store.ts.

export type Medida = 'g' | 'ml' | 'un';

export interface Produto {
  id: string;
  /** null = base da Regra 3: todo buffet vê, só o admin edita. */
  empresa_id: string | null;
  nome: string;
  categoria: string;
  marca: string | null;
  medida: Medida;
  /** Tamanho da embalagem de compra, na medida do produto (395 = lata de 395 g). */
  embalagem: number;
  /** Quanto se compra para ter 1 de produto limpo. 1 = sem perda. */
  fator_correcao: number;
  codigo_barras: string | null;
  observacoes: string | null;
  ativo: boolean;
  criado_em: string;
  atualizado_em: string;
}

export interface Receita {
  id: string;
  /** null = base da Regra 3: todo buffet vê, só o admin edita. */
  empresa_id: string | null;
  nome: string;
  categoria: string;
  medida: Medida;
  /** Quanto vai por convidado, na medida da receita (60 = 60 g). */
  porcao: number | null;
  fator_correcao: number;
  /** Quanto de receita pronta os produtos da ficha rendem (1000 = 1 kg ou 1 litro). */
  rendimento: number;
  /** O custo que veio da planilha, para o rendimento. Só referência. */
  custo_medio: number | null;
  /** aaaa-mm-dd de quando é o custo da planilha. */
  custo_em: string | null;
  /** A ficha foi estimada (engenharia reversa) e ainda não foi conferida. */
  ficha_estimada: boolean;
  observacoes: string | null;
  ativo: boolean;
  criado_em: string;
  atualizado_em: string;
}

/** Um produto da ficha técnica de uma receita. */
export interface ItemDaFicha {
  receita_id: string;
  produto_id: string;
  /** Quantidade líquida (já limpa), na medida do produto. */
  quantidade: number;
  ordem: number;
}

/** 'estimativa' = a Regra 3 estimou, enquanto ninguém registrou o preço de verdade. */
export type OrigemDoPreco = 'manual' | 'nota' | 'importacao' | 'estimativa';

export interface Preco {
  id: string;
  produto_id: string;
  /** Quem registrou. null = a Regra 3. */
  empresa_id: string | null;
  /** O valor pago pela embalagem comprada. */
  preco: number;
  embalagem: number;
  /** Reais por grama, por ml ou por unidade (gerado no banco). */
  preco_base: number;
  /** aaaa-mm-dd */
  data: string;
  /** null = preço geral da Regra 3, sem região (a média das planilhas do método). */
  cidade: string | null;
  uf: string | null;
  mercado: string | null;
  origem: OrigemDoPreco;
  criado_em: string;
}

/** Uma linha de `prod_referencias`: a mediana da região para um produto da base. */
export interface Referencia {
  produto_id: string;
  cidade_preco: number | null;
  cidade_n: number;
  uf_preco: number | null;
  uf_n: number;
  geral_preco: number | null;
  geral_n: number;
  /** A mediana é feita só de preço estimado. */
  cidade_estimado?: boolean;
  uf_estimado?: boolean;
  geral_estimado?: boolean;
}

/** Onde o buffet compra. */
export interface Regiao {
  cidade: string;
  uf: string;
}

/**
 * As categorias do PRODUTO: as da lista de compras do buffet (a planilha de
 * compras do método usa hortifrúti, bovino, laticínios, secos...). Lista
 * fechada: é por ela que a tela separa os produtos e que a base da Regra 3 e a
 * do buffet se encontram.
 */
export const CATEGORIAS_PRODUTO = [
  'Hortifrúti',
  'Bovinos',
  'Aves',
  'Suínos',
  'Peixes e frutos do mar',
  'Embutidos',
  'Laticínios',
  'Secos',
  'Massas',
  'Padaria e confeitaria',
  'Congelados',
  'Snacks',
  'Especiais',
  'Bebidas sem álcool',
  'Bebidas com álcool',
  'Embalagens e descartáveis',
  'Limpeza',
  'Decoração',
  'Outros',
] as const;

/**
 * As categorias da RECEITA: as partes do cardápio, na ordem em que ele é
 * servido. São as seções das bases da Regra 3 (Almoço / Jantar e Ilha de
 * Sobremesas) e, desde 14/10/2026, os blocos do gerador de cardápios: a
 * recepção (ilha, canapés, finger food), os doces da festa e o coffee break.
 */
export const CATEGORIAS_RECEITA = [
  'Ilha gastronômica',
  'Canapés',
  'Finger food',
  'Saladas',
  'Molhos de salada',
  'Risotos',
  'Guarnições',
  'Massas',
  'Molhos',
  'Carnes',
  'Aves',
  'Peixes e frutos do mar',
  'Sobremesas individuais',
  'Sobremesas cremosas',
  'Sobremesas de corte',
  'Sobremesas quentes',
  'Doces finos',
  'Bolos',
  'Sorvetes',
  'Frutas',
  'Toppings',
  'Mesa de café',
  'Frios e pães',
  'Sanduíches',
  'Salgados quentes',
  'Saudável e verrines',
  'Bolos e doces',
  'Bebidas sem álcool',
  'Bebidas com álcool',
  // Coquetéis da festa (16/10/2026, com a aba Bebidas e drinks).
  'Drinks',
  'Outros',
] as const;

/**
 * A posição da parte na ordem do cardápio (a que não está na lista vai para o
 * fim). Veio da tela do orçamento em 19/10/2026: a janela dos cardápios
 * prontos ordena os pratos do mesmo jeito.
 */
export const posicaoDaCategoria = (c: string) => {
  const i = (CATEGORIAS_RECEITA as readonly string[]).indexOf(c);
  return i === -1 ? CATEGORIAS_RECEITA.length : i;
};

/**
 * Os SERVIÇOS do cardápio (15/10/2026, pedido da dona: "separa os pratos por
 * serviço"), como no gerador de cardápios: o serviço em cima e as partes do
 * cardápio dentro. Só os que já têm pratos; os outros do gerador (café da
 * manhã, brunch, coquetel, empratado, lanche da madrugada) entram quando
 * ganharem receitas. Uma categoria pode estar em mais de um serviço (topping,
 * na sobremesa e no coffee break). As bebidas têm aba própria desde 16/10/2026
 * (pedido da dona: "coloca aba de bebidas e drinks").
 */
export const SERVICOS_DO_CARDAPIO: { id: string; nome: string; categorias: readonly string[] }[] = [
  {
    id: 'almoco-jantar',
    nome: 'Almoço/Jantar',
    categorias: [
      'Ilha gastronômica', 'Canapés', 'Finger food', 'Saladas', 'Molhos de salada', 'Risotos', 'Guarnições',
      'Massas', 'Molhos', 'Carnes', 'Aves', 'Peixes e frutos do mar', 'Doces finos', 'Bolos', 'Mesa de café',
    ],
  },
  {
    id: 'sobremesas',
    nome: 'Sobremesas',
    categorias: [
      'Sobremesas individuais', 'Sobremesas cremosas', 'Sobremesas de corte', 'Sobremesas quentes',
      'Sorvetes', 'Frutas', 'Toppings',
    ],
  },
  {
    id: 'coffee-break',
    nome: 'Coffee break',
    categorias: [
      'Frios e pães', 'Sanduíches', 'Salgados quentes', 'Saudável e verrines', 'Bolos e doces', 'Toppings',
    ],
  },
  {
    id: 'bebidas',
    nome: 'Bebidas e drinks',
    categorias: ['Bebidas sem álcool', 'Bebidas com álcool', 'Drinks'],
  },
];

/** Os serviços em que a categoria entra; a que nenhum serviço tem vai para "Outros". */
export const servicosDaCategoria = (categoria: string): string[] => {
  const ids = SERVICOS_DO_CARDAPIO.filter((s) => s.categorias.includes(categoria)).map((s) => s.id);
  return ids.length ? ids : ['outros'];
};

export const MEDIDAS: { value: Medida; label: string }[] = [
  { value: 'g', label: 'Peso (g)' },
  { value: 'ml', label: 'Volume (ml)' },
  { value: 'un', label: 'Unidade' },
];

/** A unidade em que o preço aparece na tela: por kg, por litro ou por unidade. */
export const unidadeDoPreco = (medida: Medida): string =>
  medida === 'g' ? 'kg' : medida === 'ml' ? 'L' : 'un';

const numero = (n: number, casas = 3) =>
  n.toLocaleString('pt-BR', { maximumFractionDigits: casas });

/** "395 g", "1 kg", "2 L", "12 un": o tamanho da embalagem como se fala. */
export function rotuloEmbalagem(medida: Medida, embalagem: number): string {
  if (!(embalagem > 0)) return '';
  if (medida === 'un') return `${numero(embalagem)} un`;
  const [pequena, grande] = medida === 'g' ? ['g', 'kg'] : ['ml', 'L'];
  return embalagem >= 1000 ? `${numero(embalagem / 1000)} ${grande}` : `${numero(embalagem)} ${pequena}`;
}

/** "60 g", "150 ml", "1 un": a porção por convidado. Vazio quando não há. */
export const rotuloPorcao = (medida: Medida, porcao: number | null | undefined): string =>
  (porcao != null && porcao > 0 ? rotuloEmbalagem(medida, porcao) : '');

/**
 * O preço base (por g, ml ou unidade) na unidade da tela (por kg, L ou un).
 * É só troca de escala: a comparação entre preços é sempre pelo preço base.
 */
export const precoNaUnidade = (precoBase: number, medida: Medida): number =>
  medida === 'un' ? precoBase : precoBase * 1000;

/** O custo que veio da planilha, por kg, por litro ou por unidade. null = não veio. */
export const custoDaPlanilha = (r: Pick<Receita, 'custo_medio' | 'rendimento' | 'medida'>): number | null =>
  (r.custo_medio != null && r.custo_medio > 0 && r.rendimento > 0
    ? precoNaUnidade(r.custo_medio / r.rendimento, r.medida)
    : null);

/** Reais por g, ml ou unidade de uma compra. NaN quando a conta não fecha. */
export const precoBaseDe = (preco: number, embalagem: number): number =>
  preco > 0 && embalagem > 0 ? preco / embalagem : NaN;

/**
 * O preço mais recente de cada produto, entre os preços de UM dono (o buffet,
 * ou a Regra 3 quando quem olha é o admin). Empate de data: o registrado por
 * último.
 */
export function ultimoPrecoPorProduto(precos: Preco[]): Map<string, Preco> {
  const mapa = new Map<string, Preco>();
  precos.forEach((p) => {
    const atual = mapa.get(p.produto_id);
    if (!atual || p.data > atual.data || (p.data === atual.data && p.criado_em > atual.criado_em)) {
      mapa.set(p.produto_id, p);
    }
  });
  return mapa;
}

export type FonteDoPreco = 'meu' | 'cidade' | 'estado' | 'geral';

export interface PrecoDeReferencia {
  /** Reais por g, ml ou unidade. */
  precoBase: number;
  fonte: FonteDoPreco;
  /** Quantos preços entraram na mediana (as fontes de região). */
  n?: number;
  /** Onde o preço próprio foi pago (a fonte 'meu'): sem nada é o preço geral. */
  cidade?: string | null;
  uf?: string | null;
  /** A data da compra (a fonte 'meu'). */
  data?: string;
  /** O número vem só de estimativa da Regra 3, não de preço pago. */
  estimado: boolean;
}

/**
 * O preço que vale para a conta do cardápio, do mais perto para o mais longe:
 * o que o próprio buffet pagou, depois a mediana da cidade, do estado e a
 * geral. Quanto mais perto de onde o buffet compra, mais o cardápio acerta.
 */
export function precoDeReferencia(
  meu: Preco | undefined,
  ref: Referencia | undefined,
): PrecoDeReferencia | null {
  if (meu && meu.preco_base > 0) {
    return {
      precoBase: Number(meu.preco_base), fonte: 'meu', data: meu.data, estimado: meu.origem === 'estimativa',
      cidade: meu.cidade, uf: meu.uf,
    };
  }
  if (!ref) return null;
  if (ref.cidade_preco != null && ref.cidade_n > 0) {
    return { precoBase: Number(ref.cidade_preco), fonte: 'cidade', n: ref.cidade_n, estimado: !!ref.cidade_estimado };
  }
  if (ref.uf_preco != null && ref.uf_n > 0) {
    return { precoBase: Number(ref.uf_preco), fonte: 'estado', n: ref.uf_n, estimado: !!ref.uf_estimado };
  }
  if (ref.geral_preco != null && ref.geral_n > 0) {
    return { precoBase: Number(ref.geral_preco), fonte: 'geral', n: ref.geral_n, estimado: !!ref.geral_estimado };
  }
  return null;
}

/** O que a ficha técnica custa, com o que falta para o número ser confiável. */
export interface CustoDaFicha {
  /** Reais para o rendimento inteiro da ficha, somando só os produtos com preço. */
  total: number;
  /** Quantos produtos a ficha tem. */
  itens: number;
  /** Produtos sem preço nenhum: com eles o custo fica incompleto. */
  semPreco: number;
  /** Produtos cujo preço é só estimativa. */
  estimados: number;
}

/**
 * O custo da receita pela ficha: para cada produto, quantidade líquida x fator
 * de correção do produto x preço de referência. O fator de correção é o que se
 * compra a mais por causa da perda na limpeza.
 */
export function custoDaFicha(
  itens: Pick<ItemDaFicha, 'produto_id' | 'quantidade'>[],
  produtos: Map<string, Pick<Produto, 'fator_correcao'>>,
  precos: Map<string, PrecoDeReferencia | null>,
): CustoDaFicha {
  const custo: CustoDaFicha = { total: 0, itens: itens.length, semPreco: 0, estimados: 0 };
  itens.forEach((i) => {
    const produto = produtos.get(i.produto_id);
    const preco = precos.get(i.produto_id);
    if (!produto || !preco) { custo.semPreco += 1; return; }
    custo.total += i.quantidade * produto.fator_correcao * preco.precoBase;
    if (preco.estimado) custo.estimados += 1;
  });
  return custo;
}

/**
 * O custo calculado por kg, por litro ou por unidade. null enquanto a ficha
 * está vazia ou falta o preço de algum produto: custo pela metade engana mais
 * do que custo nenhum.
 */
export const custoPorUnidadeDaFicha = (
  custo: CustoDaFicha, r: Pick<Receita, 'rendimento' | 'medida'>,
): number | null =>
  (custo.itens > 0 && custo.semPreco === 0 && r.rendimento > 0
    ? precoNaUnidade(custo.total / r.rendimento, r.medida)
    : null);

const dataBr = (iso: string) => {
  const [ano, mes, dia] = iso.split('-');
  return `${dia}/${mes}/${ano}`;
};

/** De onde veio o preço de referência, em uma linha curta embaixo do valor. */
export function rotuloDaFonte(r: PrecoDeReferencia, regiao: Regiao | null, souAdmin = false): string {
  const precos = (n?: number) => (n === 1 ? '1 preço' : `${n ?? 0} preços`);
  // Estimativa não é preço pago: a tela diz isso em vez de dar data ou contagem.
  if (r.estimado) return 'Estimativa da Regra 3';
  switch (r.fonte) {
    case 'meu':
      return `${souAdmin ? 'Preço da Regra 3' : 'Seu preço'}${r.data ? ` de ${dataBr(r.data)}` : ''}`;
    case 'cidade':
      return `${regiao?.cidade || 'Sua cidade'}, ${precos(r.n)}`;
    case 'estado':
      return `${regiao?.uf || 'Seu estado'}, ${precos(r.n)}`;
    default:
      return `Geral, ${precos(r.n)}`;
  }
}

/**
 * A região do preço que a tela usa, para a coluna Região: "Campinas, SP", "SP"
 * ou "Geral" (a mediana de todas as regiões, ou o preço da Regra 3 sem região).
 */
export function regiaoDoPreco(r: PrecoDeReferencia, regiao: Regiao | null): string {
  const junta = (cidade?: string | null, uf?: string | null) =>
    [cidade?.trim(), uf?.trim()].filter(Boolean).join(', ');
  switch (r.fonte) {
    case 'meu':
      return junta(r.cidade, r.uf) || 'Geral';
    case 'cidade':
      return junta(regiao?.cidade, regiao?.uf) || 'Sua cidade';
    case 'estado':
      return regiao?.uf || 'Seu estado';
    default:
      return 'Geral';
  }
}

/** Sem acento, minúscula e com um espaço só: espelha private.prod_chave_cidade. */
export const chaveCidade = (cidade: string | null | undefined): string =>
  String(cidade ?? '')
    .trim()
    .toLocaleLowerCase('pt-BR')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/\s+/g, ' ');

/** A região está completa (cidade e estado) e serve para registrar preço. */
export const regiaoCompleta = (r: Regiao | null | undefined): r is Regiao =>
  !!r && r.cidade.trim() !== '' && /^[A-Z]{2}$/.test(r.uf);

/** "Campinas, SP" */
export const rotuloRegiao = (r: Regiao | null | undefined): string =>
  regiaoCompleta(r) ? `${r.cidade.trim()}, ${r.uf}` : '';

/**
 * A chave que diz se dois produtos são o mesmo na mesma lista: nome e marca,
 * sem acento nem caixa. A importação usa para não duplicar.
 */
export const chaveDoProduto = (nome: unknown, marca?: unknown): string =>
  `${chaveCidade(String(nome ?? ''))}|${chaveCidade(String(marca ?? ''))}`;
