import { useState } from 'react';
import { cn } from '@/lib/utils';

export interface CampoTextoLongoProps {
  valor: string;
  /** Aplica o texto (a cada tecla); devolve a mensagem de erro ou null. */
  aoMudar: (valor: string) => string | null;
  rotulo: string;
  aoTerminar?: () => void;
  vazio?: string;
  linhas?: number;
  id?: string;
  className?: string;
}

/** Texto de várias linhas editável, como o CampoTexto: um texto recusado volta ao de quando o campo foi aberto. */
export function CampoTextoLongo(props: CampoTextoLongoProps) {
  const [texto, setTexto] = useState(props.valor);
  const [aoAbrir, setAoAbrir] = useState(props.valor);
  const [editando, setEditando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  return (
    <span className="flex w-full min-w-0 flex-col">
      <textarea
        id={props.id}
        rows={props.linhas ?? 3}
        className={cn('campo-caixa h-auto resize-y leading-snug', props.className)}
        aria-label={props.rotulo}
        aria-invalid={erro !== null}
        placeholder={props.vazio}
        value={editando ? texto : props.valor}
        onFocus={() => {
          setEditando(true);
          setTexto(props.valor);
          setAoAbrir(props.valor);
        }}
        onChange={(evento) => {
          setTexto(evento.target.value);
          setErro(props.aoMudar(evento.target.value));
        }}
        onBlur={() => {
          if (erro !== null && props.valor !== aoAbrir) props.aoMudar(aoAbrir);
          setEditando(false);
          setErro(null);
          props.aoTerminar?.();
        }}
      />
      {erro && (
        <span role="alert" className="mt-0.5 text-xs leading-snug text-destructive">
          {erro}
        </span>
      )}
    </span>
  );
}
