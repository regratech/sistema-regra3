// Escolha única no visual do app — o dropdown padrão do sistema.
//
// Existe porque o <select> nativo abre a lista desenhada pelo SISTEMA
// OPERACIONAL: fonte grande, fundo escuro no Windows, cantos e sombra que não
// têm nada a ver com o resto da tela. O campo fechado até dava para estilizar;
// a lista aberta, não. Aqui a lista é nossa do começo ao fim.
//
// TODO dropdown abre com BUSCA (sem acento e sem caixa): mesmo numa lista
// curta, digitar duas letras é mais rápido que ler as opções — e ninguém
// precisa lembrar em qual dropdown a busca existe.
import * as React from 'react';
import { Check, ChevronDown, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList,
} from '@/components/ui/command';
import { filtroCmdk } from '@/lib/texto';

export type OpcaoSelecao = {
  value: string;
  label: string;
  /**
   * Remove ESTA opção da lista, por um "x" no lugar do check.
   *
   * Para listas que a própria pessoa estica — os meses à frente do atual, por
   * exemplo. Fica no lugar do check (e não ao lado) porque uma coluna a mais
   * empurraria o rótulo dessa única linha e a lista ficaria torta.
   */
  onRemover?: () => void;
  /** O que o "x" faz, em uma frase (vira o `title` dele). */
  removerTitulo?: string;
  /**
   * Versão curta, usada SÓ no botão fechado ("Parc." no lugar de "Parcelado").
   * A lista continua mostrando o nome inteiro: abreviar ali obrigaria a
   * decifrar a opção antes de escolhê-la. Serve para a coluna estreita, onde o
   * nome completo seria cortado no meio de qualquer jeito.
   */
  rotuloCurto?: string;
  /** Bolinha colorida antes do rótulo (tipos de evento, status…). */
  cor?: string;
  /** Segunda linha, em cinza — telefone, e-mail, categoria. */
  detalhe?: string;
  disabled?: boolean;
};



export default function Selecao({
  value, onChange, options, vazio, placeholder, className, style, disabled, busca,
  variante = 'campo', align = 'start', title, id, icone: Icone, compacto = false, acoes, curtoNoCelular = false,
  denso = false,
}: {
  value: string;
  onChange: (v: string) => void;
  options: OpcaoSelecao[];
  /** Rótulo da opção que limpa o campo. Sem isto, não há como voltar ao vazio. */
  vazio?: string;
  /** Texto do botão quando nada está escolhido e não há opção vazia. */
  placeholder?: string;
  className?: string;
  style?: React.CSSProperties;
  disabled?: boolean;
  /** Força mostrar/esconder a busca. Por padrão decide pelo tamanho da lista. */
  busca?: boolean;
  /**
   * `campo`: caixa de formulário. `pilula`: a etiqueta colorida de status que
   * também troca o valor — o visual vem todo do `className` de quem chama, aqui
   * fica só o comportamento.
   */
  variante?: 'campo' | 'pilula';
  align?: 'start' | 'center' | 'end';
  title?: string;
  id?: string;
  /**
   * Ícone à esquerda do rótulo. Num formulário apertado (celular) ele é o que
   * diz DE QUE É o campo quando o texto escolhido já ocupa a largura toda.
   */
  icone?: React.ComponentType<{ className?: string }>;
  /**
   * Lista MIÚDA: linhas mais baixas e sem largura mínima.
   *
   * O padrão é dimensionado para rótulos de frase ("Cartão de crédito",
   * "Ações Datas Comemorativas") — 200px de largura mínima e linhas altas o
   * bastante para o dedo. Numa lista de doze rótulos de três letras ("set",
   * "ago", "jul") isso vira um painel enorme cheio de ar, e a pessoa rola uma
   * lista que caberia inteira na tela. Aqui a caixa encolhe para o tamanho do
   * conteúdo.
   */
  denso?: boolean;
  /**
   * Celular: só o ÍCONE enquanto nada foi escolhido — o mesmo desenho dos
   * filtros das outras abas, onde o rótulo vazio ("Categoria…") só ocupava
   * espaço. Assim que há uma escolha, o texto volta: num formulário, esconder
   * o que a pessoa acabou de escolher seria trocar espaço por dúvida.
   */
  compacto?: boolean;
  /**
   * `rotuloCurto` só no CELULAR: do `sm` para cima volta o rótulo inteiro. Para
   * pílula de cabeçalho, onde a tela estreita não comporta o nome completo e o
   * desktop comporta. Sem isto, o rótulo curto valia em qualquer tela.
   */
  curtoNoCelular?: boolean;
  /**
   * Ações no fim da lista — "+ Novo cargo", "Gerenciar…". Ficam DENTRO do
   * dropdown porque é ali que a pessoa descobre que falta a opção que ela
   * queria; um botão longe, na barra de ferramentas, não se acha na hora.
   */
  acoes?: {
    rotulo: string;
    icone?: React.ComponentType<{ className?: string }>;
    /** Recebe o que a pessoa digitou na busca (vazio sem busca). */
    onSelecionar: (busca: string) => void;
    /**
     * Mostra o texto digitado ao lado do rótulo ("Novo produto "azeite"")
     * para a pessoa ver que a ação vai levar o nome que ela começou a escrever.
     */
    levaBusca?: boolean;
  }[];
}) {
  const [aberto, setAberto] = React.useState(false);
  // O texto da busca: as ações recebem o que a pessoa digitou. Fechou, zera.
  const [textoBusca, setTextoBusca] = React.useState('');
  React.useEffect(() => { if (!aberto) setTextoBusca(''); }, [aberto]);
  const buscando = textoBusca.trim() !== '';
  const escolhida = options.find((o) => o.value === value) ?? null;
  // Busca sempre, a não ser que quem chama desligue (`busca={false}`).
  const comBusca = busca ?? true;
  const pilula = variante === 'pilula';

  const escolher = (v: string) => {
    onChange(v);
    setAberto(false);
  };

  return (
    <Popover open={aberto} onOpenChange={setAberto}>
      <PopoverTrigger asChild>
        <button
          type="button"
          id={id}
          role="combobox"
          // No compacto o rótulo não aparece no celular: a escolha entra no
          // title, que é o que o toque longo (e o mouse) mostram.
          title={compacto && escolhida ? [title, escolhida.label].filter(Boolean).join(': ') : title}
          style={style}
          aria-expanded={aberto}
          disabled={disabled}
          className={cn(
            'flex items-center transition-colors focus:outline-none focus:ring-2 focus:ring-primary/30',
            'disabled:cursor-not-allowed disabled:opacity-60',
            pilula
              ? 'cursor-pointer gap-1'
              : 'glass-input w-full justify-between gap-2 rounded-lg px-3 py-2 text-left text-[13.5px] text-foreground hover:border-primary/40',
            // Sem rótulo na tela estreita o botão vira um quadradinho: menos
            // padding e sem a folga entre ícone e seta.
            compacto && !pilula && 'justify-center gap-1 px-2 sm:justify-between sm:gap-2 sm:px-3',
            // Preenchido acende a borda: é o sinal de "este campo já tem
            // valor" quando o texto não cabe na tela.
            compacto && escolhida && !pilula && '!border-primary/70 bg-primary/[0.04] sm:bg-transparent',
            className,
          )}
        >
          <span className={cn('flex min-w-0 items-center gap-2', !pilula && 'flex-1')}>
            {Icone && <Icone className="h-4 w-4 shrink-0 text-muted-foreground" />}
            {escolhida?.cor && (
              <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: escolhida.cor }} />
            )}
            <span
              className={cn(
                'truncate',
                !escolhida && !pilula && 'text-muted-foreground',
                // No compacto o rótulo só existe do "sm:" para cima — no
                // celular quem diz que o campo está preenchido é a borda acesa
                // (e o texto completo fica no "title"), como nos filtros das
                // outras abas.
                compacto && 'hidden sm:inline',
              )}
            >
              {curtoNoCelular && escolhida?.rotuloCurto ? (
                <>
                  <span className="sm:hidden">{escolhida.rotuloCurto}</span>
                  <span className="hidden sm:inline">{escolhida.label}</span>
                </>
              ) : (escolhida?.rotuloCurto ?? escolhida?.label ?? placeholder ?? vazio ?? 'Selecionar…')}
            </span>
          </span>
          <ChevronDown
            className={cn(
              'shrink-0 transition-transform duration-200',
              pilula ? 'h-3 w-3 opacity-70' : 'h-4 w-4 text-muted-foreground',
              aberto && 'rotate-180',
            )}
          />
        </button>
      </PopoverTrigger>

      {/*
        pointer-events-auto: dentro de um Dialog o Radix põe pointer-events:none
        no body, e este popover vai para um portal FORA do dialog. Sem isto o
        clique nas opções não chega.
      */}
      <PopoverContent
        align={align}
        className={cn(
          'pointer-events-auto p-0',
          // A pílula é estreita de propósito; a lista não pode herdar a largura
          // dela, senão os rótulos saem cortados.
          //
          // No modo campo a lista PARTE da largura do gatilho, mas pode crescer
          // até 26rem (`w-auto` + `min-w`): com o gatilho compacto — um
          // quadradinho de ícone — herdar a largura dele deixava "Ações Datas
          // Comemorativas" cortado em "Ações Datas Com…".
          pilula
            ? 'w-auto min-w-[176px]'
            : 'w-auto min-w-[max(200px,var(--radix-popover-trigger-width))] max-w-[26rem]',
          // No denso a largura é a do gatilho e nada mais: 200px para "ago"
          // deixava a lista três vezes mais larga que o próprio botão.
          denso && !pilula && 'min-w-[var(--radix-popover-trigger-width)]',
        )}
      >
        <Command filter={filtroCmdk}>
          {comBusca && (
            <CommandInput
              placeholder="Buscar…"
              value={textoBusca}
              onValueChange={setTextoBusca}
              className={cn(denso && 'h-8 py-1.5 text-[12.5px]')}
            />
          )}
          <CommandList className={cn(denso && 'max-h-[280px] p-0.5')}>
            {/* Com ação na lista o vazio não diz "nada encontrado": a ação
                continua lá, justamente para o que não foi encontrado. */}
            {!acoes?.length && (
              <CommandEmpty className="px-3 py-6 text-center text-[13px] text-muted-foreground">
                Nada encontrado.
              </CommandEmpty>
            )}

            {/* As ações ANTES das opções: criar/gerenciar é o que se procura
                quando a opção desejada não existe — no fim de uma lista longa
                elas ficavam escondidas atrás da rolagem. Com busca elas vão
                para o FIM: o Enter escolhe o primeiro item da lista, e ele tem
                de ser a opção que a pessoa achou, não "criar". */}
            {!buscando && (
              <AcoesDaLista acoes={acoes} busca={textoBusca} onFechar={() => setAberto(false)} />
            )}

            <CommandGroup>
              {vazio !== undefined && (
                <ItemSelecao
                  rotulo={vazio}
                  marcado={!value}
                  esmaecido
                  denso={denso}
                  onEscolher={() => escolher('')}
                />
              )}
              {options.map((o) => (
                <ItemSelecao
                  key={o.value}
                  rotulo={o.label}
                  detalhe={o.detalhe}
                  cor={o.cor}
                  marcado={value === o.value}
                  disabled={o.disabled}
                  denso={denso}
                  onEscolher={() => escolher(o.value)}
                  onRemover={o.onRemover}
                  removerTitulo={o.removerTitulo}
                />
              ))}
            </CommandGroup>

            {buscando && (
              <AcoesDaLista acoes={acoes} busca={textoBusca} noFim onFechar={() => setAberto(false)} />
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

/**
 * As ações da lista ("+ Novo cargo", "Novo produto"). `forceMount`: a busca
 * não as esconde, porque é ao digitar e não achar que a pessoa precisa delas.
 */
function AcoesDaLista({
  acoes, busca, noFim = false, onFechar,
}: {
  acoes?: {
    rotulo: string;
    icone?: React.ComponentType<{ className?: string }>;
    onSelecionar: (busca: string) => void;
    levaBusca?: boolean;
  }[];
  busca: string;
  noFim?: boolean;
  onFechar: () => void;
}) {
  if (!acoes || acoes.length === 0) return null;
  const texto = busca.trim();
  return (
    <CommandGroup forceMount className={noFim ? 'border-t border-border/70' : 'border-b border-border/70'}>
      {acoes.map(({ rotulo, icone: IconeAcao, onSelecionar, levaBusca }) => (
        <CommandItem
          key={rotulo}
          forceMount
          value={`__acao__ ${rotulo}`}
          onSelect={() => { onFechar(); onSelecionar(texto); }}
          className="cursor-pointer gap-2 text-[13.5px] font-medium text-primary aria-selected:bg-primary/10"
        >
          {IconeAcao && <IconeAcao className="h-4 w-4 shrink-0" />}
          <span className="truncate">{rotulo}</span>
          {levaBusca && texto && (
            <span className="min-w-0 truncate font-normal text-muted-foreground">"{texto}"</span>
          )}
        </CommandItem>
      ))}
    </CommandGroup>
  );
}

/** Linha da lista. O check à esquerda fica sempre reservado para que os
 *  rótulos não dancem de posição entre a opção marcada e as outras. */
function ItemSelecao({
  rotulo, detalhe, cor, marcado, esmaecido, disabled, denso, onEscolher, onRemover, removerTitulo,
}: {
  rotulo: string;
  detalhe?: string;
  cor?: string;
  marcado: boolean;
  esmaecido?: boolean;
  disabled?: boolean;
  denso?: boolean;
  onEscolher: () => void;
  onRemover?: () => void;
  removerTitulo?: string;
}) {
  return (
    <CommandItem
      value={rotulo}
      disabled={disabled}
      onSelect={onEscolher}
      className={cn(
        marcado && 'font-medium text-primary',
        denso && 'px-2 py-1 text-[12.5px]',
      )}
    >
      {onRemover ? (
        /* No lugar do check: mesma largura, mesma margem — a linha não anda de
           posição por ser removível. `preventDefault` no pointerdown porque o
           cmdk escolhe o item no clique, e sem isso remover também selecionava. */
        <button
          type="button"
          title={removerTitulo}
          aria-label={removerTitulo}
          onPointerDown={(e) => { e.preventDefault(); e.stopPropagation(); }}
          onClick={(e) => { e.preventDefault(); e.stopPropagation(); onRemover(); }}
          className={cn(
            'mr-2 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded',
            'text-muted-foreground/60 transition-colors hover:text-destructive',
          )}
        >
          <X className="h-3.5 w-3.5" />
        </button>
      ) : (
        <Check className={cn('mr-2 h-4 w-4 shrink-0', denso && 'mr-1.5 h-3.5 w-3.5', marcado ? 'opacity-100' : 'opacity-0')} />
      )}
      {cor && <span className="mr-2 h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: cor }} />}
      <span className={cn('min-w-0 flex-1 truncate', esmaecido && !marcado && 'text-muted-foreground')}>
        {rotulo}
      </span>
      {detalhe && (
        <span className="ml-2 shrink-0 text-[11.5px] tabular-nums text-muted-foreground">{detalhe}</span>
      )}
    </CommandItem>
  );
}
