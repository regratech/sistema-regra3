import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Eye, EyeOff, LogIn } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';

export default function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();
  const { toast } = useToast();
  const { signIn } = useAuth();

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password.trim()) {
      toast({ title: 'Preencha todos os campos', variant: 'destructive' });
      return;
    }
    setLoading(true);
    const { error } = await signIn(email.trim(), password);
    setLoading(false);
    if (error) {
      toast({ title: 'Erro ao entrar', description: error, variant: 'destructive' });
    } else {
      navigate('/eventos', { replace: true });
    }
  };

  const fillLogin = (e: string, p: string) => { setEmail(e); setPassword(p); };

  return (
    <div className="flex min-h-screen items-center justify-center px-4 animate-fade-in">
      <div className="glass-strong w-full max-w-sm rounded-2xl p-8">
        <h1 className="mb-1 text-center text-2xl font-bold text-foreground">Entrar</h1>
        <p className="mb-6 text-center text-sm text-muted-foreground">REGRA 3 - Calendário de vendas 2026 </p>

        <form onSubmit={handleLogin} className="space-y-4">
          <div>
            <Label htmlFor="email">E-mail</Label>
            <Input
              id="email"
              type="email"
              placeholder="seu@email.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email" />

          </div>

          <div>
            <Label htmlFor="password">Senha</Label>
            <div className="relative">
              <Input
                id="password"
                type={showPassword ? 'text' : 'password'}
                placeholder="Digite sua senha"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                className="pr-10" />

              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}>

                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <Button type="submit" className="w-full" disabled={loading}>
            {loading ? 'Entrando...' : <><LogIn className="mr-2 h-4 w-4" /> Entrar</>}
          </Button>
        </form>

        <div className="mt-6 rounded-xl border border-border bg-muted/40 p-4 text-xs">
          <p className="mb-2 font-semibold text-foreground">Usuários de teste (clique para preencher):</p>
          <button
            type="button"
            onClick={() => fillLogin('admin@regra3.local', 'Admin@2026')}
            className="block w-full text-left text-muted-foreground hover:text-foreground"
          >
            👑 <b>Admin:</b> admin@regra3.local / Admin@2026
          </button>
          <button
            type="button"
            onClick={() => fillLogin('comum@regra3.local', 'Comum@2026')}
            className="mt-1 block w-full text-left text-muted-foreground hover:text-foreground"
          >
            🧑‍🍳 <b>Comum:</b> comum@regra3.local / Comum@2026
          </button>
        </div>

      </div>
    </div>);

}