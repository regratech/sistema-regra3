import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';
import { getStatusDeAcesso, RECADO_BLOQUEADO_NO_LOGIN, recadoDeAcessoEncerrado } from '@/lib/permissoes';

// Autenticação real via Supabase (projeto Regra 3).
// Cadastro é fechado: contas são criadas pelo administrador.

interface AuthContextType {
  user: User | null;
  session: Session | null;
  loading: boolean;
  /**
   * `error` = não conseguiu entrar (senha errada, etc).
   * `aviso` = as credenciais estavam certas, mas o acesso acabou — a sessão foi
   * encerrada e o recado explica por quê. São coisas diferentes na tela: uma é
   * erro, a outra é uma renovação esperando para acontecer.
   */
  signIn: (email: string, password: string) => Promise<{ error: string | null; aviso?: string | null }>;
  signOut: () => Promise<void>;
  /**
   * Encerra a sessão de quem perdeu o acesso com ela aberta (prazo vencido ou
   * conta bloqueada) e
   * deixa o recado para a tela de login. Devolve se a sessão caiu mesmo; nunca
   * lança (falha de rede deixa a sessão como está).
   */
  encerrarSessao: (recado: string) => Promise<boolean>;
  /**
   * Recado guardado para a tela de login (null = nenhum). Mora aqui, e não na
   * tela, porque a tela de login é desmontada e montada de novo no meio do
   * encerramento: o recado precisa sobreviver a isso.
   */
  avisoDeSaida: string | null;
  /**
   * A tela de login chama ao mostrar o recado, para ele não voltar depois.
   * Apaga também o recado guardado para as outras abas.
   */
  limparAvisoDeSaida: () => void;
  /**
   * Recado que outra aba guardou ao encerrar a sessão (null = nenhum ou já
   * vencido). Lê e apaga: a tela de login usa quando não há o do contexto.
   */
  retirarRecadoGuardado: () => string | null;
}

// Recado de saída guardado para as outras abas. O signOut derruba a sessão em
// todas, mas o recado mora no estado de uma aba só: sem isto, a aba de trás
// caía no login sem dizer que o prazo venceu. A validade é curta porque o
// recado só serve para o encerramento que acabou de acontecer.
const CHAVE_RECADO = 'regra3:recado-de-saida';
const VALIDADE_RECADO_MS = 10 * 60_000;

/** O recado de um valor guardado (null = inválido ou vencido). */
function recadoValido(valor: string | null): string | null {
  if (!valor) return null;
  try {
    const r = JSON.parse(valor) as { texto?: unknown; ate?: unknown } | null;
    if (typeof r?.texto !== 'string' || !r.texto || typeof r.ate !== 'number') return null;
    return r.ate > Date.now() ? r.texto : null;
  } catch {
    return null;
  }
}

// Todo acesso ao localStorage fica em try/catch: aba anônima ou dados do site
// bloqueados lançam, e o recado guardado é só um reforço do que está no estado.
function guardarRecado(texto: string) {
  try {
    localStorage.setItem(CHAVE_RECADO, JSON.stringify({ texto, ate: Date.now() + VALIDADE_RECADO_MS }));
  } catch {
    /* fica só o recado desta aba */
  }
}

function apagarRecadoGuardado() {
  try {
    localStorage.removeItem(CHAVE_RECADO);
  } catch {
    /* nada a apagar */
  }
}

function retirarRecadoGuardado(): string | null {
  let valor: string | null;
  try {
    valor = localStorage.getItem(CHAVE_RECADO);
  } catch {
    return null;
  }
  // Apaga o lido e o vencido: o recado aparece uma vez só.
  if (valor !== null) apagarRecadoGuardado();
  return recadoValido(valor);
}

function traduzErro(erro: { message?: string; code?: string } | null | undefined): string {
  const msg = erro?.message ?? '';
  // Conta banida no Auth (buffet bloqueado ou membro bloqueado, 07/10/2026):
  // o Supabase responde `user_banned` antes de existir sessão, então não dá
  // para perguntar ao banco se foi o buffet ou o membro.
  if (erro?.code === 'user_banned' || /banned/i.test(msg)) return RECADO_BLOQUEADO_NO_LOGIN;
  const mapa: Record<string, string> = {
    'Invalid login credentials': 'E-mail ou senha incorretos.',
    'Email not confirmed': 'E-mail ainda não confirmado.',
    'Too many requests': 'Muitas tentativas. Aguarde um momento e tente de novo.',
  };
  for (const chave in mapa) if (msg.includes(chave)) return mapa[chave];
  return 'Não foi possível entrar. Tente novamente.';
}

// Exportado só para a prévia dos cardápios (harness-cardapios.html), que entrega um usuário de mentira sem passar pelo Supabase.
// eslint-disable-next-line react-refresh/only-export-components
export const AuthContext = createContext<AuthContextType>({
  user: null,
  session: null,
  loading: true,
  signIn: async () => ({ error: null }),
  signOut: async () => {},
  encerrarSessao: async () => false,
  avisoDeSaida: null,
  limparAvisoDeSaida: () => {},
  retirarRecadoGuardado: () => null,
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [avisoDeSaida, setAvisoDeSaida] = useState<string | null>(null);

  useEffect(() => {
    // Assina mudanças de sessão primeiro, depois carrega a sessão atual.
    const { data: sub } = supabase.auth.onAuthStateChange((_event, newSession) => {
      setSession(newSession);
      setUser(newSession?.user ?? null);
      setLoading(false);
    });

    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setUser(data.session?.user ?? null);
      setLoading(false);
    });

    // Outra aba encerrou a sessão por vencimento: o recado chega aqui quando
    // ela o guarda, antes do signOut, e passa a valer para esta aba também. O
    // evento traz o valor gravado, então chega certo mesmo que a outra aba já
    // o tenha apagado ao mostrar. A remoção (valor nulo) não muda nada aqui.
    const aoGuardarEmOutraAba = (e: StorageEvent) => {
      if (e.key !== CHAVE_RECADO) return;
      const recado = recadoValido(e.newValue);
      if (recado) setAvisoDeSaida(recado);
    };
    window.addEventListener('storage', aoGuardarEmOutraAba);

    return () => {
      sub.subscription.unsubscribe();
      window.removeEventListener('storage', aoGuardarEmOutraAba);
    };
  }, []);

  const signIn: AuthContextType['signIn'] = async (email, password) => {
    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (error) return { error: traduzErro(error as { message?: string; code?: string }) };

    // Quem não tem mais acesso não entra no sistema: lê o recado aqui, na tela
    // de login. A sessão existe por um instante só porque é ela que permite
    // perguntar ao banco POR QUE o acesso acabou — e cai em seguida, para não
    // sobrar credencial válida circulando.
    //
    // Falha desta checagem NÃO barra ninguém: uma oscilação de rede não pode
    // trancar um cliente legítimo do lado de fora. Quem entrar assim ainda passa
    // pela vigia do acesso (useVigiaDoAcesso), que pergunta de novo com a sessão
    // aberta. As RLS do schema calendario ainda não olham o prazo (fica para
    // depois, decisão do dono de 16/09/2026).
    try {
      const recado = recadoDeAcessoEncerrado(await getStatusDeAcesso());
      if (recado) {
        // O recado fica também no contexto: enquanto esta checagem roda, a
        // sessão nova põe a rota pública em espera e a tela de login é
        // desmontada, então o retorno abaixo chegaria a uma tela que já saiu.
        setAvisoDeSaida(recado);
        await supabase.auth.signOut();
        return { error: null, aviso: recado };
      }
    } catch {
      /* segue o login */
    }
    return { error: null };
  };

  const signOut = async () => {
    // Sair por vontade própria não repete o recado de uma saída anterior.
    setAvisoDeSaida(null);
    apagarRecadoGuardado();
    await supabase.auth.signOut();
  };

  const encerrarSessao = useCallback(async (recado: string) => {
    setAvisoDeSaida(recado);
    // Guardado ANTES do signOut: as outras abas recebem o recado antes de a
    // sessão cair nelas.
    guardarRecado(recado);
    try {
      const { error } = await supabase.auth.signOut();
      return !error;
    } catch {
      return false;
    }
  }, []);

  const limparAvisoDeSaida = useCallback(() => {
    setAvisoDeSaida(null);
    apagarRecadoGuardado();
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user, session, loading, signIn, signOut,
        encerrarSessao, avisoDeSaida, limparAvisoDeSaida, retirarRecadoGuardado,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
