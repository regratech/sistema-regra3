// Os dados de O evento como os modelos escrevem (16/10/2026, pedido da dona:
// "melhora esses textos do PDF e, se estiver vazio, não tem por que aparecer").
// Todo modelo usa estes rótulos e só mostra a linha que tem valor.
import type { DadosProposta, EventoNaProposta } from '@/proposta/nucleo/dados';

/** "das 19:30 às 23:00"; só o começo ou só o fim quando falta o outro; vazio sem nenhum. */
export function faixaDeHorario(e: Pick<EventoNaProposta, 'horario' | 'horarioFim'>): string {
  const inicio = (e.horario ?? '').trim();
  const fim = (e.horarioFim ?? '').trim();
  if (inicio && fim) return `das ${inicio} às ${fim}`;
  if (inicio) return `a partir das ${inicio}`;
  return fim ? `até as ${fim}` : '';
}

/** "26 de janeiro de 2027, das 19:30 às 23:00" (para o modelo que não tem a linha do horário). */
export function dataComHorario(e: EventoNaProposta): string {
  return [e.data.trim(), faixaDeHorario(e)].filter(Boolean).join(', ');
}

/** O horário numa linha própria: "19:30 às 23:00". */
export function horarioDoEvento(e: Pick<EventoNaProposta, 'horario' | 'horarioFim'>): string {
  const inicio = (e.horario ?? '').trim();
  const fim = (e.horarioFim ?? '').trim();
  if (inicio && fim) return `${inicio} às ${fim}`;
  if (inicio) return `a partir das ${inicio}`;
  return fim ? `até as ${fim}` : '';
}

/** O local; sem ele, a cidade do evento. */
export const localDoEvento = (e: EventoNaProposta): string => e.local.trim() || e.cidade.trim();

/** Uma linha de O evento: o rótulo, o valor e o campo do editor. */
export type LinhaDoEvento = [rotulo: string, valor: (dados: DadosProposta) => string, campo: string];

/** Os rótulos de O evento, os mesmos em todos os modelos. */
export const LINHAS_DO_EVENTO = {
  cliente: ['Cliente:', (d) => d.evento.cliente, 'evento.cliente'],
  telefone: ['Telefone:', (d) => d.evento.telefone, 'evento.telefone'],
  email: ['E-mail:', (d) => d.evento.email, 'evento.email'],
  tipoEvento: ['Tipo de evento:', (d) => d.evento.tipoEvento, 'evento.tipoEvento'],
  data: ['Data:', (d) => d.evento.data, 'evento.data'],
  dataComHorario: ['Data:', (d) => dataComHorario(d.evento), 'evento.data'],
  horario: ['Horário:', (d) => horarioDoEvento(d.evento), 'evento.horario'],
  convidados: ['Convidados:', (d) => d.evento.convidados, 'evento.convidados'],
  local: ['Local:', (d) => localDoEvento(d.evento), 'evento.local'],
  tipoRecepcao: ['Tipo de recepção:', (d) => d.evento.tipoRecepcao, 'evento.tipoRecepcao'],
  cerimonial: ['Cerimonial:', (d) => d.evento.cerimonial, 'evento.cerimonial'],
} satisfies Record<string, LinhaDoEvento>;

/** Só as linhas que têm valor, já com o texto pronto ("Data: 26 de janeiro de 2027"). */
export function linhasComValor(dados: DadosProposta, linhas: readonly LinhaDoEvento[]): { texto: string; campo: string }[] {
  return linhas
    .map(([rotulo, valor, campo]) => ({ valor: valor(dados).trim(), rotulo, campo }))
    .filter((l) => l.valor !== '')
    .map((l) => ({ texto: `${l.rotulo} ${l.valor}`, campo: l.campo }));
}
