import { RotateCcw } from 'lucide-react';
import { useState, type KeyboardEvent } from 'react';
import { formatarNumero, lerNumeroBR } from '@/cardapios/nucleo/numeros';
import { formatarDecimal } from '@/cardapios/lib/formato';
import { cn } from '@/lib/utils';

export interface CampoNumeroProps {
  /** Valor atual (null = vazio). */
  valor: number | null;
  /** Aplica o número digitado (a cada tecla válida); devolve a mensagem de erro ou null. */
  aoMudar: (valor: number) => string | null;
  /** Nome do campo para leitores de tela e testes. */
  rotulo: string;
  /** Casas decimais na exibição: `moeda` mostra sempre 2; senão, até `casas`. */
  casas?: number;
  moeda?: boolean;
  inteiro?: boolean;
  prefixo?: string;
  sufixo?: string;
  /** Valor digitado pela equipe em campo calculado: fica destacado e ganha "voltar ao cálculo automático". */
  manual?: boolean;
  /**
   * Só para a volta ao sair do campo: o que este campo muda já é digitado (padrão: `manual`). O total, que muda o
   * preço unitário, usa o do preço: sair vazio devolve o preço automático, sem marcar como digitado.
   */
  digitado?: boolean;
  aoRestaurar?: () => void;
  rotuloRestaurar?: string;
  /** Chamado ao sair do campo (o desfazer junta as alterações feitas durante a edição). */
  aoTerminar?: () => void;
  vazio?: string;
  desabilitado?: boolean;
  /** 'linha': parece texto e ganha borda ao passar o mouse; 'caixa': campo de formulário. */
  aparencia?: 'linha' | 'caixa';
  id?: string;
  className?: string;
  classeDoCampo?: string;
}

/**
 * Número editável no formato brasileiro ("1.000,50"). O valor digitado entra em tempo real quando é válido;
 * ao sair do campo vazio ou com um número inválido, volta o valor de quando o campo foi aberto (seção 11): os
 * valores do meio (apagar 100 tecla por tecla aplica 10 e 1) saem. Sem valor ao abrir, ou automático ao abrir
 * (um valor do meio tornou o campo digitado), volta ao automático.
 */
export function CampoNumero(props: CampoNumeroProps) {
  const { valor, casas = 3, moeda = false, aparencia = 'linha' } = props;
  const exibido = valor === null ? '' : moeda ? formatarDecimal(valor, 2) : formatarNumero(valor, casas);
  const digitado = Boolean(props.digitado ?? props.manual);
  const [texto, setTexto] = useState(exibido);
  const [aoAbrir, setAoAbrir] = useState(valor);
  const [manualAoAbrir, setManualAoAbrir] = useState(digitado);
  const [editando, setEditando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const mudar = (novo: string) => {
    setTexto(novo);
    if (novo.trim() === '') {
      setErro(null);
      return;
    }
    const numero = lerNumeroBR(novo);
    if (numero === null) {
      setErro('Número inválido');
      return;
    }
    if (props.inteiro && !Number.isInteger(numero)) {
      setErro('Use um número inteiro');
      return;
    }
    setErro(props.aoMudar(numero));
  };

  const terminar = () => {
    if (texto.trim() === '' || erro !== null) {
      if (!manualAoAbrir && digitado && props.aoRestaurar) props.aoRestaurar();
      else if (valor !== aoAbrir) {
        if (aoAbrir !== null) props.aoMudar(aoAbrir);
        else props.aoRestaurar?.();
      }
    }
    setEditando(false);
    setErro(null);
    props.aoTerminar?.();
  };

  const teclas = (evento: KeyboardEvent<HTMLInputElement>) => {
    if (evento.key === 'Enter') evento.currentTarget.blur();
  };

  return (
    <span className={cn('flex min-w-0 flex-col', props.className)}>
      <span className="flex min-w-0 items-center gap-1">
        {props.prefixo && <span className="text-xs text-fraca">{props.prefixo}</span>}
        <input
          id={props.id}
          className={cn(
            'numeros',
            aparencia === 'linha' ? 'campo-editavel text-right' : 'campo-caixa',
            props.manual && 'font-semibold text-primary-forte',
            props.classeDoCampo,
          )}
          inputMode={props.inteiro ? 'numeric' : 'decimal'}
          aria-label={props.rotulo}
          aria-invalid={erro !== null}
          title={erro ?? (props.manual ? 'Valor digitado' : undefined)}
          placeholder={props.vazio}
          disabled={props.desabilitado}
          value={editando ? texto : exibido}
          onFocus={(evento) => {
            setEditando(true);
            setTexto(exibido);
            setAoAbrir(valor);
            setManualAoAbrir(digitado);
            evento.currentTarget.select();
          }}
          onChange={(evento) => mudar(evento.target.value)}
          onBlur={terminar}
          onKeyDown={teclas}
        />
        {props.sufixo && <span className="whitespace-nowrap text-xs text-fraca">{props.sufixo}</span>}
        {props.manual && props.aoRestaurar && (
          <button
            type="button"
            className="shrink-0 rounded-sm p-1 text-fraca hover:bg-muted hover:text-foreground"
            aria-label={props.rotuloRestaurar ?? `${props.rotulo}: voltar ao cálculo automático`}
            title={props.rotuloRestaurar ?? 'Voltar ao cálculo automático'}
            onClick={props.aoRestaurar}
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden />
          </button>
        )}
      </span>
      {erro && (
        <span role="alert" className={cn('mt-0.5 text-xs leading-snug text-destructive', aparencia === 'linha' && 'text-right')}>
          {erro}
        </span>
      )}
    </span>
  );
}
