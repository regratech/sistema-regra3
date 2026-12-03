import { Upload, X } from 'lucide-react';
import { useId, useState, type ChangeEvent } from 'react';
import { buttonVariants } from '@/components/ui/button';
import { ehVideo, erroDaMidiaDoBanner, MAXIMO_DE_MIDIAS_DO_BANNER, TIPOS_DA_MIDIA_DO_BANNER } from '@/encomendas/dominio/banner-da-vitrine';
import type { IdentidadeVisual } from '@/encomendas/dominio/identidade-visual';
import { ORIENTACAO_DA_FOTO_DO_BANNER, ORIENTACAO_DO_VIDEO_DO_BANNER } from '@/encomendas/dominio/orientacao-do-envio';
import { prepararFotoDoBanner } from '@/encomendas/lib/comprimir-imagem';
import { cn } from '@/lib/utils';
import { lerComoDataUrl } from '../embalagens/embalagens-regras';
import { QuadroEnviarFoto } from '../produtos/quadro-enviar-foto';
import { enderecoDaMidiaEmEdicao, midiaEhVideo, type BannerEmEdicao } from './identidade-regras';
import { usePodeGravar } from './secao-regras';

const limiteDoModo = (b: BannerEmEdicao) => (b.modo === 'estatico' ? 1 : MAXIMO_DE_MIDIAS_DO_BANNER);

/** Duas ou mais opções lado a lado (Estático/Carrossel, Automática/Manual), como os botões de rádio da tela. */
function OpcoesLadoALado<T extends string>(props: { rotulo: string; valor: T; opcoes: readonly { valor: T; nome: string }[]; aoEscolher(v: T): void }) {
  const nome = useId();
  return (
    <div role="radiogroup" aria-label={props.rotulo} className="inline-flex w-fit rounded-md border border-input bg-muted p-0.5">
      {props.opcoes.map((o) => (
        <label key={o.valor} className="relative cursor-pointer">
          <input type="radio" name={nome} value={o.valor} checked={props.valor === o.valor} onChange={() => props.aoEscolher(o.valor)} className="peer sr-only" />
          <span className="block rounded-[5px] px-3 py-1.5 text-sm font-medium text-foreground transition-colors hover:bg-background peer-checked:bg-accent peer-checked:text-accent-foreground peer-focus-visible:ring-2 peer-focus-visible:ring-ring">
            {o.nome}
          </span>
        </label>
      ))}
    </div>
  );
}

/**
 * O banner da vitrine (10/11/2026): "Estático" (uma foto ou um vídeo) ou "Carrossel" (até 3, cada uma foto ou vídeo), com a
 * passagem "Automática" ou "Manual". Cada mídia aparece numa miniatura com o botão de tirar; "Adicionar mídia" escolhe
 * outro arquivo enquanto couber. Foto até 1 MB, vídeo até 15 MB (`erroDaMidiaDoBanner`). Nada vai para a vitrine antes do
 * Salvar. `aoMudar` recebe a mudança, e não o banner pronto: a foto leva um tempo para ser preparada, e o que foi mudado
 * enquanto isso fica.
 */
export function CampoDoBanner({ banner, capa, aoMudar }: { banner: BannerEmEdicao; capa: IdentidadeVisual['capa']; aoMudar(mudar: (atual: BannerEmEdicao) => BannerEmEdicao): void }) {
  // também lê a entrada: quando o endereço da loja chega ou muda, as miniaturas são desenhadas com o novo
  const pode = usePodeGravar();
  const [erro, setErro] = useState('');
  const idDoArquivo = useId();
  const cabe = banner.midias.length < limiteDoModo(banner);

  async function escolherArquivo(e: ChangeEvent<HTMLInputElement>) {
    const arquivo = e.target.files?.[0];
    e.target.value = ''; // permite escolher o mesmo arquivo de novo
    if (!arquivo) return;
    const video = ehVideo(arquivo.type);
    // o tipo pelo arquivo escolhido; a foto é reduzida antes (10/11/2026) e o limite de 1 MB vale para a reduzida
    const recusaDoTipo = erroDaMidiaDoBanner(arquivo.type, video ? arquivo.size : 0);
    if (recusaDoTipo) return setErro(recusaDoTipo);
    try {
      const pronta = video ? { tipo: arquivo.type, conteudo: await lerComoDataUrl(arquivo), tamanho: arquivo.size } : await prepararFotoDoBanner(arquivo);
      const recusa = erroDaMidiaDoBanner(pronta.tipo, pronta.tamanho);
      if (recusa) return setErro(recusa);
      const nova = { chave: globalThis.crypto.randomUUID(), conteudo: pronta.conteudo, tipo: pronta.tipo };
      aoMudar((b) => ({ ...b, midias: [...b.midias, nova].slice(0, limiteDoModo(b)) }));
      setErro('');
    } catch {
      setErro('Não foi possível ler o arquivo.');
    }
  }

  return (
    <div role="group" aria-label="Banner" className="grid min-w-0 grid-cols-1 content-start gap-3">
      <div className="flex flex-wrap items-end gap-x-5 gap-y-3">
        <div className="grid gap-1.5">
          <p className="text-[13px] font-medium">Tipo do banner</p>
          <OpcoesLadoALado
            rotulo="Tipo do banner"
            valor={banner.modo}
            opcoes={[
              { valor: 'estatico', nome: 'Estático' },
              { valor: 'carrossel', nome: 'Carrossel' },
            ]}
            // no estático fica só a primeira mídia
            aoEscolher={(modo) => aoMudar((b) => ({ ...b, modo, midias: modo === 'estatico' ? b.midias.slice(0, 1) : b.midias }))}
          />
        </div>
        {banner.modo === 'carrossel' && (
          <div className="grid gap-1.5">
            <p className="text-[13px] font-medium">Passagem</p>
            <OpcoesLadoALado
              rotulo="Passagem"
              valor={banner.passagem}
              opcoes={[
                { valor: 'automatica', nome: 'Automática' },
                { valor: 'manual', nome: 'Manual' },
              ]}
              aoEscolher={(passagem) => aoMudar((b) => ({ ...b, passagem }))}
            />
          </div>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        {banner.midias.map((m) => {
          const src = enderecoDaMidiaEmEdicao(m, capa);
          return (
            <div key={m.chave} data-miniatura-do-banner className="relative h-16 w-32 shrink-0 overflow-hidden rounded-md border border-border/80 bg-muted">
              {midiaEhVideo(m) ? <video src={src} muted playsInline preload="metadata" className="h-full w-full object-cover" /> : <img src={src} alt="" className="h-full w-full object-cover" />}
              {pode && (
                <button
                  type="button"
                  aria-label="Remover mídia"
                  title="Remover mídia"
                  onClick={() => {
                    aoMudar((b) => ({ ...b, midias: b.midias.filter((x) => x.chave !== m.chave) }));
                    setErro('');
                  }}
                  className="absolute right-1 top-1 grid h-6 w-6 place-items-center rounded-full bg-card/90 text-foreground shadow-sm transition-colors hover:bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <X className="h-3.5 w-3.5" aria-hidden />
                </button>
              )}
            </div>
          );
        })}
        {pode && (
          <>
            {banner.midias.length === 0 && <QuadroEnviarFoto htmlFor={idDoArquivo} className="h-16 w-32" />}
            <input id={idDoArquivo} type="file" accept={TIPOS_DA_MIDIA_DO_BANNER.join(',')} disabled={!cabe} className="peer sr-only" onChange={(e) => void escolherArquivo(e)} />
            {cabe && (
              <label
                htmlFor={idDoArquivo}
                className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'cursor-pointer peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2')}
              >
                <Upload className="h-4 w-4" aria-hidden />
                Adicionar mídia
              </label>
            )}
          </>
        )}
      </div>
      {/* antes de escolher o arquivo: o tamanho recomendado e os formatos da foto e do vídeo (10/11/2026) */}
      <div className="grid gap-1 text-[12px] leading-snug text-muted-foreground">
        <p>{banner.modo === 'carrossel' ? 'Até 3 mídias. Foto ou vídeo.' : 'Foto ou vídeo.'}</p>
        <p data-orientacao-do-envio>{ORIENTACAO_DA_FOTO_DO_BANNER}</p>
        <p data-orientacao-do-envio>{ORIENTACAO_DO_VIDEO_DO_BANNER}</p>
      </div>
      {erro && (
        <p role="alert" className="text-[13px] text-destructive">
          {erro}
        </p>
      )}
    </div>
  );
}
