// Envio de e-mail para um grupo de acesso: comunicados, lotes e a trava do envio
// em massa.
//
// DECISÃO DO DONO (15/09/2026): da lista de quem está num grupo (Configurações,
// Grupos de acesso) sai um envio para os DONOS das contas, com uma mensagem
// escolhida entre as prontas: um comunicado escrito em Configurações, E-mails,
// Comunicados, ou a mensagem de acesso (convite para criar a senha para quem não
// tem, aviso de acesso ampliado para quem tem).
//
// Nada sai daqui na hora. A tela cria um LOTE no banco e a Edge Function
// `email-fila` manda aos poucos quando roda (de hora em hora depois que o
// agendador for ligado, ou no "Processar agora"), dentro do limite do Resend
// grátis (100 por dia e 3.000 por mês, divididos com os e-mails de senha). O
// banco recalcula os destinatários: o cliente só estreita a lista, nunca amplia.
//
// A trava de cliente real mora NO SERVIDOR: enquanto o envio em massa não for
// liberado, o lote nasce em modo teste e só os endereços da lista de teste
// recebem. Tudo na migração 20260915235000.
import { cal, supabase } from '@/integrations/supabase/client';

export type FiltroDoGrupo = 'vigentes' | 'vencidos' | 'todos';
export type MensagemDoGrupo = 'comunicado' | 'acesso';
export type ModoDoLote = 'teste' | 'real';
export type SituacaoDoLote = 'ativo' | 'pausado' | 'cancelado' | 'concluido';
export type SituacaoDoDestinatario =
  | 'pendente' | 'enviando' | 'enviado' | 'falhou' | 'bloqueado' | 'incerto' | 'cancelado';

export const CHAVE_ENVIOS_PARA_GRUPOS = ['email-lotes'] as const;
export const CHAVE_COMUNICADOS = ['email-comunicados'] as const;
export const CHAVE_CONFIG_ENVIO = ['email-config'] as const;

/** A frase que o admin digita para liberar o envio para clientes reais. */
export const FRASE_DE_LIBERAR = 'LIBERAR ENVIO';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const rpc = (nome: string, args?: Record<string, unknown>) => (cal() as any).rpc(nome, args);
const num = (v: unknown) => Number(v ?? 0);

/** O erro que a tela mostra. Função que ainda não existe no banco ganha frase própria. */
export function mensagemDeErroDoEnvio(e: unknown): string {
  const erro = e as { code?: string; message?: string } | null;
  if (erro?.code === 'PGRST202' || erro?.code === '42883' || erro?.code === '42P01' || erro?.code === 'PGRST205') {
    return 'O envio para grupos ainda não está disponível: falta aplicar no banco a atualização.';
  }
  return erro?.message || String(e ?? 'Erro desconhecido.');
}

// ── Comunicados ────────────────────────────────────────────────────────────

export interface Comunicado {
  id: string;
  nome: string;
  assunto: string;
  texto: string;
  com_botao: boolean;
  criado_em: string;
  atualizado_em: string;
  arquivado_em: string | null;
}

export interface DadosDoComunicado {
  nome: string;
  assunto: string;
  texto: string;
  com_botao: boolean;
}

const COLUNAS_DO_COMUNICADO = 'id, nome, assunto, texto, com_botao, criado_em, atualizado_em, arquivado_em';

const aparado = (d: DadosDoComunicado) => ({
  nome: d.nome.trim(), assunto: d.assunto.trim(), texto: d.texto.trim(), com_botao: d.com_botao,
});

export async function listarComunicados(incluirArquivados = false): Promise<Comunicado[]> {
  let q = cal().from('email_comunicados' as never).select(COLUNAS_DO_COMUNICADO).order('atualizado_em', { ascending: false });
  if (!incluirArquivados) q = q.is('arquivado_em', null);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []) as unknown as Comunicado[];
}

export async function criarComunicado(d: DadosDoComunicado): Promise<Comunicado> {
  const { data, error } = await cal().from('email_comunicados' as never)
    .insert(aparado(d) as never).select(COLUNAS_DO_COMUNICADO).single();
  if (error) throw error;
  return data as unknown as Comunicado;
}

export async function salvarComunicado(id: string, d: DadosDoComunicado): Promise<Comunicado> {
  const { data, error } = await cal().from('email_comunicados' as never)
    .update(aparado(d) as never)
    .eq('id', id).select(COLUNAS_DO_COMUNICADO).single();
  if (error) throw error;
  return data as unknown as Comunicado;
}

async function marcarArquivado(id: string, arquivado: boolean): Promise<void> {
  const { error } = await cal().from('email_comunicados' as never)
    // O banco carimba a hora (gatilho): o relógio do navegador não é confiável.
    .update({ arquivado_em: arquivado ? new Date().toISOString() : null } as never).eq('id', id);
  if (error) throw error;
}

export const arquivarComunicado = (id: string) => marcarArquivado(id, true);
export const desarquivarComunicado = (id: string) => marcarArquivado(id, false);

// ── Prévia e criação do envio ──────────────────────────────────────────────

export interface PedidoDeEnvioParaGrupo {
  groupId: string;
  filtro: FiltroDoGrupo;
  mensagem: MensagemDoGrupo;
  comunicadoId?: string | null;
  /** Os user_id visíveis na lista (a busca). Só estreita: o banco refaz a conta. */
  userIds?: string[] | null;
}

export interface ExcluidosDoEnvio {
  membro_de_equipe: number;
  sem_email: number;
  /** Só na mensagem de acesso: este grupo não abre nenhuma tela, então não dá acesso a ninguém. */
  grupo_sem_tela: number;
  /**
   * Só na mensagem de acesso: o vínculo com este grupo venceu ou o acesso que a
   * conta tinha venceu (decisão do dono de 16/09/2026: prazo vencido é sem acesso).
   */
  conta_acesso_vencido: number;
  /** Só na mensagem de acesso: a conta não entra em nenhuma tela do sistema agora. */
  conta_sem_acesso: number;
  endereco_bloqueado: number;
  fora_da_lista_de_teste: number;
  /** Já esperam num envio igual (mesmo grupo e mensagem) ativo ou pausado: não entram de novo. */
  ja_na_fila: number;
}

export interface PreviaDoEnvioParaGrupo {
  grupo_nome: string;
  filtro: FiltroDoGrupo;
  mensagem: MensagemDoGrupo;
  nome_mensagem: string;
  total: number;
  recebem: number;
  excluidos: ExcluidosDoEnvio;
  /** Entre os que recebem: sem senha (convite) e com senha (aviso de acesso ampliado). */
  convite: number;
  ampliado: number;
  liberado: boolean;
  modo: ModoDoLote;
  emails_de_teste: string[];
  cota_disponivel: number;
  por_dia: number;
  dias_previstos: number;
  pausado_ate: string | null;
  amostra: Array<{ nome: string; email: string }>;
}

const argsDoPedido = (p: PedidoDeEnvioParaGrupo) => ({
  p_group_id: p.groupId,
  p_filtro: p.filtro,
  p_mensagem: p.mensagem,
  p_comunicado_id: p.mensagem === 'comunicado' ? (p.comunicadoId ?? null) : null,
  p_user_ids: p.userIds ?? null,
});

export async function previaDoEnvioParaGrupo(p: PedidoDeEnvioParaGrupo): Promise<PreviaDoEnvioParaGrupo> {
  const { data, error } = await rpc('email_grupo_previa', argsDoPedido(p));
  if (error) throw error;
  const d = (data ?? {}) as PreviaDoEnvioParaGrupo;
  const ex = (d.excluidos ?? {}) as Partial<ExcluidosDoEnvio>;
  return {
    ...d,
    total: num(d.total),
    recebem: num(d.recebem),
    excluidos: {
      membro_de_equipe: num(ex.membro_de_equipe),
      sem_email: num(ex.sem_email),
      // Chaves mais novas que as outras: ausentes valem 0.
      grupo_sem_tela: num(ex.grupo_sem_tela),
      conta_acesso_vencido: num(ex.conta_acesso_vencido),
      conta_sem_acesso: num(ex.conta_sem_acesso),
      endereco_bloqueado: num(ex.endereco_bloqueado),
      fora_da_lista_de_teste: num(ex.fora_da_lista_de_teste),
      ja_na_fila: num(ex.ja_na_fila),
    },
    convite: num(d.convite),
    ampliado: num(d.ampliado),
    liberado: !!d.liberado,
    emails_de_teste: d.emails_de_teste ?? [],
    cota_disponivel: num(d.cota_disponivel),
    por_dia: num(d.por_dia),
    dias_previstos: num(d.dias_previstos),
    pausado_ate: d.pausado_ate ?? null,
    amostra: d.amostra ?? [],
  };
}

export interface EnvioCriado {
  lote_id: string;
  total: number;
  modo: ModoDoLote;
  dias_previstos: number;
}

export async function criarEnvioParaGrupo(p: PedidoDeEnvioParaGrupo): Promise<EnvioCriado> {
  const { data, error } = await rpc('email_lote_criar', argsDoPedido(p));
  if (error) throw error;
  const d = (data ?? {}) as EnvioCriado;
  return { ...d, total: num(d.total), dias_previstos: num(d.dias_previstos) };
}

// ── Lotes ─────────────────────────────────────────────────────────────────

export interface LoteDeEnvio {
  id: string;
  criado_em: string;
  criado_por_nome: string | null;
  group_id: string;
  group_nome: string;
  filtro: FiltroDoGrupo;
  mensagem: MensagemDoGrupo;
  nome_mensagem: string;
  modo: ModoDoLote;
  situacao: SituacaoDoLote;
  total: number;
  pendentes: number;
  enviando: number;
  enviados: number;
  bloqueados: number;
  falharam: number;
  incertos: number;
  cancelados: number;
  devolvidos: number;
  proxima_saida: string | null;
  concluido_em: string | null;
}

const CONTAGENS_DO_LOTE = [
  'total', 'pendentes', 'enviando', 'enviados', 'bloqueados', 'falharam', 'incertos', 'cancelados', 'devolvidos',
] as const;

export async function listarLotes(limite = 20, offset = 0): Promise<{ total: number; linhas: LoteDeEnvio[] }> {
  const { data, error } = await rpc('email_listar_lotes', { p_limite: limite, p_offset: offset });
  if (error) throw error;
  const d = (data ?? {}) as { total?: number; linhas?: LoteDeEnvio[] };
  return {
    total: num(d.total),
    linhas: (d.linhas ?? []).map((l) => {
      const copia = { ...l };
      for (const c of CONTAGENS_DO_LOTE) copia[c] = num(l[c]);
      return copia;
    }),
  };
}

export interface DestinatarioDoLote {
  nome: string | null;
  email: string;
  situacao: SituacaoDoDestinatario;
  motivo_codigo: string | null;
  erro: string | null;
  modelo_usado: string | null;
  enviado_em: string | null;
  tentativas: number;
}

export async function listarDestinatariosDoLote(loteId: string): Promise<DestinatarioDoLote[]> {
  const { data, error } = await rpc('email_lote_destinatarios_listar', { p_lote_id: loteId });
  if (error) throw error;
  return ((data ?? []) as DestinatarioDoLote[]).map((d) => ({ ...d, tentativas: num(d.tentativas) }));
}

export async function pausarLote(id: string): Promise<void> {
  const { error } = await rpc('email_lote_pausar', { p_lote_id: id });
  if (error) throw error;
}

export async function retomarLote(id: string): Promise<void> {
  const { error } = await rpc('email_lote_retomar', { p_lote_id: id });
  if (error) throw error;
}

export interface LoteCancelado {
  situacao: SituacaoDoLote;
  cancelados: number;
  /** Os que já estavam saindo: ainda podem chegar. */
  em_andamento: number;
}

export async function cancelarLote(id: string): Promise<LoteCancelado> {
  const { data, error } = await rpc('email_lote_cancelar', { p_lote_id: id });
  if (error) throw error;
  const d = (data ?? {}) as LoteCancelado;
  return { ...d, cancelados: num(d.cancelados), em_andamento: num(d.em_andamento) };
}

// ── Configuração e trava ──────────────────────────────────────────────────

export interface ConfigDoEnvioEmMassa {
  massa_liberada: boolean;
  emails_de_teste: string[];
  cota_24h: number;
  reserva_transacional: number;
  cota_mensal: number;
  reserva_mensal: number;
  por_execucao: number;
  limite_devolucao_pct: number;
  pausado_ate: string | null;
  pausa_motivo: string | null;
  liberado_por_nome: string | null;
  liberado_em: string | null;
  atualizado_em: string | null;
  cota_disponivel: number;
  usados_24h: number;
  usados_mes: number;
  /** Tudo que espera a vez: destinatários de lotes ativos mais os convites das compras. */
  pendentes: number;
  /**
   * Só os convites das compras que ainda vão sair: compras depois do corte
   * (migração 20260917130000). Banco sem a migração não manda a chave: vale 0.
   */
  convites_pendentes: number;
  /** O corte do convite automático das compras (ISO), ou nulo quando ele está desligado. */
  convites_desde: string | null;
}

function normalizarConfig(d: Partial<ConfigDoEnvioEmMassa> | null): ConfigDoEnvioEmMassa {
  const c = d ?? {};
  return {
    massa_liberada: !!c.massa_liberada,
    emails_de_teste: c.emails_de_teste ?? [],
    cota_24h: num(c.cota_24h),
    reserva_transacional: num(c.reserva_transacional),
    cota_mensal: num(c.cota_mensal),
    reserva_mensal: num(c.reserva_mensal),
    por_execucao: num(c.por_execucao),
    limite_devolucao_pct: num(c.limite_devolucao_pct),
    pausado_ate: c.pausado_ate ?? null,
    pausa_motivo: c.pausa_motivo ?? null,
    liberado_por_nome: c.liberado_por_nome ?? null,
    liberado_em: c.liberado_em ?? null,
    atualizado_em: c.atualizado_em ?? null,
    cota_disponivel: num(c.cota_disponivel),
    usados_24h: num(c.usados_24h),
    usados_mes: num(c.usados_mes),
    pendentes: num(c.pendentes),
    convites_pendentes: num(c.convites_pendentes),
    convites_desde: c.convites_desde ?? null,
  };
}

export async function lerConfigDoEnvio(): Promise<ConfigDoEnvioEmMassa> {
  const { data, error } = await rpc('email_config_ler');
  if (error) throw error;
  return normalizarConfig(data);
}

export async function salvarConfigDoEnvio(p: {
  emailsDeTeste: string[];
  reservaTransacional: number;
  porExecucao: number;
  limparPausa?: boolean;
}): Promise<ConfigDoEnvioEmMassa> {
  const { data, error } = await rpc('email_config_salvar', {
    p_emails_de_teste: p.emailsDeTeste,
    p_reserva_transacional: p.reservaTransacional,
    p_por_execucao: p.porExecucao,
    p_limpar_pausa: !!p.limparPausa,
  });
  if (error) throw error;
  return normalizarConfig(data);
}

export async function liberarEnvioEmMassa(liberar: boolean, frase?: string): Promise<ConfigDoEnvioEmMassa> {
  const { data, error } = await rpc('email_massa_liberar', { p_liberar: liberar, p_frase: frase ?? null });
  if (error) throw error;
  return normalizarConfig(data);
}

// ── Fila ─────────────────────────────────────────────────────────────────

export interface ResultadoDaFila {
  ok: boolean;
  processados?: number;
  enviados?: number;
  bloqueados?: number;
  falharam?: number;
  incertos?: number;
  adiados?: number;
  /** Quantos dos enviados eram convites de compra (a fila manda os dois). */
  convites_enviados?: number;
  parou_por?: string | null;
  erro?: string;
}

/**
 * Roda a fila agora, sem esperar o agendador. Respeita as mesmas travas: cota,
 * pausa e lista de teste são conferidas pela função e pelo banco.
 */
export async function processarFilaAgora(): Promise<ResultadoDaFila> {
  const { data, error } = await supabase.functions.invoke('email-fila', {
    body: { modo: 'processar', origem: 'tela' },
  });
  if (error) {
    const resposta = (error as unknown as { context?: Response }).context;
    if (resposta?.status === 404) return { ok: false, erro: 'A fila ainda não está publicada.' };
    const corpo = await resposta?.json().catch(() => null);
    if (corpo?.erro) return { ...(corpo as ResultadoDaFila), ok: false };
    return { ok: false, erro: 'A fila ainda não está publicada ou não respondeu.' };
  }
  return (data ?? { ok: false, erro: 'Sem resposta da fila.' }) as ResultadoDaFila;
}
