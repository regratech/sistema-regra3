import React, { createContext, useContext, useEffect, useState } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';
import { getStatusDeAcesso, recadoDeAcessoEncerrado } from '@/lib/permissoes';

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
}

function traduzErro(msg: string): string {
  const mapa: Record<string, string> = {
    'Invalid login credentials': 'E-mail ou senha incorretos.',
    'Email not confirmed': 'E-mail ainda não confirmado.',
    'Too many requests': 'Muitas tentativas. Aguarde um momento e tente de novo.',
  };
  for (const chave in mapa) if (msg?.includes(chave)) return mapa[chave];
  return 'Não foi possível entrar. Tente novamente.';
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  session: null,
  loading: true,
  signIn: async () => ({ error: null }),
  signOut: async () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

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

    return () => sub.subscription.unsubscribe();
  }, []);

  const signIn: AuthContextType['signIn'] = async (email, password) => {
    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (error) return { error: traduzErro(error.message) };

    // Quem não tem mais acesso não entra no sistema: lê o recado aqui, na tela
    // de login. A sessão existe por um instante só porque é ela que permite
    // perguntar ao banco POR QUE o acesso acabou — e cai em seguida, para não
    // sobrar credencial válida circulando.
    //
    // Falha desta checagem NÃO barra ninguém: uma oscilação de rede não pode
    // trancar um cliente legítimo do lado de fora, e o que protege os dados é o
    // RLS, não esta tela.
    try {
      const recado = recadoDeAcessoEncerrado(await getStatusDeAcesso());
      if (recado) {
        await supabase.auth.signOut();
        return { error: null, aviso: recado };
      }
    } catch {
      /* segue o login */
    }
    return { error: null };
  };

  const signOut = async () => {
    await supabase.auth.signOut();
  };

  return (
    <AuthContext.Provider value={{ user, session, loading, signIn, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
