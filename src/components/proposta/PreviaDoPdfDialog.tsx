// A prévia do PDF antes de baixar (pedido da dona, 16/10/2026: "opção de
// visualizar prévia dos PDFs").
//
// Mostra o MESMO arquivo que o Baixar entrega, já gerado, numa janela grande
// (o leitor de PDF do navegador, pelo endereço local do arquivo). A janela não
// registra nada: quem decide é o "Baixar e registrar", que segue o caminho do
// Baixar com este arquivo (sem gerar de novo). O endereço local é solto ao
// fechar, para o arquivo não ficar preso na memória.
import { useEffect, useState } from 'react';
import { ExternalLink, FileDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';

/** "340 KB", "1,2 MB". */
function tamanhoDoArquivo(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} MB`;
}

/**
 * Quantas páginas o PDF tem, contando as folhas (/Type /Page) do arquivo. O
 * jsPDF não comprime esses objetos, então a conta é direta; se não der para
 * ler, nulo (a janela só não mostra o número).
 */
async function paginasDoPdf(pdf: Blob): Promise<number | null> {
  try {
    const texto = typeof pdf.text === 'function'
      ? await pdf.text()
      : await new Promise<string>((ok, falha) => {
        const leitor = new FileReader();
        leitor.onload = () => ok(String(leitor.result ?? ''));
        leitor.onerror = () => falha(leitor.error);
        leitor.readAsText(pdf);
      });
    const n = texto.match(/\/Type\s*\/Page(?![a-zA-Z])/g)?.length ?? 0;
    return n > 0 ? n : null;
  } catch {
    return null;
  }
}

export default function PreviaDoPdfDialog({
  pdf, nomeArquivo, titulo, rotuloDoBaixar, onBaixar, onFechar,
}: {
  /** O arquivo gerado; nulo = janela fechada. */
  pdf: Blob | null;
  nomeArquivo: string;
  titulo: string;
  /** "Baixar e registrar" (com histórico) ou "Baixar PDF". */
  rotuloDoBaixar: string;
  onBaixar: () => void;
  onFechar: () => void;
}) {
  const [url, setUrl] = useState<string | null>(null);
  const [paginas, setPaginas] = useState<number | null>(null);

  useEffect(() => {
    if (!pdf || typeof URL.createObjectURL !== 'function') { setUrl(null); return; }
    const endereco = URL.createObjectURL(pdf);
    setUrl(endereco);
    return () => { URL.revokeObjectURL?.(endereco); };
  }, [pdf]);

  useEffect(() => {
    setPaginas(null);
    if (!pdf) return;
    let vivo = true;
    void paginasDoPdf(pdf).then((n) => { if (vivo) setPaginas(n); });
    return () => { vivo = false; };
  }, [pdf]);

  const detalhes = pdf
    ? [nomeArquivo, paginas ? `${paginas} ${paginas === 1 ? 'página' : 'páginas'}` : null, tamanhoDoArquivo(pdf.size)]
      .filter(Boolean).join(' · ')
    : '';

  return (
    <Dialog open={!!pdf} onOpenChange={(v) => !v && onFechar()}>
      <DialogContent className="flex h-[min(56rem,92dvh)] flex-col gap-3 text-[13px] sm:max-w-5xl">
        <DialogHeader>
          <DialogTitle className="text-[15px]">{titulo}</DialogTitle>
          <DialogDescription className="truncate text-[12.5px]">{detalhes}</DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1 overflow-hidden rounded border border-border bg-muted/40">
          {url && (
            <object data={url} type="application/pdf" title="Prévia do PDF" aria-label="Prévia do PDF" className="h-full w-full">
              {/* O celular nem sempre mostra PDF dentro da página: aí, a aba nova. */}
              <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center text-muted-foreground">
                <p>Este navegador não mostra o PDF aqui dentro.</p>
                <a href={url} target="_blank" rel="noopener noreferrer" className="font-medium text-primary hover:underline">
                  Abrir em nova aba
                </a>
              </div>
            </object>
          )}
        </div>
        <DialogFooter className="sm:justify-between">
          {url ? (
            <Button asChild variant="ghost" size="sm" className="h-8 text-[12.5px]">
              <a href={url} target="_blank" rel="noopener noreferrer"><ExternalLink className="h-3.5 w-3.5" /> Abrir em nova aba</a>
            </Button>
          ) : <span />}
          <div className="flex flex-col-reverse gap-2 sm:flex-row">
            <Button variant="outline" size="sm" className="h-8" onClick={onFechar}>Fechar</Button>
            <Button size="sm" className="h-8" onClick={onBaixar}>
              <FileDown className="h-3.5 w-3.5" /> {rotuloDoBaixar}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
