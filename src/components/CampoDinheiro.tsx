// Campo de DINHEIRO no formato real brasileiro.
//
// Digitar em campo de valor é o gesto mais repetido do Financeiro, e o
// `<input type="number">` é ruim nele: aceita "1.5" como mil e quinhentos em
// alguns teclados, some com o zero à esquerda dos centavos e sobe/desce o valor
// quando a roda do mouse passa por cima sem querer.
//
// Aqui a pessoa digita só dígitos e eles entram pela DIREITA, como numa
// maquininha: 1 → 0,01; 12 → 0,12; 1234 → 12,34. O que sai para quem chama é
// sempre um número em reais.
import * as React from 'react';
import { cn } from '@/lib/utils';

const formatar = (centavos: number): string =>
  (centavos / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function CampoDinheiro({
  valor, onChange, className, placeholder = '0,00', autoFocus, disabled, id, title,
  onEnter, onConfirmar, onVaziar, compacto = false,
}: {
  /** Valor em REAIS (não em centavos). */
  valor: number;
  onChange: (v: number) => void;
  className?: string;
  placeholder?: string;
  autoFocus?: boolean;
  disabled?: boolean;
  id?: string;
  title?: string;
  /** Enter no campo — usado nas listas para salvar sem tirar a mão do teclado. */
  onEnter?: () => void;
  /**
   * "Terminei de digitar": Enter ou sair do campo. Nas listas com edição em
   * linha é isto que grava — esperar um botão de salvar em cada linha seria
   * pedir um clique a mais por conta do mês.
   */
  onConfirmar?: (v: number) => void;
  /**
   * "O campo ficou VAZIO" — diferente de "digitou zero".
   *
   * Sem isto, apagar o conteúdo emite `onChange(0)` e some com a diferença
   * entre *não informado* e *veio zero*. Onde essa diferença importa (a folha
   * do mês, em que a conta sem valor cai na referência e a conta zerada vale
   * zero), quem chama trata o vazio aqui.
   */
  onVaziar?: () => void;
  /**
   * Versão baixa, para listas onde a linha inteira precisa caber num toque de
   * altura (Custos Fixos, parcelas). O campo continua sendo o mesmo — muda só
   * a folga.
   */
  compacto?: boolean;
}) {
  // Guarda o texto enquanto o campo tem foco: reformatar a cada tecla a partir
  // do número faria o cursor pular para o fim no meio da digitação.
  const [texto, setTexto] = React.useState<string | null>(null);
  const centavos = Math.round((valor || 0) * 100);
  const mostrado = texto ?? (valor ? formatar(centavos) : '');

  const digitar = (bruto: string) => {
    const digitos = bruto.replace(/\D/g, '').slice(0, 13); // até ~99 bilhões
    if (!digitos) {
      // Apagou tudo. Digitar "0" é outra coisa (vira "0,00" e passa reto aqui):
      // ali a pessoa AFIRMOU zero; aqui ela deixou em branco.
      setTexto('');
      if (onVaziar) { onVaziar(); return; }
      onChange(0);
      return;
    }
    const novos = Number(digitos);
    setTexto(formatar(novos));
    onChange(novos / 100);
  };

  const confirmar = () => onConfirmar?.(valor);

  return (
    <div className={cn('relative', className)}>
      <span
        className={cn(
          'pointer-events-none absolute top-1/2 -translate-y-1/2 font-medium text-muted-foreground',
          compacto ? 'left-2 text-[12.5px]' : 'left-3 text-[13px]',
        )}
      >
        R$
      </span>
      <input
        id={id}
        title={title}
        // `inputMode="numeric"` abre o teclado numérico no celular sem trazer
        // as setas e a roda do `type=number`.
        //
        // O `pattern` é redundante nos navegadores atuais e existe para os
        // Android antigos, que ignoram `inputMode` e só trocam de teclado com
        // ele. Não valida nada aqui: o campo não vive dentro de nenhum <form>
        // do módulo, e o valor exibido ("987,65") nem casaria com o padrão.
        inputMode="numeric"
        pattern="[0-9]*"
        autoFocus={autoFocus}
        disabled={disabled}
        value={mostrado}
        placeholder={placeholder}
        onChange={(e) => digitar(e.target.value)}
        onFocus={(e) => e.currentTarget.select()}
        onBlur={() => { setTexto(null); confirmar(); }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            confirmar();
            onEnter?.();
          }
        }}
        className={cn(
          'glass-input w-full rounded-lg text-right font-medium text-foreground',
          'placeholder:font-normal placeholder:text-muted-foreground/60',
          'focus:outline-none focus:ring-2 focus:ring-primary/30 disabled:opacity-60',
          // O "compacto" encurta a ALTURA, não a letra: o texto continua no
          // tamanho padrão de campo do app (0.875rem). Diminuir a fonte junto
          // deixava a lista de custos menor que o resto do sistema.
          compacto ? 'py-1 pl-7 pr-2 text-sm' : 'py-2 pl-9 pr-3 text-[13.5px]',
        )}
      />
    </div>
  );
}
