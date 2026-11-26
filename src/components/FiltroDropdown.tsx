import * as React from 'react';
import { ChevronDown, Filter, Search } from 'lucide-react';
import {
  DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuCheckboxItem, DropdownMenuLabel,
} from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import { combina } from '@/lib/texto';

/**
 * `grupo` (opcional) põe um título acima das opções do mesmo grupo ("Itens", "Preparos"). As opções já vêm
 * na ordem dos grupos; o título aparece quando o grupo muda, também com a busca ligada.
 */
export type OpcaoFiltro = { value: string; label: string; color?: string; grupo?: string; disabled?: boolean };

/**
 * Dropdown de filtro no visual do app — o <select> nativo abre a lista do
 * sistema operacional (fonte grande, fundo azul), que destoa do resto da tela.
 *
 * `multi` liga a seleção múltipla: o menu fica aberto e cada item vira um
 * checkbox. Sem ele, escolher um item troca a seleção e fecha o menu.
 * A primeira opção ("todos") sempre limpa o filtro — lista vazia quer dizer
 * "mostra tudo" em todas as telas que usam este componente.
 */
export default function FiltroDropdown({
  opcoes, valores, onChange, rotuloTodos, rotuloTodosCurto, multi = false, className, title,
  compacto = false, icone: Icone = Filter, classeMenu, envolverTexto = false,
  rotuloOpcaoTodos, tudoEhTodos = false, disabled = false, manterEscolha = false, semOpcaoTodos = false, id, ariaLabel, ariaInvalid, ariaDescribedBy,
}: {
  opcoes: OpcaoFiltro[];
  valores: string[];
  onChange: (valores: string[]) => void;
  rotuloTodos: string;
  /** Versão curta do rótulo "todos", usada só no celular (evita truncar). */
  rotuloTodosCurto?: string;
  multi?: boolean;
  className?: string;
  title?: string;
  /**
   * Botão de ÍCONE no celular: some o rótulo, a cor do que está filtrado vira
   * o próprio ícone e o número aparece num selo quando há mais de um marcado.
   * Numa barra com quatro filtros, é isso que os põe todos na mesma linha.
   */
  compacto?: boolean;
  icone?: React.ComponentType<{ className?: string }>;
  /**
   * Largura do MENU, quando ela não pode ser a do botão. Nomes longos e
   * parecidos ("Congresso de Ge…" oito vezes) viram a mesma linha cortada, e
   * aí não dá para escolher. O `cn` resolve o conflito: a largura passada aqui
   * vence a do gatilho.
   */
  classeMenu?: string;
  /**
   * Deixa o nome da opção QUEBRAR em várias linhas em vez de cortar.
   *
   * Serve para listas em que a parte que diferencia está no fim: as ofertas do
   * Guru começam todas com o mesmo produto ("A Escalada - Treinamento de…") e,
   * cortadas, viravam nove linhas idênticas — o que distingue é o "[LOTE 1]",
   * o "GOLD", o "2 INSC" lá no final.
   */
  envolverTexto?: boolean;
  /**
   * O nome da primeira opção do menu, a que limpa o filtro. Sem ele, vale o
   * `rotuloTodos`, que também é o do botão: numa lista "Origem, Guru, Kirvano"
   * o "Origem" parecia título, e não a opção de ver tudo (16/09/2026).
   */
  rotuloOpcaoTodos?: string;
  /**
   * Marcar TODAS as opções passa a valer como "todos" (23/09/2026, pedido do
   * dono olhando a aba Equipe: "atv e intv = todos"). Sem isto o botão dizia
   * "Ativo, Inativo", a opção "Ativos e inativos" ficava apagada e a lista
   * mostrava exatamente as mesmas linhas: o filtro parecia ligado sem estar.
   *
   * É PEDIDO, nunca automático, porque na maioria dos filtros do app as duas
   * coisas NÃO são iguais. Só vale quando todo registro casa com alguma opção:
   *   equipe, situação  ativo ou inativo, não há terceiro estado  → vale;
   *   equipe, funções   quem está sem função nenhuma não casa com opção
   *                     alguma e sumiria da tela                  → não vale;
   *   campanhas, categoria  evento sem categoria idem             → não vale.
   * A regra é essa: se existe registro que nenhuma opção alcança, marcar todas
   * ESCONDE esse registro e não marcar nada o MOSTRA.
   */
  tudoEhTodos?: boolean;
  /** Desliga o botão (ex.: enquanto uma gravação está em andamento). */
  disabled?: boolean;
  /**
   * Só na escolha única: clicar de novo na opção JÁ marcada não limpa a
   * escolha; só a primeira opção ("todos") limpa. Sem isto o segundo clique
   * desmarcava e mandava lista vazia, igual à opção "todos".
   */
  manterEscolha?: boolean;
  /**
   * Esconde a primeira opção ("todos"). Para o campo que sempre tem uma
   * escolha (a situação de um pedido): ali "todos" não existe e a opção
   * extra só confundiria.
   */
  semOpcaoTodos?: boolean;
  /** O id do botão, para um `<label htmlFor>` de fora achar o controle. */
  id?: string;
  /** O nome acessível do botão, quando o texto dele sozinho não diz do que se trata. */
  ariaLabel?: string;
  /** Marca o botão como inválido e o liga à mensagem de erro (os campos de formulário). */
  ariaInvalid?: boolean;
  ariaDescribedBy?: string;
}) {
  // Busca dentro do menu (sem acento). Zera ao fechar: reabrir com um filtro
  // de texto invisível esconderia opções sem explicação.
  const [buscaTexto, setBuscaTexto] = React.useState('');
  const visiveis = buscaTexto.trim() ? opcoes.filter((o) => combina(o.label, buscaTexto)) : opcoes;

  const escolhidas = opcoes.filter((o) => valores.includes(o.value));
  /**
   * Tudo marcado se apresenta como "todos" — só com `tudoEhTodos` ligado.
   * Com UMA opção só nunca vale: marcá-la viraria "todos" no mesmo clique, e o
   * filtro ficaria impossível de aplicar.
   */
  const todasMarcadas = tudoEhTodos && opcoes.length > 1 && escolhidas.length === opcoes.length;
  /** O que o botão mostra — tudo marcado se apresenta como "todos". */
  const selecionadas = todasMarcadas ? [] : escolhidas;
  // Uma só opção marcada e com cor: a cor vira uma faixa na borda do botão,
  // como acontecia com o filtro de categoria.
  const corAtiva = selecionadas.length === 1 ? selecionadas[0].color : undefined;
  /** Há filtro aplicado — lista vazia significa "mostra tudo". */
  const ligado = selecionadas.length > 0;

  const alternar = (value: string, marcado: boolean) => {
    if (!multi) {
      if (!marcado && manterEscolha) return;
      return onChange(marcado ? [value] : []);
    }
    // Parte do estado que a tela MOSTRA: com tudo marcado os itens aparecem
    // apagados, e o clique seguinte tem de escolher só aquele.
    const atuais = todasMarcadas ? [] : valores;
    const proximo = marcado ? [...atuais, value] : atuais.filter((v) => v !== value);
    // Marcou a última que faltava: guarda como lista vazia, que dá o mesmo
    // resultado e é o estado que o resto do app já entende por "todos".
    const cobreTudo = tudoEhTodos && opcoes.length > 1
      && opcoes.every((o) => proximo.includes(o.value));
    onChange(cobreTudo ? [] : proximo);
  };

  return (
    <DropdownMenu onOpenChange={(aberto) => { if (!aberto) setBuscaTexto(''); }}>
      <DropdownMenuTrigger asChild>
        <button
          id={id}
          aria-label={ariaLabel}
          aria-invalid={ariaInvalid ? true : undefined}
          aria-describedby={ariaDescribedBy}
          type="button"
          disabled={disabled}
          title={title ?? (selecionadas.length ? selecionadas.map((o) => o.label).join(', ') : rotuloTodos)}
          className={cn(
            // h-10: mesma altura do campo de busca e dos seletores. A barra do
            // cabeçalho fica desalinhada quando cada controle tem a sua.
            'glass-input flex h-10 min-w-0 disabled:cursor-not-allowed disabled:opacity-60 items-center gap-2 rounded-lg transition-colors',
            'text-sm font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30',
            compacto
              ? 'shrink-0 justify-center px-2.5 sm:justify-between sm:px-3'
              : 'justify-between px-4',
            // Filtro LIGADO acende a borda. Com o rótulo escondido no celular,
            // era possível sair da tela sem perceber que a lista estava
            // filtrada e achar que "sumiram registros".
            ligado && 'bg-primary/[0.04] ring-1 ring-primary/20',
            // Sem cor própria, a borda vai de âmbar pela classe. O `!` é
            // necessário porque `.glass-input` vive na camada de utilities do
            // projeto, declarada depois das do Tailwind — sem ele a borda
            // cinza dela ganharia. Com cor própria a borda vem do `style`
            // abaixo, e aí a classe NÃO pode entrar: `!important` venceria o
            // inline e toda categoria ficaria âmbar.
            ligado && !corAtiva && '!border-primary/70',
            className,
          )}
          style={
            corAtiva
              ? compacto
                ? { borderColor: corAtiva }
                : { borderLeft: `4px solid ${corAtiva}` }
              : undefined
          }
        >
          {compacto && (
            // Uma cor marcada vira o próprio ícone; várias viram um selo com o
            // número. Sem nada marcado, o ícone neutro de filtro.
            corAtiva ? (
              <span className="h-4 w-4 shrink-0 rounded-full" style={{ backgroundColor: corAtiva }} />
            ) : selecionadas.length > 1 ? (
              <span className="flex h-4 min-w-4 shrink-0 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground">
                {selecionadas.length}
              </span>
            ) : (
              <Icone className={cn('h-4 w-4 shrink-0', selecionadas.length ? 'text-primary' : 'text-muted-foreground')} />
            )
          )}
          <span className={cn('truncate', compacto && 'hidden sm:inline')}>
            {selecionadas.length ? (
              selecionadas.map((o) => o.label).join(', ')
            ) : rotuloTodosCurto ? (
              <>
                <span className="sm:hidden">{rotuloTodosCurto}</span>
                <span className="hidden sm:inline">{rotuloTodos}</span>
              </>
            ) : (
              rotuloTodos
            )}
          </span>
          {/* No compacto o celular mostra só o ícone (pedido da dona, 14/10/2026):
              a seta ocupava metade do botão e o ícone já diz que é um filtro. */}
          <ChevronDown className={cn('h-4 w-4 shrink-0 text-muted-foreground', compacto && 'hidden sm:block')} />
        </button>
      </DropdownMenuTrigger>
      {/* A altura teto agora é do próprio DropdownMenuContent: ela acompanha o
          espaço que sobra na tela (e encolhe quando o teclado do celular abre),
          em vez de um 60vh fixo que ignorava o teclado. */}
      <DropdownMenuContent
        align="start"
        className={cn('w-[var(--radix-dropdown-menu-trigger-width)] min-w-[190px]', classeMenu)}
      >
        {/* Busca no topo, como nos outros dropdowns do app. O stopPropagation
            impede o menu de "pular" para a opção da letra digitada. */}
        <div className="flex items-center gap-2 border-b border-border/70 px-2 pb-1.5 pt-0.5">
          <Search className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          <input
            value={buscaTexto}
            onChange={(e) => setBuscaTexto(e.target.value)}
            onKeyDown={(e) => e.stopPropagation()}
            placeholder="Buscar…"
            className="h-7 w-full bg-transparent text-[13px] text-foreground placeholder:text-muted-foreground focus:outline-none"
          />
        </div>
        {!semOpcaoTodos && (
          <DropdownMenuCheckboxItem
            checked={valores.length === 0 || todasMarcadas}
            onSelect={(e) => multi && e.preventDefault()}
            onCheckedChange={() => onChange([])}
          >
            {rotuloOpcaoTodos ?? rotuloTodos}
          </DropdownMenuCheckboxItem>
        )}
        {visiveis.length === 0 && (
          <p className="px-3 py-4 text-center text-[12.5px] text-muted-foreground">Nada encontrado.</p>
        )}
        {visiveis.map((o, i) => (
          <React.Fragment key={o.value}>
            {o.grupo && o.grupo !== visiveis[i - 1]?.grupo && (
              <DropdownMenuLabel className="px-2 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                {o.grupo}
              </DropdownMenuLabel>
            )}
            <DropdownMenuCheckboxItem
              disabled={o.disabled}
              // Tudo marcado é "todos": os itens apagam junto com o filtro, e o
              // próximo clique marca só aquele.
              checked={!todasMarcadas && valores.includes(o.value)}
              onSelect={(e) => multi && e.preventDefault()}
              onCheckedChange={(marcado) => alternar(o.value, marcado)}
              className={cn(envolverTexto && 'items-start')}
            >
              <span className={cn('flex min-w-0 gap-2', envolverTexto ? 'items-start' : 'items-center')}>
                {o.color && (
                  <span className={cn(
                    'h-2.5 w-2.5 shrink-0 rounded-full',
                    envolverTexto && 'mt-1',
                  )} style={{ backgroundColor: o.color }} />
                )}
                <span className={cn(envolverTexto ? 'whitespace-normal break-words leading-snug' : 'truncate')}>
                  {o.label}
                </span>
              </span>
            </DropdownMenuCheckboxItem>
          </React.Fragment>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
