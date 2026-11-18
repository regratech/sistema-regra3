/**
 * As avaliações dos pedidos (pedido da dona de 12/11/2026, como no iFood): o cliente dá de 1 a 5 estrelas ao PEDIDO,
 * com um comentário opcional, só depois de o pedido ser entregue ou retirado (a situação final "Entregue"), uma vez só
 * por pedido e sem editar depois. A avaliação fica guardada no próprio pedido (`Pedido.avaliacao`). A loja mostra a
 * média e a quantidade perto do nome e a lista das visíveis (estrelas, comentário, só o PRIMEIRO nome do cliente, a
 * data e a resposta pública da loja). O administrador da loja vê todas, responde em público e esconde ou mostra cada
 * uma: a escondida não conta na média e não é pública.
 *
 * O servidor confere tudo (`server/politica.ts` e `src/dados/repositorios-avaliacoes.ts`): o pedido é da conta da
 * sessão, está na situação final, a nota é inteira de 1 a 5 e o comentário é texto simples de até 500 letras.
 */
import { arredondar } from './dinheiro';
import { observacoesLimpas, type Pedido } from './pedidos';

export const NOTA_MINIMA = 1;
export const NOTA_MAXIMA = 5;
export const MAXIMO_DO_COMENTARIO = 500;
export const MAXIMO_DA_RESPOSTA = 500;

export interface RespostaDaLoja {
  texto: string;
  em: string;
}

/** A avaliação guardada no pedido. */
export interface AvaliacaoDoPedido {
  /** De 1 a 5 estrelas (inteira). */
  nota: number;
  /** Texto simples, até 500 letras; sem o campo, o cliente não comentou. */
  comentario?: string;
  em: string;
  /** O administrador escondeu: fora da loja e da média. */
  escondida?: boolean;
  /** A resposta pública da loja. */
  resposta?: RespostaDaLoja;
}

/** Uma avaliação como a loja mostra a qualquer visitante: nada do pedido, só o primeiro nome. */
export interface AvaliacaoPublica {
  nota: number;
  comentario?: string;
  cliente: string;
  em: string;
  resposta?: RespostaDaLoja;
}

export interface AvaliacoesDaLoja {
  /** A média das visíveis com a nota inicial da loja (`mediaDaLoja`), com uma casa; sem nenhuma, 4. */
  media: number;
  total: number;
  /** Da mais nova para a mais antiga. */
  avaliacoes: AvaliacaoPublica[];
}

/** Uma avaliação na tela do administrador: o pedido (número e nome completo) e a avaliação inteira. */
export interface AvaliacaoNoAdm {
  pedidoId: string;
  numero: number;
  cliente: string;
  avaliacao: AvaliacaoDoPedido;
}

export const MENSAGEM_NOTA_INVALIDA = 'Escolha de 1 a 5 estrelas.';
export const MENSAGEM_COMENTARIO_LONGO = `O comentário pode ter até ${MAXIMO_DO_COMENTARIO} letras.`;
export const MENSAGEM_RESPOSTA_LONGA = `A resposta pode ter até ${MAXIMO_DA_RESPOSTA} letras.`;
export const MENSAGEM_PEDIDO_AINDA_NAO_FINALIZADO = 'O pedido só pode ser avaliado depois de entregue ou retirado.';
export const MENSAGEM_AVALIACAO_JA_FEITA = 'Este pedido já foi avaliado.';
export const MENSAGEM_PEDIDO_SEM_AVALIACAO = 'Este pedido ainda não foi avaliado.';
export const MENSAGEM_AVALIACOES_DESLIGADAS = 'Esta loja não está recebendo avaliações.';

/**
 * As avaliações são opcionais em cada loja (pedido da dona de 13/11/2026): a chave fica na configuração da loja
 * (`avaliacoesLigadas`). Sem o campo (as lojas de antes e as novas), desligadas: a vitrine não mostra as estrelas nem a
 * página "Avaliações", o cliente não avalia e o servidor recusa a avaliação nova.
 */
export const avaliacoesLigadasDe = (valor: unknown): boolean => valor === true;

/**
 * Toda loja começa com 4 estrelas (pedido da dona de 13/11/2026): a nota inicial conta como uma avaliação na média,
 * mas nunca na quantidade mostrada (que é só a das avaliações de verdade).
 */
export const NOTA_INICIAL_DA_LOJA = 4;

/** A média mostrada, com uma casa: (4 + a soma das notas visíveis) / (1 + quantas são). */
export function mediaDaLoja(notas: readonly number[]): number {
  const soma = notas.reduce((s, n) => s + n, NOTA_INICIAL_DA_LOJA);
  return Math.round((soma / (notas.length + 1)) * 10) / 10;
}

/** O pedido conta para as avaliações (fora da lixeira, não cancelado, não é de teste)? */
const contaNasAvaliacoes = (p: Pick<Pedido, 'excluidoEm' | 'cancelamento' | 'teste'>) => !p.excluidoEm && !p.cancelamento && !p.teste;

/** O cliente pode avaliar agora: o pedido chegou à situação final (entregue ou retirado) e ainda não tem avaliação. */
export function podeAvaliar(p: Pick<Pedido, 'situacaoDaEntrega' | 'avaliacao' | 'excluidoEm' | 'cancelamento' | 'teste'>): boolean {
  return contaNasAvaliacoes(p) && p.situacaoDaEntrega === 'Entregue' && !p.avaliacao;
}

/** O texto como fica guardado (o mesmo da observação do pedido): texto simples, sem caracteres de controle; vazio = sem texto. */
export function textoLimpo(texto: unknown, maximo: number, mensagem: string): string | undefined {
  if (texto === undefined || texto === null) return undefined;
  if (typeof texto !== 'string') throw new Error(mensagem);
  const limpo = observacoesLimpas(texto);
  if (limpo && limpo.length > maximo) throw new Error(mensagem);
  return limpo;
}

/** A avaliação nova do pedido, conferida (a nota, o comentário, a situação final e uma vez só); senão, o erro com o motivo. */
export function avaliacaoNova(p: Pedido, nota: unknown, comentario: unknown, agora: Date): AvaliacaoDoPedido {
  if (p.avaliacao) throw new Error(MENSAGEM_AVALIACAO_JA_FEITA);
  if (!podeAvaliar(p)) throw new Error(MENSAGEM_PEDIDO_AINDA_NAO_FINALIZADO);
  if (typeof nota !== 'number' || !Number.isInteger(nota) || nota < NOTA_MINIMA || nota > NOTA_MAXIMA) throw new Error(MENSAGEM_NOTA_INVALIDA);
  const texto = textoLimpo(comentario, MAXIMO_DO_COMENTARIO, MENSAGEM_COMENTARIO_LONGO);
  return { nota, ...(texto && { comentario: texto }), em: agora.toISOString() };
}

/** O primeiro nome, com a primeira letra maiúscula ("Cliente" sem nome). */
export function primeiroNome(nomeCompleto: string | undefined): string {
  const primeiro = (nomeCompleto ?? '').trim().split(/\s+/)[0] ?? '';
  if (!primeiro) return 'Cliente';
  return primeiro.charAt(0).toLocaleUpperCase('pt-BR') + primeiro.slice(1).toLocaleLowerCase('pt-BR');
}

const maisNovaPrimeiro = (a: { em: string }, b: { em: string }) => b.em.localeCompare(a.em);

/** As avaliações visíveis da loja, a média e a quantidade (o que qualquer visitante vê). */
export function avaliacoesDaLoja(pedidos: readonly Pedido[]): AvaliacoesDaLoja {
  const visiveis = pedidos.filter((p) => contaNasAvaliacoes(p) && p.avaliacao && !p.avaliacao.escondida);
  const avaliacoes = visiveis
    .map((p): AvaliacaoPublica => {
      const a = p.avaliacao!;
      return { nota: a.nota, ...(a.comentario && { comentario: a.comentario }), cliente: primeiroNome(p.dados?.nomeCompleto), em: a.em, ...(a.resposta && { resposta: a.resposta }) };
    })
    .sort(maisNovaPrimeiro);
  return { media: mediaDaLoja(avaliacoes.map((a) => a.nota)), total: avaliacoes.length, avaliacoes };
}

/** Todas as avaliações para o administrador (as escondidas também), da mais nova para a mais antiga. */
export function avaliacoesNoAdm(pedidos: readonly Pedido[]): AvaliacaoNoAdm[] {
  return pedidos
    .filter((p) => contaNasAvaliacoes(p) && p.avaliacao)
    .map((p) => ({ pedidoId: p.id, numero: p.numero, cliente: p.dados?.nomeCompleto ?? '', avaliacao: p.avaliacao! }))
    .sort((a, b) => maisNovaPrimeiro(a.avaliacao, b.avaliacao));
}

/** "4,5" (sempre uma casa). */
export const mediaEmTexto = (media: number) => arredondar(media).toFixed(1).replace('.', ',');

/** "1 avaliação", "12 avaliações". */
export const textoDasAvaliacoes = (n: number) => `${n} ${n === 1 ? 'avaliação' : 'avaliações'}`;
