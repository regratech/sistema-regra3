// Store do Calendário — lê/escreve no schema `calendario` do Supabase (Regra 3).
// Mantém a mesma API pública que as páginas já consomem.
import { cal, supabase } from '@/integrations/supabase/client';
import { Tables, TablesInsert } from '@/integrations/supabase/types';
import { format, subDays, parseISO } from 'date-fns';

export type DbEvent = Tables<'events'>;
export type DbAction = Tables<'actions'>;

type EventInsert = Omit<TablesInsert<'events'>, 'id' | 'created_at' | 'updated_at'>;
type ActionInsert = Omit<TablesInsert<'actions'>, 'id' | 'created_at' | 'updated_at'>;

// ── EVENTS ──

export async function getEventos(): Promise<DbEvent[]> {
  const { data, error } = await cal()
    .from('events')
    .select('*')
    .order('event_date', { ascending: true });
  if (error) throw error;
  return (data ?? []) as DbEvent[];
}

// Eventos de um usuário específico (admin — RLS events_admin_all libera).
export async function getEventosByUser(userId: string): Promise<DbEvent[]> {
  const { data, error } = await cal()
    .from('events')
    .select('*')
    .eq('user_id', userId)
    .order('event_date', { ascending: true });
  if (error) throw error;
  return (data ?? []) as DbEvent[];
}

export async function getEvento(id: string): Promise<DbEvent | null> {
  const { data, error } = await cal().from('events').select('*').eq('id', id).maybeSingle();
  if (error) throw error;
  return (data as DbEvent) ?? null;
}

export async function saveEvento(evento: EventInsert): Promise<DbEvent> {
  const { data, error } = await cal().from('events').insert(evento).select().single();
  if (error) throw error;
  return data as DbEvent;
}

export async function updateEvento(
  id: string,
  updates: Partial<TablesInsert<'events'>>
): Promise<DbEvent | null> {
  const { data, error } = await cal()
    .from('events')
    .update(updates)
    .eq('id', id)
    .select()
    .maybeSingle();
  if (error) throw error;
  return (data as DbEvent) ?? null;
}

export async function deleteEvento(id: string): Promise<void> {
  // As ações são removidas por FK (on delete cascade).
  const { error } = await cal().from('events').delete().eq('id', id);
  if (error) throw error;
}

export async function duplicateEvento(id: string): Promise<DbEvent | null> {
  const evento = await getEvento(id);
  if (!evento) return null;
  const { id: _id, created_at, updated_at, ...rest } = evento;
  const novo = await saveEvento({ ...rest, name: `${evento.name} (Cópia)`, hidden: false });
  await cloneAcoes(id, novo.id);
  return novo;
}

export async function duplicateEventoWithName(id: string, newName: string): Promise<DbEvent | null> {
  const evento = await getEvento(id);
  if (!evento) return null;
  const { id: _id, created_at, updated_at, is_user_created, ...rest } = evento;
  const novo = await saveEvento({ ...rest, name: newName, hidden: false, is_user_created: true });
  await cloneAcoes(id, novo.id);
  return novo;
}

async function cloneAcoes(fromEventId: string, toEventId: string) {
  const acoes = await getAcoesByEvento(fromEventId);
  if (acoes.length === 0) return;
  const novas: ActionInsert[] = acoes.map(({ id, created_at, updated_at, event_id, ...rest }) => ({
    ...rest,
    event_id: toEventId,
  }));
  const { error } = await cal().from('actions').insert(novas);
  if (error) throw error;
}

// ── ACTIONS ──

export async function getAcoes(): Promise<DbAction[]> {
  const { data, error } = await cal()
    .from('actions')
    .select('*')
    .order('days_to_delivery', { ascending: false, nullsFirst: false });
  if (error) throw error;
  return (data ?? []) as DbAction[];
}

// Ações de um usuário específico (admin — RLS actions_admin_all libera).
// IDs dos eventos que têm ao menos uma ação com este responsável (nome).
// Usado no filtro "minhas campanhas" do membro (o RLS já limita ao dono).
export async function getEventIdsByResponsible(name: string): Promise<string[]> {
  const { data, error } = await cal().from('actions').select('event_id').eq('responsible', name);
  if (error) throw error;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return Array.from(new Set(((data ?? []) as any[]).map((r) => r.event_id as string)));
}

export async function getAcoesByUser(userId: string): Promise<DbAction[]> {
  const { data, error } = await cal()
    .from('actions')
    .select('*')
    .eq('user_id', userId)
    .order('days_to_delivery', { ascending: false, nullsFirst: false });
  if (error) throw error;
  return (data ?? []) as DbAction[];
}

export async function getAcoesByEvento(eventoId: string): Promise<DbAction[]> {
  const { data, error } = await cal()
    .from('actions')
    .select('*')
    .eq('event_id', eventoId)
    .order('days_to_delivery', { ascending: false, nullsFirst: false });
  if (error) throw error;
  return (data ?? []) as DbAction[];
}

export async function saveAcao(acao: ActionInsert): Promise<DbAction> {
  const { data, error } = await cal().from('actions').insert(acao).select().single();
  if (error) throw error;
  return data as DbAction;
}

export async function updateAcao(
  id: string,
  updates: Partial<TablesInsert<'actions'>>
): Promise<DbAction | null> {
  const { data, error } = await cal()
    .from('actions')
    .update(updates)
    .eq('id', id)
    .select()
    .maybeSingle();
  if (error) throw error;
  // RLS que bloqueia o update não gera erro — retorna 0 linhas. Tratamos como falha
  // para a tela poder desfazer a edição otimista em vez de "fingir" que salvou.
  if (!data) throw new Error('Sem permissão para alterar esta ação.');
  return data as DbAction;
}

export async function deleteAcao(id: string): Promise<void> {
  const { error } = await cal().from('actions').delete().eq('id', id);
  if (error) throw error;
}

export async function deleteAcoesByCategory(eventId: string, categoryKey: string): Promise<void> {
  const { error } = await cal()
    .from('actions')
    .delete()
    .eq('event_id', eventId)
    .eq('category_key', categoryKey);
  if (error) throw error;
}

// ── PROPAGAÇÃO (RPCs admin-only; best-effort para não bloquear o save primário) ──

async function tryRpc(fn: string, args: Record<string, unknown>): Promise<void> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { error } = await cal().rpc(fn as any, args as any);
  if (error) console.warn(`[propagate] ${fn}: ${error.message}`);
}

export async function propagateSuggestion(eventName: string, eventDate: string, suggestion: string) {
  await tryRpc('propagate_suggestion', { _event_name: eventName, _event_date: eventDate, _suggestion: suggestion });
}
export async function propagateCategory(eventName: string, eventDate: string, category: string | null, subcategory: string | null) {
  await tryRpc('propagate_category', { _event_date: eventDate, _event_name: eventName, _category: category, _subcategory: subcategory });
}
export async function propagateEventName(oldName: string, eventDate: string, newName: string) {
  await tryRpc('propagate_event_name', { _old_name: oldName, _event_date: eventDate, _new_name: newName });
}
export async function propagateNewAction(eventName: string, eventDate: string, categoryKey: string, whatToDo: string, daysToDelivery: number) {
  await tryRpc('propagate_new_action', { _event_name: eventName, _event_date: eventDate, _category_key: categoryKey, _what_to_do: whatToDo, _days_to_delivery: daysToDelivery });
}
export async function propagateDeleteActionCategory(eventName: string, eventDate: string, categoryKey: string) {
  await tryRpc('propagate_delete_action_category', { _event_name: eventName, _event_date: eventDate, _category_key: categoryKey });
}
export async function propagateSalesPotential(eventName: string, eventDate: string, salesPotential: string) {
  await tryRpc('propagate_sales_potential', { _event_name: eventName, _event_date: eventDate, _sales_potential: salesPotential });
}
export async function propagateHasActions(eventName: string, eventDate: string, hasActions: boolean) {
  await tryRpc('propagate_has_actions', { _event_name: eventName, _event_date: eventDate, _has_actions: hasActions });
}
export async function propagateEventDate(eventName: string, oldDate: string, newDate: string) {
  await tryRpc('propagate_event_date', { _event_name: eventName, _old_date: oldDate, _new_date: newDate });
}
export async function propagateNewEvent(eventId: string) {
  await tryRpc('propagate_new_event', { _event_id: eventId });
}
export async function propagateActionUpdate(eventName: string, eventDate: string, categoryKey: string, oldWhatToDo: string, newWhatToDo: string, daysToDelivery: number | null, deliveryDate: string | null) {
  await tryRpc('propagate_action_update', { _event_name: eventName, _event_date: eventDate, _category_key: categoryKey, _old_what_to_do: oldWhatToDo, _new_what_to_do: newWhatToDo, _days_to_delivery: daysToDelivery, _delivery_date: deliveryDate });
}

// ── PACOTES DE AÇÕES (templates) + PROGRESSO ──

// Copia o pacote de ações-modelo (definido pelo admin) para um evento recém-criado.
export async function instantiateTemplatesForEvent(
  eventId: string,
  userId: string,
  eventDate: string,
  category: string | null,
  subcategory: string | null
): Promise<number> {
  if (!category || !subcategory) return 0;
  const { data: templates, error } = await cal()
    .from('action_templates')
    .select('*')
    .eq('event_category', category)
    .eq('event_subcategory', subcategory)
    .order('sort_order', { ascending: true });
  if (error) throw error;
  const list = (templates ?? []) as Array<{
    category_key: string; what_to_do: string; days_to_delivery: number | null;
  }>;
  if (list.length === 0) return 0;
  const acoes: ActionInsert[] = list.map((t) => ({
    event_id: eventId,
    user_id: userId,
    category_key: t.category_key,
    what_to_do: t.what_to_do,
    days_to_delivery: t.days_to_delivery,
    delivery_date: t.days_to_delivery != null ? computeActionDate(eventDate, t.days_to_delivery) : null,
    status: 'Pendente',
    hidden: false,
    is_user_created: false,
  }));
  const { error: errIns } = await cal().from('actions').insert(acoes);
  if (errIns) throw errIns;
  return acoes.length;
}

export type EventProgress = { total: number; done: number; pct: number };

// Andamento por evento (concluídas / total não-ocultas), via view event_progress.
export async function getEventsProgress(): Promise<Record<string, EventProgress>> {
  const { data, error } = await cal().from('event_progress').select('*');
  if (error) throw error;
  const map: Record<string, EventProgress> = {};
  ((data ?? []) as Array<{ event_id: string; total: number; done: number }>).forEach((r) => {
    const total = Number(r.total) || 0;
    const done = Number(r.done) || 0;
    map[r.event_id] = { total, done, pct: total > 0 ? Math.round((done / total) * 100) : 0 };
  });
  return map;
}

// ── SEED (dados-modelo do método, semeados por usuário no primeiro acesso) ──

function computeActionDate(eventDate: string, daysToDelivery: number): string {
  return format(subDays(parseISO(eventDate), daysToDelivery), 'yyyy-MM-dd');
}

function createActionsTemplate(eventId: string, eventDate: string, userId: string): ActionInsert[] {
  const make = (categoryKey: string, daysToDelivery: number, whatToDo: string): ActionInsert => ({
    event_id: eventId,
    user_id: userId,
    category_key: categoryKey,
    what_to_do: whatToDo,
    days_to_delivery: daysToDelivery,
    delivery_date: computeActionDate(eventDate, daysToDelivery),
    status: 'Pendente',
    hidden: false,
    is_user_created: false,
  });

  return [
    make('Criação de cardápio exclusivo', 40, 'Definir o diferencial do cardápio'),
    make('Criação de cardápio exclusivo', 40, 'Buscar referências'),
    make('Criação de cardápio exclusivo', 39, 'Definir itens'),
    make('Criação de cardápio exclusivo', 38, 'Precificar cardápio e definir valor de venda'),
    make('Criação de cardápio exclusivo', 37, 'Cardápio Pronto'),
    make('Criação da ativação de venda', 38, 'Definir os canais de comunicação'),
    make('Criação da ativação de venda', 38, 'Criação de textos'),
    make('Criação da ativação de venda', 37, 'Escolha de fotos'),
    make('Criação da ativação de venda', 37, 'Criação de artes'),
    make('Criação da ativação de venda', 30, 'Campanha pronta'),
    make('Produção de fotos', 36, 'Escolher louças e pratos'),
    make('Produção de fotos', 36, 'Escolher itens que serão fotografados'),
    make('Produção de fotos', 37, 'Alinhamento com a cozinha'),
    make('Produção de fotos', 40, 'Contratar fotógrafo (Se necessário)'),
    make('Produção de fotos', 34, 'Sessão de Fotos'),
    make('Produção de fotos', 32, 'Fotos prontas'),
    make('Posts', 30, 'Chamada para a ativação'),
    make('Posts', 28, 'Cardápio'),
    make('Posts', 27, 'Detalhes do cardápio'),
    make('Posts', 10, 'Último dia para realizar o pedido'),
    make('Posts', 8, 'Encerrando pedidos!'),
    make('Posts', 1, 'Homenagem ao dia!'),
    make('Sugestão de stories', 38, 'Bastidores do preparo 1'),
    make('Sugestão de stories', 34, 'Bastidores do preparo 2'),
    make('Sugestão de stories', 20, 'Bastidores do preparo 3'),
    make('Sugestão de stories', 12, 'Bastidores do preparo 4'),
    make('Sugestão de stories', 8, 'Bastidores do preparo 5'),
    make('Sugestão de stories', 1, 'Bastidores do preparo 6'),
    make('E-mail MKT', 30, 'Chamada para a ativação'),
    make('E-mail MKT', 28, 'Cardápio'),
    make('E-mail MKT', 27, 'Detalhes do cardápio'),
    make('E-mail MKT', 10, 'Último dia para realizar o pedido'),
    make('E-mail MKT', 8, 'Pedidos Encerrados!'),
    make('E-mail MKT', 1, 'Homenagem ao dia!'),
    make('Sugestão de serviços', 0, 'Exposição em feira'),
    make('Sugestão de serviços', 0, 'Abertura da Loja no final de semana da Páscoa'),
  ];
}

export async function seedIfEmpty(userId: string): Promise<boolean> {
  const { data: existentes, error: errCheck } = await cal()
    .from('events')
    .select('id')
    .eq('user_id', userId)
    .limit(1);
  if (errCheck) throw errCheck;
  if (existentes && existentes.length > 0) return false;

  const seedEvents = [
    { date: '2026-04-05', name: 'Páscoa', potential: 'Alto' },
    { date: '2026-05-10', name: 'Dia das Mães', potential: 'Alto' },
    { date: '2026-06-13', name: 'Festa Junina', potential: 'Alto' },
    { date: '2026-08-09', name: 'Dia dos Pais', potential: 'Alto' },
    { date: '2026-09-15', name: 'Dia do Cliente / Semana do Consumidor / Mês do Consumidor', potential: 'Alto' },
    { date: '2026-11-27', name: 'Black Friday', potential: 'Alto' },
    { date: '2026-12-24', name: 'Natal', potential: 'Alto' },
  ];

  const eventosInsert: EventInsert[] = seedEvents.map((e) => ({
    user_id: userId,
    event_date: e.date,
    name: e.name,
    sales_potential: e.potential,
    event_category: 'comemorativas',
    event_subcategory: 'Principais',
    // Desabilitado por padrão, porém visível na lista: o usuário opta por
    // habilitar cada campanha (o botão "Farei campanha?" liga as ações).
    has_actions: false,
    hidden: false,
    is_user_created: false,
  }));

  const { data: inseridos, error: errIns } = await cal()
    .from('events')
    .insert(eventosInsert)
    .select();
  if (errIns) {
    // 23505 = outra aba/tela semeou ao mesmo tempo (índice único segurou).
    // Não é erro de verdade: o calendário já existe.
    if ((errIns as { code?: string }).code === '23505') return false;
    throw errIns;
  }

  const acoes: ActionInsert[] = [];
  (inseridos as DbEvent[]).forEach((ev) => {
    acoes.push(...createActionsTemplate(ev.id, ev.event_date, userId));
  });
  if (acoes.length > 0) {
    const { error: errAct } = await cal().from('actions').insert(acoes);
    if (errAct) throw errAct;
  }
  return true;
}

// ── MEMBROS (equipe do dono) — Fase 1: nome/email, sem login ──

export type DbMember = Tables<'members'>;
export type OwnerProfile = { user_id: string; name: string | null; email: string | null; created_at: string; avatar_url: string | null };

// Membros de um dono específico. Passamos owner_id explicitamente para que o
// admin (que por RLS enxerga todos) veja apenas a própria equipe em "Minha equipe".
export async function getMyMembers(ownerId: string): Promise<DbMember[]> {
  const { data, error } = await cal()
    .from('members')
    .select('*')
    .eq('owner_id', ownerId)
    .order('created_at', { ascending: true });
  if (error) throw error;
  return (data ?? []) as DbMember[];
}

export async function addMember(input: { owner_id: string; name: string; email?: string | null }): Promise<DbMember> {
  const { data, error } = await cal()
    .from('members')
    .insert({ owner_id: input.owner_id, name: input.name, email: input.email ?? null })
    .select()
    .single();
  if (error) throw error;
  return data as DbMember;
}

export async function updateMember(
  id: string,
  updates: Partial<TablesInsert<'members'>>
): Promise<DbMember | null> {
  const { data, error } = await cal()
    .from('members')
    .update(updates)
    .eq('id', id)
    .select()
    .maybeSingle();
  if (error) throw error;
  return (data as DbMember) ?? null;
}

export async function deleteMember(id: string): Promise<void> {
  const { error } = await cal().from('members').delete().eq('id', id);
  if (error) throw error;
}

// ── ADMIN: todos os membros (RLS members_admin) + lista de donos/buffets ──

// Todos os membros de todos os buffets. Só retorna tudo para admin (RLS).
export async function getAllMembers(): Promise<DbMember[]> {
  const { data, error } = await cal()
    .from('members')
    .select('*')
    .order('created_at', { ascending: true });
  if (error) throw error;
  return (data ?? []) as DbMember[];
}

// Perfis (donos/buffets) para o admin escolher de quem gerenciar a equipe.
// RLS profiles_admin_select libera a leitura completa apenas para admin.
// Exclui contas que são, na verdade, membros de alguém (member_user_id) — a
// lista de "buffets" mostra só os donos de topo.
export async function getAllOwners(): Promise<OwnerProfile[]> {
  const [profilesRes, membersRes] = await Promise.all([
    cal().from('profiles').select('user_id, name, email, created_at, avatar_url').order('created_at', { ascending: false }),
    cal().from('members').select('member_user_id'),
  ]);
  if (profilesRes.error) throw profilesRes.error;
  const memberUserIds = new Set(
    ((membersRes.data ?? []) as Array<{ member_user_id: string | null }>)
      .map((m) => m.member_user_id)
      .filter(Boolean) as string[]
  );
  return ((profilesRes.data ?? []) as OwnerProfile[]).filter((p) => !memberUserIds.has(p.user_id));
}

// ── LOGIN DOS MEMBROS (Edge Functions com service role) ──
// Criar acesso, trocar senha e excluir exigem privilégios de admin do Supabase,
// então rodam no servidor. Cada função valida que o chamador é o dono OU admin.

async function invokeMemberFn(fn: string, body: Record<string, unknown>): Promise<any> {
  const { data, error } = await supabase.functions.invoke(fn, { body });
  if (error) {
    let msg = error.message || 'Falha na operação';
    const ctx: any = (error as any).context;
    if (ctx && typeof ctx.json === 'function') {
      try { const j = await ctx.json(); if (j?.error) msg = j.error; } catch { /* ignora */ }
    }
    throw new Error(msg);
  }
  if (data && (data as any).error) throw new Error((data as any).error);
  return data;
}

export const createMemberLogin = (memberId: string, password: string) =>
  invokeMemberFn('criar-membro', { member_id: memberId, password });

export const resetMemberPassword = (memberId: string, password: string) =>
  invokeMemberFn('resetar-senha-membro', { member_id: memberId, password });

export const deleteMemberWithLogin = (memberId: string) =>
  invokeMemberFn('excluir-membro', { member_id: memberId });

// Remove só o login (mantém o membro na lista, volta a "sem acesso").
export const revokeMemberAccess = (memberId: string) =>
  invokeMemberFn('revogar-acesso-membro', { member_id: memberId });

// Editar dados. Membro: dono OU admin (sincroniza e-mail/nome do login se houver).
export const editMember = (memberId: string, data: { name: string; email: string | null }) =>
  invokeMemberFn('editar-membro', { member_id: memberId, name: data.name, email: data.email });

// Editar usuário (dono/buffet): SOMENTE admin.
export const editUser = (userId: string, data: { name: string; email: string }) =>
  invokeMemberFn('editar-usuario', { user_id: userId, name: data.name, email: data.email });

// Define o papel do membro (Fase 2). Gravado em members.permissions.role.
// Dono edita a própria equipe (RLS members_own); admin edita qualquer (members_admin).
export type MemberRole = 'leitura' | 'editor' | 'admin_equipe';
export async function setMemberRole(memberId: string, role: MemberRole): Promise<void> {
  const { error } = await cal().from('members').update({ permissions: { role } }).eq('id', memberId);
  if (error) throw error;
}

// Envia e-mail de recuperação de senha para o endereço informado.
// A entrega depende do SMTP configurado no Supabase (ver docs/EMAIL-RECUPERACAO-SENHA.md).
export async function sendRecoveryEmail(email: string): Promise<void> {
  const redirectTo = `${window.location.origin}/redefinir-senha`;
  const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo });
  if (error) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const rateLimited = (error as any).code === 'over_email_send_rate_limit' || /rate limit/i.test(error.message);
    if (rateLimited) throw new Error('Muitos e-mails enviados agora. Aguarde alguns minutos e tente de novo.');
    throw error;
  }
}
