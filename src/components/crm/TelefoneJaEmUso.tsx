// O aviso de WhatsApp que já é de outro cliente do buffet.
//
// Bloqueia o salvar (o número é chave única) e mostra quem é, com o caminho
// para abrir a ficha dessa pessoa e, quando quem abriu o formulário pode,
// para usar o cadastro que já existe no lugar de criar outro.
import { Link } from 'react-router-dom';
import { AlertTriangle } from 'lucide-react';
import { cn } from '@/lib/utils';
import InfoDica from '@/components/InfoDica';
import type { ClienteDoTelefone } from '@/lib/crm-store';

export default function TelefoneJaEmUso({
  cliente, onAbrir, onUsar, rotuloUsar, className,
}: {
  cliente: ClienteDoTelefone;
  /** Antes de ir para a ficha: quem está num diálogo fecha ele. */
  onAbrir?: () => void;
  /** Usar o cliente que já existe. Sem isto, o botão não aparece. */
  onUsar?: () => void;
  rotuloUsar?: string;
  /** Padrão: a linha inteira de uma Grade de duas colunas. */
  className?: string;
}) {
  return (
    <div
      role="alert"
      className={cn(
        'flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-[12.5px] text-foreground',
        className ?? 'col-span-2',
      )}
    >
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
      <div className="min-w-0 flex-1 space-y-1">
        <p className="flex flex-wrap items-center gap-1">
          <span>
            O número já está no cadastro de <strong>{cliente.nome}</strong>
            {!cliente.ativo && ' (cadastro inativo)'}.
          </span>
          <InfoDica rotulo="Sobre o WhatsApp repetido" compacto>
            Cada cliente tem um WhatsApp só dele no buffet: é por ele que o sistema sabe quem é
            quem. Confira o número ou use o cadastro que já existe.
          </InfoDica>
        </p>
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          {onUsar && (
            <button type="button" onClick={onUsar} className="font-semibold text-primary hover:underline">
              {rotuloUsar ?? `Usar ${cliente.nome}`}
            </button>
          )}
          <Link
            to={`/cadastros/clientes/${cliente.id}`}
            onClick={onAbrir}
            className="font-medium text-primary underline-offset-2 hover:underline"
          >
            Abrir o cadastro de {cliente.nome}
          </Link>
        </div>
      </div>
    </div>
  );
}
