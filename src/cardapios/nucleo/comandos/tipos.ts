import type { IndiceCatalogo } from '../catalogo';
import type { ServicoAdicional } from '../adicionais';
import type { MeuBuffet } from '../buffet';
import type { AjustesItem, Cardapio, Evento, FormatoProprio, ItemProprio, Medida, Selo } from '../modelo';

export type Etapa = Cardapio['etapa'];
export type Direcao = 'cima' | 'baixo';
export type CampoTextoItem = 'nome' | 'descricao' | 'unidade';
export type CampoNumeroItem = 'porPax' | 'pesoUnitario' | 'fc' | 'embalagem' | 'precoUnitario' | 'quantidade';
export type CampoPercentual = keyof Cardapio['percentuais'];

/**
 * Alterações do cardápio (seção 7 do design). A tela usa estes comandos; uma IA futura usaria os mesmos.
 * O cardápio novo é criado com `criarCardapio` (ao salvar pela primeira vez).
 */
export type Comando =
  | { tipo: 'renomearCardapio'; nome: string }
  | { tipo: 'definirConvidados'; convidados: number }
  | { tipo: 'irParaEtapa'; etapa: Etapa }
  /** null = criar do zero. Trocar de serviço tira as partes (a tela pede confirmação antes). */
  | { tipo: 'escolherServico'; servicoId: string | null }
  | { tipo: 'escolherTipo'; tipoId: string }
  /** Formato próprio da equipe (design dos formatos próprios): o cardápio guarda uma cópia dele. */
  | { tipo: 'escolherFormatoProprio'; formato: FormatoProprio }
  /**
   * Usa (ou deixa de usar) um serviço do modelo neste cardápio (fluxo de 30/09/2026); `ordem`: os serviços na ordem
   * do modelo. Deixar de usar tira as partes do serviço (a tela pede confirmação antes); o modelo não muda.
   */
  | { tipo: 'usarServico'; servicoId: string; nome: string; usar: boolean; ordem?: readonly string[]; familia?: string | null }
  /** Formato de um serviço do cardápio: da equipe (o cardápio guarda a cópia) ou da Regra 3. */
  | { tipo: 'escolherFormatoDoServico'; servicoId: string; formato: FormatoProprio }
  | { tipo: 'escolherTipoDoServico'; servicoId: string; tipoId: string }
  /** Cardápio do zero: uma parte por bloco, na ordem pedida. */
  | { tipo: 'definirSecoesLivres'; blocosIds: string[] }
  /** Parte extra: complemento do serviço ou bloco do cardápio do zero. */
  | { tipo: 'adicionarSecao'; blocoId: string }
  /**
   * Categoria (bloco da base) dentro de um título principal (uma página do cardápio), com quantos itens ela tem
   * (null = sem número). `momentoId` null = numa página nova, no fim.
   */
  | { tipo: 'adicionarCategoria'; momentoId: string | null; blocoId: string; quantidade: number | null }
  /** Em que página a parte fica: `novaPagina` = ela começa uma página nova; sem isso, fica na página de antes. */
  | { tipo: 'definirPaginaDaParte'; secaoId: string; novaPagina: boolean }
  /** Quantos itens a parte tem (null = volta à regra do formato ou da base). */
  | { tipo: 'definirQuantidadeDaParte'; secaoId: string; quantidade: number | null }
  /** O título principal numa página só dele. */
  | { tipo: 'definirPaginaPropria'; momentoId: string; propria: boolean }
  | { tipo: 'removerSecao'; secaoId: string }
  | { tipo: 'moverSecao'; secaoId: string; direcao: Direcao }
  | { tipo: 'renomearSecao'; secaoId: string; titulo: string }
  | { tipo: 'marcarAdicional'; secaoId: string; adicional: boolean }
  | { tipo: 'adicionarItem'; secaoId: string; produtoId: string }
  /**
   * Item do Guia MIL Ideias, com produto de referência (custo) ou sem ele (ficha digitada).
   * `subgrupoId`: escolha da equipe quando nenhuma ligação do Guia indica o subgrupo (ex.: Canapés).
   */
  | { tipo: 'adicionarIdeia'; secaoId: string; ideiaId: string; produtoId: string | null; subgrupoId?: string }
  /** Item da equipe (Banco de itens), com a ficha digitada: o cardápio guarda uma cópia do nome e da categoria. */
  | { tipo: 'adicionarItemProprio'; secaoId: string; item: ItemProprio }
  | { tipo: 'removerItem'; itemId: string }
  | { tipo: 'substituirItem'; itemId: string; produtoId: string }
  | { tipo: 'moverItem'; itemId: string; direcao: Direcao }
  /** Liga (ou desliga, com null) o produto de referência de um item do Guia. */
  | { tipo: 'definirReferencia'; itemId: string; produtoId: string | null }
  /** Subgrupo escolhido pela equipe para um item do Guia (null tira a escolha). */
  | { tipo: 'definirSubgrupo'; itemId: string; subgrupoId: string | null }
  | { tipo: 'ajustarItem'; itemId: string; campo: CampoTextoItem; valor: string }
  | { tipo: 'ajustarItem'; itemId: string; campo: CampoNumeroItem; valor: number }
  | { tipo: 'ajustarItem'; itemId: string; campo: 'medida'; valor: Medida }
  /** Total do item digitado: recalcula o preço unitário (total ÷ quantidade de compra). */
  | { tipo: 'ajustarTotalItem'; itemId: string; total: number }
  /** Volta ao valor da base (ou ao cálculo automático) apagando o ajuste. */
  | { tipo: 'restaurarItem'; itemId: string; campo: keyof AjustesItem }
  | { tipo: 'adicionarLinhaEquipe' }
  | { tipo: 'ajustarLinhaEquipe'; linhaId: string; campo: 'nome'; valor: string }
  /** null = volta à quantidade automática da regra (garçom: 1 a cada 20 convidados). */
  | { tipo: 'ajustarLinhaEquipe'; linhaId: string; campo: 'quantidade'; valor: number | null }
  | { tipo: 'ajustarLinhaEquipe'; linhaId: string; campo: 'diarias' | 'valorDiaria'; valor: number }
  | { tipo: 'removerLinhaEquipe'; linhaId: string }
  | { tipo: 'adicionarOutroCusto' }
  | { tipo: 'ajustarOutroCusto'; linhaId: string; campo: 'nome'; valor: string }
  | { tipo: 'ajustarOutroCusto'; linhaId: string; campo: 'valor'; valor: number }
  | { tipo: 'ajustarOutroCusto'; linhaId: string; campo: 'porConvidado'; valor: boolean }
  | { tipo: 'removerOutroCusto'; linhaId: string }
  | { tipo: 'definirPercentual'; campo: CampoPercentual; valor: number }
  /** Preço final digitado (total ou por convidado): recalcula a margem. */
  | { tipo: 'definirPrecoFinal'; total: number }
  | { tipo: 'definirPrecoFinal'; porConvidado: number }
  | { tipo: 'definirEvento'; campo: keyof Evento; valor: string }
  /** Na primeira escolha do modelo, a proposta começa com os textos dos modelos. */
  | { tipo: 'escolherTemplate'; templateId: string; buffet: MeuBuffet }
  | { tipo: 'ligarPagina'; pagina: string; ligada: boolean }
  | { tipo: 'definirMomento'; momentoId: string; campo: 'titulo' | 'horario' | 'chamada' | 'descricao' | 'observacao'; valor: string }
  /** null tira a foto da posição. */
  | { tipo: 'definirFotoMomento'; momentoId: string; posicao: number; arquivo: string | null }
  /** '' tira a legenda. */
  | { tipo: 'definirLegendaFoto'; momentoId: string; posicao: number; legenda: string }
  /** null = momento novo, com o título da parte. */
  | { tipo: 'moverSecaoParaMomento'; secaoId: string; momentoId: string | null }
  | { tipo: 'definirTextoProposta'; chave: string; valor: string }
  | { tipo: 'definirFotoProposta'; espaco: string; arquivo: string | null }
  | { tipo: 'definirCorProposta'; papel: string; cor: string | null }
  /** Todas as cores de uma vez (a paleta escolhida); {} volta às cores do modelo. */
  | { tipo: 'trocarCoresProposta'; cores: Record<string, string> }
  | { tipo: 'definirSelos'; itemId: string; selos: Selo[] }
  | { tipo: 'definirAdicionalProposta'; secaoId: string; campo: 'descricao'; valor: string }
  | { tipo: 'definirAdicionalProposta'; secaoId: string; campo: 'foto'; valor: string | null }
  /** Oferece (ou deixa de oferecer) um adicional do banco nesta proposta: a proposta guarda a cópia dele. */
  | { tipo: 'escolherAdicional'; adicional: ServicoAdicional; usar: boolean }
  | { tipo: 'concluir' };

export interface ContextoComando {
  indice: IndiceCatalogo;
  /** Data e hora em ISO 8601 (quem chama decide o relógio). */
  agora: string;
  /** Gera ids únicos (quem chama decide: crypto.randomUUID na tela, uma sequência nos testes). */
  novoId: () => string;
}

export type ResultadoComando = { ok: true; cardapio: Cardapio; avisos: string[] } | { ok: false; erro: string };

/** Comando recusado: a mensagem vai para a tela. */
export class ErroComando extends Error {
  constructor(mensagem: string) {
    super(mensagem);
    this.name = 'ErroComando';
  }
}
