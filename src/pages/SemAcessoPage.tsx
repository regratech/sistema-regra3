import { Lock } from 'lucide-react';
import { useAcesso } from '@/hooks/use-acesso';

// Tela de quem está num grupo de acesso sem nenhuma funcionalidade liberada
// (ex.: o grupo "Nenhum"). A conta entra normalmente — só não tem o que abrir.
export default function SemAcessoPage() {
  const { grupo } = useAcesso();

  return (
    <div className="flex min-h-[70vh] items-center justify-center px-4">
      <div className="glass-strong max-w-md rounded-2xl p-8 text-center shadow-sm">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-muted">
          <Lock className="h-6 w-6 text-muted-foreground" />
        </div>
        <h1 className="mb-2 text-xl font-bold text-foreground">Acesso não liberado</h1>
        <p className="text-sm text-muted-foreground">
          Sua conta está ativa, mas ainda não há funcionalidades liberadas para o seu
          {grupo ? <> grupo (<strong>{grupo}</strong>)</> : ' grupo'}. Fale com a equipe da
          Regra 3 para liberar o seu acesso.
        </p>
      </div>
    </div>
  );
}
