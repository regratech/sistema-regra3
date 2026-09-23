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
