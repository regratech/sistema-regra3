import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';
import { Lock, Eye, EyeOff } from 'lucide-react';

// Página de destino de dois e-mails: o de recuperação de senha e o convite de
// boas-vindas (usuário novo criado pelo admin). O supabase-js processa o token
// da URL (detectSessionInUrl) e cria a sessão; aqui a pessoa define a senha.
//
// O que muda entre os dois é só o texto — o link do convite traz `type=invite`,
// e é isso que a gente lê para não dar "redefinir" a quem nunca teve senha.
//
// O hash não dá para ler daqui: quando este componente monta, o supabase-js já
// trocou o token por sessão e limpou a URL. Por isso o `index.html` guarda o
// hash original em `window.__authHash` antes de o app subir.
// As mensagens do GoTrue chegam em inglês; quem lê esta tela é o cliente.
function traduzErro(msg: string): string {
  const m = (msg || '').toLowerCase();
  if (m.includes('different from the old password')) return 'Escolha uma senha diferente da anterior.';
  if (m.includes('should be at least') || m.includes('too short')) return 'A senha é curta demais (mínimo de 6 caracteres).';
  if (m.includes('weak') || m.includes('pwned')) return 'Essa senha é fácil de adivinhar. Escolha outra.';
  if (m.includes('expired') || m.includes('invalid')) return 'O link expirou. Peça um novo e tente de novo.';
  if (m.includes('same_password')) return 'Escolha uma senha diferente da anterior.';
  return msg || 'Erro ao salvar a senha';
}

function ehConvite(): boolean {
  const hash = (window as { __authHash?: string }).__authHash || window.location.hash || '';
  return hash.includes('type=invite') || (window.location.search || '').includes('type=invite');
}

export default function RedefinirSenhaPage() {
  const navigate = useNavigate();
  const [convite, setConvite] = useState(ehConvite);
  const [ready, setReady] = useState(false);
  const [hasSession, setHasSession] = useState(false);
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [show, setShow] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY' || session) setHasSession(true);
    });
    supabase.auth.getSession().then(({ data }) => {
      setHasSession(!!data.session);
      setReady(true);
      // A marca do convite é mais confiável que o hash da URL: sobrevive a um
      // refresh e a um link aberto em outra aba.
      if (data.session?.user?.user_metadata?.precisa_definir_senha === true) setConvite(true);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  const handleSubmit = async () => {
    if (pw.length < 6) { toast.error('A senha deve ter ao menos 6 caracteres'); return; }
    if (pw !== pw2) { toast.error('As senhas não coincidem'); return; }
    setSaving(true);
    try {
      // Salva a senha e, na mesma chamada, libera a conta (tira a marca que
      // prende o convidado nesta tela).
      const { error } = await supabase.auth.updateUser({
        password: pw,
        data: { precisa_definir_senha: false },
      });
      if (error) throw error;
      // Nos dois casos a sessão do link é encerrada: quem abriu o e-mail entra
      // no sistema pela porta da frente, com a senha que acabou de escolher.
      await supabase.auth.signOut();
      toast.success(
        convite
          ? 'Senha criada! Entre com o seu e-mail e a senha que você acabou de escolher.'
          : 'Senha redefinida! Você já pode entrar.'
      );
      navigate('/login', { replace: true });
    } catch (e) {
      toast.error(traduzErro((e as Error).message));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-4">
      <div className="glass-strong rounded-2xl p-6 shadow-sm md:p-8">
        <h1 className="mb-1 flex items-center gap-2 text-xl font-bold text-foreground">
          <Lock className="h-5 w-5" /> {convite ? 'Bem-vindo(a) à Regra 3' : 'Redefinir senha'}
        </h1>

        {!ready ? (
          <p className="text-sm text-muted-foreground">Carregando…</p>
        ) : !hasSession ? (
          <p className="mt-2 text-sm text-muted-foreground">
            {convite
              ? 'Link inválido ou expirado. Peça à equipe da Regra 3 para reenviar o convite.'
              : 'Link inválido ou expirado. Peça um novo e-mail de recuperação e tente de novo.'}
          </p>
        ) : (
          <>
            <p className="mb-5 text-sm text-muted-foreground">
              {convite
                ? 'Sua conta já está criada. Escolha a senha que você vai usar para entrar.'
                : 'Escolha uma nova senha para a sua conta.'}
            </p>
            <div className="space-y-4">
              <div>
                <label className="mb-1 block text-xs font-medium text-muted-foreground">
                  {convite ? 'Sua senha' : 'Nova senha'}
                </label>
                <div className="relative">
                  <Input type={show ? 'text' : 'password'} value={pw} onChange={(e) => setPw(e.target.value)}
                    placeholder="Mínimo de 6 caracteres" className="pr-10" />
                  <button type="button" onClick={() => setShow(!show)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground transition-colors hover:text-foreground"
                    aria-label={show ? 'Esconder senha' : 'Mostrar senha'}>
                    {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted-foreground">
                  {convite ? 'Confirmar senha' : 'Confirmar nova senha'}
                </label>
                <Input type={show ? 'text' : 'password'} value={pw2} onChange={(e) => setPw2(e.target.value)}
                  placeholder="Repita a senha" onKeyDown={(e) => { if (e.key === 'Enter') handleSubmit(); }} />
              </div>
              <Button onClick={handleSubmit} disabled={saving} className="w-full">
                {saving ? 'Salvando…' : convite ? 'Criar minha senha' : 'Salvar nova senha'}
              </Button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
