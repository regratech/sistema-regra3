import { conferirFormato, formatoComoTipo } from '../formatos';
import type { Cardapio, FormatoProprio, GrupoTipo, SecaoCardapio, ServicoDoCardapio } from '../modelo';
import { momentoNovo } from '../proposta/momentos';
import { novaSecaoDeGrupo, plural, tituloDoGrupo } from './apoio';
import { ErroComando, type ContextoComando } from './tipos';

/**
 * Serviços do modelo usados no cardápio (fluxo de 30/09/2026: o modelo vem primeiro). Cada serviço escolhido é um
 * título principal do cardápio (um momento da proposta, com o mesmo id) e tem o formato dele: as partes do formato
 * viram as partes do título, com a quantidade de itens de cada uma.
 */

/** O que separa o id do serviço do id da parte do formato, no id do grupo (a mesma parte pode estar em dois serviços). */
const SEPARADOR = '--';

/** Começo dos ids dos grupos de um serviço. */
export const prefixoDoServico = (servicoId: string): string => `${servicoId}${SEPARADOR}`;

/** A parte do cardápio é de um formato de serviço (e não do formato único dos cardápios de antes). */
export const secaoDeServico = (cardapio: Cardapio, secao: SecaoCardapio): boolean => {
  const { origem } = secao;
  return origem.tipo === 'grupo' && cardapio.servicos.some((servico) => origem.grupoId.startsWith(prefixoDoServico(servico.id)));
};

function acharServico(cardapio: Cardapio, servicoId: string): ServicoDoCardapio {
  const servico = cardapio.servicos.find((s) => s.id === servicoId);
  if (!servico) throw new ErroComando('Serviço não encontrado neste cardápio');
  return servico;
}

/**
 * O título (momento gravado) do serviço; criado na hora, se ainda não existe. Cada serviço é uma página do cardápio,
 * sozinho (pedido de 02/10/2026: o passo Estrutura saiu).
 */
function momentoDoServico(cardapio: Cardapio, servico: Pick<ServicoDoCardapio, 'id' | 'nome'>) {
  let momento = cardapio.proposta.momentos.find((m) => m.id === servico.id);
  if (!momento) {
    momento = momentoNovo(servico.id, servico.nome);
    cardapio.proposta.momentos.push(momento);
  }
  momento.paginaPropria = true;
  return momento;
}

/**
 * Usa (ou deixa de usar) um serviço do modelo neste cardápio. `ordem`: os ids dos serviços na ordem do modelo, para
 * os títulos ficarem nela. Deixar de usar tira as partes do serviço do cardápio; o título dele continua guardado, com
 * os textos e as fotos, e volta quando o serviço for usado de novo. Nada disso mexe no modelo.
 */
export function usarServico(
  cardapio: Cardapio,
  comando: { servicoId: string; nome: string; usar: boolean; ordem?: readonly string[]; familia?: string | null },
  avisos: string[],
): void {
  const existente = cardapio.servicos.find((s) => s.id === comando.servicoId);
  if (comando.usar) {
    if (existente) return;
    if (comando.nome.trim() === '') throw new ErroComando('Dê um nome ao serviço');
    const servico: ServicoDoCardapio = { id: comando.servicoId, nome: comando.nome, familia: comando.familia ?? null, formatoId: null, formatoNome: '', grupos: [] };
    cardapio.servicos.push(servico);
    const ordem = comando.ordem ?? [];
    const lugar = (id: string) => (ordem.includes(id) ? ordem.indexOf(id) : ordem.length);
    cardapio.servicos = cardapio.servicos
      .map((s, posicao) => ({ s, posicao }))
      .sort((a, b) => lugar(a.s.id) - lugar(b.s.id) || a.posicao - b.posicao)
      .map(({ s }) => s);
    momentoDoServico(cardapio, servico);
    return;
  }
  if (!existente) return;
  const momento = cardapio.proposta.momentos.find((m) => m.id === existente.id);
  const doServico = new Set(momento?.secoesIds ?? []);
  for (const secao of cardapio.secoes) {
    if (secaoDeServico(cardapio, secao) && secao.origem.tipo === 'grupo' && secao.origem.grupoId.startsWith(prefixoDoServico(existente.id))) doServico.add(secao.id);
  }
  const retirados = cardapio.secoes.filter((secao) => doServico.has(secao.id)).reduce((total, secao) => total + secao.itens.length, 0);
  if (retirados > 0) avisos.push(`${existente.nome}: ${plural(retirados, 'item retirado', 'itens retirados')}`);
  cardapio.secoes = cardapio.secoes.filter((secao) => !doServico.has(secao.id));
  cardapio.servicos = cardapio.servicos.filter((s) => s.id !== existente.id);
  if (momento) momento.secoesIds = [];
}

/** O formato é da família do serviço (pedido de 01/10/2026: cada família de formato só serve aos serviços dela). */
function conferirFamilia(servico: ServicoDoCardapio, familiaDoFormato: string, { indice }: ContextoComando): void {
  if (servico.familia === familiaDoFormato) return;
  const nome = indice.servicos.get(familiaDoFormato)?.nome ?? familiaDoFormato;
  throw new ErroComando(`Este formato é de ${nome} e não serve para ${servico.nome}`);
}

/** Formato da equipe para um serviço: o cardápio guarda a cópia (editar ou excluir o formato depois não muda o cardápio). */
export function escolherFormatoDoServico(cardapio: Cardapio, servicoId: string, formato: FormatoProprio, contexto: ContextoComando, avisos: string[]): void {
  const servico = acharServico(cardapio, servicoId);
  conferirFamilia(servico, formato.servicoId, contexto);
  const problema = conferirFormato(formato, contexto.indice)[0];
  if (problema) throw new ErroComando(problema);
  const grupos = formatoComoTipo(formato).grupos;
  aplicarGrupos(cardapio, servico, { id: formato.id, nome: formato.nome }, grupos, (grupo) => grupo.rotulo, contexto, avisos);
}

/** Formato da Regra 3 (tipo do Módulo 4) para um serviço. */
export function escolherTipoDoServico(cardapio: Cardapio, servicoId: string, tipoId: string, contexto: ContextoComando, avisos: string[]): void {
  const servico = acharServico(cardapio, servicoId);
  const tipo = contexto.indice.tipos.get(tipoId);
  if (!tipo) throw new ErroComando('Formato não encontrado');
  conferirFamilia(servico, tipo.servicoId, contexto);
  aplicarGrupos(cardapio, servico, { id: tipo.id, nome: tipo.nome }, tipo.grupos, (grupo) => tituloDoGrupo(contexto.indice, tipo.servicoId, grupo), contexto, avisos);
}

/**
 * As partes do formato viram as partes do título do serviço: as que continuam (o mesmo formato, de novo) mantêm os
 * itens e o nome; as que saem avisam dos itens retirados. As categorias acrescentadas à mão no título ficam, depois.
 */
function aplicarGrupos(
  cardapio: Cardapio,
  servico: ServicoDoCardapio,
  formato: { id: string; nome: string },
  grupos: readonly GrupoTipo[],
  titulo: (grupo: GrupoTipo) => string,
  { indice, novoId }: ContextoComando,
  avisos: string[],
): void {
  const prefixo = prefixoDoServico(servico.id);
  const comPrefixo = (id: string) => `${prefixo}${id}`;
  const dosGrupos = new Map<string, SecaoCardapio>();
  for (const secao of cardapio.secoes) {
    if (secao.origem.tipo === 'grupo' && secao.origem.grupoId.startsWith(prefixo)) dosGrupos.set(secao.origem.grupoId, secao);
  }
  const novosGrupos: GrupoTipo[] = grupos.map((grupo) => ({
    ...grupo,
    id: comPrefixo(grupo.id),
    ...(grupo.derivadoDe ? { derivadoDe: comPrefixo(grupo.derivadoDe) } : {}),
  }));
  const novas = grupos.map(
    (grupo, posicao) => dosGrupos.get(comPrefixo(grupo.id)) ?? novaSecaoDeGrupo(indice, '', novosGrupos[posicao], novoId(), titulo(grupo)),
  );
  for (const secao of dosGrupos.values()) {
    if (secao.itens.length > 0 && !novas.includes(secao)) {
      avisos.push(`${secao.titulo} não faz parte do ${formato.nome}: ${plural(secao.itens.length, 'item retirado', 'itens retirados')}`);
    }
  }

  const momento = momentoDoServico(cardapio, servico);
  const antigas = new Set([...dosGrupos.values()].map((secao) => secao.id));
  // Onde as partes entram: no lugar das de antes; sem elas, depois das partes dos serviços que vêm antes deste
  // (ou antes das partes dos que vêm depois); sem nada disso, antes das partes de fora dos serviços
  let lugar = cardapio.secoes.findIndex((secao) => antigas.has(secao.id));
  if (lugar < 0) {
    const antes = new Set<string>();
    const depois = new Set<string>();
    let passou = false;
    for (const outro of cardapio.servicos) {
      if (outro.id === servico.id) {
        passou = true;
        continue;
      }
      for (const id of cardapio.proposta.momentos.find((m) => m.id === outro.id)?.secoesIds ?? []) (passou ? depois : antes).add(id);
    }
    lugar = cardapio.secoes.reduce((achada, secao, posicao) => (antes.has(secao.id) ? posicao + 1 : achada), -1);
    if (lugar < 0) lugar = cardapio.secoes.findIndex((secao) => depois.has(secao.id));
    // Os serviços vêm antes das partes do formato único dos cardápios de antes (e das partes soltas)
    if (lugar < 0) lugar = cardapio.secoes.findIndex((secao) => !antes.has(secao.id) && !depois.has(secao.id) && !momento.secoesIds.includes(secao.id));
    if (lugar < 0) lugar = cardapio.secoes.length;
  }
  const antesDoLugar = cardapio.secoes.slice(0, lugar).filter((secao) => !antigas.has(secao.id));
  const depoisDoLugar = cardapio.secoes.slice(lugar).filter((secao) => !antigas.has(secao.id));
  cardapio.secoes = [...antesDoLugar, ...novas, ...depoisDoLugar];
  momento.secoesIds = [...novas.map((secao) => secao.id), ...momento.secoesIds.filter((id) => !antigas.has(id) && !novas.some((nova) => nova.id === id))];

  servico.formatoId = formato.id;
  servico.formatoNome = formato.nome;
  servico.grupos = novosGrupos;
}
