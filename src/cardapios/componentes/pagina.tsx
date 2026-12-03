import { AlertTriangle, Info, Loader2 } from 'lucide-react';
import { useContext, useMemo, type ReactNode } from 'react';
import InfoDica from '@/components/InfoDica';
import { useSetHeaderActions } from '@/contexts/HeaderActionsContext';
import { cn } from '@/lib/utils';
import { AcoesDaMoldura, useAcaoNaMoldura } from './acoes-da-moldura';

// MUDANÇA NO REGRA+: o título da tela vem do page-title.ts (cabeçalho do app), então não há <h1> aqui; `texto` vira uma
// InfoDica e `acao` vai para o cabeçalho do app (useSetHeaderActions). `titulo` só nomeia a InfoDica.
// Dentro da moldura dos Cardápios a ação passa por ela (que a junta com o seletor do admin); fora, vai direto ao
// cabeçalho do app. São dois componentes porque cada caminho usa um hook diferente.
function AcaoNoCabecalho({ acao }: { acao: ReactNode }) {
  useSetHeaderActions(acao, [acao]);
  return null;
}
function AcaoNaMoldura({ acao }: { acao: ReactNode }) {
  useAcaoNaMoldura(acao);
  return null;
}

export function Cabecalho({ titulo, texto, acao }: { titulo: string; texto?: ReactNode; acao?: ReactNode }) {
  const naMoldura = useContext(AcoesDaMoldura) !== null;
  const Acao = naMoldura ? AcaoNaMoldura : AcaoNoCabecalho;
  // MUDANÇA NO REGRA+: dentro da moldura a InfoDica vai junto com a ação para o lugar das ações (o cabeçalho do app no desktop
  // e a faixa do alto do conteúdo no celular, ver LayoutDosCardapios), antes dela: nada de uma linha só para o "i". O botão
  // redondo leva `!h-5 !w-5 !p-0` porque o cabeçalho do app encolhe todo botão das ações (`[&_button]:h-8 [&_button]:px-3`).
  // Fora da moldura (telas de teste soltas) a InfoDica fica no corpo, como antes.
  const naAcao = useMemo(
    () =>
      naMoldura && texto ? (
        <>
          {/* TEXTO NOVO: o rótulo do botão da InfoDica */}
          <InfoDica rotulo={`Sobre ${titulo}`} className="!h-5 !w-5 !p-0">
            {texto}
          </InfoDica>
          {acao}
        </>
      ) : (
        (acao ?? null)
      ),
    [naMoldura, texto, titulo, acao],
  );
  return (
    <>
      <Acao acao={naAcao} />
      {!naMoldura && texto && (
        <div className="mb-4 mt-6 flex items-center">
          {/* TEXTO NOVO: o rótulo do botão da InfoDica */}
          <InfoDica rotulo={`Sobre ${titulo}`}>{texto}</InfoDica>
        </div>
      )}
    </>
  );
}

export function Alerta({ children, tipo = 'erro', className }: { children: ReactNode; tipo?: 'erro' | 'aviso' | 'info'; className?: string }) {
  const Icone = tipo === 'info' ? Info : AlertTriangle;
  return (
    <div
      role={tipo === 'erro' ? 'alert' : 'status'}
      className={cn(
        'mb-3 flex items-start gap-2.5 rounded-md border px-4 py-3 text-sm',
        tipo === 'erro' && 'border-destructive/20 bg-destructive/[0.07] text-destructive',
        tipo === 'aviso' && 'border-primary/20 bg-accent text-accent-foreground',
        tipo === 'info' && 'border-border bg-muted/70 text-muted-foreground',
        className,
      )}
    >
      <Icone className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

export function Carregando({ texto = 'Carregando…' }: { texto?: string }) {
  return (
    <p className="flex items-center gap-2 py-8 text-muted-foreground" role="status">
      <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
      {texto}
    </p>
  );
}

/**
 * Linha discreta de orientação dentro de uma parte ("Falta escolher 1"). Neutra (pedido de 29/09/2026): é uma
 * informação, não um erro.
 */
export function LinhaDeAviso({ children }: { children: ReactNode }) {
  return (
    <p className="flex items-center gap-1.5 pt-2 text-[13px] text-muted-foreground">
      <Info className="h-3.5 w-3.5 shrink-0 text-fraca" aria-hidden />
      <span>{children}</span>
    </p>
  );
}
