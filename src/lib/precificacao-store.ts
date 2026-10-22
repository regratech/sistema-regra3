// Acesso ao banco da Precificação (tabelas prec_*, schema public).
//
// O RLS faz o recorte, como no resto de Produtos e preços: o buffet lê e grava
// os orçamentos dele; o admin da Regra 3 lê tudo, e a tela mostra a ele só os
// da Regra 3 (empresa nula). Gravar é pela RPC prec_salvar_orcamento, que troca
// os pratos e a equipe numa transação só.
import { db } from '@/integrations/supabase/client';
import { CAMPOS_DO_PADRAO, type FuncaoDaEquipe, type ItemDoOrcamento, type Orcamento, type PadraoDoOrcamento } from './precificacao';
import type { Medida } from './produtos';
import { layoutDoCardapio, type LayoutDoCardapio } from './cardapio-pronto';

/* eslint-disable @typescript-eslint/no-explicit-any */
const t = (nome: string) => db().from(nome) as any;

const NUMEROS: (keyof Orcamento)[] = [
  'versao', 'convidados', 'verba_bebida', 'verba_gelo', 'verba_descartaveis', 'alimentacao_equipe',
  'cmv_alvo_pct', 'equipe_alvo_pct', 'loucas_pct', 'extra_pct', 'degustacao', 'margem_pct', 'comissao_pct',
  'outros_pct', 'imposto_pct', 'despesas_fixas_pct', 'investimento_pct', 'producao_pct',
];

/** O numeric do Postgres chega como texto: vira número aqui. */
function orcamentoComNumeros(o: any): Orcamento {
  const saida: any = { ...o };
  NUMEROS.forEach((c) => { saida[c] = Number(o[c]); });
  // Sem a coluna (antes da migração de 22/10/2026), sem produção a mais.
  if (!Number.isFinite(saida.producao_pct)) saida.producao_pct = 0;
  saida.codigo = o.codigo == null ? null : Number(o.codigo);
  saida.custo_total = o.custo_total == null ? null : Number(o.custo_total);
  saida.preco_total = o.preco_total == null ? null : Number(o.preco_total);
  return saida as Orcamento;
}

export type OrcamentoDaLista = Orcamento & { para_quem: string | null };

/** Os orçamentos de quem está olhando: os do buffet, ou os da Regra 3 para o admin. */
export async function listarOrcamentos(empresaId: string | null): Promise<OrcamentoDaLista[]> {
  // O negócio e o cliente vêm junto para a coluna "Para quem" (quem não tem o
  // CRM recebe nulo pela RLS deles, e a coluna fica vazia).
  let q = t('prec_orcamento')
    .select('*, lead:fato_lead(titulo), cliente:dim_cliente(nome)')
    .order('atualizado_em', { ascending: false });
  q = empresaId ? q.eq('empresa_id', empresaId) : q.is('empresa_id', null);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []).map((o: any) => {
    const { lead, cliente, ...resto } = o;
    return { ...orcamentoComNumeros(resto), para_quem: lead?.titulo || cliente?.nome || null };
  });
}

/**
 * Os orçamentos de um negócio ou, sem negócio, de um cliente (pedido da dona,
 * 16/10/2026: "na aba de operações pode colocar o orçamento também"). A
 * operação mostra os do evento dela. O RLS faz o recorte: cada buffet só lê os
 * dele, então basta filtrar pelo negócio ou pelo cliente. Sem os dois, nada.
 */
export async function orcamentosDoNegocioOuCliente(args: { leadId: string | null; clienteId: string | null }): Promise<Orcamento[]> {
  if (!args.leadId && !args.clienteId) return [];
  // * e não a lista de colunas: o código só existe depois da migração dos códigos.
  let q = t('prec_orcamento').select('*');
  q = args.leadId ? q.eq('lead_id', args.leadId) : q.eq('cliente_id', args.clienteId);
  const { data, error } = await q.order('atualizado_em', { ascending: false }).limit(50);
  if (error) throw error;
  return (data ?? []).map(orcamentoComNumeros);
}

export interface OrcamentoCompleto {
  orcamento: Orcamento;
  itens: ItemDoOrcamento[];
  equipe: FuncaoDaEquipe[];
}

export async function buscarOrcamento(id: string): Promise<OrcamentoCompleto | null> {
  const [o, i, e] = await Promise.all([
    t('prec_orcamento').select('*').eq('id', id).maybeSingle(),
    t('prec_orcamento_item').select('receita_id, nome, categoria, medida, porcao, fator_correcao, custo_unidade, ordem')
      .eq('orcamento_id', id).order('ordem'),
    // * e não a lista: pessoas só existe depois da migração 20261015150000.
    t('prec_orcamento_equipe').select('*')
      .eq('orcamento_id', id).order('ordem'),
  ]);
  if (o.error) throw o.error;
  if (i.error) throw i.error;
  if (e.error) throw e.error;
  if (!o.data) return null;
  return {
    orcamento: orcamentoComNumeros(o.data),
    itens: (i.data ?? []).map((x: any) => ({
      receita_id: x.receita_id,
      nome: x.nome,
      categoria: x.categoria,
      medida: x.medida as Medida,
      porcao: Number(x.porcao),
      fator_correcao: Number(x.fator_correcao),
      custo_unidade: x.custo_unidade == null ? null : Number(x.custo_unidade),
    })),
    equipe: (e.data ?? []).map((x: any) => ({
      funcao: x.funcao,
      proporcao: x.proporcao == null ? null : Number(x.proporcao),
      quantidade: x.quantidade == null ? null : Number(x.quantidade),
      diarias: Number(x.diarias),
      valor_diaria: Number(x.valor_diaria),
      pessoas: Array.isArray(x.pessoas) ? x.pessoas : [],
    })),
  };
}

export async function salvarOrcamento(
  o: Orcamento, itens: ItemDoOrcamento[], equipe: FuncaoDaEquipe[],
): Promise<string> {
  const { atualizado_em: _ignorado, ...campos } = o;
  const { data, error } = await db().rpc('prec_salvar_orcamento', {
    p_orcamento: campos,
    p_itens: itens,
    p_equipe: equipe,
  } as never);
  if (error) throw error;
  return data as string;
}

/** O código que o banco deu ao orçamento (nulo antes da migração dos códigos). */
export async function codigoDoOrcamento(id: string): Promise<number | null> {
  const { data } = await t('prec_orcamento').select('*').eq('id', id).maybeSingle();
  return data?.codigo == null ? null : Number(data.codigo);
}

export async function excluirOrcamento(id: string): Promise<void> {
  const { error } = await t('prec_orcamento').delete().eq('id', id);
  if (error) throw error;
}

/**
 * Margem e imposto do Financeiro do buffet, para o orçamento novo. Quem não
 * tem a tela do Financeiro (ou não cadastrou) recebe nulo e vale a planilha.
 */
export async function percentuaisDoFinanceiro(empresaId: string | null): Promise<{ margem: number | null; imposto: number | null }> {
  if (!empresaId) return { margem: null, imposto: null };
  const { data, error } = await t('fin_config')
    .select('margem_contribuicao_pct, aliquota_imposto_pct').eq('empresa_id', empresaId).maybeSingle();
  if (error || !data) return { margem: null, imposto: null };
  const n = (v: unknown) => (v == null ? null : Number(v));
  return { margem: n(data.margem_contribuicao_pct), imposto: n(data.aliquota_imposto_pct) };
}

export interface NegocioParaOrcar {
  id: string;
  /** O número do negócio no buffet (#12). Nulo antes da migração dos códigos. */
  codigo: number | null;
  titulo: string;
  cliente_id: string | null;
  cliente: string | null;
  /** O WhatsApp do cliente, para achar o negócio pelo número. */
  cliente_telefone: string | null;
  data_desejada: string | null;
  convidados: number | null;
  etapa: string | null;
}

/**
 * Os negócios do funil do buffet que ainda podem receber orçamento (os
 * perdidos ficam fora). Quem não tem o CRM recebe a lista vazia.
 */
export async function negociosParaOrcar(empresaId: string): Promise<NegocioParaOrcar[]> {
  const { data, error } = await t('fato_lead')
    // * e não a lista de colunas: o código (codigo) só existe depois da
    // migração 20261014240000, e pedir uma coluna que não existe derruba a busca.
    .select('*')
    .eq('empresa_id', empresaId)
    .neq('etapa_funil', 'perdido')
    .order('criado_em', { ascending: false })
    .limit(300);
  if (error || !data) return [];
  const ids = [...new Set((data as any[]).map((l) => l.cliente_id).filter(Boolean))];
  const nomes = new Map<string, string>();
  const telefones = new Map<string, string>();
  if (ids.length) {
    const { data: clientes } = await t('dim_cliente').select('id, nome, telefone').in('id', ids);
    (clientes ?? []).forEach((c: any) => { nomes.set(c.id, c.nome); if (c.telefone) telefones.set(c.id, c.telefone); });
  }
  return (data as any[]).map((l) => ({
    id: l.id,
    codigo: l.codigo == null ? null : Number(l.codigo),
    titulo: l.titulo ?? '',
    cliente_id: l.cliente_id ?? null,
    cliente: l.cliente_id ? nomes.get(l.cliente_id) ?? null : null,
    cliente_telefone: l.cliente_id ? telefones.get(l.cliente_id) ?? null : null,
    data_desejada: l.data_desejada,
    convidados: l.pax_estimado == null ? null : Number(l.pax_estimado),
    etapa: l.etapa_funil,
  }));
}

export interface ClienteParaOrcar {
  id: string;
  codigo: number | null;
  nome: string;
  telefone: string | null;
}

/** Os clientes do buffet, para o orçamento que ainda não tem negócio. */
export async function clientesParaOrcar(empresaId: string): Promise<ClienteParaOrcar[]> {
  const { data, error } = await t('dim_cliente')
    .select('*')
    .eq('empresa_id', empresaId)
    .order('nome')
    .limit(1000);
  if (error || !data) return [];
  return (data as any[]).map((c) => ({
    id: c.id, codigo: c.codigo == null ? null : Number(c.codigo), nome: c.nome ?? '', telefone: c.telefone ?? null,
  }));
}

/**
 * Põe o orçamento salvo no histórico, com o PDF do resultado. Só a tela chama,
 * e só no Salvar: mexer nos números não registra nada.
 *   * com negócio: um registro "orcamento" no histórico do negócio, com o PDF
 *     anexado (o banco confere o arquivo e tira os números do orçamento gravado);
 *   * só com cliente: o PDF vai para os documentos do cliente e uma interação
 *     do tipo proposta entra no histórico dele.
 * O arquivo que sobe e não entra no registro é apagado.
 */
export async function registrarOrcamentoNoHistorico(args: {
  empresaId: string;
  leadId: string | null;
  clienteId: string | null;
  orcamentoId: string;
  tipo: 'simulacao' | 'proposta';
  resumo: string;
  pdf: Blob;
  nomeArquivo: string;
}): Promise<'negocio' | 'cliente'> {
  const crm = await import('./crm-store');
  const arquivo = new File([args.pdf], args.nomeArquivo, { type: 'application/pdf' });

  if (args.leadId) {
    const anexo = await crm.enviarAnexoDoHistorico(args.empresaId, args.leadId, arquivo);
    try {
      await crm.registrarNoHistorico({
        empresa_id: args.empresaId,
        lead_id: args.leadId,
        tipo: 'orcamento',
        subtipo: args.tipo,
        texto: args.resumo,
        dados: { orcamento_id: args.orcamentoId, anexos: [anexo] },
      });
    } catch (e) {
      await crm.apagarAnexoOrfao(anexo.caminho);
      throw e;
    }
    return 'negocio';
  }

  if (!args.clienteId) throw new Error('Escolha o cliente ou o negócio deste orçamento.');
  const enviado = await crm.enviarArquivoDocumento(args.empresaId, { clienteId: args.clienteId }, arquivo);
  await crm.salvarDocumento({
    empresa_id: args.empresaId,
    cliente_id: args.clienteId,
    tipo: 'proposta',
    observacoes: args.resumo,
    ...enviado,
  });
  await crm.criarInteracao({
    empresa_id: args.empresaId,
    cliente_id: args.clienteId,
    tipo: 'proposta',
    descricao: args.resumo,
  });
  return 'cliente';
}

/** A equipe cadastrada do buffet (aba Equipe do CRM), para as diárias por função. */
export async function equipeDoBuffet(empresaId: string): Promise<import('./precificacao').PessoaDaEquipe[]> {
  const { data, error } = await t('crm_equipe').select('*').eq('empresa_id', empresaId);
  if (error || !data) return [];
  return (data as any[]).map((p) => ({
    id: p.id,
    nome: [p.nome, p.sobrenome].filter(Boolean).join(' ').trim(),
    telefone: p.telefone ?? null,
    funcoes: Array.isArray(p.funcoes) ? p.funcoes : [],
    diaria: p.diaria == null ? null : Number(p.diaria),
    diaria_por_funcao: p.diaria_por_funcao && typeof p.diaria_por_funcao === 'object' ? p.diaria_por_funcao : null,
    ativo: p.ativo !== false,
  }));
}

export interface DespesaFixaDoFinanceiro {
  /** % da despesa fixa no faturamento líquido dos últimos 12 meses. */
  pct: number;
  despesaAnual: number;
  faturamentoLiquido: number;
}

/**
 * A despesa fixa do buffet em % do faturamento líquido, pela mesma conta do
 * painel do Financeiro (margem de despesa fixa): soma anual dos custos fixos
 * ativos ÷ (faturamento bruto dos últimos 12 meses − imposto). Sem custo fixo
 * ou sem faturamento, nulo: vale o 25% da planilha.
 */
export async function despesaFixaDoFinanceiro(empresaId: string): Promise<DespesaFixaDoFinanceiro | null> {
  try {
    const fin = await import('./financeiro-store');
    const { contaNoMes } = await import('./financeiro');
    const [custos, receitas, config] = await Promise.all([
      fin.listarCustos(empresaId),
      fin.listarReceitas(empresaId),
      t('fin_config').select('aliquota_imposto_pct').eq('empresa_id', empresaId).maybeSingle(),
    ]);
    const hoje = new Date().toISOString().slice(0, 10);
    const despesaAnual = custos.filter((c) => contaNoMes(c, hoje)).reduce((s, c) => s + Number(c.valor_anual || 0), 0);
    const umAnoAtras = new Date(Date.now() - 365 * 86_400_000).toISOString().slice(0, 10);
    const bruto = receitas
      .filter((r) => {
        const quando = r.data_evento ?? r.criado_em.slice(0, 10);
        return quando >= umAnoAtras && quando <= hoje;
      })
      .reduce((s, r) => s + (r.parcelas ?? []).reduce((x, p) => x + Number(p.valor || 0), 0), 0);
    const imposto = Number((config.data as any)?.aliquota_imposto_pct ?? 0);
    const faturamentoLiquido = bruto * (1 - imposto / 100);
    if (!(despesaAnual > 0) || !(faturamentoLiquido > 0)) return null;
    return { pct: (100 * despesaAnual) / faturamentoLiquido, despesaAnual, faturamentoLiquido };
  } catch {
    // Sem a tela do Financeiro (ou sem acesso), vale a planilha.
    return null;
  }
}

/** A equipe padrão do buffet (vazia = a da planilha; também antes da migração). */
/** Os padrões do orçamento do buffet; nulo sem padrão gravado (ou antes da migração). */
export async function buscarPadraoDoOrcamento(
  empresaId: string,
): Promise<Partial<Record<keyof PadraoDoOrcamento, number | null>> | null> {
  const { data, error } = await t('prec_padrao_orcamento').select('*').eq('empresa_id', empresaId).maybeSingle();
  if (error || !data) return null;
  return Object.fromEntries(CAMPOS_DO_PADRAO.map((k) => [k, (data as any)[k] == null ? null : Number((data as any)[k])]));
}

export async function salvarPadraoDoOrcamento(
  empresaId: string, padrao: PadraoDoOrcamento,
): Promise<void> {
  const { error } = await t('prec_padrao_orcamento')
    .upsert({ empresa_id: empresaId, ...padrao, atualizado_em: new Date().toISOString() }, { onConflict: 'empresa_id' });
  if (error) throw error;
}

export async function listarEquipePadrao(empresaId: string): Promise<import('./precificacao').FuncaoPadrao[]> {
  const { data, error } = await t('prec_equipe_padrao').select('*').eq('empresa_id', empresaId).order('ordem');
  if (error || !data) return [];
  return (data as any[]).map((x) => ({
    funcao: x.funcao,
    proporcao: x.proporcao == null ? null : Number(x.proporcao),
    quantidade: x.quantidade == null ? null : Number(x.quantidade),
    diarias: Number(x.diarias),
    valor_diaria: x.valor_diaria == null ? null : Number(x.valor_diaria),
  }));
}

export async function salvarEquipePadrao(empresaId: string, equipe: import('./precificacao').FuncaoPadrao[]): Promise<void> {
  const { error } = await db().rpc('prec_salvar_equipe_padrao', { p_empresa: empresaId, p_equipe: equipe } as never);
  if (error) throw error;
}

// ── Cardápios prontos ───────────────────────────────────────────────────────
//
// Pedido da dona, 19/10/2026: "alguns buffets já deixam alguns cardápios
// padrões; coloca a possibilidade dele gravar esse cardápio como padrão e
// colocar o nome que ele quiser, tipo cardápio premium, pro". Tabela
// prec_cardapio_pronto (migração 20261019120000). Só os pratos ficam guardados;
// o custo NÃO: quem usa recalcula pelo preço de hoje. Antes da migração a
// leitura falha e a lista vem vazia.

/** Um prato do cardápio pronto: o do orçamento sem o custo. */
export type PratoDoCardapioPronto = Omit<ItemDoOrcamento, 'custo_unidade'>;

// O layout da proposta no cardápio (19/10/2026): o tipo e a conferência moram
// em cardapio-pronto.ts, que as telas leem sem depender deste store.
export type { LayoutDoCardapio };

export interface CardapioPronto {
  id: string;
  empresa_id: string;
  nome: string;
  itens: PratoDoCardapioPronto[];
  /** null = sem preferência (vale o que a proposta já tiver). */
  layout: LayoutDoCardapio | null;
  ordem: number;
  criado_em: string;
  atualizado_em: string;
}

const NOME_REPETIDO = 'Já existe um cardápio pronto com esse nome.';

/** O índice único do nome (23505) vira a frase da tela. */
function erroDoCardapio(error: any): Error {
  if (error?.code === '23505') return new Error(NOME_REPETIDO);
  return error instanceof Error ? error : new Error(error?.message ?? 'Erro ao gravar o cardápio pronto.');
}

/** O jsonb dos pratos, conferido: o que não é prato fica de fora. */
function pratosDoCardapio(itens: unknown): PratoDoCardapioPronto[] {
  if (!Array.isArray(itens)) return [];
  return itens
    .filter((x: any) => x && typeof x === 'object' && typeof x.nome === 'string')
    .map((x: any) => ({
      receita_id: typeof x.receita_id === 'string' && x.receita_id ? x.receita_id : null,
      nome: x.nome,
      categoria: typeof x.categoria === 'string' ? x.categoria : '',
      medida: (x.medida ?? 'g') as Medida,
      porcao: Number(x.porcao) || 0,
      fator_correcao: Number(x.fator_correcao) || 1,
    }));
}

function cardapioDaLinha(x: any): CardapioPronto {
  return {
    id: x.id,
    empresa_id: x.empresa_id,
    nome: x.nome ?? '',
    itens: pratosDoCardapio(x.itens),
    layout: layoutDoCardapio(x.layout),
    ordem: Number(x.ordem) || 0,
    criado_em: x.criado_em ?? '',
    atualizado_em: x.atualizado_em ?? x.criado_em ?? '',
  };
}

/** Só o que o cardápio guarda de cada prato (o custo fica de fora de propósito). */
const pratoParaGuardar = (i: PratoDoCardapioPronto): PratoDoCardapioPronto => ({
  receita_id: i.receita_id ?? null,
  nome: i.nome,
  categoria: i.categoria,
  medida: i.medida,
  porcao: Number(i.porcao) || 0,
  fator_correcao: Number(i.fator_correcao) || 1,
});

export async function listarCardapiosProntos(empresaId: string): Promise<CardapioPronto[]> {
  const { data, error } = await t('prec_cardapio_pronto').select('*').eq('empresa_id', empresaId)
    .order('ordem').order('nome');
  if (error || !data) return [];
  return (data as any[]).map(cardapioDaLinha);
}

/**
 * Grava um cardápio novo (sem id) ou troca os pratos e o nome de um que já
 * existe. O layout só vai quando vem (undefined = não mexe): o "Atualizar o
 * cardápio com estes pratos" do orçamento troca só os pratos.
 */
export async function salvarCardapioPronto(
  empresaId: string,
  cardapio: { id?: string | null; nome: string; itens: PratoDoCardapioPronto[]; layout?: LayoutDoCardapio | null },
): Promise<CardapioPronto> {
  const linha: Record<string, unknown> = {
    nome: cardapio.nome.trim(),
    itens: cardapio.itens.map(pratoParaGuardar),
    atualizado_em: new Date().toISOString(),
  };
  if (cardapio.layout !== undefined) linha.layout = layoutDoCardapio(cardapio.layout);
  const q = cardapio.id
    ? t('prec_cardapio_pronto').update(linha).eq('id', cardapio.id)
    : t('prec_cardapio_pronto').insert({ empresa_id: empresaId, ...linha });
  const { data, error } = await q.select('*').single();
  if (error) throw erroDoCardapio(error);
  return cardapioDaLinha(data);
}

export async function renomearCardapioPronto(id: string, nome: string): Promise<void> {
  const { error } = await t('prec_cardapio_pronto')
    .update({ nome: nome.trim(), atualizado_em: new Date().toISOString() }).eq('id', id);
  if (error) throw erroDoCardapio(error);
}

export async function excluirCardapioPronto(id: string): Promise<void> {
  const { error } = await t('prec_cardapio_pronto').delete().eq('id', id);
  if (error) throw error;
}
