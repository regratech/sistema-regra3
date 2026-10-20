// Passo Resumo da proposta (16/10/2026): o resumo do evento para conferir com
// o cliente e baixar em PDF.
//
// Trazido do gerador de cardápios, 16/10/2026: src/features/proposta-cliente/
// passo-resumo.tsx. Como lá, a tela mostra o MESMO documento que vai para o
// PDF (o cliente, os contatos, o evento, o cardápio por título e parte, os
// adicionais, o investimento, o pagamento, a validade e as condições), para
// não haver diferença entre o que se confere e o que o cliente recebe. Lá o
// "Baixar PDF" salvava e navegava; aqui quem salva e abre a impressão é a
// página da proposta, pelo onBaixarPdf.
import { AlertTriangle, Eye, FileDown, Loader2, Printer } from 'lucide-react';
import { Button } from '@/components/ui/button';
import InfoDica from '@/components/InfoDica';
import ResumoImpresso from '@/components/proposta/ResumoImpresso';
import { lerNumeroBR, type DadosProposta } from '@/proposta/nucleo';
import type { investimentoDaProposta } from '@/proposta/montar';

export interface PassoResumoProps {
  dados: DadosProposta;
  investimento: ReturnType<typeof investimentoDaProposta>;
  /** Abre o resumo pronto para imprimir ou salvar em PDF. */
  onBaixarPdf: () => void;
  /** Endereço de uma foto enviada (o logo). Sem ele, o resumo da tela sai sem o logo. */
  urlDaFoto?: (arquivo: string) => string;
  /** Os convidados do orçamento; sem eles, os do evento na proposta. */
  convidados?: number;
  /** Enquanto o PDF é preparado. */
  baixando?: boolean;
  /** Abre o resumo pronto para imprimir (o caminho de antes, se o arquivo não sair). */
  onImprimir?: () => void;
  /** Por que o PDF não sai agora (null = sai). */
  pdfTravado?: string | null;
  /** Gera o PDF e mostra numa janela, sem baixar nem registrar (16/10/2026). */
  onVerPdf?: () => void;
  /** Enquanto a prévia é gerada. */
  gerandoPrevia?: boolean;
}

export default function PassoResumo({
  dados, investimento, onBaixarPdf, urlDaFoto, convidados, baixando = false, onImprimir, pdfTravado = null, onVerPdf, gerandoPrevia = false,
}: PassoResumoProps) {
  const ocupado = baixando || gerandoPrevia;
  const n = convidados ?? lerNumeroBR(dados.evento.convidados) ?? 0;
  return (
    <section className="space-y-3 text-[13px]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 font-medium">
          Resumo do evento
          <InfoDica rotulo="Sobre o resumo">
            O resumo completo do evento, como o cliente recebe no PDF: o buffet, o evento, o cardápio, os adicionais, os
            valores e as condições.
          </InfoDica>
        </span>
        <span className="flex flex-wrap items-center gap-1.5">
          {onImprimir && (
            <Button variant="outline" size="sm" className="h-8 text-[12.5px]" onClick={onImprimir} disabled={ocupado || !!pdfTravado}
              title={pdfTravado ?? 'Abre o resumo pronto para imprimir'}>
              <Printer className="h-3.5 w-3.5" /> Imprimir
            </Button>
          )}
          {onVerPdf && (
            <Button variant="outline" size="sm" className="h-8 text-[12.5px]" onClick={onVerPdf} disabled={ocupado || !!pdfTravado}
              title={pdfTravado ?? 'Mostra o PDF antes de baixar, sem registrar nada'}>
              {gerandoPrevia ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Eye className="h-3.5 w-3.5" />} {gerandoPrevia ? 'Gerando a prévia…' : 'Ver o PDF'}
            </Button>
          )}
          <Button size="sm" className="h-8 text-[12.5px]" onClick={onBaixarPdf} disabled={ocupado || !!pdfTravado}
            title={pdfTravado ?? undefined}>
            {baixando ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileDown className="h-3.5 w-3.5" />} {baixando ? 'Gerando…' : 'Baixar PDF'}
          </Button>
        </span>
      </div>
      {n <= 0 && (
        <p role="status" className="flex items-center gap-2 rounded border border-warning/40 bg-warning/10 px-3 py-2 text-warning">
          <AlertTriangle className="h-4 w-4 shrink-0" /> Informe o número de convidados no orçamento para o total do evento.
        </p>
      )}
      <div className="overflow-x-auto rounded bg-muted/40 p-2 sm:p-4">
        <ResumoImpresso dados={dados} investimento={investimento} urlDaFoto={urlDaFoto ?? (() => '')} convidados={convidados} />
      </div>
    </section>
  );
}
