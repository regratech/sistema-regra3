// Chamadas do Regra+ ao servidor das Encomendas. Autenticadas pelo token da
// sessão do Regra+ (Bearer), sem cookies: o servidor das Encomendas confere o
// token e devolve a loja ligada à conta.
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';

export const ENDERECO_DAS_ENCOMENDAS: string =
  import.meta.env.VITE_ENCOMENDAS_API || 'https://menu.festasalva.com.br';

export const MENSAGEM_PADRAO = 'Não foi possível carregar as Encomendas.';

export type MotivoDoErro = 'sem-vinculo' | 'bloqueado' | 'sem-aba';

export class ErroDasEncomendas extends Error {
  status: number;
  motivo?: MotivoDoErro;
  constructor(mensagem: string, status: number, motivo?: MotivoDoErro) {
    super(mensagem);
    this.name = 'ErroDasEncomendas';
    this.status = status;
    this.motivo = motivo;
  }
}

export async function chamarEncomendas<T>(caminho: string, init: RequestInit = {}): Promise<T> {
  const { data } = await supabase.auth.getSession();
  const token = data?.session?.access_token;
  if (!token) throw new ErroDasEncomendas('Sua sessão do Regra+ terminou. Entre de novo.', 401);
  const resposta = await fetch(ENDERECO_DAS_ENCOMENDAS + caminho, {
    ...init,
    credentials: 'omit',
    headers: {
      ...(init.headers as Record<string, string> | undefined),
      Authorization: `Bearer ${token}`,
      ...(init.body != null ? { 'Content-Type': 'application/json' } : {}),
    },
  });
  if (resposta.status === 204) return undefined as T;
  const corpo = await resposta.json().catch(() => null);
  if (!resposta.ok) {
    throw new ErroDasEncomendas(corpo?.erro ?? MENSAGEM_PADRAO, resposta.status, corpo?.motivo);
  }
  if (corpo == null) throw new ErroDasEncomendas(MENSAGEM_PADRAO, resposta.status);
  return corpo as T;
}

export interface LojaDasEncomendas { id: string; nome: string; endereco: string }
export interface EntradaNasEncomendas {
  loja: LojaDasEncomendas;
  papel: 'adm' | 'leitura';
  plataforma: boolean;
}
export interface VinculoDaLoja { donoId: string; buffetId: string }
export interface VinculosDasEncomendas { vinculos: VinculoDaLoja[]; lojas: LojaDasEncomendas[] }

export const buscarEntrada = () => chamarEncomendas<EntradaNasEncomendas>('/api/regramais/entrada');

export const listarVinculos = () => chamarEncomendas<VinculosDasEncomendas>('/api/regramais/vinculos');

export const ligarLoja = (donoId: string, buffetId: string) =>
  chamarEncomendas<void>(`/api/regramais/vinculos/${encodeURIComponent(donoId)}`, {
    method: 'PUT',
    body: JSON.stringify({ buffetId }),
  });

export const desligarLoja = (donoId: string) =>
  chamarEncomendas<void>(`/api/regramais/vinculos/${encodeURIComponent(donoId)}`, { method: 'DELETE' });

export const useEntradaNasEncomendas = () =>
  useQuery({ queryKey: ['encomendas', 'entrada'], queryFn: () => buscarEntrada(), retry: false });
