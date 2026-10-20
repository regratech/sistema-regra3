// Quem da equipe do buffet já está numa função do orçamento (15/10/2026,
// pedido da dona: "uma coluna só com ícone de pessoa; se tiver um profissional
// já vinculado traz ele, se não tiver deixa o ícone em branco").
//
// O ícone vazado é a função sem ninguém; cheio, com gente (o número aparece
// quando é mais de um, e o nome no passar do mouse). O clique abre a lista de
// quem pode fazer a função: ativo e com ela na aba Equipe, cada um com o que
// cobra POR ESTA FUNÇÃO. No topo, "Novo na equipe" abre o cadastro da aba
// Equipe já com a função.
import { useMemo, useState } from 'react';
import { Check, UserPlus, UserRound, UserRoundCheck } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { brl } from '@/lib/financeiro';
import { filtroCmdk } from '@/lib/texto';
import { cn } from '@/lib/utils';
import { aptoParaFuncao, diariaDaPessoa, type PessoaDaEquipe } from '@/lib/precificacao';

export default function ProfissionaisDaFuncao({
  funcao, quantidade, pessoas, equipe, onMudar, onNovo, desligado = false,
}: {
  funcao: string;
  /** Quantos a função pede para os convidados do orçamento. */
  quantidade: number;
  /** Os ids escolhidos (crm_equipe.id). */
  pessoas: string[];
  /** A equipe do buffet, do cadastro. */
  equipe: PessoaDaEquipe[];
  onMudar: (ids: string[]) => void;
  /** "Novo na equipe": sem ele, o botão não aparece. */
  onNovo?: () => void;
  desligado?: boolean;
}) {
  const [aberto, setAberto] = useState(false);
  const nomeDe = (p: PessoaDaEquipe) => p.nome || 'Sem nome';
  const escolhidas = useMemo(
    () => pessoas.map((id) => equipe.find((p) => p.id === id)).filter((p): p is PessoaDaEquipe => !!p),
    [pessoas, equipe],
  );
  const aptos = equipe.filter((p) => p.id && aptoParaFuncao(p, funcao));
  // Quem foi vinculado e depois saiu da função ou ficou inativo: aparece à
  // parte, só para poder tirar.
  const foraDaFuncao = escolhidas.filter((p) => !aptoParaFuncao(p, funcao));
  const nomes = escolhidas.map(nomeDe).join(', ');
  const rotulo = funcao || 'a função';

  const alternar = (id: string) =>
    onMudar(pessoas.includes(id) ? pessoas.filter((x) => x !== id) : [...pessoas, id]);

  const linha = (p: PessoaDaEquipe, apto: boolean) => {
    const d = apto ? diariaDaPessoa(p, funcao) : null;
    const marcado = pessoas.includes(p.id!);
    return (
      <CommandItem key={p.id} value={`${nomeDe(p)} ${p.id}`}
        onSelect={() => alternar(p.id!)} className="cursor-pointer gap-2 py-1.5">
        <Check className={cn('h-4 w-4 shrink-0 text-primary', marcado ? 'opacity-100' : 'opacity-0')} />
        <span className={cn('min-w-0 flex-1 truncate text-[13px]', apto ? 'text-foreground' : 'text-muted-foreground line-through')}>
          {nomeDe(p)}
        </span>
        {apto && (
          <span className="shrink-0 text-[12px] tabular-nums text-muted-foreground"
            title={d != null ? `O que cobra como ${funcao}` : `Sem valor de ${funcao} na aba Equipe`}>
            {d != null ? brl(d) : 'sem valor'}
          </span>
        )}
      </CommandItem>
    );
  };

  return (
    <Popover open={aberto} onOpenChange={setAberto}>
      <PopoverTrigger asChild>
        <button type="button" disabled={desligado}
          aria-label={escolhidas.length ? `Profissionais de ${rotulo}: ${nomes}` : `Vincular profissional a ${rotulo}`}
          title={escolhidas.length ? nomes : 'Nenhum profissional vinculado. Clique para escolher'}
          className={cn('relative inline-flex h-7 w-7 items-center justify-center rounded-md transition-colors hover:bg-muted disabled:pointer-events-none',
            escolhidas.length ? 'text-primary' : 'text-muted-foreground/60 hover:text-foreground')}>
          {escolhidas.length ? <UserRoundCheck className="h-4 w-4" /> : <UserRound className="h-4 w-4" />}
          {escolhidas.length > 1 && (
            <span className="absolute -right-0.5 -top-0.5 min-w-[14px] rounded-full bg-primary px-1 text-[9.5px] font-semibold leading-[14px] text-primary-foreground tabular-nums">
              {escolhidas.length}
            </span>
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="pointer-events-auto w-[min(20rem,calc(100vw-2rem))] p-0">
        <Command filter={filtroCmdk}>
          <CommandInput placeholder="Buscar na equipe" />
          {onNovo && (
            // Fora da lista, como o "Novo cliente": o Enter da busca escolhe
            // a pessoa achada, não abre o cadastro sem querer.
            <button type="button" onClick={() => { setAberto(false); onNovo(); }}
              className="flex w-full items-center gap-2 border-b border-border/70 px-3 py-2 text-left text-[13px] font-medium text-primary transition-colors hover:bg-primary/10">
              <UserPlus className="h-4 w-4 shrink-0" />
              <span className="truncate">Novo na equipe{funcao ? ` como ${funcao}` : ''}</span>
            </button>
          )}
          <p className="border-b border-border/70 px-3 py-1.5 text-[12px] text-muted-foreground">
            {funcao ? <>{funcao}: </> : null}
            <span className="tabular-nums">{escolhidas.length} de {quantidade}</span> {quantidade === 1 ? 'profissional' : 'profissionais'}
          </p>
          <CommandList className="max-h-[300px]">
            <CommandEmpty className="px-3 py-6 text-center text-[13px] text-muted-foreground">
              {aptos.length ? 'Ninguém encontrado.' : `Ninguém ativo faz ${funcao || 'esta função'} na aba Equipe.`}
            </CommandEmpty>
            {aptos.length > 0 && (
              <CommandGroup heading={`Fazem ${funcao || 'esta função'}`}>{aptos.map((p) => linha(p, true))}</CommandGroup>
            )}
            {foraDaFuncao.length > 0 && (
              <CommandGroup heading="Vinculados que não fazem mais">{foraDaFuncao.map((p) => linha(p, false))}</CommandGroup>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
