// O período da grade da agenda comercial, no jeito do calendário do Teams
// (pedido do dono, 14/10/2026): Dia, Semana de trabalho (segunda a sexta),
// Semana (segunda a domingo) e Mês. Tudo puro, em datas AAAA-MM-DD de
// Brasília; a tela está em src/components/crm/BarraDaAgenda.tsx.
import {
  nomeDoMes, partesDeBrasilia, primeiroDoMes, segundaDaSemana, somarDias, somarMeses, type ItemDaAgenda,
} from '@/lib/agenda';

/** O compromisso curto (follow up de 15 min) ainda precisa caber o texto na grade. */
const MINUTOS_MINIMOS = 30;

export type ModoDaAgenda = 'dia' | 'semana_trabalho' | 'semana' | 'mes';

export const MODOS_DA_AGENDA: { value: ModoDaAgenda; label: string }[] = [
  { value: 'dia', label: 'Dia' },
  { value: 'semana_trabalho', label: 'Semana de trabalho' },
  { value: 'semana', label: 'Semana' },
  { value: 'mes', label: 'Mês' },
];

/** As colunas da grade no modo: o dia, segunda a sexta, ou segunda a domingo. */
export function diasDoModo(modo: Exclude<ModoDaAgenda, 'mes'>, referencia: string): string[] {
  if (modo === 'dia') return [referencia];
  const segunda = segundaDaSemana(referencia);
  return Array.from({ length: modo === 'semana_trabalho' ? 5 : 7 }, (_, i) => somarDias(segunda, i));
}

/** Um passo para a frente (1) ou para trás (-1): um dia, uma semana ou um mês. */
export function andarNoModo(modo: ModoDaAgenda, referencia: string, passo: 1 | -1): string {
  if (modo === 'dia') return somarDias(referencia, passo);
  if (modo === 'mes') return somarMeses(primeiroDoMes(referencia), passo);
  return somarDias(segundaDaSemana(referencia), 7 * passo);
}

/**
 * O nome do período na barra, como no Teams: "Outubro 2026". A semana que
 * atravessa a virada do mês leva os dois ("Setembro e outubro 2026"), e a da
 * virada do ano, os dois anos.
 */
export function rotuloDoPeriodo(modo: ModoDaAgenda, referencia: string): string {
  if (modo === 'dia' || modo === 'mes') return nomeDoMes(referencia);
  const dias = diasDoModo(modo, referencia);
  const primeiro = dias[0];
  const ultimo = dias[dias.length - 1];
  if (primeiro.slice(0, 7) === ultimo.slice(0, 7)) return nomeDoMes(primeiro);
  if (primeiro.slice(0, 4) === ultimo.slice(0, 4)) {
    const [mes1] = nomeDoMes(primeiro).split(' ');
    const [mes2, ano] = nomeDoMes(ultimo).split(' ');
    return `${mes1} e ${mes2.toLocaleLowerCase('pt-BR')} ${ano}`;
  }
  return `${nomeDoMes(primeiro)} e ${nomeDoMes(ultimo).toLocaleLowerCase('pt-BR')}`;
}

/** O nome do dia no modo Dia: "Terça, 14 de outubro". */
export function rotuloDoDiaInteiro(data: string): string {
  const semana = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
  const d = new Date(`${data}T12:00:00Z`);
  const [mes] = nomeDoMes(data).split(' ');
  return `${semana[d.getUTCDay()]}, ${Number(data.slice(8, 10))} de ${mes.toLocaleLowerCase('pt-BR')}`;
}

// ── A grade de horários ─────────────────────────────────────────────────

/** "14:30" vira 870. */
export const minutosDaHora = (hora: string) => Number(hora.slice(0, 2)) * 60 + Number(hora.slice(3, 5));

/** 870 vira "14:30". */
export const horaDosMinutos = (min: number) =>
  `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

/** A chave do item no dia: o compromisso solto ou a degustação inteira. */
export const chaveDoItem = (i: ItemDaAgenda) => (i.tipo === 'compromisso' ? i.compromisso.id : `deg-${i.degustacao.id}`);

const fimDoItem = (i: ItemDaAgenda) => (i.tipo === 'compromisso' ? i.compromisso.fim : i.degustacao.fim);

/** Um item já posto na grade: onde começa, quanto dura e em qual raia. */
export interface Posicionado {
  item: ItemDaAgenda;
  inicio: number;
  fim: number;
  raia: number;
  raias: number;
}

/**
 * Onde cada item do dia fica na grade. O início é a hora de Brasília; o fim é
 * a hora do fim, ou meia-noite quando passa para o dia seguinte. Quem se cruza
 * no horário divide a largura: cada um ganha uma raia, e todos do mesmo grupo
 * de cruzamentos usam o mesmo número de raias, para as larguras baterem.
 */
export function posicionarDoDia(itens: ItemDaAgenda[], data: string): Posicionado[] {
  const lista = itens
    .map((item) => {
      const inicio = minutosDaHora(partesDeBrasilia(item.inicio).hora);
      const fimPartes = partesDeBrasilia(fimDoItem(item) ?? item.inicio);
      const fimBruto = fimPartes.data === data ? minutosDaHora(fimPartes.hora) : 24 * 60;
      const fim = Math.min(24 * 60, Math.max(fimBruto, inicio + MINUTOS_MINIMOS));
      return { item, inicio, fim, raia: 0, raias: 1 };
    })
    .sort((a, b) => a.inicio - b.inicio || b.fim - a.fim);

  let grupo: Posicionado[] = [];
  let fimDoGrupo = -1;
  const fecharGrupo = () => {
    const raias = grupo.reduce((m, p) => Math.max(m, p.raia + 1), 1);
    grupo.forEach((p) => { p.raias = raias; });
    grupo = [];
  };
  for (const p of lista) {
    if (p.inicio >= fimDoGrupo && grupo.length) fecharGrupo();
    // A primeira raia livre: a de alguém do grupo que já terminou.
    const ocupadas = new Set(grupo.filter((g) => g.fim > p.inicio).map((g) => g.raia));
    let raia = 0;
    while (ocupadas.has(raia)) raia += 1;
    p.raia = raia;
    grupo.push(p);
    fimDoGrupo = Math.max(fimDoGrupo, p.fim);
  }
  if (grupo.length) fecharGrupo();
  return lista;
}

