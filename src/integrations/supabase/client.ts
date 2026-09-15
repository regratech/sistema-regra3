// Cliente Supabase — Sistema Regra 3
// As credenciais vêm do .env (VITE_*), permitindo dev/produção separados.
import { createClient } from '@supabase/supabase-js';
import type { Database } from './types';
import type { OrigemDeEmail } from '@/lib/email-envio';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string;
const SUPABASE_PUBLISHABLE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string;

if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY) {
  throw new Error(
    'Supabase não configurado: defina VITE_SUPABASE_URL e VITE_SUPABASE_PUBLISHABLE_KEY no arquivo .env'
  );
}

// Import the supabase client like this:
// import { supabase } from "@/integrations/supabase/client";
//
// Fluxo `implicit` (o padrão), escrito para ninguém trocar sem pensar: os links
// de convite e de recuperação voltam com a sessão no hash (#access_token=...)
// e abrem em QUALQUER navegador. No `pkce` o link só abre no mesmo navegador
// que pediu o e-mail (o verificador fica no localStorage dele), e o convite,
// que nasce no servidor, nunca abriria. A tela /redefinir-senha também sabe
// tratar `?code=` e `?token_hash=`, para o dia em que isso mudar.
export const supabase = createClient<Database>(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: {
    storage: localStorage,
    persistSession: true,
    autoRefreshToken: true,
    flowType: 'implicit',
    detectSessionInUrl: true,
  },
});

/**
 * Endereço da tela de senha que vai dentro dos e-mails de convite e de
 * recuperação.
 *
 * Só usa a origem atual quando ela é https (o site no ar ou uma prévia). Em
 * desenvolvimento a origem é `http://localhost:...`: o link que chegaria ao
 * cliente não abre na máquina dele, e o Supabase nem aceita esse endereço (troca
 * pela raiz do site, onde a recuperação pulava a tela de senha).
 *
 * `tipo=convite` vai na query porque ela sobrevive ao redirecionamento de erro
 * do Supabase (link vencido ou já usado), e o hash com `type=invite` não.
 *
 * `origem` diz de qual ponto do site saiu o pedido (esqueci_senha,
 * reenvio_envelope, meus_dados...). O Supabase Auth devolve este endereço
 * inteiro ao gancho de envio de e-mail (`email_data.redirect_to`), que lê a
 * origem dali para a auditoria da subaba Enviados. É rótulo, não prova: quem
 * chama o Auth declara o que quiser, e o gancho só aceita as origens que de
 * fato passam por ele. A tela /redefinir-senha ignora o parâmetro.
 *
 * URLSearchParams, e não texto colado: com `tipo` e `origem` juntos a ordem e
 * a codificação ficam sempre as mesmas, e nada fura a query.
 */
const SITE_NO_AR = 'https://regramais.regra3.com.br';
export function urlDaTelaDeSenha(tipo?: 'convite', origem?: OrigemDeEmail): string {
  const site = window.location.protocol === 'https:' ? window.location.origin : SITE_NO_AR;
  const query = new URLSearchParams();
  if (tipo) query.set('tipo', tipo);
  if (origem) query.set('origem', origem);
  const texto = query.toString();
  return `${site}/redefinir-senha${texto ? `?${texto}` : ''}`;
}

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
