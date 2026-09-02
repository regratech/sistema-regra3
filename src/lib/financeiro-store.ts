// Acesso ao banco do módulo FINANCEIRO (schema `public`, tabelas fin_*).
//
// O RLS já isola por empresa, então nenhuma leitura precisa filtrar
// `empresa_id` — só a escrita precisa informá-lo. O filtro explícito existe
// para o ADMIN, que enxerga todos os buffets e precisa recortar um.
//
// O vínculo com o módulo Operações mora aqui: `fin_receita.operacao_id` aponta
// para `calendario.operacoes`, que vive no outro schema e isola por `user_id`.
// O PostgREST não faz embedding entre schemas, então as duas pontas são lidas
// separadamente e casadas em memória (uma consulta por lista, não por linha).
import { db, supabase } from '@/integrations/supabase/client';
import type {
  CategoriaCusto, ConfigFinanceiro, CustoFixo, CustoMes, ItemCusto, Parcela, Receita,
  Recebimento,
} from './financeiro';
import { CONFIG_PADRAO } from './financeiro';

/* eslint-disable @typescript-eslint/no-explicit-any */
// As tabelas fin_* não estão nos tipos gerados (que descrevem o calendário);
// o cast fica contido neste arquivo, como no CRM.
const t = (nome: string) => db().from(nome) as any;

/** Cria (na primeira vez) e devolve a empresa do usuário logado no Financeiro. */
export async function getMinhaEmpresaFinanceiro(): Promise<string | null> {
  const { data, error } = await (supabase as any).rpc('minha_empresa_financeiro');
  if (error) throw error;
  return (data as string | null) ?? null;
}

/**
 * Empresa do buffet escolhido pelo ADMIN no seletor, já com o catálogo do
 * método semeado.
 *
 * Existe separada de `empresaDoDono()` (operacoes-store) por causa do fallback
 * dela: quando o buffet não é achado em `crm_buffets`, aquela função cai em
 * `minha_empresa()` e devolve a empresa de QUEM ESTÁ OLHANDO. Em Operações isso
 * é inofensivo; aqui significaria o admin lançar um custo no financeiro dele
 * achando que está no do aluno. Aqui, buffet não encontrado devolve null e a
 * tela mostra que aquele buffet ainda não tem financeiro.
 */
export async function getEmpresaDoBuffet(donoUserId: string): Promise<string | null> {
  const { data, error } = await db().rpc('crm_buffets');
  if (error) throw error;
  const achado = ((data ?? []) as Array<{ dono_user_id: string; empresa_id: string }>)
    .find((b) => b.dono_user_id === donoUserId);
  if (!achado) return null;

  const { data: preparada, error: e2 } = await (supabase as any)
    .rpc('fin_preparar_buffet', { p_empresa_id: achado.empresa_id });
  if (e2) throw e2;
  return (preparada as string | null) ?? achado.empresa_id;
}

// `empresaFiltro` null = sem filtro (o RLS já isola o usuário comum).
const porEmpresa = (q: any, empresaFiltro?: string | null) =>
  empresaFiltro ? q.eq('empresa_id', empresaFiltro) : q;

// ══ Catálogo de custos ═════════════════════════════════════════════════════

export async function listarCategorias(empresa?: string | null): Promise<CategoriaCusto[]> {
  const { data, error } = await porEmpresa(t('fin_categoria_custo').select('*'), empresa)
    .order('ordem', { ascending: true })
    .order('nome', { ascending: true });
  if (error) throw error;
  return (data ?? []) as CategoriaCusto[];
}

export async function listarItens(empresa?: string | null): Promise<ItemCusto[]> {
  const { data, error } = await porEmpresa(t('fin_item_custo').select('*'), empresa)
    .order('ordem', { ascending: true })
    .order('nome', { ascending: true });
  if (error) throw error;
  return (data ?? []) as ItemCusto[];
}

export async function criarCategoria(
  empresaId: string, nome: string, descricao?: string | null,
): Promise<CategoriaCusto> {
  const existentes = await listarCategorias(empresaId);
  const ordem = Math.max(0, ...existentes.map((c) => c.ordem)) + 10;
  const { data, error } = await t('fin_categoria_custo')
    .insert({
      empresa_id: empresaId,
      nome: nome.trim(),
      // Vazio vira NULL, e não string vazia: é o NULL que faz o "i" não
      // aparecer na tela em vez de abrir um balão em branco.
      descricao: descricao?.trim() || null,
      ordem,
    })
    .select().single();
  if (error) {
    // O nome é único por empresa. Sem esta tradução o usuário recebe o texto
    // cru do Postgres ("duplicate key value violates unique constraint…").
    if ((error as { code?: string }).code === '23505') {
      throw new Error(`Já existe uma categoria chamada "${nome.trim()}".`);
    }
    throw error;
  }
  return data as CategoriaCusto;
}

export async function atualizarCategoria(
  id: string, patch: Partial<Pick<CategoriaCusto, 'nome' | 'descricao' | 'ordem' | 'ativo'>>,
): Promise<void> {
  const { error } = await t('fin_categoria_custo').update(patch).eq('id', id);
  if (error) throw error;
}

/** Excluir categoria: os itens do catálogo caem junto; custos lançados seguram (FK). */
export async function excluirCategoria(id: string): Promise<void> {
  const { error } = await t('fin_categoria_custo').delete().eq('id', id);
  if (error) {
    if ((error as { code?: string }).code === '23503') {
      throw new Error('Há custos lançados nesta categoria. Desative-a em vez de excluir.');
    }
    throw error;
  }
}

/**
 * Item do catálogo, criando se o nome ainda não existir na categoria.
 *
 * É o que faz o "Usar «Seguro do galpão»" do dropdown virar sugestão
 * permanente: o buffet digita uma vez e ela passa a existir para os próximos.
 */
export async function garantirItem(
  empresaId: string, categoriaId: string, nome: string,
): Promise<ItemCusto> {
  const limpo = nome.trim();
  const { data: achado } = await t('fin_item_custo')
    .select('*').eq('categoria_id', categoriaId).ilike('nome', limpo).maybeSingle();
  if (achado) return achado as ItemCusto;

  const { data: irmaos } = await t('fin_item_custo').select('ordem').eq('categoria_id', categoriaId);
  const ordem = Math.max(0, ...((irmaos ?? []) as { ordem: number }[]).map((i) => i.ordem)) + 10;

  const { data, error } = await t('fin_item_custo')
    .insert({ empresa_id: empresaId, categoria_id: categoriaId, nome: limpo, ordem })
    .select().single();
  if (error) throw error;
  return data as ItemCusto;
}

export async function atualizarItem(
  id: string, patch: Partial<Pick<ItemCusto, 'nome' | 'ordem' | 'ativo' | 'categoria_id'>>,
): Promise<void> {
  const { error } = await t('fin_item_custo').update(patch).eq('id', id);
  if (error) throw error;
}

export async function excluirItem(id: string): Promise<void> {
  const { error } = await t('fin_item_custo').delete().eq('id', id);
  if (error) throw error;
}

// ══ Custos fixos lançados ══════════════════════════════════════════════════

export async function listarCustos(empresa?: string | null): Promise<CustoFixo[]> {
  const { data, error } = await porEmpresa(t('fin_custo_fixo').select('*'), empresa)
    .order('nome', { ascending: true });
  if (error) throw error;
  return (data ?? []) as CustoFixo[];
}

export type CustoInput = Pick<
  CustoFixo, 'categoria_id' | 'item_id' | 'nome' | 'valor' | 'periodicidade'
> & {
  observacoes?: string | null;
  ativo?: boolean;
  /** Só no parcelado; nas outras frequências vão como null (o banco exige). */
  parcelas?: number | null;
  primeira_parcela?: string | null;
  /** O valor muda todo mês — ao puxar o mês, a linha nasce em branco. */
  varia?: boolean;
  /** Vigência: fora dela a conta vale 0. Vazias = perpétua. */
  inicio?: string | null;
  fim?: string | null;
};

export async function salvarCusto(
  empresaId: string, input: CustoInput & { id?: string },
): Promise<CustoFixo> {
  const q = t('fin_custo_fixo');
  const payload = { ...input, empresa_id: empresaId };
  const { data, error } = input.id
    ? await q.update(payload).eq('id', input.id).select().single()
    : await q.insert(payload).select().single();
  if (error) throw error;
  return data as CustoFixo;
}

export async function excluirCusto(id: string): Promise<void> {
  const { error } = await t('fin_custo_fixo').delete().eq('id', id);
  if (error) throw error;
}

// ══ A folha do mês ═════════════════════════════════════════════════════════
//
// `fin_custo_mes` guarda o que veio DE FATO em cada mês; o cadastro guarda o
// valor de referência. O contrato inteiro (linha ausente, valor null,
// incluido=false) está em `financeiro.ts` e na migration 20260826120000.
//
// Três cuidados valem para TODA escrita daqui:
//
//   1. `mes` vai sempre como `aaaa-mm-01`. O banco tem check de dia 1, e um dia
//      diferente furaria a unique (custo_id, mes) criando um segundo fevereiro
//      do mesmo custo.
//   2. `empresa_id` sai SEMPRE do escopo, nunca do custo lido. Uma única linha
//      com empresa errada aborta o lote inteiro no trigger `fin_custo_mes_confere`.
//   3. Só o mensal chega aqui. Parcelado e as outras frequências são derivados
//      — quem os empurrasse para a folha criaria uma segunda fonte de verdade.

const primeiroDia = (mes: string): string => `${mes}-01`;

export async function listarLancamentos(empresa?: string | null): Promise<CustoMes[]> {
  const { data, error } = await porEmpresa(t('fin_custo_mes').select('*'), empresa)
    .order('mes', { ascending: false });
  if (error) throw error;
  return (data ?? []) as CustoMes[];
}

/** O valor que veio naquele mês. `null` volta a linha para "ainda não chegou". */
export async function salvarValorDoMes(
  empresaId: string, custoId: string, mes: string, valor: number | null,
): Promise<void> {
  const { error } = await t('fin_custo_mes').upsert(
    { empresa_id: empresaId, custo_id: custoId, mes: primeiroDia(mes), valor },
    { onConflict: 'custo_id,mes' },
  );
  if (error) throw error;
}

/** A nota daquele mês ("veio alta por causa do evento do dia 14"). */
export async function salvarNotaDoMes(
  empresaId: string, custoId: string, mes: string, observacoes: string | null,
): Promise<void> {
  const { error } = await t('fin_custo_mes').upsert(
    { empresa_id: empresaId, custo_id: custoId, mes: primeiroDia(mes), observacoes },
    { onConflict: 'custo_id,mes' },
  );
  if (error) throw error;
}

/**
 * Tira (ou devolve) uma conta deste mês.
 *
 * Nunca DELETE: é a existência de linha que marca o mês como aberto, e apagar a
 * última faria o mês "desabrir" sozinho, jogando todos os custos de volta para
 * o valor de referência sem ninguém pedir. Tirando, o valor digitado fica
 * guardado — desfazer devolve o número.
 */
/**
 * APAGA a folha inteira de um mês: todo valor digitado e toda conta tirada
 * dele voltam ao ponto de partida.
 *
 * Existe porque o caminho de volta faltava. Um campo aberto e apagado deixa
 * linha com valor nulo — inofensiva para o total, mas o bastante para o mês
 * contar como preenchido e perder o "x" que o tira da lista. Corrigir isso
 * linha a linha exigiria adivinhar quais delas existem.
 *
 * O cadastro não é tocado: o que some são os valores DAQUELE mês.
 */
export async function limparMes(empresaId: string, mes: string): Promise<void> {
  const { error } = await t('fin_custo_mes')
    .delete()
    .eq('empresa_id', empresaId)
    .eq('mes', primeiroDia(mes));
  if (error) throw error;
}

export async function removerDoMes(
  empresaId: string, custoId: string, mes: string,
): Promise<void> {
  const { error } = await t('fin_custo_mes').upsert(
    { empresa_id: empresaId, custo_id: custoId, mes: primeiroDia(mes), incluido: false },
    { onConflict: 'custo_id,mes' },
  );
  if (error) throw error;
}

/**
 * Acrescenta a conta ao mês (ou devolve a que tinha sido tirada).
 *
 * `valor` OMITIDO não é o mesmo que `null`: omitido deixa o que já estiver
 * gravado em paz, e é assim que desfazer uma remoção devolve o número que a
 * pessoa tinha digitado. `null` grava "ainda não chegou" de propósito.
 */
export async function acrescentarNoMes(
  empresaId: string, custoId: string, mes: string, valor?: number | null,
): Promise<void> {
  const linha = { empresa_id: empresaId, custo_id: custoId, mes: primeiroDia(mes), incluido: true };
  const { error } = await t('fin_custo_mes').upsert(
    valor === undefined ? linha : { ...linha, valor },
    { onConflict: 'custo_id,mes' },
  );
  if (error) throw error;
}

// ══ Configuração do painel ═════════════════════════════════════════════════

export async function getConfig(empresaId: string): Promise<ConfigFinanceiro> {
  const { data, error } = await t('fin_config').select('*').eq('empresa_id', empresaId).maybeSingle();
  if (error) throw error;
  // Empresa provisionada antes do módulo (ou pelo admin, olhando outro buffet):
  // a tela funciona com os padrões do método até alguém salvar os próprios.
  return (data as ConfigFinanceiro) ?? { empresa_id: empresaId, ...CONFIG_PADRAO };
}

export async function salvarConfig(
  empresaId: string, patch: Partial<Omit<ConfigFinanceiro, 'empresa_id'>>,
): Promise<void> {
  const { error } = await t('fin_config')
    .upsert({ empresa_id: empresaId, ...patch }, { onConflict: 'empresa_id' });
  if (error) throw error;
}

// ══ Faturamento ════════════════════════════════════════════════════════════

/**
 * Faturamentos com as parcelas dentro.
 *
 * Duas consultas (receitas + parcelas) e não uma por linha: a tela precisa da
 * lista inteira para somar previsto/recebido/atrasado, e um `select` aninhado
 * por receita ficaria N+1.
 */
export async function listarReceitas(empresa?: string | null): Promise<Receita[]> {
  const { data, error } = await porEmpresa(t('fin_receita').select('*'), empresa)
    .order('data_evento', { ascending: false, nullsFirst: false })
    .order('criado_em', { ascending: false });
  if (error) throw error;
  const receitas = (data ?? []) as Receita[];
  if (receitas.length === 0) return [];

  const ids = receitas.map((r) => r.id);
  const { data: parcelas, error: e2 } = await t('fin_parcela')
    .select('*').in('receita_id', ids).order('num', { ascending: true });
  if (e2) throw e2;

  const comHistorico = await comRecebimentos((parcelas ?? []) as Parcela[]);

  const porReceita = new Map<string, Parcela[]>();
  comHistorico.forEach((p) => {
    const lista = porReceita.get(p.receita_id) ?? [];
    lista.push(p);
    porReceita.set(p.receita_id, lista);
  });

  const nomes = await nomesDeClientes(receitas.map((r) => r.cliente_id));
  return receitas.map((r) => ({
    ...r,
    cliente_nome: (r.cliente_id && nomes.get(r.cliente_id)) || '',
    parcelas: porReceita.get(r.id) ?? [],
  }));
}

/**
 * Faturamento de UMA operação — a volta do vínculo, lida da tela do evento.
 *
 * Não precisa saber a empresa: o RLS já responde pelo recorte (e devolve zero
 * linhas para quem não tem o Financeiro liberado, o que faz a faixa
 * simplesmente não aparecer).
 */
export async function getReceitaDaOperacao(operacaoId: string): Promise<Receita | null> {
  const { data, error } = await t('fin_receita')
    .select('*').eq('operacao_id', operacaoId).maybeSingle();
  if (error) throw error;
  if (!data) return null;

  const receita = data as Receita;
  const { data: parcelas, error: e2 } = await t('fin_parcela')
    .select('*').eq('receita_id', receita.id).order('num', { ascending: true });
  if (e2) throw e2;
  return { ...receita, parcelas: await comRecebimentos((parcelas ?? []) as Parcela[]) };
}

/**
 * Pendura o histórico em cada parcela — uma consulta para a lista inteira.
 *
 * Não é `embed` do PostgREST de propósito: com centenas de parcelas o join
 * aninhado devolve o mesmo dado várias vezes, e aqui a lista de ids já está
 * na mão.
 */
async function comRecebimentos(parcelas: Parcela[]): Promise<Parcela[]> {
  if (parcelas.length === 0) return [];
  const { data, error } = await t('fin_recebimento')
    .select('*').in('parcela_id', parcelas.map((p) => p.id))
    .order('data', { ascending: true });
  if (error) throw error;

  const porParcela = new Map<string, Recebimento[]>();
  ((data ?? []) as Recebimento[]).forEach((r) => {
    const lista = porParcela.get(r.parcela_id) ?? [];
    lista.push(r);
    porParcela.set(r.parcela_id, lista);
  });
  return parcelas.map((p) => ({ ...p, recebimentos: porParcela.get(p.id) ?? [] }));
}

/** id → nome do cliente, numa consulta só para a lista inteira. */
async function nomesDeClientes(ids: Array<string | null>): Promise<Map<string, string>> {
  const unicos = [...new Set(ids.filter(Boolean))] as string[];
  if (unicos.length === 0) return new Map();
  const { data } = await t('dim_cliente').select('id, nome').in('id', unicos);
  return new Map(((data ?? []) as { id: string; nome: string }[]).map((c) => [c.id, c.nome]));
}

export interface ReceitaInput {
  id?: string;
  descricao: string;
  origem: Receita['origem'];
  cliente_id: string | null;
  operacao_id: string | null;
  valor_operacao: number | null;
  data_evento: string | null;
  observacoes: string | null;
}

/** Parcela como a tela edita: sem ids do banco enquanto está sendo montada. */
export interface ParcelaInput {
  id?: string;
  num: number;
  descricao: string | null;
  valor: number;
  vencimento: string;
  recebido_em: string | null;
  forma: Parcela['forma'];
  observacoes?: string | null;
}

/**
 * Grava o faturamento inteiro: o documento e as parcelas, de uma vez.
 *
 * As parcelas que sumiram da tela são EXCLUÍDAS — é o que faz "reparcelar de 3
 * para 2" funcionar sem deixar uma parcela órfã inflando o total do mês.
 */
export async function salvarReceita(
  empresaId: string, receita: ReceitaInput, parcelas: ParcelaInput[],
): Promise<Receita> {
  const q = t('fin_receita');
  const payload = { ...receita, empresa_id: empresaId };
  const { data, error } = receita.id
    ? await q.update(payload).eq('id', receita.id).select().single()
    : await q.insert(payload).select().single();
  if (error) {
    // Uma operação vira UM faturamento (índice único em operacao_id) — é o que
    // mantém a bandeja "A faturar" honesta. Sem esta tradução o usuário recebe
    // o texto cru do Postgres ("duplicate key value violates…").
    if ((error as { code?: string }).code === '23505' && receita.operacao_id) {
      throw new Error('Este evento já tem um faturamento lançado — edite o existente em vez de criar outro.');
    }
    throw error;
  }
  const salva = data as Receita;

  // As colunas são listadas uma a uma de propósito: o objeto que vem da tela
  // pode carregar campos de trabalho, e um upsert com chave desconhecida volta
  // 400 sem dizer qual foi.
  const colunas = (p: ParcelaInput) => ({
    num: p.num,
    descricao: p.descricao ?? null,
    valor: p.valor,
    vencimento: p.vencimento,
    recebido_em: p.recebido_em ?? null,
    forma: p.forma ?? null,
    observacoes: p.observacoes ?? null,
  });

  const existentes = parcelas.filter((p) => p.id);
  const novas = parcelas.filter((p) => !p.id);

  if (receita.id) {
    let del = t('fin_parcela').delete().eq('receita_id', salva.id);
    if (existentes.length > 0) del = del.not('id', 'in', `(${existentes.map((p) => p.id).join(',')})`);
    const { error: eDel } = await del;
    if (eDel) throw eDel;
  }

  for (const p of existentes) {
    const { error } = await t('fin_parcela').update(colunas(p)).eq('id', p.id);
    if (error) throw error;
  }

  if (novas.length > 0) {
    const { error } = await t('fin_parcela').insert(
      novas.map((p) => ({ ...colunas(p), empresa_id: empresaId, receita_id: salva.id })),
    );
    if (error) throw error;
  }

  return salva;
}

export async function excluirReceita(id: string): Promise<void> {
  const { error } = await t('fin_receita').delete().eq('id', id);
  if (error) throw error;
}

/**
 * Registra UMA entrada de dinheiro na parcela — o clique mais frequente da tela.
 *
 * Insere, nunca sobrescreve: o cliente que paga metade hoje e metade na semana
 * que vem gera duas linhas, e a soma delas é o que entrou. `recebido_em` e
 * `forma` na parcela são acertados por gatilho no banco assim que a soma
 * fecha o combinado — por isso não aparecem aqui.
 */
export async function registrarRecebimento(
  empresaId: string,
  parcelaId: string,
  entrada: { data: string; valor: number; forma?: Parcela['forma']; observacoes?: string | null },
): Promise<void> {
  const { error } = await t('fin_recebimento').insert({
    empresa_id: empresaId,
    parcela_id: parcelaId,
    data: entrada.data,
    valor: entrada.valor,
    forma: entrada.forma ?? null,
    observacoes: entrada.observacoes ?? null,
  });
  if (error) throw error;
}

/** Apaga UMA entrada do histórico — o lançamento errado, o valor trocado. */
export async function excluirRecebimento(id: string): Promise<void> {
  const { error } = await t('fin_recebimento').delete().eq('id', id);
  if (error) throw error;
}

/**
 * "Não recebi nada disso": limpa o histórico inteiro da parcela.
 *
 * O `update` no fim é cinto de segurança para a parcela que foi baixada à mão
 * no formulário do faturamento e por isso não tem histórico nenhum para o
 * gatilho recalcular.
 */
export async function limparRecebimentos(parcelaId: string): Promise<void> {
  const { error } = await t('fin_recebimento').delete().eq('parcela_id', parcelaId);
  if (error) throw error;
  const { error: e2 } = await t('fin_parcela')
    .update({ recebido_em: null, forma: null }).eq('id', parcelaId);
  if (e2) throw e2;
}

/** Baixa direta, sem histórico — usada pelo formulário de faturamento. */
export async function marcarParcela(
  id: string, recebidoEm: string | null, forma?: Parcela['forma'],
): Promise<void> {
  const patch: Record<string, unknown> = { recebido_em: recebidoEm };
  if (forma !== undefined) patch.forma = forma;
  const { error } = await t('fin_parcela').update(patch).eq('id', id);
  if (error) throw error;
}
/* eslint-enable @typescript-eslint/no-explicit-any */
