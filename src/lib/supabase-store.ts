// ⚠️ VERSÃO LOCAL (sem backend / sem login)
// Este arquivo foi adaptado para rodar 100% no navegador usando localStorage,
// mantendo exatamente a mesma API do store original que falava com o Supabase.
// Assim as páginas continuam funcionando sem precisar de conta/login.
// Para voltar a usar o Supabase, restaure a versão original deste arquivo.

import { Tables, TablesInsert } from '@/integrations/supabase/types';
import { format, subDays, parseISO } from 'date-fns';
import { v4 } from './uuid';

export type DbEvent = Tables<'events'>;
export type DbAction = Tables<'actions'>;

// Usuário local fixo (o mesmo id definido no AuthContext).
export const LOCAL_USER_ID = 'local-preview-user';

const EVENTS_KEY = 'cal-db-events';
const ACTIONS_KEY = 'cal-db-actions';
const SEED_VERSION_KEY = 'cal-db-seed-version';
const CURRENT_SEED_VERSION = '1';

// ── helpers de persistência ──
function load<T>(key: string): T[] {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T[]) : [];
  } catch {
    return [];
  }
}

function persist<T>(key: string, data: T[]) {
  localStorage.setItem(key, JSON.stringify(data));
}

function nowIso() {
  return new Date().toISOString();
}

function readEvents(): DbEvent[] {
  return load<DbEvent>(EVENTS_KEY);
}
function writeEvents(data: DbEvent[]) {
  persist(EVENTS_KEY, data);
}
function readActions(): DbAction[] {
  return load<DbAction>(ACTIONS_KEY);
}
function writeActions(data: DbAction[]) {
  persist(ACTIONS_KEY, data);
}

// ── EVENTS ──

export async function getEventos(): Promise<DbEvent[]> {
  return readEvents().sort((a, b) => a.event_date.localeCompare(b.event_date));
}

export async function getEvento(id: string): Promise<DbEvent | null> {
  return readEvents().find((e) => e.id === id) ?? null;
}

export async function saveEvento(
  evento: Omit<TablesInsert<'events'>, 'id' | 'created_at' | 'updated_at'>
): Promise<DbEvent> {
  const now = nowIso();
  const newEvento: DbEvent = {
    id: v4(),
    created_at: now,
    updated_at: now,
    event_category: null,
    event_subcategory: null,
    has_actions: true,
    hidden: false,
    is_user_created: false,
    sales_potential: 'Alto',
    suggestion: null,
    ...evento,
    user_id: evento.user_id ?? LOCAL_USER_ID,
  } as DbEvent;
  const all = readEvents();
  all.push(newEvento);
  writeEvents(all);
  return newEvento;
}

export async function updateEvento(
  id: string,
  updates: Partial<TablesInsert<'events'>>
): Promise<DbEvent | null> {
  const all = readEvents();
  const idx = all.findIndex((e) => e.id === id);
  if (idx === -1) return null;
  all[idx] = { ...all[idx], ...updates, updated_at: nowIso() } as DbEvent;
  writeEvents(all);
  return all[idx];
}

export async function deleteEvento(id: string): Promise<void> {
  writeActions(readActions().filter((a) => a.event_id !== id));
  writeEvents(readEvents().filter((e) => e.id !== id));
}

export async function duplicateEvento(id: string): Promise<DbEvent | null> {
  const evento = await getEvento(id);
  if (!evento) return null;
  const { id: _id, created_at, updated_at, ...rest } = evento;
  const newEvento = await saveEvento({ ...rest, name: `${evento.name} (Cópia)`, hidden: false });
  await cloneAcoes(id, newEvento.id);
  return newEvento;
}

export async function duplicateEventoWithName(id: string, newName: string): Promise<DbEvent | null> {
  const evento = await getEvento(id);
  if (!evento) return null;
  const { id: _id, created_at, updated_at, is_user_created, ...rest } = evento;
  const newEvento = await saveEvento({ ...rest, name: newName, hidden: false, is_user_created: true });
  await cloneAcoes(id, newEvento.id);
  return newEvento;
}

async function cloneAcoes(fromEventId: string, toEventId: string) {
  const acoes = await getAcoesByEvento(fromEventId);
  if (acoes.length === 0) return;
  const now = nowIso();
  const all = readActions();
  acoes.forEach((a) => {
    const { id: _id, created_at, updated_at, ...rest } = a;
    all.push({ ...rest, id: v4(), event_id: toEventId, created_at: now, updated_at: now } as DbAction);
  });
  writeActions(all);
}

// ── ACTIONS ──

export async function getAcoes(): Promise<DbAction[]> {
  return readActions().sort((a, b) => (b.days_to_delivery ?? 0) - (a.days_to_delivery ?? 0));
}

export async function getAcoesByEvento(eventoId: string): Promise<DbAction[]> {
  return readActions()
    .filter((a) => a.event_id === eventoId)
    .sort((a, b) => (b.days_to_delivery ?? 0) - (a.days_to_delivery ?? 0));
}

export async function saveAcao(
  acao: Omit<TablesInsert<'actions'>, 'id' | 'created_at' | 'updated_at'>
): Promise<DbAction> {
  const now = nowIso();
  const newAcao: DbAction = {
    id: v4(),
    created_at: now,
    updated_at: now,
    days_to_delivery: null,
    delivery_date: null,
    hidden: false,
    is_user_created: false,
    notes: null,
    responsible: null,
    status: 'Pendente',
    what_to_do: '',
    ...acao,
    user_id: acao.user_id ?? LOCAL_USER_ID,
  } as DbAction;
  const all = readActions();
  all.push(newAcao);
  writeActions(all);
  return newAcao;
}

export async function updateAcao(
  id: string,
  updates: Partial<TablesInsert<'actions'>>
): Promise<DbAction | null> {
  const all = readActions();
  const idx = all.findIndex((a) => a.id === id);
  if (idx === -1) return null;
  all[idx] = { ...all[idx], ...updates, updated_at: nowIso() } as DbAction;
  writeActions(all);
  return all[idx];
}

export async function deleteAcao(id: string): Promise<void> {
  writeActions(readActions().filter((a) => a.id !== id));
}

export async function deleteAcoesByCategory(eventId: string, categoryKey: string): Promise<void> {
  writeActions(
    readActions().filter((a) => !(a.event_id === eventId && a.category_key === categoryKey))
  );
}

// ── PROPAGAÇÃO ──
// No modo local (um único usuário) não há outros eventos "irmãos" para
// sincronizar, então estas funções são no-ops mantidas apenas para
// compatibilidade com as páginas que as importam.
/* eslint-disable @typescript-eslint/no-unused-vars */
export async function propagateSuggestion(_eventName: string, _eventDate: string, _suggestion: string): Promise<void> {}
export async function propagateCategory(_eventName: string, _eventDate: string, _category: string | null, _subcategory: string | null): Promise<void> {}
export async function propagateEventName(_oldName: string, _eventDate: string, _newName: string): Promise<void> {}
export async function propagateNewAction(_eventName: string, _eventDate: string, _categoryKey: string, _whatToDo: string, _daysToDelivery: number): Promise<void> {}
export async function propagateDeleteActionCategory(_eventName: string, _eventDate: string, _categoryKey: string): Promise<void> {}
export async function propagateSalesPotential(_eventName: string, _eventDate: string, _salesPotential: string): Promise<void> {}
export async function propagateHasActions(_eventName: string, _eventDate: string, _hasActions: boolean): Promise<void> {}
export async function propagateEventDate(_eventName: string, _oldDate: string, _newDate: string): Promise<void> {}
export async function propagateNewEvent(_eventId: string): Promise<void> {}
export async function propagateActionUpdate(_eventName: string, _eventDate: string, _categoryKey: string, _oldWhatToDo: string, _newWhatToDo: string, _daysToDelivery: number | null, _deliveryDate: string | null): Promise<void> {}
/* eslint-enable @typescript-eslint/no-unused-vars */

// ── SEED (dados de exemplo) ──

function computeActionDate(eventDate: string, daysToDelivery: number): string {
  return format(subDays(parseISO(eventDate), daysToDelivery), 'yyyy-MM-dd');
}

function createActionsTemplate(eventId: string, eventDate: string, userId: string): DbAction[] {
  const now = nowIso();
  const make = (categoryKey: string, daysToDelivery: number, whatToDo: string): DbAction => ({
    id: v4(),
    event_id: eventId,
    user_id: userId,
    category_key: categoryKey,
    what_to_do: whatToDo,
    days_to_delivery: daysToDelivery,
    delivery_date: computeActionDate(eventDate, daysToDelivery),
    status: 'Pendente',
    hidden: false,
    is_user_created: false,
    notes: null,
    responsible: null,
    created_at: now,
    updated_at: now,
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
  const seededVersion = localStorage.getItem(SEED_VERSION_KEY);
  const hasEvents = readEvents().length > 0;
  if (seededVersion === CURRENT_SEED_VERSION && hasEvents) return false;
  if (hasEvents) return false;

  const now = nowIso();
  const seedEvents = [
    { date: '2026-04-05', name: 'Páscoa', potential: 'Alto', category: 'comemorativas', subcategory: 'Principais' },
    { date: '2026-05-10', name: 'Dia do Fico', potential: 'Alto', category: 'comemorativas', subcategory: 'Principais' },
    { date: '2026-05-10', name: 'Dia das Mães', potential: 'Alto', category: 'comemorativas', subcategory: 'Principais' },
    { date: '2026-06-13', name: 'Festa Junina', potential: 'Alto', category: 'comemorativas', subcategory: 'Principais' },
    { date: '2026-08-09', name: 'Dia dos Pais', potential: 'Alto', category: 'comemorativas', subcategory: 'Principais' },
    { date: '2026-09-15', name: 'Dia do Cliente / Semana do Consumidor / Mês do Consumidor', potential: 'Alto', category: 'comemorativas', subcategory: 'Principais' },
    { date: '2026-11-27', name: 'Black Friday', potential: 'Alto', category: 'comemorativas', subcategory: 'Principais' },
    { date: '2026-12-24', name: 'Natal', potential: 'Alto', category: 'comemorativas', subcategory: 'Principais' },
  ];

  const events: DbEvent[] = seedEvents.map((e) => ({
    id: v4(),
    user_id: userId,
    event_date: e.date,
    name: e.name,
    sales_potential: e.potential,
    event_category: e.category,
    event_subcategory: e.subcategory,
    suggestion: null,
    has_actions: true,
    hidden: false,
    is_user_created: false,
    created_at: now,
    updated_at: now,
  }));
  writeEvents(events);

  const allActions: DbAction[] = [];
  events.forEach((ev) => {
    allActions.push(...createActionsTemplate(ev.id, ev.event_date, userId));
  });
  writeActions(allActions);

  localStorage.setItem(SEED_VERSION_KEY, CURRENT_SEED_VERSION);
  return true;
}
