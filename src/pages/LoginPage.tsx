import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import logo from '@/assets/logo-regra3.png';

type Msg = { tipo: 'erro' | 'ok' | 'aviso'; texto: string } | null;

export default function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState<Msg>(null);
  const navigate = useNavigate();
  const { signIn } = useAuth();

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    if (!email.trim() || !password) {
      setMsg({ tipo: 'erro', texto: 'Preencha o e-mail e a senha.' });
      return;
    }
    setLoading(true);
    const { error } = await signIn(email.trim(), password);
    setLoading(false);
    if (error) {
      setMsg({ tipo: 'erro', texto: error });
    } else {
      navigate('/eventos', { replace: true });
    }
  };

  const handleGoogle = async () => {
    setMsg(null);
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: `${window.location.origin}/eventos` },
    });
    if (error) setMsg({ tipo: 'erro', texto: 'Não foi possível iniciar o login com o Google.' });
  };

  const handleEsqueci = async (e: React.MouseEvent) => {
    e.preventDefault();
    setMsg(null);
    if (!email.trim()) {
      setMsg({ tipo: 'aviso', texto: 'Digite seu e-mail no campo acima e clique de novo em "Esqueci minha senha".' });
      return;
    }
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/redefinir-senha`,
    });
    if (error) {
      const rl = (error as { code?: string }).code === 'over_email_send_rate_limit' || /rate limit/i.test(error.message);
      setMsg(
        rl
          ? { tipo: 'aviso', texto: 'Muitos e-mails enviados agora. Aguarde alguns minutos e tente de novo.' }
          : { tipo: 'erro', texto: 'Não foi possível enviar o e-mail de recuperação.' }
      );
    } else {
      setMsg({ tipo: 'ok', texto: 'Se este e-mail tiver uma conta, você receberá um link para redefinir a senha.' });
    }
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
          <img className="marca-logo" src={logo} alt="Regra 3 — Escola de Buffet" />
          <div className="marca-conteudo">
            <h1>
              Menos erros.<br />Menos desperdício.<br />
              <em>Mais lucro.</em>
            </h1>
            <p className="marca-sub">O sistema de gestão do método Regra 3 para o seu buffet.</p>
            <ul className="marca-pilares">
              <li><span className="pilar-icone" /><span>Precifique cada evento com exatidão — sem chutômetro</span></li>
              <li><span className="pilar-icone" /><span>Estoque, louças, compras e equipe em um só lugar</span></li>
              <li><span className="pilar-icone" /><span>Veja o lucro real de cada evento, do orçamento ao DRE</span></li>
            </ul>
          </div>
          <p className="marca-rodape">© 2026 Regra 3 · Escola de Buffet</p>
        </section>

        {/* ===== Painel do formulário (direita) ===== */}
        <section className="painel-form">
          <div className="faixa-mobile">
            <img src={logo} alt="Regra 3 — Escola de Buffet" />
          </div>

          <div className="cartao">
            <h2>Bem-vindo de volta</h2>
            <p className="cartao-sub">Entre para gerenciar o seu buffet.</p>

            <button type="button" className="btn btn-google" onClick={handleGoogle}>
              <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
                <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
              </svg>
              Entrar com o Google
            </button>

            <div className="divisor"><span>ou entre com e-mail</span></div>

            <form onSubmit={handleLogin} noValidate>
              <label htmlFor="campo-email">E-mail</label>
              <input
                type="email"
                id="campo-email"
                placeholder="voce@regra3.com.br"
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

              {msg && <div className={`mensagem ${msg.tipo}`}>{msg.texto}</div>}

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
.login-regra3 .marca-sub { margin-top:14px; font-size:16px; color:rgba(255,255,255,.72); }
.login-regra3 .marca-pilares { list-style:none; margin:clamp(18px,3.5vh,32px) 0 0; padding:0; display:grid; gap:clamp(10px,1.8vh,15px); }
.login-regra3 .marca-pilares li { display:flex; align-items:center; gap:14px; font-size:15px; color:rgba(255,255,255,.88); }
.login-regra3 .pilar-icone { flex:0 0 auto; width:26px; height:26px; border-radius:50%; background:rgba(232,161,58,.14); border:1px solid rgba(232,161,58,.45); position:relative; }
.login-regra3 .pilar-icone::after { content:''; position:absolute; left:9px; top:5px; width:5px; height:10px; border:solid var(--ambar); border-width:0 2px 2px 0; transform:rotate(45deg); }
.login-regra3 .marca-rodape { position:relative; font-size:13px; color:rgba(255,255,255,.38); margin:0; }

.login-regra3 .painel-form { position:relative; flex:1 1 48%; display:flex; flex-direction:column; align-items:center; justify-content:center; padding:32px; }
.login-regra3 .faixa-mobile { display:none; }

.login-regra3 .cartao { width:100%; max-width:440px; background:var(--branco); border:1px solid var(--borda); border-radius:20px; box-shadow:var(--sombra-cartao); padding:32px 36px 28px; }
.login-regra3 .cartao h2 { font-family:'Archivo',sans-serif; font-weight:700; font-size:24px; letter-spacing:-.01em; margin:0; }
.login-regra3 .cartao-sub { margin:6px 0 0; color:var(--texto-suave); font-size:15px; }

.login-regra3 .btn { display:flex; align-items:center; justify-content:center; gap:10px; width:100%; padding:12px 16px; border-radius:12px; font-family:'Inter',sans-serif; font-size:15px; font-weight:600; cursor:pointer; transition:transform .06s ease, box-shadow .15s ease, background .15s ease, border-color .15s ease; }
.login-regra3 .btn:active { transform:translateY(1px); }
.login-regra3 .btn-google { background:var(--branco); color:var(--texto); border:1.5px solid var(--borda); margin-top:22px; }
.login-regra3 .btn-google:hover { border-color:#cfc8bb; box-shadow:0 4px 14px rgba(12,12,12,.07); }
.login-regra3 .btn-primario { background:var(--ambar); color:#241a05; border:none; box-shadow:0 10px 24px -8px rgba(232,161,58,.55); margin-top:18px; }
.login-regra3 .btn-primario:hover { background:var(--ambar-escuro); }
.login-regra3 .btn:disabled { opacity:.6; cursor:wait; }

.login-regra3 .divisor { display:flex; align-items:center; gap:14px; margin:20px 0 14px; color:var(--texto-suave); font-size:13px; }
.login-regra3 .divisor::before, .login-regra3 .divisor::after { content:''; flex:1; height:1px; background:var(--borda); }

.login-regra3 label { display:block; font-size:13.5px; font-weight:600; margin:14px 0 6px; }
.login-regra3 input[type=email], .login-regra3 input[type=password], .login-regra3 input[type=text] {
  width:100%; padding:12px 14px; border:1.5px solid var(--borda); border-radius:12px;
  font-family:'Inter',sans-serif; font-size:15px; color:var(--texto); background:#fffdf9;
  transition:border-color .15s ease, box-shadow .15s ease;
}
.login-regra3 input::placeholder { color:#b5aea2; }
.login-regra3 input:focus { outline:none; border-color:var(--ambar); box-shadow:0 0 0 4px rgba(232,161,58,.16); }
.login-regra3 .linha-senha { display:flex; align-items:baseline; justify-content:space-between; }
.login-regra3 .linha-senha label { margin-bottom:6px; }
.login-regra3 .campo-senha-wrap { position:relative; }
.login-regra3 .campo-senha-wrap input { padding-right:48px; }
.login-regra3 .btn-olho { position:absolute; right:6px; top:50%; transform:translateY(-50%); border:none; background:transparent; color:var(--texto-suave); padding:8px; cursor:pointer; border-radius:8px; display:flex; }
.login-regra3 .btn-olho:hover { color:var(--texto); }
.login-regra3 .link-discreto { font-size:13px; font-weight:500; color:var(--ambar-escuro); text-decoration:none; }
.login-regra3 .link-discreto:hover { text-decoration:underline; }

.login-regra3 .mensagem { margin-top:14px; padding:11px 14px; border-radius:10px; font-size:14px; line-height:1.45; }
.login-regra3 .mensagem.erro { background:#fdeceb; border:1px solid #f2c4bf; color:var(--erro); }
.login-regra3 .mensagem.ok { background:#e9f7ee; border:1px solid #bfe5cc; color:var(--ok); }
.login-regra3 .mensagem.aviso { background:#fdf6e7; border:1px solid #f0dcb0; color:#8a6414; }

.login-regra3 .teste-rapido { display:flex; align-items:center; gap:8px; margin-top:16px; font-size:12.5px; color:var(--texto-suave); }
.login-regra3 .teste-rapido button { border:1px solid var(--borda); background:#fffdf9; border-radius:8px; padding:4px 10px; font-size:12.5px; color:var(--texto-suave); cursor:pointer; }
.login-regra3 .teste-rapido button:hover { border-color:var(--ambar); color:var(--texto); }

.login-regra3 .rodape-form { position:absolute; bottom:18px; font-size:12.5px; color:#a39c8f; margin:0; }

@media (max-width:900px) {
  .login-regra3 .tela-login { height:auto; min-height:100dvh; }
  .login-regra3 .painel-marca { display:none; }
  .login-regra3 .painel-form { background:var(--preto); justify-content:flex-start; padding:36px 20px 64px; gap:26px; }
  .login-regra3 .faixa-mobile { display:block; text-align:center; }
  .login-regra3 .faixa-mobile img { width:min(230px,62vw); height:auto; mix-blend-mode:screen; }
  .login-regra3 .rodape-form { color:rgba(255,255,255,.4); }
}
@media (max-width:480px) {
  .login-regra3 .cartao { padding:28px 22px 24px; }
  .login-regra3 .cartao h2 { font-size:22px; }
}
`;
