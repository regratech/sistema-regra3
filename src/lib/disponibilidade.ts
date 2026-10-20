// Disponibilidade da agenda de cada pessoa da equipe (public.crm_disponibilidade).
//
// Pedido da dona, 19/10/2026: "coloca uma opção de ligar agenda, porque vamos
// pedir para o agente verificar a agenda dos nossos funcionários que estão
// disponíveis; ele vai olhar a agenda e sugerir uma data e horário baseado no
// tempo livre" e "horários que ele não tem disponível deixa trancado em um
// cinza, igual ao Teams".
//
// Cada pessoa (public.usuario, o mesmo id de responsavel_usuario_id) tem:
//   - agenda_ligada: o agente pode sugerir horário com ela;
//   - horarios: os períodos livres para reunião por dia da semana (vários no
//     mesmo dia: 09:00 a 12:00 e 14:00 a 18:00), dia 0 = domingo;
//   - a duração da reunião e a folga entre uma e outra.
//
// A tabela nasce na migração 20261019140000. Até ela existir as leituras
// devolvem "sem disponibilidade" (lista vazia ou nulo) em vez de quebrar a
// tela: a agenda continua como sempre, toda aberta.
//
// Horas sempre em Brasília: o banco monta os horários livres no fuso de São
// Paulo, e a grade lê as horas com partesDeBrasilia.
import { db, supabase } from '@/integrations/supabase/client';
import { partesDeBrasilia } from '@/lib/agenda';

/** Um período livre num dia da semana. `fim` pode ser "24:00" (até a meia-noite). */
export interface PeriodoLivre {
  /** 0 = domingo … 6 = sábado. */
  dia: number;
  /** "HH:MM". */
  inicio: string;
  /** "HH:MM" ou "24:00". */
  fim: string;
}

export interface Disponibilidade {
  usuario_id: string;
  empresa_id: string;
  agenda_ligada: boolean;
  horarios: PeriodoLivre[];
  duracao_min: number;
  intervalo_min: number;
  atualizado_em?: string | null;
}

export type DadosDaDisponibilidade = Pick<Disponibilidade, 'agenda_ligada' | 'horarios' | 'duracao_min' | 'intervalo_min'>;

/** Um horário livre devolvido por crm_horarios_livres (instantes em ISO). */
export interface HorarioLivre {
  usuario_id: string;
  nome: string;
  inicio: string;
  fim: string;
}

export const DURACAO_PADRAO = 60;
export const INTERVALO_PADRAO = 0;

export const NOMES_DOS_DIAS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];

/** A ordem dos dias no editor: como no Teams e no Google, começa no domingo. */
export const ORDEM_DOS_DIAS = [0, 1, 2, 3, 4, 5, 6];

// ── Regras puras ───────────────────────────────────────────────────────────

const HORA_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

/** "09:30" vira 570; "24:00" vira 1440; o que não é hora vira NaN. */
export function minutosDe(hora: string): number {
  if (hora === '24:00') return 24 * 60;
  if (!HORA_RE.test(hora)) return Number.NaN;
  return Number(hora.slice(0, 2)) * 60 + Number(hora.slice(3, 5));
}

const ehInicioValido = (h: string) => HORA_RE.test(h);
const ehFimValido = (h: string) => h === '24:00' || HORA_RE.test(h);

/** Por que um período não serve: "incompleto", "fim antes do início" ou "sobreposto". */
export type ProblemaDoPeriodo = 'incompleto' | 'fim_antes' | 'sobreposto';

/**
 * Confere os períodos e devolve o problema de cada um, pela posição na lista.
 * Período sem problema não entra no mapa. As regras são as do banco (gatilho
 * crm_disponibilidade_conferir) mais uma: no mesmo dia, um período não pode
 * entrar no outro. Encostar pode (09:00 a 12:00 e 12:00 a 18:00).
 */
export function problemasDosPeriodos(horarios: PeriodoLivre[]): Map<number, ProblemaDoPeriodo> {
  const problemas = new Map<number, ProblemaDoPeriodo>();
  horarios.forEach((p, i) => {
    if (!Number.isInteger(p.dia) || p.dia < 0 || p.dia > 6 || !ehInicioValido(p.inicio) || !ehFimValido(p.fim)) {
      problemas.set(i, 'incompleto');
    } else if (minutosDe(p.inicio) >= minutosDe(p.fim)) {
      problemas.set(i, 'fim_antes');
    }
  });
  horarios.forEach((a, i) => {
    if (problemas.has(i)) return;
    horarios.forEach((b, j) => {
      if (i === j || a.dia !== b.dia || problemas.get(j) === 'incompleto' || problemas.get(j) === 'fim_antes') return;
      if (minutosDe(a.inicio) < minutosDe(b.fim) && minutosDe(b.inicio) < minutosDe(a.fim)) {
        problemas.set(i, 'sobreposto');
      }
    });
  });
  return problemas;
}

/** Os períodos estão todos certos? */
export const periodosValidos = (horarios: PeriodoLivre[]) => problemasDosPeriodos(horarios).size === 0;

/** Os períodos abertos de um dia, em minutos, em ordem e já juntos quando encostam. */
function abertosDoDia(horarios: PeriodoLivre[], dia: number): Array<{ inicio: number; fim: number }> {
  const doDia = horarios
    .filter((p) => p.dia === dia)
    .map((p) => ({ inicio: minutosDe(p.inicio), fim: minutosDe(p.fim) }))
    .filter((p) => Number.isFinite(p.inicio) && Number.isFinite(p.fim) && p.inicio < p.fim)
    .sort((a, b) => a.inicio - b.inicio);
  const juntos: Array<{ inicio: number; fim: number }> = [];
  for (const p of doDia) {
    const ultimo = juntos[juntos.length - 1];
    if (ultimo && p.inicio <= ultimo.fim) ultimo.fim = Math.max(ultimo.fim, p.fim);
    else juntos.push({ ...p });
  }
  return juntos;
}

/**
 * As faixas FECHADAS de um dia da semana, em minutos desde a meia-noite, para
 * a grade pintar de cinza. Quem não salvou horário nenhum não tem nada fechado
 * (a agenda fica toda aberta, como antes); quem salvou e deixou o dia sem
 * período tem o dia inteiro fechado.
 */
export function faixasFechadasDoDia(horarios: PeriodoLivre[], dia: number): Array<{ inicio: number; fim: number }> {
  if (!horarios.length) return [];
  const fechadas: Array<{ inicio: number; fim: number }> = [];
  let cursor = 0;
  for (const p of abertosDoDia(horarios, dia)) {
    if (p.inicio > cursor) fechadas.push({ inicio: cursor, fim: p.inicio });
    cursor = Math.max(cursor, p.fim);
  }
  if (cursor < 24 * 60) fechadas.push({ inicio: cursor, fim: 24 * 60 });
  return fechadas;
}

/**
 * A pessoa está livre neste instante (e até `fim`, quando vem)? Pelo horário
 * de Brasília. Sem horário salvo, tudo está livre, como na grade.
 */
export function estaDisponivel(horarios: PeriodoLivre[], dataHora: string | Date, fim?: string | Date): boolean {
  if (!horarios.length) return true;
  const comeco = partesDeBrasilia(dataHora);
  const minuto = minutosDe(comeco.hora);
  let ate = minuto;
  if (fim) {
    const final = partesDeBrasilia(fim);
    // Termina em outro dia: só vale se for exatamente à meia-noite seguinte.
    ate = final.data === comeco.data ? minutosDe(final.hora) : final.hora === '00:00' ? 24 * 60 : Number.NaN;
    if (!Number.isFinite(ate)) return false;
  }
  return abertosDoDia(horarios, comeco.diaSemana).some((p) => p.inicio <= minuto && (fim ? ate <= p.fim : minuto < p.fim));
}

/** O ponto de partida mais comum: segunda a sexta, das 9h às 18h. */
export function presetComercial(): PeriodoLivre[] {
  return [1, 2, 3, 4, 5].map((dia) => ({ dia, inicio: '09:00', fim: '18:00' }));
}

/** Os períodos de um dia repetidos em todos os outros dias que já estão ligados, ou em todos os dias. */
export function copiarParaTodosOsDias(horarios: PeriodoLivre[], dia: number, dias: number[] = ORDEM_DOS_DIAS): PeriodoLivre[] {
  const modelo = horarios.filter((p) => p.dia === dia);
  return dias.flatMap((d) => modelo.map((p) => ({ ...p, dia: d })));
}

/** A linha que o banco devolve, com os horários conferidos (o jsonb pode vir torto de outra origem). */
function normalizar(linha: Record<string, unknown>): Disponibilidade {
  const horarios = Array.isArray(linha.horarios) ? (linha.horarios as PeriodoLivre[]) : [];
  return {
    usuario_id: String(linha.usuario_id),
    empresa_id: String(linha.empresa_id ?? ''),
    agenda_ligada: !!linha.agenda_ligada,
    horarios: horarios
      .filter((p) => p && typeof p === 'object')
      .map((p) => ({ dia: Number(p.dia), inicio: String(p.inicio ?? ''), fim: String(p.fim ?? '') })),
    duracao_min: Number(linha.duracao_min) || DURACAO_PADRAO,
    intervalo_min: Number(linha.intervalo_min) || 0,
    atualizado_em: (linha.atualizado_em as string | null | undefined) ?? null,
  };
}

// ── Banco ─────────────────────────────────────────────────────────────────

/**
 * A disponibilidade de toda a equipe do buffet. Erro (a tabela ainda não
 * existe, sem acesso) vira lista vazia: ninguém tem horário definido.
 */
export async function listarDisponibilidades(empresaId: string): Promise<Disponibilidade[]> {
  try {
    const { data, error } = await db().from('crm_disponibilidade').select('*').eq('empresa_id', empresaId);
    if (error || !Array.isArray(data)) return [];
    return (data as Record<string, unknown>[]).map(normalizar);
  } catch {
    return [];
  }
}

/** A disponibilidade de uma pessoa, ou nulo (nada salvo, ou a tabela ainda não existe). */
export async function obterDisponibilidade(usuarioId: string): Promise<Disponibilidade | null> {
  try {
    const { data, error } = await db().from('crm_disponibilidade').select('*').eq('usuario_id', usuarioId).maybeSingle();
    if (error || !data) return null;
    return normalizar(data as Record<string, unknown>);
  } catch {
    return null;
  }
}

/**
 * Grava a disponibilidade da pessoa (cria ou troca a linha dela). O buffet
 * que vai junto não importa: o gatilho do banco põe sempre o da pessoa. Sem
 * ele, vai o que está no cadastro dela, porque a coluna não aceita vazio.
 */
export async function salvarDisponibilidade(
  usuarioId: string, dados: DadosDaDisponibilidade, empresaId?: string | null,
): Promise<Disponibilidade> {
  if (!periodosValidos(dados.horarios)) throw new Error('Confira os horários com borda vermelha');
  let empresa = empresaId ?? null;
  if (!empresa) {
    const { data } = await db().from('usuario').select('empresa_id').eq('id', usuarioId).maybeSingle();
    empresa = (data as { empresa_id?: string } | null)?.empresa_id ?? null;
  }
  if (!empresa) throw new Error('Pessoa da equipe não encontrada');
  const linha = {
    usuario_id: usuarioId,
    empresa_id: empresa,
    agenda_ligada: dados.agenda_ligada,
    horarios: dados.horarios.map((p) => ({ dia: p.dia, inicio: p.inicio, fim: p.fim })),
    duracao_min: dados.duracao_min,
    intervalo_min: dados.intervalo_min,
  };
  const { data, error } = await db()
    .from('crm_disponibilidade')
    .upsert(linha, { onConflict: 'usuario_id' })
    .select('*')
    .single();
  if (error) throw error;
  return normalizar((data ?? linha) as Record<string, unknown>);
}

/**
 * Os horários livres de quem ligou a agenda, do dia `de` ao dia `ate`
 * (AAAA-MM-DD, no máximo 62 dias), já sem o que está marcado. Erro vira lista
 * vazia: sem a função no banco, não há sugestão.
 */
export async function horariosLivres({
  empresaId, de, ate, duracaoMin, usuarios,
}: {
  empresaId: string;
  de: string;
  ate: string;
  duracaoMin?: number | null;
  usuarios?: string[] | null;
}): Promise<HorarioLivre[]> {
  try {
    const { data, error } = await db().rpc('crm_horarios_livres', {
      p_empresa: empresaId,
      p_de: de,
      p_ate: ate,
      p_duracao_min: duracaoMin ?? null,
      p_usuarios: usuarios?.length ? usuarios : null,
    });
    if (error || !Array.isArray(data)) return [];
    return data as HorarioLivre[];
  } catch {
    return [];
  }
}

/** A pessoa do CRM (public.usuario) ligada a um membro da equipe do calendário. */
export interface PessoaDoCrm { id: string; nome: string; empresa_id: string }

/**
 * Da ficha de Minha equipe (calendario.members) para a pessoa do CRM: a ponte
 * é `public.usuario.member_id`, a mesma que o cargo usa em Próximas ações.
 */
export async function pessoaDoMembro(memberId: string): Promise<PessoaDoCrm | null> {
  try {
    const { data, error } = await db()
      .from('usuario').select('id, nome, empresa_id').eq('member_id', memberId).maybeSingle();
    if (error || !data) return null;
    return data as PessoaDoCrm;
  } catch {
    return null;
  }
}

/**
 * A pessoa do CRM de quem está logado, só para ler (Meus dados). Não chama
 * minha_empresa(), que cria o vínculo: quem não usa o Comercial não ganha
 * cadastro só por abrir a própria ficha.
 */
export async function minhaPessoaDoCrm(): Promise<PessoaDoCrm | null> {
  try {
    const { data: sessao } = await supabase.auth.getUser();
    if (!sessao?.user) return null;
    const { data, error } = await db()
      .from('usuario').select('id, nome, empresa_id').eq('auth_user_id', sessao.user.id).maybeSingle();
    if (error || !data) return null;
    return data as PessoaDoCrm;
  } catch {
    return null;
  }
}
