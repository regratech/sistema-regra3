// Hora no formato do banco (HH:MM) e a máscara de quem digita.
//
// Mora fora do CampoHora porque a regra de "hora fechada" vale também na
// gravação e na trava do Novo lead: o formulário só guarda a hora quando ela
// fecha, e o aviso do que falta usa o mesmo critério.
/** 'HH:MM:SS' ou 'HH:MM' do banco vira 'HH:MM' da tela. */
export const horaCurta = (v: string | null | undefined): string =>
  (v ?? '').slice(0, 5);

/**
 * O que o usuário digitou vira hora legível, dígito a dígito.
 *
 * Só os números importam: "1930" e "19:30" dão no mesmo. Apagar o minuto tira
 * os dois pontos junto, senão o campo ficava com "19:" e parecia travado.
 */
export function mascaraHora(bruto: string): string {
  const d = bruto.replace(/\D/g, '').slice(0, 4);
  if (d === '') return '';

  // Até dois dígitos o campo fica SEM os dois pontos. Pô-los aqui fazia o
  // apagar não andar: "19:" perdia os dois pontos no backspace, a máscara os
  // devolvia e o campo travava em "19:" para sempre.
  if (d.length <= 2) return d.length === 1 ? d : String(Math.min(Number(d), 23)).padStart(2, '0');

  // Três dígitos começando em 3 ou mais só podem ser H:MM ("930" = 09:30).
  const [h, m] = Number(d[0]) > 2 && d.length === 3
    ? [`0${d[0]}`, d.slice(1)]
    : [String(Math.min(Number(d.slice(0, 2)), 23)).padStart(2, '0'), d.slice(2)];

  return d.length === 3 && m.length === 1
    ? `${h}:${m}`
    : `${h}:${String(Math.min(Number(m.padEnd(2, '0')), 59)).padStart(2, '0')}`;
}

/** Hora completa (5 caracteres) é o que se grava; o resto é digitação pela metade. */
export const horaCompleta = (v: string): boolean => /^([01]\d|2[0-3]):[0-5]\d$/.test(v);

// ── Duração do evento ──────────────────────────────────────────────────────
// A ficha grava só o início e o término (hora de relógio, sem data). A duração
// é a outra forma de chegar ao término: início mais horas dá o término, e
// início mais término dá as horas. Um calcula o outro, nos dois sentidos.
//
// A conta é de relógio, sem Date: 20:00 mais 5 horas dá 01:00, e 01:00 depois
// de 20:00 é o dia seguinte. Nada aqui depende do fuso de quem está na tela.

const MINUTOS_DO_DIA = 24 * 60;

const emMinutos = (hora: string): number => Number(hora.slice(0, 2)) * 60 + Number(hora.slice(3, 5));

/**
 * O que foi digitado na duração, em minutos. Aceita "4", "4,5", "4.5", "4:30",
 * "4h" e "4h30". Digitação pela metade ("4," ou "4:3") e duração fora de um
 * dia (zero, 24 horas ou mais) voltam nulo: o término fica como estava.
 */
export function lerDuracao(texto: string): number | null {
  const t = texto.trim().toLowerCase().replace(/\s+/g, '');
  const relogio = t.match(/^(\d{1,2})(?::(\d{2})|h(\d{2})?)$/);
  const decimal = t.match(/^(\d{1,2})(?:[.,](\d{1,2}))?$/);
  let minutos: number;
  if (relogio) {
    const min = Number(relogio[2] ?? relogio[3] ?? 0);
    if (min > 59) return null;
    minutos = Number(relogio[1]) * 60 + min;
  } else if (decimal) {
    minutos = Math.round(Number(`${decimal[1]}.${decimal[2] ?? '0'}`) * 60);
  } else {
    return null;
  }
  return minutos > 0 && minutos < MINUTOS_DO_DIA ? minutos : null;
}

/** Minutos como a tela mostra a duração: 300 vira "5" e 270 vira "4:30". */
export function formatarDuracao(minutos: number): string {
  const h = Math.floor(minutos / 60);
  const m = minutos % 60;
  return m === 0 ? String(h) : `${h}:${String(m).padStart(2, '0')}`;
}

/** O término: o início mais a duração, dando a volta na meia-noite. */
export function somarDuracao(inicio: string, minutos: number): string {
  const total = (emMinutos(inicio) + minutos) % MINUTOS_DO_DIA;
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

/** A duração entre o início e o término, em minutos. Término igual ao início é nulo. */
export function duracaoEntre(inicio: string, fim: string): number | null {
  const minutos = (emMinutos(fim) - emMinutos(inicio) + MINUTOS_DO_DIA) % MINUTOS_DO_DIA;
  return minutos > 0 ? minutos : null;
}

/** O término cai no dia seguinte (20:00 às 01:00)? */
export const terminaNoDiaSeguinte = (inicio: string, fim: string): boolean =>
  horaCompleta(inicio) && horaCompleta(fim) && emMinutos(fim) < emMinutos(inicio);

export type Horario = { inicio: string; duracao: string; fim: string };

/**
 * Um campo do horário mudou: devolve os três, com o que dá para calcular.
 *
 * - duração: com o início fechado, recalcula o término;
 * - término: com o início fechado, recalcula a duração;
 * - início: mantém a duração e move o término; sem duração, e com o término
 *   já escrito, calcula a duração.
 * Enquanto a conta não fecha (hora ou duração pela metade), o outro campo fica
 * como estava, para não piscar a cada tecla.
 */
export function ajustarHorario(atual: Horario, campo: keyof Horario, valor: string): Horario {
  const h = { ...atual, [campo]: valor };
  if (!horaCompleta(h.inicio)) return h;
  const duracao = lerDuracao(h.duracao);
  if (campo === 'fim' || (campo === 'inicio' && duracao == null)) {
    if (!horaCompleta(h.fim)) return h;
    const entre = duracaoEntre(h.inicio, h.fim);
    return { ...h, duracao: entre == null ? '' : formatarDuracao(entre) };
  }
  return duracao == null ? h : { ...h, fim: somarDuracao(h.inicio, duracao) };
}
