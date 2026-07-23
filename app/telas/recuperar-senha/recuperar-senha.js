// ============================================================
// REGRA 3 — Redefinição de senha
// O usuário chega aqui pelo link do e-mail de recuperação.
// O SDK do Supabase troca o token da URL por uma sessão de
// recuperação automaticamente; com ela, atualizamos a senha.
// ============================================================

import { supabase, configurado, traduzErro, AVISO_CONFIG } from '../../compartilhado/supabase.js';

const painelForm = document.getElementById('painel-form');
const painelInvalido = document.getElementById('painel-invalido');
const painelSucesso = document.getElementById('painel-sucesso');
const form = document.getElementById('form-senha');
const campoNova = document.getElementById('campo-nova');
const campoConfirma = document.getElementById('campo-confirma');
const btnSalvar = document.getElementById('btn-salvar');
const btnOlho = document.getElementById('btn-olho');
const olhoAberto = document.getElementById('olho-aberto');
const olhoFechado = document.getElementById('olho-fechado');
const mensagem = document.getElementById('mensagem');

function mostrar(tipo, texto) {
  mensagem.className = 'mensagem ' + tipo;
  mensagem.textContent = texto;
}

function trocarPainel(painel) {
  painelForm.hidden = true;
  painelInvalido.hidden = true;
  painelSucesso.hidden = true;
  painel.hidden = false;
}

btnOlho.addEventListener('click', () => {
  const oculta = campoNova.type === 'password';
  campoNova.type = oculta ? 'text' : 'password';
  campoConfirma.type = oculta ? 'text' : 'password';
  olhoAberto.style.display = oculta ? 'none' : '';
  olhoFechado.style.display = oculta ? '' : 'none';
});

// ---- Valida a sessão de recuperação ao carregar ----
if (!configurado) {
  mostrar('aviso', AVISO_CONFIG);
  btnSalvar.disabled = true;
} else {
  // Pequena espera para o SDK processar o token vindo na URL
  await new Promise((resolve) => setTimeout(resolve, 400));
  const { data } = await supabase.auth.getSession();
  if (!data || !data.session) {
    trocarPainel(painelInvalido);
  }
}

// ---- Salvar nova senha ----
form.addEventListener('submit', async (evento) => {
  evento.preventDefault();
  mensagem.className = 'mensagem';

  const nova = campoNova.value;
  const confirma = campoConfirma.value;

  if (nova.length < 8) {
    mostrar('erro', 'A senha precisa ter no mínimo 8 caracteres.');
    return;
  }
  if (nova !== confirma) {
    mostrar('erro', 'As senhas não conferem. Digite a mesma senha nos dois campos.');
    return;
  }

  btnSalvar.disabled = true;
  btnSalvar.textContent = 'Salvando…';

  const { error } = await supabase.auth.updateUser({ password: nova });

  btnSalvar.disabled = false;
  btnSalvar.textContent = 'Salvar nova senha';

  if (error) {
    mostrar('erro', traduzErro(error.message));
    return;
  }

  trocarPainel(painelSucesso);
});
