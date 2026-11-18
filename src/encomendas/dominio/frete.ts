/**
 * O frete pela distância (decisão da dona de 15/10/2026): o OpenRouteService mede o caminho pelas ruas, SÓ A IDA, do
 * endereço de saída das entregas até o endereço do cliente, e a conta abaixo dá o valor. Os valores da conta ficam em
 * Configurações › Frete (a dona muda sem mexer no código); os de fábrica (`REGRA_PADRAO_DO_FRETE`) e de onde vieram
 * estão em `docs/frete.md`.
 *
 *   valor = taxa de saída (já cobre os primeiros km) + km além dos incluídos × valor por km adicional
 *           × multiplicador do carro (quando a entrega é de carro)
 *           no mínimo o valor mínimo; arredondado PARA CIMA ao múltiplo escolhido (R$ 0,50)
 *   acima do limite de distância: não calcula, fica "Frete a Combinar"
 *
 * O pedido guarda o frete do momento em que foi feito (`FreteDoPedido`: a distância, o valor, a regra usada e quando).
 * Nada muda o frete de um pedido que já existe; pedidos de antes desta regra não têm o campo e continuam "A Combinar".
 *
 * Desde 04/11/2026 (pedido da dona), a tabela é a DO SISTEMA (`REGRA_PADRAO_DO_FRETE`), a mesma para todos os buffets e
 * travada: o que um buffet tenha gravado antes fica guardado, mas não vale. Ou o buffet escolhe o frete próprio: um valor
 * fixo para qualquer entrega, sem medir a distância (o pedido guarda o valor, sem distância e sem regra).
 */
import type { Endereco } from './contas';
import { arredondar } from './dinheiro';

export type VeiculoDoFrete = 'moto' | 'carro';
export const NOME_DO_VEICULO_DO_FRETE: Record<VeiculoDoFrete, string> = { moto: 'Moto', carro: 'Carro' };

/** Os números da conta. É esta parte que o pedido guarda (a "foto" da regra usada). */
export interface RegraDoFrete {
  /** R$ cobrados em toda entrega; já cobrem os primeiros `kmIncluidos` km. */
  taxaDeSaida: number;
  kmIncluidos: number;
  /** R$ por km além dos incluídos. */
  valorPorKm: number;
  /** R$; `null` = sem valor mínimo. */
  valorMinimo: number | null;
  /** km; acima disso o frete é combinado. `null` = sem limite. */
  limiteKm: number | null;
  /** Arredonda para cima ao múltiplo deste valor (R$ 0,50); 0 = só os centavos. */
  arredondarPara: number;
  /** O veículo das entregas: no carro, a conta é multiplicada por `multiplicadorDoCarro`. */
  veiculo: VeiculoDoFrete;
  multiplicadorDoCarro: number;
}

/** Frete do sistema (pela distância, com a tabela travada) ou frete próprio (um valor fixo por entrega). */
export type ModoDoFrete = 'sistema' | 'proprio';

/** O que o buffet configura: o modo, ligar ou não o cálculo, o valor fixo e de onde as entregas saem (a regra é a do sistema). */
export interface ConfiguracaoDoFrete extends RegraDoFrete {
  modo: ModoDoFrete;
  /** O valor fixo do frete próprio (R$, maior que zero); fica guardado também no modo sistema, para quando voltar a ele. */
  valorProprio?: number;
  /**
   * "Calcular Frete por Distância" (03/11/2026: LIGADO de fábrica; na prática só calcula quando o servidor tem a chave
   * do mapa). Desmarcado pelo buffet, toda entrega fica "Frete a Combinar" (o buffet combina pelo WhatsApp ao fechar o
   * pedido), sem nenhuma consulta ao mapa.
   */
  calcularPorDistancia: boolean;
  /** Endereço de Saída das Entregas. Vazio = o Endereço de Retirada (Configurações). */
  saida?: Endereco;
}

/**
 * Os valores de fábrica (proposta de 15/10/2026, com as fontes em `docs/frete.md`): R$ 12,00 até 4 km, R$ 2,00 por km
 * a mais, mínimo de R$ 12,00, até 30 km, arredondado para cima a R$ 0,50, entrega de carro (× 1,3).
 */
export const REGRA_PADRAO_DO_FRETE: ConfiguracaoDoFrete = {
  modo: 'sistema',
  calcularPorDistancia: true,
  taxaDeSaida: 12,
  kmIncluidos: 4,
  valorPorKm: 2,
  valorMinimo: 12,
  limiteKm: 30,
  arredondarPara: 0.5,
  veiculo: 'carro',
  multiplicadorDoCarro: 1.3,
};

/** A regra que vai para o pedido (sem o endereço de saída e sem o liga/desliga). */
export function regraDoPedido(c: ConfiguracaoDoFrete): RegraDoFrete {
  const { taxaDeSaida, kmIncluidos, valorPorKm, valorMinimo, limiteKm, arredondarPara, veiculo, multiplicadorDoCarro } = c;
  return { taxaDeSaida, kmIncluidos, valorPorKm, valorMinimo, limiteKm, arredondarPara, veiculo, multiplicadorDoCarro };
}

const numero = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/**
 * O que está errado na configuração (vazio = pode gravar). Desde 04/11/2026 a tabela é a do sistema (os números que
 * vierem não valem e não são conferidos); no frete próprio, o valor fixo precisa ser maior que zero.
 */
export function errosDaConfiguracaoDoFrete(c: Partial<ConfiguracaoDoFrete>): string[] {
  return c.modo === 'proprio' && !(numero(c.valorProprio) && c.valorProprio > 0) ? ['Use um valor maior que zero.'] : [];
}

/** Os números da regra que um buffet gravou antes de 04/11/2026: continuam guardados, mas não valem mais. */
const CAMPOS_DA_REGRA = ['taxaDeSaida', 'kmIncluidos', 'valorPorKm', 'valorMinimo', 'limiteKm', 'arredondarPara', 'veiculo', 'multiplicadorDoCarro'] as const;

/**
 * O que fica guardado: o modo, o valor fixo, a saída e, só quando o buffet desmarcou "Calcular frete por distância",
 * `desligadoPeloBuffet` (03/11/2026: o cálculo liga sozinho quando o servidor tem a chave do mapa). Os números de uma
 * regra gravada antes de 04/11/2026 (`anterior`) continuam lá, sem valer.
 */
export type ConfiguracaoDoFreteGuardada = Partial<RegraDoFrete> & { modo?: ModoDoFrete; valorProprio?: number; saida?: Endereco; desligadoPeloBuffet?: true };

export function configuracaoDoFreteParaGuardar(c: ConfiguracaoDoFrete, saida: Endereco | undefined, anterior?: Partial<ConfiguracaoDoFreteGuardada> | null): ConfiguracaoDoFreteGuardada {
  const antigos = Object.fromEntries(CAMPOS_DA_REGRA.filter((k) => anterior && k in anterior).map((k) => [k, anterior![k]])) as Partial<RegraDoFrete>;
  const modo = c.modo === 'proprio' ? 'proprio' : 'sistema';
  // no frete do sistema, sem um valor fixo válido vindo da tela, fica o guardado (vale quando voltar ao frete próprio)
  const valorProprio =
    numero(c.valorProprio) && c.valorProprio > 0
      ? arredondar(c.valorProprio)
      : modo === 'sistema' && numero(anterior?.valorProprio) && anterior.valorProprio > 0
        ? anterior.valorProprio
        : undefined;
  return {
    ...antigos,
    modo,
    ...(valorProprio !== undefined && { valorProprio }),
    ...(saida && { saida }),
    ...(c.calcularPorDistancia !== true && { desligadoPeloBuffet: true as const }),
  };
}

/**
 * A configuração guardada, completa: a regra é SEMPRE a do sistema (`REGRA_PADRAO_DO_FRETE`; o que estiver gravado de
 * antes não vale); sem `modo` (dado antigo) é o frete do sistema, e o frete próprio sem um valor válido também. O
 * cálculo vale ligado, a não ser que o buffet o tenha desmarcado depois de 03/11/2026; os campos antigos de
 * liga/desliga (`ligado`, de 15/10, e `calcularPorDistancia`, de 16/10, que vinha desligado) não valem mais.
 */
export function configuracaoDoFreteLida(guardada: Partial<ConfiguracaoDoFreteGuardada> | null | undefined): ConfiguracaoDoFrete {
  const { modo, valorProprio, saida, desligadoPeloBuffet } = guardada ?? {};
  const valorValido = numero(valorProprio) && valorProprio > 0;
  return {
    ...REGRA_PADRAO_DO_FRETE,
    modo: modo === 'proprio' && valorValido ? 'proprio' : 'sistema',
    ...(valorValido && { valorProprio }),
    calcularPorDistancia: desligadoPeloBuffet !== true,
    ...(saida && { saida }),
  };
}

/** Arredonda para cima ao múltiplo (0 = centavos). */
function paraCima(valor: number, multiplo: number): number {
  if (!(multiplo > 0)) return Math.ceil(arredondar(valor) * 100 - 1e-6) / 100;
  return arredondar(Math.ceil(valor / multiplo - 1e-9) * multiplo);
}

export type ContaDoFrete = { dentro: true; valor: number } | { dentro: false };

/** A conta do frete para a distância de ida (km). Acima do limite, `dentro: false`. */
export function valorDoFrete(distanciaKm: number, r: RegraDoFrete): ContaDoFrete {
  if (r.limiteKm !== null && distanciaKm > r.limiteKm) return { dentro: false };
  const adicionais = Math.max(0, distanciaKm - r.kmIncluidos);
  let valor = r.taxaDeSaida + adicionais * r.valorPorKm;
  if (r.veiculo === 'carro') valor *= r.multiplicadorDoCarro;
  if (r.valorMinimo !== null) valor = Math.max(valor, r.valorMinimo);
  return { dentro: true, valor: paraCima(valor, r.arredondarPara) };
}

/** Por que o frete ficou a combinar (o cliente lê o texto de `MENSAGEM_DO_MOTIVO`). */
export type MotivoDoFreteACombinar = 'desligado' | 'sem-servico' | 'sem-saida' | 'endereco-incompleto' | 'nao-encontrado' | 'sem-rota' | 'acima-do-limite' | 'falha' | 'muitas-consultas';

export const MENSAGEM_DO_MOTIVO: Record<MotivoDoFreteACombinar, string> = {
  desligado: 'A loja combina o frete pelo WhatsApp ao fechar o pedido.',
  'sem-servico': 'O frete será combinado pelo WhatsApp.',
  'sem-saida': 'O frete será combinado pelo WhatsApp.',
  'endereco-incompleto': 'Preencha CEP, endereço, número e cidade para calcular o frete.',
  'nao-encontrado': 'Não encontramos este endereço no mapa. Confira os dados ou siga com o frete a combinar.',
  'sem-rota': 'Não foi possível traçar o caminho até este endereço. O frete será combinado pelo WhatsApp.',
  'acima-do-limite': 'Este endereço fica além da área de entrega calculada. O frete será combinado pelo WhatsApp.',
  falha: 'Não foi possível calcular o frete agora. Você pode seguir com o frete a combinar.',
  'muitas-consultas': 'Muitas consultas de frete agora. Espere alguns minutos ou siga com o frete a combinar.',
};

/** O frete que a tela mostra antes de confirmar e que o pedido guarda. */
export type FreteDoPedido =
  // frete próprio (04/11/2026): calculado sem a distância e sem a regra, só com o valor fixo
  | { situacao: 'calculado'; valor: number; distanciaKm?: number; regra?: RegraDoFrete; calculadoEm: string }
  | { situacao: 'a-combinar'; motivo: MotivoDoFreteACombinar; distanciaKm?: number; calculadoEm: string };

/** O frete que entra no total (só o calculado). */
export const valorQueEntraNoTotal = (f: FreteDoPedido | undefined): number => (f?.situacao === 'calculado' ? f.valor : 0);

/** O endereço tem o necessário para buscar no mapa? (CEP com 8 números, rua, número e cidade.) */
export function enderecoCompletoParaOFrete(e: Partial<Endereco> | undefined): boolean {
  const t = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  return !!e && t(e.cep).replace(/\D/g, '').length === 8 && !!t(e.logradouro) && !!t(e.numero) && !!t(e.cidade);
}

/** O texto que vai para a busca no mapa: rua, número, bairro, cidade, UF, CEP e Brasil (sem complemento). */
export function textoParaOMapa(e: Endereco, comNumero = true): string {
  const t = (v: string | undefined) => (v ?? '').trim();
  const cep = t(e.cep).replace(/\D/g, '');
  const cepFormatado = cep.length === 8 ? `${cep.slice(0, 5)}-${cep.slice(5)}` : '';
  return [comNumero ? `${t(e.logradouro)}, ${t(e.numero)}` : t(e.logradouro), t(e.bairro), t(e.cidade), t(e.uf), cepFormatado, 'Brasil'].filter(Boolean).join(', ');
}

/** A chave do endereço para o cache: sem acentos, maiúsculas, espaços e pontuação (o mesmo endereço digitado de outro jeito). */
export function chaveDoEnderecoDoFrete(e: Endereco): string {
  const n = (v: string | undefined) =>
    (v ?? '')
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  return [n(e.cep).replace(/\s/g, ''), n(e.logradouro), n(e.numero), n(e.cidade), n(e.uf)].join('|');
}

/**
 * Quem mede a distância de ida pelas ruas (no servidor, o Google Maps ou o OpenRouteService, pelas chaves do ambiente; nos testes, um
 * medidor falso). `limitarPor`: a conta de quem pediu, para o limite de consultas por pessoa (sem ele, não limita).
 */
export interface MedidorDeDistancia {
  medir(origem: Endereco, destino: Endereco, opcoes?: { limitarPor?: string }): Promise<{ km: number } | { motivo: 'nao-encontrado' | 'sem-rota' | 'falha' | 'muitas-consultas' }>;
}

/** "4,3 km". */
export const textoDaDistancia = (km: number) => `${km.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} km`;

/**
 * Como o frete aparece nas telas e na comanda: o valor (com a distância de ida), "A Combinar" (calculado sem valor, ou
 * pedido de antes desta regra, sem o campo) ou "Sem Frete (Retirada)".
 */
export function textoDoFrete(f: FreteDoPedido | undefined, retirada = false, formatar: (v: number) => string = String): string {
  if (retirada) return 'Sem frete (retirada)';
  if (f?.situacao === 'calculado') return f.distanciaKm === undefined ? formatar(f.valor) : `${formatar(f.valor)} (${textoDaDistancia(f.distanciaKm)})`;
  return 'A combinar';
}

/** O servidor calculou outro frete do que a tela mostrou: a encomenda volta para o cliente conferir o total. */
export const MENSAGEM_FRETE_MUDOU = 'O valor do frete foi alterado. Confira o novo total e confirme novamente.';
