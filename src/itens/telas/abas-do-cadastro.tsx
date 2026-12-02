// A faixa de abas no topo das telas do cadastro de itens: as partes do cadastro
// (início, alimentos, bebidas, suprimentos, acervo, preparos e fichas) numa
// aba só do menu. Marca a parte da tela atual; na ficha aberta marca Fichas e
// na Biblioteca nenhuma. No celular rola para o lado.
import { Link, useLocation } from 'react-router-dom';
import { cn } from '@/lib/utils';

// TEXTO NOVO: as partes, na ordem da faixa.
const PARTES: { rotulo: string; para: string }[] = [
  { rotulo: 'Início', para: '/itens' },
  { rotulo: 'Alimentos', para: '/itens/alimentos' },
  { rotulo: 'Bebidas', para: '/itens/bebidas' },
  { rotulo: 'Suprimentos', para: '/itens/suprimentos' },
  { rotulo: 'Acervo', para: '/itens/acervo' },
  { rotulo: 'Preparos', para: '/itens/preparos' },
  { rotulo: 'Fichas', para: '/itens/fichas' },
];

// `marcar` força a parte marcada (a ficha aberta de um preparo marca Preparos).
export function AbasDoCadastro({ className, marcar }: { className?: string; marcar?: string } = {}): JSX.Element {
  const { pathname } = useLocation();
  // Só o Início é exato (todo o resto começa por /itens); as outras valem também
  // para o que vem depois (a ficha aberta, /itens/fichas/:id).
  const ativa = (para: string) => marcar ? para === marcar : pathname === para || (para !== '/itens' && pathname.startsWith(`${para}/`));

  return (
    <nav
      aria-label="Partes do cadastro" // TEXTO NOVO
      className={cn('-mx-4 flex gap-1 overflow-x-auto overflow-y-hidden border-b border-border px-4 md:-mx-8 md:px-8 scroll-fino', className)}
    >
      {PARTES.map(({ rotulo, para }) => (
        <Link
          key={para}
          to={para}
          aria-current={ativa(para) ? 'page' : undefined}
          className={cn(
            'shrink-0 whitespace-nowrap border-b-2 px-3 py-2.5 text-[13.5px] font-medium transition-colors',
            ativa(para)
              ? 'border-primary text-foreground'
              : 'border-transparent text-muted-foreground hover:text-foreground',
          )}
        >
          {rotulo}
        </Link>
      ))}
    </nav>
  );
}
