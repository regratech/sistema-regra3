import type { ResultadoCardapio } from '../calculo/cardapio';
import type { IndiceCatalogo } from '../catalogo';
import { comEscritaBrasileira, valorPorConvidado } from '../adicionais';
import { descricaoDoModelo } from './textos-dos-modelos';
import type { PerfilDoBuffet } from '../meu-buffet';
import type { Cardapio, Selo } from '../modelo';
import { formatarDinheiro, formatarNumero } from '../numeros';
import { momentosDaProposta } from './momentos';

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

/**
 * Dados da proposta (seção 9.3): os textos vêm da proposta (que começou com os textos dos modelos) e os valores, do
 * cálculo; um valor editado como texto na proposta vale mais que o calculado. `hoje` ("AAAA-MM-DD") é a data
 * da carta.
 */
export function montarProposta(
  cardapio: Cardapio,
  resultado: ResultadoCardapio,
  indice: IndiceCatalogo,
  hoje: string,
  /** Meu buffet (pedido de 01/10/2026): o nome, os contatos e os logos valem para todos os cardápios; sem eles, os do cardápio. */
  buffet?: PerfilDoBuffet | null,
): DadosProposta {
  const { proposta, evento } = cardapio;
  const texto = (chave: string, padrao = ''): string => proposta.textos[chave] ?? padrao;
  const doBuffet = (campo: 'nome' | 'instagram' | 'telefone') => (buffet?.[campo].trim() ? buffet[campo] : texto(`buffet.${campo}`));
  const logoDoCardapio = proposta.fotos.logo ?? null;
  // Cada página do modelo fica ativa ou desativada (pedido de 30/09/2026, que desfaz o "entram sempre" de 28/09)
  const ligada = (pagina: string) => !proposta.paginasDesligadas.includes(pagina);

  const cliente = evento.cliente ?? '';
  const cidade = evento.cidade ?? '';
  const saudacao = texto('saudacao');
  const convidados = cardapio.convidados === null ? '' : formatarNumero(cardapio.convidados);

  const secoes = new Map(resultado.secoes.map((secao) => [secao.id, secao]));
  const momentos: MomentoNaProposta[] = [];
  for (const momento of momentosDaProposta(cardapio, indice)) {
    const partes: ParteDaProposta[] = [];
    for (const secaoId of momento.secoesIds) {
      const secao = secoes.get(secaoId);
      if (!secao || secao.itens.length === 0) continue;
      partes.push({
        id: secao.id,
        titulo: secao.titulo,
        itens: secao.itens.map((item) => ({ id: item.id, nome: item.nome, descricao: item.descricao, selos: proposta.selos[item.id] ?? [] })),
      });
    }
    if (partes.length === 0) continue;
    momentos.push({
      id: momento.id,
      titulo: momento.titulo,
      horario: momento.horario,
      chamada: momento.chamada,
      // Sem descrição própria, a página mostra o texto do modelo para este título (pedido da dona de 05/10/2026)
      descricao: momento.descricao !== '' ? momento.descricao : (descricaoDoModelo(momento.titulo) ?? ''),
      observacao: momento.observacao,
      // Uma legenda digitada sem a foto daquela posição também vai para a página (embaixo do espaço da foto).
      fotos: Array.from({ length: Math.max(momento.fotos.length, momento.legendas.length) }, (_, i) => ({
        arquivo: momento.fotos[i] ?? '',
        legenda: momento.legendas[i] ?? '',
      })),
      partes,
      ...(momento.paginaPropria ? { paginaPropria: true } : {}),
    });
  }

  const titulos = new Map(cardapio.secoes.map((secao) => [secao.id, secao.titulo]));
  const adicionais: AdicionalNaProposta[] = [
    ...resultado.adicionais.map((adicional) => ({
      id: adicional.secaoId,
      titulo: titulos.get(adicional.secaoId) ?? adicional.titulo,
      descricao: proposta.adicionais[adicional.secaoId]?.descricao ?? '',
      foto: proposta.adicionais[adicional.secaoId]?.foto ?? null,
      porPessoa: texto(`adicional.${adicional.secaoId}.porPessoa`, formatarDinheiro(adicional.porConvidado)),
    })),
    // Os adicionais do banco escolhidos (pedido de 02/10/2026): sem descrição própria, a página lista o que ele inclui
    ...cardapio.adicionaisEscolhidos.map(comEscritaBrasileira).map((adicional) => ({
      id: adicional.id,
      titulo: adicional.nome,
      descricao: proposta.adicionais[adicional.id]?.descricao ?? (adicional.descricao || adicional.inclui.join(', ')),
      foto: proposta.adicionais[adicional.id]?.foto ?? null,
      porPessoa: texto(`adicional.${adicional.id}.porPessoa`, formatarDinheiro(valorPorConvidado(adicional, resultado.convidados))),
    })),
  ];

  return {
    buffet: {
      nome: doBuffet('nome'),
      logo: buffet?.logoClaro ?? logoDoCardapio,
      instagram: doBuffet('instagram'),
      telefone: doBuffet('telefone'),
    },
    capa: { frase: texto('capa.frase'), foto: proposta.fotos.capa ?? null },
    historia: ligada('historia') ? texto('historia') : null,
    saudacao: ligada('saudacao') ? (cliente.trim() === '' ? saudacao : saudacao.replaceAll('{cliente}', () => cliente)) : null,
    evento: {
      cliente,
      telefone: evento.telefone ?? '',
      email: evento.email ?? '',
      tipoEvento: evento.tipoEvento ?? '',
      data: dataPorExtenso(evento.data ?? ''),
      horario: evento.horario ?? '',
      horarioFim: evento.horarioFim ?? '',
      local: evento.local ?? '',
      tipoRecepcao: evento.tipoRecepcao ?? '',
      cerimonial: evento.cerimonial ?? '',
      cidade,
      convidados,
      linhaData: texto('evento.linhaData', cidade.trim() === '' ? dataPorExtenso(hoje) : `${cidade}, ${dataPorExtenso(hoje)}`),
    },
    momentos,
    investimento: {
      // Com os adicionais escolhidos (decisão da dona de 02/10/2026: eles entram no total)
      porPessoa: texto('investimento.porPessoa', formatarDinheiro(resultado.comAdicionais.porConvidado)),
      total: texto('investimento.total', formatarDinheiro(resultado.comAdicionais.total)),
      composicao:
        resultado.adicionaisEscolhidos.length === 0
          ? ''
          : `Cardápio ${formatarDinheiro(resultado.resumo.porConvidado)}${resultado.adicionaisEscolhidos.map((adicional) => ` + ${adicional.nome} ${formatarDinheiro(adicional.porConvidado)}`).join('')} por pessoa`,
      encargosPct: cardapio.percentuais.impostoPct,
      convidados: texto('investimento.convidados', convidados),
      formaPagamento: texto('investimento.formaPagamento'),
      validade: texto('investimento.validade'),
    },
    adicionais: ligada('adicionais') && adicionais.length > 0 ? { abertura: texto('adicionais.abertura'), itens: adicionais } : null,
    sobreNos: {
      texto: texto('sobreNos.texto'),
      condicoes: texto('sobreNos.condicoes')
        .split('\n')
        .map((condicao) => condicao.trim())
        .filter((condicao) => condicao !== ''),
    },
    textos: proposta.textos,
    fotos: proposta.fotos,
    cores: proposta.cores,
    desligadas: proposta.paginasDesligadas,
  };
}
