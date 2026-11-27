import { RotateCcw } from 'lucide-react';
import { useState, type KeyboardEvent } from 'react';
import { cn } from '@/lib/utils';

export interface CampoTextoProps {
  valor: string;
  /** Aplica o texto (a cada tecla); devolve a mensagem de erro ou null. */
  aoMudar: (valor: string) => string | null;
  rotulo: string;
  aoTerminar?: () => void;
  vazio?: string;
  /** 'linha': parece texto e ganha borda ao passar o mouse; 'caixa': campo de formulário. */
  aparencia?: 'linha' | 'caixa';
  /** Texto digitado em campo automático (ex.: a unidade): fica destacado e ganha "voltar ao automático". */
  manual?: boolean;
  aoRestaurar?: () => void;
  rotuloRestaurar?: string;
  id?: string;
  className?: string;
  /** Arruma o texto a cada tecla (ex.: o telefone, que só aceita números e ganha o formato sozinho). */
  mascara?: (texto: string) => string;
  /** Teclado do celular ('tel' = numérico de telefone). */
  entrada?: 'text' | 'tel' | 'email' | 'numeric';
}

/**
 * Texto editável no lugar. Ao sair do campo com um texto recusado (ex.: nome vazio), volta o texto de quando o campo
 * foi aberto (os do meio, como "J" ao apagar "Jantar" letra por letra, saem); se era automático, volta ao automático.
 */
export function CampoTexto(props: CampoTextoProps) {
  const [texto, setTexto] = useState(props.valor);
  const [aoAbrir, setAoAbrir] = useState(props.valor);
  const [manualAoAbrir, setManualAoAbrir] = useState(Boolean(props.manual));
  const [editando, setEditando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const teclas = (evento: KeyboardEvent<HTMLInputElement>) => {
    if (evento.key === 'Enter') evento.currentTarget.blur();
  };

  const campo = (
    <input
      id={props.id}
      className={cn(props.aparencia === 'caixa' ? 'campo-caixa' : 'campo-editavel', props.manual && 'font-semibold text-primary-forte', props.className)}
      aria-label={props.rotulo}
      aria-invalid={erro !== null}
      title={erro ?? (props.valor || undefined)}
      placeholder={props.vazio}
      value={editando ? texto : props.valor}
      onFocus={() => {
        setEditando(true);
        setTexto(props.valor);
        setAoAbrir(props.valor);
        setManualAoAbrir(Boolean(props.manual));
      }}
      inputMode={props.entrada}
      onChange={(evento) => {
        const digitado = props.mascara ? props.mascara(evento.target.value) : evento.target.value;
        setTexto(digitado);
        setErro(props.aoMudar(digitado));
      }}
      onBlur={() => {
        if (erro !== null) {
          if (!manualAoAbrir && props.manual && props.aoRestaurar) props.aoRestaurar();
          else if (props.valor !== aoAbrir) props.aoMudar(aoAbrir);
        }
        setEditando(false);
        setErro(null);
        props.aoTerminar?.();
      }}
      onKeyDown={teclas}
    />
  );

  return (
    <span className="flex w-full min-w-0 flex-col">
      {props.aoRestaurar ? (
        <span className="flex min-w-0 items-center gap-1">
          {campo}
          {props.manual && (
          <button
            type="button"
            className="shrink-0 rounded-sm p-1 text-fraca hover:bg-muted hover:text-foreground"
            aria-label={props.rotuloRestaurar ?? `${props.rotulo}: voltar ao automático`}
            title={props.rotuloRestaurar ?? 'Voltar ao automático'}
            onClick={props.aoRestaurar}
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden />
          </button>
          )}
        </span>
      ) : (
        campo
      )}
      {erro && (
        <span role="alert" className="mt-0.5 text-xs leading-snug text-destructive">
          {erro}
        </span>
      )}
    </span>
  );
}
