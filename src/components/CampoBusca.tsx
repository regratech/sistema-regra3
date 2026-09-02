// Campo de busca do app: lupa à esquerda, "X" para limpar à direita.
//
// O "X" existe porque limpar a busca é a segunda coisa mais feita num campo de
// busca — e apagar letra por letra num celular, com a lista filtrada errada na
// frente, é o tipo de atrito que faz o usuário achar que "sumiu tudo".
import * as React from 'react';
import { Search, X } from 'lucide-react';
import { cn } from '@/lib/utils';

export default function CampoBusca({
  value, onChange, placeholder = 'Buscar…', className, autoFocus, maxLength, id, title,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  className?: string;
  autoFocus?: boolean;
  maxLength?: number;
  id?: string;
  title?: string;
}) {
  const ref = React.useRef<HTMLInputElement>(null);

  return (
    <div className={cn('relative min-w-0', className)}>
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
      <input
        ref={ref}
        id={id}
        title={title}
        type="search"
        value={value}
        autoFocus={autoFocus}
        maxLength={maxLength}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Escape' && value) { e.preventDefault(); onChange(''); } }}
        className={cn(
          // h-10: altura única dos controles de cabeçalho (seletores, filtros
          // e botão de ação usam a mesma). Barra com alturas diferentes é o
          // que faz um cabeçalho parecer torto sem ninguém saber dizer por quê.
          'glass-input h-10 w-full rounded-lg pl-9 text-[13.5px] text-foreground',
          'placeholder:text-muted-foreground/60 focus:outline-none focus:ring-2 focus:ring-primary/30',
          // O "X" nativo do type=search é feio e não aparece em todo navegador.
          '[&::-webkit-search-cancel-button]:appearance-none',
          value ? 'pr-9' : 'pr-3',
        )}
      />
      {value && (
        <button
          type="button"
          aria-label="Limpar busca"
          title="Limpar busca"
          // O foco volta para o campo: quem limpou quase sempre vai digitar de novo.
          onClick={() => { onChange(''); ref.current?.focus(); }}
          className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}
