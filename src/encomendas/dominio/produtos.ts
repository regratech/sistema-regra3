import type { ConsumoPorPessoa } from './evento';
import type { Unidade } from './insumos';
import type { VideoExterno } from './video-externo';

/** O nome de uma categoria da lista do buffet (ou, nos dados antigos, um nome que saiu da lista). */
export type Categoria = string;

/** Onde o produto está para o cliente (decisão da dona, etapa 2). */
export type Disponibilidade = 'a-venda' | 'esgotado' | 'oculto';
export const DISPONIBILIDADES: { id: Disponibilidade; nome: string }[] = [
  { id: 'a-venda', nome: 'À venda' },
  { id: 'esgotado', nome: 'Esgotado visível' },
  { id: 'oculto', nome: 'Fora da vitrine' },
];

/** Os pesos em que um produto "Por peso" pode ser vendido, em gramas (pedido da dona de 26/11/2026). */
export const PESOS_DE_VENDA = [500, 1000, 1500, 2000] as const;
export type PesoDeVenda = (typeof PESOS_DE_VENDA)[number];

/** O peso como o cliente lê: "500 g", "1 kg", "1,5 kg", "2 kg". */
export function rotuloDoPeso(g: number): string {
  return g < 1000 ? `${g} g` : `${String(g / 1000).replace('.', ',')} kg`;
}

/** 'informado': o preço de venda é o que o ADM digitou. 'calculado': sai da conta da planilha (custo, % de venda e embalagem). */
export type ModoDePreco = 'informado' | 'calculado';

/**
 * Uma foto ou o vídeo de um produto. O arquivo fica guardado à parte (uma chave por arquivo), nunca na lista de
 * produtos: `conteudo` (dataURL) só existe a caminho de `produtos.salvar`/`produtos.criar`, quando o arquivo é novo.
 */
export interface Midia {
  id: string;
  tipo: string; // 'image/jpeg', 'video/mp4'…
  conteudo?: string;
  /**
   * Só nas fotos enviadas desde 26/10/2026: o id da versão pequena (até `LADO_DA_MINIATURA` px), guardada à parte com o
   * mesmo prefixo. A lista da loja carrega a pequena; a janela do produto, a grande. Fotos antigas não têm.
   */
  miniatura?: string;
  /** A versão pequena (dataURL), só a caminho de `produtos.salvar`/`produtos.criar`, junto com `conteudo`. */
  conteudoDaMiniatura?: string;
}

export interface Produto {
  id: string; // slug do nome, ex.: 'torta-mousse-de-alho-poro'
  nome: string;
  categoria: Categoria;
  descricao?: string; // curta, para o cliente (a da semente vem de `src/dados/semente/descricoes.ts`)
  foto?: string; // dado antigo, nunca usado; as fotos ficam em `fotos`
  fotos?: Midia[];
  /** Os vídeos do produto (até `MAXIMO_DE_VIDEOS`), depois das fotos no carrossel da loja. */
  videos?: Midia[];
  /** Dado antigo: o vídeo único de antes de 14/10/2026. Vale como o primeiro de `videos` e sai na gravação seguinte. */
  video?: Midia;
  /** O vídeo por link (YouTube ou Vimeo, 26/10/2026), no lugar do arquivo: o produto tem UM vídeo, arquivo ou link. */
  videoExterno?: VideoExterno;
  /** Peso ou quantidade do produto, como o cliente lê ("1,2 kg", "12 unidades"). Texto livre, opcional. */
  pesoOuQuantidade?: string;
  /** Número estimado de pessoas que o produto serve. Opcional. */
  servePessoas?: number;
  /**
   * Como o produto é vendido, no preço da loja ("R$ 80,00 / bandeja"): texto livre, até `MAXIMO_DA_UNIDADE_DE_VENDA`
   * letras ("unidade", "bandeja", "kg", "caixa com 12"). Opcional (16/10/2026): sem ele, vale "unidade", como antes.
   */
  unidadeDeVenda?: string;
  /**
   * Quanto cada convidado consome deste produto num evento (Planejar Evento, 16/10/2026): em g, ml ou und por pessoa, ou
   * quantas pessoas 1 unidade serve. Sem ele, vale o sugerido pelos dados da planilha (`consumoSugerido`).
   */
  consumoPorPessoa?: ConsumoPorPessoa;
  unidade: string; // 'G'
  porPax: number; // D — editável no ADM
  pesoUnitario: number; // F (g) — editável no ADM
  pesoReceita: number; // I (g)
  custo: number; // K (R$) — custo da planilha
  percentualVenda: number; // M — editável no ADM
  embalagemId: string;
  receitaId?: string; // id em receitas.json
  ativo?: boolean; // dado antigo (false = fora da loja); vale só enquanto não houver `disponibilidade`
  disponibilidade?: Disponibilidade;
  /** Ausente = 'calculado' (os produtos da planilha, com a conta de sempre). */
  modoDePreco?: ModoDePreco;
  /** O preço de venda digitado pelo ADM (R$ por unidade, já final); vale no modo 'informado'. */
  precoInformado?: number;
  /** Produto cadastrado à mão no ADM (não veio da planilha): não tem a conta da planilha. */
  criadoNoAdm?: boolean;
  /**
   * O produto trazido do Regra 3 pelo botão "Produtos Festa salva" (05/11/2026): o id dele no Regra 3. Só os que têm este
   * campo aparecem como "Já no seu cardápio" e podem sair por "Excluir" ali. Depois de trazido, o produto é do buffet.
   */
  origemNoRegra3?: string;
  /**
   * Venda por peso (26/11/2026): os pesos que o produto oferece (gramas, de `PESOS_DE_VENDA`). Ausente = "Por unidade",
   * como sempre. No produto por peso, o preço é sempre o informado, que é o do kg (a embalagem não soma), e a produção
   * conta em unidades de 500 g (`gramasPorUnidadeDeProducao`): `pesoUnitario` não é exigido.
   */
  vendaPorPeso?: { pesos: PesoDeVenda[] };
}

/** O produto é vendido por peso ("Por peso" no cadastro)? */
export const vendidoPorPeso = (p: Pick<Produto, 'vendaPorPeso'>): boolean => p.vendaPorPeso !== undefined;

/** Os pesos que o produto oferece, do menor para o maior, sem repetir e só os de `PESOS_DE_VENDA`. Por unidade: nenhum. */
export function pesosDe(p: Pick<Produto, 'vendaPorPeso'>): PesoDeVenda[] {
  const marcados = new Set<number>(Array.isArray(p.vendaPorPeso?.pesos) ? p.vendaPorPeso.pesos : []);
  return PESOS_DE_VENDA.filter((g) => marcados.has(g));
}

/** O menor peso que o produto oferece (o "Pedido mínimo de …" da vitrine). */
export const menorPeso = (p: Pick<Produto, 'vendaPorPeso'>): PesoDeVenda | undefined => pesosDe(p)[0];

/**
 * O produto "Por peso" só vai para a vitrine com pelo menos um peso (o preço, só o informado, é conferido em
 * `temPrecoDeVenda`). O produto por unidade não muda.
 */
const vendaPorPesoCompleta = (p: Partial<Pick<Produto, 'vendaPorPeso'>>) => !vendidoPorPeso(p) || pesosDe(p).length > 0;

/** O tamanho máximo da unidade de venda de um produto. */
export const MAXIMO_DA_UNIDADE_DE_VENDA = 30;
/** A unidade em que o produto é vendido, como a loja mostra no preço: a do cadastro ou, sem ela, "unidade". */
export const unidadeDeVendaDe = (p: Pick<Produto, 'unidadeDeVenda'>) => p.unidadeDeVenda?.trim() || 'unidade';

/** A disponibilidade em uso. Produtos antigos: `ativo: false` era sumir da loja, e assim continua ('oculto'). */
export function disponibilidadeDe(p: Pick<Produto, 'ativo' | 'disponibilidade'>): Disponibilidade {
  return p.disponibilidade ?? (p.ativo === false ? 'oculto' : 'a-venda');
}

/** O produto com a disponibilidade nova (o `ativo` antigo sai: quem manda agora é `disponibilidade`). */
export function comDisponibilidade<T extends Pick<Produto, 'ativo' | 'disponibilidade'>>(p: T, disponibilidade: Disponibilidade): T {
  const { ativo: _antigo, ...resto } = p;
  return { ...resto, disponibilidade } as T;
}

export const modoDePrecoDe = (p: Pick<Produto, 'modoDePreco'>): ModoDePreco => p.modoDePreco ?? 'calculado';

/**
 * Existe conta para o preço calculado deste produto? A conta é a mesma da planilha da dona para todos (decisão de
 * 15/10/2026): custo ÷ (1 − % de venda) + embalagem. Os produtos da planilha têm o custo deles; o produto cadastrado à
 * mão tira o custo da receita ligada, então precisa de uma receita.
 */
export const temRegraDePrecoCalculado = (p: Pick<Produto, 'criadoNoAdm' | 'receitaId'>) => !p.criadoNoAdm || !!p.receitaId;

type DadosDoPreco = Pick<Produto, 'modoDePreco' | 'precoInformado' | 'criadoNoAdm' | 'receitaId'> & Partial<Pick<Produto, 'vendaPorPeso'>>;

/**
 * O produto tem preço de venda (informado maior que zero, ou calculado com regra definida)? O vendido por peso só tem o
 * preço informado (o do kg, decisão da dona de 26/11/2026).
 */
export function temPrecoDeVenda(p: DadosDoPreco): boolean {
  if (vendidoPorPeso(p) && modoDePrecoDe(p) !== 'informado') return false;
  if (modoDePrecoDe(p) === 'informado') return typeof p.precoInformado === 'number' && Number.isFinite(p.precoInformado) && p.precoInformado > 0;
  return temRegraDePrecoCalculado(p);
}

type DadosDaVenda = DadosDoPreco & Pick<Produto, 'ativo' | 'disponibilidade'>;

/** Produto que o cliente pode pôr na sacola: À Venda e com preço de venda (o "Por peso", com algum peso e preço informado). */
export const estaAVenda = (p: DadosDaVenda) => disponibilidadeDe(p) === 'a-venda' && temPrecoDeVenda(p) && vendaPorPesoCompleta(p);

/** Produto que o cliente vê na loja: À Venda ou Esgotado Visível (sem preço de venda, não aparece; o "Por peso" incompleto também não). */
export const apareceNaLoja = (p: DadosDaVenda) => disponibilidadeDe(p) !== 'oculto' && temPrecoDeVenda(p) && vendaPorPesoCompleta(p);

export interface Embalagem {
  id: string;
  nome: string;
  custo: number; // R$ por unidade
  unidade?: string; // dado antigo; não aparece mais nem se edita
  descricao?: string;
  tamanho?: string; // texto livre, ex.: '25 cm', '20 x 20 x 8 cm'
  imagem?: string; // dataURL; no armazenamento local fica em chave própria
  fornecedorId?: string; // id em `fornecedores`; embalagens antigas não têm
  /** O link do fornecedor (12/11/2026, decisão 6.8 da dona): opcional, só http:// ou https:// (`@/dominio/biblioteca`). */
  linkDoFornecedor?: string;
}
/** De quem a dona compra (hoje, só as embalagens): guardado uma vez e referenciado pelo id. */
export interface Fornecedor {
  id: string;
  nome: string;
}
export const TIPOS_DA_IMAGEM = ['image/jpeg', 'image/png', 'image/webp'];
export const TAMANHO_MAXIMO_DA_IMAGEM = 1024 * 1024;
export const TIPOS_DO_VIDEO = ['video/mp4', 'video/webm'];
/** Tamanho máximo do vídeo de um produto (20 MB, 26/10/2026). O ÚNICO lugar em que este limite se muda. */
export const TAMANHO_MAXIMO_DO_VIDEO = 20 * 1024 * 1024;
/** Quantas fotos um produto pode ter (pedido da dona de 26/10/2026: 4, as que a vitrine mostra). */
export const MAXIMO_DE_FOTOS = 4;
/** Quantos vídeos um produto pode ter: 1, arquivo ou link (26/10/2026). */
export const MAXIMO_DE_VIDEOS = 1;
/**
 * Os limites de antes de 26/10/2026 (8 fotos e 3 vídeos). Um produto guardado com mais do que os limites novos continua
 * com tudo (nada se apaga sozinho) e pode ser gravado assim enquanto não ganhar arquivo novo: só pode diminuir.
 */
export const MAXIMO_DE_FOTOS_ANTIGO = 8;
export const MAXIMO_DE_VIDEOS_ANTIGO = 3;
/** O lado maior da foto enviada (px): a tela reduz antes de enviar. */
export const LADO_MAXIMO_DA_FOTO = 1600;
/** O lado maior da versão pequena da foto (px), a que a lista da loja carrega. */
export const LADO_DA_MINIATURA = 480;
/** Os vídeos do produto: a lista nova (`videos`) ou, nos dados antigos, o vídeo único (`video`). */
export const videosDoProduto = (p: Pick<Produto, 'videos' | 'video'>): Midia[] => p.videos ?? (p.video ? [p.video] : []);
/** As fotos que a vitrine mostra: as `MAXIMO_DE_FOTOS` primeiras (as a mais dos dados antigos ficam só no ADM). */
export const fotosDaVitrine = (p: Pick<Produto, 'fotos'>): Midia[] => (p.fotos ?? []).slice(0, MAXIMO_DE_FOTOS);
/** O vídeo que a vitrine mostra: o link, se houver; senão, o primeiro arquivo. */
export type VideoDaVitrine = { tipo: 'link'; video: VideoExterno } | { tipo: 'arquivo'; midia: Midia };
export function videoDaVitrine(p: Pick<Produto, 'videos' | 'video' | 'videoExterno'>): VideoDaVitrine | undefined {
  if (p.videoExterno) return { tipo: 'link', video: p.videoExterno };
  const primeiro = videosDoProduto(p)[0];
  return primeiro ? { tipo: 'arquivo', midia: primeiro } : undefined;
}
/** As chaves em que os arquivos de fotos e vídeos ficam guardados, uma por arquivo (o servidor não as mantém na memória). */
export const PREFIXO_DAS_MIDIAS = 'encomendas:produto-midia:';

export interface BlocoDaReceita {
  nome: string;
  meta: Record<string, string>;
  ingredientes: [string, number | null, string, number, number, number, number][]; // nome, qtd líquida (null = em branco na planilha), un., FC, qtd bruta, preço/kg, custo
  ligacoes: (number | null)[]; // por ingrediente: índice do preparo (bloco) da mesma receita que esta linha usa, ou null
  custoDigitado?: boolean[]; // por ingrediente: true quando o custo da linha foi digitado na planilha (não é conta); fica fixo
  total: number;
  resumo: (string | number)[][];
  passos: string[];
  observacoes: string[];
}
/** Um ingrediente de uma receita nova: um insumo ou um preparo pronto, com a quantidade e a unidade usadas. */
export interface ComponenteDaReceita {
  tipo: 'insumo' | 'preparo';
  /** Id do insumo ou do preparo pronto. */
  id: string;
  quantidade: number;
  unidade: Unidade;
  descricao?: string;
  /**
   * Só na linha em "und" de um insumo comprado por peso ou volume ("3 tomates", tomate por kg): quanto pesa (g) ou
   * mede (ml) 1 unidade. É com ele que o custo e a quantidade a comprar saem.
   */
  pesoDaUnidade?: number;
}
export interface Rendimento {
  quantidade: number;
  unidade: Unidade;
}
export interface Receita {
  id: string;
  titulo: string;
  categoria: string;
  /** Preparos no formato da planilha. As receitas novas (com `componentes`) guardam a lista vazia. */
  blocos: BlocoDaReceita[];
  /**
   * Receitas novas, criadas pela dona (13/10/2026): os insumos e preparos prontos escolhidos, a descrição e o
   * rendimento. O custo sai dos insumos (`calcularFicha`). As receitas da planilha não têm estes campos.
   */
  descricao?: string;
  componentes?: ComponenteDaReceita[];
  rendimento?: Rendimento;
  /** O passo a passo da receita nova (opcional, 21/10/2026), na ordem, sem número: o número é o da posição. */
  passos?: string[];
  /** Trazida do Regra 3 pelo botão "Produtos Festa salva" (05/11/2026): o id dela no Regra 3. Só estas saem por "Excluir" ali. */
  origemNoRegra3?: string;
  /**
   * Copiada sozinha em Nossos modelos › Receitas (09/11/2026), não só junto de um produto: o buffet quis a receita, então
   * "Excluir" um produto copiado nunca a tira.
   */
  copiadaSozinha?: boolean;
}
