// A situação de cada buffet: ativo, bloqueado ou em exclusão.
//
// Pedido do dono (07/10/2026): o administrador pode bloquear, ativar e excluir
// um buffet. Bloquear tira o acesso do dono e de toda a equipe sem apagar nada;
// ativar devolve tudo como estava. Excluir bloqueia na hora e apaga de vez em
// 30 dias (até lá dá para desfazer). Quem grava é o servidor (Edge Function
// situacao-buffet com service_role); a tela só lê e pede.
//
// A leitura vem de duas RPCs do schema calendario que conferem o admin antes de
// tudo: admin_buffets (a lista com a situação de cada um) e
// admin_buffet_previa_exclusao (o que sai junto, para a confirmação).
import type { QueryClient } from '@tanstack/react-query';
import { cal } from '@/integrations/supabase/client';
import { diaDoVencimento } from '@/lib/permissoes';

export type SituacaoBuffet = 'ativo' | 'bloqueado' | 'em_exclusao';
export type AcaoBuffet = 'bloquear' | 'ativar' | 'excluir' | 'desfazer_exclusao';

export interface BuffetSituacao {
  owner_id: string;
  nome: string | null;
  email: string | null;
  situacao: SituacaoBuffet;
  definido_em: string | null;
  definido_por_nome: string | null;
  apagar_em: string | null;
  apagado_em: string | null;
  protegido: boolean;
  membros: number;
  membros_com_login: number;
  membros_bloqueados: number;
}

export interface MembroQueSai {
  member_id: string;
  nome: string;
  email: string | null;
  tem_login: boolean;
  bloqueado: boolean;
  conta_sai: boolean;
  em_outro_buffet: boolean;
}

export interface PreviaExclusao {
  owner_id: string;
  nome: string | null;
  email: string | null;
  situacao: SituacaoBuffet;
  apagar_em: string | null;
  protegido: boolean;
  motivo_protecao: 'admin' | 'voce_mesmo' | null;
  tem_whatsapp: boolean;
  membros: MembroQueSai[];
  contagens: {
    eventos: number;
    acoes: number;
    operacoes: number;
    clientes: number;
    negocios: number;
    contas_no_login: number;
  };
}

export const CHAVE_BUFFETS_SITUACAO = ['admin-buffets-situacao'] as const;

export const ROTULO_SITUACAO: Record<SituacaoBuffet, string> = {
  ativo: 'Ativo',
  bloqueado: 'Bloqueado',
  em_exclusao: 'Em exclusão',
};

/** Por que o buffet não pode ser bloqueado nem excluído (os mesmos textos do servidor). */
export const MOTIVO_PROTEGIDO_ADMIN = 'O buffet do administrador não pode ser bloqueado nem excluído.';
export const MOTIVO_PROTEGIDO_VOCE = 'Você não pode bloquear nem excluir a sua própria conta.';
export const MOTIVO_TEM_WHATSAPP = 'Este buffet tem um número de WhatsApp. Apague o número antes de excluir o buffet.';

/** A situação de todos os buffets (só o admin; o banco recusa os outros). */
export async function listarSituacaoDosBuffets(): Promise<BuffetSituacao[]> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (cal() as any).rpc('admin_buffets');
  if (error) throw error;
  return (data ?? []) as BuffetSituacao[];
}

/** O que sai junto com o buffet: membros e contagens, para a confirmação. */
export async function previaDaExclusao(ownerId: string): Promise<PreviaExclusao> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (cal() as any).rpc('admin_buffet_previa_exclusao', { p_owner: ownerId });
  if (error) throw error;
  if (!data) throw new Error('Buffet não encontrado.');
  return data as PreviaExclusao;
}

/** O nome na frase: minúsculo, espaços únicos, até 40 caracteres. */
function nomeDaFrase(nome: string | null): string {
  const limpo = (nome ?? '').toLowerCase().replace(/\s+/g, ' ').trim();
  return limpo.slice(0, 40).trim() || 'buffet';
}

/**
 * A frase que o admin digita para excluir: "excluir <nome> <número>".
 *
 * O número muda a cada abertura do diálogo (de 1000 a 9999): é o que impede o
 * clique no automático, porque não dá para decorar a frase de uma vez para a
 * outra. Nome vazio vira "buffet" (quem chama passa o e-mail quando não há nome).
 */
export function gerarFraseDeExclusao(nome: string | null, aleatorio: () => number = Math.random): string {
  const sorteio = Math.min(Math.max(aleatorio(), 0), 0.999999);
  const numero = 1000 + Math.floor(sorteio * 9000);
  return `excluir ${nomeDaFrase(nome)} ${numero}`;
}

/** A digitada confere com a frase: pontas aparadas, espaços repetidos viram um, maiúscula conta. */
export function fraseConfere(digitada: string, frase: string): boolean {
  if (!frase) return false;
  return digitada.trim().replace(/\s+/g, ' ') === frase;
}

/** dd/mm/aaaa do dia em Brasília; "" sem data ou com data inválida. */
export function diaEmTexto(iso: string | null): string {
  if (!iso || Number.isNaN(new Date(iso).getTime())) return '';
  const [ano, mes, dia] = diaDoVencimento(iso).split('-');
  return `${dia}/${mes}/${ano}`;
}

/**
 * Depois de mudar a situação de um buffet (deu certo ou não): a lista de
 * situações, a de buffets, a equipe de todos e a equipe deste buffet. No erro
 * também, porque a lista da tela podia estar velha.
 */
export function invalidarSituacaoDoBuffet(qc: QueryClient, ownerId: string) {
  qc.invalidateQueries({ queryKey: CHAVE_BUFFETS_SITUACAO });
  qc.invalidateQueries({ queryKey: ['admin-owners'] });
  qc.invalidateQueries({ queryKey: ['admin-all-members'] });
  qc.invalidateQueries({ queryKey: ['members', ownerId] });
}
