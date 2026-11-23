// Chamadas do Regra+ ao servidor das Encomendas. Autenticadas pelo token da
// sessão do Regra+ (Bearer), sem cookies: o servidor das Encomendas confere o
// token e devolve a loja ligada à conta.
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';

// Sem barra no fim: o caminho das chamadas já começa com "/".
export const ENDERECO_DAS_ENCOMENDAS: string = (
  import.meta.env.VITE_ENCOMENDAS_API || 'https://menu.festasalva.com.br'
).replace(/\/+$/, '');

export const MENSAGEM_PADRAO = 'Não foi possível carregar as Encomendas.';
export const MENSAGEM_SESSAO_TERMINOU = 'Sua sessão do Regra+ terminou. Entre de novo.';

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
  if (!token) throw new ErroDasEncomendas(MENSAGEM_SESSAO_TERMINOU, 401);
  let resposta: Response;
  try {
    resposta = await fetch(ENDERECO_DAS_ENCOMENDAS + caminho, {
      ...init,
      credentials: 'omit',
      headers: {
        ...(init.headers as Record<string, string> | undefined),
        Authorization: `Bearer ${token}`,
        ...(init.body != null ? { 'Content-Type': 'application/json' } : {}),
      },
    });
  } catch {
    // Rede fora do ar ou bloqueio de CORS: o "Failed to fetch" do navegador não serve para a tela.
    throw new ErroDasEncomendas(MENSAGEM_PADRAO, 0);
  }
  if (resposta.status === 204) return undefined as T;
  const corpo = await resposta.json().catch(() => null);
  // Sessão do Regra+ recusada pelo servidor: a mesma mensagem de quando nem há token.
  if (resposta.status === 401) throw new ErroDasEncomendas(MENSAGEM_SESSAO_TERMINOU, 401);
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

// O endereço da loja da última entrada lida: os endereços das fotos e dos vídeos dos produtos levam o caminho dela
// (`midias.ts`). Esquecido quando a entrada é recusada (sessão terminada, sem vínculo): nunca fica o de outra loja.
let enderecoDaLoja: string | undefined;

/** O `loja.endereco` da última entrada lida; `undefined` antes dela ou depois de uma recusa. */
export const enderecoDaLojaDaEntrada = (): string | undefined => enderecoDaLoja;

export async function buscarEntrada(): Promise<EntradaNasEncomendas> {
  try {
    const entrada = await chamarEncomendas<EntradaNasEncomendas>('/api/regramais/entrada');
    enderecoDaLoja = typeof entrada?.loja?.endereco === 'string' ? entrada.loja.endereco : undefined;
    return entrada;
  } catch (erro) {
    enderecoDaLoja = undefined;
    throw erro;
  }
}

export const listarVinculos = () => chamarEncomendas<VinculosDasEncomendas>('/api/regramais/vinculos');

export const ligarLoja = (donoId: string, buffetId: string) =>
  chamarEncomendas<void>(`/api/regramais/vinculos/${encodeURIComponent(donoId)}`, {
    method: 'PUT',
    body: JSON.stringify({ buffetId }),
  });

export const desligarLoja = (donoId: string) =>
  chamarEncomendas<void>(`/api/regramais/vinculos/${encodeURIComponent(donoId)}`, { method: 'DELETE' });

export const useEntradaNasEncomendas = () => {
  const { user } = useAuth();
  // O id do usuário na chave: quem entrar depois do logout não vê a loja do anterior.
  return useQuery({ queryKey: ['encomendas', 'entrada', user?.id], queryFn: () => buscarEntrada(), retry: false });
};
