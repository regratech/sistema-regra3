import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';
import { Lock, Eye, EyeOff } from 'lucide-react';

// Página de destino do link do e-mail de recuperação de senha.
// O supabase-js processa o token da URL (detectSessionInUrl) e cria uma sessão
// temporária de recuperação; aqui o usuário define a nova senha.
export default function RedefinirSenhaPage() {
  const navigate = useNavigate();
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
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  const handleSubmit = async () => {
    if (pw.length < 6) { toast.error('A senha deve ter ao menos 6 caracteres'); return; }
    if (pw !== pw2) { toast.error('As senhas não coincidem'); return; }
    setSaving(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: pw });
      if (error) throw error;
      toast.success('Senha redefinida! Você já pode entrar.');
      await supabase.auth.signOut();
      navigate('/login', { replace: true });
    } catch (e) {
      toast.error((e as Error).message || 'Erro ao redefinir a senha');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-4">
      <div className="glass-strong rounded-2xl p-6 shadow-sm md:p-8">
        <h1 className="mb-1 flex items-center gap-2 text-xl font-bold text-foreground">
          <Lock className="h-5 w-5" /> Redefinir senha
        </h1>

        {!ready ? (
          <p className="text-sm text-muted-foreground">Carregando…</p>
        ) : !hasSession ? (
          <p className="mt-2 text-sm text-muted-foreground">
            Link inválido ou expirado. Peça um novo e-mail de recuperação e tente de novo.
          </p>
        ) : (
          <>
            <p className="mb-5 text-sm text-muted-foreground">Escolha uma nova senha para a sua conta.</p>
            <div className="space-y-4">
              <div>
                <label className="mb-1 block text-xs font-medium text-muted-foreground">Nova senha</label>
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
                <label className="mb-1 block text-xs font-medium text-muted-foreground">Confirmar nova senha</label>
                <Input type={show ? 'text' : 'password'} value={pw2} onChange={(e) => setPw2(e.target.value)}
                  placeholder="Repita a senha" onKeyDown={(e) => { if (e.key === 'Enter') handleSubmit(); }} />
              </div>
              <Button onClick={handleSubmit} disabled={saving} className="w-full">
                {saving ? 'Salvando…' : 'Salvar nova senha'}
              </Button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
