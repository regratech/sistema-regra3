// Grupos de acesso — o que cada tipo de cliente enxerga no sistema.
//
// O administrador cria grupos ("Organização 2026", "Todos", "Nenhum", ou
// qualquer variação) e marca em cada um as FUNCIONALIDADES liberadas. O grupo
// é do dono (buffet); os membros da equipe herdam o grupo dele e, dentro do que
// o grupo libera, o papel (leitura/editor/admin_equipe) continua mandando.
//
// O catálogo abaixo vive no código porque cada chave corresponde a uma tela
// existente. O banco guarda apenas as chaves escolhidas em cada grupo
// (calendario.access_groups.features).
import { cal } from '@/integrations/supabase/client';

export type FuncionalidadeKey =
  | 'eventos'
  | 'proximas_acoes'
  | 'operacoes'
  | 'operacoes_acoes'
  | 'crm'
  | 'financeiro'
  | 'solucoes'
  | 'meus_dados'
  | 'equipe'
  | 'assistente';

export interface Funcionalidade {
  key: FuncionalidadeKey;
  label: string;
  descricao: string;
  /** Rota principal da funcionalidade (null = não é uma tela do menu). */
  rota: string | null;
  /**
   * Funcionalidade desligada no momento: some das telas de grupo, mas a chave
   * continua aqui para não apagar o que já está gravado nos grupos quando ela
   * voltar.
   */
  oculta?: boolean;
}

export const FUNCIONALIDADES: Funcionalidade[] = [
  {
    key: 'eventos',
    label: 'Calendário',
    descricao: 'Calendário de campanhas do buffet: ver, criar e editar eventos. Inclui a lista de Próximas Ações.',
    rota: '/eventos',
  },
  {
    key: 'proximas_acoes',
    label: 'Próximas Ações',
    descricao: 'Lista de ações a executar, com responsáveis e prazos.',
    rota: '/proximas-acoes',
    // EMBUTIDA no Calendário (ver comEmbutidas): ver o calendário e executar
    // as ações dele são a mesma liberação — duas caixas era uma pegadinha.
    oculta: true,
  },
  {
    key: 'operacoes',
    label: 'Operações',
    descricao: 'Eventos fechados em execução: cadastro e checklist de cada operação. Inclui as Próximas Ações das operações.',
    rota: '/operacoes',
  },
  {
    key: 'operacoes_acoes',
    label: 'Próximas Ações (Operações)',
    descricao: 'Lista de ações das operações, com responsáveis e prazos.',
    rota: '/operacoes-acoes',
    // EMBUTIDA em Operações, pelo mesmo motivo da de cima.
    oculta: true,
  },
  {
    key: 'crm',
    label: 'CRM',
    descricao: 'Funil de leads, clientes, fornecedores e parceiros.',
    rota: '/crm',
  },
  {
    key: 'financeiro',
    // Uma chave para as três telas do módulo (painel, custos, faturamento),
    // como `crm` cobre as quatro telas do CRM: quem tem o financeiro tem o
    // ciclo inteiro — custo fixo sem faturamento não calcula nada, e vice-versa.
    label: 'Financeiro',
    descricao: 'Custos fixos, faturamento por parcela e o painel de saúde da empresa.',
    rota: '/financeiro/painel',
  },
  {
    key: 'solucoes',
    label: 'Soluções Regra 3',
    descricao: 'Vitrine de conteúdos e soluções da escola.',
    rota: '/nossas-solucoes',
  },
  {
    key: 'meus_dados',
    label: 'Meus Dados',
    descricao: 'Dados da própria conta: nome, e-mail, foto e senha.',
    rota: '/meus-dados',
  },
  {
    key: 'equipe',
    label: 'Minha Equipe',
    descricao: 'Cadastrar membros, criar logins e definir o papel de cada um.',
    rota: '/configuracoes',
  },
  {
    key: 'assistente',
    label: 'Assistente de suporte',
    descricao: 'Botão de ajuda com IA e abertura de chamados.',
    rota: null,
    oculta: true, // desligado por enquanto (ver App.tsx)
  },
];

/** As que o admin monta nos grupos — sem as desligadas. */
export const FUNCIONALIDADES_VISIVEIS = FUNCIONALIDADES.filter((f) => !f.oculta);

/**
 * As funcionalidades EMBUTIDAS: quem tem o módulo tem a lista dele junto.
 *
 * Calendário carrega as Próximas Ações; Operações carrega as Próximas Ações
 * das operações. No grupo é UMA marcação — ver o módulo e executar as ações
 * dele são a mesma liberação, e duas caixas separadas eram a pegadinha de
 * liberar a tela sem a lista (ou vice-versa). Grupos antigos que gravaram as
 * chaves avulsas continuam valendo: aqui só se ACRESCENTA.
 */
export function comEmbutidas(fns: Set<FuncionalidadeKey>): Set<FuncionalidadeKey> {
  const total = new Set(fns);
  if (total.has('eventos')) total.add('proximas_acoes');
  if (total.has('operacoes')) total.add('operacoes_acoes');
  return total;
}

export const TODAS_AS_FUNCIONALIDADES: FuncionalidadeKey[] = FUNCIONALIDADES.map((f) => f.key);

export const rotuloFuncionalidade = (key: string): string =>
  FUNCIONALIDADES.find((f) => f.key === key)?.label ?? key;

/**
 * Primeira tela que o usuário pode abrir, na ordem do catálogo. Usada depois do
 * login e na raiz do site — quem não tem "Ver Campanhas" não pode cair lá.
 */
export function rotaInicial(funcionalidades: Set<string>): string {
  const primeira = FUNCIONALIDADES.find((f) => f.rota && funcionalidades.has(f.key));
  return primeira?.rota ?? '/sem-acesso';
}

// ── Grupos (tabela calendario.access_groups) ──────────────────────────────

export interface GrupoAcesso {
  id: string;
  slug: string;
  name: string;
  description: string;
  features: FuncionalidadeKey[];
  is_system: boolean;
  is_default: boolean;
  sort_order: number;
}

/** Acesso do usuário logado, como devolvido pela RPC calendario.meu_acesso(). */
export interface Acesso {
  admin: boolean;
  grupo_id?: string | null;
  grupo: string | null;
  slug: string | null;
  funcionalidades: FuncionalidadeKey[];
}

export async function getMeuAcesso(): Promise<Acesso> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (cal() as any).rpc('meu_acesso');
  if (error) throw error;
  // Resposta nula = a chamada saiu antes de a sessão estar pronta (auth.uid()
  // ainda null). Isso NÃO é "sem acesso": tratar como tal mandaria um cliente
  // legítimo para a tela de acesso bloqueado — e o erro ficaria em cache. Erro
  // aqui faz o React Query tentar de novo.
  if (!data) throw new Error('Sessão ainda não disponível');
  return data as Acesso;
}

export async function listarGrupos(): Promise<GrupoAcesso[]> {
  const { data, error } = await cal()
    .from('access_groups' as never)
    .select('*')
    .order('sort_order', { ascending: true });
  if (error) throw error;
  return (data ?? []) as unknown as GrupoAcesso[];
}

/** Slug a partir do nome: sem acento, minúsculo e com hífens. */
export function slugify(nome: string): string {
  return nome
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '') // tira os acentos que o NFD separou
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'grupo';
}

export async function criarGrupo(input: {
  name: string;
  description?: string;
  features: FuncionalidadeKey[];
}): Promise<GrupoAcesso> {
  const base = slugify(input.name);
  const existentes = await listarGrupos();
  let slug = base;
  let n = 2;
  while (existentes.some((g) => g.slug === slug)) slug = `${base}-${n++}`;

  const { data, error } = await cal()
    .from('access_groups' as never)
    .insert({
      slug,
      name: input.name.trim(),
      description: input.description?.trim() ?? '',
      features: input.features,
      sort_order: (existentes.filter((g) => !g.is_system).length + 1) * 10,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } as any)
    .select()
    .single();
  if (error) throw error;
  return data as unknown as GrupoAcesso;
}

export async function atualizarGrupo(
  id: string,
  patch: Partial<Pick<GrupoAcesso, 'name' | 'description' | 'features'>>
): Promise<void> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { error } = await cal().from('access_groups' as never).update(patch as any).eq('id', id);
  if (error) throw error;
}

export async function excluirGrupo(id: string): Promise<void> {
  const { error } = await cal().from('access_groups' as never).delete().eq('id', id);
  if (error) throw error;
}

// ── Vínculo usuário → grupo (tabela calendario.user_access_groups) ────────

/** Mapa user_id → group_id de todos os usuários (só o admin enxerga tudo). */
export async function getGruposDosUsuarios(): Promise<Record<string, string>> {
  const { data, error } = await cal()
    .from('user_access_groups' as never)
    .select('user_id, group_id');
  if (error) throw error;
  const mapa: Record<string, string> = {};
  ((data ?? []) as unknown as Array<{ user_id: string; group_id: string }>).forEach((v) => {
    mapa[v.user_id] = v.group_id;
  });
  return mapa;
}

/** Define (ou remove, com groupId null) o grupo de um usuário. Só admin. */
export async function setGrupoDoUsuario(userId: string, groupId: string | null): Promise<void> {
  if (!groupId) {
    const { error } = await cal().from('user_access_groups' as never).delete().eq('user_id', userId);
    if (error) throw error;
    return;
  }
  const { error } = await cal()
    .from('user_access_groups' as never)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    .upsert({ user_id: userId, group_id: groupId } as any, { onConflict: 'user_id' });
  if (error) throw error;
}
