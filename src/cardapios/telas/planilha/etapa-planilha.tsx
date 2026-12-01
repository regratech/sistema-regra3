import { Cabecalho } from '@/cardapios/componentes/pagina';
import { CampoConvidados } from '../cardapio/campo-convidados';
import { TabelaDeEquipe } from './equipe';
import { TabelaDeOutrosCustos } from './outros-custos';
import { Adicionais, Resumo } from './resumo';
import { TabelaDeItens } from './tabela-de-itens';

/**
 * A planilha inteira: os itens, a equipe, os outros custos e o resumo (ao lado, no computador). É a do passo 4 e, com
 * `naProposta`, a do passo Cardápio da proposta de um cliente (pedido de 30/09/2026): a mesma planilha, em que os
 * itens se trocam em vez de se editar; a equipe, os outros custos e o resumo são os mesmos campos do passo 4.
 */
export function Planilha({ naProposta = false }: { naProposta?: boolean }) {
  return (
    <>
      <TabelaDeItens naProposta={naProposta} />
      {/* No computador, o resumo fica ao lado, sempre à vista; no celular, depois dos custos. */}
      <div className="mt-5 grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_420px]">
        <div className="grid min-w-0 grid-cols-1 gap-5">
          <TabelaDeEquipe />
          <TabelaDeOutrosCustos />
          <Adicionais />
        </div>
        <div className="min-w-0 xl:sticky xl:top-20 xl:max-h-[calc(100vh-10.5rem)] xl:overflow-y-auto xl:rounded-lg">
          <Resumo />
        </div>
      </div>
    </>
  );
}

/** Passo 4: planilha final com itens, equipe, outros custos e resumo, tudo editável. */
export function EtapaPlanilha() {
  return (
    <section>
      <Cabecalho
        titulo="Planilha final"
        texto="Confira tudo antes da parte visual. Os totais se atualizam sozinhos."
      />
      <div className="mb-6">
        <CampoConvidados />
      </div>
      <Planilha />
    </section>
  );
}
