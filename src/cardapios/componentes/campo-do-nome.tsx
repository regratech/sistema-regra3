import { useRef, useState } from 'react';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

/**
 * Campo de renomear no lugar de um título (cartões de formato, Meus cardápios): Enter ou sair grava; vazio ou igual
 * volta ao nome de antes (`null`); Esc desiste. `className` troca a letra de título dos cartões.
 */
export function CampoDoNome({ nome, aoTerminar, className = 'font-titulo text-lg' }: { nome: string; aoTerminar: (novo: string | null) => void; className?: string }) {
  const [texto, setTexto] = useState(nome);
  const desistiu = useRef(false);
  const terminar = () => {
    if (desistiu.current) return;
    const novo = texto.trim();
    aoTerminar(novo === '' || novo === nome ? null : novo);
  };
  return (
    <Input
      autoFocus
      aria-label={`Novo nome de ${nome}`}
      className={cn('h-9 font-semibold', className)}
      value={texto}
      onChange={(evento) => setTexto(evento.target.value)}
      onBlur={terminar}
      onKeyDown={(evento) => {
        if (evento.key === 'Enter') evento.currentTarget.blur();
        if (evento.key === 'Escape') {
          desistiu.current = true;
          aoTerminar(null);
        }
      }}
    />
  );
}
