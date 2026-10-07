// O rótulo de coluna que ordena, nas tabelas do financeiro.
//
// As tabelas do financeiro (folha do mês, mês a mês, faturamentos) são grades
// de `<span>`, não `<table>`: o cabeçalho delas não tem `<th>`, então o ThOrd
// não serve. Este é o mesmo gesto do ThOrd (clicou na coluna ativa, inverte;
// em outra, começa crescente) dentro da célula que a tela já desenha. A célula
// continua da tela, com as bordas e o alinhamento dela: aqui mora só o rótulo
// com a seta, e o "i" da coluna fica IRMÃO dele (botão dentro de botão é HTML
// inválido, e o clique na explicação ordenaria a tabela).
//
// O nome para o leitor de tela diz a AÇÃO ("Ordenar por mês anterior"): só o
// rótulo deixava a folha com dois botões "Mês anterior", a seta que volta um
// mês e a coluna que ordena, com efeitos diferentes.
import type { ReactNode } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { Ordem } from '@/components/ThOrd';

export default function OrdenarColuna<C extends string>({
  campo, ordem, onOrdenar, children, rotulo, className,
}: {
  campo: C;
  ordem: Ordem<C>;
  onOrdenar: (campo: C) => void;
  /** O rótulo da coluna, como já aparecia no cabeçalho. */
  children: ReactNode;
  /** O nome da coluna para o leitor de tela, quando `children` não é texto. */
  rotulo?: string;
  className?: string;
}) {
  const ativa = ordem.campo === campo;
  const Seta = !ativa ? ArrowUpDown : ordem.asc ? ArrowUp : ArrowDown;
  const nome = rotulo ?? (typeof children === 'string' ? children : undefined);
  return (
    <button
      type="button"
      onClick={() => onOrdenar(campo)}
      aria-label={nome ? `Ordenar por ${nome.toLowerCase()}` : undefined}
      // O título diz o que o PRÓXIMO clique faz, como no ThOrd.
      title={`Ordenar: ${ativa && ordem.asc ? 'decrescente' : 'crescente'}`}
      // uppercase/tracking explícitos: <button> não herda text-transform da célula.
      className={cn(
        'inline-flex items-center gap-1 whitespace-nowrap text-[11px] font-semibold uppercase tracking-wide transition-colors hover:text-foreground',
        ativa ? 'text-foreground' : 'text-muted-foreground',
        className,
      )}
    >
      {children}
      <Seta className={cn('h-3 w-3 shrink-0', ativa ? 'text-primary' : 'opacity-40')} />
    </button>
  );
}
