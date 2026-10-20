// Seletor de cliente do CRM, com busca e cadastro na hora.
//
// Substitui o campo de texto livre que existia em Operações. O cliente do
// buffet é um só: quem escolhe aqui está apontando para a mesma ficha que o
// CRM abre — telefone, documento, restrições e histórico juntos.
//
// "Cadastrar novo cliente" é o PRIMEIRO item da lista, sempre visível: pedir
// para o usuário sair da operação, ir ao CRM e voltar é o que faz a operação
// nascer sem cliente. E o que abre é a MESMA ficha do CRM (ClienteForm), não um
// mini-formulário: cadastro feito por atalho com menos campos é cadastro que
// nasce pela metade e ninguém volta para completar.
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Check, ChevronDown, Loader2, Plus } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList,
} from '@/components/ui/command';
import ClienteForm from '@/components/crm/ClienteForm';
import { listarClientes } from '@/lib/crm-store';
import { mascaraTelefone } from '@/lib/crm';

interface Props {
  /** Buffet dono da ficha. Sem ele não há lista nem cadastro. */
  empresaId: string | null;
  /** id do cliente escolhido (dim_cliente.id) */
  value: string | null;
  /** Nome já gravado — mostrado enquanto a lista carrega e quando o vínculo
   *  ainda não existe (operações antigas, que só tinham o texto). */
  nomeAtual?: string;
  onChange: (clienteId: string | null, nome: string) => void;
  className?: string;
  disabled?: boolean;
}

export default function ClientePicker({
  empresaId, value, nomeAtual, onChange, className, disabled,
}: Props) {
  const [aberto, setAberto] = useState(false);
  const [busca, setBusca] = useState('');
  // Nome com que a ficha nova abre. `null` = formulário fechado; string vazia é
  // um cadastro legítimo (abriu sem nada digitado), por isso não é boolean.
  const [nomeNovo, setNomeNovo] = useState<string | null>(null);

  const { data: clientes = [], isLoading } = useQuery({
    queryKey: ['crm', 'clientes', empresaId],
    enabled: aberto && !!empresaId,
    queryFn: () => listarClientes(empresaId),
  });

  const escolhido = clientes.find((c) => c.id === value);
  // Antes de abrir a lista não há nada carregado: mostra o nome que veio gravado.
  const rotulo = escolhido?.nome ?? nomeAtual ?? '';

  const digitado = busca.trim();
  // Busca por telefone só quando o que foi digitado TEM número, e a partir de
  // 3 dígitos. Sem isso, procurar por nome não filtrava nada: o termo sem
  // número vira "" e todo telefone contém a string vazia.
  const digitos = digitado.replace(/\D/g, '');
  const jaExiste = (nome: string) =>
    clientes.some((c) => normalizar(c.nome) === normalizar(nome.trim()));

  const escolher = (id: string, nome: string) => {
    onChange(id, nome);
    setBusca('');
    setAberto(false);
  };

  // O que foi digitado na busca já entra como nome — quem procurou e não achou
  // não digita de novo. A lista fecha: o cadastro é um diálogo por cima.
  const abrirCadastro = () => {
    setNomeNovo(digitado);
    setAberto(false);
  };

  return (
    <>
      <Popover open={aberto} onOpenChange={(o) => { setAberto(o); if (!o) setBusca(''); }}>
        <PopoverTrigger asChild>
          <button
            type="button" role="combobox" aria-expanded={aberto}
            disabled={disabled || !empresaId}
            title={!empresaId ? 'Escolha o buffet antes de selecionar o cliente' : undefined}
            className={cn(
              'flex h-10 w-full items-center justify-between gap-2 rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background transition-colors hover:border-primary/40 focus:outline-none focus:ring-2 focus:ring-primary/30 disabled:cursor-not-allowed disabled:opacity-50',
              className,
            )}
          >
            <span className={cn('truncate text-left', !rotulo && 'text-muted-foreground')}>
              {rotulo || 'Escolher cliente…'}
            </span>
            <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
          </button>
        </PopoverTrigger>

        {/* pointer-events-auto: dentro de um Dialog o Radix põe pointer-events:none
            no body, e este popover vai para um portal FORA do dialog. */}
        <PopoverContent align="start" className="pointer-events-auto w-[var(--radix-popover-trigger-width)] min-w-[280px] p-0">
          <Command shouldFilter={false}>
            <CommandInput value={busca} onValueChange={setBusca} placeholder="Buscar cliente…" maxLength={120} />
            <CommandList>
              {/* Primeiro item da lista, sempre: cadastrar sem sair daqui. */}
              <CommandGroup>
                <CommandItem value="__novo__" onSelect={abrirCadastro}>
                  <Plus className="mr-2 h-4 w-4 shrink-0 text-primary" />
                  <span className="truncate font-medium">
                    {digitado && !jaExiste(digitado)
                      ? <>Cadastrar “{digitado}” como novo cliente</>
                      : 'Cadastrar novo cliente'}
                  </span>
                </CommandItem>
              </CommandGroup>

              {isLoading ? (
                <div className="flex items-center gap-2 px-3 py-4 text-[13px] text-muted-foreground">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" /> Carregando clientes…
                </div>
              ) : (
                <>
                  <CommandEmpty className="px-3 py-4 text-[13px] text-muted-foreground">
                    {digitado ? 'Nenhum cliente com esse nome.' : 'Nenhum cliente cadastrado ainda.'}
                  </CommandEmpty>

                  <CommandGroup>
                    {clientes
                      .filter((c) => !digitado
                        || normalizar(c.nome).includes(normalizar(digitado))
                        || (digitos.length >= 3 && (c.telefone ?? '').includes(digitos)))
                      .slice(0, 50)
                      .map((c) => (
                        <CommandItem key={c.id} value={c.id} onSelect={() => escolher(c.id, c.nome)}>
                          <Check className={cn('mr-2 h-4 w-4 shrink-0', value === c.id ? 'opacity-100' : 'opacity-0')} />
                          <span className="min-w-0 flex-1 truncate">{c.nome}</span>
                          {c.telefone && (
                            <span className="ml-2 shrink-0 text-[11.5px] tabular-nums text-muted-foreground">
                              {mascaraTelefone(c.telefone)}
                            </span>
                          )}
                        </CommandItem>
                      ))}
                  </CommandGroup>
                </>
              )}
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>

      {/* Fora do Popover de propósito: o conteúdo do popover é desmontado ao
          fechar, e o cadastro precisa continuar de pé. */}
      {/* WhatsApp que já é de alguém: o cadastro novo não sai (o número é
          único no buffet), e o próprio aviso oferece escolher quem já existe. */}
      <ClienteForm
        aberto={nomeNovo !== null}
        nomeInicial={nomeNovo ?? ''}
        empresaId={empresaId}
        onSalvo={(c) => escolher(c.id, c.nome)}
        onUsarExistente={(c) => escolher(c.id, c.nome)}
        onFechar={() => setNomeNovo(null)}
      />
    </>
  );
}

const normalizar = (s: string) =>
  s.toLocaleLowerCase('pt-BR').normalize('NFD').replace(/\p{Diacritic}/gu, '');
