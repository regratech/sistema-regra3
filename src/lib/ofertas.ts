// As contas de data e de validade da tabela de ofertas (Configurações, Grupos
// de acesso, Ofertas). Separadas da tela para o teste pegar o dia errado antes
// do cliente.
//
// Tudo em DIA de Brasília (aaaa-mm-dd), nunca `new Date('2026-09-30')`: essa
// forma é lida como meia-noite UTC e vira 29/09 no Brasil.
//
// VALIDADE EM DIAS (pedido 9 do dono, 06/10/2026). A data fixa da oferta, que
// cortava o acesso de todo mundo no mesmo dia (15/09/2026), saiu. A oferta tem
// uma validade em dias contada da COMPRA de cada pessoa, e o dia da compra é o
// primeiro: com 30 dias, quem comprou em 01/10 (a qualquer hora, inclusive
// 23:50) tem acesso até o fim do dia 30/10 e quem comprou em 02/10, até 31/10.
// O fim é 23:59:59.999 de Brasília do último dia, a mesma conta do banco
// (`calendario.guru_fim_da_compra`, migração 20261006230000) e do processador
// de vendas. Aqui ela só serve para a tela dizer "quem comprar hoje tem acesso
// até": quem grava o fim de cada compra é o banco.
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

/**
 * O teto da validade digitada na tela: 10 anos, mais do que qualquer oferta
 * vende. O banco aceita até 36.500 (guru_oferta_salvar), só para a conta de
 * data não estourar: o teto daqui é mais curto de propósito, contra o zero a
 * mais digitado sem querer.
 */
export const MAX_DIAS_DE_VALIDADE = 3650;

/**
 * O último dia de acesso (aaaa-mm-dd, em Brasília) de quem comprou em `compra`
 * uma oferta com `dias` de validade. O dia da compra é o primeiro: 30 dias a
 * partir de 01/10 vão até 30/10, e 1 dia é só o dia da compra.
 *
 * `compra` é o instante da compra (ISO ou Date), lido no dia de Brasília: 23:30
 * de 30/10 em Brasília já é 31/10 em UTC e conta como 30/10. Um dia sozinho
 * (aaaa-mm-dd) vale como ele mesmo.
 */
export function ultimoDiaDeAcesso(compra: string | Date, dias: number): string {
  const dia = typeof compra === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(compra) ? compra : hojeEmSP(new Date(compra));
  const [a, m, d] = dia.split('-').map(Number);
  // Meio-dia UTC: somar dias nunca cruza a virada por causa de fuso.
  return new Date(Date.UTC(a, m - 1, d + dias - 1, 12)).toISOString().slice(0, 10);
}

/**
 * O fim do acesso de uma compra: 23:59:59.999 de Brasília do último dia. null
 * sem validade (o acesso não vence).
 */
export function fimDoAcessoDaCompra(compra: string | Date, dias: number | null | undefined): string | null {
  return dias == null ? null : fimDoDiaEmSP(ultimoDiaDeAcesso(compra, dias));
}

/** "1 dia", "30 dias" ou "sem prazo". */
export function textoDosDias(dias: number | null | undefined): string {
  if (dias == null) return 'sem prazo';
  return dias === 1 ? '1 dia' : `${dias.toLocaleString('pt-BR')} dias`;
}

/**
 * O que foi digitado no campo da validade. Vazio é "sem prazo"; senão, um
 * número inteiro de 1 a MAX_DIAS_DE_VALIDADE. Zero à esquerda não atrapalha.
 */
export function lerDiasDeValidade(texto: string): { dias: number | null; erro: string | null } {
  const t = texto.trim();
  if (!t) return { dias: null, erro: null };
  const dias = /^\d+$/.test(t) ? Number(t) : NaN;
  if (!Number.isInteger(dias) || dias < 1 || dias > MAX_DIAS_DE_VALIDADE) {
    return {
      dias: null,
      erro: `A validade é um número de dias de 1 a ${MAX_DIAS_DE_VALIDADE.toLocaleString('pt-BR')}. Deixe vazio para o acesso não vencer.`,
    };
  }
  return { dias, erro: null };
}

/**
 * Oferta com grupo precisa de prazo (pedido do dono de 07/10/2026): sem ele o
 * acesso que a oferta dá nunca vence. Vale para a oferta que ganha grupo e
 * para a que perde o prazo tendo grupo; tirar o grupo é sempre livre.
 *
 * O grupo que não libera tela nenhuma (o "Nenhum", sem funcionalidades) não
 * precisa de prazo: não há acesso para vencer (o dono, no mesmo dia: "Nenhum,
 * teoricamente não precisa de prazo"). `liberaAlgo` diz se o grupo libera
 * alguma tela; sem ela, todo grupo conta como liberando, o lado seguro.
 */
export function grupoSemPrazo(
  campos: { group_id: string | null; duracao_dias: number | null },
  liberaAlgo: (groupId: string) => boolean = () => true,
): boolean {
  return campos.group_id != null && campos.duracao_dias == null && liberaAlgo(campos.group_id);
}

/**
 * Se o grupo libera alguma tela: tem ao menos uma funcionalidade. O grupo que
 * ainda não chegou na lista conta como liberando (pede o prazo, o lado seguro).
 */
export function grupoLiberaAlgo(
  grupos: ReadonlyArray<{ id: string; features?: readonly string[] | null }>,
  groupId: string,
): boolean {
  const grupo = grupos.find((g) => g.id === groupId);
  return !grupo || (grupo.features?.length ?? 0) > 0;
}

export const AVISO_GRUPO_SEM_PRAZO =
  'Oferta com grupo precisa de prazo. Para deixar sem prazo, tire o grupo antes.';

/**
 * A validade nova corta mais gente que a de antes: põe prazo numa oferta que
 * não tinha ou diminui os dias. Aumentar ou tirar o prazo só amplia.
 */
export function validadeEncurta(antes: number | null | undefined, depois: number | null | undefined): boolean {
  return depois != null && (antes == null || depois < antes);
}

/**
 * Até quantos dias depois de criada uma oferta sem vendas ganha o selo "Nova".
 * O banco usa o mesmo número (calendario.guru_oferta_nova): mudou lá, muda aqui.
 */
export const DIAS_DE_OFERTA_NOVA = 30;

/**
 * A oferta da busca no Guru que nunca vendeu só fica na lista se foi criada lá
 * nos últimos tantos dias (ou se já tem grupo ou validade). Quem corta é o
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
 * (que só fica na lista com grupo ou validade) não é nova.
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
 *   vencimento    pela validade em dias, a mais curta primeiro (a chave ficou
 *                 com o nome de quando a oferta tinha data de vencimento)
 *   grupo         pelo nome do grupo, de A a Z
 * Invertida, cada uma vai no sentido contrário (a validade, da mais longa à
 * mais curta) e as novas não têm lugar reservado. Em qualquer sentido, quem
 * não tem o dado vai para o fim: sem prazo, sem grupo, sem venda na ordem da
 * última venda. Oferta que nunca teve venda paga cai para a última
 * venda qualquer (boleto expirado, cartão recusado), depois para a data de
 * `dataDaOferta` e, sem nada, vai para o fim. O nome é o que a tela mostra
 * (o da oferta, senão o do produto, senão o código): a oferta sem nome não
 * vai para o fim na ordem de A a Z.
 */
export function ordenarOfertas<T extends {
  primeira_venda_paga?: string | null; ultima_venda_paga?: string | null;
  ultima_venda?: string | null; duracao_dias?: number | null; nome?: string | null;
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
      case 'vencimento': return o.duracao_dias ?? null;
      case 'grupo': return o.group_id ? (nomeDoGrupo?.(o.group_id) || o.group_id) : null;
    }
  };
  const compara = (ka: number | string, kb: number | string) =>
    (typeof ka === 'string' && typeof kb === 'string' ? ka.localeCompare(kb, 'pt-BR') : ka < kb ? -1 : ka > kb ? 1 : 0);
  const decrescente = (ordem === 'lancamento' || ordem === 'ultima_venda') !== invertida;

  return [...lista].sort((a, b) => {
    if (novas && novas.has(a) !== novas.has(b)) return novas.has(a) ? -1 : 1;
    const ka = chave(a);
    const kb = chave(b);
    if (ka == null && kb == null) return porNome(a, b);
    if (ka == null) return 1;
    if (kb == null) return -1;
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
 * de alguém que tem acesso hoje, quando a validade nova (mais curta que a de
 * antes, ou a primeira) deixa sem acesso quem comprou e ainda não tem conta, ou
 * quando devolve o grupo a uma conta que está sem ele apesar da compra (quase
 * sempre, alguém tirou à mão).
 *
 * Desde 16/09/2026 a tabela de ofertas grava na hora (pedido do dono: "ao
 * colocar a data já deve valer"). A confirmação ficou para o clique errado que
 * deixa cliente pagante sem acesso: agora (as contas) ou assim que as compras
 * virarem conta (os compradores cujo prazo, pela validade nova, já acabou). E,
 * desde a revisão de 06/10/2026, para o efeito escondido de desfazer o grupo
 * que um admin tirou à mão. Aumentar a validade ou tirar o prazo só amplia e
 * grava direto, com o Desfazer no aviso.
 *
 * `diasAntes` é a validade que a tela mostra como gravada; a que o banco
 * informa na prévia (`duracao_dias_antes`) ganha dela quando vem.
 */
export function pedeConfirmacao(p: PreviaDaOferta, diasAntes: number | null): boolean {
  return p.contas_perdem_agora > 0
    || p.contas_encurtam > 0
    || (p.contas_voltam_sem_vinculo ?? 0) > 0
    || cortaQuemComprou(p, diasAntes);
}

/**
 * Quantos compradores ESTA mudança deixa com o prazo acabado: os de depois
 * menos os que já estavam assim pela validade de agora, quando o banco informa
 * (`compradores_prazo_acabado_antes`). Sem a chave, todos os de depois.
 */
export function compradoresCortados(p: PreviaDaOferta): number {
  if (p.compradores_prazo_acabado_antes === undefined) return p.compradores_prazo_acabado;
  return Math.max(0, p.compradores_prazo_acabado - p.compradores_prazo_acabado_antes);
}

/**
 * ESTA mudança encurta a validade (ou põe a primeira) e isso deixa sem acesso
 * quem já comprou e ainda estava no prazo: o vermelho da confirmação. Mudar só
 * o grupo de uma oferta com compradores de prazo acabado não é esta mudança
 * cortando, e quem já estava de fora pela validade de antes também não.
 */
export function cortaQuemComprou(p: PreviaDaOferta, diasAntes: number | null): boolean {
  const antes = p.duracao_dias_antes === undefined ? diasAntes : p.duracao_dias_antes;
  return p.muda_validade && validadeEncurta(antes, p.duracao_dias) && compradoresCortados(p) > 0;
}
