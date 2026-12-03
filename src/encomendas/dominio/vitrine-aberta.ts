/**
 * A vitrine aberta ou fechada (pedido da dona de 06/11/2026), por buffet, em Configurações: a chave manual (ligada ou
 * desligada a qualquer hora) e o horário automático (por dia da semana, aberta ou fechada e das tantas às tantas; a dona
 * liga ou desliga o automático). A vitrine está aberta com a chave ligada E (o automático desligado OU agora dentro de um
 * horário aberto). Fechada, a loja continua mostrando os produtos, com uma faixa no alto, e não deixa pôr na sacola nem
 * fechar a encomenda; o servidor recusa pedido novo. O horário é sempre o de São Paulo. De fábrica (os buffets que já
 * existem): ligada e sem o automático, nada muda até a dona configurar.
 */
import { agoraNoBuffet, HORARIO_VAZIO, NOMES_DOS_DIAS, type DiaDeFuncionamento } from './retirada';

export interface VitrineAberta {
  /** A chave manual: desligada, a vitrine fica fechada a qualquer hora. */
  ligada: boolean;
  /** O horário automático ligado: a vitrine abre e fecha sozinha pelos `dias`. */
  automatico: boolean;
  /** Os 7 dias (0 = domingo … 6 = sábado), como no horário de retirada. */
  dias: DiaDeFuncionamento[];
}

export const VITRINE_ABERTA_PADRAO: VitrineAberta = { ligada: true, automatico: false, dias: HORARIO_VAZIO.dias };

/** A ordem dos dias na tela: a semana começa na segunda (o domingo por último). */
export const ORDEM_DOS_DIAS_DA_SEMANA = [1, 2, 3, 4, 5, 6, 0] as const;

export const MENSAGEM_VITRINE_FECHADA = 'Vitrine fechada no momento.';

/** O dia da próxima abertura no texto da faixa: "hoje", "amanhã" ou o nome do dia ("segunda-feira"). */
const DIAS_NO_TEXTO = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'] as const;

const horaValida = (h: unknown): h is string => typeof h === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(h);
const emMinutos = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3));

/** O guardado (ou nada, ou algo estranho) como a vitrine usa: sem nada, a de fábrica (ligada, sem o automático). */
export function vitrineAbertaDe(guardado: unknown): VitrineAberta {
  const g = (guardado && typeof guardado === 'object' ? guardado : {}) as Partial<Record<keyof VitrineAberta, unknown>>;
  const dias = Array.isArray(g.dias) && g.dias.length === 7 ? (g.dias as unknown[]) : VITRINE_ABERTA_PADRAO.dias;
  return {
    ligada: g.ligada !== false,
    automatico: g.automatico === true,
    dias: dias.map((d) => {
      const x = (d && typeof d === 'object' ? d : {}) as Partial<DiaDeFuncionamento>;
      return { aberto: x.aberto === true, inicio: typeof x.inicio === 'string' ? x.inicio : '', fim: typeof x.fim === 'string' ? x.fim : '' };
    }),
  };
}

/** O que está errado para gravar (vazio = pode gravar): os campos conhecidos e os horários dos dias abertos. */
export function errosDaVitrineAberta(v: unknown): string[] {
  if (v === undefined) return [];
  const x = v as Partial<Record<string, unknown>> | null;
  if (!x || typeof x !== 'object' || Array.isArray(x)) return ['Vitrine aberta inválida.'];
  if (Object.keys(x).some((k) => k !== 'ligada' && k !== 'automatico' && k !== 'dias')) return ['Vitrine aberta inválida.'];
  if (typeof x.ligada !== 'boolean' || typeof x.automatico !== 'boolean') return ['Vitrine aberta inválida.'];
  if (!Array.isArray(x.dias) || x.dias.length !== 7) return ['Vitrine aberta inválida.'];
  // quem define o horário é o dono do buffet, sem limitações (06/11/2026): só o formato das horas dos dias abertos
  const erros: string[] = [];
  (x.dias as unknown[]).forEach((d, i) => {
    const dia = d as Partial<DiaDeFuncionamento> | null;
    if (!dia || typeof dia !== 'object' || typeof dia.aberto !== 'boolean') return void erros.push('Vitrine aberta inválida.');
    if (dia.aberto && (!horaValida(dia.inicio) || !horaValida(dia.fim))) erros.push(`${NOMES_DOS_DIAS[i]}: informe o início e o fim no formato 09:00.`);
  });
  return [...new Set(erros)];
}

/** O dia da semana de uma data "AAAA-MM-DD" (0 = domingo), sem depender do fuso. */
function diaDaSemana(data: string): number {
  const [ano, mes, dia] = data.split('-').map(Number);
  return new Date(Date.UTC(ano, mes - 1, dia)).getUTCDay();
}

const MINUTOS_DO_DIA = 24 * 60;
const MINUTOS_DA_SEMANA = 7 * MINUTOS_DO_DIA;

/**
 * O horário aberto de um dia, em minutos desde o início da semana (domingo 00:00): o fim depois do início, no mesmo
 * dia; o fim antes do início (ou 00:00), até essa hora do dia seguinte (a madrugada); o início igual ao fim, o dia
 * inteiro (das 00:00 às 24:00). Dia fechado ou hora fora do formato: nada.
 */
function janelaDoDia(d: DiaDeFuncionamento | undefined, dia: number): { inicio: number; duracao: number; hora: string } | undefined {
  if (!d?.aberto || !horaValida(d.inicio) || !horaValida(d.fim)) return undefined;
  const ini = emMinutos(d.inicio);
  const fim = emMinutos(d.fim);
  if (ini === fim) return { inicio: dia * MINUTOS_DO_DIA, duracao: MINUTOS_DO_DIA, hora: '00:00' };
  return { inicio: dia * MINUTOS_DO_DIA + ini, duracao: fim > ini ? fim - ini : fim + MINUTOS_DO_DIA - ini, hora: d.inicio };
}

/**
 * A vitrine agora (em São Paulo): aberta ou fechada e, fechada pelo horário, a próxima abertura (`emDias`: 0 = hoje,
 * 1 = amanhã; `diaDaSemana`: 0 = domingo). Com a chave desligada ou sem nenhum dia aberto, não há próxima abertura.
 */
export function situacaoDaVitrine(guardado: unknown, agora: Date): { aberta: boolean; proxima?: { emDias: number; diaDaSemana: number; hora: string } } {
  const v = vitrineAbertaDe(guardado);
  if (!v.ligada) return { aberta: false };
  if (!v.automatico) return { aberta: true };
  const { data, minutos } = agoraNoBuffet(agora);
  const hoje = diaDaSemana(data);
  const agoraNaSemana = hoje * MINUTOS_DO_DIA + minutos;
  const janelas = v.dias.map((d, dia) => ({ dia, janela: janelaDoDia(d, dia) })).filter((j) => j.janela);
  // aberta: agora dentro de alguma janela (a da madrugada vem do dia anterior; a do sábado passa para o domingo)
  const desde = (inicio: number) => (((agoraNaSemana - inicio) % MINUTOS_DA_SEMANA) + MINUTOS_DA_SEMANA) % MINUTOS_DA_SEMANA;
  if (janelas.some((j) => desde(j.janela!.inicio) < j.janela!.duracao)) return { aberta: true };
  // a próxima abertura: a janela que começa mais cedo daqui para a frente
  let proxima: { espera: number; dia: number; hora: string } | undefined;
  for (const j of janelas) {
    const espera = (MINUTOS_DA_SEMANA - desde(j.janela!.inicio)) % MINUTOS_DA_SEMANA || MINUTOS_DA_SEMANA;
    if (!proxima || espera < proxima.espera) proxima = { espera, dia: j.dia, hora: j.janela!.hora };
  }
  if (!proxima) return { aberta: false };
  return { aberta: false, proxima: { emDias: Math.floor((minutos + proxima.espera) / MINUTOS_DO_DIA), diaDaSemana: proxima.dia, hora: proxima.hora } };
}

/** O texto da faixa da vitrine fechada: "Vitrine fechada no momento. Abrimos amanhã às 09:00." ou só a primeira frase. */
export function textoDaVitrineFechada(proxima: { emDias: number; diaDaSemana: number; hora: string } | undefined): string {
  if (!proxima) return MENSAGEM_VITRINE_FECHADA;
  const dia = proxima.emDias === 0 ? 'hoje' : proxima.emDias === 1 ? 'amanhã' : DIAS_NO_TEXTO[proxima.diaDaSemana];
  return `${MENSAGEM_VITRINE_FECHADA} Abrimos ${dia} às ${proxima.hora}.`; // padrão-dos-textos: manter (começo da segunda frase)
}
