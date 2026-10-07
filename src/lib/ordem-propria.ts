// A ordem das tabelas de AÇÕES (evento e operação) e a marca de ordem própria.
//
// Nas tabelas de ações a ordem é gravada: é a sequência do checklist. O admin
// publica a ordem no calendário dele e nos modelos, e ela desce para os
// eventos e operações que já existem. Quando o buffet ordena uma etapa, o
// banco marca aquela etapa daquele evento (calendario.ordem_propria) e ela
// deixa de seguir o admin, até alguém clicar em "Voltar à ordem do admin".
//
// Quem decide tudo isso é o banco (migração 20261006120000): quem pode
// ordenar, se é o admin publicando ou atendendo, quais etapas recebem a ordem
// do modelo. Aqui só moram as chamadas e a tradução dos erros.
import { cal } from '@/integrations/supabase/client';

export type DirecaoDaOrdem = 'asc' | 'desc';

/** A marca de uma etapa: a última coluna do cabeçalho (nula quando veio do arrastar ou do diálogo). */
export interface MarcaDeOrdemPropria {
  coluna: string | null;
  direcao: DirecaoDaOrdem | null;
}

export type AlvoDaOrdem = { eventId: string } | { operacaoId: string };

/** O texto do erro quando o banco ainda não tem as funções da ordenação. */
export const FALTA_ATUALIZAR_O_BANCO = 'Falta aplicar a atualização do banco para a ordenação.';

type ErroDoBanco = { code?: string; message?: string } | null | undefined;

/** Função que o PostgREST não conhece: é o banco de antes da migração. */
const funcaoInexistente = (e: ErroDoBanco) => e?.code === 'PGRST202' || e?.code === '42883';

/** Tabela que o PostgREST não conhece: idem. */
const tabelaInexistente = (e: ErroDoBanco) => e?.code === '42P01' || e?.code === 'PGRST205';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const banco = () => cal() as any;

/** Chama a RPC e devolve o resultado. Erro sobe; função que falta vira frase de tela. */
async function chamar<T>(nome: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await banco().rpc(nome, args);
  if (error) {
    if (funcaoInexistente(error)) throw new Error(FALTA_ATUALIZAR_O_BANCO);
    throw error;
  }
  return data as T;
}

const direcaoValida = (d: unknown): DirecaoDaOrdem | null => (d === 'asc' || d === 'desc' ? d : null);

/**
 * As etapas com ordem própria de um evento ou de uma operação, por nome da
 * etapa. No banco sem a migração devolve vazio: a tela funciona como antes,
 * sem marca e sem o botão de voltar.
 */
export async function listarBlocosComOrdemPropria(
  alvo: AlvoDaOrdem,
): Promise<Map<string, MarcaDeOrdemPropria>> {
  const [coluna, valor] = 'eventId' in alvo
    ? ['event_id', alvo.eventId]
    : ['operacao_id', alvo.operacaoId];
  const { data, error } = await banco()
    .from('ordem_propria')
    .select('bloco, coluna, direcao')
    .eq(coluna, valor);
  if (error) {
    if (tabelaInexistente(error)) return new Map();
    throw error;
  }
  const marcas = new Map<string, MarcaDeOrdemPropria>();
  for (const linha of (data ?? []) as Array<{ bloco: string; coluna: string | null; direcao: string | null }>) {
    marcas.set(linha.bloco, { coluna: linha.coluna ?? null, direcao: direcaoValida(linha.direcao) });
  }
  return marcas;
}

/**
 * Grava a ordem de UMA etapa de um evento: `ids` na sequência nova (as ações
 * que não vierem, como as ocultas, vão para o fim). `coluna` e `direcao` só
 * quando a ordem veio do cabeçalho. O banco decide se marca a etapa (buffet,
 * equipe, admin atendendo) ou se publica para os outros buffets (admin no
 * calendário dele).
 */
export async function ordenarBlocoEvento(
  eventId: string,
  bloco: string,
  ids: readonly string[],
  coluna?: string | null,
  direcao?: DirecaoDaOrdem | null,
): Promise<void> {
  await chamar('ordenar_bloco_evento', {
    _event_id: eventId, _bloco: bloco, _ids: [...ids],
    _coluna: coluna ?? null, _direcao: direcao ?? null,
  });
}

/** O mesmo para uma operação. A etapa fica onde estava; a operação sempre marca. */
export async function ordenarBlocoOperacao(
  operacaoId: string,
  bloco: string,
  ids: readonly string[],
  coluna?: string | null,
  direcao?: DirecaoDaOrdem | null,
): Promise<void> {
  await chamar('ordenar_bloco_operacao', {
    _operacao_id: operacaoId, _bloco: bloco, _ids: [...ids],
    _coluna: coluna ?? null, _direcao: direcao ?? null,
  });
}

/** "Voltar à ordem do admin" numa etapa do evento: tira a marca e reaplica o modelo. */
export async function voltarOrdemPadraoEvento(eventId: string, bloco: string): Promise<void> {
  await chamar('voltar_ordem_padrao_evento', { _event_id: eventId, _bloco: bloco });
}

/** "Voltar à ordem do admin" numa etapa da operação. */
export async function voltarOrdemPadraoOperacao(operacaoId: string, bloco: string): Promise<void> {
  await chamar('voltar_ordem_padrao_operacao', { _operacao_id: operacaoId, _bloco: bloco });
}

const quantos = (n: unknown) => {
  const v = Number(n ?? 0);
  return Number.isFinite(v) ? v : 0;
};

/** A ordem das ações de um evento sugerido desce para os eventos dele. Devolve quantos receberam. */
export async function propagarOrdemSugestao(id: string): Promise<number> {
  return quantos(await chamar('propagar_ordem_sugestao', { _sugestao_id: id }));
}

/** A ordem de um pacote desce para os eventos e as operações dele. Devolve quantos receberam. */
export async function propagarOrdemPacote(cat: string, sub: string): Promise<number> {
  return quantos(await chamar('propagar_ordem_pacote', { _categoria: cat, _subcategoria: sub }));
}

/** A ordem das ações padrão de um tipo desce para as operações dele. Devolve quantas receberam. */
export async function propagarOrdemTipoOperacao(tipo: string): Promise<number> {
  return quantos(await chamar('propagar_ordem_tipo_operacao', { _tipo: tipo }));
}
