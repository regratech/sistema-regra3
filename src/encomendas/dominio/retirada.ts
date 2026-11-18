/**
 * A retirada no local (pedido da dona de 16/10/2026): quem vai retirar (o próprio cliente, ou outra pessoa com nome e
 * telefone) e o dia e o horário da retirada, escolhidos dentro do Horário de Funcionamento para Retirada que a dona
 * configura (por dia da semana: aberto ou fechado, das tantas às tantas, e o intervalo entre os horários).
 *
 * Não há horário de fábrica: enquanto a dona não configurar, a retirada fica "Combinar o Horário com o Buffet" (o pedido
 * não guarda dia nem horário). O dia é escolhido entre os próximos dias abertos (`DIAS_A_FRENTE`); no dia de hoje, só os
 * horários que ainda não passaram. O "agora" é sempre o de São Paulo (o servidor pode estar em outro fuso).
 */

/** Um dia da semana no horário de funcionamento: aberto ou fechado e, aberto, das `inicio` às `fim` ("09:00"). */
export interface DiaDeFuncionamento {
  aberto: boolean;
  inicio: string;
  fim: string;
}

/** O Horário de Funcionamento para Retirada: os 7 dias (0 = domingo … 6 = sábado) e o intervalo entre os horários. */
export interface HorarioDeFuncionamento {
  dias: DiaDeFuncionamento[];
  intervaloMinutos: number;
}

/** O dia e o horário da retirada guardados no pedido ("2026-12-24", "10:30"). */
export interface HorarioDaRetirada {
  data: string;
  hora: string;
}

/** Quem vai retirar o pedido: o próprio cliente (o padrão) ou outra pessoa. */
export interface ResponsavelPelaRetirada {
  nome: string;
  contato: string;
}

export const NOMES_DOS_DIAS = ['Domingo', 'Segunda-Feira', 'Terça-Feira', 'Quarta-Feira', 'Quinta-Feira', 'Sexta-Feira', 'Sábado'] as const;
export const INTERVALOS_DA_RETIRADA = [15, 30, 60] as const;
/** Até quantos dias à frente (contando hoje) o cliente pode escolher o dia da retirada. */
export const DIAS_A_FRENTE = 30;

export const TEXTO_COMBINAR_O_HORARIO = 'Combinar o horário com a loja';
export const MENSAGEM_ESCOLHA_O_DIA = 'Escolha o dia da retirada.';
export const MENSAGEM_ESCOLHA_O_HORARIO_DA_RETIRADA = 'Escolha o horário da retirada.';
export const MENSAGEM_HORARIO_INDISPONIVEL = 'Este horário de retirada não está mais disponível. Escolha outro.';
export const MENSAGEM_NOME_DE_QUEM_RETIRA = 'Informe o nome de quem vai retirar.';
export const MENSAGEM_CONTATO_DE_QUEM_RETIRA = 'Contato com DDD.';

const horaValida = (h: unknown): h is string => typeof h === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(h);
const emMinutos = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3));
const doisDigitos = (n: number) => String(n).padStart(2, '0');
const comoHora = (m: number) => `${doisDigitos(Math.floor(m / 60))}:${doisDigitos(m % 60)}`;

/** Os 7 dias fechados, com o intervalo de 30 minutos: o ponto de partida da tela (nada aberto sem a dona dizer). */
export const HORARIO_VAZIO: HorarioDeFuncionamento = { dias: NOMES_DOS_DIAS.map(() => ({ aberto: false, inicio: '', fim: '' })), intervaloMinutos: 30 };

/** O que está errado no horário de funcionamento (vazio = pode gravar). Mensagens já no padrão das telas. */
export function errosDoHorarioDeFuncionamento(h: unknown): string[] {
  const x = h as Partial<HorarioDeFuncionamento> | null | undefined;
  if (!x || typeof x !== 'object' || !Array.isArray(x.dias) || x.dias.length !== 7) return ['Horário de funcionamento inválido.'];
  const erros: string[] = [];
  if (!(INTERVALOS_DA_RETIRADA as readonly unknown[]).includes(x.intervaloMinutos)) erros.push('Escolha o intervalo entre os horários.');
  x.dias.forEach((d, i) => {
    if (!d || typeof d !== 'object' || typeof d.aberto !== 'boolean') return void erros.push('Horário de funcionamento inválido.');
    if (!d.aberto) return;
    const nome = NOMES_DOS_DIAS[i];
    if (!horaValida(d.inicio) || !horaValida(d.fim)) erros.push(`${nome}: informe o início e o fim no formato 09:00.`);
    else if (emMinutos(d.fim) <= emMinutos(d.inicio)) erros.push(`${nome}: o fim precisa ser depois do início.`);
  });
  return [...new Set(erros)];
}

const DIAS_CURTOS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'] as const;

/**
 * Os dias abertos do horário em linhas curtas, na ordem da semana que começa na segunda (domingo por último, para
 * "Sábado e domingo" ficarem juntos). Dias seguidos com o mesmo horário viram uma linha: "Segunda a sexta: 12:00 às 20:00"
 * (3 ou mais), "Sábado e domingo: ..." (2) ou "Sábado: ..." (1). Dias com o mesmo horário que não são seguidos ficam em linhas separadas.
 */
export function linhasDoHorarioDeRetirada(dias: HorarioDeFuncionamento['dias']): { chave: string; texto: string }[] {
  const ordem = [1, 2, 3, 4, 5, 6, 0];
  const abertos = ordem.filter((i) => dias[i]?.aberto).map((i) => ({ i, pos: ordem.indexOf(i), inicio: dias[i].inicio, fim: dias[i].fim }));
  const grupos: (typeof abertos)[] = [];
  for (const d of abertos) {
    const ultimo = grupos[grupos.length - 1];
    const anterior = ultimo?.[ultimo.length - 1];
    if (anterior && anterior.pos + 1 === d.pos && anterior.inicio === d.inicio && anterior.fim === d.fim) ultimo.push(d);
    else grupos.push([d]);
  }
  return grupos.map((g) => {
    const nomes = g.map((d) => DIAS_CURTOS[d.i]);
    const dia = g.length >= 3 ? `${nomes[0]} a ${nomes[nomes.length - 1].toLowerCase()}` : g.length === 2 ? `${nomes[0]} e ${nomes[1].toLowerCase()}` : nomes[0];
    return { chave: g.map((d) => d.i).join('-'), texto: `${dia}: ${g[0].inicio} às ${g[0].fim}` };
  });
}

/** A dona já configurou um horário que vale (pelo menos um dia aberto, sem erros)? */
export function horarioConfigurado(h: HorarioDeFuncionamento | undefined | null): h is HorarioDeFuncionamento {
  return !!h && errosDoHorarioDeFuncionamento(h).length === 0 && h.dias.some((d) => d.aberto);
}

/** O dia da semana de uma data "AAAA-MM-DD" (0 = domingo), sem depender do fuso. */
function diaDaSemana(data: string): number {
  const [ano, mes, dia] = data.split('-').map(Number);
  return new Date(Date.UTC(ano, mes - 1, dia)).getUTCDay();
}

/** A data "AAAA-MM-DD" somada de `n` dias. */
function maisDias(data: string, n: number): string {
  const [ano, mes, dia] = data.split('-').map(Number);
  const d = new Date(Date.UTC(ano, mes - 1, dia + n));
  return `${d.getUTCFullYear()}-${doisDigitos(d.getUTCMonth() + 1)}-${doisDigitos(d.getUTCDate())}`;
}

/** Os horários de um dia aberto: do início, de intervalo em intervalo, enquanto estiver antes do fim. */
export function horariosDoDia(h: HorarioDeFuncionamento, data: string): string[] {
  const d = h.dias[diaDaSemana(data)];
  if (!d?.aberto || !horaValida(d.inicio) || !horaValida(d.fim) || !(h.intervaloMinutos > 0)) return [];
  const lista: string[] = [];
  for (let m = emMinutos(d.inicio); m < emMinutos(d.fim); m += h.intervaloMinutos) lista.push(comoHora(m));
  return lista;
}

/** O agora em São Paulo: a data ("AAAA-MM-DD") e os minutos desde a meia-noite. */
export function agoraNoBuffet(agora: Date): { data: string; minutos: number } {
  const partes = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(agora)
      .map((p) => [p.type, p.value]),
  );
  return { data: `${partes.year}-${partes.month}-${partes.day}`, minutos: Number(partes.hour) * 60 + Number(partes.minute) };
}

/** Os dias que o cliente pode escolher (de hoje até `DIAS_A_FRENTE`), cada um com os horários livres; dia sem horário fica de fora. */
export function diasParaRetirada(h: HorarioDeFuncionamento, agora: Date): { data: string; horarios: string[] }[] {
  const hoje = agoraNoBuffet(agora);
  const dias: { data: string; horarios: string[] }[] = [];
  for (let n = 0; n < DIAS_A_FRENTE; n++) {
    const data = maisDias(hoje.data, n);
    const horarios = horariosDoDia(h, data).filter((hora) => n > 0 || emMinutos(hora) > hoje.minutos);
    if (horarios.length) dias.push({ data, horarios });
  }
  return dias;
}

/** O horário escolhido está entre os que o cliente pode escolher agora? */
export function horarioDaRetiradaValido(h: HorarioDeFuncionamento, escolhido: unknown, agora: Date): escolhido is HorarioDaRetirada {
  const e = escolhido as Partial<HorarioDaRetirada> | null | undefined;
  if (!e || typeof e.data !== 'string' || typeof e.hora !== 'string') return false;
  return diasParaRetirada(h, agora).some((d) => d.data === e.data && d.horarios.includes(e.hora!));
}

/** "Quinta-Feira, 24/12". */
export function rotuloDoDia(data: string): string {
  const [, mes, dia] = data.split('-');
  return `${NOMES_DOS_DIAS[diaDaSemana(data)]}, ${dia}/${mes}`;
}

/** "Quinta-Feira, 24/12 às 10:30" ou, sem horário guardado, "Combinar o Horário com o Buffet". */
export function rotuloDoHorarioDaRetirada(h: HorarioDaRetirada | undefined): string {
  return h ? `${rotuloDoDia(h.data)} às ${h.hora}` : TEXTO_COMBINAR_O_HORARIO;
}

/** O que falta nos dados de quem retira (vazio = está certo). O contato é um telefone com DDD. */
export function errosDoResponsavelPelaRetirada(r: { nome?: unknown; contato?: unknown } | undefined): Partial<Record<'nome' | 'contato', string>> {
  const erros: Partial<Record<'nome' | 'contato', string>> = {};
  if (typeof r?.nome !== 'string' || !r.nome.trim()) erros.nome = MENSAGEM_NOME_DE_QUEM_RETIRA;
  const digitos = typeof r?.contato === 'string' ? r.contato.replace(/\D/g, '').length : 0;
  if (digitos !== 10 && digitos !== 11) erros.contato = MENSAGEM_CONTATO_DE_QUEM_RETIRA;
  return erros;
}

/** O que o cliente preenche na retirada (passo Entrega do Finalizar). */
export interface FormularioDaRetirada {
  outraPessoa: boolean;
  nome: string;
  contato: string;
  data: string;
  hora: string;
}
export const RETIRADA_VAZIA: FormularioDaRetirada = { outraPessoa: false, nome: '', contato: '', data: '', hora: '' };

/** Os erros do que o cliente preencheu na retirada (vazio = está certo). Sem horário configurado, o horário não é pedido. */
export function errosDoFormularioDaRetirada(f: FormularioDaRetirada, h: HorarioDeFuncionamento | undefined, agora: Date): Partial<Record<'nome' | 'contato' | 'data' | 'hora', string>> {
  const erros: Partial<Record<'nome' | 'contato' | 'data' | 'hora', string>> = f.outraPessoa ? errosDoResponsavelPelaRetirada(f) : {};
  if (!horarioConfigurado(h)) return erros;
  if (!f.data) erros.data = MENSAGEM_ESCOLHA_O_DIA;
  else if (!f.hora) erros.hora = MENSAGEM_ESCOLHA_O_HORARIO_DA_RETIRADA;
  else if (!horarioDaRetiradaValido(h, { data: f.data, hora: f.hora }, agora)) erros.hora = MENSAGEM_HORARIO_INDISPONIVEL;
  return erros;
}

/** Quem retira, como o pedido guarda: a outra pessoa ou, sem ela, o próprio cliente (o nome e o WhatsApp dos dados). */
export function responsavelDaRetiradaDoFormulario(f: FormularioDaRetirada, comprador: { nomeCompleto: string; whatsapp: string }): ResponsavelPelaRetirada {
  return f.outraPessoa ? { nome: f.nome.trim(), contato: f.contato } : { nome: comprador.nomeCompleto.trim(), contato: comprador.whatsapp };
}

/** O dia e o horário como o pedido guarda; sem horário configurado, nada (a retirada é combinada com o buffet). */
export function horarioDaRetiradaDoFormulario(f: FormularioDaRetirada, h: HorarioDeFuncionamento | undefined): HorarioDaRetirada | undefined {
  return horarioConfigurado(h) && f.data && f.hora ? { data: f.data, hora: f.hora } : undefined;
}
