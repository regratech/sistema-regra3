// ============================================================
// REGRA 3 — Tela de Login
// ============================================================

import { supabase, configurado, traduzErro, AVISO_CONFIG } from '../../compartilhado/supabase.js';

// ---- Elementos ----
const form = document.getElementById('form-login');
const campoEmail = document.getElementById('campo-email');
const campoSenha = document.getElementById('campo-senha');
const btnEntrar = document.getElementById('btn-entrar');
const btnGoogle = document.getElementById('btn-google');
const btnOlho = document.getElementById('btn-olho');
const olhoAberto = document.getElementById('olho-aberto');
const olhoFechado = document.getElementById('olho-fechado');
const linkEsqueci = document.getElementById('link-esqueci');
const mensagem = document.getElementById('mensagem');

const URL_DASHBOARD = new URL('../dashboard/dashboard.html', window.location.href).href;
const URL_RECUPERAR = new URL('../recuperar-senha/recuperar-senha.html', window.location.href).href;

// ---- Utilitários ----
function mostrar(tipo, texto) {
  mensagem.className = 'mensagem ' + tipo;
  mensagem.textContent = texto;
}

function limparMensagem() {
  mensagem.className = 'mensagem';
  mensagem.textContent = '';
}

function carregando(estado) {
  btnEntrar.disabled = estado;
  btnGoogle.disabled = estado;
  btnEntrar.textContent = estado ? 'Entrando…' : 'Entrar';
}

// ---- Mostrar / ocultar senha ----
btnOlho.addEventListener('click', () => {
  const oculta = campoSenha.type === 'password';
  campoSenha.type = oculta ? 'text' : 'password';
  olhoAberto.style.display = oculta ? 'none' : '';
  olhoFechado.style.display = oculta ? '' : 'none';
  btnOlho.setAttribute('aria-label', oculta ? 'Ocultar senha' : 'Mostrar senha');
});

// ---- Login com e-mail e senha ----
form.addEventListener('submit', async (evento) => {
  evento.preventDefault();
  limparMensagem();

  const email = campoEmail.value.trim();
  const senha = campoSenha.value;

  if (!email || !senha) {
    mostrar('erro', 'Preencha o e-mail e a senha.');
    return;
  }

  if (!configurado) {
    mostrar('aviso', AVISO_CONFIG);
    return;
  }

  carregando(true);
  const { error } = await supabase.auth.signInWithPassword({ email, password: senha });
  carregando(false);

  if (error) {
    mostrar('erro', traduzErro(error.message));
    return;
  }

  mostrar('ok', 'Login realizado! Entrando…');
  window.location.href = URL_DASHBOARD;
});

// ---- Login com Google ----
btnGoogle.addEventListener('click', async () => {
  limparMensagem();

  if (!configurado) {
    mostrar('aviso', AVISO_CONFIG);
    return;
  }

  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: URL_DASHBOARD },
  });

  if (error) {
    mostrar('erro', 'Não foi possível iniciar o login com o Google.');
  }
});

// ---- Esqueci minha senha ----
linkEsqueci.addEventListener('click', async (evento) => {
  evento.preventDefault();
  limparMensagem();

  const email = campoEmail.value.trim();
  if (!email) {
    mostrar('aviso', 'Digite seu e-mail no campo acima e clique de novo em "Esqueci minha senha".');
    campoEmail.focus();
    return;
  }

  if (!configurado) {
    mostrar('aviso', AVISO_CONFIG);
    return;
  }

  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: URL_RECUPERAR,
  });

  if (error) {
    mostrar('erro', traduzErro(error.message));
    return;
  }
  // Mensagem genérica de propósito: não revela se o e-mail existe (anti-enumeração)
  mostrar('ok', 'Se este e-mail tiver uma conta, você receberá um link para redefinir a senha.');
});

// ---- Já logado? Vai direto para o painel ----
if (configurado) {
  const { data } = await supabase.auth.getSession();
  if (data && data.session) {
    window.location.href = URL_DASHBOARD;
  }
}
