// Seletor de buffet do CRM (só aparece para o admin do Regra 3).
// Mesma linguagem visual do seletor de usuário de Ver Campanhas.
import { useState } from 'react';
import { Popover, PopoverTrigger, PopoverContent } from '@/components/ui/popover';
import {
  Command, CommandInput, CommandList, CommandEmpty, CommandGroup, CommandItem,
} from '@/components/ui/command';
import { Building2, ChevronDown, Check } from 'lucide-react';
import { cn } from '@/lib/utils';
import { MEU, TODOS, useEscopo } from '@/contexts/CrmEscopoContext';
import { useCrm } from '@/hooks/use-crm-empresa';
import type { Buffet } from '@/lib/crm';
import { filtroCmdk } from '@/lib/texto';
import { listarPessoasDoBuffet } from '@/lib/crm-store';
import { BotaoDaEquipe, MembrosDoBuffet } from '@/components/MembrosNoSeletor';

/**
 * `compacto` (pedido do dono, 14/10/2026): sem a caixa, para morar no
 * cabeçalho do app, mas com a foto E o nome do buffet: só a foto não deixava
 * saber em qual cliente se está.
 */
export default function BuffetPicker({
  compacto = false, onMembro, membroFiltrado = null, rotuloMeu, nomeSempre = false,
}: {
  compacto?: boolean;
  /** MUDANÇA NO REGRA+: mostra o nome do buffet (truncado) também no celular, onde o padrão é só o ícone. Só a faixa de ações dos Cardápios usa. */
  nomeSempre?: boolean;
  /** Como a opção do próprio admin se chama (padrão: "Meu buffet"). Os Cardápios a chamam de "Regra 3". */
  rotuloMeu?: string;
  /** A tela filtra por pessoa: cada buffet abre a equipe dele (ver MembrosNoSeletor). */
  onMembro?: (empresaId: string, usuarioId: string) => void;
  membroFiltrado?: string | null;
}) {
  const [open, setOpen] = useState(false);
  /** O buffet com a equipe aberta na lista (um por vez). */
  const [aberto, setAberto] = useState<string | null>(null);
  const { valor, setValor, buffets, isAdmin, nomeEscopo } = useEscopo();
  const { empresaId } = useCrm();

  if (!isAdmin) return null;

  // O próprio buffet do admin entra como "Meu buffet", sem duplicar na lista.
  const outros = buffets.filter((b) => b.empresa_id !== empresaId);
  const rotulo = rotuloMeu && (valor === MEU || valor === TODOS) ? rotuloMeu : nomeEscopo ?? 'Carregando…';

  const avatar = (b: Buffet, size: string) =>
    b.avatar_url ? (
      <img src={b.avatar_url} alt="" className={`${size} shrink-0 rounded-full object-cover`} />
    ) : (
      <span className={`${size} flex shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary`}>
        {(b.nome || b.email || '?').charAt(0).toUpperCase()}
      </span>
    );

  /** Buffet em foco: o escolhido na lista, ou o próprio quando é "Meu buffet". */
  const buffetEscolhido =
    buffets.find((b) => b.empresa_id === (valor === MEU ? empresaId : valor)) ?? null;

  /**
   * Uma linha de buffet. Com `empresa` (a tela filtra por pessoa), ganha a
   * setinha que abre a equipe; escolher alguém troca o buffet e filtra a tela.
   */
  const item = (chave: string, conteudo: React.ReactNode, busca: string, empresa?: { id: string; nome: string }) => (
    <div key={chave}>
      <CommandItem
        value={busca}
        onSelect={() => { setValor(chave); setOpen(false); }}
        className="cursor-pointer gap-2"
      >
        {conteudo}
        <Check className={cn('ml-auto h-4 w-4', valor === chave ? 'opacity-100 text-primary' : 'opacity-0')} />
        {onMembro && empresa && (
          <BotaoDaEquipe
            aberto={aberto === chave}
            nome={empresa.nome}
            onAlternar={() => setAberto((a) => (a === chave ? null : chave))}
          />
        )}
      </CommandItem>
      {onMembro && empresa && aberto === chave && (
        <MembrosDoBuffet
          chave={['crm', 'equipe-do-seletor', empresa.id]}
          // O dono do buffet sempre no topo (pedido do dono, 14/10/2026); os
          // outros seguem pelo nome, como o banco devolve.
          carregar={async () => (await listarPessoasDoBuffet(empresa.id))
            .filter((p) => p.ativo)
            .sort((a, b) => Number(b.perfil === 'dono') - Number(a.perfil === 'dono'))
            .map((p) => ({ id: p.id, nome: p.nome }))}
          escolhido={valor === chave ? membroFiltrado : null}
          onEscolher={(m) => { setValor(chave); onMembro(empresa.id, m.id); setOpen(false); }}
        />
      )}
    </div>
  );

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        {/*
          No celular sobra só o ícone. O nome do buffet ocupava metade da linha
          do cabeçalho e empurrava a busca para uma segunda faixa — e ele não
          se perde: quando o admin não está no próprio buffet, a lista ganha
          uma coluna "Buffet" com o nome em cada registro.
        */}
        <button
          title={`Buffet: ${rotulo}`}
          aria-label={`Buffet: ${rotulo}. Trocar de buffet`}
          className={compacto
            // Sem caixa, como os outros botões da faixa de cima: a foto e o
            // nome do buffet, para saber sempre de quem é o CRM aberto.
            ? 'inline-flex h-8 min-w-0 max-w-[220px] shrink items-center gap-1.5 rounded-md px-1.5 text-[13px] font-medium text-foreground transition-colors hover:bg-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/30'
            : 'glass-input inline-flex h-10 min-w-0 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-medium text-foreground sm:gap-2 sm:px-3'}
        >
          {/* Com um buffet escolhido, quem identifica é a FOTO dele — no
              celular o ícone genérico era igual para todos e não dizia nada. */}
          {buffetEscolhido
            ? avatar(buffetEscolhido, 'h-5 w-5')
            : <Building2 className="h-4 w-4 shrink-0 text-muted-foreground" />}
          <span className={cn('min-w-0 truncate text-left sm:max-w-[160px]', nomeSempre ? 'inline max-w-[40vw]' : 'hidden sm:inline')}>{rotulo}</span>
          <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
        </button>
      </PopoverTrigger>

      <PopoverContent align="end" className="w-72 p-0">
        <Command filter={filtroCmdk}>
          <CommandInput placeholder="Buscar buffet..." />
          <CommandList>
            <CommandEmpty>Nenhum buffet encontrado.</CommandEmpty>
            {/* Sem "Todos os buffets" (pedido do dono, 14/10/2026): o admin
                vê sempre um buffet por vez, e o seletor diz qual. */}
            <CommandGroup>
              {item(MEU,
                <>
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-muted">
                    <Building2 className="h-4 w-4 text-muted-foreground" />
                  </span>
                  <span className="min-w-0 flex-1 truncate">{rotuloMeu ?? 'Meu buffet'}</span>
                </>,
                (rotuloMeu ?? 'Meu buffet').toLowerCase(),
                empresaId ? { id: empresaId, nome: rotuloMeu ?? 'Meu buffet' } : undefined)}
            </CommandGroup>

            {outros.length > 0 && (
              <CommandGroup heading="Buffets dos usuários">
                {outros.map((b) =>
                  item(b.empresa_id,
                    <>
                      {avatar(b, 'h-7 w-7')}
                      <span className="min-w-0 flex-1 truncate">{b.nome}</span>
                    </>,
                    `${b.nome} ${b.email ?? ''}`,
                    { id: b.empresa_id, nome: b.nome })
                )}
              </CommandGroup>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
