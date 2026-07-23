import React, { createContext, useContext, useState } from 'react';
import { LOCAL_USER_ID } from '@/lib/supabase-store';

// ⚠️ VERSÃO LOCAL (login sem backend)
// A tela de login foi restaurada, mas a autenticação é feita 100% no navegador
// contra uma lista fixa de usuários de teste (sem Supabase). Ideal só para
// visualização/preview. Para reativar o login real, restaure a versão original.

export type LocalRole = 'admin' | 'user';

export interface LocalUser {
  id: string;
  email: string;
  created_at: string;
  user_metadata: { full_name: string; role: LocalRole };
}

// Usuários de teste (login / senha fixos):
export const LOCAL_ACCOUNTS: { email: string; password: string; user: LocalUser }[] = [
  {
    email: 'admin@regra3.local',
    password: 'admin123',
    user: {
      id: LOCAL_USER_ID, // dono do seed existente
      email: 'admin@regra3.local',
      created_at: '2026-01-01T00:00:00.000Z',
      user_metadata: { full_name: 'Admin Regra 3', role: 'admin' },
    },
  },
  {
    email: 'buffet@regra3.local',
    password: 'buffet123',
    user: {
      id: 'user-normal',
      email: 'buffet@regra3.local',
      created_at: '2026-01-01T00:00:00.000Z',
      user_metadata: { full_name: 'Dono do Buffet', role: 'user' },
    },
  },
];

const AUTH_KEY = 'cal-local-auth';

interface AuthContextType {
  user: LocalUser | null;
  session: LocalUser | null;
  loading: boolean;
  signIn: (email: string, password: string) => Promise<{ error: string | null }>;
  signOut: () => Promise<void>;
}

function loadStoredUser(): LocalUser | null {
  try {
    const email = localStorage.getItem(AUTH_KEY);
    if (!email) return null;
    return LOCAL_ACCOUNTS.find((a) => a.email === email)?.user ?? null;
  } catch {
    return null;
  }
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  session: null,
  loading: false,
  signIn: async () => ({ error: null }),
  signOut: async () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<LocalUser | null>(() => loadStoredUser());

  const signIn: AuthContextType['signIn'] = async (email, password) => {
    const match = LOCAL_ACCOUNTS.find(
      (a) => a.email.toLowerCase() === email.trim().toLowerCase() && a.password === password
    );
    if (!match) return { error: 'E-mail ou senha incorretos.' };
    localStorage.setItem(AUTH_KEY, match.email);
    setUser(match.user);
    return { error: null };
  };

  const signOut = async () => {
    localStorage.removeItem(AUTH_KEY);
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, session: user, loading: false, signIn, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
