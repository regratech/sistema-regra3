/**
 * Catálogo pequeno para testes do núcleo. Os valores são cópias de linhas reais das planilhas
 * (a linha de origem está no id: aj-11 = linha 11 da planilha Almoço/Jantar) e de nomes do
 * Guia MIL Ideias (a página está no id: gm-023 = página 23).
 */
import type { Bloco, Catalogo, Ideia, LigacaoGuia, Produto, RegrasCusto } from '@/cardapios/nucleo/modelo';

const ALMOCO = { arquivo: 'R3 - Almoço - Jantar.xlsx', aba: 'Almoço - Jantar' };
const COFFEE = { arquivo: 'Welcome coffee e coffee break - modelo Engrenagem.xlsx', aba: 'Base matinais' };

type DadosProduto = Pick<Produto, 'id' | 'nome' | 'blocoId' | 'medida' | 'pesoUnitario' | 'embalagem' | 'precoUnitario'> & Partial<Produto>;

function produto(dados: DadosProduto): Produto {
  const [prefixo, linha] = dados.id.split('-');
  const porPaxBase = dados.porPaxBase ?? 1;
  return {
    subgrupoId: null,
    porPaxBase,
    porPaxAoSelecionar: porPaxBase > 0 ? porPaxBase : 1,
    fc: 1,
    compraPor: 'medida',
    quantidade: { tipo: 'porConvidados' },
    selecionadoNoExemplo: porPaxBase > 0,
    origem: { ...(prefixo === 'cb' ? COFFEE : ALMOCO), linha: Number(linha) },
    ...dados,
  };
}

function bloco(dados: Pick<Bloco, 'id' | 'nome'> & Partial<Bloco>): Bloco {
  return {
    tituloOriginal: dados.nome,
    planilha: dados.id.startsWith('cb-') ? 'coffee-break' : 'almoco-jantar',
    escolher: null,
    alvoGramasPorPessoa: null,
    tipoCusto: 'alimentos',
    contaNoPeso: true,
    subgrupos: [],
    ordem: 0,
    origem: { ...ALMOCO, linha: 1 },
    ...dados,
  };
}

export const BLOCOS: Bloco[] = [
  bloco({
    id: 'aj-bebidas-s-alcool',
    nome: 'Bebidas s/ álcool',
    tipoCusto: 'bebidas',
    contaNoPeso: false,
    subgrupos: [{ id: 'aj-bebidas-s-alcool--sucos', nome: 'Sucos', tituloOriginal: 'Sucos escolher 1 opção: (sugestão SPRES)', escolher: 1, alvoGramasPorPessoa: null }],
  }),
  bloco({
    id: 'aj-canapes',
    nome: 'Canapés',
    subgrupos: [
      { id: 'aj-canapes--frios', nome: 'Frios', tituloOriginal: 'Frios - Escolher 4', escolher: 4, alvoGramasPorPessoa: null },
      { id: 'aj-canapes--quentes-fritos', nome: 'Quentes fritos', tituloOriginal: 'Quentes Fritos - Escolher 2', escolher: 2, alvoGramasPorPessoa: null },
    ],
  }),
  bloco({
    id: 'aj-finger-food',
    nome: 'Finger food',
    escolher: 1,
    subgrupos: [{ id: 'aj-finger-food--quentes', nome: 'Quentes', tituloOriginal: 'Quentes', escolher: null, alvoGramasPorPessoa: null }],
  }),
  bloco({ id: 'aj-saladas-verdes', nome: 'Saladas verdes', escolher: 1 }),
  bloco({ id: 'aj-molho-de-salada', nome: 'Molho de salada', escolher: 1 }),
  bloco({ id: 'aj-guarnicao', nome: 'Guarnição', escolher: 1 }),
  bloco({ id: 'aj-massas', nome: 'Massas', escolher: 1 }),
  bloco({ id: 'aj-sobremesas-volante', nome: 'Sobremesas volante', alvoGramasPorPessoa: 100 }),
  bloco({ id: 'aj-doces-finos', nome: 'Doces finos', contaNoPeso: false }),
  bloco({ id: 'aj-mesa-de-cafe', nome: 'Mesa de café', contaNoPeso: false }),
  bloco({ id: 'cb-salgados-quentes', nome: 'Salgados quentes' }),
  bloco({ id: 'cb-bolos-e-doces', nome: 'Bolos e doces' }),
].map((b, ordem) => ({ ...b, ordem }));

export const PRODUTOS: Produto[] = [
  produto({ id: 'aj-11', nome: 'Coca', blocoId: 'aj-bebidas-s-alcool', medida: 'ML', pesoUnitario: 150, embalagem: 2000, precoUnitario: 11 }),
  produto({ id: 'aj-17', nome: 'Limão com capim santo', blocoId: 'aj-bebidas-s-alcool', subgrupoId: 'aj-bebidas-s-alcool--sucos', medida: 'ML', pesoUnitario: 150, embalagem: 1000, precoUnitario: 8 }),
  produto({ id: 'aj-18', nome: 'Manga com gengibre', blocoId: 'aj-bebidas-s-alcool', subgrupoId: 'aj-bebidas-s-alcool--sucos', medida: 'ML', pesoUnitario: 150, embalagem: 1000, precoUnitario: 8, porPaxBase: 0 }),
  produto({ id: 'aj-77', nome: 'Cestinha filo com creme de brie e geleia de damasco', blocoId: 'aj-canapes', subgrupoId: 'aj-canapes--frios', medida: 'G', pesoUnitario: 13, embalagem: 1000, precoUnitario: 54.02 }),
  produto({ id: 'aj-92', nome: 'Mini quibe com molho de iogurte com hortelã', blocoId: 'aj-canapes', subgrupoId: 'aj-canapes--quentes-fritos', medida: 'G', pesoUnitario: 15, embalagem: 1000, precoUnitario: 36.36 }),
  produto({ id: 'aj-119', nome: 'Coxinha de camarão ao molho de cebolinha', blocoId: 'aj-finger-food', subgrupoId: 'aj-finger-food--quentes', medida: 'G', pesoUnitario: 80, embalagem: 1000, precoUnitario: null, porPaxBase: 0 }),
  produto({ id: 'aj-141', nome: 'Salada Caprese (Rúcula, tomate sweet grape, mussarela de búfala com manjericão e molho pesto)', blocoId: 'aj-saladas-verdes', medida: 'G', pesoUnitario: 30, embalagem: 1000, precoUnitario: 61.17 }),
  produto({ id: 'aj-144', nome: 'Mix de folhas (americana, rúcula, roxa, sweet grape, pera, nozes caramelizadas e gorgonzola)', blocoId: 'aj-saladas-verdes', medida: 'G', pesoUnitario: 30, embalagem: 1000, precoUnitario: 27.53 }),
  produto({ id: 'aj-160', nome: 'Molho de aceto balsâmico', blocoId: 'aj-molho-de-salada', medida: 'G', pesoUnitario: 15, embalagem: 1000, precoUnitario: 26.2 }),
  produto({ id: 'aj-188', nome: 'Farofa de banana da terra', blocoId: 'aj-guarnicao', medida: 'G', pesoUnitario: 40, embalagem: 1000, precoUnitario: 18.86, porPaxBase: 0 }),
  produto({ id: 'aj-206', nome: 'Penne', blocoId: 'aj-massas', medida: 'G', pesoUnitario: 100, fc: 0.5, embalagem: 1000, precoUnitario: 28, porPaxBase: 0 }),
  produto({ id: 'aj-268', nome: 'Mousse de chocolate', blocoId: 'aj-sobremesas-volante', medida: 'G', pesoUnitario: 70, embalagem: 1000, precoUnitario: 59.28 }),
  produto({ id: 'aj-269', nome: 'Torta de limão com merengue tostadinho', blocoId: 'aj-sobremesas-volante', medida: 'G', pesoUnitario: 40, embalagem: 1000, precoUnitario: 14.99 }),
  produto({ id: 'aj-280', nome: 'Nozes', blocoId: 'aj-doces-finos', medida: 'UND', pesoUnitario: 20, embalagem: 1, compraPor: 'unidade', precoUnitario: 1.14, porPaxBase: 0 }),
  produto({ id: 'aj-307', nome: 'Café', blocoId: 'aj-mesa-de-cafe', medida: 'G', pesoUnitario: 8, embalagem: 500, precoUnitario: 30, porPaxBase: 0.6 }),
  produto({ id: 'cb-33', nome: 'Quiche lorraine inteira (artesanal R3)', blocoId: 'cb-salgados-quentes', medida: 'UND', pesoUnitario: 1400, embalagem: 1, compraPor: 'unidade', precoUnitario: 27.75, quantidade: { tipo: 'fixa', valor: 5 } }),
  produto({ id: 'cb-67', nome: 'Bolo de cenoura grande decorado', blocoId: 'cb-bolos-e-doces', medida: 'UND', pesoUnitario: 1, embalagem: 1, compraPor: 'unidade', precoUnitario: 25.49, quantidade: { tipo: 'manual' } }),
  produto({ id: 'cb-68', nome: 'Mini bolo de cenoura com ganache - nibs de cacau', blocoId: 'cb-bolos-e-doces', medida: 'UND', pesoUnitario: 25, embalagem: 1000, precoUnitario: 37.74 }),
];

const origemRegra = (linha: number) => ({ ...ALMOCO, linha });

export const REGRAS: RegrasCusto = {
  id: 'padrao-r3',
  equipe: [
    { id: 'coordenacao', nome: 'Coordenação', quantidade: { tipo: 'fixa', valor: 1 }, diarias: 1, valorDiaria: 300, origem: origemRegra(314) },
    { id: 'ilha', nome: 'Ilha', quantidade: { tipo: 'fixa', valor: 0 }, diarias: 1, valorDiaria: 180, origem: origemRegra(315) },
    { id: 'garcom', nome: 'Garçom', quantidade: { tipo: 'porConvidados', convidadosPorPessoa: 20 }, diarias: 1, valorDiaria: 180, origem: origemRegra(316) },
    { id: 'recepcionista', nome: 'Recepcionista', quantidade: { tipo: 'fixa', valor: 1 }, diarias: 1, valorDiaria: 120, origem: origemRegra(317) },
    { id: 'cozinheiro', nome: 'Cozinheiro', quantidade: { tipo: 'fixa', valor: 1 }, diarias: 1, valorDiaria: 300, origem: origemRegra(318) },
    { id: 'auxiliar', nome: 'Auxiliar', quantidade: { tipo: 'fixa', valor: 1 }, diarias: 1, valorDiaria: 150, origem: origemRegra(319) },
  ],
  outrosValores: [
    { id: 'frete', nome: 'Frete', calculo: 'fixo', quantidade: 1, valor: 150, grupoResumo: 'frete', origem: origemRegra(323) },
    { id: 'loucas-e-materiais', nome: 'Louças e materiais', calculo: 'porConvidado', quantidade: 1, valor: 10, grupoResumo: 'loucasQuebras', origem: origemRegra(324) },
    { id: 'quebras', nome: 'Quebras', calculo: 'porConvidado', quantidade: 1, valor: 2, grupoResumo: 'loucasQuebras', origem: origemRegra(325) },
    { id: 'gelo', nome: 'Gelo', calculo: 'porConvidado', quantidade: 1, valor: 1.5, grupoResumo: 'cmv', origem: origemRegra(326) },
    { id: 'descartaveis-e-limpeza', nome: 'Descartaveis e limpeza', calculo: 'porConvidado', quantidade: 1, valor: 1.5, grupoResumo: 'cmv', origem: origemRegra(327) },
    { id: 'decoracao', nome: 'Decoração', calculo: 'porConvidado', quantidade: 1, valor: 2, grupoResumo: 'decoracao', origem: origemRegra(328) },
  ],
  margemPct: 40,
  comissaoPct: 0,
  impostoPct: 0,
  origem: { ...ALMOCO, linha: 313 },
};

const MODULO4 = { arquivo: 'Regra-3-Criacao-de-cardapio-Modulo-4.pdf', pagina: 9 };
const GUIA = '09.Regra-3-Guia-mil-ideias.pdf';

function ideia(pagina: number, id: string, nome: string, caminho: [string, string, string], medida: Ideia['medida'] = 'G'): Ideia {
  const [secao, categoria, lista] = caminho;
  return { id, nome, secao, categoria, lista, medida, origem: { arquivo: GUIA, pagina } };
}

export const IDEIAS: Ideia[] = [
  ideia(5, 'gm-005-cha-de-camomila', 'Chá de camomila', ['BEBIDAS', 'Matinais', 'Chá'], 'ML'),
  ideia(7, 'gm-007-suco-de-abacaxi', 'Suco de abacaxi', ['BEBIDAS', 'Suco natural', 'Exemplos'], 'ML'),
  ideia(10, 'gm-010-cha-mate-com-limao', 'Chá mate com limão', ['BEBIDAS', 'Chá gelado', 'Exemplos'], 'ML'),
  ideia(
    13,
    'gm-013-stick-caprese-mucarela-de-bufala-tomate-cereja-e-folhas-de-m',
    'Stick caprese (muçarela de búfala, tomate cereja e folhas de manjericão)',
    ['COQUETEL - ITENS FRIOS', 'Stick, espetinho, espetada', 'Exemplos'],
  ),
  ideia(23, 'gm-023-mini-quiche-de-palmito', 'Mini quiche de palmito', ['COQUETEL - ITENS QUENTES', 'Assado', 'Exemplos']),
  ideia(45, 'gm-045-salada-caesar', 'Salada caesar', ['ENTRADAS', 'Saladas', 'Exemplos']),
  ideia(54, 'gm-054-farofa-de-banana', 'Farofa de banana', ['ACOMPANHAMENTOS', 'Farofas', 'Exemplos']),
  ideia(73, 'gm-073-torta-de-limao', 'Torta de limão', ['SOBREMESAS', 'Sobremesas', 'Exemplos']),
];

const DESIGN = { arquivo: 'docs/superpowers/specs/2026-09-16-gerador-cardapios-design.md', nota: 'Seção 5.7' };

/** Parte das ligações do Guia aprovadas na seção 5.7, só com os blocos do catálogo mini. */
export const LIGACOES_GUIA: LigacaoGuia[] = [
  { alvo: { tipo: 'bloco', blocoId: 'aj-bebidas-s-alcool' }, caminhos: ['BEBIDAS > Suco natural', 'BEBIDAS > Chá gelado'], origem: DESIGN },
  {
    alvo: { tipo: 'bloco', blocoId: 'aj-bebidas-s-alcool', subgrupoId: 'aj-bebidas-s-alcool--sucos' },
    caminhos: ['BEBIDAS > Suco natural'],
    origem: DESIGN,
  },
  { alvo: { tipo: 'bloco', blocoId: 'aj-canapes' }, caminhos: ['COQUETEL - ITENS FRIOS', 'COQUETEL - ITENS QUENTES'], origem: DESIGN },
  { alvo: { tipo: 'bloco', blocoId: 'aj-saladas-verdes' }, caminhos: ['ENTRADAS'], origem: DESIGN },
  { alvo: { tipo: 'bloco', blocoId: 'aj-sobremesas-volante' }, caminhos: ['SOBREMESAS'], origem: DESIGN },
  { alvo: { tipo: 'bloco', blocoId: 'aj-mesa-de-cafe' }, caminhos: ['BEBIDAS > Matinais > Chá'], origem: DESIGN },
  { alvo: { tipo: 'grupo', servicoId: 'almoco-jantar', grupoId: 'toppings' }, caminhos: ['ACOMPANHAMENTOS > Farofas'], origem: DESIGN },
];

export const CATALOGO_MINI: Catalogo = {
  servicos: [
    {
      id: 'almoco-jantar',
      nome: 'Almoço/Jantar',
      disponivel: true,
      tiposIds: ['almoco-jantar-tipo-2'],
      blocosComplementares: ['aj-bebidas-s-alcool', 'aj-canapes', 'aj-finger-food', 'aj-sobremesas-volante', 'aj-doces-finos', 'aj-mesa-de-cafe'],
      observacoes: [],
      origem: MODULO4,
    },
  ],
  tipos: [
    {
      id: 'almoco-jantar-tipo-2',
      servicoId: 'almoco-jantar',
      nome: 'Tipo 2',
      grupos: [
        { id: 'entrada', rotulo: '2 entradas', quantidade: 2, fontes: [{ tipo: 'bloco', blocoId: 'aj-saladas-verdes' }], faltantes: [] },
        { id: 'massa', rotulo: '1 massa', quantidade: 1, fontes: [{ tipo: 'bloco', blocoId: 'aj-massas' }], faltantes: [] },
        {
          id: 'toppings',
          rotulo: '+ toppings (molho de salada, parmesão, farofa)',
          quantidade: null,
          fontes: [{ tipo: 'bloco', blocoId: 'aj-molho-de-salada' }, { tipo: 'produtos', produtosIds: ['aj-188'] }],
          faltantes: ['parmesão'],
        },
      ],
      origem: MODULO4,
    },
  ],
  ligacoes: [],
  blocos: BLOCOS,
  produtos: PRODUTOS,
  regras: REGRAS,
  ideias: IDEIAS,
  ligacoesGuia: LIGACOES_GUIA,
};

export const produtoMini = (id: string): Produto => {
  const achado = PRODUTOS.find((p) => p.id === id);
  if (!achado) throw new Error(`produto ${id} não está no catálogo mini`);
  return achado;
};

export const ideiaMini = (id: string): Ideia => {
  const achada = IDEIAS.find((i) => i.id === id);
  if (!achada) throw new Error(`ideia ${id} não está no catálogo mini`);
  return achada;
};
