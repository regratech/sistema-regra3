// Acesso ao banco do módulo OPERAÇÕES (schema calendario, tabelas operacao_*).
//
// Espelha a mecânica de Ações de Vendas: o admin padroniza blocos/ações por
// TIPO de evento (operacao_templates) e cada operação criada pelo usuário
// instancia esse pacote em operacao_acoes, com prazos contados para trás a
// partir da data do evento.
//
// O CLIENTE é o mesmo do CRM (public.dim_cliente): `cliente_id` aponta para a
// ficha única do buffet. `cliente_nome` continua sendo gravado junto, como
// cópia, porque a lista e o detalhe ainda leem dele — sai quando as duas telas
// passarem a ler pelo vínculo.
//
// O responsável ainda casa por NOME com a equipe (members), igual às ações de
// campanha. Essa é a próxima duplicação a resolver.
import { format, parseISO, subDays } from 'date-fns';
import { cal, db, supabase } from '@/integrations/supabase/client';
import type { CamposExtras, ContextoDoEvento } from './colunas-store';
import { horaFalada, partesDeBrasilia, type Compromisso, type Degustacao } from './agenda';
import { listarClientesDaDegustacao } from './crm-store';

export type StatusAcao = 'Pendente' | 'Iniciado' | 'Concluído';

/** Os três status, no formato do dropdown do app. Uma lista só para todas as
 *  telas: calendário, operações e próximas ações mostravam a mesma coisa
 *  escrita em três lugares. */
export const OPCOES_STATUS_ACAO: { value: StatusAcao; label: string }[] = [
  { value: 'Pendente',  label: 'Pendente' },
  { value: 'Iniciado',  label: 'Iniciado' },
  { value: 'Concluído', label: 'Concluído' },
];

export interface OperacaoTipo {
  key: string;
  label: string;
  /** Cor da borda do card e das etiquetas (definida pelo admin). */
  color: string;
  sort_order: number;
  active: boolean;
  /**
   * Tipo ligado a um pacote das Ações padrão do Calendário (categoria e
   * subcategoria, sempre as duas). É o caso das degustações: o checklist sai
   * do pacote, e as colunas do pacote (Função, Quando) valem na operação.
   * Nulo nos tipos comuns, que têm o padrão em operacao_templates.
   */
  pacote_categoria: string | null;
  pacote_subcategoria: string | null;
}

/**
 * Os tipos de operação que nascem da agenda comercial, um por degustação.
 *
 * Decide pela chave, e não pelo `pacote_subcategoria` do tipo, de propósito:
 * a lista e o Financeiro precisam separar a degustação antes de os tipos
 * carregarem, e a chave é fixa (o banco não deixa trocar, desligar nem apagar
 * estes dois tipos: gatilho operacao_tipo_da_agenda).
 */
export const TIPOS_DE_DEGUSTACAO: readonly string[] = ['degustacao_individual', 'degustacao_coletiva'];

export const ehTipoDeDegustacao = (tipoKey: string | null | undefined): boolean =>
  !!tipoKey && TIPOS_DE_DEGUSTACAO.includes(tipoKey);

/**
 * A operação é de uma degustação? Ela não tem cliente, valor nem negócio
 * (lead_id nulo): quem a liga à agenda é crm_degustacao.operacao_id. Por isso
 * fica fora do "A faturar" e não mostra nada de venda.
 */
export const ehOperacaoDeDegustacao = (op: Pick<Operacao, 'tipo_key'> | null | undefined): boolean =>
  ehTipoDeDegustacao(op?.tipo_key);

/**
 * As operações que viram faturamento: todas menos as de degustação.
 *
 * O filtro é de quem consome, e não da consulta: a chave ['operacoes', dono] é
 * a mesma da tela de Operações, que precisa das degustações na lista.
 */
export const operacoesQueSeFaturam = <T extends Pick<Operacao, 'tipo_key'>>(ops: T[]): T[] =>
  ops.filter((o) => !ehOperacaoDeDegustacao(o));

/**
 * O que está "A faturar": as operações que se faturam e ainda não têm
 * faturamento. A bandeja e o selo do botão contam pela mesma regra, senão o
 * número do botão prometeria um evento que a bandeja não mostra.
 */
export function operacoesAFaturar<T extends Pick<Operacao, 'id' | 'tipo_key'>>(
  ops: T[],
  receitas: Array<{ operacao_id: string | null }>,
): T[] {
  const faturadas = new Set(receitas.map((r) => r.operacao_id).filter(Boolean));
  return operacoesQueSeFaturam(ops).filter((o) => !faturadas.has(o.id));
}

/**
 * O contexto das colunas personalizadas no checklist da operação.
 *
 * O tipo decide as colunas criadas em "Editar ações de eventos"; o pacote do
 * tipo (só nas degustações) decide as colunas do pacote do Calendário, como
 * Função e Quando. Sem os tipos carregados, só vale o tipo: é melhor a coluna
 * do pacote faltar um instante do que aparecer na operação errada.
 */
export function contextoDasColunasDaOperacao(
  tipoKey: string | null | undefined,
  tipo?: Pick<OperacaoTipo, 'pacote_categoria' | 'pacote_subcategoria'> | null,
): ContextoDoEvento {
  return {
    tipoKey: tipoKey ?? null,
    categoria: tipo?.pacote_categoria ?? null,
    subcategoria: tipo?.pacote_subcategoria ?? null,
  };
}

/** Cor de fallback quando o tipo sumiu ou ainda não carregou. */
export const COR_TIPO_PADRAO = '#7D6B57';

/**
 * Paleta da marca Regra 3 — os mesmos tons das categorias do Calendário
 * (dourado, petróleo, terracota) e variações que convivem com eles. Nada de
 * azul/roxo de biblioteca: o sistema inteiro é terroso.
 */
export const CORES_SUGERIDAS = [
  '#C8912E', // dourado (marca)
  '#8A6420', // dourado escuro
  '#B26E4A', // terracota (marca)
  '#8C5638', // terracota escura
  '#3E7C86', // petróleo (marca)
  '#2C5B63', // petróleo escuro
  '#6B7F5E', // sálvia
  '#9E5B4E', // telha
  '#7D6B57', // areia escura
  '#4B5563', // grafite
];

export interface Operacao {
  id: string;
  user_id: string;
  name: string;
  event_date: string;
  tipo_key: string;
  /** Ficha do cliente no CRM (public.dim_cliente). */
  cliente_id: string | null;
  /**
   * Nome do cliente. NÃO é coluna: vem do vínculo a cada leitura. Guardar uma
   * cópia aqui faria as duas versões divergirem no dia em que alguém corrigisse
   * o nome na ficha.
   */
  cliente_nome: string;
  /** Negociação do funil que originou esta operação (public.fato_lead). */
  lead_id: string | null;
  titulo_negocio: string;
  convidados: number | null;
  valor_proposta: number | null;
  local_evento: string;
  /** Pessoa do buffet responsável (public.usuario). */
  responsavel_usuario_id: string | null;
  /** Nome dela. NÃO é coluna: vem do vínculo a cada leitura. */
  responsible: string;
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface OperacaoAcao {
  id: string;
  operacao_id: string;
  user_id: string;
  bloco: string;
  what_to_do: string;
  days_to_delivery: number | null;
  delivery_date: string | null;
  status: StatusAcao;
  /** Pessoa do buffet responsável (public.usuario). */
  responsavel_usuario_id: string | null;
  /** Nome dela. NÃO é coluna: vem do vínculo a cada leitura. */
  responsible: string;
  /** Valores das colunas personalizadas: { coluna_id: valor }. */
  campos_extras: CamposExtras;
  notes: string;
  sort_order: number;
  is_user_created: boolean;
  /** false = ação do método travada pelo admin (texto não editável pelo buffet). */
  editable: boolean;
  /** false = o admin não deixa o buffet tirar esta ação do checklist. */
  hideable: boolean;
  /** Ação escondida pelo buffet: some da fila de Próximas Ações e do andamento. */
  hidden: boolean;
}

export interface OperacaoTemplate {
  id: string;
  tipo_key: string;
  bloco: string;
  what_to_do: string;
  days_to_delivery: number | null;
  sort_order: number;
  editable: boolean;
  /** O buffet pode ocultar esta ação? (irmã de `editable`, para o ocultar) */
  hideable: boolean;
}

// Prazo da ação: N dias antes da data do evento.
export function dataDaAcao(eventDate: string, daysToDelivery: number): string {
  return format(subDays(parseISO(eventDate), daysToDelivery), 'yyyy-MM-dd');
}

/* eslint-disable @typescript-eslint/no-explicit-any */
// As tabelas operacao_* ainda não estão nos tipos gerados; o cast é local.
const t = (nome: string) => cal().from(nome as never) as any;

// ── Tipos de evento ───────────────────────────────────────────────────────

export async function getTipos(somenteAtivos = true): Promise<OperacaoTipo[]> {
  let q = t('operacao_tipos').select('*').order('sort_order', { ascending: true });
  if (somenteAtivos) q = q.eq('active', true);
  const { data, error } = await q;
  if (error) throw error;
  // O `*` já traz pacote_categoria e pacote_subcategoria. O `?? null` cobre o
  // banco ainda sem a coluna (migração 20260928120000 não aplicada): ausente
  // vira nulo, que é "tipo comum".
  return ((data ?? []) as OperacaoTipo[]).map((x) => ({
    ...x,
    pacote_categoria: x.pacote_categoria ?? null,
    pacote_subcategoria: x.pacote_subcategoria ?? null,
  }));
}

export function slugTipo(label: string): string {
  return label
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'tipo';
}

export async function addTipo(label: string): Promise<OperacaoTipo> {
  const existentes = await getTipos(false);
  const base = slugTipo(label);
  let key = base;
  let n = 2;
  while (existentes.some((x) => x.key === key)) key = `${base}-${n++}`;
  const maxOrder = Math.max(0, ...existentes.map((x) => x.sort_order));
  // Cor: a próxima da paleta que ninguém está usando (evita dois tipos iguais).
  const usadas = new Set(existentes.map((x) => x.color));
  const cor = CORES_SUGERIDAS.find((c) => !usadas.has(c)) ?? COR_TIPO_PADRAO;
  const { data, error } = await t('operacao_tipos')
    .insert({ key, label: label.trim(), color: cor, sort_order: maxOrder + 10 })
    .select()
    .single();
  if (error) throw error;
  return data as OperacaoTipo;
}

export async function updateTipo(
  key: string,
  patch: Partial<Pick<OperacaoTipo, 'label' | 'active' | 'sort_order' | 'color'>>,
): Promise<void> {
  const { error } = await t('operacao_tipos').update(patch).eq('key', key);
  if (error) throw error;
}

/** Excluir tipo: os templates dele caem juntos (cascade); operações existentes seguram (FK). */
export async function deleteTipo(key: string): Promise<void> {
  const { error } = await t('operacao_tipos').delete().eq('key', key);
  if (error) {
    if ((error as { code?: string }).code === '23503') {
      throw new Error('Há operações cadastradas com esse tipo. Desative-o em vez de excluir.');
    }
    throw error;
  }
}

// ── Operações ─────────────────────────────────────────────────────────────

/**
 * Operações visíveis. O RLS já isola por buffet — o `userId` existe para o
 * ADMIN, que enxerga todos e precisa escolher de quem quer ver (mesma lógica
 * do calendário de campanhas).
 */
export async function getOperacoes(userId?: string | null): Promise<Operacao[]> {
  let q = t('operacoes').select('*').order('event_date', { ascending: true });
  if (userId) q = q.eq('user_id', userId);
  const { data, error } = await q;
  if (error) throw error;
  return comNomeDoCliente((data ?? []) as Operacao[]);
}

export async function getOperacao(id: string): Promise<Operacao | null> {
  const { data, error } = await t('operacoes').select('*').eq('id', id).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return (await comNomeDoCliente([data as Operacao]))[0];
}

/**
 * Preenche `cliente_nome` a partir do vínculo.
 *
 * Numa segunda consulta porque o PostgREST não faz embedding entre schemas —
 * `operacoes` vive em `calendario` e `dim_cliente` em `public`. É uma consulta
 * só para a lista inteira, não uma por linha.
 */
async function comNomeDoCliente(ops: Operacao[]): Promise<Operacao[]> {
  const clientes = await nomesDe('dim_cliente', ops.map((o) => o.cliente_id));
  const pessoas = await nomesDe('usuario', ops.map((o) => o.responsavel_usuario_id));
  return ops.map((o) => ({
    ...o,
    cliente_nome: (o.cliente_id && clientes.get(o.cliente_id)) || '',
    responsible: (o.responsavel_usuario_id && pessoas.get(o.responsavel_usuario_id)) || '',
  }));
}

/** Mesma ideia para as ações: o nome do responsável vem do vínculo. */
async function comNomeDoResponsavel(acoes: OperacaoAcao[]): Promise<OperacaoAcao[]> {
  const pessoas = await nomesDe('usuario', acoes.map((a) => a.responsavel_usuario_id));
  return acoes.map((a) => ({
    ...a,
    responsible: (a.responsavel_usuario_id && pessoas.get(a.responsavel_usuario_id)) || '',
  }));
}

/** id → nome, numa consulta só para a lista inteira. */
async function nomesDe(
  tabela: 'dim_cliente' | 'usuario',
  ids: Array<string | null>,
): Promise<Map<string, string>> {
  const unicos = [...new Set(ids.filter(Boolean))] as string[];
  if (unicos.length === 0) return new Map();
  const { data } = await db().from(tabela).select('id, nome').in('id', unicos);
  return new Map(((data ?? []) as Array<{ id: string; nome: string }>).map((r) => [r.id, r.nome]));
}

// `cliente_nome` e `responsible` ficam de fora: são derivados dos vínculos,
// não colunas graváveis.
export type OperacaoInsert =
  Omit<Operacao, 'id' | 'created_at' | 'updated_at' | 'cliente_nome' | 'responsible'>;

export async function criarOperacao(payload: OperacaoInsert): Promise<Operacao> {
  /*
    TODA operação nasce de um negócio no funil — inclusive a criada direto no
    "Novo". Sem vínculo, o negócio é registrado aqui, JÁ FECHADO, com os mesmos
    dados do formulário (o funil pergunta as mesmas coisas): o funil continua
    sendo a fonte única da história da venda, e o relatório de fechados bate
    com a lista de eventos.

    Só não acontece sem cliente: no funil o cliente é obrigatório, e inventar
    uma ficha para satisfazer o vínculo seria pior que ficar sem ele. E se o
    registro falhar, a operação segue sozinha — o vínculo é desejável, não
    vital.
  */
  let leadId = payload.lead_id;
  if (!leadId && payload.cliente_id) {
    try {
      const empresaId = await empresaDoDono(payload.user_id);
      if (empresaId) {
        const { data: lead } = await db()
          .from('fato_lead')
          .insert({
            empresa_id: empresaId,
            cliente_id: payload.cliente_id,
            etapa_funil: 'fechado',
            titulo: payload.titulo_negocio || payload.name,
            valor_estimado: payload.valor_proposta,
            pax_estimado: payload.convidados,
            data_desejada: payload.event_date,
            local_evento: payload.local_evento || null,
          })
          .select('id')
          .single();
        if (lead) leadId = (lead as { id: string }).id;
      }
    } catch { /* sem vínculo, mas com operação — melhor que o contrário */ }
  }

  const { data, error } = await t('operacoes').insert({ ...payload, lead_id: leadId }).select().single();
  if (error) throw error;
  const op = data as Operacao;
  await instanciarTemplates(op);
  return op;
}

export async function updateOperacao(id: string, patch: Partial<OperacaoInsert>): Promise<Operacao> {
  const { data, error } = await t('operacoes').update(patch).eq('id', id).select().single();
  if (error) throw error;
  const op = data as Operacao;
  // Data mudou → os prazos derivados de "dias antes" andam juntos (as ações
  // com data escolhida à mão, sem days_to_delivery, ficam como estão).
  if (patch.event_date) {
    const acoes = await getAcoesDaOperacao(id);
    const updates = acoes
      .filter((a) => a.days_to_delivery !== null)
      .map((a) => ({ id: a.id, delivery_date: dataDaAcao(op.event_date, a.days_to_delivery!) }));
    for (const u of updates) {
      const { error: e } = await t('operacao_acoes').update({ delivery_date: u.delivery_date }).eq('id', u.id);
      if (e) throw e;
    }
  }
  return op;
}

export async function deleteOperacao(id: string): Promise<void> {
  /*
    O evento some DE TUDO: o faturamento vinculado vai junto (parcelas e
    recebimentos caem em cascata no banco). Receita apontando para operação
    que não existe mais era um link quebrado no Financeiro — e um número
    contando dinheiro de um evento que ninguém vê.

    O NEGÓCIO no funil fica: a venda aconteceu e é história. Sem operação,
    ele reaparece na bandeja "Do funil" — dá para recriar a operação, ou
    arrastar o cartão de volta no funil (o bloqueio de "fechado não volta"
    solta junto com a exclusão).
  */
  const { error: eReceita } = await db().from('fin_receita').delete().eq('operacao_id', id);
  if (eReceita) throw eReceita;
  const { error } = await t('operacoes').delete().eq('id', id);
  if (error) throw error;
}

/**
 * Este negócio já virou operação?
 *
 * É o que decide se o cartão FECHADO pode voltar de etapa no funil: enquanto
 * ele está só na bandeja "Do funil", desfazer o fechamento é barato — ninguém
 * começou nada. Com operação criada, já há checklist andando e faturamento
 * pendurado; voltar deixaria um "negócio em negociação" com evento em execução.
 */
export async function leadTemOperacao(leadId: string): Promise<boolean> {
  const { data, error } = await t('operacoes').select('id').eq('lead_id', leadId).limit(1);
  if (error) throw error;
  return (data ?? []).length > 0;
}

// ── Cliente: a ficha vem do CRM ───────────────────────────────────────────

/**
 * Empresa (buffet) dona da operação — é por ela que se sabe de quem são os
 * clientes.
 *
 * A ponte existe porque os dois lados isolam de formas diferentes: `operacoes`
 * por `user_id`, o cadastro de clientes por `empresa_id`. `crm_buffets()` dá o
 * mapa completo para o ADMIN, que enxerga todos os buffets; para o usuário
 * comum ela não devolve nada e caímos em `minha_empresa()`, que também cria
 * empresa/usuario na primeira visita — inclusive para quem só tem Operações e
 * nunca abriu o CRM.
 *
 * Se esta resolução errar, quem barra é o banco: o trigger
 * `operacoes_confere_empresa` recusa cliente ou negociação de outro buffet na
 * hora de gravar.
 */
export async function empresaDoDono(donoUserId: string): Promise<string | null> {
  const { data: buffets } = await db().rpc('crm_buffets');
  const achado = ((buffets ?? []) as Array<{ dono_user_id: string; empresa_id: string }>)
    .find((b) => b.dono_user_id === donoUserId);
  if (achado) return achado.empresa_id;

  // Só vale para o próprio usuário: minha_empresa() resolve pela sessão.
  const { data: sessao } = await supabase.auth.getUser();
  if (!sessao?.user) return null;

  const { data } = await db().rpc('minha_empresa');
  return (data as string) ?? null;
}

/** Um negócio FECHADO no funil, na forma que a bandeja "Do funil" precisa. */
export interface NegocioFechado {
  id: string;
  cliente_id: string | null;
  titulo: string | null;
  valor_estimado: number | null;
  pax_estimado: number | null;
  data_desejada: string | null;
  local_evento: string | null;
  /** Vem do vínculo a cada leitura, como em toda a base. */
  cliente: { nome: string } | null;
}

/**
 * Os negócios fechados da empresa — a matéria-prima da bandeja "Do funil".
 *
 * Quem decide o que ainda NÃO virou operação é a tela, cruzando com o
 * `lead_id` das operações que ela já tem na mão: uma consulta a menos, e a
 * bandeja esvazia na hora em que a operação é criada.
 */
export async function negociosFechados(empresaId: string): Promise<NegocioFechado[]> {
  const { data, error } = await db()
    .from('fato_lead')
    .select('id, cliente_id, titulo, valor_estimado, pax_estimado, data_desejada, local_evento, cliente:dim_cliente(nome)')
    .eq('empresa_id', empresaId)
    .eq('etapa_funil', 'fechado');
  if (error) throw error;
  return (data ?? []) as unknown as NegocioFechado[];
}

/** Pessoas do buffet (dono + equipe) para o campo de responsável. */
export async function getEquipeDoBuffet(
  empresaId: string,
): Promise<Array<{ id: string; nome: string; member_id: string | null }>> {
  // "member_id" liga a pessoa do CRM ao registro da equipe no calendário — é
  // por ele que se descobre o CARGO de quem é responsável por uma ação.
  //
  // Só quem tem LOGIN (auth_user_id): pessoa cadastrada só no CRM não abre o
  // sistema, então atribuir uma ação a ela criava trabalho que ninguém via.
  const { data, error } = await db()
    .from('usuario').select('id, nome, member_id')
    .eq('empresa_id', empresaId)
    .not('auth_user_id', 'is', null)
    .order('nome');
  if (error) throw error;
  return (data ?? []) as Array<{ id: string; nome: string; member_id: string | null }>;
}

/**
 * Quem sou eu dentro do buffet, como registro de pessoa.
 *
 * A permissão do editor ("só mexo no que é meu") comparava NOME com NOME. Isso
 * quebra com dois homônimos e com qualquer renomeação. Agora compara este id
 * com `responsavel_usuario_id`.
 */
export async function meuUsuarioId(): Promise<string | null> {
  const { data: sessao } = await supabase.auth.getUser();
  if (!sessao?.user) return null;
  const { data } = await db()
    .from('usuario').select('id').eq('auth_user_id', sessao.user.id).maybeSingle();
  return (data as { id: string } | null)?.id ?? null;
}

/**
 * Caminho inverso: da empresa do CRM para o dono do buffet.
 *
 * Necessário porque a operação é gravada com `user_id` (o dono), enquanto o
 * funil trabalha com `empresa_id`. Para um membro da equipe devolve o dono do
 * buffet dele, que é quem a operação deve ficar pendurada.
 */
export async function donoDaEmpresa(empresaId: string): Promise<string | null> {
  const { data: buffets } = await db().rpc('crm_buffets');
  const achado = ((buffets ?? []) as Array<{ dono_user_id: string; empresa_id: string }>)
    .find((b) => b.empresa_id === empresaId);
  return achado?.dono_user_id ?? null;
}

/** Operações de um cliente — alimenta a aba Operações na ficha do CRM. */
export async function getOperacoesDoCliente(clienteId: string): Promise<Operacao[]> {
  const { data, error } = await t('operacoes')
    .select('*').eq('cliente_id', clienteId).order('event_date', { ascending: false });
  if (error) throw error;
  return (data ?? []) as Operacao[];
}

// ── A degustação da operação (agenda comercial) ───────────────────────────
// A operação de degustação nasce pelo banco, a partir de public.crm_degustacao
// (migração 20260928120000). Quem liga as duas é crm_degustacao.operacao_id:
// a operação não guarda nada da degustação. Dia, hora, vagas e clientes moram
// na agenda; aqui só se lê.
//
// Sem o CRM, o RLS devolve vazio, sem erro: a tela tem de funcionar só com a
// operação (o tipo, a data e o checklist).

/** A degustação de uma operação, com os clientes e o nome do responsável. */
export interface DegustacaoDaOperacao {
  degustacao: Degustacao;
  /** Os compromissos dos clientes (todos os status), do mais antigo na lista. */
  clientes: Compromisso[];
  /** Nome de quem conduz a degustação. Vem do vínculo, como em toda a base. */
  responsavel: string;
}

export async function degustacaoDaOperacao(operacaoId: string): Promise<DegustacaoDaOperacao | null> {
  const { data, error } = await db()
    .from('crm_degustacao_com_vagas').select('*').eq('operacao_id', operacaoId).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const degustacao = data as Degustacao;
  const [clientes, pessoas] = await Promise.all([
    listarClientesDaDegustacao(degustacao.id),
    nomesDe('usuario', [degustacao.responsavel_usuario_id]),
  ]);
  return {
    degustacao,
    clientes,
    responsavel: (degustacao.responsavel_usuario_id && pessoas.get(degustacao.responsavel_usuario_id)) || '',
  };
}

/**
 * As degustações de várias operações numa consulta só (os cartões da lista).
 * Lista vazia não vai ao banco.
 */
export async function degustacoesDasOperacoes(operacaoIds: string[]): Promise<Degustacao[]> {
  const unicos = [...new Set(operacaoIds.filter(Boolean))];
  if (unicos.length === 0) return [];
  const { data, error } = await db()
    .from('crm_degustacao_com_vagas').select('*').in('operacao_id', unicos);
  if (error) throw error;
  return (data ?? []) as Degustacao[];
}

/** "14h", ou "14h às 16h" com o fim, sempre em Brasília. */
export function horaDaDegustacao(
  d: Pick<Degustacao, 'inicio' | 'fim'>, comFim = false,
): string {
  const inicio = horaFalada(partesDeBrasilia(d.inicio).hora);
  return comFim ? `${inicio} às ${horaFalada(partesDeBrasilia(d.fim).hora)}` : inicio;
}

/** "3 de 8 clientes": quem ocupa vaga (a confirmar, confirmado ou já com baixa) de quantas há. */
export const clientesDaDegustacaoFalados = (d: Pick<Degustacao, 'inscritos' | 'vagas'>) =>
  `${d.inscritos} de ${d.vagas} ${d.vagas === 1 ? 'cliente' : 'clientes'}`;

// ── Ações ─────────────────────────────────────────────────────────────────

export async function getAcoesDaOperacao(operacaoId: string): Promise<OperacaoAcao[]> {
  const { data, error } = await t('operacao_acoes')
    .select('*')
    .eq('operacao_id', operacaoId)
    .order('sort_order', { ascending: true })
    .order('created_at', { ascending: true });
  if (error) throw error;
  return comNomeDoResponsavel((data ?? []) as OperacaoAcao[]);
}

/** Todas as ações visíveis (RLS escopa) — Próximas Ações e barras de andamento.
 *  `userId` recorta por buffet, para o admin escolher de quem ver. */
export async function getTodasAcoes(userId?: string | null): Promise<OperacaoAcao[]> {
  let q = t('operacao_acoes')
    .select('*')
    .order('delivery_date', { ascending: true, nullsFirst: false });
  if (userId) q = q.eq('user_id', userId);
  const { data, error } = await q;
  if (error) throw error;
  return comNomeDoResponsavel((data ?? []) as OperacaoAcao[]);
}

export async function addAcao(
  // `responsible` fora: é o nome derivado do vínculo, não coluna.
  // `campos_extras` opcional: o banco já nasce com '{}'.
  a: Omit<OperacaoAcao, 'id' | 'sort_order' | 'editable' | 'hideable' | 'hidden' | 'responsible' | 'campos_extras'>
    & { sort_order?: number; editable?: boolean; hideable?: boolean; hidden?: boolean; campos_extras?: OperacaoAcao['campos_extras'] },
): Promise<OperacaoAcao> {
  // Ação criada pelo buffet é dele: nasce editável. Travar é decisão do admin,
  // e só vale para o que vem do padrão do tipo.
  const { data, error } = await t('operacao_acoes')
    .insert({ editable: true, hideable: true, hidden: false, ...a })
    .select().single();
  if (error) throw error;
  return data as OperacaoAcao;
}

export async function updateAcao(id: string, patch: Partial<OperacaoAcao>): Promise<void> {
  // `.select()` não é enfeite: UPDATE recusado pela RLS NÃO devolve erro, devolve
  // ZERO LINHAS. Sem conferir isso, a tela ficava mostrando a edição otimista de
  // algo que o banco nunca gravou — o cartão "andava" e voltava ao recarregar,
  // sem nenhum aviso. A gêmea das campanhas já fazia esta conferência
  // (`updateAcao` em supabase-store.ts); aqui faltava.
  const { data, error } = await t('operacao_acoes')
    .update(patch).eq('id', id).select().maybeSingle();
  if (error) throw error;
  // Zero linhas = a RLS barrou, ou a ação foi apagada por outra pessoa. Levantar
  // erro é o que deixa quem chamou desfazer o otimista e avisar.
  if (!data) throw new Error('Não foi possível alterar esta ação (sem permissão ou ela já não existe).');
}

export async function deleteAcao(id: string): Promise<void> {
  const { error } = await t('operacao_acoes').delete().eq('id', id);
  if (error) throw error;
}

/**
 * Esconde (ou mostra) o bloco inteiro de uma operação, de uma vez.
 *
 * `ids` limita o alcance às ações que quem clicou pode realmente ocultar. Sem
 * isso o update pegava tudo por (operação, bloco) — inclusive a ação que o
 * admin travou, que é justamente a que não pode sumir do checklist.
 */
export async function ocultarBloco(
  operacaoId: string, bloco: string, oculto: boolean, ids?: string[],
): Promise<void> {
  let q = t('operacao_acoes')
    .update({ hidden: oculto })
    .eq('operacao_id', operacaoId)
    .eq('bloco', bloco);
  if (ids) q = q.in('id', ids);
  const { error } = await q;
  if (error) throw error;
}

// ── Templates (admin) ─────────────────────────────────────────────────────

export async function getTemplates(tipoKey: string): Promise<OperacaoTemplate[]> {
  const { data, error } = await t('operacao_templates')
    .select('*')
    .eq('tipo_key', tipoKey)
    .order('sort_order', { ascending: true })
    .order('created_at', { ascending: true });
  if (error) throw error;
  return (data ?? []) as OperacaoTemplate[];
}

/** Quantas ações padrão cada tipo tem (mostrado na lista de tipos do admin). */
export async function getTemplateCountsPorTipo(): Promise<Record<string, number>> {
  const { data, error } = await t('operacao_templates').select('tipo_key');
  if (error) throw error;
  const mapa: Record<string, number> = {};
  ((data ?? []) as Array<{ tipo_key: string }>).forEach((r) => {
    mapa[r.tipo_key] = (mapa[r.tipo_key] ?? 0) + 1;
  });
  return mapa;
}

export async function addTemplate(
  tpl: Omit<OperacaoTemplate, 'id' | 'editable' | 'hideable'> & { editable?: boolean; hideable?: boolean },
): Promise<void> {
  const { error } = await t('operacao_templates').insert({ editable: true, hideable: true, ...tpl });
  if (error) throw error;
}

/** Reordena as etapas (blocos) trocando as faixas de sort_order das ações. */
export async function moverBloco(
  itens: Array<{ id: string; bloco: string; sort_order: number }>,
  bloco: string,
  direcao: -1 | 1,
  tabela: 'operacao_templates' | 'operacao_acoes',
): Promise<void> {
  const ordenados = [...itens].sort((a, b) => a.sort_order - b.sort_order);
  const nomes: string[] = [];
  ordenados.forEach((x) => { if (!nomes.includes(x.bloco)) nomes.push(x.bloco); });
  const i = nomes.indexOf(bloco);
  const j = i + direcao;
  if (i < 0 || j < 0 || j >= nomes.length) return;
  [nomes[i], nomes[j]] = [nomes[j], nomes[i]];

  // Renumera tudo na nova ordem dos blocos, mantendo a ordem interna de cada um.
  let n = 1;
  const novos: Array<{ id: string; sort_order: number }> = [];
  for (const nome of nomes) {
    for (const x of ordenados) if (x.bloco === nome) novos.push({ id: x.id, sort_order: n++ });
  }
  const mudou = novos.filter((x) => itens.find((o) => o.id === x.id)?.sort_order !== x.sort_order);
  for (const u of mudou) {
    const { error } = await t(tabela).update({ sort_order: u.sort_order }).eq('id', u.id);
    if (error) throw error;
  }
}

export async function updateTemplate(id: string, patch: Partial<OperacaoTemplate>): Promise<void> {
  const { error } = await t('operacao_templates').update(patch).eq('id', id);
  if (error) throw error;
}

/**
 * Leva o cadeado do modelo para as ações JÁ criadas nas operações.
 *
 * Irmã de `propagarTravaDaAcao` (calendário). Sem ela, virar o interruptor
 * valia só para operação nova, e as 60 ações de método que já existem ficavam
 * com o valor antigo.
 */
export async function propagarTravaDaOperacao(
  tipoKey: string, bloco: string, oQueFazer: string,
  editable: boolean, hideable: boolean,
): Promise<number> {
  const cliente = cal() as ReturnType<typeof cal> & {
    rpc: (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>;
  };
  const { data, error } = await cliente.rpc('propagate_trava_operacao', {
    _tipo_key: tipoKey, _bloco: bloco, _what_to_do: oQueFazer,
    _editable: editable, _hideable: hideable,
  });
  if (error) throw error;
  return Number(data ?? 0);
}

export async function deleteTemplate(id: string): Promise<void> {
  const { error } = await t('operacao_templates').delete().eq('id', id);
  if (error) throw error;
}

export async function renameBloco(tipoKey: string, de: string, para: string): Promise<void> {
  const { error } = await t('operacao_templates').update({ bloco: para }).eq('tipo_key', tipoKey).eq('bloco', de);
  if (error) throw error;
}

export async function deleteBloco(tipoKey: string, bloco: string): Promise<void> {
  const { error } = await t('operacao_templates').delete().eq('tipo_key', tipoKey).eq('bloco', bloco);
  if (error) throw error;
}

// ── Instanciação: operação nova recebe o pacote do tipo ───────────────────

/**
 * Aplica o pacote do tipo ATUAL na operação, pulando o que já existe (mesmo
 * bloco + mesmo texto). Usado quando o tipo é trocado depois de criada: nada
 * do checklist em andamento é apagado, só entra o que falta.
 */
export async function aplicarPadraoDoTipo(operacaoId: string): Promise<number> {
  const op = await getOperacao(operacaoId);
  if (!op) throw new Error('Operação não encontrada');
  const [pack, atuais] = await Promise.all([getTemplates(op.tipo_key), getAcoesDaOperacao(operacaoId)]);
  const jaTem = new Set(atuais.map((a) => `${a.bloco}||${a.what_to_do}`));
  const novas = pack.filter((p) => !jaTem.has(`${p.bloco}||${p.what_to_do}`));
  if (novas.length === 0) return 0;
  const base = Math.max(0, ...atuais.map((a) => a.sort_order));
  const linhas = novas.map((p, i) => ({
    operacao_id: op.id,
    user_id: op.user_id,
    bloco: p.bloco,
    what_to_do: p.what_to_do,
    days_to_delivery: p.days_to_delivery,
    delivery_date: p.days_to_delivery !== null ? dataDaAcao(op.event_date, p.days_to_delivery) : null,
    status: 'Pendente',
    editable: p.editable,
    hideable: p.hideable,
    hidden: false,
    sort_order: base + (i + 1) * 10,
    is_user_created: false,
  }));
  const { error } = await t('operacao_acoes').insert(linhas);
  if (error) throw error;
  return linhas.length;
}

async function instanciarTemplates(op: Operacao): Promise<number> {
  const pack = await getTemplates(op.tipo_key);
  if (pack.length === 0) return 0;
  const linhas = pack.map((p, i) => ({
    operacao_id: op.id,
    user_id: op.user_id,
    bloco: p.bloco,
    what_to_do: p.what_to_do,
    days_to_delivery: p.days_to_delivery,
    delivery_date: p.days_to_delivery !== null ? dataDaAcao(op.event_date, p.days_to_delivery) : null,
    status: 'Pendente',
    editable: p.editable,
    hideable: p.hideable,
    sort_order: p.sort_order || (i + 1) * 10,
    is_user_created: false,
  }));
  const { error } = await t('operacao_acoes').insert(linhas);
  if (error) throw error;
  return linhas.length;
}
/* eslint-enable @typescript-eslint/no-explicit-any */
