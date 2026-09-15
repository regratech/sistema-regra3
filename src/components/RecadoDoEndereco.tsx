// O recado do endereço de e-mail conferido na hora, com o "usar o certo".
//
// PEDIDO DO DONO (15/09/2026): evitar ao máximo e-mail que volta. A tela confere
// o endereço com `validarEndereco` (src/lib/email-envio.ts) antes de chamar o
// servidor e, quando dá para adivinhar o certo (gmial.com, espaço no meio,
// acento), oferece a troca com um clique. Digitar de novo é justamente onde o
// erro nasce.
//
// Só apresentação: quem decide o texto é quem chama. Serve para o erro que trava
// (vermelho) e para o aviso que deixa seguir (âmbar, ex.: gm.com, que existe e é
// da General Motors).
import { AlertTriangle, XCircle } from 'lucide-react';
import { cn } from '@/lib/utils';

export default function RecadoDoEndereco({
  tipo, mensagem, sugestao, onUsarSugestao, className,
}: {
  tipo: 'erro' | 'aviso';
  mensagem: string;
  /** O endereço provavelmente certo. Sem `onUsarSugestao`, só é citado. */
  sugestao?: string | null;
  onUsarSugestao?: (email: string) => void;
  className?: string;
}) {
  const Icone = tipo === 'erro' ? XCircle : AlertTriangle;
  return (
    <div
      role={tipo === 'erro' ? 'alert' : 'status'}
      className={cn(
        'flex items-start gap-2 rounded-lg border px-3 py-2 text-[12.5px] leading-relaxed',
        tipo === 'erro'
          ? 'border-destructive/30 bg-destructive/[0.06] text-destructive'
          : 'border-amber-300/60 bg-amber-50/60 text-amber-800 dark:border-amber-500/30 dark:bg-amber-950/20 dark:text-amber-300',
        className,
      )}
    >
      <Icone className="mt-0.5 h-4 w-4 shrink-0" />
      {/* `overflow-wrap:anywhere` no texto também: a frase de digitação cita o
          endereço inteiro ("Você quis dizer ...?"), e um endereço comprido
          vazava da caixa no celular a 375px. */}
      <div className="min-w-0 space-y-1 [overflow-wrap:anywhere]">
        <p>{mensagem}</p>
        {sugestao && onUsarSugestao && (
          // `break-all`: o endereço é uma palavra só e, comprido, empurrava a
          // caixa para fora da tela do celular.
          <button
            type="button"
            onClick={() => onUsarSugestao(sugestao)}
            className={cn(
              'break-all rounded-md border px-2 py-0.5 text-left font-semibold underline-offset-2 hover:underline',
              tipo === 'erro' ? 'border-destructive/40' : 'border-amber-400/60',
            )}
          >
            Usar {sugestao}
          </button>
        )}
      </div>
    </div>
  );
}
