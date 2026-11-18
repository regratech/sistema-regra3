/**
 * Como o cliente prefere receber o pedido (etapa 2): a preferência de horário e quem recebe. Vale para a entrega e para
 * a retirada. O horário é só uma PREFERÊNCIA registrada: nada aqui garante ou confirma horário. Pedidos antigos não têm
 * estes campos e continuam abrindo em todas as telas.
 */

export const PERIODOS_DO_HORARIO = ['manha', 'tarde', 'comercial', 'personalizado'] as const;
export type PeriodoDoHorario = (typeof PERIODOS_DO_HORARIO)[number];

export const NOME_DO_PERIODO: Record<PeriodoDoHorario, string> = {
  manha: 'Manhã',
  tarde: 'Tarde',
  comercial: 'Horário comercial',
  personalizado: 'Informar horário personalizado',
};

/** A preferência de horário guardada no pedido; `de` e `ate` ("13:00") só no horário personalizado. */
export interface HorarioParaReceber {
  periodo: PeriodoDoHorario;
  de?: string;
  ate?: string;
}

/** Outra pessoa que recebe o pedido no lugar do cliente. */
export interface ResponsavelPeloRecebimento {
  nome: string;
  contato: string;
}

/** O que o cliente preenche no passo Entrega (antes de virar os campos do pedido). */
export interface FormularioDoRecebimento {
  periodo: PeriodoDoHorario | '';
  de: string;
  ate: string;
  outraPessoa: boolean;
  nome: string;
  contato: string;
}

export const RECEBIMENTO_VAZIO: FormularioDoRecebimento = { periodo: '', de: '', ate: '', outraPessoa: false, nome: '', contato: '' };

export const MENSAGEM_ESCOLHA_O_HORARIO = 'Escolha o horário para receber o pedido.';
export const MENSAGEM_HORA_INVALIDA = 'Informe o horário no formato 13:00.';
export const MENSAGEM_FIM_ANTES_DO_INICIO = 'O horário final precisa ser depois do inicial.';
export const MENSAGEM_NOME_DE_QUEM_RECEBE = 'Informe o nome de quem vai receber.';
export const MENSAGEM_CONTATO_DE_QUEM_RECEBE = 'Contato com DDD.';

/** Funciona enquanto a pessoa digita: "1300" vira "13:00". */
export function mascararHora(v: string): string {
  const d = v.replace(/\D/g, '').slice(0, 4);
  return d.length <= 2 ? d : `${d.slice(0, 2)}:${d.slice(2)}`;
}

/** "00:00" a "23:59", sempre com dois dígitos de cada lado. */
export function horaValida(h: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(h);
}

const emMinutos = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3));

type ErrosDoHorario = Partial<Record<'periodo' | 'de' | 'ate', string>>;

/** O que falta numa preferência de horário (vazio = está certa). */
export function errosDoHorario(h: { periodo?: unknown; de?: unknown; ate?: unknown }): ErrosDoHorario {
  const erros: ErrosDoHorario = {};
  if (typeof h.periodo !== 'string' || !(PERIODOS_DO_HORARIO as readonly string[]).includes(h.periodo)) return { periodo: MENSAGEM_ESCOLHA_O_HORARIO };
  if (h.periodo !== 'personalizado') return erros;
  const de = typeof h.de === 'string' ? h.de : '';
  const ate = typeof h.ate === 'string' ? h.ate : '';
  if (!horaValida(de)) erros.de = MENSAGEM_HORA_INVALIDA;
  if (!horaValida(ate)) erros.ate = MENSAGEM_HORA_INVALIDA;
  else if (!erros.de && emMinutos(ate) <= emMinutos(de)) erros.ate = MENSAGEM_FIM_ANTES_DO_INICIO;
  return erros;
}

type ErrosDoResponsavel = Partial<Record<'nome' | 'contato', string>>;

/** O que falta nos dados de quem recebe (vazio = está certo). O contato é um telefone com DDD, como o WhatsApp do cliente. */
export function errosDoResponsavel(r: { nome?: unknown; contato?: unknown }): ErrosDoResponsavel {
  const erros: ErrosDoResponsavel = {};
  if (typeof r.nome !== 'string' || !r.nome.trim()) erros.nome = MENSAGEM_NOME_DE_QUEM_RECEBE;
  const digitos = typeof r.contato === 'string' ? r.contato.replace(/\D/g, '').length : 0;
  if (digitos !== 10 && digitos !== 11) erros.contato = MENSAGEM_CONTATO_DE_QUEM_RECEBE;
  return erros;
}

/** Os erros do que o cliente preencheu no passo Entrega; com "outra pessoa vai receber" desligado, nome e contato não contam. */
export function errosDoRecebimento(f: FormularioDoRecebimento): ErrosDoHorario & ErrosDoResponsavel {
  return { ...errosDoHorario(f), ...(f.outraPessoa ? errosDoResponsavel(f) : {}) };
}

/** A preferência de horário como o pedido guarda (sem horas fora do personalizado). Só chame com o formulário sem erros. */
export function horarioDoFormulario(f: FormularioDoRecebimento): HorarioParaReceber | undefined {
  if (!f.periodo) return undefined;
  return f.periodo === 'personalizado' ? { periodo: f.periodo, de: f.de, ate: f.ate } : { periodo: f.periodo };
}

/** Quem recebe, como o pedido guarda; sem "outra pessoa vai receber", o pedido não guarda o campo. */
export function responsavelDoFormulario(f: FormularioDoRecebimento): ResponsavelPeloRecebimento | undefined {
  return f.outraPessoa ? { nome: f.nome.trim(), contato: f.contato } : undefined;
}

/** "Manhã", "Tarde", "Horário Comercial" ou "Das 13:00 Às 15:00". */
export function rotuloDoHorario(h: HorarioParaReceber): string {
  if (h.periodo === 'personalizado') return h.de && h.ate ? `Das ${h.de} às ${h.ate}` : 'Horário personalizado';
  return NOME_DO_PERIODO[h.periodo] ?? '';
}
