import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { supabase, urlDaTelaDeSenha } from '@/integrations/supabase/client';
import { useBarrasEscuras } from '@/hooks/use-barras-escuras';
import { validarEndereco } from '@/lib/email-envio';
import logo from '@/assets/logo-regra3.png';

/**
 * `sugestao` é o endereço provavelmente certo (gmial.com vira gmail.com), com o
 * botão de usar; `detalhe` é um segundo parágrafo de aviso dentro do recado.
 */
type Msg = { tipo: 'erro' | 'ok' | 'aviso'; texto: string; detalhe?: string; sugestao?: string } | null;

export default function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState<Msg>(null);
  const navigate = useNavigate();
  const { signIn, avisoDeSaida, limparAvisoDeSaida, retirarRecadoGuardado } = useAuth();
  // Tela escura → barras do celular escuras (a de navegação ficava branca).
  useBarrasEscuras();

  // Recado de quem teve a sessão encerrada: prazo vencido, no login ou com a
  // página aberta (decisão do dono de 16/09/2026). Vem do contexto porque esta
  // tela é montada de novo no meio do encerramento; lido uma vez, sai de lá.
  // Sem ele, vale o que outra aba guardou ao encerrar a sessão: o signOut
  // derruba todas as abas, mas o recado só existia na que encerrou.
  useEffect(() => {
    const recado = avisoDeSaida ?? retirarRecadoGuardado?.() ?? null;
    if (!recado) return;
    setPassword('');
    setMsg({ tipo: 'aviso', texto: recado });
    limparAvisoDeSaida?.();
  }, [avisoDeSaida, limparAvisoDeSaida, retirarRecadoGuardado]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    if (!email.trim() || !password) {
      setMsg({ tipo: 'erro', texto: 'Preencha o e-mail e a senha.' });
      return;
    }
    setLoading(true);
    const { error, aviso } = await signIn(email.trim(), password);
    setLoading(false);
    if (error) {
      setMsg({ tipo: 'erro', texto: error });
    } else if (aviso) {
      // Senha certa, acesso encerrado: a pessoa fica aqui mesmo e lê o motivo,
      // com a data. Não é erro — é uma renovação esperando, e a cor acompanha.
      setPassword('');
      setMsg({ tipo: 'aviso', texto: aviso });
    } else {
      // A raiz decide a tela inicial conforme o grupo de acesso do buffet
      // (quem não vê campanhas não pode cair em /eventos).
      navigate('/', { replace: true });
    }
  };

  const handleEsqueci = async (e: React.MouseEvent) => {
    e.preventDefault();
    setMsg(null);
    if (!email.trim()) {
      setMsg({ tipo: 'aviso', texto: 'Digite seu e-mail no campo acima e clique de novo em "Esqueci minha senha".' });
      return;
    }
    // O endereço é conferido ANTES de pedir o link (pedido do dono em
    // 15/09/2026: evitar e-mail que volta). Só a parte sem rede: formato, domínio
    // de teste e erro de digitação, com o endereço certo a um clique. Não revela
    // nada sobre a conta: a mesma frase sai para quem tem e para quem não tem
    // conta, porque ela depende só do que foi digitado. O servidor confere de novo
    // (DNS, lista de bloqueio, acesso) e, se recusar, responde como se tivesse
    // enviado, então a mensagem de sucesso lá embaixo continua a mesma.
    const endereco = validarEndereco(email);
    if (!endereco.ok) {
      setMsg({ tipo: 'erro', texto: endereco.mensagem, sugestao: endereco.sugestao });
      return;
    }
    // O endereço da tela de senha sai do mesmo lugar que o do convite: fora do
    // https (desenvolvimento) ele aponta para o site no ar, senão o link voltava
    // para a raiz e a pessoa entrava no sistema sem ver a tela de senha.
    // `esqueci_senha` é o rótulo que a auditoria (Configurações, E-mails,
    // Enviados) mostra quando o gancho de envio do Auth está ligado.
    const { error } = await supabase.auth.resetPasswordForEmail(endereco.email, {
      redirectTo: urlDaTelaDeSenha(undefined, 'esqueci_senha'),
    });
    if (error) {
      const rl = (error as { code?: string }).code === 'over_email_send_rate_limit' || /rate limit/i.test(error.message);
      setMsg(
        rl
          ? { tipo: 'aviso', texto: 'Muitos e-mails enviados agora. Aguarde alguns minutos e tente de novo.' }
          : { tipo: 'erro', texto: 'Não foi possível enviar o e-mail de recuperação.' }
      );
    } else {
      // Domínio que existe mas quase sempre é outro mal digitado (gm.com): o
      // pedido segue, e o recado lembra de conferir, com o certo a um clique.
      setMsg({
        tipo: 'ok',
        texto: 'Se este e-mail tiver uma conta, você receberá um link para redefinir a senha.',
        detalhe: endereco.aviso,
        sugestao: endereco.sugestao,
      });
    }
  };

  // Troca o e-mail pelo sugerido e apaga o recado: o próximo clique em
  // "Esqueci minha senha" já vai com o endereço certo.
  const usarSugestao = (sugerido: string) => {
    setEmail(sugerido);
    setMsg(null);
  };

  const preencher = (e: string, p: string) => {
    setEmail(e);
    setPassword(p);
  };

  return (
    <div className="login-regra3">
      <style>{CSS}</style>
      <main className="tela-login">
        {/* ===== Painel da marca (esquerda) ===== */}
        <section className="painel-marca" aria-hidden="true">
          <span className="marca-tres">3</span>
          <img className="marca-logo" src={logo} alt="Regra 3 · Soluções para buffet" />
          <div className="marca-conteudo">
            <h1>
              Menos erros.<br />Mais organização.<br />
              <em>Mais lucro.</em>
            </h1>
          </div>
          <p className="marca-rodape">© 2026 Regra 3 · Soluções para buffet</p>
        </section>

        {/* ===== Painel do formulário (direita) ===== */}
        <section className="painel-form">
          <div className="faixa-mobile">
            <img src={logo} alt="Regra 3 · Soluções para buffet" />
            <p className="faixa-sub">
              Menos erros. Mais organização.<br /><em>Mais lucro.</em>
            </p>
          </div>

          <div className="cartao">
            <h2>Bem-vindo de volta</h2>
            <p className="cartao-sub">Entre para gerenciar o seu buffet.</p>

            <form onSubmit={handleLogin} noValidate>
              <label htmlFor="campo-email">E-mail</label>
              <input
                type="email"
                id="campo-email"
                placeholder="nome@regra3.com.br"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />

              <div className="linha-senha">
                <label htmlFor="campo-senha">Senha</label>
                <a href="#" className="link-discreto" onClick={handleEsqueci}>Esqueci minha senha</a>
              </div>
              <div className="campo-senha-wrap">
                <input
                  type={showPassword ? 'text' : 'password'}
                  id="campo-senha"
                  placeholder="Sua senha"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
                <button
                  type="button"
                  className="btn-olho"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                >
                  {showPassword ? (
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" /><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" /><path d="M14.12 14.12a3 3 0 1 1-4.24-4.24" /><line x1="1" y1="1" x2="23" y2="23" /></svg>
                  ) : (
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" /><circle cx="12" cy="12" r="3" /></svg>
                  )}
                </button>
              </div>

              {msg && (
                <div className={`mensagem ${msg.tipo}`} role={msg.tipo === 'erro' ? 'alert' : 'status'}>
                  {msg.texto}
                  {msg.detalhe && <span className="mensagem-detalhe">{msg.detalhe}</span>}
                  {msg.sugestao && (
                    <button type="button" className="usar-sugestao" onClick={() => usarSugestao(msg.sugestao!)}>
                      Usar {msg.sugestao}
                    </button>
                  )}
                </div>
              )}

              <button type="submit" className="btn btn-primario" disabled={loading}>
                {loading ? 'Entrando…' : 'Entrar'}
              </button>
            </form>

            {/* Atalhos de teste: SÓ em desenvolvimento — nunca vão para produção. */}
            {import.meta.env.DEV && (
              <div className="teste-rapido">
                <span>Testes:</span>
                <button type="button" onClick={() => preencher('admin@regra3.local', 'Admin@2026')}>👑 Admin</button>
                <button type="button" onClick={() => preencher('comum@regra3.local', 'Comum@2026')}>🧑‍🍳 Comum</button>
              </div>
            )}
          </div>

          <p className="rodape-form">Sistema Regra 3 · Gestão para buffets</p>
        </section>
      </main>
    </div>
  );
}

const CSS = `
.login-regra3 {
  --preto:#0c0c0c; --carvao:#161616; --creme:#faf7f1; --branco:#fff;
  --ambar:#e8a13a; --ambar-escuro:#c9861f; --texto:#1c1917; --texto-suave:#6f6a63;
  --borda:#e7e2d9; --erro:#c0392b; --ok:#1e7d43;
  --sombra-cartao:0 24px 60px -12px rgba(12,12,12,.18),0 4px 16px rgba(12,12,12,.06);
  font-family:'Inter',system-ui,-apple-system,sans-serif; color:var(--texto);
}
.login-regra3 * { box-sizing:border-box; }
.login-regra3 .tela-login { display:flex; height:100dvh; background:var(--creme); }

.login-regra3 .painel-marca {
  position:relative; flex:1 1 52%;
  background:
    radial-gradient(900px 500px at 85% 110%, rgba(232,161,58,.16), transparent 60%),
    radial-gradient(700px 420px at -10% -10%, rgba(255,255,255,.05), transparent 55%),
    var(--preto);
  color:var(--branco); display:flex; flex-direction:column; justify-content:space-between;
  padding:clamp(28px,5vh,52px) clamp(36px,4.5vw,60px); overflow:hidden;
}
.login-regra3 .marca-tres {
  position:absolute; right:-60px; bottom:-140px; font-family:'Archivo',sans-serif;
  font-weight:800; font-size:560px; line-height:1; color:transparent;
  -webkit-text-stroke:2px rgba(255,255,255,.07); user-select:none; pointer-events:none;
}
.login-regra3 .marca-logo { width:min(320px,62%); height:auto; mix-blend-mode:screen; }
.login-regra3 .marca-conteudo { position:relative; max-width:520px; }
.login-regra3 .marca-conteudo h1 {
  font-family:'Archivo',sans-serif; font-weight:800; font-size:clamp(30px,3.2vw,46px);
  line-height:1.12; letter-spacing:-.01em;
}
.login-regra3 .marca-conteudo h1 em { font-style:normal; color:var(--ambar); }
.login-regra3 .marca-rodape { position:relative; font-size:13px; color:rgba(255,255,255,.38); margin:0; }

.login-regra3 .painel-form { position:relative; flex:1 1 48%; display:flex; flex-direction:column; align-items:center; justify-content:center; padding:32px; }
.login-regra3 .faixa-mobile { display:none; }
.login-regra3 .faixa-sub { display:none; }

.login-regra3 .cartao { width:100%; max-width:440px; background:var(--branco); border:1px solid var(--borda); border-radius:10px; box-shadow:var(--sombra-cartao); padding:32px 36px 28px; }
.login-regra3 .cartao h2 { font-family:'Archivo',sans-serif; font-weight:700; font-size:24px; letter-spacing:-.01em; margin:0; }
.login-regra3 .cartao-sub { margin:6px 0 0; color:var(--texto-suave); font-size:15px; }

.login-regra3 .btn { display:flex; align-items:center; justify-content:center; gap:10px; width:100%; padding:12px 16px; border-radius:8px; font-family:'Inter',sans-serif; font-size:15px; font-weight:600; cursor:pointer; transition:transform .06s ease, box-shadow .15s ease, background .15s ease, border-color .15s ease; }
.login-regra3 .btn:active { transform:translateY(1px); }
.login-regra3 .btn-primario { background:var(--ambar); color:#241a05; border:none; box-shadow:0 10px 24px -8px rgba(232,161,58,.55); margin-top:18px; }
.login-regra3 .btn-primario:hover { background:var(--ambar-escuro); }
.login-regra3 .btn:disabled { opacity:.6; cursor:wait; }

.login-regra3 .cartao form { margin-top:14px; }

.login-regra3 label { display:block; font-size:13.5px; font-weight:600; margin:14px 0 6px; }
.login-regra3 input[type=email], .login-regra3 input[type=password], .login-regra3 input[type=text] {
  width:100%; padding:12px 14px; border:1.5px solid var(--borda); border-radius:8px;
  font-family:'Inter',sans-serif; font-size:15px; color:var(--texto); background:#fffdf9;
  transition:border-color .15s ease, box-shadow .15s ease;
}
.login-regra3 input::placeholder { color:#b5aea2; }
/*
  AUTOFILL sem o azul-acinzentado do navegador: quando o Chrome/Safari preenche
  o e-mail e a senha salvos, ele pinta o fundo do campo com uma cor própria que
  ignora o background. O único jeito de vencer é a sombra interna opaca da cor
  do campo (o background o navegador não deixa trocar), com a transição longa
  segurando o flash azul do primeiro render.
*/
.login-regra3 input:-webkit-autofill,
.login-regra3 input:-webkit-autofill:hover,
.login-regra3 input:-webkit-autofill:focus,
.login-regra3 input:-webkit-autofill:active {
  -webkit-box-shadow: 0 0 0 1000px #fffdf9 inset;
  box-shadow: 0 0 0 1000px #fffdf9 inset;
  -webkit-text-fill-color: var(--texto);
  caret-color: var(--texto);
  transition: background-color 99999s ease-out;
}
.login-regra3 input:autofill {
  box-shadow: 0 0 0 1000px #fffdf9 inset;
}
.login-regra3 input:focus { outline:none; border-color:var(--ambar); box-shadow:0 0 0 4px rgba(232,161,58,.16); }
/* Com foco E autofill, as duas sombras convivem: o anel âmbar por fora, o
   fundo creme por dentro — senão o foco apagava a correção do fundo. */
.login-regra3 input:-webkit-autofill:focus {
  box-shadow: 0 0 0 4px rgba(232,161,58,.16), 0 0 0 1000px #fffdf9 inset;
  -webkit-box-shadow: 0 0 0 4px rgba(232,161,58,.16), 0 0 0 1000px #fffdf9 inset;
}
.login-regra3 .linha-senha { display:flex; align-items:baseline; justify-content:space-between; }
.login-regra3 .linha-senha label { margin-bottom:6px; }
.login-regra3 .campo-senha-wrap { position:relative; }
.login-regra3 .campo-senha-wrap input { padding-right:48px; }
.login-regra3 .btn-olho { position:absolute; right:6px; top:50%; transform:translateY(-50%); border:none; background:transparent; color:var(--texto-suave); padding:8px; cursor:pointer; border-radius:6px; display:flex; }
.login-regra3 .btn-olho:hover { color:var(--texto); }
.login-regra3 .link-discreto { font-size:13px; font-weight:500; color:var(--ambar-escuro); text-decoration:none; }
.login-regra3 .link-discreto:hover { text-decoration:underline; }

/* overflow-wrap: a frase de erro de digitação cita o endereço inteiro, que é uma
   palavra só; comprido, ele vazava do recado no celular. */
.login-regra3 .mensagem { margin-top:14px; padding:11px 14px; border-radius:6px; font-size:14px; line-height:1.45; overflow-wrap:anywhere; }
.login-regra3 .mensagem.erro { background:#fdeceb; border:1px solid #f2c4bf; color:var(--erro); }
.login-regra3 .mensagem.ok { background:#e9f7ee; border:1px solid #bfe5cc; color:var(--ok); }
.login-regra3 .mensagem.aviso { background:#fdf6e7; border:1px solid #f0dcb0; color:#8a6414; }
/* O segundo parágrafo do recado (ex.: "confira se não era gmail.com") e o botão
   de usar o endereço sugerido. break-all: o e-mail é uma palavra só e,
   comprido, empurrava o cartão para fora da tela do celular. */
.login-regra3 .mensagem-detalhe { display:block; margin-top:6px; color:#8a6414; }
.login-regra3 .usar-sugestao {
  display:block; margin-top:8px; padding:5px 10px; border-radius:6px; border:1px solid currentColor;
  background:transparent; color:inherit; font:600 13.5px/1.35 'Inter',sans-serif; text-align:left;
  word-break:break-all; cursor:pointer;
}
.login-regra3 .usar-sugestao:hover { background:rgba(0,0,0,.04); }

.login-regra3 .teste-rapido { display:flex; align-items:center; gap:8px; margin-top:16px; font-size:12.5px; color:var(--texto-suave); }
.login-regra3 .teste-rapido button { border:1px solid var(--borda); background:#fffdf9; border-radius:6px; padding:4px 10px; font-size:12.5px; color:var(--texto-suave); cursor:pointer; }
.login-regra3 .teste-rapido button:hover { border-color:var(--ambar); color:var(--texto); }

.login-regra3 .rodape-form { position:absolute; bottom:18px; font-size:12.5px; color:#a39c8f; margin:0; }

@media (max-width:900px) {
  .login-regra3 .tela-login { height:auto; min-height:100dvh; }
  .login-regra3 .painel-marca { display:none; }
  .login-regra3 .painel-form {
    background:
      radial-gradient(560px 340px at 50% -6%, rgba(232,161,58,.20), transparent 62%),
      radial-gradient(460px 320px at 112% 106%, rgba(232,161,58,.10), transparent 60%),
      var(--preto);
    justify-content:center; overflow:hidden;
    padding:clamp(30px,6vh,52px) 20px calc(clamp(30px,6vh,52px) + env(safe-area-inset-bottom));
    gap:clamp(20px,3.4vh,30px);
  }
  /* O "3" da marca marca d'água, como no painel do desktop. */
  .login-regra3 .painel-form::after {
    content:'3'; position:absolute; right:-38px; bottom:-96px;
    font-family:'Archivo',sans-serif; font-weight:800; font-size:300px; line-height:1;
    color:transparent; -webkit-text-stroke:2px rgba(255,255,255,.06);
    user-select:none; pointer-events:none;
  }
  .login-regra3 .faixa-mobile,
  .login-regra3 .cartao,
  .login-regra3 .rodape-form { position:relative; z-index:1; }
  .login-regra3 .faixa-mobile { display:block; text-align:center; }
  .login-regra3 .faixa-mobile img { width:min(215px,56vw); height:auto; mix-blend-mode:screen; }
  .login-regra3 .faixa-sub {
    display:block; margin:14px auto 0; max-width:300px; text-align:center;
    font-size:14.5px; line-height:1.6; color:rgba(255,255,255,.6);
  }
  .login-regra3 .faixa-sub em { font-style:normal; font-weight:600; color:var(--ambar); }
  .login-regra3 .cartao {
    border-color:rgba(255,255,255,.10);
    box-shadow:0 30px 70px -24px rgba(0,0,0,.9), 0 0 0 1px rgba(232,161,58,.06);
  }
  /* Estático: junto do cartão, em vez de órfão no fim da tela. */
  .login-regra3 .rodape-form { position:static; margin:0; text-align:center; color:rgba(255,255,255,.42); }
}
@media (max-width:480px) {
  .login-regra3 .cartao { padding:28px 22px 24px; }
  .login-regra3 .cartao h2 { font-size:22px; }
}
`;
