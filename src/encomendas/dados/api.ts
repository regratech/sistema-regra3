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

// A conta e o token da última chamada que deu certo, só na memória desta aba (ver `aoSair`). Esquecidos quando a sessão
// acaba ou quando o servidor recusa o token.
let sessaoLembrada: { usuarioId: string; token: string } | undefined;

/**
 * `daConta`: o pedido só sai se a sessão de agora ainda for desta conta (o que ficou guardado para depois nunca vai com o
 * token de quem entrou em seguida na mesma aba).
 * `aoSair` (com `daConta`): a página está fechando e não dá tempo de ler a sessão, que é assíncrona. O pedido sai na hora,
 * com o token da última chamada que deu certo desta mesma conta; sem ele, pelo caminho de sempre.
 */
export async function chamarEncomendas<T>(caminho: string, init: RequestInit = {}, { daConta, aoSair }: { daConta?: string; aoSair?: boolean } = {}): Promise<T> {
  let usuarioId = daConta;
  let token = aoSair && daConta !== undefined && sessaoLembrada?.usuarioId === daConta ? sessaoLembrada.token : undefined;
  if (!token) {
    const { data } = await supabase.auth.getSession();
    token = data?.session?.access_token;
    usuarioId = data?.session?.user?.id;
    if (!token || usuarioId !== sessaoLembrada?.usuarioId) sessaoLembrada = undefined;
    if (!token || (daConta !== undefined && usuarioId !== daConta)) throw new ErroDasEncomendas(MENSAGEM_SESSAO_TERMINOU, 401);
  }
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
  if (resposta.ok && usuarioId) sessaoLembrada = { usuarioId, token };
  if (resposta.status === 401) sessaoLembrada = undefined;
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

// O endereço da loja da última entrada lida, com o usuário dela: os endereços das fotos e dos vídeos dos produtos levam
// o caminho dela (`midias.ts`). Esquecido quando a entrada é recusada (sessão terminada, sem vínculo), quando um vínculo
// muda e quando o link da loja muda; com outro usuário na sessão, não vale: nunca fica o de outra loja. Uma releitura que
// só não deu certo (sem rede, erro do servidor) não diz que a loja mudou: o da mesma conta continua.
let lojaLembrada: { usuarioId: string | undefined; endereco: string } | undefined;

const usuarioDaSessao = async (): Promise<string | undefined> => (await supabase.auth.getSession()).data?.session?.user?.id;

/** O `loja.endereco` da última entrada lida; `undefined` antes dela, depois de uma recusa ou de um vínculo mudado. */
export const enderecoDaLojaDaEntrada = (): string | undefined => lojaLembrada?.endereco;

/** O mesmo, mas só se a entrada foi lida para o usuário da sessão de agora (outro usuário: desconhecido). */
export async function enderecoDaLojaDaSessao(): Promise<string | undefined> {
  if (!lojaLembrada) return undefined;
  return (await usuarioDaSessao()) === lojaLembrada.usuarioId ? lojaLembrada.endereco : undefined;
}

export const esquecerOEnderecoDaLoja = (): void => {
  lojaLembrada = undefined;
};

const RECUSAS = [401, 403, 404];

export async function buscarEntrada(): Promise<EntradaNasEncomendas> {
  let usuarioId: string | undefined;
  try {
    usuarioId = await usuarioDaSessao();
    const entrada = await chamarEncomendas<EntradaNasEncomendas>('/api/regramais/entrada');
    lojaLembrada = typeof entrada?.loja?.endereco === 'string' ? { usuarioId, endereco: entrada.loja.endereco } : undefined;
    return entrada;
  } catch (erro) {
    const recusada = !(erro instanceof ErroDasEncomendas) || RECUSAS.includes(erro.status);
    if (recusada || lojaLembrada?.usuarioId !== usuarioId) lojaLembrada = undefined;
    throw erro;
  }
}

export const listarVinculos = () => chamarEncomendas<VinculosDasEncomendas>('/api/regramais/vinculos');

/** Um vínculo mudado pode trocar a loja desta conta: a lembrada sai (a próxima resposta com mídia relê a entrada). */
const esquecendoALoja = async <T>(chamada: Promise<T>): Promise<T> => {
  const r = await chamada;
  lojaLembrada = undefined;
  return r;
};

export const ligarLoja = (donoId: string, buffetId: string) =>
  esquecendoALoja(
    chamarEncomendas<void>(`/api/regramais/vinculos/${encodeURIComponent(donoId)}`, {
      method: 'PUT',
      body: JSON.stringify({ buffetId }),
    }),
  );

export const desligarLoja = (donoId: string) =>
  esquecendoALoja(chamarEncomendas<void>(`/api/regramais/vinculos/${encodeURIComponent(donoId)}`, { method: 'DELETE' }));

export const useEntradaNasEncomendas = () => {
  const { user } = useAuth();
  // O id do usuário na chave: quem entrar depois do logout não vê a loja do anterior.
  return useQuery({ queryKey: ['encomendas', 'entrada', user?.id], queryFn: () => buscarEntrada(), retry: false });
};
