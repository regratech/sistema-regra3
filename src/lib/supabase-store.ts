// Store do Calendário — lê/escreve no schema `calendario` do Supabase (Regra 3).
// Mantém a mesma API pública que as páginas já consomem.
import { cal, supabase, urlDaTelaDeSenha } from '@/integrations/supabase/client';
import { atualizarColuna, criarColuna, listarColunas, type CamposExtras } from '@/lib/colunas-store';
import {
  PASSO_DA_ORDEM, escolheuOutraColuna, estaNoLugarDoPrazo, posicaoPelaEntrega, type OrdenacaoDoBloco,
} from '@/lib/acoes-ordem';
import { validarEndereco } from '@/lib/email-envio';
import type { AcaoBuffet, SituacaoBuffet } from '@/lib/buffet-situacao';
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

/**
 * Os eventos de uma lista de ids, numa ida só.
 *
 * Existe para matar um N+1: Próximas Ações buscava evento por evento
 * (`Promise.all(ids.map(getEvento))`) — nos buffets maiores são 11 requisições
 * HTTP para montar o mesmo mapa que esta traz em uma. Elas até saíam em
 * paralelo, mas disputavam a mesma conexão e apareciam no fim do carregamento,
 * que é justamente onde a espera é sentida.
 */
export async function getEventosPorIds(ids: string[]): Promise<DbEvent[]> {
  if (ids.length === 0) return [];
  const { data, error } = await cal().from('events').select('*').in('id', ids);
  if (error) throw error;
  return (data ?? []) as DbEvent[];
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
// Carga de trabalho por responsável no calendário de um dono: quantas ações
// em aberto (Pendente/Iniciado) e quantas concluídas cada um tem.
// Usado nos seletores de responsável para mostrar quem está livre/ocupado.
export type Workload = Record<string, { abertas: number; concluidas: number }>;
export async function getResponsibleWorkload(ownerId: string): Promise<Workload> {
  const { data, error } = await cal()
    .from('actions')
    .select('responsible, status')
    .eq('user_id', ownerId)
    .eq('hidden', false);
  if (error) throw error;
  const map: Workload = {};
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ((data ?? []) as any[]).forEach((a) => {
    const nome = (a.responsible as string) || '';
    if (!nome) return;
    const alvo = (map[nome] ||= { abertas: 0, concluidas: 0 });
    if (a.status === 'Concluído') alvo.concluidas++;
    else alvo.abertas++;
  });
  return map;
}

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
    // A ordem é a que alguém ESCOLHEU: `category_order` para o bloco de etapa,
    // `sort_order` para a ação dentro dele. O prazo saiu daqui de propósito —
    // era ele que fazia a linha (e às vezes o bloco inteiro) pular de lugar
    // quando se mexia na data. `created_at` fica só como desempate estável,
    // para duas linhas com o mesmo número não trocarem de lugar a cada leitura.
    .eq('event_id', eventoId)
    .order('category_order', { ascending: true, nullsFirst: false })
    .order('sort_order', { ascending: true, nullsFirst: false })
    .order('created_at', { ascending: true });
  if (error) throw error;
  return (data ?? []) as DbAction[];
}

/**
 * Grava a nova ordem dos blocos de etapa de um evento. Todas as ações de uma
 * etapa carregam o mesmo número, então é um update por etapa.
 */
export async function salvarOrdemDosBlocos(
  eventoId: string,
  ordens: Array<{ category_key: string; ordem: number }>
): Promise<void> {
  const erros = await Promise.all(
    ordens.map(async ({ category_key, ordem }) => {
      const { error } = await cal()
        .from('actions')
        .update({ category_order: ordem })
        .eq('event_id', eventoId)
        .eq('category_key', category_key);
      return error;
    })
  );
  const falhou = erros.find(Boolean);
  if (falhou) throw falhou;
}

/**
 * Grava a nova ordem das AÇÕES dentro de um bloco — um update por linha.
 *
 * Um por linha, e não um `upsert` da lista inteira, porque cada ação tem que
 * passar pela policy e pelo trigger da trava por conta própria: é assim que o
 * banco recusa sozinho quem tentar remanejar o que não é dele.
 */
export async function salvarOrdemDasAcoes(
  ordens: Array<{ id: string; ordem: number }>
): Promise<void> {
  const erros = await Promise.all(
    ordens.map(async ({ id, ordem }) => {
      const { error } = await cal()
        .from('actions')
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        .update({ sort_order: ordem } as any)
        .eq('id', id);
      return error;
    })
  );
  const falhou = erros.find(Boolean);
  if (falhou) throw falhou;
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

/**
 * Apaga a etapa inteira de um evento — só o que o próprio buffet criou.
 *
 * O filtro `is_user_created` fica AQUI, e não na condição que mostra o botão:
 * quem chama isto é o caminho do usuário comum, e ação do método não é dele
 * para apagar. Com o filtro na tela, bastava alguém mudar quando o botão
 * aparece para a função voltar a levar o método junto. (O banco também recusa,
 * pelo trigger da trava; sem o filtro a exclusão inteira falharia.)
 */
export async function deleteAcoesByCategory(eventId: string, categoryKey: string): Promise<void> {
  const { error } = await cal()
    .from('actions')
    .delete()
    .eq('event_id', eventId)
    .eq('category_key', categoryKey)
    .eq('is_user_created', true);
  if (error) throw error;
}

/**
 * Apaga a etapa inteira de UM evento, método incluído — o caminho do ADMIN.
 *
 * Irmã da de cima, e separada dela de propósito. Aquela é o caminho do buffet e
 * carrega o filtro `is_user_created` como trava; esta é usada quando o admin
 * está no calendário de um buffet e quer tirar o bloco dali sem mexer no
 * calendário de mais ninguém — aí o método também sai, porque é ele quem manda
 * no método. Passar um parâmetro na outra afrouxaria a trava do buffet para
 * ganhar este caso; duas funções deixam cada regra inteira.
 *
 * Quem recusa de verdade continua sendo o banco (policy de admin + trigger).
 */
export async function deleteBlocoDoEvento(eventId: string, categoryKey: string): Promise<void> {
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
/** A sequência dos BLOCOS que o admin montou, para o mesmo evento de todo mundo. */
export async function propagateOrdemDosBlocos(eventName: string, eventDate: string, categorias: string[]) {
  await tryRpc('propagate_category_order', { _event_name: eventName, _event_date: eventDate, _ordem: categorias });
}
/**
 * A sequência das AÇÕES de um bloco. Casa por TEXTO (não há id compartilhado
 * entre calendários) e não encosta no que o buffet criou — ver a RPC.
 */
export async function propagateOrdemDasAcoes(eventName: string, eventDate: string, categoryKey: string, textos: string[]) {
  await tryRpc('propagate_action_order', { _event_name: eventName, _event_date: eventDate, _category_key: categoryKey, _ordem: textos });
}

// ── PACOTES DE AÇÕES (templates) + PROGRESSO ──

/**
 * A posição de cada ação de um pacote no evento que nasce dele, na mesma
 * ordem da lista: a etapa na ordem em que aparece no modelo (`category_order`
 * 1, 2, 3) e a ação na ordem dentro da etapa dela (`sort_order` 10, 20, 30).
 *
 * `pack` vem na ordem do modelo (sort_order, created_at), que já está em ordem
 * de entrega. Sem os números as ações nasciam com posição nula e a ordem
 * ficava por conta do `created_at`, igual para todas as do mesmo insert: quem
 * decidia era o banco. De 10 em 10 deixa buraco para a ação nova do buffet
 * entrar pelo prazo sem renumerar a etapa.
 */
export function posicoesDoPacote(
  pack: ReadonlyArray<{ category_key: string }>,
): Array<{ category_order: number; sort_order: number }> {
  const ordemDaEtapa = new Map<string, number>();
  const naEtapa = new Map<string, number>();
  return pack.map((t) => {
    if (!ordemDaEtapa.has(t.category_key)) ordemDaEtapa.set(t.category_key, ordemDaEtapa.size + 1);
    const n = (naEtapa.get(t.category_key) ?? 0) + 1;
    naEtapa.set(t.category_key, n);
    return { category_order: ordemDaEtapa.get(t.category_key)!, sort_order: n * PASSO_DA_ORDEM };
  });
}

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
    // Mesmo desempate de getTemplates: a ordem do pacote é uma só.
    .order('sort_order', { ascending: true })
    .order('created_at', { ascending: true });
  if (error) throw error;
  const list = (templates ?? []) as Array<{
    category_key: string; what_to_do: string; days_to_delivery: number | null;
    editable?: boolean; hideable?: boolean;
  }>;
  if (list.length === 0) return 0;
  // A ordem do MODELO é a ordem do checklist. Antes ela era lida (o `.order`
  // acima) e jogada fora na hora de inserir: as ações nasciam sem posição e
  // quem decidia a sequência na tela era o prazo — o mesmo prazo que muda
  // quando o buffet mexe numa data. O bloco entra na ordem em que aparece no
  // modelo; a ação, na ordem dentro do bloco dela (posicoesDoPacote).
  const posicoes = posicoesDoPacote(list);
  const acoes: ActionInsert[] = list.map((t, i) => ({
    event_id: eventId,
    user_id: userId,
    category_key: t.category_key,
    what_to_do: t.what_to_do,
    days_to_delivery: t.days_to_delivery,
    delivery_date: t.days_to_delivery != null ? computeActionDate(eventDate, t.days_to_delivery) : null,
    status: 'Pendente',
    hidden: false,
    is_user_created: false,
    category_order: posicoes[i].category_order,
    sort_order: posicoes[i].sort_order,
    // Ação padrão travada pelo admin: o usuário só muda o status.
    editable: t.editable ?? true,
    // Mesma ideia do editable, para o ocultar: o admin marca no modelo se a
    // ação é obrigatória e a ação criada já nasce sabendo.
    hideable: t.hideable ?? true,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } as any));
  const { error: errIns } = await cal().from('actions').insert(acoes);
  if (errIns) throw errIns;
  return acoes.length;
}

// ── GERENCIAR EVENTOS (admin): categorias, pacotes de ações e eventos sugeridos ──

export type DbEventCategory = { key: string; label: string; short_label: string; color: string; sort_order: number };
export type DbEventSubcategory = { id: string; category_key: string; name: string; sort_order: number };
export type DbActionTemplate = {
  id: string; event_category: string; event_subcategory: string; category_key: string;
  what_to_do: string; days_to_delivery: number | null; sort_order: number; editable: boolean;
  /** O buffet pode ocultar esta ação do checklist? (irmã de `editable`) */
  hideable: boolean;
  /**
   * Valor padrão das colunas personalizadas ({coluna_id: valor}). Quem copia
   * para a ação do evento é o gatilho `actions_valores_do_pacote` do banco, e
   * não este arquivo: são quatro caminhos que criam ação a partir do pacote.
   */
  campos_extras?: CamposExtras;
};

export async function getEventCategoriesDb(): Promise<{ cats: DbEventCategory[]; subs: DbEventSubcategory[] }> {
  const [c, s] = await Promise.all([
    cal().from('event_categories' as never).select('*').order('sort_order' as never),
    cal().from('event_subcategories' as never).select('*').order('sort_order' as never),
  ]);
  if (c.error) throw c.error;
  if (s.error) throw s.error;
  return { cats: (c.data ?? []) as unknown as DbEventCategory[], subs: (s.data ?? []) as unknown as DbEventSubcategory[] };
}

export async function upsertEventCategory(cat: DbEventCategory): Promise<void> {
  const { error } = await cal().from('event_categories' as never).upsert(cat as never, { onConflict: 'key' });
  if (error) throw error;
}
export async function deleteEventCategory(key: string): Promise<void> {
  const { error } = await cal().from('event_categories' as never).delete().eq('key' as never, key);
  if (error) throw error;
}
export async function addEventSubcategory(categoryKey: string, name: string, sortOrder: number): Promise<void> {
  const { error } = await cal().from('event_subcategories' as never)
    .insert({ category_key: categoryKey, name, sort_order: sortOrder } as never);
  if (error) throw error;
}
export async function deleteEventSubcategory(id: string): Promise<void> {
  const { error } = await cal().from('event_subcategories' as never).delete().eq('id' as never, id);
  if (error) throw error;
}

/**
 * Renomeia uma subcategoria — e arrasta junto tudo que guarda o NOME dela.
 *
 * É uma RPC, e não quatro updates daqui, porque o nome da subcategoria é texto
 * copiado em `action_templates`, `suggested_events` e `events`, sem FK nenhuma:
 * renomear só a linha-fonte deixa o pacote de ações apontando para um nome que
 * não existe mais, e o estrago é silencioso — evento novo nasce sem nenhuma
 * ação e ninguém vê erro. Quatro chamadas do PostgREST não compartilham
 * transação; uma falha no meio produz exatamente esse estado.
 *
 * Diferente das `propagate_*` (que são best-effort pelo `tryRpc`), aqui o erro
 * SOBE: renomear pela metade não pode passar batido.
 */
export async function renameEventSubcategory(
  categoryKey: string, oldName: string, newName: string,
): Promise<{ templates: number; sugeridos: number; eventos: number }> {
  // Mesmo desvio de tipagem do `tryRpc`: a RPC é nova e não está nos tipos
  // gerados do Supabase. O `as any` é no CLIENTE, não no método: `const chamar =
  // cal().rpc` solta a função do dono e ela quebra procurando `this.url`.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const cliente = cal() as any;
  const { data, error } = await cliente.rpc('renomear_subcategoria', {
    _category_key: categoryKey, _old_name: oldName, _new_name: newName,
  });
  if (error) throw error;
  return (data ?? { templates: 0, sugeridos: 0, eventos: 0 }) as unknown as
    { templates: number; sugeridos: number; eventos: number };
}

// Quantas ações-modelo existem por categoria/subcategoria ("cat|sub" -> n).
// Mostra na aba Categorias quais subcategorias ainda estão sem pacote.
export async function getTemplateCounts(): Promise<Record<string, number>> {
  const { data, error } = await cal().from('action_templates').select('event_category, event_subcategory');
  if (error) throw error;
  const counts: Record<string, number> = {};
  for (const t of (data ?? []) as Array<{ event_category: string; event_subcategory: string }>) {
    const k = `${t.event_category}|${t.event_subcategory}`;
    counts[k] = (counts[k] ?? 0) + 1;
  }
  return counts;
}

export async function getTemplates(category: string, subcategory: string): Promise<DbActionTemplate[]> {
  const { data, error } = await cal().from('action_templates')
    .select('*')
    .eq('event_category', category)
    .eq('event_subcategory', subcategory)
    // `created_at` desempata como o banco desempata ao levar a ordem do pacote
    // para os eventos (propagar_ordem_pacote): a tela e a propagação têm de ler
    // a mesma sequência.
    .order('sort_order', { ascending: true })
    .order('created_at', { ascending: true });
  if (error) throw error;
  return (data ?? []) as unknown as DbActionTemplate[];
}
/**
 * Devolve a linha gravada: a tela de pacotes põe a ação nova no cache com o id
 * de verdade, sem reler o pacote no meio de uma fila de ordem (ver
 * criarFilaDaOrdem).
 */
export async function addTemplate(t: Omit<DbActionTemplate, 'id'>): Promise<DbActionTemplate> {
  const { data, error } = await cal().from('action_templates').insert(t as never).select().single();
  if (error) throw error;
  return data as unknown as DbActionTemplate;
}
export async function updateTemplate(id: string, patch: Partial<DbActionTemplate>): Promise<void> {
  const { error } = await cal().from('action_templates').update(patch as never).eq('id', id);
  if (error) throw error;
}
export async function deleteTemplate(id: string): Promise<void> {
  const { error } = await cal().from('action_templates').delete().eq('id', id);
  if (error) throw error;
}
/**
 * Leva o cadeado do modelo para as ações JÁ criadas nos calendários.
 *
 * Sem isto, travar uma ação valia só para quem criasse evento dali para a
 * frente — nos 3.697 checklists que já existem ela continuava solta. O erro
 * SOBE (não é `tryRpc`): travar pela metade é pior do que não travar, porque
 * a tela do admin diria que travou.
 */
export async function propagarTravaDaAcao(
  categoria: string, subcategoria: string, etapa: string, oQueFazer: string,
  editable: boolean, hideable: boolean,
): Promise<number> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const cliente = cal() as any;
  const { data, error } = await cliente.rpc('propagate_trava_acao', {
    _event_category: categoria, _event_subcategory: subcategoria,
    _category_key: etapa, _what_to_do: oQueFazer,
    _editable: editable, _hideable: hideable,
  });
  if (error) throw error;
  return Number(data ?? 0);
}

// Renomeia uma etapa inteira do pacote (todas as ações daquele bloco).
export async function renameTemplateBlock(category: string, subcategory: string, oldKey: string, newKey: string): Promise<void> {
  const { error } = await cal().from('action_templates')
    .update({ category_key: newKey } as never)
    .eq('event_category', category).eq('event_subcategory', subcategory).eq('category_key', oldKey);
  if (error) throw error;
}
// Exclui uma etapa inteira do pacote.
export async function deleteTemplateBlock(category: string, subcategory: string, key: string): Promise<void> {
  const { error } = await cal().from('action_templates').delete()
    .eq('event_category', category).eq('event_subcategory', subcategory).eq('category_key', key);
  if (error) throw error;
}
// Regrava o sort_order de várias ações do pacote — usado ao mover blocos.
export async function updateTemplateOrder(updates: Array<{ id: string; sort_order: number }>): Promise<void> {
  const results = await Promise.all(updates.map((u) =>
    cal().from('action_templates').update({ sort_order: u.sort_order } as never).eq('id', u.id)));
  const failed = results.find((r) => r.error);
  if (failed?.error) throw failed.error;
}
// Idem para as ações de um evento sugerido.
export async function updateSuggestedActionOrder(updates: Array<{ id: string; sort_order: number }>): Promise<void> {
  const results = await Promise.all(updates.map((u) =>
    cal().from('suggested_event_actions' as never).update({ sort_order: u.sort_order } as never).eq('id' as never, u.id)));
  const failed = results.find((r) => r.error);
  if (failed?.error) throw failed.error;
}

// ── ORDEM DOS MODELOS (pacote, evento sugerido, tipo de operação) ──
//
// Desde 06/10/2026 a ordem que o admin monta num modelo DESCE para os eventos
// e operações que já existem (menos nas etapas que o buffet ordenou do jeito
// dele; quem decide isso é o banco, nas RPCs propagar_ordem_*). As três telas
// de modelo ordenam do mesmo jeito: o clique no cabeçalho é uma FOTO gravada
// (a ordem não fica viva, para a linha não pular enquanto se digita) e vale
// para UM bloco, sem mexer na posição dele. O que é igual nas três mora aqui.

/** O mínimo de uma ação de modelo para ordenar e renumerar. Serve às três tabelas. */
export interface AcaoDoModelo {
  id: string;
  what_to_do: string;
  days_to_delivery: number | null;
  sort_order: number;
  editable: boolean;
  hideable?: boolean;
  campos_extras?: CamposExtras;
}

type ValorDeOrdem = string | number | null;

/**
 * O valor que a célula mostra, num tipo comparável. `coluna` é uma das nativas
 * ('what_to_do', 'dias', 'editable', 'hideable') ou o id de uma personalizada.
 */
function valorNoModelo(
  a: AcaoDoModelo,
  coluna: string,
  personalizada?: { id: string; tipo: string; opcoes: string[] } | null,
): ValorDeOrdem {
  switch (coluna) {
    case 'what_to_do': return a.what_to_do?.trim() || null;
    // Crescente é a ordem do calendário: o que vence antes (mais dias antes do
    // evento) primeiro, o que é depois do evento (número negativo) no fim. Era
    // a ordem fixa que a tela usava até 06/10/2026, e passa a ser um clique.
    case 'dias': return a.days_to_delivery === null || a.days_to_delivery === undefined ? null : -a.days_to_delivery;
    // Liberada primeiro na crescente; travada ou obrigatória depois.
    case 'editable': return a.editable ? 0 : 1;
    case 'hideable': return a.editable && a.hideable ? 0 : 1;
  }
  const v = (a.campos_extras ?? {})[personalizada?.id ?? coluna];
  if (v === null || v === undefined || v === '') return null;
  if (personalizada?.tipo === 'dropdown') {
    // Lista: a ordem das opções, não o alfabeto. Valor que saiu da lista vai
    // depois das opções, ainda na frente do vazio.
    const i = personalizada.opcoes.indexOf(String(v));
    return i < 0 ? personalizada.opcoes.length : i;
  }
  if (typeof v === 'boolean') return v ? 0 : 1;
  if (typeof v === 'number') return v;
  return String(v);
}

/**
 * As ações de UM bloco de modelo na ordem de uma coluna. Vazio vai sempre para
 * o fim; empate fica na ordem em que veio (o sort do JS é estável), para o
 * segundo clique não embaralhar o que já estava arrumado.
 */
export function ordenarAcoesDoModelo<T extends AcaoDoModelo>(
  itens: readonly T[],
  coluna: string,
  direcao: 'asc' | 'desc',
  personalizada?: { id: string; tipo: string; opcoes: string[] } | null,
): T[] {
  const sinal = direcao === 'asc' ? 1 : -1;
  return [...itens].sort((a, b) => {
    const x = valorNoModelo(a, coluna, personalizada);
    const y = valorNoModelo(b, coluna, personalizada);
    if (x === null || y === null) return (x === null ? 1 : 0) - (y === null ? 1 : 0);
    const cmp = typeof x === 'number' && typeof y === 'number'
      ? x - y
      : String(x).localeCompare(String(y), 'pt-BR', { sensitivity: 'base', numeric: true });
    return sinal * cmp;
  });
}

/**
 * Os números novos de UM bloco depois de reordenado, sem tirar o bloco do lugar.
 *
 * Reaproveita os números que o bloco já tinha (em ordem crescente) na sequência
 * nova: só as linhas do bloco mudam, e o bloco continua onde estava, inclusive
 * quando os números dele se intercalam com os de outro bloco (dois modelos do
 * banco estão assim). Quando os números não servem, porque se repetem dentro
 * do bloco ou com outro bloco (o empate deixaria o desempate decidir), aí
 * renumera o modelo inteiro 1, 2, 3, na ordem da tela, como as setas de mover
 * etapa já fazem.
 *
 * `ids` é a sequência nova; as ações do bloco que não vierem nela vão para o
 * fim, na ordem atual. Devolve só as linhas que mudam (e o mapa completo, para
 * a tela mudar na hora), ou null quando não há o que gravar.
 */
export function reordenarNoBloco<T extends { id: string; sort_order: number }>(
  itens: readonly T[],
  blocoDe: (x: T) => string,
  bloco: string,
  ids: readonly string[],
): { updates: Array<{ id: string; sort_order: number }>; nova: Map<string, number> } | null {
  const ordenados = [...itens].sort((a, b) => a.sort_order - b.sort_order);
  const doBloco = ordenados.filter((x) => blocoDe(x) === bloco);
  if (doBloco.length === 0) return null;

  const porId = new Map(doBloco.map((x) => [x.id, x]));
  const pedidos = [...new Set(ids)].filter((id) => porId.has(id));
  const sequencia = [...pedidos, ...doBloco.map((x) => x.id).filter((id) => !pedidos.includes(id))];

  const nova = new Map<string, number>();
  const numeros = doBloco.map((x) => x.sort_order);
  const deFora = new Set(ordenados.filter((x) => blocoDe(x) !== bloco).map((x) => x.sort_order));
  const servem = numeros.every((n, i) => (i === 0 || n > numeros[i - 1]) && !deFora.has(n));

  if (servem) {
    ordenados.forEach((x) => nova.set(x.id, x.sort_order));
    sequencia.forEach((id, i) => nova.set(id, numeros[i]));
  } else {
    const nomes: string[] = [];
    ordenados.forEach((x) => { if (!nomes.includes(blocoDe(x))) nomes.push(blocoDe(x)); });
    let n = 1;
    for (const nome of nomes) {
      const ordemDoBloco = nome === bloco ? sequencia : ordenados.filter((x) => blocoDe(x) === nome).map((x) => x.id);
      for (const id of ordemDoBloco) nova.set(id, n++);
    }
  }

  const updates = ordenados
    .filter((x) => nova.get(x.id) !== x.sort_order)
    .map((x) => ({ id: x.id, sort_order: nova.get(x.id)! }));
  return updates.length ? { updates, nova } : null;
}

/**
 * A lista com os números de `ordem` (quem não está no mapa fica com o seu),
 * já na sequência nova. Só mexe no `sort_order`: o resto da linha (texto,
 * prazo, travas) continua o da lista, que pode ser mais novo que a foto.
 */
export function aplicarOrdem<T extends { id: string; sort_order: number }>(
  lista: readonly T[],
  ordem: ReadonlyMap<string, number>,
): T[] {
  return lista
    .map((x) => {
      const n = ordem.get(x.id);
      return n === undefined || n === x.sort_order ? x : { ...x, sort_order: n };
    })
    .sort((a, b) => a.sort_order - b.sort_order);
}

// ── A ordem de entrega nos modelos (desde 06/10/2026) ──
//
// O dono criou uma ação de 20 dias numa etapa de 45, 45, 50 e ela foi para o
// fim; perguntou por que ainda não estava arrumado. Depois pediu: "por padrão
// deixa sempre na ordem do mais recente para o mais distante as ações, mesmo
// quando ele cria um ou quando um adm cria". A regra (posicaoPelaEntrega e
// escolheuOutraColuna, em acoes-ordem.ts) vale aqui em dois momentos: a ação
// nova entra no lugar dela pelo prazo, e o prazo mudado leva a ação ao lugar
// do prazo. Vale em qualquer etapa, inclusive na que não está toda em ordem de
// entrega (até a parte 3 valia só na que já estava). A exceção é uma só: a
// seta do cabeçalho da etapa em outra coluna (ver escolheuOutraOrdem). Aí a
// nova vai para o fim e o prazo não mexe na posição.
//
// O lugar que o prazo dá fica no modelo, como o próprio prazo: nenhum dos dois
// desce aos eventos e operações que já existem. Descer só a sequência, com o
// prazo antigo lá embaixo, tirava a etapa do evento da ordem de entrega (o
// modelo A 50, B 45, C 20 com C passando a 48 virava A 50, C 20, B 45 no
// evento). Dali em diante a ação nova do buffet ia para o fim. Quando o dono
// quiser que desça, é conta de banco: cada etapa do evento pelos prazos DELA
// (como private.ordem_entrega_bloco_evento), não a sequência do modelo.

/**
 * A seta do cabeçalho diz que o admin escolheu outra ordem para a etapa nesta
 * tela: qualquer coluna que não seja a entrega crescente (a própria ordem de
 * entrega). Sem seta, a nova entra pelo prazo. É a mesma regra das telas de
 * evento e de operação (escolheuOutraColuna); nas telas de modelo o id da
 * coluna de prazo é 'dias'.
 *
 * Conta mesmo quando a ordem escolhida coincide com a de entrega (o "O que
 * fazer" que por acaso deixou 50, 45, 20): a regra não pode desfazer a ordem
 * alfabética que o admin acabou de pedir, com a seta ainda marcando a coluna.
 *
 * A seta dos modelos mora só no estado da tela (não há marca no banco para
 * modelo, como calendario.ordem_propria é para evento e operação): some ao
 * recarregar ou sair, e a etapa volta a receber a nova pelo prazo. Os "i" das
 * três telas dizem isso. Guardar a seta no navegador não resolveria: ela
 * ficaria velha quando outro admin (ou o mesmo, em outro aparelho) reordena o
 * modelo, com a seta errada no cabeçalho mandando a nova para o fim.
 */
export function escolheuOutraOrdem(seta: OrdenacaoDoBloco | null | undefined): boolean {
  return escolheuOutraColuna(seta);
}

/**
 * Onde a ação nova entra na etapa: `dias` é o prazo de cada ação da etapa na
 * ordem em que ela está, `novo` o da ação nova. Entra no lugar do prazo,
 * esteja a etapa toda em ordem de entrega ou não (posicaoPelaEntrega). Só a
 * seta do cabeçalho em outra coluna (`outraOrdem`, ver escolheuOutraOrdem) a
 * manda para o fim.
 */
export function posicaoDaAcaoNova(
  dias: ReadonlyArray<number | null | undefined>,
  novo: number | null | undefined,
  outraOrdem = false,
): number {
  return outraOrdem ? dias.length : posicaoPelaEntrega(dias, novo);
}

/**
 * O número da ação nova para ela cair na posição `posicao` da etapa (0 = topo,
 * o tamanho da etapa = fim), sem tirar a etapa do lugar.
 *
 * Antes a nova recebia o maior número do modelo mais um. Ficava no fim da
 * etapa, mas com um número depois de todas as outras etapas: a etapa passava a
 * ter números intercalados com os das seguintes, e a operação criada do tipo
 * copia o número como está. Aqui a nova entra na sequência do modelo logo ao
 * lado das ações da etapa dela: se há buraco entre as vizinhas, usa um número
 * do buraco e nada mais muda; se não há (o normal, o modelo é numerado 1, 2,
 * 3), as que vêm depois andam uma casa, e só as que precisam. Etapa que ainda
 * não existe vai para o fim do modelo, que é onde etapa nova aparece.
 *
 * Devolve o número da nova, as linhas que mudam (para abrir a vaga ANTES de
 * inserir, sem número repetido no meio do caminho) e o mapa completo das que
 * já existiam, para a tela mudar na hora.
 */
export function encaixarAcaoNova<T extends { id: string; sort_order: number }>(
  itens: readonly T[],
  blocoDe: (x: T) => string,
  bloco: string,
  posicao: number,
): { sort_order: number; updates: Array<{ id: string; sort_order: number }>; nova: Map<string, number> } {
  const ordenados = [...itens].sort((a, b) => a.sort_order - b.sort_order);
  const doBloco = ordenados.filter((x) => blocoDe(x) === bloco);
  const nova = new Map(ordenados.map((x) => [x.id, x.sort_order]));
  if (doBloco.length === 0) {
    const fim = ordenados.length ? ordenados[ordenados.length - 1].sort_order + 1 : 1;
    return { sort_order: fim, updates: [], nova };
  }

  // O lugar na sequência do modelo inteiro: logo antes da ação da etapa que a
  // nova empurra para baixo, ou logo depois da última da etapa.
  const p = Math.max(0, Math.min(Math.trunc(posicao), doBloco.length));
  const indice = p < doBloco.length
    ? ordenados.indexOf(doBloco[p])
    : ordenados.indexOf(doBloco[doBloco.length - 1]) + 1;
  // Antes da primeira linha do modelo conta como depois do zero: o número da
  // nova não fica negativo.
  const anterior = indice > 0 ? ordenados[indice - 1].sort_order : 0;
  const seguinte = indice < ordenados.length ? ordenados[indice].sort_order : null;

  if (seguinte === null) return { sort_order: anterior + 1, updates: [], nova };
  if (seguinte - anterior >= 2) {
    return { sort_order: Math.floor((anterior + seguinte) / 2), updates: [], nova };
  }

  const numero = anterior + 1;
  let ultimo = numero;
  for (const x of ordenados.slice(indice)) {
    const n = x.sort_order > ultimo ? x.sort_order : ultimo + 1;
    nova.set(x.id, n);
    ultimo = n;
  }
  const updates = ordenados
    .filter((x) => nova.get(x.id) !== x.sort_order)
    .map((x) => ({ id: x.id, sort_order: nova.get(x.id)! }));
  return { sort_order: numero, updates, nova };
}

/**
 * O prazo de uma ação de modelo mudou: a sequência nova da etapa (ids), ou null
 * quando a ação fica onde está.
 *
 * `doBloco` é a etapa na ordem atual com o prazo de ANTES da mudança. A ação
 * vai para o lugar do prazo novo (posicaoPelaEntrega entre as outras), esteja
 * a etapa toda em ordem de entrega ou não. Prazo igual ao de antes não mexe:
 * sair do campo sem mudar nada não arruma a etapa por conta própria. Linha que
 * já está no lugar do prazo novo também fica (prazo ajustado sem passar
 * ninguém, ou empatando com a vizinha, ver estaNoLugarDoPrazo): o dono já
 * reclamou de linha fugindo enquanto montava o cronograma. `outraOrdem`: a
 * seta do cabeçalho diz que o admin escolheu outra ordem (ver
 * escolheuOutraOrdem); a linha fica.
 */
export function moverPeloPrazo<T extends { id: string; days_to_delivery: number | null }>(
  doBloco: readonly T[],
  id: string,
  novoPrazo: number | null,
  outraOrdem = false,
): string[] | null {
  const indice = doBloco.findIndex((x) => x.id === id);
  if (outraOrdem || indice < 0) return null;
  if ((doBloco[indice].days_to_delivery ?? null) === (novoPrazo ?? null)) return null;
  const resto = doBloco.filter((x) => x.id !== id);
  const prazos = resto.map((x) => x.days_to_delivery);
  if (estaNoLugarDoPrazo(prazos, indice, novoPrazo)) return null;
  const ids = resto.map((x) => x.id);
  ids.splice(posicaoPelaEntrega(prazos, novoPrazo), 0, id);
  return ids;
}

/**
 * A fila das mudanças de ordem de uma tela de modelo.
 *
 * Duas coisas que o clique solto não garante:
 *   1. as gravações saem UMA DE CADA VEZ, na ordem dos cliques. Os números são
 *      absolutos e calculados sobre a tela já mudada; fora de ordem, o clique
 *      velho podia chegar por último e desfazer o novo;
 *   2. a propagação (que passa por todos os eventos do modelo) sai UMA VEZ, no
 *      fim da rajada. Três cliques seguidos nas setas eram três varreduras de
 *      todos os calendários, uma em cima da outra.
 *
 * `alvo` identifica o modelo ("pacote|cat|sub", "sugestao|id"...): trocar de
 * pacote no meio da rajada não pode deixar o primeiro sem propagar. `gravar`
 * devolve se o modelo ficou como pedido (o no-op também conta: o admin pode
 * clicar só para levar aos eventos uma ordem que o modelo já tinha). Os avisos
 * de erro são de quem chama; a fila só não deixa um erro travar a seguinte.
 *
 * Quando uma gravação falha, os cliques do MESMO modelo que ainda esperam a
 * vez não gravam: os números deles foram calculados em cima da ordem que não
 * entrou no banco, e gravá-los deixava o modelo com número repetido ou fora
 * de ordem (que a propagação levaria aos eventos). `desfazer` é de cada
 * clique (volta a ordem e a seta da tela ao que eram antes dele); a fila
 * chama o dos descartados do mais novo para o mais velho e por último o do
 * clique que falhou, e a tela fica como estava antes da primeira falha.
 *
 * `propagar` nulo: a gravação não tem o que levar aos eventos. Ou ela muda
 * números sem mudar a ordem das ações que já existiam (a ação nova que abre a
 * vaga dela), ou a ordem nova veio do prazo, que não desce (ver
 * escolheuOutraOrdem e o bloco da ordem de entrega acima). A propagação de
 * outro clique da mesma rajada continua valendo.
 */
/**
 * O aviso da ação nova que a fila descartou: uma gravação anterior do mesmo
 * modelo falhou antes da vez dela, e a vaga tinha sido calculada em cima da
 * ordem recusada. O diálogo já fechou; sem o aviso a ação sumia calada.
 */
export const ACAO_NOVA_DESCARTADA = 'A ação nova não foi adicionada porque a mudança anterior não gravou. Adicione de novo.';

export type FilaDaOrdem = (
  gravar: () => Promise<boolean>,
  alvo: string,
  propagar: (() => Promise<void>) | null,
  desfazer?: () => void,
) => Promise<void>;

export function criarFilaDaOrdem(): FilaDaOrdem {
  let fila: Promise<void> = Promise.resolve();
  let pendentes = 0;
  const aPropagar = new Map<string, () => Promise<void>>();
  const esperando: Array<{ alvo: string; desfazer?: () => void; descartado: boolean }> = [];
  const chamar = (fn?: () => void) => {
    try { fn?.(); } catch { /* desfazer a tela não pode travar a fila */ }
  };
  return function enfileirar(
    gravar: () => Promise<boolean>,
    alvo: string,
    propagar: (() => Promise<void>) | null,
    desfazer?: () => void,
  ): Promise<void> {
    pendentes += 1;
    const item = { alvo, desfazer, descartado: false };
    esperando.push(item);
    const vez = fila.then(async () => {
      esperando.splice(esperando.indexOf(item), 1);
      let gravou = false;
      if (!item.descartado) {
        try {
          gravou = await gravar();
        } catch {
          gravou = false;
        }
        if (!gravou) {
          esperando
            .filter((x) => x.alvo === alvo && !x.descartado)
            .reverse()
            .forEach((x) => { x.descartado = true; chamar(x.desfazer); });
          chamar(desfazer);
        }
      }
      pendentes -= 1;
      if (gravou && propagar) aPropagar.set(alvo, propagar);
      if (pendentes > 0) return;
      const todas = [...aPropagar.values()];
      aPropagar.clear();
      for (const p of todas) {
        try { await p(); } catch { /* o aviso é de quem chama */ }
      }
    });
    fila = vez;
    return vez;
  };
}

// Tudo que já foi escrito como etapa/ação, nos pacotes e nos eventos sugeridos.
// Alimenta os dropdowns com busca de "Etapa" e "O que fazer" para o admin
// reaproveitar o que existe em vez de redigitar (e escrever diferente).
export async function getActionCatalog(): Promise<{ etapas: string[]; acoesPorEtapa: Record<string, string[]> }> {
  const [tpl, sug] = await Promise.all([
    cal().from('action_templates').select('category_key, what_to_do'),
    cal().from('suggested_event_actions' as never).select('category_key, what_to_do'),
  ]);
  if (tpl.error) throw tpl.error;
  if (sug.error) throw sug.error;

  type Linha = { category_key: string | null; what_to_do: string | null };
  const linhas = [
    ...((tpl.data ?? []) as unknown as Linha[]),
    ...((sug.data ?? []) as unknown as Linha[]),
  ];

  const porEtapa = new Map<string, Set<string>>();
  for (const l of linhas) {
    const etapa = (l.category_key ?? '').trim();
    if (!etapa) continue;
    if (!porEtapa.has(etapa)) porEtapa.set(etapa, new Set());
    const acao = (l.what_to_do ?? '').trim();
    if (acao) porEtapa.get(etapa)!.add(acao);
  }

  const emOrdem = (a: string, b: string) => a.localeCompare(b, 'pt-BR');
  const acoesPorEtapa: Record<string, string[]> = {};
  porEtapa.forEach((acoes, etapa) => { acoesPorEtapa[etapa] = [...acoes].sort(emOrdem); });
  return { etapas: [...porEtapa.keys()].sort(emOrdem), acoesPorEtapa };
}

// Todos os eventos sugeridos (admin enxerga inclusive os ocultos).
export async function getSuggestedEventsAdmin(): Promise<DbSuggestedEvent[]> {
  const { data, error } = await cal().from('suggested_events' as never)
    .select('*').order('event_date' as never, { ascending: true });
  if (error) throw error;
  return (data ?? []) as unknown as DbSuggestedEvent[];
}
export async function addSuggestedEvent(s: Omit<DbSuggestedEvent, 'id' | 'created_at'>): Promise<DbSuggestedEvent> {
  const { data, error } = await cal().from('suggested_events' as never).insert(s as never).select().single();
  if (error) throw error;
  return data as unknown as DbSuggestedEvent;
}
export async function updateSuggestedEvent(id: string, patch: Partial<DbSuggestedEvent>): Promise<void> {
  const { error } = await cal().from('suggested_events' as never).update(patch as never).eq('id' as never, id);
  if (error) throw error;
}
export async function deleteSuggestedEvent(id: string): Promise<void> {
  const { error } = await cal().from('suggested_events' as never).delete().eq('id' as never, id);
  if (error) throw error;
}

// ── Ações padrão POR evento sugerido (ex.: a sequência própria da Páscoa) ──
export type DbSuggestedEventAction = {
  id: string; suggested_event_id: string; category_key: string; what_to_do: string;
  days_to_delivery: number | null; sort_order: number; editable: boolean;
};

export async function getSuggestedEventActions(suggId: string): Promise<DbSuggestedEventAction[]> {
  const { data, error } = await cal().from('suggested_event_actions' as never)
    .select('*')
    .eq('suggested_event_id' as never, suggId)
    // Mesmo desempate de propagar_ordem_sugestao (ver getTemplates).
    .order('sort_order' as never, { ascending: true })
    .order('created_at' as never, { ascending: true });
  if (error) throw error;
  return (data ?? []) as unknown as DbSuggestedEventAction[];
}
/** Devolve a linha gravada, pelo mesmo motivo de addTemplate. */
export async function addSuggestedEventAction(a: Omit<DbSuggestedEventAction, 'id'>): Promise<DbSuggestedEventAction> {
  const { data, error } = await cal().from('suggested_event_actions' as never).insert(a as never).select().single();
  if (error) throw error;
  return data as unknown as DbSuggestedEventAction;
}
export async function updateSuggestedEventAction(id: string, patch: Partial<DbSuggestedEventAction>): Promise<void> {
  const { error } = await cal().from('suggested_event_actions' as never).update(patch as never).eq('id' as never, id);
  if (error) throw error;
}
export async function deleteSuggestedEventAction(id: string): Promise<void> {
  const { error } = await cal().from('suggested_event_actions' as never).delete().eq('id' as never, id);
  if (error) throw error;
}

// Renomeia um BLOCO (etapa) inteiro dentro do evento sugerido.
export async function renameSuggestedBlock(suggId: string, oldKey: string, newKey: string): Promise<void> {
  const { error } = await cal().from('suggested_event_actions' as never)
    .update({ category_key: newKey } as never)
    .eq('suggested_event_id' as never, suggId)
    .eq('category_key' as never, oldKey);
  if (error) throw error;
}

// Exclui um BLOCO (etapa) inteiro do evento sugerido.
export async function deleteSuggestedBlock(suggId: string, key: string): Promise<void> {
  const { error } = await cal().from('suggested_event_actions' as never)
    .delete()
    .eq('suggested_event_id' as never, suggId)
    .eq('category_key' as never, key);
  if (error) throw error;
}

// Copia o pacote genérico da categoria para dentro do evento sugerido
// (ponto de partida para o admin personalizar). Retorna quantas copiou.
export async function importCategoryPackToSuggestion(s: DbSuggestedEvent): Promise<number> {
  if (!s.event_category || !s.event_subcategory) return 0;
  const pack = await getTemplates(s.event_category, s.event_subcategory);
  if (pack.length === 0) return 0;
  const rows = pack.map((t, i) => ({
    suggested_event_id: s.id,
    category_key: t.category_key,
    what_to_do: t.what_to_do,
    days_to_delivery: t.days_to_delivery,
    sort_order: i + 1,
    editable: t.editable,
  }));
  const { error } = await cal().from('suggested_event_actions' as never).insert(rows as never);
  if (error) throw error;
  return rows.length;
}

// Duplica um evento sugerido COM as ações próprias (nasce oculto, para ajustar
// antes de publicar). Retorna a cópia.
export async function duplicateSuggestedEvent(s: DbSuggestedEvent): Promise<DbSuggestedEvent> {
  let copia: DbSuggestedEvent | null = null;
  for (let tent = 0; tent < 5 && !copia; tent++) {
    const nome = tent === 0 ? `${s.name} (Cópia)` : `${s.name} (Cópia ${tent + 1})`;
    const { data, error } = await cal().from('suggested_events' as never).insert({
      name: nome, event_date: s.event_date, sales_potential: s.sales_potential,
      event_category: s.event_category, event_subcategory: s.event_subcategory,
      suggestion: s.suggestion, visible: false,
    } as never).select().single();
    if (error) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      if ((error as any).code === '23505') continue; // nome+data já existe: tenta o próximo
      throw error;
    }
    copia = data as unknown as DbSuggestedEvent;
  }
  if (!copia) throw new Error('Não foi possível duplicar (muitas cópias com o mesmo nome/data).');
  const acoes = await getSuggestedEventActions(s.id);
  if (acoes.length > 0) {
    const rows = acoes.map((a) => ({
      suggested_event_id: copia!.id,
      category_key: a.category_key,
      what_to_do: a.what_to_do,
      days_to_delivery: a.days_to_delivery,
      sort_order: a.sort_order,
      editable: a.editable,
    }));
    const { error } = await cal().from('suggested_event_actions' as never).insert(rows as never);
    if (error) throw error;
  }
  // As colunas criadas dentro da campanha vão junto: duplicar é partir de uma
  // campanha pronta, e sem elas a cópia nascia faltando pedaço. Uma por vez,
  // para a ordem entre elas se manter.
  const colunas = (await listarColunas(true)).filter((c) => c.suggested_event_id === s.id);
  for (const c of colunas) {
    const nova = await criarColuna({
      label: c.label, tipo: c.tipo, opcoes: c.opcoes, escopo: c.escopo, etapas: c.etapas,
      todas_etapas: c.todas_etapas, suggested_event_id: copia!.id,
    });
    if (!c.active) await atualizarColuna(nova.id, { active: false });
  }
  return copia;
}

// Pacote efetivo de um evento sugerido: as ações PRÓPRIAS dele; se não tiver,
// o pacote genérico da categoria/subcategoria.
type PackItem = {
  category_key: string; what_to_do: string; days_to_delivery: number | null;
  editable: boolean; hideable?: boolean;
};
async function getPackForSuggestion(s: DbSuggestedEvent): Promise<PackItem[]> {
  const proprias = await getSuggestedEventActions(s.id);
  if (proprias.length > 0) return proprias;
  if (s.event_category && s.event_subcategory) return getTemplates(s.event_category, s.event_subcategory);
  return [];
}

async function insertPackForEvent(eventId: string, userId: string, eventDate: string, pack: PackItem[]): Promise<number> {
  if (pack.length === 0) return 0;
  // Etapa e ação na ordem do modelo (getPackForSuggestion já lê nela); antes
  // as duas iam nulas e a ordem ficava por conta do created_at, igual em todas.
  const posicoes = posicoesDoPacote(pack);
  const acoes: ActionInsert[] = pack.map((t, i) => ({
    event_id: eventId,
    user_id: userId,
    category_key: t.category_key,
    what_to_do: t.what_to_do,
    days_to_delivery: t.days_to_delivery,
    delivery_date: t.days_to_delivery != null ? computeActionDate(eventDate, t.days_to_delivery) : null,
    status: 'Pendente',
    hidden: false,
    is_user_created: false,
    category_order: posicoes[i].category_order,
    sort_order: posicoes[i].sort_order,
    editable: t.editable ?? true,
    // Mesma ideia do editable, para o ocultar: o admin marca no modelo se a
    // ação é obrigatória e a ação criada já nasce sabendo.
    hideable: t.hideable ?? true,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } as any));
  const { error } = await cal().from('actions').insert(acoes);
  if (error) throw error;
  return acoes.length;
}

// Publica um evento sugerido: cria (desligado) para todos os usuários que ainda
// não o têm, já com o pacote de ações. Retorna quantos usuários receberam.
export async function publishSuggestedEvent(s: DbSuggestedEvent): Promise<number> {
  const owners = await getAllOwners();
  const pack = await getPackForSuggestion(s);
  // Quem JÁ TEM a campanha: pela ligação (sobrevive a renome e a troca de
  // data no catálogo) e também por nome + data. Só por nome + data, republicar
  // uma campanha renomeada DUPLICAVA o evento em todo calendário. Duas
  // consultas, e não um `.or()`: nome com vírgula ou parêntese quebra o filtro
  // `or` do PostgREST.
  const [porLigacao, porNome] = await Promise.all([
    cal().from('events').select('user_id, is_user_created').eq('suggested_event_id', s.id),
    cal().from('events').select('user_id, is_user_created').eq('name', s.name).eq('event_date', s.event_date),
  ]);
  if (porLigacao.error) throw porLigacao.error;
  if (porNome.error) throw porNome.error;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const existentes = [...((porLigacao.data ?? []) as any[]), ...((porNome.data ?? []) as any[])];
  const jaTem = new Set(existentes.filter(e => e.is_user_created !== true).map(e => e.user_id as string));
  const alvos = owners.filter((o) => !jaTem.has(o.user_id));
  if (alvos.length === 0) return 0;

  // Insere os eventos de uma vez (1 round-trip em vez de N).
  const { data: criados, error: errIns } = await cal().from('events').insert(
    alvos.map((o) => ({
      user_id: o.user_id,
      event_date: s.event_date,
      name: s.name,
      sales_potential: s.sales_potential,
      event_category: s.event_category,
      event_subcategory: s.event_subcategory,
      suggestion: s.suggestion ?? null,
      // De qual campanha do catálogo veio: é o que liga as colunas criadas
      // dentro daquela campanha (Editar ações de vendas) a esta cópia.
      suggested_event_id: s.id,
      has_actions: false,
      hidden: false,
      is_user_created: false,
    })) as never,
  ).select();
  if (errIns) throw errIns;
  const novos = (criados ?? []) as DbEvent[];

  // E as ações de todos os eventos também de uma vez, cada uma já com o lugar
  // dela: etapa e ação na ordem do modelo (ver posicoesDoPacote).
  if (pack.length > 0 && novos.length > 0) {
    const posicoes = posicoesDoPacote(pack);
    const acoes: ActionInsert[] = novos.flatMap((ev) =>
      pack.map((t, i) => ({
        event_id: ev.id,
        user_id: ev.user_id,
        category_key: t.category_key,
        what_to_do: t.what_to_do,
        days_to_delivery: t.days_to_delivery,
        delivery_date: t.days_to_delivery != null ? computeActionDate(s.event_date, t.days_to_delivery) : null,
        status: 'Pendente',
        hidden: false,
        is_user_created: false,
        category_order: posicoes[i].category_order,
        sort_order: posicoes[i].sort_order,
        editable: t.editable ?? true,
        hideable: t.hideable ?? true,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
      } as any)),
    );
    const { error: errAct } = await cal().from('actions').insert(acoes);
    if (errAct) throw errAct;
  }
  return novos.length;
}

// Oculta um evento sugerido: some APENAS para quem NÃO ligou a campanha e NÃO
// iniciou nenhuma ação (regra do admin). Quem ligou ou iniciou mantém o evento.
// Retorna de quantos usuários foi removido.
export async function hideSuggestedEventEverywhere(s: DbSuggestedEvent): Promise<number> {
  // Pela LIGAÇÃO: renomear ou mudar a data no catálogo não mexe nas cópias, e
  // por nome + data elas deixavam de ser achadas (ocultar não tirava nada).
  const { data: evs, error } = await cal().from('events')
    .select('id, has_actions, is_user_created')
    .eq('suggested_event_id', s.id);
  if (error) throw error;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const oficiais = ((evs ?? []) as any[]).filter(e => e.is_user_created !== true);
  const candidatos = oficiais.filter(e => !e.has_actions).map(e => e.id as string);
  if (candidatos.length === 0) return 0;
  const { data: acts, error: errActs } = await cal().from('actions')
    .select('event_id, status')
    .in('event_id', candidatos);
  if (errActs) throw errActs;
  const iniciados = new Set<string>();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ((acts ?? []) as any[]).forEach((a) => {
    if (a.status !== 'Pendente') iniciados.add(a.event_id as string);
  });
  const removiveis = candidatos.filter((id) => !iniciados.has(id));
  if (removiveis.length > 0) {
    const { error: errDel } = await cal().from('events').delete().in('id', removiveis);
    if (errDel) throw errDel;
  }
  return removiveis.length;
}

// Tira do calendário os eventos que o admin descontinuou e que não estão sendo
// usados (sem campanha ligada e sem nenhuma ação iniciada/concluída).
// `userId` (só admin) limpa o calendário do usuário visualizado; sem ele, o próprio.
// Retorna quantos saíram. Roda ao abrir o calendário e ao desligar uma campanha.
export async function limparSugestoesOcultas(userId?: string | null): Promise<number> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await cal().rpc('limpar_sugestoes_ocultas' as any, { p_user_id: userId ?? null } as any);
  if (error) return 0; // limpeza é best-effort: nunca quebra a tela
  return (data as number) ?? 0;
}

// EXCLUI um evento sugerido de verdade: sai do catálogo e é REMOVIDO do
// calendário de TODOS os usuários (inclusive de quem já mexeu).
export async function deleteSuggestedEventEverywhere(s: DbSuggestedEvent): Promise<number> {
  // Pela LIGAÇÃO, como em hideSuggestedEventEverywhere. A ordem importa: as
  // cópias saem ANTES da campanha, senão o SET NULL da FK apaga a ligação
  // primeiro e elas viram órfãs.
  const { data: evs, error } = await cal().from('events')
    .select('id, is_user_created')
    .eq('suggested_event_id', s.id);
  if (error) throw error;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const ids = ((evs ?? []) as any[]).filter(e => e.is_user_created !== true).map(e => e.id as string);
  if (ids.length > 0) {
    const { error: errDel } = await cal().from('events').delete().in('id', ids);
    if (errDel) throw errDel;
  }
  await deleteSuggestedEvent(s.id);
  return ids.length;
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

// O calendário-modelo agora vem do catálogo do admin (suggested_events) e as
// ações de cada evento vêm dos pacotes (action_templates) da categoria dele.
export type DbSuggestedEvent = {
  id: string; name: string; event_date: string; sales_potential: string;
  event_category: string | null; event_subcategory: string | null;
  suggestion: string | null; visible: boolean; created_at: string;
};

export async function seedIfEmpty(userId: string): Promise<boolean> {
  const { data: existentes, error: errCheck } = await cal()
    .from('events')
    .select('id')
    .eq('user_id', userId)
    .limit(1);
  if (errCheck) throw errCheck;
  if (existentes && existentes.length > 0) return false;

  // Catálogo de eventos sugeridos (RLS entrega só os visíveis a usuários comuns;
  // o admin enxerga todos, então filtramos por visible aqui também).
  const { data: sugeridos, error: errSugg } = await cal()
    .from('suggested_events' as never)
    .select('*')
    .eq('visible', true)
    .order('event_date', { ascending: true });
  if (errSugg) throw errSugg;
  const catalogo = (sugeridos ?? []) as unknown as DbSuggestedEvent[];
  if (catalogo.length === 0) return false;

  const eventosInsert: EventInsert[] = catalogo.map((s) => ({
    user_id: userId,
    event_date: s.event_date,
    name: s.name,
    sales_potential: s.sales_potential,
    event_category: s.event_category,
    event_subcategory: s.event_subcategory,
    suggestion: s.suggestion ?? null,
    // De qual campanha do catálogo veio: é o que liga as colunas criadas
    // dentro daquela campanha (Editar ações de vendas) a esta cópia.
    suggested_event_id: s.id,
    // Desabilitado por padrão, porém visível na lista: o usuário opta por
    // habilitar cada campanha (o botão "Farei campanha?" liga as ações).
    has_actions: false,
    hidden: false,
    is_user_created: false,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } as any));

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

  // Monta as ações de cada evento a partir do pacote efetivo da sugestão
  // (ações próprias do evento sugerido; senão, o pacote da categoria).
  for (const ev of (inseridos as DbEvent[])) {
    const sugestao = catalogo.find((s) => s.name === ev.name && s.event_date === ev.event_date);
    if (!sugestao) continue;
    const pack = await getPackForSuggestion(sugestao);
    await insertPackForEvent(ev.id, userId, ev.event_date, pack);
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
// Convidar, bloquear, liberar e excluir exigem privilégios de admin do
// Supabase, então rodam no servidor. Cada função valida que o chamador é o
// dono OU admin.

/**
 * O erro vira TEXTO legível, seja qual for o formato que chegou.
 *
 * O aviso da tela já apareceu como "{}": um erro-objeto serializado passa por
 * `if (j?.error)` sendo truthy sem ser string, e `new Error(objeto)` imprime
 * lixo. Aqui só sai string de verdade — objeto é vasculhado pelas chaves
 * usuais, e o que não der para ler vira o aviso genérico (com o erro cru no
 * console para diagnóstico).
 */
function mensagemDoErro(v: unknown): string {
  if (typeof v === 'string') {
    const s = v.trim();
    return s && s !== '{}' ? s : '';
  }
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    for (const k of ['error', 'message', 'msg', 'error_description']) {
      const s = o[k];
      if (typeof s === 'string' && s.trim() && s.trim() !== '{}') return s.trim();
    }
  }
  return '';
}

/**
 * O erro de uma Edge Function com o que o corpo trouxe além da frase.
 *
 * A criar-usuario recusa o endereço antes do convite (formato, erro de
 * digitação, domínio que não recebe, lista de bloqueio) e manda `codigo` e
 * `sugestao` junto do `error`. Sem carregar os dois até a tela, o Novo usuário
 * só mostrava a frase e não conseguia oferecer "usar o endereço certo".
 */
export type ErroDaFuncao = Error & { codigo?: string; sugestao?: string | null };

async function invokeMemberFn(fn: string, body: Record<string, unknown>): Promise<any> {
  const { data, error } = await supabase.functions.invoke(fn, { body });
  if (error) {
    let msg = '';
    let corpo: { codigo?: unknown; sugestao?: unknown } | null = null;
    const ctx: any = (error as any).context;
    if (ctx && typeof ctx.json === 'function') {
      try { corpo = await ctx.json(); msg = mensagemDoErro(corpo); } catch { /* corpo já lido ou não-JSON */ }
    }
    if (!msg) msg = mensagemDoErro(error.message);
    if (!msg) {
      console.error(`[${fn}] erro sem mensagem legível:`, error);
      msg = 'Falha na operação. Tente de novo.';
    }
    const erro: ErroDaFuncao = new Error(msg);
    if (corpo && typeof corpo === 'object') {
      if (typeof corpo.codigo === 'string') erro.codigo = corpo.codigo;
      if (typeof corpo.sugestao === 'string' && corpo.sugestao) erro.sugestao = corpo.sugestao;
    }
    throw erro;
  }
  const msgNoCorpo = data ? mensagemDoErro((data as any).error) : '';
  if (msgNoCorpo) throw new Error(msgNoCorpo);
  if (data && (data as any).error) {
    console.error(`[${fn}] erro sem mensagem legível no corpo:`, data);
    throw new Error('Falha na operação. Tente de novo.');
  }
  return data;
}

export const deleteMemberWithLogin = (memberId: string) =>
  invokeMemberFn('excluir-membro', { member_id: memberId });

/*
  O ACESSO DO MEMBRO (pedido do dono, 07/10/2026): ninguém cria senha para
  outra pessoa. Dar acesso é mandar um convite por e-mail (o membro cria a
  própria senha pelo link); tirar é BLOQUEAR, sem apagar a conta nem o
  calendário; liberar devolve o mesmo login, com a mesma senha. O papel inicial
  (editor) é posto pelo servidor no convite: a tela não chama mais o
  setMemberRole depois. Trocar a senha de alguém virou "enviar link para
  redefinir a senha" (sendRecoveryEmail).
*/
export const convidarMembro = (memberId: string) =>
  invokeMemberFn('criar-membro', {
    member_id: memberId,
    redirect_to: urlDaTelaDeSenha('convite', 'convite_usuario'),
  }) as Promise<{ ok: true; member_user_id: string; papel: MemberRole; convite: 'enviado' }>;

type RespostaDoBloqueio = { ok: true; member_id: string; bloqueado: boolean; ja_estava: boolean; aviso: string | null };

export const bloquearMembro = (memberId: string) =>
  invokeMemberFn('bloqueio-membro', { member_id: memberId, acao: 'bloquear' }) as Promise<RespostaDoBloqueio>;

export const liberarMembro = (memberId: string) =>
  invokeMemberFn('bloqueio-membro', { member_id: memberId, acao: 'liberar' }) as Promise<RespostaDoBloqueio>;

/**
 * Bloquear, ativar, excluir ou desfazer a exclusão de um buffet (só o admin;
 * a situacao-buffet confere no servidor). Excluir vai com `confirmar: true`,
 * que a função exige: é a segunda trava depois da frase digitada.
 */
export const mudarSituacaoDoBuffet = (ownerId: string, acao: AcaoBuffet) =>
  invokeMemberFn('situacao-buffet', {
    owner_id: ownerId,
    acao,
    ...(acao === 'excluir' ? { confirmar: true } : {}),
  }) as Promise<{
    ok: true; owner_id: string; situacao: SituacaoBuffet; apagar_em: string | null;
    ja_estava: boolean; contas_afetadas: number; aviso: string | null;
  }>;

// Editar dados. Membro: dono OU admin (sincroniza e-mail/nome do login se houver).
export const editMember = (memberId: string, data: { name: string; email: string | null }) =>
  invokeMemberFn('editar-membro', { member_id: memberId, name: data.name, email: data.email });

// Editar usuário (dono/buffet): SOMENTE admin.
export const editUser = (userId: string, data: { name: string; email: string }) =>
  invokeMemberFn('editar-usuario', { user_id: userId, name: data.name, email: data.email });

// Criar usuário (dono/buffet): SOMENTE admin. Ninguém digita senha — a pessoa
// recebe o e-mail de convite e escolhe a própria senha em /redefinir-senha.
// O grupo de acesso é obrigatório (é o que define o que ela vai enxergar).
export const criarUsuario = (data: { name: string; email: string; groupId: string }) =>
  invokeMemberFn('criar-usuario', {
    name: data.name,
    email: data.email,
    group_id: data.groupId,
    // A criar-usuario já força `origem=convite_usuario` no endereço; mandar
    // daqui também deixa o pedido certo mesmo numa versão antiga da função.
    redirect_to: urlDaTelaDeSenha('convite', 'convite_usuario'),
  }) as Promise<{ ok: true; user_id: string; grupo: string }>;

// Define o papel do membro (Fase 2). Gravado em members.permissions.role.
// Dono edita a própria equipe (RLS members_own); admin edita qualquer (members_admin).
export type MemberRole = 'leitura' | 'editor' | 'admin_equipe';
export async function setMemberRole(memberId: string, role: MemberRole): Promise<void> {
  const { error } = await cal().from('members').update({ permissions: { role } }).eq('id', memberId);
  if (error) throw error;
}

// ---------------------------------------------------------------------------
// CARGOS da equipe — "o que a pessoa FAZ" (Comercial, Marketing, Cozinha…).
//
// Nada a ver com PERMISSÃO (leitura/editor/admin da equipe), que diz o que ela
// pode mexer no sistema. Cada buffet monta a própria lista: os cinco cargos
// abaixo são só o ponto de partida de quem nunca mexeu nisso.
// ---------------------------------------------------------------------------
export type Cargo = { id: string; owner_id: string; nome: string; ordem: number };

export const CARGOS_PADRAO = ['Comercial', 'Marketing', 'Operações', 'Cozinha', 'Financeiro'];

/**
 * Lista os cargos do buffet. Na primeira vez semeia os padrões — o dono abre a
 * tela e já encontra uma lista utilizável, em vez de um campo vazio.
 */
export async function getCargos(ownerId: string): Promise<Cargo[]> {
  const ler = async () => {
    const { data, error } = await cal()
      .from('cargos')
      .select('id, owner_id, nome, ordem')
      .eq('owner_id', ownerId)
      .order('ordem', { ascending: true })
      .order('nome', { ascending: true });
    if (error) throw error;
    return (data ?? []) as Cargo[];
  };

  const atuais = await ler();
  if (atuais.length > 0) return atuais;

  // Semeia e relê. Se dois cliques chegarem juntos, o índice único derruba o
  // segundo insert — por isso o erro aqui não interrompe: a leitura seguinte
  // já traz o que o outro gravou.
  const { error } = await cal().from('cargos').insert(
    CARGOS_PADRAO.map((nome, i) => ({ owner_id: ownerId, nome, ordem: (i + 1) * 10 })),
  );
  if (error && !/duplicate key/i.test(error.message)) throw error;
  return ler();
}

export async function criarCargo(ownerId: string, nome: string): Promise<Cargo> {
  const { data, error } = await cal()
    .from('cargos')
    .insert({ owner_id: ownerId, nome: nome.trim(), ordem: 999 })
    .select('id, owner_id, nome, ordem')
    .single();
  if (error) {
    if (/duplicate key/i.test(error.message)) throw new Error('Já existe um cargo com esse nome.');
    throw error;
  }
  return data as Cargo;
}

export async function renomearCargo(cargoId: string, nome: string): Promise<void> {
  const { error } = await cal().from('cargos').update({ nome: nome.trim() }).eq('id', cargoId);
  if (error) {
    if (/duplicate key/i.test(error.message)) throw new Error('Já existe um cargo com esse nome.');
    throw error;
  }
}

/** Apagar o cargo NÃO apaga ninguém: quem estava nele fica sem cargo. */
export async function excluirCargo(cargoId: string): Promise<void> {
  const { error } = await cal().from('cargos').delete().eq('id', cargoId);
  if (error) throw error;
}

/** Classifica o membro num cargo (null = sem cargo). */
export async function setMemberCargo(memberId: string, cargoId: string | null): Promise<void> {
  const { error } = await cal().from('members').update({ cargo_id: cargoId }).eq('id', memberId);
  if (error) throw error;
}

// Envia e-mail de recuperação de senha para o endereço informado.
// Com o gancho de envio do Supabase Auth ligado, o e-mail sai do modelo
// "recuperar" de Configurações, E-mails; desligado, sai do SMTP e do modelo do
// painel do Supabase (ver docs/EMAIL-ACTIVECAMPAIGN.md).
// A tela de destino reconhece sozinha quem ainda não tem senha (marca
// `precisa_definir_senha` da conta) e mostra "Criar minha senha" nesse caso.
//
// `origem` é obrigatória de propósito: é o que a subaba Enviados mostra, e um
// botão novo que esquecesse de dizer de onde vem apareceria como "Outro".
// Envelope da lista de usuários e da equipe: 'reenvio_envelope'. O link pedido
// pela própria pessoa em Meus dados: 'meus_dados'.
//
// O ENDEREÇO É CONFERIDO ANTES (pedido do dono em 15/09/2026: evitar e-mail que
// volta). Com o gancho ligado, recuperação para endereço que não recebe responde
// "deu certo" sem mandar nada, e o admin do envelope via "enviado" para um
// endereço como fulano@regra3.local. Conferindo aqui, o motivo aparece na hora e
// o Auth nem é chamado. Só a parte sem rede (formato, domínio reservado ou de
// teste, erro de digitação): não diz nada sobre a conta existir.
export async function sendRecoveryEmail(
  email: string, origem: 'reenvio_envelope' | 'meus_dados',
): Promise<void> {
  const endereco = validarEndereco(email);
  if (!endereco.ok) {
    const erro: ErroDaFuncao = new Error(
      endereco.sugestao && endereco.motivo !== 'digitacao'
        ? `${endereco.mensagem} Talvez seja ${endereco.sugestao}.`
        : endereco.mensagem,
    );
    erro.codigo = endereco.motivo;
    erro.sugestao = endereco.sugestao ?? null;
    throw erro;
  }
  const redirectTo = urlDaTelaDeSenha(undefined, origem);
  // O endereço já normalizado (minúsculo, sem espaço nas pontas), que é como o
  // sistema grava e como a validação conferiu.
  const { error } = await supabase.auth.resetPasswordForEmail(endereco.email, { redirectTo });
  if (error) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const rateLimited = (error as any).code === 'over_email_send_rate_limit' || /rate limit/i.test(error.message);
    if (rateLimited) throw new Error('Muitos e-mails enviados agora. Aguarde alguns minutos e tente de novo.');
    throw error;
  }
}
