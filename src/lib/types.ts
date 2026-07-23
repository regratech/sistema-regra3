// ── Event Categories ──
export type EventCategoryKey = 'comemorativas' | 'relacionamento' | 'internas';

export interface EventCategoryDef {
  label: string;
  shortLabel: string;
  color: string;
  subcategories: string[];
}

export const EVENT_CATEGORIES: Record<EventCategoryKey, EventCategoryDef> = {
  comemorativas: {
    label: 'Ações Datas Comemorativas',
    shortLabel: 'Datas Comemorativas',
    color: '#59AFC4',
    subcategories: ['Principais', 'Facultativas'],
  },
  relacionamento: {
    label: 'Ações de Relacionamento',
    shortLabel: 'Datas de Relacionamento',
    color: '#fff170',
    subcategories: ['Workshop', 'Degustação', 'Eventos do Setor', 'Prospecção'],
  },
  internas: {
    label: 'Ações Internas',
    shortLabel: 'Datas Internas',
    color: '#F3C0F6',
    subcategories: ['Lançamento de Produto', 'Abertura de Loja'],
  },
};

export function getCategoryColor(categoryKey: string | null | undefined): string | undefined {
  if (!categoryKey) return undefined;
  return (EVENT_CATEGORIES as Record<string, EventCategoryDef>)[categoryKey]?.color;
}

export function getCategoryLabel(categoryKey: string | null | undefined): string | undefined {
  if (!categoryKey) return undefined;
  return (EVENT_CATEGORIES as Record<string, EventCategoryDef>)[categoryKey]?.label;
}

export interface Evento {
  id: string;
  dataEvento: string; // ISO date string
  nomeEvento: string;
  potencialVenda: 'Alto' | 'Médio' | 'Baixo';
  teraAcao: string;
  sugestaoAcao1: string;
  acoesAtivas: boolean;
  oculta?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Acao {
  id: string;
  eventoId: string;
  programacao: string;
  acao: string;
  diasParaAcao: number | null;
  dataDaAcao: string; // ISO date string or ''
  status: 'Iniciado' | 'Pendente' | 'Concluído';
  oculta?: boolean;
  isUserCreated?: boolean;
  createdAt: string;
  updatedAt: string;
}

export const CATEGORIES_WITH_ADD_BUTTON = [
  'Criação de cardápio exclusivo',
  'Criação da ativação de venda',
  'Produção de fotos',
  'Posts',
  'Sugestão de stories',
  'E-mail MKT',
  'Sugestão de serviços',
];

export const PROGRAMACOES_CATALOGO_KEY = 'cal-programacoes-catalogo';

export const DEFAULT_PROGRAMACOES = [
  'Criação de cardápio exclusivo',
  'Ações com cardápio já existente',
  'Criação da ativação de venda',
  'Produção de fotos',
  'Posts',
  'Sugestão de stories',
  'E-mail MKT',
  'Sugestão de serviços',
  'Início das vendas/encomendas',
];

export const FIXED_PROGRAMACOES = [
  'Criação de cardápio exclusivo',
  'Ações com cardápio já existente',
  'Criação da ativação de venda',
  'Produção de fotos',
  'Posts',
  'Sugestão de stories',
  'E-mail MKT',
  'Sugestão de serviços',
  'Início das vendas/encomendas',
];

export function getProgramacoesCatalogo(): string[] {
  try {
    const raw = localStorage.getItem(PROGRAMACOES_CATALOGO_KEY);
    if (raw) return JSON.parse(raw);
  } catch {}
  return [...DEFAULT_PROGRAMACOES];
}

export function saveProgramacoesCatalogo(items: string[]) {
  localStorage.setItem(PROGRAMACOES_CATALOGO_KEY, JSON.stringify(items));
}

export function addProgramacaoCatalogo(item: string) {
  const all = getProgramacoesCatalogo();
  if (!all.includes(item)) {
    all.push(item);
    saveProgramacoesCatalogo(all);
  }
}

export function renameProgramacaoCatalogo(oldName: string, newName: string) {
  const all = getProgramacoesCatalogo();
  const idx = all.indexOf(oldName);
  if (idx !== -1) {
    all[idx] = newName;
    saveProgramacoesCatalogo(all);
  }
}
