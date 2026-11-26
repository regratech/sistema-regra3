import { parteADefinir, pendenteDaParte, type ParteDaCompra } from '@/encomendas/dominio/compras';
import { lerNumero } from '@/encomendas/dominio/dinheiro';
import { mesmaGrandeza, UNIDADES, type Insumo } from '@/encomendas/dominio/insumos';
import { mensagemDaRegra } from '../producao/regras-da-producao';

// As regras e os textos da Lista de compras que não são componentes (os de compras-janelas.tsx e lista-de-compras.tsx).

/** As telas que ainda não vieram para o Regra+ abrem no sistema das Encomendas, em outra aba. */
export const ENDERECO_DOS_INSUMOS = 'https://menu.festasalva.com.br/adm/insumos';

export const numeroNoCampo = (n: number) => String(Number(n.toFixed(3))).replace('.', ',');
/** Texto digitado → número; o que não é número vai como está para a regra recusar (nunca vira "sem quantidade"). */
export const lerQuantidade = (texto: string) => lerNumero(texto) ?? Number.NaN;

/** A mensagem da regra (com as maiúsculas das telas) ou, numa falha qualquer, o aviso de sempre. */
export const mensagemDoErro = (erro: unknown, preservar: readonly string[] = []) => mensagemDaRegra(erro, 'Não foi possível salvar.', preservar);

/** Ainda há o que comprar desta parte (ou é um alerta com a quantidade a definir). */
export const partePendente = (p: ParteDaCompra) => pendenteDaParte(p) > 1e-3 || parteADefinir(p);

/** As unidades da mesma medida (g e kg; ml e L; und). Unidade fora da lista fica só ela. */
export const unidadesDaMedida = (unidade: string) => {
  const mesmas = UNIDADES.filter((u) => mesmaGrandeza(u, unidade));
  return mesmas.length ? [...mesmas] : [unidade];
};

/**
 * A unidade em que o total do item aparece e é editado: a do insumo do cadastro, quando todas as partes são da mesma
 * medida dele; senão, a da primeira parte, se todas forem da mesma medida. `null`: partes de medidas diferentes (não
 * dá para somar).
 */
export function unidadeDoTotal(partes: readonly ParteDaCompra[], insumo?: Pick<Insumo, 'unidade'>): string | null {
  if (!partes.length) return null;
  if (insumo && partes.every((p) => mesmaGrandeza(p.unidade, insumo.unidade))) return insumo.unidade;
  return partes.every((p) => mesmaGrandeza(p.unidade, partes[0].unidade)) ? partes[0].unidade : null;
}

/** "0,8", "800 g" ou "0,8 kg" → o número e a unidade (a do campo, quando não vem nenhuma). `null`: não é uma quantidade. */
export function lerQuantidadeComUnidade(texto: string, unidadeDoCampo: string, aceitas: readonly string[]): { quantidade: number; unidade: string } | null {
  const m = texto.trim().match(/^(-?[\d.,]+)\s*([A-Za-z]+)?$/);
  if (!m) return null;
  const quantidade = lerNumero(m[1]);
  const unidade = m[2] ? aceitas.find((u) => u.toLowerCase() === m[2].toLowerCase()) : unidadeDoCampo;
  return quantidade === null || !unidade ? null : { quantidade, unidade };
}
