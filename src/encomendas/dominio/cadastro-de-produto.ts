import { CATEGORIAS_DE_FABRICA } from '@/encomendas/dominio/categorias';
import { calcularReceita } from '@/encomendas/dominio/custos';
import { calcularFicha, ehReceitaNova, type Cadastro } from '@/encomendas/dominio/fichas';
import { criarId, tabelaDePrecosDosInsumos } from '@/encomendas/dominio/insumos';
import {
  disponibilidadeDe,
  MAXIMO_DA_UNIDADE_DE_VENDA,
  MAXIMO_DE_FOTOS,
  MAXIMO_DE_FOTOS_ANTIGO,
  MAXIMO_DE_VIDEOS,
  MAXIMO_DE_VIDEOS_ANTIGO,
  modoDePrecoDe,
  TAMANHO_MAXIMO_DA_IMAGEM,
  TAMANHO_MAXIMO_DO_VIDEO,
  temPrecoDeVenda,
  temRegraDePrecoCalculado,
  TIPOS_DA_IMAGEM,
  TIPOS_DO_VIDEO,
  videosDoProduto,
  type Categoria,
  type Disponibilidade,
  type Midia,
  type ModoDePreco,
  type Produto,
  type Receita,
} from '@/encomendas/dominio/produtos';
import { MENSAGEM_LINK_DO_VIDEO, videoExternoValido } from '@/encomendas/dominio/video-externo';

const emMB = (bytes: number) => String(Math.round(bytes / 1024 / 1024));

export const MENSAGEM_TIPO_DA_FOTO = 'Envie fotos JPG, PNG ou WEBP.';
export const MENSAGEM_TAMANHO_DA_FOTO = `Cada foto pode ter até ${emMB(TAMANHO_MAXIMO_DA_IMAGEM)} MB.`;
export const MENSAGEM_MAXIMO_DE_FOTOS = `Um produto pode ter até ${MAXIMO_DE_FOTOS} fotos.`;
export const MENSAGEM_TIPO_DO_VIDEO = 'Envie o vídeo em MP4 ou WEBM.';
export const MENSAGEM_TAMANHO_DO_VIDEO = `O vídeo pode ter até ${emMB(TAMANHO_MAXIMO_DO_VIDEO)} MB.`;
export const MENSAGEM_MAXIMO_DE_VIDEOS = `Um produto pode ter ${MAXIMO_DE_VIDEOS} vídeo: um arquivo ou um link.`;
/** O produto cadastrado à mão no Preço Calculado tira o custo da receita: sem receita, só pode ficar Fora da Vitrine. */
export const MENSAGEM_PRECO_CALCULADO_SEM_RECEITA = 'Escolha a receita para calcular o preço de venda.';
export const MENSAGEM_PERCENTUAL_DE_VENDA = 'Use uma % de venda de 0 a 99,9.';
/** A % de venda vale de 0 a 99,9 (100 dividiria por zero). */
export const percentualDeVendaValido = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 99.9;
export const MENSAGEM_UNIDADE_DE_VENDA = `A unidade de venda pode ter até ${MAXIMO_DA_UNIDADE_DE_VENDA} letras.`;
export const MENSAGEM_PRECO_INFORMADO ='Informe o preço de venda, maior que zero.';
/** Tipo ("image/png") e tamanho em bytes do arquivo de um dataURL em base64; `null` se não for um. */
export function lerDataUrl(conteudo: string): { tipo: string; tamanho: number } | null {
  const achado = /^data:([\w.+-]+\/[\w.+-]+);base64,/.exec(conteudo.slice(0, 200));
  if (!achado) return null;
  const base64 = conteudo.length - achado[0].length;
  const enchimento = conteudo.endsWith('==') ? 2 : conteudo.endsWith('=') ? 1 : 0;
  return { tipo: achado[1], tamanho: Math.max(0, Math.floor((base64 * 3) / 4) - enchimento) };
}

/** Um arquivo escolhido (pelo tipo e pelo tamanho) serve como foto? Devolve a mensagem do que está errado. */
export function erroDaFoto(tipo: string, tamanho: number): string | undefined {
  if (!TIPOS_DA_IMAGEM.includes(tipo)) return MENSAGEM_TIPO_DA_FOTO;
  if (tamanho > TAMANHO_MAXIMO_DA_IMAGEM) return MENSAGEM_TAMANHO_DA_FOTO;
}

/** Um arquivo escolhido (pelo tipo e pelo tamanho) serve como vídeo? Devolve a mensagem do que está errado. */
export function erroDoVideo(tipo: string, tamanho: number): string | undefined {
  if (!TIPOS_DO_VIDEO.includes(tipo)) return MENSAGEM_TIPO_DO_VIDEO;
  if (tamanho > TAMANHO_MAXIMO_DO_VIDEO) return MENSAGEM_TAMANHO_DO_VIDEO;
}

function erroDoArquivoNovo(m: Midia, conferir: (tipo: string, tamanho: number) => string | undefined, mensagemDoTipo: string): string | undefined {
  if (!m.conteudo) return undefined; // arquivo já guardado
  const lido = lerDataUrl(m.conteudo);
  return lido ? conferir(lido.tipo, lido.tamanho) : mensagemDoTipo;
}

/**
 * O que impede gravar este produto. Vale no navegador e no servidor (os repositórios chamam antes de gravar): nome,
 * categoria, pessoas que serve, preço informado, fotos e vídeo dentro dos limites e o preço calculado sem regra. A foto
 * não é obrigatória (decisão da dona): sem foto, o produto pode ficar em qualquer disponibilidade.
 *
 * A categoria (04/11/2026) é uma da lista do buffet (`categorias`; sem ela, a de fábrica) ou a que o produto já tinha
 * guardada (`categoriaGuardada`): o produto antigo com uma categoria que saiu da lista continua gravando.
 */
export function errosDoProduto(p: Produto, categorias: readonly string[] = CATEGORIAS_DE_FABRICA, categoriaGuardada?: string): string[] {
  const erros: string[] = [];
  if (!p.nome?.trim()) erros.push('Informe o nome do produto.');
  const categoriaValida = categorias.includes(p.categoria) || (categoriaGuardada !== undefined && p.categoria === categoriaGuardada);
  if (!categoriaValida) erros.push('Escolha a categoria do produto.');
  if (p.servePessoas !== undefined && !(Number.isInteger(p.servePessoas) && p.servePessoas > 0))
    erros.push('O número de pessoas que o produto serve deve ser inteiro e maior que zero.');
  if (p.unidadeDeVenda !== undefined && (typeof p.unidadeDeVenda !== 'string' || p.unidadeDeVenda.length > MAXIMO_DA_UNIDADE_DE_VENDA)) erros.push(MENSAGEM_UNIDADE_DE_VENDA);
  if (modoDePrecoDe(p) === 'informado') {
    if (!temPrecoDeVenda(p)) erros.push(MENSAGEM_PRECO_INFORMADO);
  } else if (!temRegraDePrecoCalculado(p) && disponibilidadeDe(p) !== 'oculto') erros.push(MENSAGEM_PRECO_CALCULADO_SEM_RECEITA);
  if (!percentualDeVendaValido(p.percentualVenda ?? 0)) erros.push(MENSAGEM_PERCENTUAL_DE_VENDA);
  // Os limites de 26/10/2026 (4 fotos e 1 vídeo) valem para toda gravação com arquivo novo. Sem arquivo novo, o produto
  // guardado antes com mais (até os limites antigos) grava como está: nada se apaga sozinho, a dona escolhe o que tirar.
  const fotos = p.fotos ?? [];
  const fotoNova = fotos.some((f) => !!f.conteudo);
  if (fotos.length > (fotoNova ? MAXIMO_DE_FOTOS : MAXIMO_DE_FOTOS_ANTIGO)) erros.push(MENSAGEM_MAXIMO_DE_FOTOS);
  const dasFotos = fotos.flatMap((f) => [
    erroDoArquivoNovo(f, erroDaFoto, MENSAGEM_TIPO_DA_FOTO),
    // a versão pequena só vem junto com a foto nova
    f.conteudoDaMiniatura === undefined ? undefined : f.conteudo ? erroDoArquivoNovo({ ...f, conteudo: f.conteudoDaMiniatura }, erroDaFoto, MENSAGEM_TIPO_DA_FOTO) : MENSAGEM_TIPO_DA_FOTO,
  ]);
  erros.push(...new Set(dasFotos.filter((e): e is string => !!e)));
  // os vídeos que valem: a lista nova ou, nos dados antigos, o vídeo único; o link conta como um vídeo (sempre novo)
  const videos = videosDoProduto(p);
  const temLink = p.videoExterno !== undefined;
  if (temLink && !videoExternoValido(p.videoExterno)) erros.push(MENSAGEM_LINK_DO_VIDEO);
  const videoNovo = temLink || videos.some((v) => !!v.conteudo);
  if (videos.length + (temLink ? 1 : 0) > (videoNovo ? MAXIMO_DE_VIDEOS : MAXIMO_DE_VIDEOS_ANTIGO)) erros.push(MENSAGEM_MAXIMO_DE_VIDEOS);
  erros.push(...new Set(videos.map((v) => erroDoArquivoNovo(v, erroDoVideo, MENSAGEM_TIPO_DO_VIDEO)).filter((e): e is string => !!e)));
  return erros;
}

/** O que o ADM preenche ao cadastrar um produto à mão ("Novo Produto"). */
export interface DadosDoProdutoNovo {
  nome: string;
  categoria: Categoria;
  descricao?: string;
  fotos?: Midia[];
  videos?: Midia[];
  videoExterno?: Produto['videoExterno'];
  pesoOuQuantidade?: string;
  servePessoas?: number;
  unidadeDeVenda?: string;
  disponibilidade: Disponibilidade;
  embalagemId: string;
  receitaId?: string;
  modoDePreco: ModoDePreco;
  precoInformado?: number;
  /** A % de venda do Preço Calculado (0 a 99,9); sem ela, 0. */
  percentualVenda?: number;
}

/**
 * O produto novo, com o id tirado do nome (sem repetir os que já existem). Os campos da planilha (por pax, pesos, custo)
 * ficam zerados: o custo de um produto cadastrado à mão sai da receita ligada (`custoDoProdutoNovo`); a % de venda é
 * a que o ADM digitou.
 */
export function novoProduto(dados: DadosDoProdutoNovo, idsUsados: readonly string[]): Produto {
  return {
    ...dados,
    nome: dados.nome.trim(),
    id: criarId(dados.nome, idsUsados, 'produto'),
    unidade: '',
    porPax: 0,
    pesoUnitario: 0,
    pesoReceita: 0,
    custo: 0,
    percentualVenda: dados.percentualVenda ?? 0,
    criadoNoAdm: true,
  };
}

/**
 * O custo que vem da receita ligada (etapa 1): receita nova, o total da ficha técnica (e o rendimento, se houver);
 * receita da planilha, o custo total do preparo principal. `null` quando não dá para calcular.
 */
export function custoDaReceitaLigada(receita: Receita | undefined, cadastro: Cadastro): { total: number; rendimento?: Receita['rendimento'] } | null {
  if (!receita) return null;
  if (ehReceitaNova(receita)) {
    const ficha = calcularFicha(receita, cadastro);
    return ficha.total === null ? null : { total: ficha.total, rendimento: ficha.rendimento };
  }
  const principal = calcularReceita(receita, tabelaDePrecosDosInsumos(cadastro.insumos))[0];
  return principal ? { total: principal.total } : null;
}

/**
 * O custo de um produto cadastrado à mão (15/10/2026): o custo da receita ligada (`custoDaReceitaLigada`: receita nova
 * pelo Custo Líquido dos insumos; receita da planilha pelo preparo principal, como sempre). Sem receita ou sem conta, 0
 * (e o Preço Calculado fica sem preço).
 */
export function custoDoProdutoNovo(p: Pick<Produto, 'receitaId'>, cadastro: Cadastro): number {
  const receita = p.receitaId ? cadastro.receitas.find((r) => r.id === p.receitaId) : undefined;
  const total = custoDaReceitaLigada(receita, cadastro)?.total;
  return typeof total === 'number' && Number.isFinite(total) ? total : 0;
}
