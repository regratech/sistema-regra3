import { calcularSecao } from '../calculo/secao';
import { tipoDoCardapio } from '../formatos';
import { medidaSchema, type AjustesItem, type Cardapio } from '../modelo';
import { acharItem, itemDaBase } from './apoio';
import { ErroComando, type CampoNumeroItem, type Comando, type ContextoComando } from './tipos';

const NOMES_NUMEROS: Record<CampoNumeroItem, string> = {
  porPax: 'A quantidade por pessoa',
  pesoUnitario: 'O peso da porção',
  fc: 'O fator de correção',
  embalagem: 'A embalagem',
  precoUnitario: 'O preço',
  quantidade: 'A quantidade',
};
/** Limites da seção 11: peso, fator de correção e embalagem > 0; os demais ≥ 0. */
const MAIORES_QUE_ZERO: ReadonlySet<CampoNumeroItem> = new Set(['pesoUnitario', 'fc', 'embalagem']);

type AjusteDeItem = Extract<Comando, { tipo: 'ajustarItem' }>;

export function ajustarItem(cardapio: Cardapio, comando: AjusteDeItem, { indice }: ContextoComando): void {
  const { item } = acharItem(cardapio, comando.itemId);
  switch (comando.campo) {
    case 'nome':
      if (comando.valor.trim() === '') throw new ErroComando('O nome do item não pode ficar vazio');
      item.ajustes.nome = comando.valor;
      return;
    case 'unidade':
      if (comando.valor.trim() === '') throw new ErroComando('Informe a unidade');
      item.ajustes.unidade = comando.valor;
      return;
    case 'descricao':
      item.ajustes.descricao = comando.valor;
      return;
    case 'medida':
      if (item.produtoId !== null || itemDaBase(item)) throw new ErroComando('Só a ficha digitada muda a medida');
      if (!medidaSchema.safeParse(comando.valor).success) throw new ErroComando('Medida inválida');
      item.ajustes.medida = comando.valor;
      return;
    default: {
      const { campo, valor } = comando;
      const nome = NOMES_NUMEROS[campo];
      if (!Number.isFinite(valor)) throw new ErroComando(`${nome}: número inválido`);
      if (MAIORES_QUE_ZERO.has(campo) ? valor <= 0 : valor < 0) {
        throw new ErroComando(MAIORES_QUE_ZERO.has(campo) ? `${nome} precisa ser maior que zero` : `${nome} não pode ficar abaixo de zero`);
      }
      if (campo === 'porPax') {
        const produto = item.produtoId === null ? undefined : indice.produtos.get(item.produtoId);
        if (produto && produto.quantidade.tipo !== 'porConvidados') {
          throw new ErroComando('Este item não usa quantidade por pessoa; ajuste a quantidade');
        }
      }
      item.ajustes[campo] = valor;
    }
  }
}

/** Total digitado → preço unitário = total ÷ quantidade de compra (seção 6.1). */
export function ajustarTotalItem(cardapio: Cardapio, itemId: string, total: number, { indice }: ContextoComando): void {
  if (!Number.isFinite(total) || total < 0) throw new ErroComando('O total não pode ficar abaixo de zero');
  const { secao, item } = acharItem(cardapio, itemId);
  const resultado = calcularSecao(secao, indice, tipoDoCardapio(cardapio, indice), cardapio.convidados ?? 0).itens.find(
    (i) => i.id === itemId,
  );
  if (!resultado) throw new ErroComando('Este item não está mais na base');
  if (!(resultado.compra > 0)) throw new ErroComando('Informe a quantidade antes do total');
  item.ajustes.precoUnitario = total / resultado.compra;
}

export function restaurarItem(cardapio: Cardapio, itemId: string, campo: keyof AjustesItem): void {
  delete acharItem(cardapio, itemId).item.ajustes[campo];
}
