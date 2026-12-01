import { CampoNumero } from '@/cardapios/componentes/campo-numero';
import { CampoTexto } from '@/cardapios/componentes/campo-texto';
import type { ResultadoItem } from '@/cardapios/nucleo/calculo/item';
import type { CampoNumeroItem, CampoTextoItem } from '@/cardapios/nucleo/comandos/tipos';
import type { AjustesItem, ItemCardapio } from '@/cardapios/nucleo/modelo';
import { useEditor } from './editor';

/** Ligações dos campos de um item (Estrutura e Planilha): cada campo é um passo do desfazer. */
export function useCamposDoItem(itemId: string) {
  const { executar, ligar } = useEditor();
  return {
    numero: (campo: CampoNumeroItem) =>
      ligar(`${itemId}:${campo}`, (valor: number) => ({ tipo: 'ajustarItem', itemId, campo, valor })),
    texto: (campo: CampoTextoItem) => ligar(`${itemId}:${campo}`, (valor: string) => ({ tipo: 'ajustarItem', itemId, campo, valor })),
    /** Total digitado: recalcula o preço unitário. */
    total: () => ligar(`${itemId}:total`, (total: number) => ({ tipo: 'ajustarTotalItem', itemId, total })),
    /** Apaga o valor digitado: volta ao da base ou ao cálculo automático. */
    restaurar: (campo: keyof AjustesItem) => () => executar({ tipo: 'restaurarItem', itemId, campo }),
    excluir: () => executar({ tipo: 'removerItem', itemId }),
  };
}

export interface CampoDoItemProps {
  item: ItemCardapio;
  resultado: ResultadoItem;
}

export function CampoNomeDoItem({ item, resultado }: CampoDoItemProps) {
  const campos = useCamposDoItem(item.id);
  return <CampoTexto className="font-semibold" rotulo="Nome do item" valor={resultado.nome} {...campos.texto('nome')} />;
}

/** Quantidade de compra: calculada, ou digitada (destacada, com "voltar ao cálculo automático"). */
export function CampoQuantidade({ item, resultado }: CampoDoItemProps) {
  const campos = useCamposDoItem(item.id);
  const semRegra = resultado.modoQuantidade === 'manual';
  return (
    <CampoNumero
      rotulo={`Quantidade de ${resultado.nome}`}
      valor={semRegra && !resultado.compraManual ? null : resultado.compra}
      vazio="Informe"
      manual={resultado.compraManual}
      aoRestaurar={campos.restaurar('quantidade')}
      rotuloRestaurar={
        semRegra ? `Quantidade de ${resultado.nome}: apagar (volta a "Informe")` : `Quantidade de ${resultado.nome}: voltar ao cálculo automático`
      }
      {...campos.numero('quantidade')}
    />
  );
}

export function CampoUnidade({ item, resultado }: CampoDoItemProps) {
  const campos = useCamposDoItem(item.id);
  return (
    <CampoTexto
      rotulo={`Unidade de ${resultado.nome}`}
      valor={resultado.unidade}
      manual={resultado.ajustados.includes('unidade')}
      aoRestaurar={campos.restaurar('unidade')}
      rotuloRestaurar={`Unidade de ${resultado.nome}: voltar à unidade automática`}
      {...campos.texto('unidade')}
    />
  );
}

/** Preço por unidade de compra: da base (com "voltar ao preço da base" quando digitado) ou da ficha. */
export function CampoPreco({ item, resultado }: CampoDoItemProps) {
  const { indice } = useEditor();
  const campos = useCamposDoItem(item.id);
  const produto = item.produtoId === null ? undefined : indice.produtos.get(item.produtoId);
  const temPrecoNaBase = !resultado.fichaDigitada && typeof produto?.precoUnitario === 'number';
  return (
    <CampoNumero
      moeda
      prefixo="R$"
      rotulo={`Preço unitário de ${resultado.nome}`}
      valor={resultado.semPreco ? null : resultado.precoUnitario}
      vazio={resultado.fichaDigitada ? 'Informe' : 'Sem preço'}
      manual={temPrecoNaBase && resultado.ajustados.includes('precoUnitario')}
      aoRestaurar={campos.restaurar('precoUnitario')}
      rotuloRestaurar={`Preço de ${resultado.nome}: voltar ao preço da base`}
      {...campos.numero('precoUnitario')}
    />
  );
}

/** Total do item; digitar um total recalcula o preço unitário (seção 6.1). */
export function CampoTotal({ item, resultado }: CampoDoItemProps) {
  const campos = useCamposDoItem(item.id);
  return (
    <CampoNumero
      moeda
      prefixo="R$"
      classeDoCampo="font-semibold"
      rotulo={`Total de ${resultado.nome}`}
      valor={resultado.custo}
      digitado={resultado.ajustados.includes('precoUnitario')}
      aoRestaurar={campos.restaurar('precoUnitario')}
      {...campos.total()}
    />
  );
}
