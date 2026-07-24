import { useState, useEffect, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/contexts/AuthContext';
import { supabase, cal } from '@/integrations/supabase/client';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { User, Mail, Lock, CalendarDays, Eye, EyeOff } from 'lucide-react';
import { toast } from 'sonner';
import { format, parseISO } from 'date-fns';
import { ptBR } from 'date-fns/locale';

export default function MeusDadosPage() {
  const { user } = useAuth();

  const [name, setName] = useState('');
  const [savingName, setSavingName] = useState(false);

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);

  const { data: profileName } = useQuery({
    queryKey: ['profile-name', user?.id],
    enabled: !!user,
    queryFn: async () => {
      const { data } = await cal().from('profiles').select('name').eq('user_id', user!.id).maybeSingle();
      return ((data as { name?: string } | null)?.name) || ((user!.user_metadata as any)?.nome ?? '');
    },
  });
  const inited = useRef(false);
  useEffect(() => {
    if (profileName !== undefined && !inited.current) {
      setName(profileName);
      inited.current = true;
    }
  }, [profileName]);

  const handleSaveName = async () => {
    if (!user || !name.trim()) return;
    setSavingName(true);
    try {
      const { error } = await cal()
        .from('profiles')
        .update({ name: name.trim() })
        .eq('user_id', user.id);
      if (error) throw error;
      toast.success('Nome atualizado com sucesso');
    } catch {
      toast.error('Erro ao atualizar nome');
    } finally {
      setSavingName(false);
    }
  };

  const handleChangePassword = async () => {
    if (!newPassword || !confirmPassword) {
      toast.error('Preencha todos os campos de senha');
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.error('As senhas não coincidem');
      return;
    }
    if (newPassword.length < 6) {
      toast.error('A nova senha deve ter no mínimo 6 caracteres');
      return;
    }
    setSavingPassword(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw error;
      toast.success('Senha alterada com sucesso');
      setNewPassword('');
      setConfirmPassword('');
    } catch {
      toast.error('Erro ao alterar senha. Tente fazer logout e login novamente.');
    } finally {
      setSavingPassword(false);
    }
  };

  const memberSince = user?.created_at
    ? format(parseISO(user.created_at), "dd 'de' MMMM 'de' yyyy", { locale: ptBR })
    : null;

  return (
    <div className="mx-auto max-w-3xl px-4 py-8 md:py-12 animate-fade-in">
      <h1 className="text-2xl md:text-3xl font-bold text-foreground mb-6">Meus Dados</h1>

      <section className="glass-strong rounded-2xl p-6 md:p-8 mb-6 shadow-sm">
        <h2 className="flex items-center gap-2 text-lg font-semibold text-foreground mb-5">
          <User className="h-5 w-5" /> Informações da conta
        </h2>

        <div className="space-y-5">
          <div>
            <Label className="flex items-center gap-2 mb-2 text-muted-foreground">
              <Mail className="h-4 w-4" /> E-mail
            </Label>
            <div className="rounded-md border border-input bg-muted/40 px-3 py-2 text-sm text-foreground">
              {user?.email}
            </div>
          </div>

          <div>
            <Label className="flex items-center gap-2 mb-2 text-muted-foreground">
              <User className="h-4 w-4" /> Nome
            </Label>
            <div className="flex flex-col sm:flex-row gap-2">
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Seu nome"
                maxLength={100}
                className="flex-1"
              />
              <Button onClick={handleSaveName} disabled={savingName || !name.trim()}>
                {savingName ? 'Salvando...' : 'Salvar'}
              </Button>
            </div>
          </div>

          {memberSince && (
            <div>
              <Label className="flex items-center gap-2 mb-2 text-muted-foreground">
                <CalendarDays className="h-4 w-4" /> Membro desde
              </Label>
              <div className="rounded-md border border-input bg-muted/40 px-3 py-2 text-sm text-foreground">
                {memberSince}
              </div>
            </div>
          )}
        </div>
      </section>

      <section className="glass-strong rounded-2xl p-6 md:p-8 shadow-sm">
        <h2 className="flex items-center gap-2 text-lg font-semibold text-foreground mb-5">
          <Lock className="h-5 w-5" /> Alterar senha
        </h2>

        <div className="space-y-5">
          <div>
            <Label className="mb-2 block text-muted-foreground">Nova senha</Label>
            <div className="relative">
              <Input
                type={showNew ? 'text' : 'password'}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="pr-10"
                placeholder="Mínimo de 6 caracteres"
              />
              <button
                type="button"
                onClick={() => setShowNew(!showNew)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                aria-label={showNew ? 'Esconder senha' : 'Mostrar senha'}
              >
                {showNew ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <div>
            <Label className="mb-2 block text-muted-foreground">Confirmar nova senha</Label>
            <div className="relative">
              <Input
                type={showConfirm ? 'text' : 'password'}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="pr-10"
                placeholder="Repita a nova senha"
              />
              <button
                type="button"
                onClick={() => setShowConfirm(!showConfirm)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                aria-label={showConfirm ? 'Esconder senha' : 'Mostrar senha'}
              >
                {showConfirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <Button onClick={handleChangePassword} disabled={savingPassword}>
            {savingPassword ? 'Alterando...' : 'Alterar senha'}
          </Button>
        </div>
      </section>
    </div>
  );
}
