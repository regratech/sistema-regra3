// ============================================================
// REGRA 3 — Painel provisório (pós-login)
// ============================================================

import { supabase, configurado } from '../../compartilhado/supabase.js';

const alvo = document.getElementById('usuario');
const btnSair = document.getElementById('btn-sair');
const URL_LOGIN = new URL('../login/login.html', window.location.href).href;

if (configurado) {
  const { data } = await supabase.auth.getUser();
  if (!data || !data.user) {
    window.location.href = URL_LOGIN;
  } else {
    alvo.textContent = data.user.email;
  }

  btnSair.addEventListener('click', async () => {
    await supabase.auth.signOut();
    window.location.href = URL_LOGIN;
  });
} else {
  alvo.textContent = 'visitante (Supabase não configurado)';
  btnSair.addEventListener('click', () => {
    window.location.href = URL_LOGIN;
  });
}
