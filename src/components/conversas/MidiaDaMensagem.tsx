// O arquivo de uma mensagem: áudio, foto ou documento.
//
// O bucket é fechado: cada arquivo abre por uma URL assinada de 5 minutos,
// pedida quando a bolha aparece (áudio e foto) ou no toque (documento e foto
// em tamanho cheio). O servidor só baixa até 5 MB; vídeo e figurinha nem
// descem (a franquia do Storage é pequena), então a bolha manda ver no celular.
import type { ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { AlertCircle, FileText, ImageOff, Loader2, Smartphone } from 'lucide-react';
import { AbaBloqueada, abrirEmNovaAba } from '@/lib/abrir-arquivo';
import { formatTamanho } from '@/lib/crm';
import { ROTULO_DO_TIPO, chavesConversas, urlDaMidia, type Mensagem } from '@/lib/conversas';

/** 4 minutos: a URL vale 5, e a folga evita entregar uma que vence no meio do play. */
const VALIDADE_DA_URL_MS = 4 * 60_000;

function Aviso({ icone: Icone, children }: { icone: typeof FileText; children: ReactNode }) {
  return (
    <span className="flex items-center gap-1.5 text-[12.5px] text-muted-foreground">
      <Icone className="h-4 w-4 shrink-0" />
      {children}
    </span>
  );
}

// A aba abre já no toque e recebe o endereço depois: é o que o Safari do
// iPhone aceita (abrirEmNovaAba).
async function abrir(caminho: string) {
  try {
    await abrirEmNovaAba(() => urlDaMidia(caminho));
  } catch (e) {
    if (e instanceof AbaBloqueada) {
      toast('O navegador bloqueou a aba nova', {
        action: { label: 'Abrir arquivo', onClick: () => window.open(e.url, '_blank', 'noopener') },
      });
      return;
    }
    toast.error('Não foi possível abrir o arquivo', { description: (e as Error).message });
  }
}

function useUrlAssinada(caminho: string) {
  return useQuery({
    queryKey: chavesConversas.midia(caminho),
    queryFn: () => urlDaMidia(caminho),
    staleTime: VALIDADE_DA_URL_MS,
    gcTime: VALIDADE_DA_URL_MS,
    retry: 1,
  });
}

function Audio({ caminho, segundos }: { caminho: string; segundos?: number | null }) {
  const qc = useQueryClient();
  const { data: url, isError } = useUrlAssinada(caminho);
  if (isError) return <Aviso icone={AlertCircle}>Não foi possível abrir o áudio</Aviso>;
  if (!url) {
    return (
      <Aviso icone={Loader2}>
        Carregando o áudio{segundos ? ` (${Math.floor(segundos / 60)}:${String(Math.round(segundos % 60)).padStart(2, '0')})` : ''}
      </Aviso>
    );
  }
  return (
    <audio
      controls
      preload="metadata"
      src={url}
      className="h-10 w-64 max-w-full"
      // A URL venceu com a conversa aberta (mais de 5 minutos parada): pede
      // outra, e o player recarrega sozinho com o endereço novo.
      onError={() => void qc.invalidateQueries({ queryKey: chavesConversas.midia(caminho) })}
    />
  );
}

function Foto({ caminho, legenda }: { caminho: string; legenda: string }) {
  const { data: url, isError } = useUrlAssinada(caminho);
  if (isError) return <Aviso icone={ImageOff}>Não foi possível abrir a foto</Aviso>;
  if (!url) return <div className="h-40 w-56 max-w-full animate-pulse rounded-lg bg-muted" />;
  return (
    <button
      type="button"
      onClick={() => void abrir(caminho)}
      title="Abrir a foto"
      className="block overflow-hidden rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/30"
    >
      <img src={url} alt={legenda || 'Foto da conversa'} className="max-h-64 w-auto max-w-full object-contain" />
    </button>
  );
}

export default function MidiaDaMensagem({ mensagem }: { mensagem: Mensagem }) {
  const { tipo, midia, midia_status: estado } = mensagem;
  const caminho = midia?.caminho ?? null;

  if (estado === 'grande_demais') return <Aviso icone={Smartphone}>Arquivo grande, veja no celular</Aviso>;
  // Vídeo e figurinha não descem para o Regra+ (ver o cabeçalho).
  if (estado === 'nao_baixa') return <Aviso icone={Smartphone}>{ROTULO_DO_TIPO[tipo]}: veja no celular</Aviso>;
  if (estado === 'pendente') return <Aviso icone={Loader2}>Baixando o arquivo…</Aviso>;
  if (estado === 'falhou' || !caminho) {
    return <Aviso icone={AlertCircle}>Não foi possível baixar o arquivo. Veja no celular</Aviso>;
  }

  if (tipo === 'audio') return <Audio caminho={caminho} segundos={midia?.segundos} />;
  if (tipo === 'imagem') return <Foto caminho={caminho} legenda={mensagem.texto ?? ''} />;

  const nome = midia?.nome_arquivo?.trim() || ROTULO_DO_TIPO[tipo];
  const tamanho = formatTamanho(midia?.tamanho ?? null);
  return (
    <button
      type="button"
      onClick={() => void abrir(caminho)}
      title="Abrir o arquivo"
      className="flex w-64 max-w-full items-center gap-2 rounded-lg border border-border bg-background/70 px-2.5 py-2 text-left transition-colors hover:bg-background focus:outline-none focus:ring-2 focus:ring-primary/30"
    >
      <FileText className="h-5 w-5 shrink-0 text-primary" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13px] font-medium text-foreground">{nome}</span>
        {tamanho && <span className="block text-[11px] text-muted-foreground">{tamanho}</span>}
      </span>
    </button>
  );
}
