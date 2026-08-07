// Acesso ao assistente de suporte (schema `calendario`).
//
// O RLS já isola por usuário, então nenhuma consulta aqui filtra por user_id —
// só a escrita precisa informá-lo.
import { cal, supabase } from '@/integrations/supabase/client';

// As tabelas do assistente foram criadas depois do último `supabase gen types`,
// então ainda não estão em `integrations/supabase/types.ts`. Handle destipado
// pelo mesmo motivo (e no mesmo espírito) do `db()` que o CRM usa.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const asst = () => cal() as any;

export type PapelMensagem = 'user' | 'assistant';

export interface Mensagem {
  id: string;
  conversa_id: string;
  papel: PapelMensagem;
  conteudo: string;
  created_at: string;
}

export type StatusTicket = 'aberto' | 'em_andamento' | 'resolvido';

export interface Ticket {
  id: string;
  user_id: string;
  conversa_id: string | null;
  assunto: string;
  mensagem: string;
  status: StatusTicket;
  resposta: string | null;
  respondido_em: string | null;
  created_at: string;
}

/** Ticket na visão do admin: vem com o autor resolvido pela RPC. */
export interface TicketAdmin extends Ticket {
  autor_nome: string | null;
  autor_email: string | null;
}

// ── Conversa ────────────────────────────────────────────────────────────────

export async function listarMensagens(conversaId: string): Promise<Mensagem[]> {
  const { data, error } = await asst()
    .from('assistente_mensagem')
    .select('id, conversa_id, papel, conteudo, created_at')
    .eq('conversa_id', conversaId)
    .order('created_at');
  if (error) throw error;
  return (data ?? []) as unknown as Mensagem[];
}

/** Conversa mais recente do usuário, para o widget reabrir de onde parou. */
export async function ultimaConversa(): Promise<string | null> {
  const { data, error } = await asst()
    .from('assistente_conversa')
    .select('id')
    .order('updated_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return (data as { id: string } | null)?.id ?? null;
}

// ── Pergunta (streaming) ────────────────────────────────────────────────────

type EventoStream =
  | { tipo: 'inicio'; conversa_id: string }
  | { tipo: 'delta'; texto: string }
  | { tipo: 'fim'; conversa_id: string }
  | { tipo: 'erro'; mensagem: string };

export interface RespostaStream {
  conversaId: string;
  texto: string;
}

/**
 * Manda a pergunta e vai entregando a resposta pedaço a pedaço.
 *
 * Usa `fetch` direto em vez de `supabase.functions.invoke` de propósito: o
 * invoke espera o corpo inteiro antes de resolver, o que anula o streaming e
 * deixa o chat mudo por vários segundos.
 */
export async function perguntar(
  args: { mensagem: string; conversaId?: string | null; tela?: string },
  onDelta: (texto: string) => void,
  signal?: AbortSignal,
): Promise<RespostaStream> {
  const { data: sess } = await supabase.auth.getSession();
  const token = sess.session?.access_token;
  if (!token) throw new Error('Sessão expirada. Entre de novo.');

  const url = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/assistente`;
  const resp = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      mensagem: args.mensagem,
      conversa_id: args.conversaId ?? null,
      tela: args.tela ?? '',
    }),
    signal,
  });

  // Erro (rate limit, sem configuração, sessão inválida) volta como JSON.
  if (!resp.ok || !resp.body) {
    let msg = 'Não foi possível falar com o assistente.';
    try {
      const j = await resp.json();
      if (j?.error) msg = j.error;
    } catch { /* corpo não-JSON: fica a mensagem padrão */ }
    throw new Error(msg);
  }

  const leitor = resp.body.getReader();
  const dec = new TextDecoder();
  let buffer = '';
  let texto = '';
  let conversaId = args.conversaId ?? '';
  let erro: string | null = null;

  for (;;) {
    const { done, value } = await leitor.read();
    if (done) break;
    buffer += dec.decode(value, { stream: true });

    // SSE separa eventos por linha em branco; o último pedaço pode estar cortado.
    const partes = buffer.split('\n\n');
    buffer = partes.pop() ?? '';

    for (const parte of partes) {
      const linha = parte.split('\n').find((l) => l.startsWith('data:'));
      if (!linha) continue;
      let ev: EventoStream;
      try {
        ev = JSON.parse(linha.slice(5).trim());
      } catch {
        continue;
      }
      if (ev.tipo === 'delta') {
        texto += ev.texto;
        onDelta(ev.texto);
      } else if (ev.tipo === 'inicio' || ev.tipo === 'fim') {
        conversaId = ev.conversa_id;
      } else if (ev.tipo === 'erro') {
        erro = ev.mensagem;
      }
    }
  }

  if (erro && !texto) throw new Error(erro);
  return { conversaId, texto };
}

// ── Chamados ────────────────────────────────────────────────────────────────

export async function meusTickets(): Promise<Ticket[]> {
  const { data, error } = await asst()
    .from('suporte_ticket')
    .select('*')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as unknown as Ticket[];
}

export async function abrirTicket(args: {
  userId: string;
  assunto: string;
  mensagem: string;
  conversaId?: string | null;
}): Promise<Ticket> {
  const { data, error } = await asst()
    .from('suporte_ticket')
    .insert({
      user_id: args.userId,
      assunto: args.assunto.slice(0, 200),
      mensagem: args.mensagem,
      conversa_id: args.conversaId ?? null,
    })
    .select()
    .single();
  if (error) throw error;
  return data as unknown as Ticket;
}

/**
 * Monta o corpo do chamado com o histórico da conversa anexado.
 *
 * O anexo é montado aqui, no clique do usuário — e não pelo assistente. Assim
 * ninguém grava nada no banco sem que a pessoa tenha pedido, e fica explícito
 * na tela o que está sendo enviado para o suporte.
 */
export function corpoDoChamado(descricao: string, mensagens: Mensagem[]): string {
  if (mensagens.length === 0) return descricao;
  const historico = mensagens
    .map((m) => `${m.papel === 'user' ? 'Usuário' : 'Assistente'}: ${m.conteudo}`)
    .join('\n\n');
  return `${descricao}\n\n--- Conversa com o assistente ---\n\n${historico}`;
}

// ── Admin ───────────────────────────────────────────────────────────────────

export async function listarTicketsAdmin(): Promise<TicketAdmin[]> {
  // `supabase.rpc(...)` iria para o schema `public` (é o default do client) e a
  // função vive em `calendario` — daí o rpc sair do handle já apontado para lá.
  // É o que diferencia esta chamada da `minha_empresa()` do CRM, que é public.
  const { data, error } = await asst().rpc('suporte_tickets_admin');
  if (error) throw error;
  return (data ?? []) as TicketAdmin[];
}

export async function responderTicket(args: {
  id: string;
  resposta: string;
  status: StatusTicket;
  adminId: string;
}): Promise<void> {
  const { error } = await asst()
    .from('suporte_ticket')
    .update({
      resposta: args.resposta,
      status: args.status,
      respondido_por: args.adminId,
      respondido_em: new Date().toISOString(),
    })
    .eq('id', args.id);
  if (error) throw error;
}
