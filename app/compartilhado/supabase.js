// ============================================================
// Cliente Supabase compartilhado — único ponto de conexão.
// Todas as telas importam daqui.
// ============================================================

import { SUPABASE_URL, SUPABASE_ANON_KEY } from '../config/config.js';

export const configurado =
  Boolean(SUPABASE_ANON_KEY) && !SUPABASE_ANON_KEY.startsWith('COLE_');

export const AVISO_CONFIG =
  'A conexão com o banco ainda não foi configurada. ' +
  'Cole a chave "anon public" em app/config/config.js para ativar o login.';

export let supabase = null;

if (configurado) {
  const { createClient } = await import(
    'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm'
  );
  supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
}

// Traduz mensagens de erro comuns do Supabase Auth
export function traduzErro(msg) {
  const mapa = {
    'Invalid login credentials': 'E-mail ou senha incorretos.',
    'Email not confirmed': 'E-mail ainda não confirmado. Verifique sua caixa de entrada.',
    'User not found': 'Usuário não encontrado.',
    'Too many requests': 'Muitas tentativas. Aguarde um momento e tente de novo.',
    'Password should be at least': 'A senha precisa ter no mínimo 8 caracteres.',
    'New password should be different': 'A nova senha precisa ser diferente da anterior.',
  };
  for (const chave in mapa) {
    if (msg && msg.includes(chave)) return mapa[chave];
  }
  return 'Algo deu errado. Tente novamente.';
}
