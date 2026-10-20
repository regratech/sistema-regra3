// O orçamento da Precificação vira os dados da proposta para o cliente
// (16/10/2026). É o `montarProposta` do gerador de cardápios refeito para o
// Regra+: os pratos, os convidados, a data e o preço vêm do orçamento; o
// visual (modelo, textos, fotos, cores, títulos do cardápio, selos, adicionais)
// vem de prec_proposta; o nome, os contatos, o logo e os textos de sempre, do
// perfil do buffet. Sem custo, margem nem compras: só o que o cliente vê.
import type { DadosProposta, MomentoNaProposta, ParteDaProposta, AdicionalNaProposta } from '@/proposta/nucleo/dados';
import { dataPorExtenso } from '@/proposta/nucleo/dados';
import { descricaoDoModelo, TEXTOS_DOS_MODELOS } from '@/proposta/nucleo/textos-dos-modelos';
import { valorPorConvidado, type ServicoAdicional } from '@/proposta/nucleo/adicionais';
import { formatarDinheiro, formatarNumero } from '@/proposta/nucleo/numeros';
import { SERVICOS_DO_CARDAPIO, servicosDaCategoria, CATEGORIAS_RECEITA } from '@/lib/produtos';
import type { ItemDoOrcamento, Orcamento } from '@/lib/precificacao';
import type { MomentoDaProposta, PerfilDoBuffet, PropostaVisual } from '@/lib/proposta-store';

/** O título com que cada serviço do orçamento entra na proposta (a equipe troca no Visual). */
export const TITULO_DO_SERVICO: Readonly<Record<string, string>> = {
  'almoco-jantar': 'Jantar',
  sobremesas: 'Sobremesas',
  'coffee-break': 'Coffee break',
  bebidas: 'Bebidas e drinks',
  outros: 'Outros',
};

/**
 * Textos que o Regra+ não quer como o gerador: o preço do orçamento já tem o
 * imposto dentro, então a carta não fala em "+ 15% de encargos fiscais".
 */
const TEXTOS_DO_REGRA_MAIS: Readonly<Record<string, string>> = { 'investimento.complemento': '' };

/** Os serviços do orçamento, na ordem do cardápio, com as categorias (partes) de cada um. */
export function servicosDoOrcamento(itens: ItemDoOrcamento[]): { id: string; partes: { categoria: string; itens: ItemDoOrcamento[] }[] }[] {
  const posicao = (c: string) => {
    const i = (CATEGORIAS_RECEITA as readonly string[]).indexOf(c);
    return i === -1 ? CATEGORIAS_RECEITA.length : i;
  };
  // Cada prato entra num serviço só: o primeiro da categoria (topping fica na sobremesa).
  const porServico = new Map<string, Map<string, ItemDoOrcamento[]>>();
  itens.forEach((item) => {
    const servico = servicosDaCategoria(item.categoria)[0];
    const partes = porServico.get(servico) ?? new Map<string, ItemDoOrcamento[]>();
    const lista = partes.get(item.categoria) ?? [];
    lista.push(item);
    partes.set(item.categoria, lista);
    porServico.set(servico, partes);
  });
  const ordem = [...SERVICOS_DO_CARDAPIO.map((s) => s.id), 'outros'];
  return ordem.filter((id) => porServico.has(id)).map((id) => ({
    id,
    partes: [...porServico.get(id)!.entries()]
      .sort(([a], [b]) => posicao(a) - posicao(b) || a.localeCompare(b, 'pt-BR'))
      .map(([categoria, lista]) => ({ categoria, itens: lista })),
  }));
}

/** O título do cardápio como ele começa (antes de a equipe mexer). */
export const momentoInicial = (id: string): MomentoDaProposta => ({
  id,
  titulo: TITULO_DO_SERVICO[id] ?? id,
  horario: '',
  chamada: '',
  descricao: '',
  observacao: '',
  fotos: [],
  legendas: [],
  paginaPropria: false,
});

/** Os títulos da proposta: um por serviço do orçamento, com o que a equipe já escreveu nele. */
export function momentosDoOrcamento(itens: ItemDoOrcamento[], visual: PropostaVisual): MomentoDaProposta[] {
  const gravados = new Map(visual.momentos.map((m) => [m.id, m]));
  return servicosDoOrcamento(itens).map((s) => ({ ...momentoInicial(s.id), ...gravados.get(s.id) }));
}

export interface EntradaDaProposta {
  orcamento: Orcamento;
  itens: ItemDoOrcamento[];
  /** Preço do orçamento (sem os adicionais da proposta). */
  preco: number;
  visual: PropostaVisual;
  perfil: PerfilDoBuffet | null;
  /** O nome do buffet no cadastro, quando o perfil não tem. */
  nomeDoBuffet: string;
  cliente: { nome: string; telefone: string; email: string };
  /** "AAAA-MM-DD", para a linha de data da carta. */
  hoje: string;
}

/** Os adicionais escolhidos, com o valor para os convidados deste orçamento. */
export function adicionaisDaProposta(visual: PropostaVisual, convidados: number) {
  return visual.adicionais_escolhidos.map((bruto) => {
    const adicional = bruto as unknown as ServicoAdicional;
    return { adicional, porConvidado: valorPorConvidado(adicional, convidados) };
  });
}

/** O preço que a proposta mostra: o do orçamento mais os adicionais escolhidos. */
export function investimentoDaProposta(preco: number, convidados: number, visual: PropostaVisual) {
  const adicionais = adicionaisDaProposta(visual, convidados);
  const porConvidadoDoCardapio = convidados > 0 ? preco / convidados : 0;
  const extraPorConvidado = adicionais.reduce((s, a) => s + a.porConvidado, 0);
  return {
    porConvidadoDoCardapio,
    adicionais,
    porConvidado: porConvidadoDoCardapio + extraPorConvidado,
    total: preco + extraPorConvidado * convidados,
  };
}

export function montarDadosDaProposta(e: EntradaDaProposta): DadosProposta {
  const { orcamento, visual, perfil } = e;
  const doModelo = TEXTOS_DOS_MODELOS[visual.modelo_id ?? ''] ?? {};
  // O texto: o desta proposta; sem ele, o de sempre do buffet; sem ele, o do modelo.
  const texto = (chave: string, padrao = ''): string =>
    visual.textos[chave] ?? perfil?.textos[chave] ?? TEXTOS_DO_REGRA_MAIS[chave] ?? doModelo[chave] ?? padrao;
  const ligada = (pagina: string) => !visual.paginas_desligadas.includes(pagina);
  const convidados = orcamento.convidados;
  const cliente = e.cliente.nome;
  const cidade = visual.evento.cidade ?? '';
  const restricoes = [(visual.evento.restricoes ?? []).join(', '), (visual.evento.restricoesObs ?? '').trim()].filter(Boolean).join('. ');
  const bebidas = [(visual.evento.bebidas ?? []).join(', '), (visual.evento.bebidasObs ?? '').trim()].filter(Boolean).join('. ');

  const servicos = new Map(servicosDoOrcamento(e.itens).map((s) => [s.id, s]));
  const momentos: MomentoNaProposta[] = momentosDoOrcamento(e.itens, visual).map((m) => {
    const partes: ParteDaProposta[] = (servicos.get(m.id)?.partes ?? []).map((p) => ({
      id: `${m.id}-${p.categoria}`,
      titulo: p.categoria,
      itens: p.itens.map((item, i) => ({
        id: item.receita_id ?? `${p.categoria}-${i}`,
        nome: item.nome,
        descricao: '',
        selos: (item.receita_id && visual.selos[item.receita_id]) || [],
      })),
    }));
    return {
      id: m.id,
      titulo: m.titulo,
      horario: m.horario,
      chamada: m.chamada,
      // Sem descrição própria, a página mostra o texto do modelo para este título.
      descricao: m.descricao !== '' ? m.descricao : (descricaoDoModelo(m.titulo) ?? ''),
      observacao: m.observacao,
      fotos: Array.from({ length: Math.max(m.fotos.length, m.legendas.length) }, (_, i) => ({
        arquivo: m.fotos[i] ?? '',
        legenda: m.legendas[i] ?? '',
      })),
      partes,
      ...(m.paginaPropria ? { paginaPropria: true } : {}),
    };
  });

  const invest = investimentoDaProposta(e.preco, convidados, visual);
  const adicionais: AdicionalNaProposta[] = invest.adicionais.map(({ adicional, porConvidado }) => ({
    id: adicional.id,
    titulo: adicional.nome,
    descricao: visual.adicionais[adicional.id]?.descricao ?? (adicional.descricao || (adicional.inclui ?? []).join(', ')),
    foto: visual.adicionais[adicional.id]?.foto ?? null,
    porPessoa: texto(`adicional.${adicional.id}.porPessoa`, formatarDinheiro(porConvidado)),
  }));

  const saudacao = texto('saudacao');
  const nomeDoBuffet = perfil?.nome.trim() ? perfil.nome : e.nomeDoBuffet;
  return {
    buffet: {
      nome: nomeDoBuffet,
      logo: perfil?.logo ?? null,
      instagram: perfil?.instagram ?? '',
      telefone: perfil?.telefone ?? '',
    },
    capa: { frase: texto('capa.frase'), foto: visual.fotos.capa ?? null },
    historia: ligada('historia') ? texto('historia') : null,
    saudacao: ligada('saudacao') ? (cliente.trim() === '' ? saudacao : saudacao.split('{cliente}').join(cliente)) : null,
    evento: {
      cliente,
      telefone: e.cliente.telefone,
      email: e.cliente.email,
      tipoEvento: visual.evento.tipoEvento ?? '',
      data: dataPorExtenso(orcamento.data_evento ?? ''),
      horario: visual.evento.horario ?? '',
      horarioFim: visual.evento.horarioFim ?? '',
      local: visual.evento.local ?? '',
      tipoRecepcao: visual.evento.tipoRecepcao ?? '',
      cerimonial: visual.evento.cerimonial ?? '',
      cidade,
      convidados: formatarNumero(convidados),
      // As restrições do evento (16/10/2026): só quando há alguma.
      ...(restricoes ? { restricoes } : {}),
      ...(bebidas ? { bebidas } : {}),
      linhaData: texto('evento.linhaData', cidade.trim() === '' ? dataPorExtenso(e.hoje) : `${cidade}, ${dataPorExtenso(e.hoje)}`),
    },
    momentos,
    investimento: {
      porPessoa: texto('investimento.porPessoa', formatarDinheiro(invest.porConvidado)),
      total: texto('investimento.total', formatarDinheiro(invest.total)),
      composicao: invest.adicionais.length === 0
        ? ''
        : `Cardápio ${formatarDinheiro(invest.porConvidadoDoCardapio)}${invest.adicionais.map((a) => ` + ${a.adicional.nome} ${formatarDinheiro(a.porConvidado)}`).join('')} por pessoa`,
      // O imposto já está dentro do preço do orçamento.
      encargosPct: 0,
      convidados: texto('investimento.convidados', formatarNumero(convidados)),
      formaPagamento: texto('investimento.formaPagamento'),
      validade: texto('investimento.validade'),
    },
    adicionais: ligada('adicionais') && adicionais.length > 0 ? { abertura: texto('adicionais.abertura'), itens: adicionais } : null,
    sobreNos: {
      texto: texto('sobreNos.texto'),
      condicoes: texto('sobreNos.condicoes').split('\n').map((c) => c.trim()).filter((c) => c !== ''),
    },
    textos: { ...doModelo, ...TEXTOS_DO_REGRA_MAIS, ...(perfil?.textos ?? {}), ...visual.textos },
    fotos: visual.fotos,
    cores: visual.cores,
    desligadas: visual.paginas_desligadas,
  };
}
