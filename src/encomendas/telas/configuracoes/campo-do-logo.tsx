import { Upload } from 'lucide-react';
import { useId, useLayoutEffect, useRef, useState, type ChangeEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Button, buttonVariants } from '@/components/ui/button';
import { ENDERECO_DAS_ENCOMENDAS } from '@/encomendas/dados/api';
import { CORES_FIXAS, erroDoLogo, hslParaHex, logoParaOFundo, TIPOS_DO_LOGO } from '@/encomendas/dominio/identidade-visual';
import { ORIENTACAO_DO_LOGO } from '@/encomendas/dominio/orientacao-do-envio';
import { medidasDoLogo } from '@/encomendas/lib/medidas-do-logo';
import { prepararLogo } from '@/encomendas/lib/preparar-logo';
import { cn } from '@/lib/utils';
import type { FundoDoLogo } from './identidade-regras';
import { usePodeGravar } from './secao-regras';

// O logo na tela (o que a Identidade visual usa de componentes/logo.tsx da origem) e o campo de enviar cada um.

/**
 * Sem logo próprio, fora da loja Regra 3: um quadro tracejado que leva à Identidade visual. Nas cores do lugar em que
 * está (`currentColor`): a prévia e o fundo escuro não são os do Regra+.
 */
export function QuadroImportarLogo() {
  return (
    <Link
      to="/encomendas/configuracoes?aba=identidade-visual"
      data-importar-logo
      className="inline-flex h-7 shrink-0 items-center rounded-md border border-dashed border-current px-2.5 text-[13px] font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-current"
    >
      Importar logo
    </Link>
  );
}

/**
 * Um logo que a loja enviou. Antes de o arquivo carregar, na altura pedida; carregado, no tamanho equilibrado pela área
 * (`medidasDoLogo`), para logos de formatos diferentes pesarem igual. Nunca esticado. Com `etiqueta` (o logo para fundo
 * claro no fundo escuro), fica sobre uma etiqueta clara, para um logo de letras escuras continuar legível.
 */
function ImagemDoLogoDaLoja({ src, etiqueta, altura }: { src: string; etiqueta: boolean; altura: number }) {
  const imagem = useRef<HTMLImageElement>(null);
  const [arquivo, setArquivo] = useState<{ src: string; largura: number; altura: number }>();
  const lerMedidas = (img: HTMLImageElement | null) => {
    if (img && img.naturalWidth > 0) setArquivo({ src, largura: img.naturalWidth, altura: img.naturalHeight });
  };
  // o arquivo já guardado pelo navegador pode carregar antes de a tela ouvir o "carregou"
  useLayoutEffect(() => {
    if (imagem.current?.complete) lerMedidas(imagem.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src]);
  const medidas = arquivo?.src === src ? medidasDoLogo(arquivo.largura, arquivo.altura, altura) : undefined;
  return (
    <img
      ref={imagem}
      onLoad={(e) => lerMedidas(e.currentTarget)}
      src={src}
      alt="Logo da loja"
      data-logo-do-buffet
      data-etiqueta-clara={etiqueta || undefined}
      style={medidas ? { height: medidas.altura, width: medidas.largura, maxHeight: '100%' } : { height: altura, width: 'auto', maxWidth: Math.round((altura * 2900) / 550) }}
      className={cn('block object-contain', etiqueta && 'rounded-sm bg-white px-1')}
    />
  );
}

/**
 * O logo certo para um fundo, com os arquivos da loja (endereços ou dataURL): no claro, o logo para fundo claro; no
 * escuro, o logo para fundo escuro ou, sem ele, o de fundo claro sobre a etiqueta clara; sem nenhum, `semLogo` ou, na loja
 * Regra 3 (sem `semLogo`), o logo do sistema, que é um arquivo público das Encomendas.
 */
export function LogoNoFundo({ claro, escuro, fundo, altura, semLogo }: { claro?: string; escuro?: string; fundo: FundoDoLogo; altura: number; semLogo?: ReactNode }) {
  const escolhido = logoParaOFundo(fundo, claro, escuro);
  if (escolhido) return <ImagemDoLogoDaLoja src={escolhido.src} etiqueta={escolhido.etiqueta} altura={altura} />;
  if (semLogo !== undefined) return <>{semLogo}</>;
  return (
    <img
      src={`${ENDERECO_DAS_ENCOMENDAS}/logo-regra3-${fundo === 'escuro' ? 'claro' : 'escuro'}.png`}
      alt="Regra 3"
      data-logo-do-sistema={fundo}
      style={{ height: altura, width: 'auto' }}
      className="block max-w-none"
    />
  );
}

/**
 * Um dos dois logos da loja (16/10/2026): o logo para fundo claro (Modo Claro) ou o logo para fundo escuro (Modo
 * Escuro), cada um com a sua prévia sobre a cor do fundo em que aparece, e os botões de enviar, trocar e remover (só para
 * quem grava). As regras do arquivo são as mesmas nos dois (JPG, PNG ou WEBP, até 500 KB).
 */
export function CampoDoLogo(props: {
  fundo: FundoDoLogo;
  titulo: string;
  dica: string;
  /** Os logos que valem na prévia (dataURL ou endereço): o deste campo e o do outro. */
  claro?: string;
  escuro?: string;
  /** Fora da loja Regra 3, sem logo próprio: o que a prévia mostra no lugar do logo do sistema. */
  semLogo?: ReactNode;
  aoEscolher(arquivo: string): void;
  aoRemover(): void;
}) {
  const { fundo, titulo, dica, claro, escuro, semLogo, aoEscolher, aoRemover } = props;
  const pode = usePodeGravar();
  const [erro, setErro] = useState('');
  const idDoArquivo = useId();
  const proprio = fundo === 'escuro' ? escuro : claro;
  const comImagem = !!logoParaOFundo(fundo, claro, escuro);

  async function escolherArquivo(e: ChangeEvent<HTMLInputElement>) {
    const arquivo = e.target.files?.[0];
    e.target.value = ''; // permite escolher o mesmo arquivo de novo
    if (!arquivo) return;
    // o tipo pelo arquivo escolhido; o tamanho pelo logo já aparado (10/11/2026: sem as margens vazias, até 1200 px)
    const recusaDoTipo = erroDoLogo(arquivo.type, 0);
    if (recusaDoTipo) return setErro(recusaDoTipo);
    try {
      const pronto = await prepararLogo(arquivo);
      const recusa = erroDoLogo(pronto.tipo, pronto.tamanho);
      if (recusa) return setErro(recusa);
      aoEscolher(pronto.conteudo);
      setErro('');
    } catch {
      setErro('Não foi possível ler o arquivo.');
    }
  }

  return (
    <div role="group" aria-label={titulo} data-campo-do-logo={fundo} className="grid min-w-0 grid-cols-1 content-start gap-2.5 rounded-lg border border-border/80 p-3">
      <p className="text-sm font-semibold">{titulo}</p>
      {/* a cor do fundo em que este logo aparece */}
      <span
        data-previa-do-logo={fundo}
        className="flex h-20 w-full min-w-0 items-center justify-center overflow-hidden rounded-md border border-border/80 px-3"
        style={{ background: hslParaHex(CORES_FIXAS[fundo].folha), color: hslParaHex(CORES_FIXAS[fundo].tinta) }}
      >
        <LogoNoFundo fundo={fundo} claro={claro} escuro={escuro} altura={comImagem ? 32 : 22} semLogo={semLogo} />
      </span>
      {pode && (
        <div className="flex flex-wrap items-center gap-2">
          <input id={idDoArquivo} type="file" accept={TIPOS_DO_LOGO.join(',')} className="peer sr-only" onChange={(e) => void escolherArquivo(e)} />
          <label
            htmlFor={idDoArquivo}
            className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'cursor-pointer peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2')}
          >
            <Upload className="h-4 w-4" aria-hidden />
            {proprio ? 'Trocar logo' : 'Enviar logo'}
          </label>
          {proprio && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                aoRemover();
                setErro('');
              }}
            >
              Remover logo
            </Button>
          )}
        </div>
      )}
      <div className="grid gap-1 text-[12px] leading-snug text-muted-foreground">
        <p>{dica}</p>
        {/* antes de escolher o arquivo: o tamanho recomendado e os formatos (10/11/2026) */}
        <p data-orientacao-do-envio>{ORIENTACAO_DO_LOGO}</p>
      </div>
      {erro && (
        <p role="alert" className="text-[13px] text-destructive">
          {erro}
        </p>
      )}
    </div>
  );
}
