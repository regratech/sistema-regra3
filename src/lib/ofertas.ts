// As contas de data da tabela de ofertas (Configurações, Grupos de acesso,
// Ofertas). Separadas da tela para o teste pegar o dia errado antes do cliente.
//
// Tudo em DIA de Brasília (aaaa-mm-dd), nunca `new Date('2026-09-30')`: essa
// forma é lida como meia-noite UTC e vira 29/09 no Brasil. O vencimento vale até
// o fim do dia, a mesma regra de `calendario.guru_fim_do_vencimento` e do "vale
// até" dos vínculos manuais (`fimDoDiaEmSP`).
import { differenceInCalendarDays, parseISO } from 'date-fns';
import { fimDoDiaEmSP } from '@/lib/permissoes';
import type { PreviaDaOferta } from '@/lib/guru-admin';

/** Hoje, em Brasília, como aaaa-mm-dd. */
export function hojeEmSP(agora: Date = new Date()): string {
  const [dia, mes, ano] = new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric',
  }).format(agora).split('/');
  return `${ano}-${mes}-${dia}`;
}

export type SituacaoDaOferta = 'sem_vencimento' | 'vencida' | 'vence_em_breve' | 'vigente';

/** Quantos dias antes do vencimento a oferta passa a "vence em breve". */
export const DIAS_DE_AVISO = 30;

/**
 * A situação pelo vencimento. No próprio dia do vencimento a oferta ainda vale
 * (vence no fim do dia), então só é "vencida" do dia seguinte em diante.
 */
export function situacaoDaOferta(vencimento: string | null | undefined, hoje: string): SituacaoDaOferta {
  if (!vencimento) return 'sem_vencimento';
  const faltam = differenceInCalendarDays(parseISO(vencimento), parseISO(hoje));
  if (faltam < 0) return 'vencida';
  if (faltam <= DIAS_DE_AVISO) return 'vence_em_breve';
  return 'vigente';
}

/** Dias até o vencimento, contando hoje como zero. null sem vencimento. */
export function diasParaVencer(vencimento: string | null | undefined, hoje: string): number | null {
  if (!vencimento) return null;
  return differenceInCalendarDays(parseISO(vencimento), parseISO(hoje));
}

/**
 * A oferta vendeu depois de vencer: alguém pagou e não vai ter acesso. Acontece
 * quando a oferta continua à venda na plataforma depois da data digitada aqui.
 */
export function vendeuDepoisDoVencimento(
  vencimento: string | null | undefined,
  ultimaVendaPaga: string | null | undefined,
): boolean {
  if (!vencimento || !ultimaVendaPaga) return false;
  return new Date(ultimaVendaPaga).getTime() > new Date(fimDoDiaEmSP(vencimento)).getTime();
}

/**
 * Até quantos dias depois de criada uma oferta sem vendas ganha o selo "Nova".
 * O banco usa o mesmo número (calendario.guru_oferta_nova): mudou lá, muda aqui.
 */
export const DIAS_DE_OFERTA_NOVA = 30;

/**
 * A oferta da busca no Guru que nunca vendeu só fica na lista se foi criada lá
 * nos últimos tantos dias (ou se já tem grupo ou vencimento). Quem corta é o
 * banco (calendario.guru_oferta_recente, migração 20261006170000); aqui o
 * número só vai para a explicação da tela. Mudou lá, muda aqui.
 */
export const DIAS_DE_OFERTA_RECENTE = 60;

/** O pedaço da oferta que diz se ela já vendeu e quando nasceu. */
interface OrigemDaOferta {
  sem_vendas?: boolean | null;
  vendas_como_item?: number | null;
  fonte?: string | null;
  ativa?: boolean | null;
  criada_na_plataforma?: string | null;
  alterada_na_plataforma?: string | null;
  adicionada_em?: string | null;
}

/**
 * A data que vale para a oferta sem venda (selo "Nova" e "Lançadas por
 * último"): a da CRIAÇÃO na plataforma. Sem ela, a data em que a linha entrou
 * aqui (Kirvano pelo link, linha nascida de gravação), MENOS na oferta que
 * veio da busca no Guru: lá a falta da data é defeito da leitura e cair para a
 * entrada marcaria como nova toda oferta antiga na primeira busca.
 *
 * A data de ALTERAÇÃO no Guru não conta (decisão do dono de 06/10/2026): na
 * primeira busca as 71 ofertas ativas sem venda vieram todas alteradas em
 * outubro de 2026, criadas entre 2023 e setembro, e todas ganhariam o selo.
 * Oferta antiga relançada aparece depois da primeira venda ou quando ganha
 * grupo pela tela.
 *
 * É a mesma conta do banco (calendario.guru_oferta_nova, migração
 * 20261006170000), que decide as "ofertas novas" do aviso do botão
 * Atualizar ofertas: o aviso só nomeia o que a tela marca e põe no topo.
 */
export function dataDaOferta(o: OrigemDaOferta): string | null {
  const criada = o.criada_na_plataforma;
  if (criada && Number.isFinite(new Date(criada).getTime())) return criada;
  return o.fonte === 'api' ? null : (o.adicionada_em ?? null);
}

/**
 * A oferta não vendeu de jeito nenhum: nem venda própria nem como item de
 * outra compra. A venda como item (order bump do Kirvano) não tem linha em
 * `guru_vendas` e foi por isso que o bump kirvano:50db6f54, com 2 compradores
 * parados, aparecia como "sem vendas" e "Nova" (crítica de 05/10/2026).
 */
export function semNenhumaVenda(o: OrigemDaOferta): boolean {
  return o.sem_vendas === true && !(Number(o.vendas_como_item ?? 0) > 0);
}

/**
 * Oferta "Nova": sem nenhuma venda, ativa e com a data de `dataDaOferta` há no
 * máximo DIAS_DE_OFERTA_NOVA dias, contados em dia de Brasília como o resto
 * deste arquivo. Data no futuro também conta como nova. A desativada no Guru
 * (que só fica na lista com grupo ou vencimento) não é nova.
 */
export function ehOfertaNova(o: OrigemDaOferta, hoje: string): boolean {
  if (!semNenhumaVenda(o) || o.ativa === false) return false;
  const data = dataDaOferta(o);
  if (!data) return false;
  const dia = diaEmSP(data);
  if (!dia) return false;
  return differenceInCalendarDays(parseISO(hoje), parseISO(dia)) <= DIAS_DE_OFERTA_NOVA;
}

export type OrdemDasOfertas = 'lancamento' | 'ultima_venda' | 'nome' | 'vencimento' | 'grupo';

export interface OpcoesDaOrdem {
  /** O sentido contrário ao natural de cada ordem (o segundo clique no cabeçalho). */
  invertida?: boolean;
  /** O nome de cada grupo, para ordenar pela coluna Grupo de acesso. */
  nomeDoGrupo?: (id: string) => string;
}

/**
 * Ordena a lista de ofertas (sem mexer na original).
 *
 * Desde 05/10/2026 a API do Guru dá a data de criação da oferta (buscada pela
 * Edge Function guru-ofertas, migração 20261005200000); o Kirvano não tem API
 * de ofertas e a oferta dele adicionada pelo link fica com a data em que
 * entrou aqui. Nas vendidas, o retrato de quando a oferta começou a valer
 * continua sendo a primeira venda paga. No sentido natural:
 *   lancamento    as ofertas NOVAS (ehOfertaNova) no topo, da mais recente para
 *                 a mais antiga, para o dono escolher o grupo antes de abrir as
 *                 vendas; depois a primeira venda paga, a mais recente primeiro
 *                 (as lançadas por último) e a sem venda pela data de
 *                 `dataDaOferta`
 *   ultima_venda  última venda paga, a mais recente primeiro: o que está vendendo
 *   nome          de A a Z
 *   vencimento    o que vence hoje ou depois, do mais próximo ao mais longe;
 *                 depois as vencidas, da que venceu por último à mais antiga
 *   grupo         pelo nome do grupo, de A a Z
 * Invertida, cada uma vai no sentido contrário (o vencimento, do mais distante
 * ao mais antigo) e as novas não têm lugar reservado. Em qualquer sentido,
 * quem não tem o dado vai para o fim: sem vencimento, sem grupo, sem venda na
 * ordem da última venda. Oferta que nunca teve venda paga cai para a última
 * venda qualquer (boleto expirado, cartão recusado), depois para a data de
 * `dataDaOferta` e, sem nada, vai para o fim. O nome é o que a tela mostra
 * (o da oferta, senão o do produto, senão o código): a oferta sem nome não
 * vai para o fim na ordem de A a Z.
 */
export function ordenarOfertas<T extends {
  primeira_venda_paga?: string | null; ultima_venda_paga?: string | null;
  ultima_venda?: string | null; data_vencimento?: string | null; nome?: string | null;
  produto_nome?: string | null; oferta_id?: string | null;
  group_id?: string | null;
} & OrigemDaOferta>(lista: T[], ordem: OrdemDasOfertas, hoje: string = hojeEmSP(), opcoes: OpcoesDaOrdem = {}): T[] {
  const { invertida = false, nomeDoGrupo } = opcoes;
  const instante = (iso: string | null | undefined) => (iso ? new Date(iso).getTime() : null);
  const nomeNaTela = (o: T) => (o.nome || o.produto_nome || o.oferta_id || '').trim();
  const porNome = (a: T, b: T) => nomeNaTela(a).localeCompare(nomeNaTela(b), 'pt-BR');
  // As novas vão para o topo só na ordem de lançamento, no sentido natural.
  const novas = ordem === 'lancamento' && !invertida
    ? new Set(lista.filter((o) => ehOfertaNova(o, hoje)))
    : null;
  const chave = (o: T): number | string | null => {
    switch (ordem) {
      case 'lancamento':
        return instante(o.primeira_venda_paga) ?? instante(o.ultima_venda) ?? instante(dataDaOferta(o));
      case 'ultima_venda': return instante(o.ultima_venda_paga) ?? instante(o.ultima_venda);
      case 'nome': return nomeNaTela(o) || null;
      case 'vencimento': return o.data_vencimento ?? null;
      case 'grupo': return o.group_id ? (nomeDoGrupo?.(o.group_id) || o.group_id) : null;
    }
  };
  const compara = (ka: number | string, kb: number | string) =>
    (typeof ka === 'string' && typeof kb === 'string' ? ka.localeCompare(kb, 'pt-BR') : ka < kb ? -1 : ka > kb ? 1 : 0);
  // Faixa do vencimento no sentido natural: 0 vence hoje ou depois, 1 já venceu.
  const faixa = (o: T) => (o.data_vencimento && o.data_vencimento >= hoje ? 0 : 1);
  const decrescente = (ordem === 'lancamento' || ordem === 'ultima_venda') !== invertida;

  return [...lista].sort((a, b) => {
    if (novas && novas.has(a) !== novas.has(b)) return novas.has(a) ? -1 : 1;
    const ka = chave(a);
    const kb = chave(b);
    if (ka == null && kb == null) return porNome(a, b);
    if (ka == null) return 1;
    if (kb == null) return -1;
    if (ordem === 'vencimento') {
      if (invertida) return compara(kb, ka) || porNome(a, b);
      if (faixa(a) !== faixa(b)) return faixa(a) - faixa(b);
      // A vencer: o mais próximo primeiro. Vencidas: a que venceu por último.
      return (faixa(a) === 0 ? compara(ka, kb) : compara(kb, ka)) || porNome(a, b);
    }
    return (decrescente ? compara(kb, ka) : compara(ka, kb)) || porNome(a, b);
  });
}

/** O dia de um instante gravado, em Brasília (aaaa-mm-dd). */
export function diaEmSP(instante: string | null | undefined): string {
  return instante ? hojeEmSP(new Date(instante)) : '';
}

/** aaaa-mm-dd como dd/MM/aaaa, sem passar por Date (nada de fuso). */
export function diaNaTela(dia: string | null | undefined): string {
  if (!dia) return '';
  const [a, m, d] = dia.slice(0, 10).split('-');
  return a && m && d ? `${d}/${m}/${a}` : '';
}

/**
 * A mudança só grava depois de uma confirmação quando TIRA ou ENCURTA o acesso
 * de alguém que tem acesso hoje, ou quando põe um vencimento que JÁ PASSOU numa
 * oferta com compradores.
 *
 * Desde 16/09/2026 a tabela de ofertas grava na hora (pedido do dono: "ao
 * colocar a data já deve valer"). A confirmação ficou para o clique errado que
 * deixa cliente pagante sem acesso: agora (as contas) ou assim que as compras
 * virarem conta (a data no passado, que hoje é quase sempre o ano errado, e
 * ninguém tem conta pelas compras ainda). Uma data futura grava direto, com o
 * Desfazer no aviso.
 */
export function pedeConfirmacao(p: PreviaDaOferta): boolean {
  return p.contas_perdem_agora > 0
    || p.contas_encurtam > 0
    || (p.muda_vencimento && p.ja_vencida && p.compradores_sem_acesso_pela_data > 0);
}
