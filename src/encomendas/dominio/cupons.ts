/**
 * Os cupons de desconto (pedido da dona de 04/11/2026): criados em Configurações › Cupons de desconto (só o
 * administrador) e usados pelo cliente na sacola e no Finalizar. O desconto é em porcentagem ou um valor fixo e vale SÓ
 * nos produtos: o frete entra inteiro. As regras: válido até (o fim do dia, no horário do buffet), pedido mínimo (o
 * subtotal dos produtos), limite de usos e ligado/desligado. Um cupom desligado é como um cupom que não existe.
 */
import { arredondar, formatarReais } from './dinheiro';
import { agoraNoBuffet } from './retirada';

export type TipoDeDesconto = 'porcentagem' | 'valor';
export const TIPOS_DE_DESCONTO: readonly TipoDeDesconto[] = ['porcentagem', 'valor'];
export const NOME_DO_TIPO_DE_DESCONTO: Record<TipoDeDesconto, string> = { porcentagem: 'Porcentagem', valor: 'Valor fixo' };

export interface Cupom {
  id: string;
  /** Sem espaços e em maiúsculas (`normalizarCodigo`): "natal10" e "NATAL10" são o mesmo cupom. */
  codigo: string;
  tipo: TipoDeDesconto;
  /** A porcentagem (até 100) ou o valor em reais, sempre maior que zero. */
  desconto: number;
  /** O último dia em que vale ('AAAA-MM-DD'); sem o campo, não vence. */
  validoAte?: string;
  /** O subtotal dos produtos a partir do qual vale; sem o campo, qualquer pedido. */
  pedidoMinimo?: number;
  /** Quantos pedidos podem usar; sem o campo, sem limite. */
  limiteDeUsos?: number;
  ativo: boolean;
  /**
   * Quantos pedidos já usaram (contado pelo servidor ao criar o pedido; cancelar o pedido devolve o uso e reabrir conta
   * de novo; a tela nunca muda).
   */
  usos: number;
}

/** O que o pedido guarda do cupom usado: o código e o desconto calculado na hora do pedido. */
export interface CupomDoPedido {
  codigo: string;
  desconto: number;
  /** No cupom de porcentagem, a porcentagem (o Resumo mostra "Cupom CÓDIGO (10%)", 06/11/2026); no de valor fixo, sem o campo. */
  porcentagem?: number;
}

/** O que o pedido guarda do cupom aplicado: o código, o desconto calculado e, no de porcentagem, a porcentagem. */
export const cupomDoPedido = (cupom: Cupom, desconto: number): CupomDoPedido => ({
  codigo: cupom.codigo,
  desconto,
  ...(cupom.tipo === 'porcentagem' && { porcentagem: cupom.desconto }),
});

/** O rótulo da linha do cupom no Resumo: "Cupom NATAL10" ou, no de porcentagem, "Cupom NATAL10 (10%)". */
export const rotuloDoCupom = (cupom: CupomDoPedido): string =>
  `Cupom ${cupom.codigo}${cupom.porcentagem !== undefined ? ` (${String(cupom.porcentagem).replace('.', ',')}%)` : ''}`;

export const MENSAGEM_CUPOM_NAO_ENCONTRADO = 'Cupom não encontrado.';
export const MENSAGEM_CUPOM_VENCIDO = 'Este cupom venceu.';
export const MENSAGEM_CUPOM_ESGOTADO = 'Este cupom já foi usado o número máximo de vezes.';
/** Em Configurações › Cupons de desconto: o código já é de outro cupom (sem diferença de maiúsculas nem espaços). */
export const MENSAGEM_CODIGO_REPETIDO = 'Já existe um cupom com esse código.';
export const mensagemDoPedidoMinimo = (valor: number) => `Este cupom vale para pedidos a partir de ${formatarReais(valor)}.`;

/** O código como fica guardado e como é comparado: sem espaços, em maiúsculas. */
export const normalizarCodigo = (texto: string): string => texto.replace(/\s+/g, '').toLocaleUpperCase('pt-BR');

/** O cupom com este código (sem diferença de maiúsculas). */
export function acharCupom(cupons: readonly Cupom[], codigo: string): Cupom | undefined {
  const procurado = normalizarCodigo(codigo);
  return procurado ? cupons.find((c) => normalizarCodigo(c.codigo) === procurado) : undefined;
}

/**
 * O desconto de um cupom num pedido com este subtotal dos produtos, conferido em `agora`; ou a recusa, com o texto que
 * o cliente lê. O desconto nunca passa do subtotal dos produtos.
 */
export function aplicarCupom(cupom: Cupom | undefined, subtotalDosProdutos: number, agora: Date): { desconto: number } | { recusa: string } {
  if (!cupom || !cupom.ativo) return { recusa: MENSAGEM_CUPOM_NAO_ENCONTRADO };
  if (cupom.validoAte && agoraNoBuffet(agora).data > cupom.validoAte) return { recusa: MENSAGEM_CUPOM_VENCIDO };
  if (cupom.limiteDeUsos !== undefined && cupom.usos >= cupom.limiteDeUsos) return { recusa: MENSAGEM_CUPOM_ESGOTADO };
  if (cupom.pedidoMinimo !== undefined && subtotalDosProdutos < cupom.pedidoMinimo) return { recusa: mensagemDoPedidoMinimo(cupom.pedidoMinimo) };
  const bruto = cupom.tipo === 'porcentagem' ? (subtotalDosProdutos * cupom.desconto) / 100 : cupom.desconto;
  return { desconto: arredondar(Math.min(Math.max(bruto, 0), subtotalDosProdutos)) };
}

/** O código já é de outro cupom (não o de `id`, o que está sendo editado)? */
export function codigoRepetido(codigo: string, id: string | undefined, guardados: readonly Cupom[]): boolean {
  const procurado = normalizarCodigo(codigo);
  return !!procurado && guardados.some((c) => c.id !== id && normalizarCodigo(c.codigo) === procurado);
}

const MENSAGEM_NAO_SALVOU = 'Não foi possível salvar.';
const numeroValido = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);
const DATA = /^\d{4}-\d{2}-\d{2}$/;

/**
 * O cupom pronto para guardar, ou o erro: o código normalizado, único e não vazio; o desconto maior que zero (a
 * porcentagem até 100); o pedido mínimo maior que zero; o limite de usos inteiro e maior que zero; a data no formato
 * 'AAAA-MM-DD'. Os usos são sempre os guardados (o cupom novo começa em zero).
 */
export function cupomParaGuardar(dados: Partial<Cupom> | undefined, guardados: readonly Cupom[]): { cupom: Cupom } | { erro: string } {
  const d = dados ?? {};
  const id = typeof d.id === 'string' && d.id ? d.id : '';
  const codigo = normalizarCodigo(typeof d.codigo === 'string' ? d.codigo : '');
  const tipo = d.tipo;
  if (!id || !codigo || !TIPOS_DE_DESCONTO.includes(tipo as TipoDeDesconto)) return { erro: MENSAGEM_NAO_SALVOU };
  if (codigoRepetido(codigo, id, guardados)) return { erro: MENSAGEM_CODIGO_REPETIDO };
  if (!numeroValido(d.desconto) || d.desconto <= 0) return { erro: 'Use um valor maior que zero.' };
  if (tipo === 'porcentagem' && d.desconto > 100) return { erro: MENSAGEM_NAO_SALVOU };
  if (d.pedidoMinimo !== undefined && (!numeroValido(d.pedidoMinimo) || d.pedidoMinimo <= 0)) return { erro: 'Use um valor maior que zero.' };
  if (d.limiteDeUsos !== undefined && (!Number.isInteger(d.limiteDeUsos) || d.limiteDeUsos <= 0)) return { erro: 'Use um número inteiro maior que zero.' };
  if (d.validoAte !== undefined && (typeof d.validoAte !== 'string' || !DATA.test(d.validoAte))) return { erro: MENSAGEM_NAO_SALVOU };
  const guardado = guardados.find((c) => c.id === id);
  return {
    cupom: {
      id,
      codigo,
      tipo: tipo as TipoDeDesconto,
      desconto: arredondar(d.desconto),
      ...(d.validoAte && { validoAte: d.validoAte }),
      ...(d.pedidoMinimo !== undefined && { pedidoMinimo: arredondar(d.pedidoMinimo) }),
      ...(d.limiteDeUsos !== undefined && { limiteDeUsos: d.limiteDeUsos }),
      ativo: d.ativo !== false,
      usos: guardado?.usos ?? 0,
    },
  };
}
