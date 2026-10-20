import { useState } from 'react';
import { getMyMembers, OwnerProfile } from '@/lib/supabase-store';
import { Popover, PopoverTrigger, PopoverContent } from '@/components/ui/popover';
import {
  Command, CommandInput, CommandList, CommandEmpty, CommandGroup, CommandItem,
} from '@/components/ui/command';
import { Users, ChevronDown } from 'lucide-react';
import { filtroCmdk } from '@/lib/texto';
import { BotaoDaEquipe, MembrosDoBuffet } from '@/components/MembrosNoSeletor';

// Seletor de usuário (admin): combobox com busca por nome/e-mail e foto.
export default function AdminUserPicker({
  owners, value, onChange, onMembro, membroFiltrado = null,
}: {
  owners: OwnerProfile[];
  value: string | null;
  onChange: (id: string) => void;
  /**
   * A tela filtra por pessoa (14/10/2026): cada buffet abre a equipe dele, e
   * escolher alguém troca o buffet e filtra a tela por essa pessoa. Nestas
   * telas o responsável é guardado pelo NOME, então é o nome que vai.
   */
  onMembro?: (ownerId: string, nome: string) => void;
  /** O nome que o filtro da tela já está mostrando, para marcar na lista. */
  membroFiltrado?: string | null;
}) {
  const [open, setOpen] = useState(false);
  /** O buffet com a equipe aberta na lista (um por vez). */
  const [aberto, setAberto] = useState<string | null>(null);
  const selected = owners.find((o) => o.user_id === value) ?? null;

  const avatar = (o: OwnerProfile, size: string) =>
    o.avatar_url ? (
      <img src={o.avatar_url} alt="" className={`${size} shrink-0 rounded-full object-cover`} />
    ) : (
      <span className={`${size} flex shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary`}>
        {(o.name || o.email || '?').charAt(0).toUpperCase()}
      </span>
    );

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        {/* No celular sobra o avatar: o nome ocupava metade da barra e empurrava
            busca e filtros para linhas extras. Mesmo padrão do seletor de
            buffet do CRM — o nome volta a partir de `sm`. */}
        <button
          title={selected ? `Usuário: ${selected.name || selected.email}` : 'Selecionar usuário'}
          className="glass-input inline-flex h-10 shrink-0 items-center gap-2 rounded-lg px-2.5 text-sm font-medium text-foreground sm:px-3"
        >
          {selected ? (
            <>
              {avatar(selected, 'h-6 w-6')}
              <span className="hidden max-w-[150px] truncate sm:inline">{selected.name || selected.email}</span>
            </>
          ) : (
            <>
              <Users className="h-4 w-4 shrink-0 text-muted-foreground" />
              <span className="hidden sm:inline">Selecionar usuário</span>
            </>
          )}
          <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 p-0">
        <Command filter={filtroCmdk}>
          <CommandInput placeholder="Buscar por nome ou e-mail..." />
          <CommandList>
            <CommandEmpty>Nenhum usuário encontrado.</CommandEmpty>
            <CommandGroup>
              {owners.map((o) => (
                <div key={o.user_id}>
                  <CommandItem
                    value={`${o.name ?? ''} ${o.email ?? ''}`}
                    onSelect={() => { onChange(o.user_id); setOpen(false); }}
                    className="cursor-pointer gap-2"
                  >
                    {avatar(o, 'h-7 w-7')}
                    <span className="min-w-0 flex-1 truncate">{o.name || o.email}</span>
                    {onMembro && (
                      <BotaoDaEquipe
                        aberto={aberto === o.user_id}
                        nome={o.name || o.email || 'este buffet'}
                        onAlternar={() => setAberto((a) => (a === o.user_id ? null : o.user_id))}
                      />
                    )}
                  </CommandItem>
                  {onMembro && aberto === o.user_id && (
                    <MembrosDoBuffet
                      chave={['admin-equipe-do-seletor', o.user_id]}
                      // O dono primeiro, depois quem tem login na equipe: é a
                      // mesma lista de nomes do filtro de responsável.
                      carregar={async () => {
                        const membros = (await getMyMembers(o.user_id)).filter((m) => m.member_user_id);
                        const nomes = [o.name, ...membros.map((m) => m.name)].filter((n): n is string => !!n?.trim());
                        return [...new Set(nomes)].map((nome) => ({ id: nome, nome }));
                      }}
                      escolhido={value === o.user_id ? membroFiltrado : null}
                      onEscolher={(m) => { onChange(o.user_id); onMembro(o.user_id, m.nome); setOpen(false); }}
                    />
                  )}
                </div>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
