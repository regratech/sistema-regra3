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
import { differenceInCalendarDays, parseISO } from 'date-fns';
import { cal } from '@/integrations/supabase/client';

export type FuncionalidadeKey =
  | 'eventos'
  | 'proximas_acoes'
  | 'operacoes'
  | 'operacoes_acoes'
  | 'crm'
  | 'conversas'
  | 'produtos'
  | 'encomendas'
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
  /**
   * Nota que só os administradores da Regra 3 veem, no "i" da funcionalidade
   * em Grupos de acesso (ex.: a tecnologia por trás, que o buffet não precisa
   * saber).
   */
  notaAdmin?: string;
}

export const FUNCIONALIDADES: Funcionalidade[] = [
  {
    key: 'eventos',
    label: 'Calendário',
    descricao: 'Calendário de campanhas do buffet: ver, criar e editar eventos. Inclui a lista de próximas ações.',
    rota: '/eventos',
  },
  {
    key: 'proximas_acoes',
    label: 'Próximas ações',
    descricao: 'Lista de ações a executar, com responsáveis e prazos.',
    rota: '/proximas-acoes',
    // EMBUTIDA no Calendário (ver comEmbutidas): ver o calendário e executar
    // as ações dele são a mesma liberação — duas caixas era uma pegadinha.
    oculta: true,
  },
  {
    key: 'operacoes',
    label: 'Operações',
    descricao: 'Eventos fechados em execução: cadastro e checklist de cada operação. Inclui as próximas ações das operações.',
    rota: '/operacoes',
  },
  {
    key: 'operacoes_acoes',
    label: 'Próximas ações (operações)',
    descricao: 'Lista de ações das operações, com responsáveis e prazos.',
    rota: '/operacoes-acoes',
    // EMBUTIDA em Operações, pelo mesmo motivo da de cima.
    oculta: true,
  },
  {
    key: 'crm',
    // A chave continua `crm` (é ela que o banco confere para liberar os dados);
    // no menu as telas ficam em Comercial e em Cadastros.
    label: 'Comercial e cadastros',
    descricao: 'Funil de vendas, clientes, fornecedores, parceiros e equipe de evento.',
    rota: '/comercial/funil',
  },
  {
    key: 'conversas',
    // Chave própria, e não dentro de `crm`: é conversa de cliente, e o admin
    // liga nos grupos só para quem vai usar. Dentro do buffet, quem vê o quê é
    // o nível de cada pessoa (src/lib/conversas.ts), que o dono define.
    label: 'Conversas',
    descricao: 'WhatsApp do buffet: conectar o número e acompanhar as conversas ao vivo.',
    rota: '/comercial/conversas',
    // A licença da Evolution API pede que o sistema avise aos administradores
    // que ela é usada. Fica aqui, e não na tela do buffet (pedido do dono,
    // 05/10/2026: os clientes não precisam saber a tecnologia).
    notaAdmin: 'A conexão com o WhatsApp usa a Evolution API. Aviso exigido pela licença dela.',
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
    key: 'produtos',
    // Chave própria, e não dentro de `crm` nem de `financeiro`: quem cadastra
    // produto e registra preço é a cozinha e as compras. O banco confere esta
    // chave para liberar as tabelas prod_* (private.empresa_produtos). Fica
    // depois de `financeiro` no catálogo para não mudar a tela inicial de
    // quem já tem as outras.
    label: 'Produtos e preços',
    descricao: 'Produtos comprados com o preço por região, e as receitas do cardápio com porção e custo.',
    rota: '/produtos/lista',
  },
  {
    key: 'encomendas',
    label: 'Encomendas',
    descricao: 'Encomendas de Natal: pedidos, produtos, receitas e a vitrine da loja.',
    rota: '/encomendas',
  },
  {
    key: 'solucoes',
    label: 'Soluções Regra 3',
    descricao: 'Vitrine de conteúdos e soluções da escola.',
    rota: '/nossas-solucoes',
  },
  {
    key: 'meus_dados',
    label: 'Meus dados',
    descricao: 'Dados da própria conta: nome, e-mail, foto e senha.',
    rota: '/meus-dados',
  },
  {
    key: 'equipe',
    label: 'Minha equipe',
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
  funcionalidades: FuncionalidadeKey[];
  /** Todos os grupos vigentes. `funcionalidades` já é a união deles. */
  grupos?: Array<{ id: string; nome: string; slug: string; expira_em: string | null }>;
  /** O vencimento mais próximo entre os grupos — alimenta o aviso de 7 dias. */
  expira_em?: string | null;
  /** Rótulo: o grupo que abre mais. Com vários, "o grupo" não existe mais. */
  grupo_id?: string | null;
  grupo: string | null;
  slug: string | null;
  /**
   * A conta está bloqueada (07/10/2026): 'buffet' quando o buffet dela (como
   * dono ou como membro) está bloqueado ou em exclusão, 'membro' quando o
   * membro foi bloqueado um a um. Bloqueada, `funcionalidades` vem vazia.
   */
  bloqueado?: 'buffet' | 'membro' | null;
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

// ── Acesso encerrado: o recado da tela de login ───────────────────────────

export interface StatusDeAcesso {
  tem_acesso: boolean;
  motivo: 'ok' | 'admin' | 'bloqueado' | 'vencido' | 'sem_acesso' | 'sem_sessao';
  venceu_em?: string | null;
  /** Os grupos vencidos. Não vão para o recado: o nome do grupo é interno. */
  grupos?: Array<{ nome: string; venceu_em: string }>;
  /** Com motivo 'bloqueado': o buffet inteiro ou só este membro. */
  bloqueio?: 'buffet' | 'membro' | null;
}

/** Recado de quem tem o buffet bloqueado ou em exclusão (dono e equipe). */
export const RECADO_BUFFET_BLOQUEADO = 'Esta conta está bloqueada. Fale com a Regra 3.';
/** Recado do membro bloqueado um a um, pelo dono do buffet ou pelo admin. */
export const RECADO_MEMBRO_BLOQUEADO = 'Seu acesso foi bloqueado. Fale com o responsável pelo seu buffet.';
/**
 * Recado do login recusado pelo Auth (conta banida): ali não dá para saber se
 * foi o buffet ou o membro, porque a sessão nem chega a existir.
 */
export const RECADO_BLOQUEADO_NO_LOGIN =
  'Esta conta está bloqueada. Fale com a Regra 3 ou com o responsável pelo seu buffet.';

/**
 * Pergunta ao banco se a sessão vale alguma coisa.
 *
 * Chamada no instante entre o login e o logout de quem não tem mais acesso, e
 * pela vigia da sessão aberta (useVigiaDoAcesso) quando a conta fica sem tela:
 * a resposta depende de estar autenticado, então só dá para descobrir POR QUE
 * o acesso acabou enquanto a sessão existe.
 */
export async function getStatusDeAcesso(): Promise<StatusDeAcesso> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (cal() as any).rpc('meu_status_de_acesso');
  if (error) throw error;
  return data as StatusDeAcesso;
}

/**
 * O que escrever na tela de login para quem não entra. `null` = pode entrar.
 *
 * A diferença entre "venceu em 12/09" e "você não tem acesso" é a diferença
 * entre uma renovação e um chamado de suporte — por isso a data aparece, e por
 * isso o texto diz o que fazer em seguida.
 */
export function recadoDeAcessoEncerrado(status: StatusDeAcesso): string | null {
  if (status.tem_acesso) return null;

  // Estado transitório (a sessão ainda não chegou ao banco): NÃO barra. Barrar
  // por causa de uma resposta indefinida trancaria um cliente legítimo, e os
  // dados continuam protegidos pelo RLS de qualquer forma.
  if (status.motivo === 'sem_sessao') return null;

  // Bloqueio (07/10/2026): o membro bloqueado um a um fala com o dono do
  // buffet; o buffet bloqueado ou em exclusão fala com a Regra 3.
  if (status.motivo === 'bloqueado') {
    return status.bloqueio === 'membro' ? RECADO_MEMBRO_BLOQUEADO : RECADO_BUFFET_BLOQUEADO;
  }

  if (status.motivo === 'vencido') {
    // Sem nome de grupo (decisão do dono de 16/09/2026): o grupo é um nome
    // interno, e o que acabou para a pessoa é o acesso ao sistema. A data é o
    // último dia de acesso no fuso de Brasília, onde o prazo vale até o fim do
    // dia; no fuso do aparelho, 23:59 de 12/09 podia virar 13/09.
    const quando = diaEmTexto(status.venceu_em);
    return quando
      ? `Seu acesso ao sistema venceu em ${quando}. Para voltar a usar, fale com a Regra 3.`
      : 'Seu acesso ao sistema venceu. Para voltar a usar, fale com a Regra 3.';
  }

  return 'Sua conta ainda não tem acesso liberado. Fale com a Regra 3 para liberar.';
}

/** dd/mm/aaaa do dia em Brasília; null sem data ou com data inválida. */
function diaEmTexto(instante: string | null | undefined): string | null {
  if (!instante || Number.isNaN(new Date(instante).getTime())) return null;
  const [ano, mes, dia] = diaDoVencimento(instante).split('-');
  return `${dia}/${mes}/${ano}`;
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

/**
 * Um vínculo entre uma pessoa e um grupo. Uma pessoa pode ter VÁRIOS, e o que
 * ela enxerga é a UNIÃO das funcionalidades de todos os que estão vigentes —
 * produto comprado = grupo liberado, e dois produtos somam.
 */
export interface Vinculo {
  user_id: string;
  group_id: string;
  /** Instante em que deixa de valer. null = não expira. */
  data_fim: string | null;
  data_inicio: string;
  /**
   * `manual` = o admin deu (livre na tela); `guru` = veio de compra, do Guru ou
   * da Kirvano (só de leitura na tela, ver vinculoDeCompra).
   */
  origem: 'manual' | 'guru';
  origem_id: string | null;
}

export const vinculoVigente = (v: Vinculo): boolean =>
  !v.data_fim || new Date(v.data_fim).getTime() > Date.now();

/** Mapa user_id → vínculos. Só o admin enxerga os de todo mundo. */
export async function getVinculosDosUsuarios(): Promise<Record<string, Vinculo[]>> {
  const { data, error } = await cal()
    .from('user_access_groups' as never)
    .select('user_id, group_id, data_fim, data_inicio, origem, origem_id');
  if (error) throw error;
  const mapa: Record<string, Vinculo[]> = {};
  ((data ?? []) as unknown as Vinculo[]).forEach((v) => {
    (mapa[v.user_id] ??= []).push(v);
  });
  return mapa;
}

/**
 * O que a pessoa enxerga de verdade: a união das funcionalidades dos grupos
 * vigentes. Espelha `calendario.minhas_funcionalidades()` — se divergir, a
 * tela do admin mente sobre o que o cliente vê.
 *
 * Não confundir com "escolher o maior grupo": comprar o produto pequeno depois
 * do grande não pode tirar nada, e é justamente por isso que aqui se soma.
 */
export function unirFuncionalidades(
  vinculos: Vinculo[], grupos: GrupoAcesso[],
): Set<FuncionalidadeKey> {
  const porId = new Map(grupos.map((g) => [g.id, g]));
  const total = new Set<FuncionalidadeKey>();
  vinculos.filter(vinculoVigente).forEach((v) => {
    porId.get(v.group_id)?.features.forEach((f) => total.add(f));
  });
  return total;
}

/**
 * O fim do dia escolhido, no horário de São Paulo.
 *
 * "Vale até 31/12" tem que valer o 31/12 inteiro: gravar a meia-noite faria o
 * acesso morrer às 21h do dia 30 em UTC. O Brasil não tem horário de verão
 * desde 2019, então o deslocamento é fixo em -03:00 — se ele voltar, é esta
 * constante que muda.
 */
export const fimDoDiaEmSP = (dia: string): string => `${dia}T23:59:59.999-03:00`;

/** O caminho de volta: o instante gravado vira o dia para o CampoData. */
export function diaDoVencimento(dataFim: string | null): string {
  if (!dataFim) return '';
  const d = new Date(dataFim);
  // Formata no fuso de São Paulo, senão 23:59 de 31/12 aparece como 01/01.
  const [dia, mes, ano] = new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric',
  }).format(d).split('/');
  return `${ano}-${mes}-${dia}`;
}

/**
 * Dias de CALENDÁRIO, em Brasília, de hoje até o dia do vencimento: 0 = vence
 * hoje, 1 = amanhã. O prazo vale até o fim do dia, então no último dia de acesso
 * a resposta é 0. A conta antiga (horas restantes divididas por 24, arredondada
 * para cima) dizia "vence amanhã" durante o último dia inteiro e nunca "hoje"
 * (revisão de 15/09/2026, ao ligar o vencimento por oferta).
 */
export function diasDeCalendarioAte(dataFim: string, agora: Date = new Date()): number {
  return differenceInCalendarDays(parseISO(diaDoVencimento(dataFim)), parseISO(diaDoVencimento(agora.toISOString())));
}

/** Acrescenta um grupo. `dia` em aaaa-mm-dd, vazio = sem prazo. Só admin. */
export async function adicionarGrupo(
  userId: string, groupId: string, dia = '',
): Promise<void> {
  const linha = {
    user_id: userId, group_id: groupId, origem: 'manual',
    data_fim: dia ? fimDoDiaEmSP(dia) : null,
  };
  const { error } = await cal()
    .from('user_access_groups' as never)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    .insert(linha as any);
  if (error) throw error;
}

// ── Acesso de compra: só de leitura na tela ───────────────────────────────
//
// Decisão do dono de 07/10/2026 ("tira essa regra de retirado à mão e
// impossibilita isso, tem que ser pelo grupo de acesso"): o vínculo que veio de
// compra (origem 'guru') não se mexe à mão. Nem apagar, nem mudar o prazo, nem
// virar manual. Ele só muda pelo grupo e pela validade da oferta (Configurações,
// Grupos de acesso, Ofertas), por reembolso ou pela sincronização das compras.
// À mão, só o vínculo manual (a cortesia do admin).
//
// Por isso as três funções abaixo filtram `origem = 'manual'` no próprio pedido:
// a linha de compra nunca entra no delete nem no update, mesmo que alguém chame
// com o grupo errado. E o pedido devolve as linhas que mudou (`.select()`), para
// "não achou linha manual" virar erro em vez de um "deu certo" mentiroso.

/** O vínculo veio de compra (Guru ou Kirvano): só de leitura na tela. */
export const vinculoDeCompra = (v: Pick<Vinculo, 'origem'>): boolean => v.origem === 'guru';

/** Por onde o acesso de compra muda. Vai no "i" da linha e nos recados de erro. */
export const ONDE_MUDA_O_ACESSO_DE_COMPRA =
  'Acesso de compra só muda pelo grupo de acesso e pela validade da oferta, em Configurações, Grupos de acesso, Ofertas.';

/** O recado de quando o pedido não acha o acesso manual daquele grupo. */
export const ERRO_ACESSO_DE_COMPRA =
  `Nada mudou: este acesso veio de compra ou já não existe. ${ONDE_MUDA_O_ACESSO_DE_COMPRA}`;

/** O recado de quando a pessoa não tem acesso manual nenhum para tirar. */
export const ERRO_SEM_ACESSO_MANUAL =
  `Nada mudou: não há acesso dado à mão para tirar. ${ONDE_MUDA_O_ACESSO_DE_COMPRA}`;

/** Tira UM grupo dado à mão. O histórico guarda que ele existiu. */
export async function removerGrupo(userId: string, groupId: string): Promise<void> {
  const { data, error } = await cal()
    .from('user_access_groups' as never)
    .delete().eq('user_id', userId).eq('group_id', groupId).eq('origem', 'manual')
    .select('group_id');
  if (error) throw error;
  if (!data?.length) throw new Error(ERRO_ACESSO_DE_COMPRA);
}

/**
 * Tira TODOS os grupos dados à mão. Devolve quantos saíram.
 *
 * O acesso de compra continua, pelo grupo da oferta: quem só tem acesso de
 * compra não tem o que tirar aqui e o pedido vira erro.
 *
 * Antes a revogação era feita atribuindo o grupo "Nenhum" e com a união isso
 * deixou de tirar qualquer coisa: somar um grupo de zero funcionalidades não
 * subtrai nada e o admin veria "atualizado" com o cliente continuando com tudo.
 */
export async function removerTodosOsGrupos(userId: string): Promise<number> {
  const { data, error } = await cal()
    .from('user_access_groups' as never)
    .delete().eq('user_id', userId).eq('origem', 'manual')
    .select('group_id');
  if (error) throw error;
  if (!data?.length) throw new Error(ERRO_SEM_ACESSO_MANUAL);
  return data.length;
}

/**
 * Muda o prazo de um vínculo manual. `dia` vazio = passa a não expirar.
 *
 * Só a linha manual: a de compra não é tocada e continua seguindo a validade da
 * oferta. Até 07/10/2026 a linha de compra virava manual ao receber prazo aqui
 * (revisão de 15/09/2026); isso acabou com a decisão do dono de 07/10/2026.
 */
export async function definirDataFim(
  userId: string, groupId: string, dia: string,
): Promise<void> {
  const { data, error } = await cal()
    .from('user_access_groups' as never)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    .update({ data_fim: dia ? fimDoDiaEmSP(dia) : null } as any)
    .eq('user_id', userId).eq('group_id', groupId).eq('origem', 'manual')
    .select('group_id');
  if (error) throw error;
  if (!data?.length) throw new Error(ERRO_ACESSO_DE_COMPRA);
}

// ── Histórico (tabela calendario.user_access_log) ─────────────────────────

export interface EventoDeAcesso {
  id: string;
  group_id: string | null;
  grupo_slug: string | null;
  evento: 'concedido' | 'alterado' | 'removido' | 'expirado';
  origem: string | null;
  data_fim: string | null;
  data_fim_ant: string | null;
  ocorrido_em: string;
}

/** Uma conta de um grupo de acesso, da RPC `grupo_listar_usuarios`. */
export interface UsuarioDoGrupo {
  user_id: string;
  nome: string;
  email: string;
  telefone: string | null;
  origem: 'manual' | 'guru';
  data_inicio: string | null;
  /** null = sem prazo. */
  data_fim: string | null;
  vigente: boolean;
  conta_criada_em: string | null;
  /** null = nunca entrou. */
  ultimo_acesso: string | null;
  tem_senha: boolean;
  email_confirmado: boolean;
  /** Membros da equipe desta conta (herdam o grupo dela). */
  equipe: number;
  compras_pagas: number;
  ultima_compra: string | null;
  /** O endereço está na lista de bloqueio de e-mail. */
  endereco_bloqueado: boolean;
}

/**
 * As contas de um grupo (vigentes e vencidas), com as informações principais.
 * RPC porque último acesso e senha moram em auth.users (migração 20260915212000).
 */
export async function listarUsuariosDoGrupo(groupId: string): Promise<UsuarioDoGrupo[]> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (cal() as any).rpc('grupo_listar_usuarios', { p_group_id: groupId });
  if (error) throw error;
  return ((data ?? []) as UsuarioDoGrupo[]).map((u) => ({
    ...u,
    equipe: Number(u.equipe ?? 0),
    compras_pagas: Number(u.compras_pagas ?? 0),
  }));
}

/** Uma linha de "Meu acesso": um produto comprado, ou o acesso liberado à mão. */
export interface ItemDoMeuAcesso {
  tipo: 'compra' | 'manual';
  /** O produto. Nulo no acesso manual. */
  nome: string | null;
  /** Até quando vale (fim do dia). Nulo = sem prazo. */
  fim: string | null;
  /** Falso = a compra já venceu. */
  vigente: boolean;
}

/**
 * Os produtos que a própria conta comprou, com o prazo (migração
 * 20260916100000). Pedido do dono em 16/09/2026: Meus dados mostra o produto e
 * a data, não o nome do grupo de acesso. Devolve `null` enquanto a função não
 * existe no banco, para a tela cair no jeito antigo sem quebrar.
 */
export async function listarMeuAcesso(): Promise<ItemDoMeuAcesso[] | null> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (cal() as any).rpc('meu_acesso_por_compras');
  if (error) {
    if (error.code === 'PGRST202' || error.code === '42883') return null;
    throw error;
  }
  return ((data ?? []) as ItemDoMeuAcesso[]).map((i) => ({ ...i, vigente: !!i.vigente }));
}

/** A linha do tempo do acesso de uma pessoa, do mais recente para o mais antigo. */
export async function getHistoricoDoUsuario(userId: string): Promise<EventoDeAcesso[]> {
  const { data, error } = await cal()
    .from('user_access_log' as never)
    .select('id, group_id, grupo_slug, evento, origem, data_fim, data_fim_ant, ocorrido_em')
    .eq('user_id', userId)
    .order('ocorrido_em', { ascending: false })
    .limit(100);
  if (error) throw error;
  return (data ?? []) as unknown as EventoDeAcesso[];
}
