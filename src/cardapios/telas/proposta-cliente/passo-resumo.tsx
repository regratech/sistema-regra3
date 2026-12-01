import { FileDown } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Alerta, Cabecalho } from '@/cardapios/componentes/pagina';
import { Button } from '@/components/ui/button';
import { caminhos } from '../caminhos'; // MUDANÇA NO REGRA+
import { useEditor } from '../cardapio/editor';
import { useSalvar } from '../cardapio/salvamento';
import { hojeNoComputador, useDadosDaProposta } from '../proposta/proposta';
import { DocumentoDoResumo } from './resumo-impresso';

/**
 * Passo Resumo da proposta do cliente (pedido da dona de 05/10/2026; completo desde 06/10/2026): o resumo do evento
 * para olhar com o cliente antes de fechar, o mesmo documento que vai para o PDF: o buffet, o evento, o cardápio por
 * título e parte, os adicionais contratados e os valores (os mesmos da Planilha e da página Investimento). "Baixar
 * PDF" salva a proposta e abre o documento para imprimir.
 */
export function PassoResumo() {
  const { cardapio, resultado } = useEditor();
  const dados = useDadosDaProposta();
  const navegar = useNavigate();
  const { salvar } = useSalvar();
  // O PDF é feito do que está guardado: salva e abre o documento
  const baixarPdf = async () => {
    if (await salvar()) navegar(caminhos.resumo(cardapio.id)); // MUDANÇA NO REGRA+: o caminho do Regra+
  };

  return (
    <section>
      <Cabecalho
        titulo="Resumo do evento"
        texto="O resumo completo do evento, como o cliente recebe no PDF: o buffet, o evento, o cardápio, os adicionais e os valores."
        acao={
          <Button variant="outline" onClick={() => void baixarPdf()}>
            <FileDown aria-hidden /> Baixar PDF
          </Button>
        }
      />
      {cardapio.convidados === null && (
        <Alerta tipo="aviso" className="mb-4">
          Informe o número de convidados no passo Cliente para o total do evento.
        </Alerta>
      )}
      <div className="resumo-impresso">
        <DocumentoDoResumo cardapio={cardapio} resultado={resultado} dados={dados} hoje={hojeNoComputador()} />
      </div>
    </section>
  );
}
