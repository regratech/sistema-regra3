// A aba Guru do /admin: o de-para produto → grupo de acesso.
//
// É a peça que faz a integração existir. Enquanto um produto não tiver grupo
// definido E estiver ligado, a venda dele NÃO libera nada: cai em pendência
// esperando esta tela. É de propósito — provisionar sem alguém ter decidido o
// que aquele produto abre é dar a chave sem saber de qual porta.
//
// Todas as tabelas aqui são só do admin (RLS), então nenhuma destas funções
// devolve dado para cliente.
import { cal, supabase } from '@/integrations/supabase/client';

// ── De onde veio a compra ─────────────────────────────────────────────────

/**
 * As duas plataformas de venda.
 *
 * O valor é o que está GRAVADO no banco, em minúsculas, com o domínio fechado
 * por CHECK em `guru_vendas.origem` e `guru_eventos.origem`. Na tela ele vira
 * nome próprio, com maiúscula — a mesma ideia do status, que o banco guarda em
 * inglês e a borda traduz.
 *
 * A origem mora na VENDA, nunca no comprador: quem compra nas duas plataformas
 * não teria resposta única para "de onde veio esta pessoa". Por isso a lista de
 * compradores devolve `origens`, no plural.
 */
export type Origem = 'guru' | 'kirvano';

/** As opções do filtro. Elas NÃO saem da base de propósito: assim o filtro do
 *  Kirvano existe antes da primeira venda dele, e não depois. */
export const OPCOES_ORIGEM: Array<{ value: Origem; label: string }> = [
  { value: 'guru', label: 'Guru' },
  { value: 'kirvano', label: 'Kirvano' },
];

/** Guru e Kirvano são nomes próprios: vão com maiúscula na tela. Valor que eu
 *  não conheço aparece como veio, em vez de virar "Guru" por engano. */
export const nomeDaOrigem = (o: string | null | undefined): string =>
  o === 'kirvano' ? 'Kirvano' : o === 'guru' ? 'Guru' : (o ?? '');

// ── Produtos ──────────────────────────────────────────────────────────────

export interface GuruProduto {
  produto_id: string;
  nome: string;
  group_id: string | null;
  /** Dias de acesso a partir da compra. null = vitalício. */
  duracao_dias: number | null;
  ativo: boolean;
  exige_oferta_mapeada: boolean;
  ao_reembolsar: 'revogar' | 'manter' | 'revisar';
  senha_inicial: 'convite' | 'telefone';
  vendas: number;
  visto_em: string;
  ids_conhecidos: string[];
}

/**
 * Um produto só libera acesso quando está ligado E tem grupo: o dele ou o de
 * pelo menos uma oferta dele (a oferta manda, o produto é a rede, como no
 * guru-processador). Com `exige_oferta_mapeada`, só o grupo da oferta conta.
 *
 * `ofertasComGrupo` entrou em 15/09/2026: o dono ligou uma oferta a um grupo
 * pela tela de grupos, e aqui o produto continuava "sem grupo", com a chave de
 * ligar travada. Não havia como liberar a venda por esta tela.
 */
export const produtoPronto = (p: GuruProduto, ofertasComGrupo = 0) =>
  p.ativo && (ofertasComGrupo > 0 || (!!p.group_id && !p.exige_oferta_mapeada));

/**
 * O produto tem de onde tirar grupo: o de uma oferta ou o próprio. Com
 * `exige_oferta_mapeada`, o próprio não conta, a mesma regra de `produtoPronto`:
 * sem isto o produto ligado ficava sem o aviso de "sem grupo" e fora de todos os
 * filtros.
 */
export const produtoTemGrupo = (p: GuruProduto, ofertasComGrupo = 0) =>
  ofertasComGrupo > 0 || (!!p.group_id && !p.exige_oferta_mapeada);

/** A oferta já teve venda paga. Com o banco antigo, qualquer venda conta. */
export const ofertaTeveVendaPaga = (o: OfertaDoCatalogo) => (o.vendas_pagas ?? o.vendas) > 0;

/**
 * O que a tela Produtos diz de um produto, contando as ofertas que ele VENDEU.
 *
 * `parcial`: só parte das ofertas vendidas tem grupo, e a venda das outras não
 * libera nada. Acontece quando o produto não tem grupo próprio (a oferta sem
 * grupo não tem para onde cair) ou exige oferta mapeada. Revisão de 15/09/2026:
 * sem isto a lista mostrava "liberando" para um produto em que a cliente real
 * da oferta sem grupo continuava sem acesso.
 */
export function situacaoDoProduto(
  p: GuruProduto,
  ofertas?: { comGrupo: readonly unknown[]; semGrupo: number },
): { pronto: boolean; temGrupo: boolean; parcial: boolean } {
  const comGrupo = ofertas?.comGrupo.length ?? 0;
  const semGrupo = ofertas?.semGrupo ?? 0;
  return {
    pronto: produtoPronto(p, comGrupo),
    temGrupo: produtoTemGrupo(p, comGrupo),
    parcial: comGrupo > 0 && semGrupo > 0 && (!p.group_id || p.exige_oferta_mapeada),
  };
}

export async function listarProdutos(): Promise<GuruProduto[]> {
  const { data, error } = await cal()
    .from('guru_produtos' as never)
    .select('produto_id, nome, group_id, duracao_dias, ativo, exige_oferta_mapeada, ao_reembolsar, senha_inicial, vendas, visto_em, ids_conhecidos')
    .order('nome', { ascending: true });
  if (error) throw error;
  return (data ?? []) as unknown as GuruProduto[];
}

export async function salvarProduto(
  produtoId: string,
  campos: Partial<Pick<GuruProduto, 'group_id' | 'duracao_dias' | 'ativo' | 'exige_oferta_mapeada' | 'ao_reembolsar'>>,
): Promise<void> {
  const { error } = await cal()
    .from('guru_produtos' as never)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    .update({ ...campos, atualizado_em: new Date().toISOString() } as any)
    .eq('produto_id', produtoId);
  if (error) throw error;
}

// ── Ofertas ───────────────────────────────────────────────────────────────

export interface GuruOferta {
  oferta_id: string;
  produto_id: string;
  nome: string;
  group_id: string | null;
  duracao_dias: number | null;
}

export async function listarOfertas(): Promise<GuruOferta[]> {
  const { data, error } = await cal()
    .from('guru_ofertas' as never)
    .select('oferta_id, produto_id, nome, group_id, duracao_dias');
  if (error) throw error;
  return (data ?? []) as unknown as GuruOferta[];
}

// ── Fila de eventos ───────────────────────────────────────────────────────

export interface GuruEvento {
  id: string;
  evento_chave: string;
  webhook_type: string;
  /** Quem mandou o evento: 'guru' ou 'kirvano'. É coluna da tabela, então a
   *  leitura pela API REST já a devolve, sem RPC. */
  origem: string;
  status_guru: string | null;
  transacao_id: string | null;
  produto_id: string | null;
  produto_nome: string | null;
  contato_email: string | null;
  situacao: string;
  erro: string | null;
  erro_tipo: string | null;
  tentativas: number;
  recebido_em: string;
  processado_em: string | null;
  user_id: string | null;
}

/**
 * `busca` casa por e-mail ou por id de transação — as duas formas como o
 * suporte pergunta. `origem` recorta por plataforma: a fila é a mesma para as
 * duas, e quando uma delas está entregando errado é por aqui que se isola.
 */
export async function listarEventos(busca = '', origem: '' | Origem = ''): Promise<GuruEvento[]> {
  let q = cal()
    .from('guru_eventos' as never)
    .select('id, evento_chave, webhook_type, origem, status_guru, transacao_id, produto_id, produto_nome, contato_email, situacao, erro, erro_tipo, tentativas, recebido_em, processado_em, user_id')
    .order('recebido_em', { ascending: false })
    .limit(200);

  const termo = busca.trim().toLowerCase();
  if (termo) q = q.or(`contato_email_norm.ilike.%${termo}%,transacao_id.ilike.%${termo}%`);
  // Igualdade exata: o domínio é fechado pelo CHECK da coluna.
  if (origem) q = q.eq('origem', origem);

  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []) as unknown as GuruEvento[];
}

/**
 * Devolve o evento para a fila. O processador só pega o que está `pendente`,
 * então zerar a situação É o reprocessamento.
 */
export async function reprocessarEvento(id: string): Promise<void> {
  const { error } = await cal()
    .from('guru_eventos' as never)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    .update({ situacao: 'pendente', proxima_em: new Date().toISOString(), erro: null, erro_tipo: null } as any)
    .eq('id', id);
  if (error) throw error;
}

/** Tira o evento da fila sem processar. Fica no log, com a marca de quem desistiu. */
export async function ignorarEvento(id: string, motivo = 'ignorado pelo admin'): Promise<void> {
  const { error } = await cal()
    .from('guru_eventos' as never)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    .update({ situacao: 'ignorado', resolucao: motivo, resolvido_em: new Date().toISOString() } as any)
    .eq('id', id);
  if (error) throw error;
}

// ── Pendências ────────────────────────────────────────────────────────────

export interface GuruPendencia {
  id: string;
  evento_id: string | null;
  tipo: string;
  resumo: string;
  situacao: string;
  criado_em: string;
}

export async function listarPendencias(): Promise<GuruPendencia[]> {
  const { data, error } = await cal()
    .from('guru_pendencias' as never)
    .select('id, evento_id, tipo, resumo, situacao, criado_em')
    .eq('situacao', 'aberta')
    .order('criado_em', { ascending: false })
    .limit(100);
  if (error) throw error;
  return (data ?? []) as unknown as GuruPendencia[];
}

export async function resolverPendencia(id: string): Promise<void> {
  const { error } = await cal()
    .from('guru_pendencias' as never)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    .update({ situacao: 'resolvida', resolvido_em: new Date().toISOString() } as any)
    .eq('id', id);
  if (error) throw error;
}

// ── O que cada produto já vendeu de verdade ───────────────────────────────

export interface ResumoDoProduto {
  produto_id: string;
  /** Vendas em que o dinheiro entrou e ficou. */
  pagas: number;
  /** Todas as tentativas, inclusive recusadas e reembolsadas. */
  total: number;
  ultima_venda: string | null;
  /** Vendas paradas esperando este produto ser mapeado. */
  esperando: number;
  /** Vendeu nos últimos 90 dias: é o que a Regra 3 vende HOJE. */
  recente: boolean;
}

/**
 * Resumo de vendas por produto, contado NO BANCO.
 *
 * O catálogo tem mais de uma centena de produtos, das duas plataformas, e só
 * uma parte é do que a Regra 3 vende hoje: o resto é lote antigo, cópia, teste
 * e evento que já passou. Sem esse número na tela, escolher o que mapear é
 * adivinhação.
 *
 * A contagem é feita por RPC, não trazendo as linhas: a API REST corta em 1000
 * linhas por padrão SEM AVISAR, e com 2.330 vendas pagas a versão anterior
 * recebia só as mais antigas e dizia que nenhum produto vendia há 90 dias,
 * quando eram 16. Contagem truncada em silêncio é pior que contagem nenhuma.
 */
export async function resumoDosProdutos(): Promise<Record<string, ResumoDoProduto>> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (cal() as any).rpc('guru_resumo_produtos');
  if (error) throw error;

  const noventaDias = Date.now() - 90 * 86_400_000;
  const mapa: Record<string, ResumoDoProduto> = {};
  ((data ?? []) as Array<Omit<ResumoDoProduto, 'recente'>>).forEach((r) => {
    mapa[r.produto_id] = {
      ...r,
      pagas: Number(r.pagas), total: Number(r.total), esperando: Number(r.esperando),
      recente: !!r.ultima_venda && new Date(r.ultima_venda).getTime() >= noventaDias,
    };
  });
  return mapa;
}

// ── Clientes das plataformas (quem comprou) ───────────────────────────────

export interface GuruComprador {
  comprador_id: string;
  nome: string | null;
  email: string | null;
  telefone: string | null;
  compras: number;
  compras_pagas: number;
  valor_total: number;
  primeira_compra: string | null;
  ultima_compra: string | null;
  /** Quando virou contato no Guru. Nulo até a importação de contatos rodar. */
  cadastro_guru: string | null;
  user_id: string | null;
  /**
   * Onde esta pessoa já comprou. É LISTA, e nunca nula: quem comprou nas duas
   * plataformas tem as duas, e escolher uma seria mentir. Vazia é quem veio do
   * cadastro e ainda não comprou nada.
   */
  origens: string[];
}

export type OrdemCliente =
  'valor' | 'recente' | 'compras' | 'tentativas' | 'nome' | 'primeira' | 'cadastro';

const POR_PAGINA = 50;

/** O que está marcado nos filtros da lista de clientes. */
export interface FiltroClientes {
  busca?: string;
  /** 'sim' = já virou usuário do sistema; 'nao' = ainda não. Vazio = todos. */
  conta?: '' | 'sim' | 'nao';
  /** Tem ao menos uma compra nesta plataforma. Vazio = todas. */
  origem?: '' | Origem;
}

/**
 * Lista paginada de compradores.
 *
 * Busca, ordenação, filtro e contagem acontecem NO BANCO. Trazer a base inteira
 * para filtrar no navegador seria mais lento e, pior, silenciosamente truncado:
 * a API REST corta em 1000 linhas por padrão sem avisar.
 *
 * Vai por RPC, e não mais pela leitura direta da tabela, por causa do filtro de
 * origem: a origem mora na VENDA, e pela API REST separar pessoa por plataforma
 * exigiria juntar com as vendas, o que duplica quem comprou duas vezes e
 * estraga a contagem que numera as páginas. A função devolve as mesmas colunas
 * de antes, mais `origens`, e o total viaja em cada linha.
 */
export async function listarCompradores(
  filtro: FiltroClientes = {}, ordem: OrdemCliente = 'valor', pagina = 0, asc?: boolean,
): Promise<{ linhas: GuruComprador[]; total: number }> {
  // Cada coluna tem a direção que faz sentido por padrão (dinheiro do maior
  // para o menor, nome de A a Z); clicar de novo no cabeçalho inverte.
  // "Tentativas" é toda transação, paga ou não: é a que mostra cartão
  // recusado, boleto vencido e desistência.
  const padraoAsc: Record<OrdemCliente, boolean> = {
    valor: false, recente: false, compras: false, tentativas: false,
    primeira: false, cadastro: false, nome: true,
  };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (cal() as any).rpc('guru_listar_compradores', {
    p_busca: (filtro.busca ?? '').trim(), p_conta: filtro.conta ?? '',
    p_ordem: ordem, p_asc: asc ?? padraoAsc[ordem],
    p_limite: POR_PAGINA, p_offset: pagina * POR_PAGINA,
    p_origem: filtro.origem ?? '',
  });
  if (error) throw error;

  const linhas = (data ?? []) as Array<GuruComprador & { total: number }>;
  return {
    // Os números vêm como numeric/bigint e podem chegar como texto: somar ou
    // formatar um deles sem converter daria "R$ 1.234,56" virando erro.
    linhas: linhas.map((l) => ({
      ...l,
      compras: Number(l.compras ?? 0),
      compras_pagas: Number(l.compras_pagas ?? 0),
      valor_total: Number(l.valor_total ?? 0),
      origens: l.origens ?? [],
    })),
    // Sem linha nenhuma o total é zero: a função só devolve a contagem junto
    // com os resultados.
    total: linhas.length ? Number(linhas[0].total) : 0,
  };
}

// ── Vendas ────────────────────────────────────────────────────────────────

export interface GuruVenda {
  transacao_id: string;
  comprador_id: string | null;
  comprador_nome: string | null;
  comprador_email: string | null;
  produto_nome: string | null;
  oferta_nome: string | null;
  status: string | null;
  pagou: boolean;
  valor: number | null;
  metodo: string | null;
  criada_em: string | null;
  /** A plataforma que vendeu: 'guru' ou 'kirvano'. */
  origem: string;
}

export type OrdemVenda = 'data' | 'valor' | 'produto' | 'cliente' | 'status';

/**
 * Vendas com o nome do comprador.
 *
 * Vai por RPC porque o nome mora em outra tabela e a busca precisa casar
 * produto OU cliente na mesma consulta: pela API REST, juntar as duas amarra a
 * busca a uma delas só. A contagem total vem junto, na própria linha, para o
 * número nunca ficar dessincronizado da página que ele descreve.
 */
/** O que está marcado nos filtros da tela. Vazio quer dizer "todos". */
export interface FiltroVendas {
  busca?: string;
  status?: string;
  produto?: string;
  oferta?: string;
  metodo?: string;
  /** A plataforma que vendeu. Vazio = as duas. */
  origem?: '' | Origem;
}

export async function listarVendas(
  filtro: FiltroVendas = {}, pagina = 0, ordem: OrdemVenda = 'data', asc?: boolean,
): Promise<{ linhas: GuruVenda[]; total: number }> {
  const padraoAsc: Record<OrdemVenda, boolean> = {
    data: false, valor: false, produto: true, cliente: true, status: true,
  };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (cal() as any).rpc('guru_listar_vendas', {
    p_busca: (filtro.busca ?? '').trim(), p_status: filtro.status ?? '',
    p_produto: filtro.produto ?? '', p_oferta: filtro.oferta ?? '',
    p_metodo: filtro.metodo ?? '',
    p_ordem: ordem, p_asc: asc ?? padraoAsc[ordem],
    p_limite: POR_PAGINA, p_offset: pagina * POR_PAGINA,
    // Origem é filtro, nunca ordenação: é a mesma decisão da coluna Regra+.
    p_origem: filtro.origem ?? '',
  });
  if (error) throw error;

  const linhas = (data ?? []) as Array<GuruVenda & { total: number }>;
  return {
    linhas: linhas.map((l) => ({ ...l, valor: l.valor == null ? null : Number(l.valor) })),
    // Sem linha nenhuma, o total é zero: a função só devolve a contagem junto
    // com os resultados.
    total: linhas.length ? Number(linhas[0].total) : 0,
  };
}

/** Uma compra da ficha do cliente. */
export interface CompraDoCliente {
  transacao_id: string;
  produto_nome: string | null;
  oferta_nome: string | null;
  valor: number | null;
  metodo: string | null;
  status: string | null;
  pagou: boolean;
  criada_em: string | null;
}

/**
 * O que a pessoa comprou de verdade, da mais recente para a mais antiga.
 *
 * Só o que foi PAGO. Tentativa recusada aparecia aqui repetida (o cliente tenta
 * o mesmo cartão três vezes e viram três linhas iguais) e enchia a ficha sem
 * dizer nada novo — a coluna "Tentativas" da lista já conta isso.
 */
export async function comprasDoCliente(compradorId: string): Promise<CompraDoCliente[]> {
  const { data, error } = await cal()
    .from('guru_vendas' as never)
    .select('transacao_id, produto_nome, oferta_nome, valor, metodo, status, pagou, criada_em')
    .eq('comprador_id', compradorId)
    .eq('pagou', true)
    .order('criada_em', { ascending: false, nullsFirst: false })
    .limit(200);
  if (error) throw error;
  return ((data ?? []) as unknown as CompraDoCliente[])
    .map((c) => ({ ...c, valor: c.valor == null ? null : Number(c.valor) }));
}

// ── Buscar vendas novas ───────────────────────────────────────────────────

export interface ResultadoDaBusca {
  ok: boolean;
  erro?: string | null;
  terminou?: boolean;
  importadas_nesta_chamada?: number;
  total_vendas?: number;
  total_compradores?: number;
  recado?: string;
}

/**
 * Varre os últimos `dias` no Guru e traz o que ainda não está aqui.
 *
 * Existe por causa de um buraco real: o webhook só entrega o que acontece
 * DEPOIS de ele estar cadastrado, e a importação de histórico é um retrato de
 * um instante. Uma venda feita entre as duas coisas não é entregue por ninguém
 * — foi o que aconteceu em 08/09/2026. Este botão fecha qualquer janela dessas,
 * inclusive as futuras (webhook fora do ar, evento perdido, reprocessamento).
 *
 * `reiniciar` na PRIMEIRA chamada é obrigatório: o importador guarda até onde
 * já foi e, com o histórico completo, ele acharia que não há mais nada a fazer
 * e voltaria de mãos vazias. Reiniciando, a janela recomeça de hoje para trás.
 * As chamadas seguintes continuam de onde a anterior parou.
 *
 * Regravar venda que já existe não faz mal: a chave é a transação e o upsert
 * atualiza no lugar.
 */
export async function importarVendas(dias = 30): Promise<ResultadoDaBusca> {
  let ultima: ResultadoDaBusca = { ok: false, erro: 'sem resposta' };
  let corpo: Record<string, unknown> = { dias, reiniciar: true };

  for (let volta = 0; volta < 10; volta++) {
    const { data, error } = await supabase.functions.invoke('guru-importar', { body: corpo });
    if (error) throw error;
    ultima = (data ?? {}) as ResultadoDaBusca;
    if (!ultima.ok || ultima.terminou) break;
    corpo = { dias };
  }
  return ultima;
}

// ── Enviar e-mail para um cliente ─────────────────────────────────────────

/**
 * O que o aviãozinho vai fazer com esta pessoa, antes de fazer.
 *
 * Sai da RPC `guru_previa_acesso` (migração 20260914180000), que usa a MESMA
 * regra da liberação: o que a janela promete é o que a Edge Function grava.
 */
export interface PreviaDeAcesso {
  email: string;
  tem_conta: boolean;
  /** false também para a conta que existe mas ainda não criou a senha. */
  tem_senha: boolean;
  eh_membro_de_equipe: boolean;
  /** Grupos distintos que as compras pagas dão. Vazio = entra sem acesso. */
  grupos: Array<{ id: string; nome: string }>;
  /** Produtos pagos que não liberam nada porque não têm grupo definido. */
  produtos_sem_grupo: string[];
  /**
   * Migração 20260915200000: os produtos em que LIGAR resolve. A venda tem grupo
   * com tela (pela oferta ou pelo produto), está no prazo e sem direito
   * revogado, e só falta o produto estar ligado em Plataformas, Produtos. Vazio
   * com o banco antigo.
   */
  produtos_desligados: string[];
  /**
   * `produtos_sem_grupo` sem as vendas de `produtos_desligados`, recortado no
   * banco por venda. Não se tira pelo nome aqui: há produtos com o mesmo nome no
   * Guru e na Kirvano. Com o banco antigo vale `produtos_sem_grupo` inteira.
   */
  produtos_sem_grupo_definido: string[];
  /** Produtos pagos cujo prazo de acesso já acabou. */
  produtos_vencidos: string[];
  /** Produtos cujo direito já foi revogado nesta conta (não volta pelo envio). */
  produtos_revogados: string[];
  /** O e-mail que sai: convite (criar conta ou senha) ou ampliado (entrar). */
  modelo: 'convite' | 'ampliado';
  // ── Migração 20260915100000: a prévia deixa de só avisar e passa a TRAVAR ──
  /** Há pelo menos um motivo de bloqueio. O Enviar fica travado. */
  bloqueado: boolean;
  /**
   * Os códigos, na ordem da RPC: endereco_bloqueado, membro_de_equipe,
   * nao_e_comprador, compras_canceladas, sem_grupo, sem_acesso_novo,
   * envio_recente. A frase de cada um está em MENSAGEM_DO_MOTIVO. Formato, DNS e
   * erro de digitação NÃO vêm daqui: a tela confere com `validarEndereco`.
   */
  motivos_bloqueio: string[];
  /** O bloqueio ativo do endereço na lista, ou null. */
  endereco_bloqueado: {
    id: string; motivo: string; detalhe: string | null;
    criado_em: string; atualizado_em: string; ocorrencias: number;
  } | null;
  /** A conta já abre alguma tela hoje. */
  tem_acesso_hoje: boolean;
  /** Chaves de funcionalidade com tela que as compras dão e a conta ainda não tem. */
  funcionalidades_novas: string[];
  /** Hora do envio do aviãozinho nos últimos 10 minutos, ou null. */
  envio_recente_em: string | null;
}

export async function previaDeAcesso(email: string): Promise<PreviaDeAcesso> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (cal() as any).rpc('guru_previa_acesso', { p_email: email });
  if (error) throw error;
  const p = (data ?? {}) as Partial<PreviaDeAcesso>;
  const motivos = Array.isArray(p.motivos_bloqueio) ? p.motivos_bloqueio.map(String) : [];
  // Lista ausente vira lista vazia: a tela decide o aviso por `grupos.length`,
  // e um `undefined` ali esconderia justamente o aviso de "sem acesso".
  return {
    email: p.email ?? email,
    tem_conta: !!p.tem_conta,
    tem_senha: !!p.tem_senha,
    eh_membro_de_equipe: !!p.eh_membro_de_equipe,
    grupos: p.grupos ?? [],
    produtos_sem_grupo: p.produtos_sem_grupo ?? [],
    produtos_desligados: p.produtos_desligados ?? [],
    produtos_sem_grupo_definido: p.produtos_sem_grupo_definido ?? p.produtos_sem_grupo ?? [],
    produtos_vencidos: p.produtos_vencidos ?? [],
    produtos_revogados: p.produtos_revogados ?? [],
    modelo: p.modelo === 'ampliado' ? 'ampliado' : 'convite',
    // `bloqueado` também vale quando só a lista veio: o que trava é o motivo,
    // e um campo ausente não pode destravar o Enviar.
    bloqueado: !!p.bloqueado || motivos.length > 0,
    motivos_bloqueio: motivos,
    endereco_bloqueado: p.endereco_bloqueado ?? null,
    tem_acesso_hoje: !!p.tem_acesso_hoje,
    funcionalidades_novas: p.funcionalidades_novas ?? [],
    envio_recente_em: p.envio_recente_em ?? null,
  };
}

/**
 * `automatico` é o do aviãozinho: a Edge Function escolhe convite ou ampliado
 * pelo estado da conta. Os outros são pedidos pelo nome.
 */
export type ModeloDeEnvio = 'automatico' | 'convite' | 'ampliado' | 'recuperar';

export interface ResultadoDoEnvio {
  ok: boolean;
  erro?: string;
  recado?: string;
  /** O modelo que saiu de fato (no automático, convite ou ampliado). */
  chave?: string;
  /** O que o botão do e-mail faz. */
  link?: 'convite' | 'recuperacao' | 'login';
  /** O convite criou a conta agora. */
  conta_criada?: boolean;
  /**
   * Presente quando a Edge Function tentou liberar o acesso pelas compras.
   * `false` com `motivo` é aviso, não erro: o e-mail pode ter saído mesmo assim.
   */
  acesso_liberado?: boolean;
  motivo?: string;
  grupos?: string[];
  /**
   * O servidor recusou ANTES de gerar link, criar conta ou chamar o provedor
   * (migração 20260915100000): endereço inválido, domínio que não recebe, lista
   * de bloqueio ou a situação da pessoa. Nada saiu e nenhuma cota foi gasta.
   * A frase principal vem em `erro`.
   */
  bloqueado?: boolean;
  /** O código do primeiro motivo (MotivoDeBloqueio em src/lib/email-envio.ts). */
  codigo?: string;
  /** O endereço certo, quando o motivo é erro de digitação ou de formato. */
  sugestao?: string;
  /** Todos os motivos, o primeiro é o de `codigo`. */
  motivos?: Array<{ codigo: string; mensagem: string }>;
}

/**
 * Manda UM e-mail, para UMA pessoa, agora.
 *
 * O corpo é o modelo que o admin edita em Configurações → E-mails. Não existe
 * envio em massa: são clientes reais, e um laço num botão é a diferença entre
 * um erro que custa um pedido de desculpas e um que custa a reputação do
 * domínio.
 */
export async function enviarEmailPara(
  email: string, nome: string, modelo: ModeloDeEnvio = 'ampliado',
): Promise<ResultadoDoEnvio> {
  const { data, error } = await supabase.functions.invoke('enviar-email', {
    body: { email, nome, modelo },
  });
  if (error) {
    // A função devolve o motivo no corpo mesmo quando o status é de erro; o
    // `invoke` esconde isso atrás de um "non-2xx". Sem ler o corpo, o admin
    // recebia "erro" e nenhuma pista do que fazer. O corpo inteiro volta,
    // porque uma falha no provedor pode ter vindo DEPOIS de criar a conta e
    // liberar o acesso, e a tela precisa contar isso.
    const corpo = await (error as unknown as { context?: Response }).context
      ?.json().catch(() => null);
    if (corpo?.erro) return { ...(corpo as ResultadoDoEnvio), ok: false };
    throw error;
  }
  return (data ?? { ok: false, erro: 'sem resposta' }) as ResultadoDoEnvio;
}

// ── Ofertas ↔ grupo de acesso ─────────────────────────────────────────────

export interface OfertaDoCatalogo {
  oferta_id: string;
  nome: string | null;
  produto_id: string | null;
  produto_nome: string | null;
  vendas: number;
  ultima_venda: string | null;
  /** Grupo que esta oferta libera hoje, se algum. */
  group_id: string | null;
  /**
   * Vendas pagas desta oferta (migração 20260915200000). null com o banco
   * antigo: quem lê cai para `vendas`.
   */
  vendas_pagas: number | null;
  // ── Migração 20260915210000: a tabela de ofertas em Grupos de acesso ──
  /** De qual plataforma é a oferta: 'guru' ou 'kirvano'. null com o banco antigo. */
  origem?: string | null;
  primeira_venda_paga?: string | null;
  ultima_venda_paga?: string | null;
  /** aaaa-mm-dd. Último dia de acesso de quem comprou (vale até o fim do dia). */
  data_vencimento?: string | null;
}

/**
 * Todas as ofertas que já venderam, da que vendeu mais recentemente para a
 * mais antiga.
 *
 * Sai das vendas, não de `guru_ofertas`: aquela tabela só se preenche quando um
 * webhook chega, e o histórico foi importado direto para `guru_vendas`.
 */
export async function listarOfertasDoCatalogo(): Promise<OfertaDoCatalogo[]> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (cal() as any).rpc('guru_ofertas_do_catalogo');
  if (error) throw error;
  return ((data ?? []) as OfertaDoCatalogo[])
    .map((o) => ({
      ...o,
      vendas: Number(o.vendas ?? 0),
      vendas_pagas: o.vendas_pagas == null ? null : Number(o.vendas_pagas),
    }));
}

/** O efeito de salvar uma oferta, da RPC `guru_oferta_salvar`. */
export interface PreviaDaOferta {
  oferta_id: string;
  nome: string;
  produto_nome: string | null;
  group_id: string | null;
  data_vencimento: string | null;
  vence_em: string | null;
  ja_vencida: boolean;
  muda_vencimento: boolean;
  muda_grupo: boolean;
  /** Vencimento ou grupo mudam: só então o acesso de quem comprou é recalculado. */
  muda_acesso: boolean;
  /** Contas que continuam com acesso, mas com fim mais cedo. */
  contas_encurtam: number;
  /** O fim mais próximo entre as contas que encurtam. */
  primeiro_corte_em: string | null;
  /** Contas sem acesso hoje por esta oferta que passam a ter. */
  contas_voltam: number;
  /** Pessoas com venda paga desta oferta, com ou sem conta. */
  compradores: number;
  /** Das de cima, as que pela data nova não têm acesso por esta oferta. */
  compradores_sem_acesso_pela_data: number;
  /** Vendas pagas depois do vencimento: pagaram e não vão ter acesso. */
  vendas_depois_do_vencimento: number;
  contas_com_acesso_hoje: number;
  /** Contas que ficam sem o grupo desta oferta no momento em que salvar. */
  contas_perdem_agora: number;
  simulado: boolean;
  resultado: { direitos_alterados: number; contas_sincronizadas: number } | null;
}

/**
 * Grupo e vencimento de UMA oferta.
 *
 * Com `simular` (padrão) não grava: devolve o efeito, que a tela mostra antes
 * de liberar o Salvar. Sem, grava, recalcula o fim do acesso de quem já
 * comprou e ressincroniza as contas (migração 20260915210000).
 */
export async function salvarOferta(
  ofertaId: string,
  campos: { group_id: string | null; data_vencimento: string | null },
  simular = true,
): Promise<PreviaDaOferta> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (cal() as any).rpc('guru_oferta_salvar', {
    p_oferta_id: ofertaId,
    p_group_id: campos.group_id,
    p_data_vencimento: campos.data_vencimento,
    p_simular: simular,
  });
  if (error) throw error;
  const p = (data ?? {}) as Partial<PreviaDaOferta>;
  const n = (v: unknown) => Number(v ?? 0);
  return {
    oferta_id: p.oferta_id ?? ofertaId,
    nome: p.nome ?? ofertaId,
    produto_nome: p.produto_nome ?? null,
    group_id: p.group_id ?? null,
    data_vencimento: p.data_vencimento ?? null,
    vence_em: p.vence_em ?? null,
    ja_vencida: !!p.ja_vencida,
    muda_vencimento: !!p.muda_vencimento,
    muda_grupo: !!p.muda_grupo,
    muda_acesso: p.muda_acesso == null ? !!p.muda_vencimento || !!p.muda_grupo : !!p.muda_acesso,
    contas_encurtam: n(p.contas_encurtam),
    primeiro_corte_em: p.primeiro_corte_em ?? null,
    contas_voltam: n(p.contas_voltam),
    compradores: n(p.compradores),
    compradores_sem_acesso_pela_data: n(p.compradores_sem_acesso_pela_data),
    vendas_depois_do_vencimento: n(p.vendas_depois_do_vencimento),
    contas_com_acesso_hoje: n(p.contas_com_acesso_hoje),
    contas_perdem_agora: n(p.contas_perdem_agora),
    simulado: p.simulado !== false,
    resultado: p.resultado ?? null,
  };
}

/**
 * Define, de uma vez, quais ofertas dão este grupo. É SUBSTITUIÇÃO: o que saiu
 * da lista perde o vínculo.
 */
export async function definirOfertasDoGrupo(
  groupId: string,
  ofertas: Array<{ id: string; produto_id: string | null; nome: string | null }>,
): Promise<number> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (cal() as any).rpc('guru_ofertas_do_grupo_definir', {
    p_group_id: groupId, p_ofertas: ofertas,
  });
  if (error) throw error;
  return Number(data ?? 0);
}

// ── Clientes por oferta ───────────────────────────────────────────────────

export type OrdemClienteOferta =
  'inscricao' | 'nome' | 'produto' | 'oferta' | 'compra' | 'conta' | 'email';

/** Uma linha por oferta aprovada — o mesmo cliente aparece quantas vezes comprou. */
export interface ClienteOferta {
  transacao_id: string;
  comprador_id: string;
  cadastro_guru: string | null;
  nome: string | null;
  email: string | null;
  telefone: string | null;
  produto_nome: string | null;
  oferta_nome: string | null;
  tem_conta: boolean;
  comprada_em: string | null;
  valor: number | null;
  /** Quando o último e-mail nosso saiu para este e-mail. Nulo = nunca. */
  email_enviado_em: string | null;
  /** A plataforma que vendeu esta compra: 'guru' ou 'kirvano'. É NOT NULL no
   *  banco, com default 'guru', então linha antiga já vem preenchida. */
  origem: string;
}

export interface FiltroClienteOferta {
  busca?: string;
  /** 'sim' = já tem conta no Regra+; 'nao' = ainda não. Vazio = todos. */
  conta?: '' | 'sim' | 'nao';
  /** A plataforma que vendeu. Vazio = as duas. */
  origem?: '' | Origem;
}

export async function listarClientesOfertas(
  filtro: FiltroClienteOferta = {}, pagina = 0,
  ordem: OrdemClienteOferta = 'inscricao', asc?: boolean,
): Promise<{ linhas: ClienteOferta[]; total: number }> {
  // Cada coluna tem a direção que faz sentido por padrão: data da mais nova
  // para a mais velha, texto de A a Z.
  const padraoAsc: Record<OrdemClienteOferta, boolean> = {
    inscricao: false, compra: false, nome: true, produto: true, oferta: true, conta: false,
    email: false,
  };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (cal() as any).rpc('guru_clientes_ofertas', {
    p_busca: (filtro.busca ?? '').trim(), p_conta: filtro.conta ?? '',
    p_ordem: ordem, p_asc: asc ?? padraoAsc[ordem],
    p_limite: POR_PAGINA, p_offset: pagina * POR_PAGINA,
    // A origem NÃO entra na busca livre: digitar "guru" devolveria a base
    // inteira. Ela tem filtro próprio, no cabeçalho da coluna.
    p_origem: filtro.origem ?? '',
  });
  if (error) throw error;

  const linhas = (data ?? []) as Array<ClienteOferta & { total: number }>;
  return {
    linhas: linhas.map((l) => ({ ...l, valor: l.valor == null ? null : Number(l.valor) })),
    total: linhas.length ? Number(linhas[0].total) : 0,
  };
}

/** As listas que abastecem os filtros de produto, oferta e pagamento. */
export interface OpcoesDeVendas {
  produtos: string[];
  ofertas: string[];
  metodos: string[];
}

/**
 * As opções saem da base, não de uma lista fixa no código: produto e oferta
 * novos aparecem no filtro sozinhos, venham de qual plataforma vierem.
 *
 * `produto` recorta as ofertas: são centenas, e oferta só faz sentido depois de
 * escolhido o produto. `origem` recorta as três listas: com a plataforma já
 * escolhida, oferecer produto que só a outra vende é oferecer filtro que
 * devolve lista vazia.
 *
 * A origem em si NÃO vem daqui: a tela monta as duas opções sozinha, senão o
 * filtro do Kirvano só apareceria depois da primeira venda dele.
 */
export async function opcoesDeVendas(produto = '', origem: '' | Origem = ''): Promise<OpcoesDeVendas> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (cal() as any).rpc('guru_opcoes_vendas', {
    p_produto: produto, p_origem: origem,
  });
  if (error) throw error;
  const o = (data ?? {}) as Partial<OpcoesDeVendas>;
  return {
    produtos: o.produtos ?? [],
    ofertas: o.ofertas ?? [],
    metodos: o.metodos ?? [],
  };
}

/** Os números do topo: o retrato da base em uma linha. */
export interface NumerosDoGuru {
  clientes: number;
  vendas: number;
  pagas: number;
  faturamento: number;
  ticket: number;
  clientes_recorrentes: number;
  primeira_venda: string | null;
  ultima_venda: string | null;
}

export async function numerosDoGuru(): Promise<NumerosDoGuru> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (cal() as any).rpc('guru_numeros');
  if (error) throw error;
  const n = (data ?? {}) as Record<string, unknown>;
  return {
    clientes: Number(n.clientes ?? 0),
    vendas: Number(n.vendas ?? 0),
    pagas: Number(n.pagas ?? 0),
    faturamento: Number(n.faturamento ?? 0),
    ticket: Number(n.ticket ?? 0),
    clientes_recorrentes: Number(n.clientes_recorrentes ?? 0),
    primeira_venda: (n.primeira_venda as string) ?? null,
    ultima_venda: (n.ultima_venda as string) ?? null,
  };
}

// ── Como o status do Guru aparece na tela ─────────────────────────────────

/**
 * O nome técnico que o Guru manda, traduzido para o que a pessoa lê.
 *
 * O banco guarda sempre o valor original (`approved`, `waiting_payment`): é ele
 * que o catálogo `guru_status` usa para decidir liberar ou revogar, e traduzir
 * na gravação quebraria essa ligação. A tradução mora aqui, na borda, e é a
 * MESMA palavra usada nos filtros — status em inglês na coluna e português no
 * filtro fazia a tela parecer dois sistemas.
 */
const NOME_DO_STATUS: Record<string, string> = {
  approved: 'Aprovada',
  completed: 'Completa',
  paid: 'Paga',
  refunded: 'Reembolsada',
  chargeback: 'Chargeback',
  dispute: 'Reembolso solicitado',
  canceled: 'Cancelada',
  expired: 'Expirada',
  waiting_payment: 'Aguardando pagamento',
  billet_printed: 'Boleto impresso',
  pending: 'Pendente',
  analysis: 'Em análise',
  processing: 'Processando',
  scheduled: 'Agendada',
  started: 'Iniciada',
  abandoned: 'Abandonada',
  rejected: 'Rejeitada',
  failed: 'Falhou',
  transferred: 'Transferida',
  trial: 'Trial',
  active: 'Ativa',
  pastdue: 'Atrasada',
  blocked: 'Bloqueada',
};

/** Status desconhecido aparece como veio: melhor um nome estranho que um vazio. */
export const nomeDoStatus = (s: string | null | undefined): string =>
  !s ? 'Sem status' : (NOME_DO_STATUS[s.toLowerCase()] ?? s);

/** Mesma ideia do status: o banco guarda `billet`, a tela mostra "Boleto". */
const NOME_DO_METODO: Record<string, string> = {
  credit_card: 'Cartão de crédito',
  pix: 'Pix',
  billet: 'Boleto',
  bank_slip: 'Boleto',
  paypal: 'PayPal',
  debit_card: 'Cartão de débito',
  free: 'Gratuito',
  other: 'Outro',
};

export const nomeDoMetodo = (m: string | null | undefined): string =>
  !m ? '' : (NOME_DO_METODO[m.toLowerCase()] ?? m);
