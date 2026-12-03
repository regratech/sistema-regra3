import { Check, type LucideIcon } from 'lucide-react';
import { useId, type ReactNode, type SyntheticEvent } from 'react';
import InfoDica from '@/components/InfoDica';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { CARTAO } from '../pedido/estilos';
import { ancoraDaSecao, usePodeGravar } from './secao-regras';

// As peças das partes das Configurações da loja: as mesmas de adm/secao-de-configuracao.tsx da origem. As abas da página
// (AbasDasSecoes) estão em telas/produtos/abas-das-secoes.tsx.

const CONTROLES = 'button, input, select, textarea, label';

/**
 * O `disabled` do fieldset não basta para o que não é o clique num controle: o navegador ainda manda o `pointerdown` ao
 * botão travado (é nele que os menus do Radix abrem). Só o que está dentro do cartão: os links e as janelas (fora dele na
 * página) continuam.
 */
function barrarControle(e: SyntheticEvent) {
  const alvo = e.target as Element;
  if (e.currentTarget.contains(alvo) && alvo.closest(CONTROLES)) e.stopPropagation();
}
/** Um arquivo solto num quadro de enviar: não entra, e o navegador não sai da página para abri-lo. */
function barrarArquivo(e: SyntheticEvent) {
  e.preventDefault();
  e.stopPropagation();
}

/**
 * Uma parte da página de Configurações: o mesmo cartão para todas, com o ícone, o título e, embaixo, o conteúdo.
 * `children` recebe o id do título, para o formulário de dentro ter o mesmo nome da parte. A parte tem o id
 * `ancoraDaSecao(titulo)`.
 *
 * Para quem não grava (a leitura e o papel ainda carregando) o conteúdo fica travado num `<fieldset disabled>` e a
 * `RodapeDaSecao` não aparece; os links continuam. O fieldset está sempre lá: quando o papel chega nada é montado de novo.
 * `livre`: sem trava nenhuma (a "Sua vitrine", que só abre e copia). As janelas abrem fora do cartão e não são travadas:
 * o botão que abre uma de gravar some com `usePodeGravar`.
 */
export function SecaoDeConfiguracao({
  titulo,
  icone: Icone,
  livre = false,
  children,
}: {
  titulo: string;
  icone: LucideIcon;
  livre?: boolean;
  children: (idDoTitulo: string) => ReactNode;
}) {
  const id = useId();
  const travada = !usePodeGravar();
  return (
    <section id={ancoraDaSecao(titulo)} aria-labelledby={id} className={cn(CARTAO, 'min-w-0 scroll-mt-20 overflow-hidden')}>
      {/* o título no meio da altura do ícone; o longo quebra a linha sem sair do cartão (10/11/2026) */}
      <div data-cabecalho-da-secao className="flex min-h-[4.25rem] items-center gap-3 border-b border-border/70 px-4 py-3.5 sm:px-5">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-md bg-accent text-accent-foreground">
          <Icone className="h-[18px] w-[18px]" aria-hidden />
        </span>
        <h2 id={id} className="min-w-0 break-words text-lg font-semibold leading-snug">
          {titulo}
        </h2>
      </div>
      {livre ? (
        children(id)
      ) : (
        <fieldset
          disabled={travada}
          // travado, o leitor de tela anuncia o grupo com o nome da parte; solto, o fieldset não é grupo nenhum
          {...(travada ? { 'aria-labelledby': id } : { role: 'none' })}
          // travado, mas para ler: o apagado de sempre dos campos desabilitados ficaria fraco demais
          className={cn('min-w-0', travada && '[&_:disabled]:opacity-80')}
          {...(travada && { onPointerDownCapture: barrarControle, onClickCapture: barrarControle, onDropCapture: barrarArquivo })}
        >
          {children(id)}
        </fieldset>
      )}
    </section>
  );
}

/**
 * Um grupo dentro de uma parte (10/11/2026, a Identidade visual): o título pequeno, a explicação e o conteúdo. Os grupos
 * seguidos ficam separados por um fio, com o mesmo espaço em todos. A explicação é o "i" do Regra+; para quem não grava,
 * o "i" estaria travado com o resto e a frase aparece embaixo do título.
 */
export function GrupoDaSecao({ titulo, descricao, className, children }: { titulo: string; descricao?: string; className?: string; children: ReactNode }) {
  const pode = usePodeGravar();
  return (
    <div data-grupo-da-secao className={cn('grid min-w-0 grid-cols-1 content-start gap-3 border-t border-border/70 pt-5 first:border-t-0 first:pt-0', className)}>
      <div className="grid gap-0.5">
        <div className="flex items-center gap-1.5">
          <h3 className="text-[15px] font-semibold leading-snug">{titulo}</h3>
          {descricao && pode && <InfoDica rotulo={`Sobre: ${titulo}`}>{descricao}</InfoDica>}
        </div>
        {descricao && !pode && <p className="text-[13px] text-muted-foreground">{descricao}</p>}
      </div>
      {children}
    </div>
  );
}

/** O miolo de uma parte: os campos, com o mesmo espaçamento em todas. Duas colunas: `className="sm:grid-cols-2"`. */
export function CorpoDaSecao({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn('grid min-w-0 grid-cols-1 gap-4 px-4 py-5 sm:px-5', className)}>{children}</div>;
}

/** O rodapé de uma parte: o Salvar dela e, ao lado, o aviso de que salvou. Só para quem grava. */
export function RodapeDaSecao({
  rotulo,
  salvo,
  textoSalvo = 'Salvo',
  desabilitado,
  aoClicar,
}: {
  rotulo: string;
  salvo: boolean;
  textoSalvo?: string;
  desabilitado?: boolean;
  /** Sem `aoClicar`, o botão envia o formulário em que está. */
  aoClicar?(): void;
}) {
  if (!usePodeGravar()) return null;
  return (
    <div className="flex flex-wrap items-center gap-3 border-t border-border/70 bg-muted/30 px-4 py-3 sm:px-5">
      <Button type={aoClicar ? 'button' : 'submit'} disabled={desabilitado} onClick={aoClicar}>
        {rotulo}
      </Button>
      {salvo && (
        <span role="status" className="inline-flex items-center gap-1.5 text-sm text-foreground">
          <Check className="h-4 w-4 text-success" aria-hidden />
          {textoSalvo}
        </span>
      )}
    </div>
  );
}
