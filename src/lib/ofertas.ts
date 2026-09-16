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
 * As plataformas não dizem quando uma oferta foi criada (a API do Guru tem a
 * data de cadastro, mas nunca buscamos; a Kirvano nem tem API de ofertas), então
 * as datas que existem são as das VENDAS. No sentido natural:
 *   lancamento    primeira venda paga, a mais recente primeiro: as ofertas
 *                 lançadas por último no topo
 *   ultima_venda  última venda paga, a mais recente primeiro: o que está vendendo
 *   nome          de A a Z
 *   vencimento    o que vence hoje ou depois, do mais próximo ao mais longe;
 *                 depois as vencidas, da que venceu por último à mais antiga
 *   grupo         pelo nome do grupo, de A a Z
 * Invertida, cada uma vai no sentido contrário (o vencimento, do mais distante
 * ao mais antigo). Em qualquer sentido, quem não tem o dado vai para o fim:
 * sem vencimento, sem grupo. Oferta que nunca teve venda paga cai para a última
 * venda qualquer (boleto expirado, cartão recusado) e, sem nada, vai para o fim.
 */
export function ordenarOfertas<T extends {
  primeira_venda_paga?: string | null; ultima_venda_paga?: string | null;
  ultima_venda?: string | null; data_vencimento?: string | null; nome?: string | null;
  group_id?: string | null;
}>(lista: T[], ordem: OrdemDasOfertas, hoje: string = hojeEmSP(), opcoes: OpcoesDaOrdem = {}): T[] {
  const { invertida = false, nomeDoGrupo } = opcoes;
  const instante = (iso: string | null | undefined) => (iso ? new Date(iso).getTime() : null);
  const porNome = (a: T, b: T) => (a.nome ?? '').localeCompare(b.nome ?? '', 'pt-BR');
  const chave = (o: T): number | string | null => {
    switch (ordem) {
      case 'lancamento': return instante(o.primeira_venda_paga) ?? instante(o.ultima_venda);
      case 'ultima_venda': return instante(o.ultima_venda_paga) ?? instante(o.ultima_venda);
      case 'nome': return (o.nome ?? '').trim() || null;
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
