import { ChevronLeft, ChevronRight, Maximize2, ZoomIn, ZoomOut } from 'lucide-react';
import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import type { DadosProposta } from '@/cardapios/nucleo/proposta/dados';
import { EscalaDaFolha, FolhaDaPagina, useLargura } from '@/cardapios/modelos/comum/previa';
import type { ModeloDeProposta, PaginaDaProposta } from '@/cardapios/modelos/tipos';
import { cn } from '@/lib/utils';
import { irParaCampo } from './proposta';
import './proposta.css';

export interface PaginasDaPrevia {
  paginas: readonly PaginaDaProposta[];
  /** Posição da página mostrada. */
  atual: number;
  irPara: (posicao: number) => void;
}

/** Setas e botões de página ("Página anterior", "1", "2"…, "Próxima página"). */
export function BarraDePaginas({ paginas, atual, irPara }: PaginasDaPrevia) {
  return (
    <nav aria-label="Páginas da proposta" className="flex flex-wrap items-center justify-center gap-1">
      <Button variant="outline" size="icon" className="h-8 w-8" aria-label="Página anterior" disabled={atual === 0} onClick={() => irPara(atual - 1)}>
        <ChevronLeft className="h-4 w-4" aria-hidden />
      </Button>
      {paginas.map((umaPagina, posicao) => (
        <Button
          key={umaPagina.chave}
          variant={posicao === atual ? 'default' : 'outline'}
          size="sm"
          className="h-8 min-w-[2rem] px-2"
          aria-label={`Página ${posicao + 1}: ${umaPagina.titulo}`}
          aria-current={posicao === atual ? 'page' : undefined}
          title={umaPagina.titulo}
          onClick={() => irPara(posicao)}
        >
          {posicao + 1}
        </Button>
      ))}
      <Button variant="outline" size="icon" className="h-8 w-8" aria-label="Próxima página" disabled={atual === paginas.length - 1} onClick={() => irPara(atual + 1)}>
        <ChevronRight className="h-4 w-4" aria-hidden />
      </Button>
    </nav>
  );
}

/** A seta ao lado do documento, na prévia expandida. */
function SetaDaPagina(props: { rotulo: string; desabilitada: boolean; aoClicar: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={props.rotulo}
      title={props.rotulo}
      disabled={props.desabilitada}
      onClick={props.aoClicar}
      className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-white/80 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70 disabled:pointer-events-none disabled:opacity-25"
    >
      {props.children}
    </button>
  );
}

/** Clicar num texto ou foto de uma página leva ao campo dele no editor. */
export function clicarNaPagina(evento: MouseEvent<HTMLElement>): boolean {
  const alvo = (evento.target as Element).closest<HTMLElement>('[data-campo]');
  return alvo?.dataset.campo ? irParaCampo(alvo.dataset.campo) : false;
}

/** Quantos px o ponteiro anda antes de o clique virar arraste. */
const FOLGA_DO_ARRASTE = 4;

/**
 * Segurar e arrastar a página (pedido de 29/09/2026), como no Canva: com a página maior do que a vista, arrastar rola
 * a vista. As barras de rolagem e a lupa continuam. O clique sem arraste continua levando ao campo.
 */
function useArrastarParaRolar(aoClicar: (evento: MouseEvent<HTMLElement>) => void) {
  const arraste = useRef<{ x: number; y: number; esquerda: number; topo: number; moveu: boolean } | null>(null);
  /** O clique que o navegador manda ao soltar depois de um arraste não vale como clique. */
  const arrastou = useRef(false);
  const [arrastando, setArrastando] = useState(false);
  const soltar = (evento: PointerEvent<HTMLElement>) => {
    if (arraste.current?.moveu) {
      arrastou.current = true;
      evento.currentTarget.releasePointerCapture?.(evento.pointerId);
    }
    arraste.current = null;
    setArrastando(false);
  };
  return {
    arrastando,
    ligar: {
      onPointerDown: (evento: PointerEvent<HTMLElement>) => {
        const vista = evento.currentTarget;
        arrastou.current = false;
        if (evento.button !== 0 || (vista.scrollWidth <= vista.clientWidth && vista.scrollHeight <= vista.clientHeight)) return;
        arraste.current = { x: evento.clientX, y: evento.clientY, esquerda: vista.scrollLeft, topo: vista.scrollTop, moveu: false };
      },
      onPointerMove: (evento: PointerEvent<HTMLElement>) => {
        const atual = arraste.current;
        if (!atual) return;
        const dx = evento.clientX - atual.x;
        const dy = evento.clientY - atual.y;
        if (!atual.moveu) {
          if (Math.hypot(dx, dy) < FOLGA_DO_ARRASTE) return;
          atual.moveu = true;
          setArrastando(true);
          evento.currentTarget.setPointerCapture?.(evento.pointerId);
        }
        evento.currentTarget.scrollLeft = atual.esquerda - dx;
        evento.currentTarget.scrollTop = atual.topo - dy;
      },
      onPointerUp: soltar,
      onPointerCancel: soltar,
      onDragStart: (evento: { preventDefault: () => void }) => evento.preventDefault(),
      onClick: (evento: MouseEvent<HTMLElement>) => {
        if (arrastou.current) {
          arrastou.current = false;
          return;
        }
        aoClicar(evento);
      },
    },
  };
}

/** Altura da janela do navegador, para a prévia expandida caber inteira. */
function useAlturaDaJanela(): number {
  const [altura, setAltura] = useState(() => window.innerHeight);
  useEffect(() => {
    const ler = () => setAltura(window.innerHeight);
    window.addEventListener('resize', ler);
    return () => window.removeEventListener('resize', ler);
  }, []);
  return altura;
}

/** Tamanhos da lupa: 100% é a página inteira à vista. */
const LUPA = [0.5, 0.75, 1, 1.25, 1.5, 2, 3] as const;

/**
 * O que fica em volta da página da prévia no computador, em px: o topo do app, a trilha presa, a barra de páginas, as
 * margens do painel. O resto da altura da janela é da página.
 */
const EM_VOLTA_DA_PREVIA = 250;

/** Computador (duas colunas, com a prévia presa ao lado)? */
const telaLarga = () => window.matchMedia?.('(min-width: 1024px)').matches ?? false;

/** Espaço das barras da janela expandida (cabeçalho e margens), em px. */
const BARRAS_DA_JANELA = 140;

/** Largura das duas setas da janela expandida, com o espaço entre elas e o documento, em px. */
const ESPACO_DAS_SETAS = 130;

/**
 * A prévia em tela cheia: a página no maior tamanho que cabe, uma seta de cada lado do documento, os números das
 * páginas embaixo, as teclas ← e → e Esc para fechar. Clicar num texto ou foto fecha a janela e leva ao campo (o foco fica no campo, não volta ao botão).
 */
function PreviaExpandida(props: { aberta: boolean; aoFechar: () => void; modelo: ModeloDeProposta; dados: DadosProposta } & PaginasDaPrevia) {
  const { aberta, aoFechar, modelo, dados, paginas, atual, irPara } = props;
  const [referencia, largura] = useLargura<HTMLDivElement>();
  const alturaDaJanela = useAlturaDaJanela();
  /** Campo clicado na janela: o editor vai até ele depois que a janela fecha (com ela aberta, o foco fica preso nela). */
  const campoClicado = useRef<string | null>(null);
  const { largura: mmLargura, altura: mmAltura } = modelo.manifesto.formato;
  // A largura que sobra entre as duas setas, que ficam encostadas no documento
  const larguraDaPagina = Math.max(0, Math.min(largura - ESPACO_DAS_SETAS, (alturaDaJanela - BARRAS_DA_JANELA) * (mmLargura / mmAltura)));
  const pagina = paginas[atual];
  const teclas = (evento: KeyboardEvent<HTMLDivElement>) => {
    if (evento.key === 'ArrowLeft' && atual > 0) irPara(atual - 1);
    if (evento.key === 'ArrowRight' && atual < paginas.length - 1) irPara(atual + 1);
  };
  const clicar = (evento: MouseEvent<HTMLElement>) => {
    const alvo = (evento.target as Element).closest<HTMLElement>('[data-campo]');
    if (!alvo?.dataset.campo) return;
    campoClicado.current = alvo.dataset.campo;
    aoFechar();
  };
  const arrastar = useArrastarParaRolar(clicar);
  return (
    <Dialog open={aberta} onOpenChange={(fica) => !fica && aoFechar()}>
      <DialogContent
        aria-describedby={undefined}
        className="left-0 top-0 flex h-[100dvh] w-screen max-w-none translate-x-0 translate-y-0 flex-col gap-3 rounded-none border-0 bg-neutral-900 p-3 text-white sm:p-4"
        onKeyDown={teclas}
        onCloseAutoFocus={(evento) => {
          if (campoClicado.current === null) return;
          evento.preventDefault();
          irParaCampo(campoClicado.current);
          campoClicado.current = null;
        }}
      >
        <div className="flex flex-wrap items-center gap-3 pr-8">
          <DialogTitle className="text-sm font-medium text-white">
            Página {atual + 1} de {paginas.length} · {pagina.titulo}
          </DialogTitle>
          <Button variant="outline" size="sm" className="ml-auto text-foreground" aria-label="Fechar a prévia expandida" onClick={aoFechar}>
            Fechar
          </Button>
        </div>
        {/* A seta de cada lado do documento; os números das páginas embaixo, no meio, só os números (pedido de 30/09/2026) */}
        <div ref={referencia} className="flex min-h-0 flex-1 items-center justify-center gap-2 sm:gap-4">
          <SetaDaPagina rotulo="Página anterior" desabilitada={atual === 0} aoClicar={() => irPara(atual - 1)}>
            <ChevronLeft className="h-6 w-6" aria-hidden />
          </SetaDaPagina>
          <div
            className={cn('previa-da-proposta flex max-h-full min-w-0 items-start overflow-auto', arrastar.arrastando && 'arrastando')}
            {...arrastar.ligar}
            role="region"
            aria-label="Prévia expandida"
          >
            <div className="overflow-hidden shadow-lg">
              <EscalaDaFolha manifesto={modelo.manifesto} largura={larguraDaPagina}>
                <FolhaDaPagina modelo={modelo} dados={dados} pagina={pagina} />
              </EscalaDaFolha>
            </div>
          </div>
          <SetaDaPagina rotulo="Próxima página" desabilitada={atual === paginas.length - 1} aoClicar={() => irPara(atual + 1)}>
            <ChevronRight className="h-6 w-6" aria-hidden />
          </SetaDaPagina>
        </div>
        <nav aria-label="Páginas da proposta" className="flex flex-wrap items-center justify-center gap-x-1 pb-1">
          {paginas.map((umaPagina, posicao) => (
            <button
              key={umaPagina.chave}
              type="button"
              aria-label={`Página ${posicao + 1}: ${umaPagina.titulo}`}
              aria-current={posicao === atual ? 'page' : undefined}
              title={umaPagina.titulo}
              onClick={() => irPara(posicao)}
              className={cn(
                'numeros min-w-[1.75rem] border-b-2 px-1.5 pb-0.5 pt-1 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70',
                posicao === atual ? 'border-white font-semibold text-white' : 'border-transparent text-white/55 hover:text-white',
              )}
            >
              {posicao + 1}
            </button>
          ))}
        </nav>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Prévia da proposta, uma página por vez (Página 1 de N); clicar num texto ou foto leva ao campo dele. A página
 * mostrada vem de fora (o passo 6 guarda a escolha). No computador a página aparece inteira, sem barra de rolagem; a
 * lupa aumenta e diminui (pedido de 28/09/2026), e só com a página aumentada dá para rolar por ela. "Expandir" abre a
 * página em tela cheia.
 */
export function PreviaDaProposta({ modelo, dados, paginas, atual, irPara }: { modelo: ModeloDeProposta; dados: DadosProposta } & PaginasDaPrevia) {
  const [referencia, largura] = useLargura<HTMLDivElement>();
  const [expandida, setExpandida] = useState(false);
  const [lupa, setLupa] = useState(1);
  const alturaDaJanela = useAlturaDaJanela();
  const pagina = paginas[atual];
  // No computador, a página inteira cabe na altura que sobra; no celular, ela ocupa a largura.
  const { largura: mmLargura, altura: mmAltura } = modelo.manifesto.formato;
  const alturaDaVista = telaLarga() ? Math.max(120, alturaDaJanela - EM_VOLTA_DA_PREVIA) : null;
  const inteira = alturaDaVista === null ? largura : Math.min(largura, alturaDaVista * (mmLargura / mmAltura));
  const larguraDaPagina = inteira * lupa;
  const posicaoDaLupa = LUPA.indexOf(lupa as (typeof LUPA)[number]);
  const arrastar = useArrastarParaRolar(clicarNaPagina);
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-col gap-2">
        <BarraDePaginas paginas={paginas} atual={atual} irPara={irPara} />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-fraca" aria-live="polite">
            Página {atual + 1} de {paginas.length} · {pagina.titulo}
          </p>
          <div className="flex flex-wrap items-center gap-1.5">
            <div role="group" aria-label="Lupa" className="flex items-center rounded-md border border-input bg-card">
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7"
                aria-label="Diminuir a página"
                title="Diminuir"
                disabled={posicaoDaLupa <= 0}
                onClick={() => setLupa(LUPA[posicaoDaLupa - 1])}
              >
                <ZoomOut className="h-3.5 w-3.5" aria-hidden />
              </Button>
              <button
                type="button"
                className="numeros h-7 min-w-[3.25rem] px-1 text-xs font-medium text-muted-foreground hover:text-foreground"
                aria-label={`Tamanho da página: ${Math.round(lupa * 100)}%. Voltar à página inteira`}
                title="Voltar à página inteira"
                onClick={() => setLupa(1)}
              >
                {Math.round(lupa * 100)}%
              </button>
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7"
                aria-label="Aumentar a página"
                title="Aumentar"
                disabled={posicaoDaLupa === LUPA.length - 1}
                onClick={() => setLupa(LUPA[posicaoDaLupa + 1])}
              >
                <ZoomIn className="h-3.5 w-3.5" aria-hidden />
              </Button>
            </div>
            <Button variant="outline" size="sm" className="h-7" onClick={() => setExpandida(true)}>
              <Maximize2 className="h-3.5 w-3.5" aria-hidden /> Expandir
            </Button>
          </div>
        </div>
      </div>
      {lupa > 1 && <p className="text-xs text-fraca">Segure e arraste a página para ver outra parte dela.</p>}
      {/* Só existe enquanto está aberta: a medida da largura precisa da janela montada. */}
      {expandida && <PreviaExpandida aberta aoFechar={() => setExpandida(false)} modelo={modelo} dados={dados} paginas={paginas} atual={atual} irPara={irPara} />}
      {/* A vista tem a largura da coluna; a página fica no meio dela. Só a página aumentada passa da vista: aí a vista tem a altura que sobra na janela, e rola. */}
      <div
        ref={referencia}
        className={cn('previa-da-proposta flex', lupa > 1 ? 'pode-arrastar overflow-auto' : 'overflow-hidden', arrastar.arrastando && 'arrastando')}
        style={alturaDaVista === null || lupa <= 1 ? undefined : { height: alturaDaVista }}
        {...arrastar.ligar}
        role="region"
        aria-label="Prévia da proposta"
        data-lupa={lupa}
      >
        <div className="mx-auto shrink-0 self-start overflow-hidden rounded-sm shadow-cartao ring-1 ring-border/70">
          <EscalaDaFolha manifesto={modelo.manifesto} largura={larguraDaPagina}>
            <FolhaDaPagina modelo={modelo} dados={dados} pagina={pagina} />
          </EscalaDaFolha>
        </div>
      </div>
    </div>
  );
}
