import { Lock } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useAcesso, useStatusDaSessao } from '@/hooks/use-acesso';
import { Button } from '@/components/ui/button';

// Tela de quem está sem nenhuma tela liberada: nunca teve acesso ou está num
// grupo sem funcionalidade (ex.: o grupo "Nenhum"). A conta com o prazo vencido
// NÃO fica aqui: a vigia do acesso encerra a sessão e o login mostra a data
// (decisão do dono de 16/09/2026). Sem nome de grupo, que é um nome interno; o
// texto é o mesmo do recado do login para quem ainda não tem acesso.
export default function SemAcessoPage() {
  const { signOut } = useAuth();
  const acesso = useAcesso();
  const status = useStatusDaSessao(acesso);

  // Enquanto o acesso carrega, enquanto o banco não diz o motivo, ou se o motivo
  // é o vencimento (a sessão está sendo encerrada), nada de texto: "ainda não
  // tem acesso" seria o recado errado para quem venceu. A rota /sem-acesso não
  // espera o acesso carregar, então sem o `loading` a conta vencida que
  // recarrega a página lia esse recado antes do spinner. A conta bloqueada
  // (07/10/2026) também espera aqui enquanto a vigia derruba a sessão. Falha
  // ao perguntar mostra o texto de sempre.
  const motivo = status.data?.motivo;
  const conferindo = acesso.loading
    || (acesso.semTela && (status.isPending || motivo === 'vencido' || motivo === 'bloqueado'));
  if (conferindo) {
    return (
      <div className="flex min-h-[70vh] items-center justify-center" aria-busy="true">
        <div className="h-7 w-7 animate-spin rounded-full border-4 border-primary border-t-transparent" />
      </div>
    );
  }

  return (
    <div className="flex min-h-[70vh] items-center justify-center px-4">
      <div className="glass-strong max-w-md rounded-2xl p-8 text-center shadow-sm">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-muted">
          <Lock className="h-6 w-6 text-muted-foreground" />
        </div>
        <h1 className="mb-2 text-xl font-bold text-foreground">Acesso não liberado</h1>
        <p className="text-sm text-muted-foreground">
          Sua conta ainda não tem acesso liberado. Fale com a Regra 3 para liberar.
        </p>
        <Button variant="outline" size="sm" className="mt-5" onClick={() => void signOut()}>
          Sair
        </Button>
      </div>
    </div>
  );
}
