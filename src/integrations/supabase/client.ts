// Cliente Supabase — Sistema Regra 3
// As credenciais vêm do .env (VITE_*), permitindo dev/produção separados.
import { createClient } from '@supabase/supabase-js';
import type { Database } from './types';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string;
const SUPABASE_PUBLISHABLE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string;

if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY) {
  throw new Error(
    'Supabase não configurado: defina VITE_SUPABASE_URL e VITE_SUPABASE_PUBLISHABLE_KEY no arquivo .env'
  );
}

// Import the supabase client like this:
// import { supabase } from "@/integrations/supabase/client";
export const supabase = createClient<Database>(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: {
    storage: localStorage,
    persistSession: true,
    autoRefreshToken: true,
  },
});

// As tabelas do calendário vivem no schema `calendario` no nosso banco.
// (Os tipos gerados as descrevem sob `public`, mas a estrutura é idêntica.)
// Query builder já apontado para esse schema, reaproveitando a sessão atual.
// Chamado como função para sempre pegar os headers de auth mais recentes.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const cal = () => supabase.schema("calendario" as any);

// As tabelas do CRM/ERP vivem no schema `public` real do banco (modelo
// fato/dimensão do Módulo 2 em diante). Como os tipos gerados descrevem o
// calendário sob `public`, este handle é destipado de propósito — os tipos do
// CRM ficam em `@/lib/crm`.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const db = () => supabase.schema("public" as any) as any;
