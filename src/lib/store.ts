import { Evento, Acao, DEFAULT_PROGRAMACOES, PROGRAMACOES_CATALOGO_KEY } from './types';
import { v4 } from './uuid';
import { format, subDays, parseISO } from 'date-fns';

const EVENTOS_KEY = 'cal-eventos';
const ACOES_KEY = 'cal-acoes';

function load<T>(key: string, fallback: T[]): T[] {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch { return fallback; }
}

function save<T>(key: string, data: T[]) {
  localStorage.setItem(key, JSON.stringify(data));
}

// EVENTOS
export function getEventos(): Evento[] { return load<Evento>(EVENTOS_KEY, []); }
export function getEvento(id: string): Evento | undefined { return getEventos().find(e => e.id === id); }

export function saveEvento(evento: Omit<Evento, 'id' | 'createdAt' | 'updatedAt'>): Evento {
  const now = new Date().toISOString();
  const newEvento: Evento = { ...evento, id: v4(), createdAt: now, updatedAt: now };
  const all = getEventos();
  all.push(newEvento);
  save(EVENTOS_KEY, all);
  return newEvento;
}

export function updateEvento(id: string, updates: Partial<Evento>): Evento | undefined {
  const all = getEventos();
  const idx = all.findIndex(e => e.id === id);
  if (idx === -1) return undefined;
  all[idx] = { ...all[idx], ...updates, updatedAt: new Date().toISOString() };
  save(EVENTOS_KEY, all);
  return all[idx];
}

export function deleteEvento(id: string) {
  save(EVENTOS_KEY, getEventos().filter(e => e.id !== id));
  save(ACOES_KEY, getAcoes().filter(a => a.eventoId !== id));
}

export function duplicateEvento(id: string): Evento | undefined {
  const evento = getEvento(id);
  if (!evento) return undefined;
  const newId = v4();
  const now = new Date().toISOString();
  const newEvento: Evento = { ...evento, id: newId, nomeEvento: `${evento.nomeEvento} (Cópia)`, oculta: false, createdAt: now, updatedAt: now };
  const all = getEventos();
  all.push(newEvento);
  save(EVENTOS_KEY, all);
  // Duplicate actions
  const acoes = getAcoesByEvento(id);
  const allAcoes = getAcoes();
  acoes.forEach(a => {
    const { id: _, ...rest } = a;
    allAcoes.push({ ...rest, id: v4(), eventoId: newId, createdAt: now, updatedAt: now });
  });
  save(ACOES_KEY, allAcoes);
  return newEvento;
}

// AÇÕES
export function getAcoes(): Acao[] { return load<Acao>(ACOES_KEY, []); }
export function getAcoesByEvento(eventoId: string): Acao[] { return getAcoes().filter(a => a.eventoId === eventoId); }

export function saveAcao(acao: Omit<Acao, 'id' | 'createdAt' | 'updatedAt'>): Acao {
  const now = new Date().toISOString();
  const newAcao: Acao = { ...acao, id: v4(), createdAt: now, updatedAt: now };
  const all = getAcoes();
  all.push(newAcao);
  save(ACOES_KEY, all);
  return newAcao;
}

export function updateAcao(id: string, updates: Partial<Acao>): Acao | undefined {
  const all = getAcoes();
  const idx = all.findIndex(a => a.id === id);
  if (idx === -1) return undefined;
  all[idx] = { ...all[idx], ...updates, updatedAt: new Date().toISOString() };
  save(ACOES_KEY, all);
  return all[idx];
}

export function deleteAcao(id: string) {
  save(ACOES_KEY, getAcoes().filter(a => a.id !== id));
}

// Helper to compute action date
function computeActionDate(eventDate: string, diasParaAcao: number): string {
  const d = subDays(parseISO(eventDate), diasParaAcao);
  return format(d, 'yyyy-MM-dd');
}

// Action template rows
function createActionsTemplate(eventoId: string, eventDate: string, now: string): Acao[] {
  const make = (programacao: string, diasParaAcao: number, acao: string): Acao => ({
    id: v4(), eventoId, programacao, acao, diasParaAcao,
    dataDaAcao: computeActionDate(eventDate, diasParaAcao),
    status: 'Pendente', createdAt: now, updatedAt: now,
  });

  return [
    // A) Criação de cardápio exclusivo
    make('Criação de cardápio exclusivo', 40, 'Definir o diferencial do cardápio'),
    make('Criação de cardápio exclusivo', 40, 'Buscar referências'),
    make('Criação de cardápio exclusivo', 39, 'Definir itens'),
    make('Criação de cardápio exclusivo', 38, 'Precificar cardápio e definir valor de venda'),
    make('Criação de cardápio exclusivo', 37, 'Cardápio Pronto'),
    // B) Criação da ativação de venda
    make('Criação da ativação de venda', 38, 'Definir os canais de comunicação'),
    make('Criação da ativação de venda', 38, 'Criação de textos'),
    make('Criação da ativação de venda', 37, 'Escolha de fotos'),
    make('Criação da ativação de venda', 37, 'Criação de artes'),
    make('Criação da ativação de venda', 30, 'Campanha pronta'),
    // C) Produção de fotos
    make('Produção de fotos', 36, 'Escolher louças e pratos'),
    make('Produção de fotos', 36, 'Escolher itens que serão fotografados'),
    make('Produção de fotos', 37, 'Alinhamento com a cozinha'),
    make('Produção de fotos', 40, 'Contratar fotógrafo (Se necessário)'),
    make('Produção de fotos', 34, 'Sessão de Fotos'),
    make('Produção de fotos', 32, 'Fotos prontas'),
    // D) Posts
    make('Posts', 30, 'Chamada para a ativação'),
    make('Posts', 28, 'Cardápio'),
    make('Posts', 27, 'Detalhes do cardápio'),
    make('Posts', 10, 'Último dia para realizar o pedido'),
    make('Posts', 8, 'Encerrando pedidos!'),
    make('Posts', 1, 'Homenagem ao dia!'),
    // E) Sugestão de stories
    make('Sugestão de stories', 38, 'Bastidores do preparo 1'),
    make('Sugestão de stories', 34, 'Bastidores do preparo 2'),
    make('Sugestão de stories', 20, 'Bastidores do preparo 3'),
    make('Sugestão de stories', 12, 'Bastidores do preparo 4'),
    make('Sugestão de stories', 8, 'Bastidores do preparo 5'),
    make('Sugestão de stories', 1, 'Bastidores do preparo 6'),
    // F) E-mail MKT
    make('E-mail MKT', 30, 'Chamada para a ativação'),
    make('E-mail MKT', 28, 'Cardápio'),
    make('E-mail MKT', 27, 'Detalhes do cardápio'),
    make('E-mail MKT', 10, 'Último dia para realizar o pedido'),
    make('E-mail MKT', 8, 'Pedidos Encerrados!'),
    make('E-mail MKT', 1, 'Homenagem ao dia!'),
    // G) Sugestão de serviços
    make('Sugestão de serviços', 0, 'Exposição em feira'),
    make('Sugestão de serviços', 0, 'Abertura da Loja no final de semana da Páscoa'),
  ];
}

const SEED_VERSION_KEY = 'cal-seed-version';
const CURRENT_SEED_VERSION = '6';

// Remove blank actions from all events
export function removeBlankActions() {
  const all = getAcoes();
  const filtered = all.filter(a => a.acao && a.acao.trim() !== '');
  save(ACOES_KEY, filtered);
}

// SEED DATA
export function seedIfEmpty() {
  const seedVersion = localStorage.getItem(SEED_VERSION_KEY);
  if (seedVersion === CURRENT_SEED_VERSION) return;

  // Clear old data and re-seed
  localStorage.removeItem(EVENTOS_KEY);
  localStorage.removeItem(ACOES_KEY);
  localStorage.setItem(SEED_VERSION_KEY, CURRENT_SEED_VERSION);
  const now = new Date().toISOString();

  // Seed programacoes catalog
  if (!localStorage.getItem(PROGRAMACOES_CATALOGO_KEY)) {
    localStorage.setItem(PROGRAMACOES_CATALOGO_KEY, JSON.stringify(DEFAULT_PROGRAMACOES));
  }

  const makeEvento = (dataEvento: string, nomeEvento: string, potencialVenda: 'Alto' | 'Médio' | 'Baixo'): Evento => ({
    id: v4(), dataEvento, nomeEvento, potencialVenda, teraAcao: '', sugestaoAcao1: '', acoesAtivas: true, createdAt: now, updatedAt: now,
  });

  const eventos: Evento[] = [
    makeEvento('2026-04-05', 'Páscoa', 'Alto'),
    makeEvento('2026-05-10', 'Dia do Fico', 'Alto'),
    makeEvento('2026-05-10', 'Dia das Mães', 'Alto'),
    makeEvento('2026-06-13', 'Festa Junina', 'Alto'),
    makeEvento('2026-08-09', 'Dia dos Pais', 'Alto'),
    makeEvento('2026-09-15', 'Dia do Cliente / Semana do Consumidor / Mês do Consumidor', 'Alto'),
    makeEvento('2026-11-27', 'Black Friday', 'Alto'),
    makeEvento('2026-12-24', 'Natal', 'Alto'),
  ];
  save(EVENTOS_KEY, eventos);

  // Create actions for ALL events using the same template
  const allAcoes: Acao[] = [];
  eventos.forEach(ev => {
    allAcoes.push(...createActionsTemplate(ev.id, ev.dataEvento, now));
  });
  save(ACOES_KEY, allAcoes);
}
