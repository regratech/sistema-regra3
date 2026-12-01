import { useMemo } from 'react';
import { CartaoDeEscolha } from '@/cardapios/componentes/cartao-de-escolha';
import { Cabecalho } from '@/cardapios/componentes/pagina';
import { BUFFET_PADRAO } from '@/cardapios/nucleo/buffet';
import { escolherTemplate } from '@/cardapios/nucleo/comandos/proposta';
import { montarProposta } from '@/cardapios/nucleo/proposta/dados';
import { useBuffet } from '@/cardapios/lib/consultas';
import { cn } from '@/lib/utils';
import { EscalaDaFolha, FolhaDaPagina, useLargura } from '@/cardapios/modelos/comum/previa';
import { MODELOS } from '@/cardapios/modelos/registro';
import type { ModeloDeProposta, PaginaDaProposta } from '@/cardapios/modelos/tipos';
import { useEditor } from '../cardapio/editor';
import { APOIO_DA_PROPOSTA, avisoDosAdicionais, hojeNoComputador } from './proposta';

/** Passo 5 (seção 8): galeria dos modelos, cada um com a capa e uma página de cardápio deste cardápio. */
export function EtapaLayout() {
  return (
    <section>
      <Cabecalho titulo="Layout da proposta" texto="Escolha o modelo da proposta. Cada um mostra a capa e uma página de cardápio com este cardápio." />
      <GaleriaDeModelos />
    </section>
  );
}

/**
 * A galeria dos modelos, para o passo 5 e para o passo "Visual e PDF" da proposta de um cliente (que escolhe o layout
 * ali mesmo). `aoEscolher` avisa quando um modelo foi escolhido (também o que já estava).
 */
export function GaleriaDeModelos({ aoEscolher }: { aoEscolher?: () => void }) {
  return (
    // Cada cartão com a altura do seu conteúdo: os modelos A4 não ficam com espaço sobrando embaixo por causa do 16:9
    // (pedido da dona, 22/09). O modelo deitado (mais alto) vem por último no registro, sozinho na linha dele, para a
    // linha dos A4 não ficar com um vão embaixo do cartão mais baixo (pedido de 27/10/2026).
    <div className="grid items-start gap-5 md:grid-cols-2">
      {MODELOS.map((modelo) => (
        <CartaoDoModelo key={modelo.manifesto.id} modelo={modelo} aoEscolher={aoEscolher} />
      ))}
    </div>
  );
}

function CartaoDoModelo({ modelo, aoEscolher }: { modelo: ModeloDeProposta; aoEscolher?: () => void }) {
  const { cardapio, resultado, indice, executar } = useEditor();
  const buffet = useBuffet().data ?? null;
  const { id } = modelo.manifesto;
  // A proposta como ficaria com este modelo: na primeira escolha, ela começa com os textos dos modelos da Regra 3.
  const dados = useMemo(() => {
    const comEsteModelo = structuredClone(cardapio);
    escolherTemplate(comEsteModelo, id, BUFFET_PADRAO);
    return montarProposta(comEsteModelo, resultado, indice, hojeNoComputador(), buffet);
  }, [cardapio, resultado, indice, id, buffet]);
  const paginas = useMemo(() => modelo.paginas(dados, APOIO_DA_PROPOSTA), [modelo, dados]);
  // A capa e uma página de cardápio; num modelo em que o cardápio corre num fluxo (a carta), a segunda página.
  const amostra = [paginas.find((pagina) => pagina.tipo === 'capa'), paginas.find((pagina) => pagina.tipo === 'cardapio') ?? paginas[1]].filter(
    (pagina): pagina is PaginaDaProposta => pagina !== undefined,
  );
  const deitado = modelo.manifesto.formato.largura > modelo.manifesto.formato.altura;
  const aviso = avisoDosAdicionais(modelo, dados);

  return (
    <CartaoDeEscolha
      titulo={modelo.manifesto.nome}
      selecionado={cardapio.proposta.templateId === id}
      marca="Escolhido"
      aoEscolher={() => {
        if (executar({ tipo: 'escolherTemplate', templateId: id, buffet: BUFFET_PADRAO }) === null) aoEscolher?.();
      }}
    >
      <p className="text-sm text-muted-foreground">{modelo.manifesto.descricao}</p>
      <div className={cn('grid gap-3 rounded-md bg-muted/70 p-3', deitado ? 'grid-cols-1' : 'grid-cols-2')}>
        {amostra.map((pagina) => (
          <Miniatura key={pagina.chave} modelo={modelo} dados={dados} pagina={pagina} />
        ))}
      </div>
      {aviso && <p className="text-[13px] text-warning">{aviso}</p>}
    </CartaoDeEscolha>
  );
}

function Miniatura(props: { modelo: ModeloDeProposta; dados: ReturnType<typeof montarProposta>; pagina: PaginaDaProposta }) {
  const [referencia, largura] = useLargura<HTMLDivElement>();
  return (
    <div ref={referencia} className="overflow-hidden rounded-sm shadow-cartao ring-1 ring-border/70" aria-hidden>
      <EscalaDaFolha manifesto={props.modelo.manifesto} largura={largura}>
        <FolhaDaPagina modelo={props.modelo} dados={props.dados} pagina={props.pagina} />
      </EscalaDaFolha>
    </div>
  );
}
