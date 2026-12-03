import { useMutation } from '@tanstack/react-query';
import { Download, ExternalLink, ImageOff, VideoOff, type LucideIcon } from 'lucide-react';
import { useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { caminhoDoAnexo } from '@/encomendas/dados/caixa-de-entrada';
import { baixarArquivoProtegido, MENSAGEM_ARQUIVO_NAO_BAIXOU, useArquivoProtegido } from '@/encomendas/dados/midias';
import { rotuloDoLink, type AnexoDoAviso } from '@/encomendas/dominio/anexos-do-aviso';
import { cn } from '@/lib/utils';
import { Alerta } from '../pedidos/alerta';
import { Janela } from '../producao/janela';

/**
 * Os anexos de um aviso aberto (pedido da dona de 11/11/2026): as fotos em miniatura (abrem grandes), o vídeo para tocar ali
 * mesmo, os links como botões e o PDF para baixar. Os arquivos são protegidos (a rota confere que o aviso é para a loja):
 * o que não carrega vira um ícone apagado com o mesmo nome, e o resto do aviso continua.
 */
export function AnexosDoAviso({ avisoId, anexos, className }: { avisoId: string; anexos: AnexoDoAviso[]; className?: string }) {
  const [maior, setMaior] = useState<AnexoDoAviso | null>(null);
  if (!anexos.length) return null;
  const fotos = anexos.filter((a) => a.tipo === 'foto');
  const videos = anexos.filter((a) => a.tipo === 'video');
  const outros = anexos.filter((a) => a.tipo === 'link' || a.tipo === 'arquivo');
  return (
    <div className={cn('grid grid-cols-1 gap-3', className)} aria-label="Anexos" role="group">
      {fotos.length > 0 && (
        <ul className="flex flex-wrap gap-2" aria-label="Fotos">
          {fotos.map((a, i) => (
            <li key={a.id}>
              <Miniatura caminho={caminhoDoAnexo(avisoId, a.id)} nome={a.nome ?? `Foto ${i + 1}`} aoAbrir={() => setMaior(a)} />
            </li>
          ))}
        </ul>
      )}
      {videos.map((a) => (
        <Video key={a.id} caminho={caminhoDoAnexo(avisoId, a.id)} nome={a.nome ?? 'Vídeo'} />
      ))}
      {outros.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {outros.map((a) =>
            a.tipo === 'link' ? (
              <Button key={a.id} asChild variant="outline" size="sm" className="max-w-full">
                <a href={a.url} target="_blank" rel="noopener noreferrer">
                  <ExternalLink aria-hidden />
                  <span className="truncate">{rotuloDoLink(a)}</span>
                </a>
              </Button>
            ) : (
              <BaixarPdf key={a.id} caminho={caminhoDoAnexo(avisoId, a.id)} nome={a.nome} />
            ),
          )}
        </div>
      )}
      {maior && (
        <Janela titulo={maior.nome ?? 'Foto'} aoFechar={() => setMaior(null)} classe="max-w-3xl">
          <div className="p-4 sm:p-6">
            <FotoInteira caminho={caminhoDoAnexo(avisoId, maior.id)} nome={maior.nome ?? 'Foto'} />
          </div>
        </Janela>
      )}
    </div>
  );
}

/**
 * O endereço de uma foto ou de um vídeo. O assinado vale 1 hora: o primeiro erro do navegador (`aoErrar`) pede outro, uma
 * vez só; errou de novo, `falhou`.
 */
function useAnexo(caminho: string) {
  const [erros, setErros] = useState(0);
  const { url, falhou } = useArquivoProtegido(caminho, Math.min(erros, 1));
  return { url, falhou: falhou || erros > 1, aoErrar: () => setErros((n) => n + 1) };
}

function NaoCarregou({ nome, icone: Icone, className }: { nome: string; icone: LucideIcon; className: string }) {
  return (
    <span role="img" aria-label={nome} className={cn('grid place-items-center rounded-md border border-border bg-muted text-muted-foreground', className)}>
      <Icone className="h-6 w-6" aria-hidden />
    </span>
  );
}

const TAMANHO_DA_MINIATURA = 'h-24 w-24 sm:h-28 sm:w-28';

function Miniatura({ caminho, nome, aoAbrir }: { caminho: string; nome: string; aoAbrir(): void }) {
  const { url, falhou, aoErrar } = useAnexo(caminho);
  if (falhou) return <NaoCarregou nome={nome} icone={ImageOff} className={TAMANHO_DA_MINIATURA} />;
  return (
    <button
      type="button"
      onClick={aoAbrir}
      aria-label={`Ver ${nome} maior`}
      className="block overflow-hidden rounded-md border border-border bg-muted transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {url ? (
        <img src={url} alt={nome} loading="lazy" onError={aoErrar} className={cn(TAMANHO_DA_MINIATURA, 'object-cover')} />
      ) : (
        <span aria-hidden className={cn(TAMANHO_DA_MINIATURA, 'block')} />
      )}
    </button>
  );
}

function FotoInteira({ caminho, nome }: { caminho: string; nome: string }) {
  const { url, falhou, aoErrar } = useAnexo(caminho);
  if (falhou) return <NaoCarregou nome={nome} icone={ImageOff} className="h-64 w-full" />;
  if (!url) return <span aria-hidden className="block h-64 w-full rounded-md bg-muted" />;
  return <img src={url} alt={nome} onError={aoErrar} className="max-h-[75vh] w-full rounded-md object-contain" />;
}

function Video({ caminho, nome }: { caminho: string; nome: string }) {
  const { url, falhou, aoErrar } = useAnexo(caminho);
  // onde estava quando o endereço venceu: o novo continua dali
  const parouEm = useRef(0);
  if (falhou) return <NaoCarregou nome={nome} icone={VideoOff} className="aspect-video w-full max-w-md" />;
  if (!url) return <span aria-hidden className="block aspect-video w-full max-w-md rounded-md bg-muted" />;
  // o endereço vai no próprio <video>: o erro de abrir e o de no meio do vídeo chegam os dois aqui (no <source>, só o primeiro)
  return (
    <video
      controls
      preload="metadata"
      playsInline
      src={url}
      aria-label={nome}
      onError={(e) => {
        parouEm.current = e.currentTarget.currentTime;
        aoErrar();
      }}
      onLoadedMetadata={(e) => {
        if (parouEm.current) e.currentTarget.currentTime = parouEm.current;
      }}
      className="w-full max-w-md rounded-md border border-border bg-black"
    />
  );
}

/** O PDF é buscado com o token e entregue com o nome dele; não deu, o texto do erro embaixo do botão. */
function BaixarPdf({ caminho, nome }: { caminho: string; nome?: string }) {
  const baixar = useMutation({ mutationFn: () => baixarArquivoProtegido(caminho, nome ?? 'arquivo.pdf') });
  return (
    <div className="grid max-w-full grid-cols-1 justify-items-start gap-2">
      <Button type="button" variant="outline" size="sm" className="max-w-full" disabled={baixar.isPending} onClick={() => baixar.mutate()}>
        <Download aria-hidden />
        <span className="truncate">{`Baixar ${nome ?? 'PDF'}`}</span>
      </Button>
      {baixar.isError && <Alerta className="mb-0">{baixar.error instanceof Error ? baixar.error.message : MENSAGEM_ARQUIVO_NAO_BAIXOU}</Alerta>}
    </div>
  );
}
