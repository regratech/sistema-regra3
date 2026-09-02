// Lista fechada que aceita "Outro" — e pergunta qual.
//
// Toda lista do CRM termina em "Outro", e até agora "Outro" era tudo o que
// ficava gravado. Na hora de responder "de onde vieram os clientes?" ou "por
// que perdemos?", a fatia "Outro" era um buraco: sabia-se que existia, não o
// que tinha dentro.
//
// Aqui a lista continua sendo a lista (é ela que agrupa no BI) e o texto livre
// vai para uma coluna irmã `<campo>_outro`. Escolhendo outra opção, o texto é
// limpo — senão sobra lixo de uma escolha que não existe mais.
import * as React from 'react';
import Selecao, { type OpcaoSelecao } from '@/components/Selecao';
import { Texto } from '@/components/crm/Campos';

/** Reconhece a opção "Outro" por valor OU por rótulo — as listas do sistema
 *  usam ora `{ value: 'outro' }`, ora a string 'Outro' crua. */
export const ehOutro = (v: string | null | undefined) =>
  (v ?? '').trim().toLocaleLowerCase('pt-BR') === 'outro';

export default function SelecaoComOutro({
  value, onChange, outro, onOutroChange, options, vazio, placeholder,
  className, disabled, rotuloOutro = 'Qual?', maxLength = 120,
}: {
  value: string;
  onChange: (v: string) => void;
  /** Texto livre gravado na coluna irmã. */
  outro: string;
  onOutroChange: (v: string) => void;
  options: OpcaoSelecao[];
  vazio?: string;
  placeholder?: string;
  className?: string;
  disabled?: boolean;
  rotuloOutro?: string;
  maxLength?: number;
}) {
  const mostrarOutro = ehOutro(value);

  // Trocou para uma opção da lista: o texto de "Outro" não faz mais sentido.
  const escolher = (v: string) => {
    onChange(v);
    if (!ehOutro(v) && outro) onOutroChange('');
  };

  return (
    <div className="space-y-2">
      <Selecao
        value={value}
        onChange={escolher}
        options={options}
        vazio={vazio}
        placeholder={placeholder}
        className={className}
        disabled={disabled}
      />
      {mostrarOutro && (
        <Texto
          autoFocus
          value={outro}
          maxLength={maxLength}
          disabled={disabled}
          placeholder={rotuloOutro}
          onChange={(e) => onOutroChange(e.target.value)}
        />
      )}
    </div>
  );
}
