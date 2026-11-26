import type { Cardapio, RegrasCusto } from './modelo';

export interface DadosNovoCardapio {
  id: string;
  nome: string;
  /** Data e hora em ISO 8601 (quem chama decide o relógio). */
  agora: string;
  convidados: number | null;
}

/** Cardápio pronto vazio (etapa 1) com cópias editáveis das regras de custo (seção 5.2). */
export function criarCardapio(dados: DadosNovoCardapio, regras: RegrasCusto): Cardapio {
  return {
    id: dados.id,
    nome: dados.nome,
    criadoEm: dados.agora,
    atualizadoEm: dados.agora,
    etapa: 1,
    fluxo: 3,
    status: 'rascunho',
    uso: 'base',
    baseId: null,
    baseNome: '',
    servicoId: null,
    tipoId: null,
    formatoProprio: null,
    servicos: [],
    adicionaisEscolhidos: [],
    convidados: dados.convidados,
    evento: {},
    secoes: [],
    equipe: regras.equipe.map((regra) => ({
      id: regra.id,
      nome: regra.nome,
      quantidade: regra.quantidade.tipo === 'fixa' ? regra.quantidade.valor : null,
      regraId: regra.id,
      diarias: regra.diarias,
      valorDiaria: regra.valorDiaria,
    })),
    outrosCustos: regras.outrosValores.map((regra) => ({
      id: regra.id,
      nome: regra.nome,
      valor: regra.quantidade * regra.valor,
      porConvidado: regra.calculo === 'porConvidado',
      grupoResumo: regra.grupoResumo,
    })),
    percentuais: { margemPct: regras.margemPct, comissaoPct: regras.comissaoPct, impostoPct: regras.impostoPct },
    proposta: {
      templateId: null,
      paginasDesligadas: [],
      momentos: [],
      textos: {},
      fotos: {},
      cores: {},
      adicionais: {},
      selos: {},
    },
  };
}
