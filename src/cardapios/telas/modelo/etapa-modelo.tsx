import { Alerta, Cabecalho } from '@/cardapios/componentes/pagina';
import { useEditor } from '../cardapio/editor';
import { GaleriaDeModelos } from '../proposta/etapa-layout';
import { useModeloEscolhido } from '../proposta/proposta';

/**
 * Passo 1 (fluxo de 30/09/2026): o modelo do cardápio vem primeiro. No rodapé, só os serviços que este cardápio já
 * usa (pedido de 01/10/2026); os serviços que o modelo traz aparecem no passo 2, onde se escolhem.
 */
export function EtapaModelo() {
  const { cardapio } = useEditor();
  const modelo = useModeloEscolhido();
  return (
    <section>
      <Cabecalho titulo="Escolher o modelo" texto="O modelo é a base do cardápio: as páginas, as fotos e os serviços que ele traz. Dá para trocar depois." />
      <GaleriaDeModelos />
      {modelo && cardapio.servicos.length > 0 && (
        <section aria-labelledby="servicos-deste-cardapio" className="cartao mt-6 p-6">
          <h2 id="servicos-deste-cardapio" className="font-titulo text-lg font-semibold">
            Serviços deste cardápio
          </h2>
          <ul aria-label="Serviços deste cardápio" className="mt-4 flex flex-wrap gap-2">
            {cardapio.servicos.map((servico) => (
              <li key={servico.id} className="rounded-full border border-primary bg-accent px-3 py-1 text-sm font-semibold text-primary-forte">
                {servico.nome}
              </li>
            ))}
          </ul>
        </section>
      )}
      {!modelo && (
        <Alerta tipo="info" className="mt-6">
          Escolha um modelo para seguir.
        </Alerta>
      )}
    </section>
  );
}
