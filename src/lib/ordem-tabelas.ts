// A ordem das DEMAIS tabelas (cadastros, CRM, financeiro, admin).
//
// Pedido do dono (06/10/2026): "o que o adm faz serve para todos, mas só muda
// se o usuário ainda não mexeu no dele". Aqui a ordem é de tela e viva: a
// lista se reordena sozinha quando os dados mudam. O que se guarda no banco
// (calendario.ordem_tabelas) é só a escolha {coluna, asc}:
//
//   minha   a linha do usuário logado, quando ele já clicou num cabeçalho;
//   padrao  a linha do admin (user_id nulo), que vale para quem não mexeu;
//   sistema a ordem que a tela já usava antes disto, fixa no código.
//
// Vale a primeira que existir E fizer sentido para quem está vendo: a coluna
// "Buffet" que só o admin vê não pode mandar na tela do buffet.
import { cal } from '@/integrations/supabase/client';
import type { Ordem } from '@/components/ThOrd';
import { FALTA_ATUALIZAR_O_BANCO } from '@/lib/ordem-propria';

export type OrdemSalva = { coluna: string; asc: boolean };

export type OrigemDaOrdem = 'minha' | 'padrao' | 'sistema';

export interface OrdensDaTabela {
  minha: OrdemSalva | null;
  padrao: OrdemSalva | null;
}

type ErroDoBanco = { code?: string; message?: string } | null | undefined;

const tabelaInexistente = (e: ErroDoBanco) => e?.code === '42P01' || e?.code === 'PGRST205';
const funcaoInexistente = (e: ErroDoBanco) => e?.code === 'PGRST202' || e?.code === '42883';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const banco = () => cal() as any;

const salvaValida = (linha: { coluna?: unknown; asc?: unknown } | null | undefined): OrdemSalva | null =>
  linha && typeof linha.coluna === 'string' && linha.coluna !== '' && typeof linha.asc === 'boolean'
    ? { coluna: linha.coluna, asc: linha.asc }
    : null;

/**
 * As duas ordens guardadas de uma tabela. O RLS só devolve a do usuário logado
 * e o padrão, então não precisa saber quem é: a linha com dono é a minha. No
 * banco sem a migração, nenhuma das duas (a tela fica na ordem do sistema).
 */
export async function lerOrdensDaTabela(tabela: string): Promise<OrdensDaTabela> {
  const { data, error } = await banco()
    .from('ordem_tabelas')
    .select('user_id, coluna, asc')
    .eq('tabela', tabela);
  if (error) {
    if (tabelaInexistente(error)) return { minha: null, padrao: null };
    throw error;
  }
  const linhas = (data ?? []) as Array<{ user_id: string | null; coluna: string; asc: boolean }>;
  return {
    minha: salvaValida(linhas.find((l) => l.user_id != null)),
    padrao: salvaValida(linhas.find((l) => l.user_id == null)),
  };
}

/**
 * Guarda a ordem de uma tabela. `padrao` é o admin escolhendo para todo mundo
 * (o banco recusa se não for admin); sem ele, é a escolha de quem está logado.
 */
export async function salvarOrdemTabela(
  tabela: string,
  coluna: string,
  asc: boolean,
  padrao: boolean,
): Promise<void> {
  const { error } = await banco().rpc('salvar_ordem_tabela', {
    _tabela: tabela, _coluna: coluna, _asc: asc, _padrao: padrao,
  });
  if (error) {
    if (funcaoInexistente(error)) throw new Error(FALTA_ATUALIZAR_O_BANCO);
    throw error;
  }
}

/** "Voltar à ordem padrão": apaga a escolha de quem está logado. */
export async function limparOrdemTabela(tabela: string): Promise<void> {
  const { error } = await banco().rpc('limpar_ordem_tabela', { _tabela: tabela });
  if (error) {
    if (funcaoInexistente(error)) throw new Error(FALTA_ATUALIZAR_O_BANCO);
    throw error;
  }
}

/**
 * Qual ordem vale: a minha, senão o padrão do admin, senão a do sistema.
 *
 * `validas` é a lista das colunas que quem está vendo tem na tela. A ordem
 * guardada numa coluna fora dela é pulada e vale o nível seguinte: a do
 * usuário numa coluna que sumiu cai para o padrão; o padrão do admin pela
 * coluna "Buffet" cai para o sistema na tela do buffet. Sem `validas`, toda
 * coluna guardada vale.
 */
export function resolverOrdem<C extends string>({
  minha, padrao, sistema, validas,
}: {
  minha: OrdemSalva | null | undefined;
  padrao: OrdemSalva | null | undefined;
  sistema: Ordem<C>;
  validas?: readonly C[];
}): { ordem: Ordem<C>; origem: OrigemDaOrdem } {
  const serve = (o: OrdemSalva | null | undefined): o is OrdemSalva =>
    !!o && typeof o.coluna === 'string' && o.coluna !== '' && typeof o.asc === 'boolean'
    && (!validas || (validas as readonly string[]).includes(o.coluna));

  if (serve(minha)) return { ordem: { campo: minha.coluna as C, asc: minha.asc }, origem: 'minha' };
  if (serve(padrao)) return { ordem: { campo: padrao.coluna as C, asc: padrao.asc }, origem: 'padrao' };
  return { ordem: sistema, origem: 'sistema' };
}
