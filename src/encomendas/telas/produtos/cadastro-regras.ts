// As regras puras do cadastro de um produto, copiadas de adm/cadastro-do-produto.tsx da origem (o formulário, com os
// campos na tela, vem na tarefa 6 e importa daqui).
import {
  MENSAGEM_MAXIMO_DE_VIDEOS,
  MENSAGEM_PERCENTUAL_DE_VENDA,
  MENSAGEM_PRECO_CALCULADO_SEM_RECEITA,
  MENSAGEM_PRECO_INFORMADO,
  percentualDeVendaValido,
} from '@/encomendas/dominio/cadastro-de-produto';
import { lerNumero } from '@/encomendas/dominio/dinheiro';
import {
  disponibilidadeDe,
  MAXIMO_DA_UNIDADE_DE_VENDA,
  modoDePrecoDe,
  PESOS_DE_VENDA,
  pesosDe,
  vendidoPorPeso,
  videosDoProduto,
  type Categoria,
  type Disponibilidade,
  type Midia,
  type ModoDePreco,
  type PesoDeVenda,
  type Produto,
} from '@/encomendas/dominio/produtos';
import { lerLinkDoVideo, linkDoVideoExterno, MENSAGEM_LINK_DO_VIDEO } from '@/encomendas/dominio/video-externo';

/** O que o ADM digita no cadastro de um produto (textos e escolhas, como estão na tela). */
export interface RascunhoDoCadastro {
  nome: string;
  descricao: string;
  categoria: Categoria;
  fotos: Midia[];
  videos: Midia[];
  /** O link do vídeo (YouTube ou Vimeo), como a dona colou; vazio: sem link. */
  linkDoVideo: string;
  pesoOuQuantidade: string;
  servePessoas: string;
  /** Como o produto é vendido ("bandeja", "kg"); vazio: "unidade". */
  unidadeDeVenda: string;
  disponibilidade: Disponibilidade;
  receitaId: string;
  modoDePreco: ModoDePreco;
  precoInformado: string;
  /** A % de venda do Preço Calculado (só nos produtos cadastrados à mão: nos da planilha ela fica na seção Custo e Margem). */
  percentualVenda: string;
  /** "Por peso" (26/11/2026): o produto é vendido em pesos fixos; o preço informado passa a ser o do kg. */
  porPeso: boolean;
  /** Os pesos marcados (só valem com `porPeso`). */
  pesos: PesoDeVenda[];
}

/** Os campos do produto que o cadastro grava. */
export type DadosDoCadastro = Pick<
  Produto,
  'nome' | 'descricao' | 'categoria' | 'fotos' | 'videos' | 'videoExterno' | 'pesoOuQuantidade' | 'servePessoas' | 'unidadeDeVenda' | 'disponibilidade' | 'receitaId' | 'modoDePreco' | 'precoInformado' | 'vendaPorPeso'
> &
  Partial<Pick<Produto, 'percentualVenda'>>;
export type ErrosDoCadastro = Partial<Record<'nome' | 'servePessoas' | 'precoInformado' | 'disponibilidade' | 'receita' | 'percentualVenda' | 'linkDoVideo' | 'pesos', string>>;

export const MENSAGEM_PESOS = 'Marque pelo menos um peso.'; // TEXTO NOVO

const emTexto = (n: number | undefined) => (n === undefined ? '' : String(n).replace('.', ','));

/** O cadastro de um produto novo: em branco, Preço Informado e À Venda, na `categoria` dada (a primeira da lista do buffet). */
export function cadastroEmBranco(categoria: Categoria): RascunhoDoCadastro {
  return {
    nome: '',
    descricao: '',
    categoria,
    fotos: [],
    videos: [],
    linkDoVideo: '',
    pesoOuQuantidade: '',
    servePessoas: '',
    unidadeDeVenda: '',
    disponibilidade: 'a-venda',
    receitaId: '',
    modoDePreco: 'informado',
    precoInformado: '',
    percentualVenda: '',
    porPeso: false,
    pesos: [],
  };
}

export function cadastroDe(p: Produto): RascunhoDoCadastro {
  return {
    nome: p.nome,
    descricao: p.descricao ?? '',
    categoria: p.categoria,
    fotos: p.fotos ?? [],
    videos: videosDoProduto(p),
    linkDoVideo: p.videoExterno ? linkDoVideoExterno(p.videoExterno) : '',
    pesoOuQuantidade: p.pesoOuQuantidade ?? '',
    servePessoas: emTexto(p.servePessoas),
    unidadeDeVenda: p.unidadeDeVenda ?? '',
    disponibilidade: disponibilidadeDe(p),
    receitaId: p.receitaId ?? '',
    modoDePreco: modoDePrecoDe(p),
    precoInformado: emTexto(p.precoInformado),
    percentualVenda: p.criadoNoAdm && !p.percentualVenda ? '' : emTexto(p.percentualVenda),
    porPeso: vendidoPorPeso(p),
    pesos: pesosDe(p),
  };
}

/**
 * O rascunho lido: os campos prontos para gravar e o que está errado em cada um. `criadoNoAdm`: produto cadastrado à
 * mão, que no Preço Calculado tira o custo da receita (sem receita, só fica Fora da Vitrine) e tem a % de venda aqui.
 */
export function lerCadastro(r: RascunhoDoCadastro, criadoNoAdm: boolean): { dados: DadosDoCadastro; erros: ErrosDoCadastro } {
  const erros: ErrosDoCadastro = {};
  const nome = r.nome.trim();
  if (!nome) erros.nome = 'Informe o nome do produto.';
  const pessoas = r.servePessoas.trim() ? lerNumero(r.servePessoas) : undefined;
  if (pessoas === null || (pessoas !== undefined && !(Number.isInteger(pessoas) && pessoas > 0))) erros.servePessoas = 'Use um número inteiro maior que zero.';
  const preco = r.precoInformado.trim() ? lerNumero(r.precoInformado) : undefined;
  // "Por peso" usa sempre o preço informado (o do kg): a escolha do modo não vale (decisão da dona de 26/11/2026)
  const modoDePreco: ModoDePreco = r.porPeso ? 'informado' : r.modoDePreco;
  if (r.porPeso && r.pesos.length === 0) erros.pesos = MENSAGEM_PESOS;
  if (modoDePreco === 'informado' && !(typeof preco === 'number' && preco > 0)) erros.precoInformado = MENSAGEM_PRECO_INFORMADO;
  const calculadoAMao = modoDePreco === 'calculado' && criadoNoAdm;
  if (calculadoAMao && !r.receitaId && r.disponibilidade !== 'oculto') erros.receita = MENSAGEM_PRECO_CALCULADO_SEM_RECEITA;
  const percentual = r.percentualVenda.trim() ? lerNumero(r.percentualVenda) : 0;
  if (calculadoAMao && !percentualDeVendaValido(percentual)) erros.percentualVenda = MENSAGEM_PERCENTUAL_DE_VENDA;
  // o vídeo é um só: o arquivo ou o link
  const link = r.linkDoVideo.trim();
  const videoExterno = link ? lerLinkDoVideo(link) : null;
  if (link && !videoExterno) erros.linkDoVideo = MENSAGEM_LINK_DO_VIDEO;
  else if (link && r.videos.length > 0) erros.linkDoVideo = MENSAGEM_MAXIMO_DE_VIDEOS;
  return {
    dados: {
      nome,
      descricao: r.descricao.trim() || undefined,
      categoria: r.categoria,
      fotos: r.fotos.length ? r.fotos : undefined,
      // sempre a lista (vazia também): é ela que manda sobre o vídeo único dos dados antigos
      videos: r.videos,
      videoExterno: videoExterno ?? undefined,
      pesoOuQuantidade: r.pesoOuQuantidade.trim() || undefined,
      servePessoas: typeof pessoas === 'number' ? pessoas : undefined,
      unidadeDeVenda: r.unidadeDeVenda.split(' ').filter(Boolean).join(' ').slice(0, MAXIMO_DA_UNIDADE_DE_VENDA) || undefined,
      disponibilidade: r.disponibilidade,
      receitaId: r.receitaId || undefined,
      modoDePreco,
      // sem a chave o produto é "Por unidade": o valor ausente apaga o campo ao salvar
      vendaPorPeso: r.porPeso ? { pesos: PESOS_DE_VENDA.filter((g) => r.pesos.includes(g)) } : undefined,
      // o preço digitado fica guardado mesmo no modo calculado: voltar ao informado não o perde
      precoInformado: typeof preco === 'number' && preco > 0 ? preco : undefined,
      // a % de venda do produto cadastrado à mão (fica guardada também no Preço Informado)
      ...(criadoNoAdm && { percentualVenda: percentualDeVendaValido(percentual) ? percentual : 0 }),
    },
    erros,
  };
}
