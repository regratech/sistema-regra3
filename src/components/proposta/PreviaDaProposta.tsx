// A prévia da proposta, uma página por vez (16/10/2026), trazida do gerador de
// cardápios (src/features/proposta/previa.tsx): os números das páginas, a lupa
// e o "Expandir", que abre a página no maior tamanho que cabe na janela.
// Clicar num texto ou foto da página leva ao campo dele no editor.
import { useEffect, useState, type MouseEvent } from 'react';
import { ChevronLeft, ChevronRight, Maximize2, ZoomIn, ZoomOut } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import {
  EscalaDaFolha, FolhaDaPagina, useLargura, type DadosProposta, type ModeloDeProposta, type PaginaDaProposta,
} from '@/proposta/nucleo';

export interface PaginasDaPrevia {
  paginas: readonly PaginaDaProposta[];
  /** Posição da página mostrada. */
  atual: number;
  irPara: (posicao: number) => void;
}

/** Setas e números das páginas. */
export function BarraDePaginas({ paginas, atual, irPara }: PaginasDaPrevia) {
  return (
    <nav aria-label="Páginas da proposta" className="flex flex-wrap items-center justify-center gap-1">
      <Button variant="outline" size="icon" className="h-7 w-7" aria-label="Página anterior" disabled={atual === 0} onClick={() => irPara(atual - 1)}>
        <ChevronLeft className="h-4 w-4" aria-hidden />
      </Button>
      {paginas.map((p, posicao) => (
        <Button
          key={p.chave}
          variant={posicao === atual ? 'default' : 'outline'}
          size="sm"
          className="h-7 min-w-[1.75rem] px-1.5 text-[12px]"
          aria-label={`Página ${posicao + 1}: ${p.titulo}`}
          aria-current={posicao === atual ? 'page' : undefined}
          title={p.titulo}
          onClick={() => irPara(posicao)}
        >
          {posicao + 1}
        </Button>
      ))}
      <Button variant="outline" size="icon" className="h-7 w-7" aria-label="Próxima página" disabled={atual === paginas.length - 1} onClick={() => irPara(atual + 1)}>
        <ChevronRight className="h-4 w-4" aria-hidden />
      </Button>
    </nav>
  );
}

/** Altura da janela, para a página caber inteira. */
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
/** O que fica em volta da prévia no computador (topo do app, passos, barra de páginas), em px. */
const EM_VOLTA_DA_PREVIA = 260;
const telaLarga = () => window.matchMedia?.('(min-width: 1024px)').matches ?? false;

/** A página em tela cheia, com as setas e as teclas ← e →. */
function PreviaExpandida(props: { aoFechar: () => void; modelo: ModeloDeProposta; dados: DadosProposta } & PaginasDaPrevia) {
  const { aoFechar, modelo, dados, paginas, atual, irPara } = props;
  const [referencia, largura] = useLargura<HTMLDivElement>();
  const altura = useAlturaDaJanela();
  const { largura: mmL, altura: mmA } = modelo.manifesto.formato;
  const larguraDaPagina = Math.max(0, Math.min(largura - 100, (altura - 140) * (mmL / mmA)));
  const pagina = paginas[atual];
  return (
    <Dialog open onOpenChange={(fica) => !fica && aoFechar()}>
      <DialogContent
        aria-describedby={undefined}
        className="left-0 top-0 flex h-[100dvh] w-screen max-w-none translate-x-0 translate-y-0 flex-col gap-2 rounded-none border-0 bg-muted p-3 sm:p-4"
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft' && atual > 0) irPara(atual - 1);
          if (e.key === 'ArrowRight' && atual < paginas.length - 1) irPara(atual + 1);
        }}
      >
        <div className="flex flex-wrap items-center gap-3 pr-8">
          <DialogTitle className="text-[13px] font-medium">Página {atual + 1} de {paginas.length} · {pagina.titulo}</DialogTitle>
        </div>
        <div ref={referencia} className="flex min-h-0 flex-1 items-center justify-center gap-2">
          <Button variant="ghost" size="icon" className="h-10 w-10 shrink-0 rounded-full" aria-label="Página anterior" disabled={atual === 0} onClick={() => irPara(atual - 1)}>
            <ChevronLeft className="h-6 w-6" aria-hidden />
          </Button>
          <div className="max-h-full min-w-0 overflow-auto">
            <div className="overflow-hidden shadow-lg">
              <EscalaDaFolha manifesto={modelo.manifesto} largura={larguraDaPagina}>
                <FolhaDaPagina modelo={modelo} dados={dados} pagina={pagina} />
              </EscalaDaFolha>
            </div>
          </div>
          <Button variant="ghost" size="icon" className="h-10 w-10 shrink-0 rounded-full" aria-label="Próxima página" disabled={atual === paginas.length - 1} onClick={() => irPara(atual + 1)}>
            <ChevronRight className="h-6 w-6" aria-hidden />
          </Button>
        </div>
        <BarraDePaginas paginas={paginas} atual={atual} irPara={irPara} />
      </DialogContent>
    </Dialog>
  );
}

/**
 * A prévia: no computador a página aparece inteira, sem rolagem; a lupa
 * aumenta e diminui, e só com a página aumentada dá para rolar por ela.
 */
export function PreviaDaProposta({ modelo, dados, paginas, atual, irPara, aoClicarNoCampo }: {
  modelo: ModeloDeProposta;
  dados: DadosProposta;
  /** Clicou num texto ou foto da página: o nome do campo (`data-campo`). */
  aoClicarNoCampo?: (campo: string) => void;
} & PaginasDaPrevia) {
  const [referencia, largura] = useLargura<HTMLDivElement>();
  const [expandida, setExpandida] = useState(false);
  const [lupa, setLupa] = useState(1);
  const alturaDaJanela = useAlturaDaJanela();
  const pagina = paginas[Math.min(atual, paginas.length - 1)];
  if (!pagina) return null;
  const { largura: mmL, altura: mmA } = modelo.manifesto.formato;
  const alturaDaVista = telaLarga() ? Math.max(160, alturaDaJanela - EM_VOLTA_DA_PREVIA) : null;
  const inteira = alturaDaVista === null ? largura : Math.min(largura, alturaDaVista * (mmL / mmA));
  const posicaoDaLupa = LUPA.indexOf(lupa as (typeof LUPA)[number]);
  const clicar = (e: MouseEvent<HTMLElement>) => {
    const alvo = (e.target as Element).closest<HTMLElement>('[data-campo]');
    if (alvo?.dataset.campo) aoClicarNoCampo?.(alvo.dataset.campo);
  };
  return (
    <div className="flex flex-col gap-2">
      <BarraDePaginas paginas={paginas} atual={atual} irPara={irPara} />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[12px] text-muted-foreground" aria-live="polite">Página {atual + 1} de {paginas.length} · {pagina.titulo}</p>
        <div className="flex items-center gap-1.5">
          <div role="group" aria-label="Lupa" className="flex items-center rounded border border-input bg-card">
            <Button variant="ghost" size="icon" className="h-7 w-7" aria-label="Diminuir a página" title="Diminuir"
              disabled={posicaoDaLupa <= 0} onClick={() => setLupa(LUPA[posicaoDaLupa - 1])}>
              <ZoomOut className="h-3.5 w-3.5" aria-hidden />
            </Button>
            <button type="button" className="h-7 min-w-[3rem] px-1 text-[11.5px] font-medium tabular-nums text-muted-foreground hover:text-foreground"
              title="Voltar à página inteira" onClick={() => setLupa(1)}>
              {Math.round(lupa * 100)}%
            </button>
            <Button variant="ghost" size="icon" className="h-7 w-7" aria-label="Aumentar a página" title="Aumentar"
              disabled={posicaoDaLupa === LUPA.length - 1} onClick={() => setLupa(LUPA[posicaoDaLupa + 1])}>
              <ZoomIn className="h-3.5 w-3.5" aria-hidden />
            </Button>
          </div>
          <Button variant="outline" size="sm" className="h-7 text-[12px]" onClick={() => setExpandida(true)}>
            <Maximize2 className="h-3.5 w-3.5" aria-hidden /> Expandir
          </Button>
        </div>
      </div>
      {expandida && <PreviaExpandida aoFechar={() => setExpandida(false)} modelo={modelo} dados={dados} paginas={paginas} atual={atual} irPara={irPara} />}
      <div
        ref={referencia}
        role="region"
        aria-label="Prévia da proposta"
        onClick={clicar}
        className={cn('flex', lupa > 1 ? 'overflow-auto' : 'overflow-hidden', aoClicarNoCampo && '[&_[data-campo]]:cursor-pointer')}
        style={alturaDaVista === null || lupa <= 1 ? undefined : { height: alturaDaVista }}
      >
        <div className="mx-auto shrink-0 self-start overflow-hidden rounded-sm shadow ring-1 ring-border/70">
          <EscalaDaFolha manifesto={modelo.manifesto} largura={inteira * lupa}>
            <FolhaDaPagina modelo={modelo} dados={dados} pagina={pagina} />
          </EscalaDaFolha>
        </div>
      </div>
    </div>
  );
}
