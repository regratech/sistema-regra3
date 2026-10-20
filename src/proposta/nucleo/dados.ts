import type { Selo } from './selos';

/*
 * Trazido do gerador de cardápios em 16/10/2026 (src/core/proposta/dados.ts): só os tipos do que um modelo recebe e
 * o `dataPorExtenso`. O `montarProposta` do gerador (que lê o Cardapio e o catálogo de lá) não veio: o Regra+ monta
 * o `DadosProposta` com os seus próprios dados.
 */

export interface ItemDaProposta {
  id: string;
  nome: string;
  descricao: string;
  selos: Selo[];
}

export interface ParteDaProposta {
  id: string;
  titulo: string;
  itens: ItemDaProposta[];
}

/** Foto de um espaço do momento ('' = espaço sem foto; o modelo mostra o preenchimento neutro). */
export interface FotoDaProposta {
  arquivo: string;
  legenda: string;
}

export interface MomentoNaProposta {
  id: string;
  titulo: string;
  horario: string;
  chamada: string;
  descricao: string;
  observacao: string;
  fotos: FotoDaProposta[];
  partes: ParteDaProposta[];
  /** true = o título fica numa página só dele. */
  paginaPropria?: boolean;
}

export interface AdicionalNaProposta {
  id: string;
  titulo: string;
  descricao: string;
  foto: string | null;
  porPessoa: string;
}

export interface EventoNaProposta {
  cliente: string;
  telefone: string;
  email: string;
  tipoEvento: string;
  /** Data do evento por extenso ("22 de dezembro de 2026"). */
  data: string;
  /** Horário de início ("19:30"). */
  horario: string;
  /** Horário final ("23:00"; '' quando não informado). */
  horarioFim: string;
  local: string;
  tipoRecepcao: string;
  cerimonial: string;
  cidade: string;
  convidados: string;
  /**
   * As restrições alimentares do evento ("Glúten, Lactose. Prima com alergia a
   * camarão"). Pedido da dona, 16/10/2026: entra no resumo do evento. Opcional:
   * os modelos impressos podem não mostrar.
   */
  restricoes?: string;
  /** As bebidas do evento ("Água, Refrigerante. Cerveja por conta do cliente"). Pedido da dona, 16/10/2026: entram no resumo. */
  bebidas?: string;
  /** Linha de data da carta ("Campinas, 21 de setembro de 2026"). */
  linhaData: string;
}

/**
 * Tudo o que um modelo de proposta recebe (seção 9.3 do design): textos e valores prontos para mostrar,
 * sem custos, margens nem compras.
 */
export interface DadosProposta {
  /** O logo do buffet (um só, decisão da dona de 06/10/2026), ou o do cardápio quando o buffet não tem. */
  buffet: { nome: string; logo: string | null; instagram: string; telefone: string };
  capa: { frase: string; foto: string | null };
  /** null = página desligada. */
  historia: string | null;
  saudacao: string | null;
  evento: EventoNaProposta;
  momentos: MomentoNaProposta[];
  investimento: {
    porPessoa: string;
    total: string;
    /**
     * "Cardápio R$ X + Paella Espanhola R$ Y por pessoa": como o valor se compõe, quando há adicionais marcados
     * (pedido de 05/10/2026); '' sem adicionais. A página Investimento mostra numa linha pequena.
     */
    composicao?: string;
    /** Percentual de encargos fiscais (0 = a parte "+ X% de encargos fiscais" não aparece). */
    encargosPct: number;
    convidados: string;
    formaPagamento: string;
    validade: string;
  };
  /** null = sem partes adicionais ou página desligada. */
  adicionais: { abertura: string; itens: AdicionalNaProposta[] } | null;
  sobreNos: { texto: string; condicoes: string[] };
  /** Textos da proposta, para os que são próprios de um modelo. */
  textos: Readonly<Record<string, string>>;
  /** Espaço de foto do modelo → arquivo enviado. */
  fotos: Readonly<Record<string, string>>;
  /** Papel de cor → cor escolhida pela equipe (o modelo completa com as suas). */
  cores: Readonly<Record<string, string>>;
  /** Páginas desativadas pela equipe (tipos de página): o modelo não as mostra. */
  desligadas?: readonly string[];
}

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

/** "2026-12-22" → "22 de dezembro de 2026"; o que não for uma data completa fica como está. */
export function dataPorExtenso(data: string): string {
  const partes = /^(\d{4})-(\d{2})-(\d{2})$/.exec(data.trim());
  const mes = partes ? MESES[Number(partes[2]) - 1] : undefined;
  if (!partes || !mes) return data.trim();
  return `${Number(partes[3])} de ${mes} de ${partes[1]}`;
}

