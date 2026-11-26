import type { Cardapio } from './modelo';

/**
 * Cardápios prontos e propostas de clientes (design de 28/09/2026): o cardápio pronto (`uso: 'base'`) é montado
 * uma vez; cada cliente ganha uma cópia dele (`uso: 'cliente'`), com os dados do cliente. O pronto nunca muda
 * por causa da cópia, e mudar o pronto depois não mexe nas propostas já feitas.
 */

/** O que o nome automático da proposta diz enquanto a equipe não escreveu o cliente. */
export const SEM_CLIENTE = 'novo cliente';

/** Nome automático da proposta de um cliente: "{nome do pronto} — {cliente}". */
export const nomeDaProposta = (baseNome: string, cliente: string): string => `${baseNome} — ${cliente.trim() === '' ? SEM_CLIENTE : cliente.trim()}`;

/** Textos da proposta que guardam valores do cliente ou do cálculo do pronto: a cópia volta a calculá-los. */
const TEXTOS_DO_CLIENTE = new Set(['evento.linhaData', 'investimento.porPessoa', 'investimento.total', 'investimento.convidados']);
const textoDoCliente = (chave: string): boolean => TEXTOS_DO_CLIENTE.has(chave) || /^adicional\..+\.porPessoa$/.test(chave);

/** Só um cardápio pronto pode ser copiado para um cliente. */
export const MOTIVO_NAO_E_PRONTO = 'Só um cardápio pronto pode ser usado para um cliente';

/**
 * A proposta de um cliente, feita de um cardápio pronto: leva as partes, os itens, os custos e a proposta inteira
 * (modelo, textos, fotos, cores, logo); começa sem os dados do evento e sem o número de convidados (que é do cliente,
 * e obrigatório na proposta: decisão da dona, 29/09/2026), no passo 1, como rascunho, com o nome automático.
 */
export function copiarParaCliente(base: Cardapio, dados: { id: string; agora: string }): Cardapio {
  if (base.uso !== 'base') throw new Error(MOTIVO_NAO_E_PRONTO);
  const { ultimoCalculo: _doPronto, ...copia } = structuredClone(base);
  return {
    ...copia,
    id: dados.id,
    nome: nomeDaProposta(base.nome, ''),
    uso: 'cliente',
    baseId: base.id,
    baseNome: base.nome,
    criadoEm: dados.agora,
    atualizadoEm: dados.agora,
    etapa: 1,
    fluxo: 3,
    status: 'rascunho',
    convidados: null,
    evento: {},
    proposta: {
      ...copia.proposta,
      textos: Object.fromEntries(Object.entries(copia.proposta.textos).filter(([chave]) => !textoDoCliente(chave))),
    },
  };
}
