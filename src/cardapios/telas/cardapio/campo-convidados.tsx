import { CampoNumero } from '@/cardapios/componentes/campo-numero';
import { cn } from '@/lib/utils';
import { useEditor } from './editor';

/**
 * Número de convidados. Na proposta de um cliente é o do evento, e é obrigatório (`erro` = a pessoa tentou seguir sem
 * ele: o campo fica em destaque, com o motivo). No cardápio base não faz parte da criação (pedido de 29/09/2026): fica
 * na Estrutura e na Planilha só para simular as quantidades e os custos.
 */
export function CampoConvidados({ erro = null }: { erro?: string | null }) {
  const { cardapio, ligar } = useEditor();
  const doCliente = cardapio.uso === 'cliente';
  return (
    <div className="flex flex-col gap-1">
      <label className={cn('flex flex-col gap-1.5 text-[13px] text-muted-foreground', erro && '[&_input]:border-destructive [&_input]:ring-1 [&_input]:ring-destructive')}>
        <span>
          {doCliente ? 'Número de convidados' : 'Convidados (para simular)'}
          {doCliente && (
            <span className="text-destructive" aria-hidden>
              {' '}
              *
            </span>
          )}
        </span>
        <CampoNumero
          aparencia="caixa"
          inteiro
          rotulo="Convidados"
          valor={cardapio.convidados}
          vazio="Ex.: 100"
          className="w-[150px]"
          {...ligar('convidados', (convidados: number) => ({ tipo: 'definirConvidados', convidados }))}
        />
      </label>
      {erro && (
        <span role="alert" className="text-xs text-destructive">
          {erro}
        </span>
      )}
    </div>
  );
}
