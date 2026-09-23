// Peças de formulário reutilizadas pelas telas do CRM.
import React from 'react';
import { Loader2, Plus, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import InfoDica from '@/components/InfoDica';
import { buscarCep, type EnderecoCep } from '@/lib/cep';
import { mascaraCep, soDigitos } from '@/lib/crm';
import { Popover, PopoverAnchor, PopoverContent } from '@/components/ui/popover';
import {
  Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList,
} from '@/components/ui/command';

export function Campo({
  label, children, className, dica,
}: {
  label: string;
  children: React.ReactNode;
  className?: string;
  dica?: string;
}) {
  return (
    <label className={cn('flex flex-col gap-1', className)}>
      {/* A dica vira um "i" ao lado do rótulo (padrão do sistema): o texto de
          apoio aparece no clique em vez de ocupar uma linha embaixo do campo. */}
      <span className="flex items-center gap-1 text-[12.5px] font-medium text-muted-foreground">
        {label}
        {dica && <InfoDica rotulo={`Sobre: ${label}`}>{dica}</InfoDica>}
      </span>
      {children}
    </label>
  );
}

export const inputCls =
  'glass-input w-full rounded-lg px-3 py-2 text-[13.5px] text-foreground ' +
  'placeholder:text-muted-foreground/60 focus:outline-none focus:ring-2 focus:ring-primary/30';

export const Texto = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  (props, ref) => <input {...props} ref={ref} className={cn(inputCls, props.className)} />
);
Texto.displayName = 'Texto';

export function AreaTexto(props: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...props} className={cn(inputCls, 'min-h-[68px] resize-y', props.className)} />;
}

/**
 * Dropdown de escolha única. Mora em `components/Selecao` — o CRM só
 * reexporta, para os pontos de uso antigos não mudarem de import.
 */
export { default as Selecao, type OpcaoSelecao } from '@/components/Selecao';

/**
 * Lista de itens que se adiciona e remove (restrições, por exemplo).
 *
 * As sugestões saíram do `datalist`: aquela lista quem desenha é o navegador,
 * com a fonte e as cores do sistema operacional — no Windows ela abre preta no
 * meio de uma tela clara, e não há CSS que resolva. Aqui a lista é do app, com
 * a mesma cara dos outros menus. Continua dando para digitar qualquer coisa que
 * não esteja nas sugestões: é campo livre, a lista só poupa digitação.
 */
export function ListaChips({
  itens, onChange, sugestoes = [], placeholder = 'Adicionar…',
}: {
  itens: string[];
  onChange: (itens: string[]) => void;
  sugestoes?: string[];
  placeholder?: string;
}) {
  const [texto, setTexto] = React.useState('');
  const [aberto, setAberto] = React.useState(false);
  const caixa = React.useRef<HTMLDivElement>(null);

  const adicionar = (bruto: string) => {
    const v = bruto.trim();
    if (!v) return;
    // Não repete o mesmo item com outra caixa ("Glúten" x "glúten").
    if (itens.some((i) => i.toLowerCase() === v.toLowerCase())) { setTexto(''); return; }
    onChange([...itens, v]);
    setTexto('');
  };

  const chave = (s: string) => s.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '');
  const disponiveis = sugestoes.filter(
    (s) => !itens.some((i) => i.toLowerCase() === s.toLowerCase())
  );
  const filtradas = texto.trim()
    ? disponiveis.filter((s) => chave(s).includes(chave(texto.trim())))
    : disponiveis;

  return (
    <div className="space-y-2">
      {itens.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {itens.map((item) => (
            <span
              key={item}
              className="inline-flex items-center gap-1 rounded-full bg-amber-100 py-0.5 pl-2.5 pr-1 text-[12.5px] font-medium text-amber-900"
            >
              {item}
              <button
                type="button"
                onClick={() => onChange(itens.filter((i) => i !== item))}
                aria-label={`Remover ${item}`}
                className="rounded-full p-0.5 text-amber-700 transition-colors hover:bg-amber-200 hover:text-amber-900"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>
      )}

      <Popover open={aberto && filtradas.length > 0} onOpenChange={setAberto}>
        <PopoverAnchor asChild>
          <div ref={caixa} className="flex gap-2">
            <input
              value={texto}
              onChange={(e) => { setTexto(e.target.value); setAberto(true); }}
              onFocus={() => setAberto(true)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') { e.preventDefault(); adicionar(texto); setAberto(false); }
                if (e.key === 'Escape' && aberto) { e.preventDefault(); setAberto(false); }
              }}
              placeholder={placeholder}
              className={cn(inputCls, 'flex-1')}
            />
            <button
              type="button"
              onClick={() => adicionar(texto)}
              disabled={!texto.trim()}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-border px-2.5 text-[13px] font-medium text-foreground transition-colors hover:bg-muted disabled:opacity-40"
            >
              <Plus className="h-4 w-4" /> Adicionar
            </button>
          </div>
        </PopoverAnchor>

        <PopoverContent
          align="start"
          className="pointer-events-auto w-[var(--radix-popover-trigger-width)] p-1.5"
          // O foco NÃO sai do campo: quem está digitando continua digitando, e a
          // lista só acompanha. Sem isto, abrir a lista tira o cursor do campo.
          onOpenAutoFocus={(e) => e.preventDefault()}
          // Clicar de volta no próprio campo não é "clicar fora" — sem esta
          // guarda a lista pisca fechando e reabrindo a cada clique no input.
          onInteractOutside={(e) => {
            if (caixa.current?.contains(e.target as Node)) e.preventDefault();
          }}
        >
          <div className="scroll-fino max-h-[220px] overflow-y-auto">
            {filtradas.map((s) => (
              <button
                key={s}
                type="button"
                // preventDefault no mousedown: o clique não chega a tirar o foco
                // do campo, então a lista não fecha antes do onClick rodar.
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => adicionar(s)}
                className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-[13.5px] text-foreground transition-colors hover:bg-muted"
              >
                <Plus className="h-3.5 w-3.5 shrink-0 text-primary" />
                <span className="truncate">{s}</span>
              </button>
            ))}
          </div>
        </PopoverContent>
      </Popover>
    </div>
  );
}

/**
 * CEP que busca o endereço sozinho assim que os 8 dígitos são digitados.
 *
 * Só preenche o que o CEP determina (logradouro, bairro, cidade, UF) — número
 * e complemento continuam com o que o usuário escreveu. Guarda o último CEP
 * consultado para não repetir a chamada a cada tecla.
 */
export function CampoCep({
  value, onChange, onEndereco, aoPreencher,
}: {
  value: string;
  onChange: (v: string) => void;
  onEndereco: (e: EnderecoCep) => void;
  /** Chamado depois de preencher — serve para pular o foco para o número. */
  aoPreencher?: () => void;
}) {
  const [buscando, setBuscando] = React.useState(false);
  const [aviso, setAviso] = React.useState<string | null>(null);
  const ultimo = React.useRef('');

  const digitar = async (bruto: string) => {
    // Sobe já com a máscara: a tela mostrava "13015-100" e o formulário
    // guardava o que foi digitado ("CEP 13015100", por exemplo), que ia
    // assim mesmo para a coluna de CEP do banco.
    onChange(mascaraCep(bruto));
    setAviso(null);

    const d = soDigitos(bruto);
    // Apagou um dígito: solta o freio, senão redigitar o MESMO CEP não busca.
    if (d.length < 8) { ultimo.current = ''; return; }
    if (d === ultimo.current) return;
    ultimo.current = d;

    setBuscando(true);
    try {
      const end = await buscarCep(d);
      if (end) {
        onEndereco(end);
        // O número é a única coisa que o CEP não sabe — leva o cursor até ele.
        aoPreencher?.();
      } else {
        setAviso('CEP não encontrado');
        // CEP errado corrigido para o mesmo número não acontece; mas CEP
        // inexistente hoje pode existir amanhã, e o freio não pode ser eterno.
        ultimo.current = '';
      }
    } catch {
      setAviso('Não foi possível consultar o CEP agora');
      // Falhou a rede: sem soltar o freio, redigitar o MESMO CEP não tentava
      // de novo e a pessoa precisava mudar um dígito e voltar para insistir.
      ultimo.current = '';
    } finally {
      setBuscando(false);
    }
  };

  return (
    <div className="space-y-1">
      <div className="relative">
        <input
          value={mascaraCep(value)}
          aria-label="CEP"
          onChange={(e) => digitar(e.target.value)}
          inputMode="numeric"
          placeholder="00000-000"
          className={cn(inputCls, 'pr-9')}
        />
        {buscando && (
          <Loader2 className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-primary" />
        )}
      </div>
      {buscando && <p className="text-[11.5px] text-muted-foreground">Buscando endereço…</p>}
      {aviso && <p className="text-[11.5px] text-amber-600">{aviso}</p>}
    </div>
  );
}

export function Secao({ titulo, children }: { titulo?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-3">
      {titulo && (
        <h3 className="text-[12px] font-semibold uppercase tracking-wide text-muted-foreground">
          {titulo}
        </h3>
      )}
      {children}
    </div>
  );
}

/**
 * Grade dos formulários. DUAS colunas já no celular: campo curto (data, UF,
 * número, convidados) ocupando a linha inteira é o que faz um formulário de
 * dez campos virar uma rolagem sem fim numa tela de 6 polegadas.
 *
 * O que precisa de largura (nome, e-mail, endereço, telefone) marca
 * `className="col-span-2"` no próprio `Campo` e volta a ocupar a linha toda.
 */
export function Grade({ children, cols = 2 }: { children: React.ReactNode; cols?: 2 | 3 | 4 }) {
  return (
    <div
      className={cn(
        'grid grid-cols-2 gap-x-3 gap-y-3',
        cols === 3 && 'sm:grid-cols-3',
        cols === 4 && 'md:grid-cols-4'
      )}
    >
      {children}
    </div>
  );
}

/** Abas internas de um formulário/ficha. */
export function Abas<T extends string>({
  abas, ativa, onChange,
}: {
  abas: { value: T; label: string; icone?: React.ComponentType<{ className?: string }> }[];
  ativa: T;
  // NoInfer: sem isto o `onChange` participa da inferência e alarga T para
  // `string`, e aí passar um setState tipado (Dispatch<SetStateAction<AbaX>>)
  // vira erro. T tem que sair de `abas`/`ativa` apenas.
  onChange: (v: NoInfer<T>) => void;
}) {
  // Com ícone, o nome some no celular e as abas passam a caber todas na tela —
  // arrastar uma faixa para descobrir que existe uma aba "LGPD" é o mesmo que
  // ela não existir. No desktop sobra largura, então ícone E nome aparecem.
  // O nome continua no HTML (sr-only) para leitor de tela e para o `title`.
  const comIcone = abas.some((a) => a.icone);

  // Linha de base no wrapper: a faixa que rola não pode ser mais alta que a
  // própria caixa, senão o navegador desenha uma barra de rolagem vertical.
  //
  // O `after:` é o degradê na borda direita: em tela estreita as abas não cabem
  // e, com a barra de rolagem escondida, sem ele a última aba parece cortada
  // em vez de "tem mais, arraste". Com ícone tudo cabe, então ele sai.
  return (
    <div
      className={cn(
        'relative border-b border-border',
        !comIcone &&
          'after:pointer-events-none after:absolute after:inset-y-0 after:right-0 after:w-8 after:bg-gradient-to-l after:from-background after:to-transparent sm:after:hidden',
      )}
    >
      <div
        className={cn(
          'no-scrollbar -mb-px flex gap-1 overflow-y-hidden',
          comIcone ? 'justify-between sm:justify-start sm:overflow-x-auto' : 'overflow-x-auto',
        )}
      >
        {abas.map((a) => {
          const Icone = a.icone;
          return (
            <button
              key={a.value}
              type="button"
              title={a.label}
              aria-label={a.label}
              onClick={() => onChange(a.value)}
              className={cn(
                'flex items-center justify-center gap-1.5 whitespace-nowrap border-b-2 px-2.5 py-2 text-[13px] font-medium transition-colors sm:px-3',
                Icone && 'min-w-0 flex-1 sm:flex-none',
                ativa === a.value
                  ? 'border-primary text-primary'
                  : 'border-transparent text-muted-foreground hover:text-foreground',
              )}
            >
              {Icone && <Icone className="h-4 w-4 shrink-0" />}
              <span className={cn(Icone && 'sr-only sm:not-sr-only')}>{a.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Estado vazio das listas — com o caminho para a primeira ação. */
export function Vazio({
  icone: Icone, titulo, descricao, acao,
}: {
  icone: React.ComponentType<{ className?: string }>;
  titulo: string;
  descricao: string;
  acao?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border px-6 py-14 text-center">
      <Icone className="mb-3 h-9 w-9 text-muted-foreground/50" />
      <p className="text-[15px] font-semibold text-foreground">{titulo}</p>
      <p className="mt-1 max-w-md text-[13px] text-muted-foreground">{descricao}</p>
      {acao && <div className="mt-4">{acao}</div>}
    </div>
  );
}
