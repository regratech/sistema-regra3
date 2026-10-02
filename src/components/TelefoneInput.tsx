// Campo de telefone com país.
//
// Brasil vem escolhido: é o caso de 99% dos cadastros, e trocar de país tem que
// ser possível sem ser um pedágio. A máscara e a validação seguem o país
// escolhido — número argentino não cabe em `(11) 99999-9999`.
//
// O valor que sai daqui é E.164 (`+5511987650001`); ver `lib/telefone.ts`.
import * as React from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList,
} from '@/components/ui/command';
import {
  PAISES, mascaraNacional, montarTelefone, partesDoTelefone, soDigitos,
  telefoneValido,
} from '@/lib/telefone';
import type { CountryCode } from 'libphonenumber-js';

const semAcento = (s: string) =>
  s.toLocaleLowerCase('pt-BR').normalize('NFD').replace(/\p{Diacritic}/gu, '');

export default function TelefoneInput({
  value, onChange, className, disabled, autoFocus, placeholder, id, rotulo,
  /** Mostra o aviso de número incompleto assim que o campo perde o foco. */
  avisarInvalido = true,
}: {
  /** Valor gravado (E.164, ou número nacional antigo). */
  value: string | null | undefined;
  onChange: (valor: string) => void;
  className?: string;
  disabled?: boolean;
  autoFocus?: boolean;
  placeholder?: string;
  id?: string;
  /**
   * Nome do campo para o leitor de tela. O rótulo do formulário envolve o
   * campo inteiro e fica com o botão do país (o primeiro controle dentro
   * dele), então o número precisa de um nome próprio.
   */
  rotulo?: string;
  avisarInvalido?: boolean;
}) {
  const [aberto, setAberto] = React.useState(false);
  const [busca, setBusca] = React.useState('');
  const [tocado, setTocado] = React.useState(false);

  // O país é estado próprio: trocar o país de um campo VAZIO não pode se
  // perder no próximo render (o valor gravado ainda não carrega país nenhum).
  const [pais, setPais] = React.useState<CountryCode>(() => partesDoTelefone(value).pais);
  // O país da tela entra como preferido: com o número pela metade e um DDI de
  // mais de um país (+1, +44), o campo não troca de país sozinho.
  const { pais: paisDoValor, nacional } = partesDoTelefone(value, pais);
  React.useEffect(() => { setPais(paisDoValor); }, [paisDoValor]);

  const escolhido = PAISES.find((p) => p.code === pais) ?? PAISES[0];
  const digitos = soDigitos(nacional);
  const invalido = avisarInvalido && tocado && !!digitos && !telefoneValido(value);

  const trocarPais = (code: CountryCode) => {
    setPais(code);
    setAberto(false);
    setBusca('');
    // Com número digitado, mudar o país muda o valor gravado na hora.
    if (digitos) onChange(montarTelefone(code, digitos));
  };

  const filtrados = React.useMemo(() => {
    const t = busca.trim();
    if (!t) return PAISES;
    const alvo = semAcento(t);
    const numero = t.replace(/\D/g, '');
    return PAISES.filter(
      (p) => semAcento(p.nome).includes(alvo)
        || p.code.toLowerCase().includes(alvo)
        || (!!numero && p.ddi.startsWith(numero)),
    );
  }, [busca]);

  return (
    <div className={cn('flex flex-col gap-1', className)}>
      <div
        className={cn(
          'glass-input flex items-stretch overflow-hidden rounded-lg transition-colors',
          'focus-within:ring-2 focus-within:ring-primary/30',
          // `!` porque `.glass-input` mora na camada de utilities do projeto e
          // é declarada DEPOIS das utilities do Tailwind: sem o important, a
          // borda cinza dela ganha e o campo inválido não fica vermelho.
          invalido && '!border-destructive/60 focus-within:ring-destructive/25',
          disabled && 'opacity-50',
        )}
      >
        <Popover open={aberto} onOpenChange={(o) => { setAberto(o); if (!o) setBusca(''); }}>
          <PopoverTrigger asChild>
            <button
              type="button"
              role="combobox"
              aria-expanded={aberto}
              aria-label={`País do telefone: ${escolhido.nome}`}
              disabled={disabled}
              className="flex shrink-0 items-center gap-1.5 border-r border-border/70 px-2.5 text-[13.5px] text-foreground transition-colors hover:bg-muted focus:outline-none disabled:cursor-not-allowed"
            >
              {/* O código de duas letras no lugar da bandeira: no Windows o
                  emoji de bandeira não tem fonte e vira um quadrado vazio. */}
              <span className="rounded bg-muted px-1 py-0.5 text-[10.5px] font-semibold tracking-wide text-muted-foreground">
                {escolhido.code}
              </span>
              <span className="tabular-nums">+{escolhido.ddi}</span>
              <ChevronDown className={cn('h-3.5 w-3.5 text-muted-foreground transition-transform', aberto && 'rotate-180')} />
            </button>
          </PopoverTrigger>

          <PopoverContent align="start" className="pointer-events-auto w-[280px] p-0">
            <Command shouldFilter={false}>
              <CommandInput value={busca} onValueChange={setBusca} placeholder="País ou código…" />
              <CommandList>
                <CommandEmpty className="px-3 py-6 text-center text-[13px] text-muted-foreground">
                  Nenhum país com esse nome ou código.
                </CommandEmpty>
                <CommandGroup>
                  {filtrados.map((p) => (
                    <CommandItem
                      key={p.code}
                      value={p.code}
                      onSelect={() => trocarPais(p.code)}
                      className={cn(p.code === pais && 'font-medium text-primary')}
                    >
                      <Check className={cn('mr-2 h-4 w-4 shrink-0', p.code === pais ? 'opacity-100' : 'opacity-0')} />
                      <span className="mr-2 shrink-0 rounded bg-muted px-1 py-0.5 text-[10.5px] font-semibold tracking-wide text-muted-foreground">
                        {p.code}
                      </span>
                      <span className="min-w-0 flex-1 truncate">{p.nome}</span>
                      <span className="ml-2 shrink-0 tabular-nums text-[12px] text-muted-foreground">+{p.ddi}</span>
                    </CommandItem>
                  ))}
                </CommandGroup>
              </CommandList>
            </Command>
          </PopoverContent>
        </Popover>

        <input
          id={id}
          aria-label={rotulo}
          type="tel"
          inputMode="tel"
          autoFocus={autoFocus}
          disabled={disabled}
          value={mascaraNacional(pais, nacional)}
          onChange={(e) => onChange(montarTelefone(pais, e.target.value))}
          onBlur={() => setTocado(true)}
          placeholder={placeholder ?? exemploDoPais(pais)}
          className="w-full min-w-0 bg-transparent px-3 py-2 text-[13.5px] text-foreground placeholder:text-muted-foreground/60 focus:outline-none disabled:cursor-not-allowed"
        />
      </div>

      {invalido && (
        <p className="text-[11.5px] text-destructive">
          Número incompleto ou inválido para {escolhido.nome}.
        </p>
      )}
    </div>
  );
}

/** Placeholder no formato do país, montado a partir de um número de exemplo. */
function exemploDoPais(pais: CountryCode): string {
  const exemplos: Partial<Record<CountryCode, string>> = {
    BR: '(11) 99999-9999',
    PT: '912 345 678',
    US: '(201) 555-0123',
    AR: '11 2345-6789',
  };
  return exemplos[pais] ?? 'Número de telefone';
}
