// A equipe dentro do seletor de buffet do admin (pedido do dono, 14/10/2026):
// cada buffet da lista ganha uma setinha que abre os membros dele, e escolher
// um membro leva para aquele buffet já com a tela filtrada por essa pessoa.
// Serve aos dois seletores: o do CRM (BuffetPicker) e o das telas do
// calendário (AdminUserPicker). Só aparece nas telas que filtram por pessoa.
import type { MouseEvent, PointerEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronRight, UserRound } from 'lucide-react';
import { cn } from '@/lib/utils';
import { CommandItem } from '@/components/ui/command';

export interface MembroDoBuffet {
  /** O identificador que a tela usa no filtro (id do usuário no CRM, ou o nome). */
  id: string;
  nome: string;
}

/**
 * A setinha da linha do buffet. Fica dentro do item da lista: o clique nela
 * para ali e não escolhe o buffet.
 */
export function BotaoDaEquipe({ aberto, nome, onAlternar }: { aberto: boolean; nome: string; onAlternar: () => void }) {
  const parar = (e: MouseEvent | PointerEvent) => { e.stopPropagation(); e.preventDefault(); };
  return (
    <button
      type="button"
      aria-expanded={aberto}
      aria-label={aberto ? `Esconder a equipe de ${nome}` : `Ver a equipe de ${nome}`}
      title={aberto ? 'Esconder a equipe' : 'Ver a equipe e filtrar por uma pessoa'}
      onPointerDown={parar}
      onClick={(e) => { parar(e); onAlternar(); }}
      className="-my-1 shrink-0 rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
    >
      <ChevronRight className={cn('h-4 w-4 transition-transform', aberto && 'rotate-90')} />
    </button>
  );
}

/**
 * Os membros do buffet aberto, como itens da mesma lista (a busca e as setas
 * do teclado alcançam eles também). A lista só é lida quando o buffet abre.
 */
export function MembrosDoBuffet({
  chave, carregar, onEscolher, escolhido,
}: {
  /** Chave do cache: um buffet, uma lista. */
  chave: unknown[];
  carregar: () => Promise<MembroDoBuffet[]>;
  onEscolher: (m: MembroDoBuffet) => void;
  /** O membro que a tela já está filtrando, para marcar. */
  escolhido?: string | null;
}) {
  const { data, isLoading, isError } = useQuery({ queryKey: chave, queryFn: carregar, staleTime: 5 * 60_000 });
  const aviso = (texto: string) => (
    <div className="py-1.5 pl-12 pr-3 text-[12px] text-muted-foreground">{texto}</div>
  );
  if (isLoading) return aviso('Carregando a equipe…');
  if (isError) return aviso('Não foi possível ler a equipe.');
  if (!data?.length) return aviso('Nenhuma pessoa na equipe.');
  return (
    <>
      {data.map((m) => (
        <CommandItem
          key={m.id}
          value={`membro ${m.nome} ${m.id}`}
          onSelect={() => onEscolher(m)}
          className="cursor-pointer gap-2 py-1.5 pl-12 text-[13px]"
        >
          <UserRound className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          <span className={cn('min-w-0 flex-1 truncate', escolhido === m.id && 'font-semibold text-primary')}>{m.nome}</span>
        </CommandItem>
      ))}
    </>
  );
}
