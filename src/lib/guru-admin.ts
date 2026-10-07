// Funções do admin para as compras das plataformas de venda (Guru e Kirvano):
// buscar vendas novas, a prévia e o envio do aviãozinho em Configurações,
// Clientes, e o grupo e a validade de cada oferta em Configurações, Grupos de
// acesso, Ofertas.
//
// Decisão do dono de 16/09/2026: a aba Plataformas saiu e o acesso de quem
// compra depende só do grupo e do prazo da OFERTA. Produto ligado e grupo do
// produto deixaram de contar. O prazo era uma data igual para todos; desde
// 06/10/2026 (pedido 9 do dono) é a validade em dias contada da compra de cada
// pessoa (migração 20261006230000). As funções que só serviam
// àquela aba (produtos, fila de eventos, pendências, vendas, ficha do cliente
// e números da base) saíram daqui. Oferta sem grupo não libera nada, de
// propósito: provisionar sem alguém ter decidido o que aquela oferta abre é dar
// a chave sem saber de qual porta.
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
 * Clientes mostra a origem em cada compra, que é uma linha própria.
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

// ── Buscar vendas novas ───────────────────────────────────────────────────

export interface ResultadoDaBusca {
  ok: boolean;
  erro?: string | null;
  terminou?: boolean;
  /**
   * Tudo o que o upsert gravou, inclusive o que só foi regravado igual. NÃO é
   * venda nova: foi por ler este campo que o aviso dizia "35 venda(s)
   * trazida(s)" sem nenhuma venda nova (05/10/2026).
   */
  importadas_nesta_chamada?: number;
  /**
   * Compras pagas que não estavam aqui como pagas (transação nova já paga, ou
   * boleto e pix que pagaram agora), só desta chamada da Edge Function. É o que
   * vira linha nova na lista de Clientes, que só mostra compra aprovada; por
   * isso transação nova cancelada, expirada ou esperando pagamento não conta.
   * Ausente na função publicada antes de 05/10/2026; null quando a conferência
   * falhou.
   */
  novas_nesta_chamada?: number | null;
  /**
   * Transações que já existiam e mudaram de situação sem virar venda nova (um
   * reembolso, um pix que expirou), só desta chamada. Idem.
   */
  status_mudou_nesta_chamada?: number | null;
  /**
   * As duas de cima somadas em todas as chamadas encadeadas por
   * `importarVendas`. undefined quando alguma chamada não trouxe a contagem: aí
   * o aviso não mostra número nenhum.
   */
  novas?: number;
  status_mudou?: number;
  /** Todas as linhas de `guru_vendas`, de qualquer situação e das duas plataformas. */
  total_vendas?: number;
  total_compradores?: number;
  recado?: string;
}

/**
 * Soma a contagem de mais uma chamada. Uma chamada sem a contagem (função
 * antiga, ou conferência que falhou) apaga a soma de vez: um total que deixa
 * de fora uma parte da busca diria menos do que aconteceu.
 */
const somarContagem = (total: number | undefined, desta: unknown): number | undefined =>
  total === undefined || typeof desta !== 'number' || !Number.isFinite(desta) ? undefined : total + desta;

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
 *
 * O resultado é o da última chamada, com `novas` e `status_mudou` somados de
 * TODAS: cada chamada só conta o que ela mesma gravou, e devolver só a última
 * esconderia o que as anteriores trouxeram.
 */
export async function importarVendas(dias = 30): Promise<ResultadoDaBusca> {
  let ultima: ResultadoDaBusca = { ok: false, erro: 'sem resposta' };
  let corpo: Record<string, unknown> = { dias, reiniciar: true };
  let novas: number | undefined = 0;
  let statusMudou: number | undefined = 0;

  for (let volta = 0; volta < 10; volta++) {
    const { data, error } = await supabase.functions.invoke('guru-importar', { body: corpo });
    if (error) throw error;
    ultima = (data ?? {}) as ResultadoDaBusca;
    novas = somarContagem(novas, ultima.novas_nesta_chamada);
    statusMudou = somarContagem(statusMudou, ultima.status_mudou_nesta_chamada);
    if (!ultima.ok || ultima.terminou) break;
    corpo = { dias };
  }
  return { ...ultima, novas, status_mudou: statusMudou };
}

const plural = (n: number, um: string, varios: string) =>
  n === 1 ? `1 ${um}` : `${n.toLocaleString('pt-BR')} ${varios}`;

/**
 * O aviso do botão Atualizar depois de uma busca que deu certo.
 *
 * Sempre começa por "Guru": o botão só consulta a API do Guru, e as vendas do
 * Kirvano chegam sozinhas pelo webhook. Sem o nome, "nenhuma venda nova" leria
 * como "nenhuma venda nova em lugar nenhum".
 *
 * Sem a contagem (a função publicada antes de 05/10/2026 não manda, ou a
 * conferência falhou), nenhum número: a frase antiga contava regravação como
 * venda trazida, e é esse engano que este aviso existe para não repetir. O
 * total da base também saiu: contava todas as situações e as duas plataformas,
 * e não batia com as compras aprovadas da lista logo abaixo.
 */
export function avisoDaBusca(r: Pick<ResultadoDaBusca, 'novas' | 'status_mudou'>, dias: number): string {
  if (r.novas === undefined || r.status_mudou === undefined) return 'Guru: busca concluída.';
  if (!r.novas && !r.status_mudou) return `Guru: nenhuma venda nova nos últimos ${dias} dias.`;
  const novas = r.novas ? plural(r.novas, 'venda nova', 'vendas novas') : 'nenhuma venda nova';
  if (!r.status_mudou) return `Guru: ${novas}.`;
  return `Guru: ${novas} e ${r.status_mudou.toLocaleString('pt-BR')} com situação atualizada.`;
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
  /**
   * Produtos pagos que não liberam nada porque a oferta comprada não tem grupo
   * definido (Grupos de acesso, Ofertas).
   *
   * Desde a decisão do dono de 16/09/2026 o banco não separa mais produto
   * desligado: `produtos_desligados` vem sempre vazia e
   * `produtos_sem_grupo_definido` é igual a esta lista. As duas chaves só
   * continuam na resposta para a versão anterior da tela não quebrar, e esta
   * versão não as lê.
   */
  produtos_sem_grupo: string[];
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
  // ── Migração 20261006230000: validade em dias ──
  /**
   * Validade da oferta em dias, contada da compra de cada pessoa (o dia da
   * compra é o primeiro). null: sem prazo, e também com o banco anterior. A
   * data fixa (`data_vencimento`) saiu da regra e da tela; o banco ainda a
   * devolve, sempre vazia, para a tela antiga.
   */
  duracao_dias?: number | null;
  // ── Migração 20261005200000: ofertas antes da primeira venda ──
  /** Como a linha nasceu: venda, busca na API do Guru ou link do Kirvano. null com o banco antigo. */
  fonte?: 'venda' | 'api' | 'manual' | null;
  /** A oferta não tem nenhuma venda (está na lista porque foi cadastrada). false com o banco antigo. */
  sem_vendas?: boolean;
  /**
   * Vezes em que a oferta foi vendida como ITEM de outra compra (order bump do
   * Kirvano), sem linha própria em `guru_vendas`. 0 com o banco que não conta.
   * Oferta com isto acima de zero NÃO é "sem vendas": tem comprador esperando
   * o grupo dela (crítica de 05/10/2026, o bump kirvano:50db6f54).
   */
  vendas_como_item?: number;
  /** Ativa na plataforma. true com o banco antigo. */
  ativa?: boolean;
  /** Quando a oferta foi criada no Guru (a API informa). Kirvano: null. */
  criada_na_plataforma?: string | null;
  /**
   * Quando a oferta foi alterada no Guru. Só informativa: desde 06/10/2026 nem
   * o corte das antigas nem o selo Nova usam esta data (o Guru mexeu em todas
   * as ofertas de uma vez em outubro de 2026).
   */
  alterada_na_plataforma?: string | null;
  /** Quando a linha entrou em guru_ofertas. */
  adicionada_em?: string | null;
  /** Preço em reais, quando a plataforma informa. */
  valor?: number | null;
  /** Link do checkout (sempre https). */
  checkout_url?: string | null;
}

/**
 * As ofertas da aba Ofertas: as que já venderam, da que vendeu mais
 * recentemente para a mais antiga e depois as cadastradas que ainda não
 * venderam (migração 20261005200000), pela data de criação.
 *
 * As vendidas saem das vendas, não de `guru_ofertas`: aquela tabela só se
 * preenche quando um webhook chega e o histórico foi importado direto para
 * `guru_vendas`. As sem venda saem de `guru_ofertas`, que agora também recebe
 * as ofertas buscadas na API do Guru (Edge Function guru-ofertas) e as do
 * Kirvano adicionadas pelo link do checkout. É isso que deixa o dono escolher o
 * grupo e a validade ANTES de abrir as vendas.
 *
 * Com o banco antigo os campos novos não vêm: a linha fica `sem_vendas: false`
 * e `ativa: true` e a tela se comporta como antes. Sem `duracao_dias` (banco
 * de antes da migração 20261006230000), a oferta aparece sem prazo.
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
      sem_vendas: o.sem_vendas === true,
      vendas_como_item: Number(o.vendas_como_item ?? 0) || 0,
      ativa: o.ativa == null ? true : !!o.ativa,
      duracao_dias: diasOuNulo(o.duracao_dias),
      // numeric do Postgres pode chegar como texto pelo PostgREST.
      valor: o.valor == null || !Number.isFinite(Number(o.valor)) ? null : Number(o.valor),
    }));
}

/** Dias de validade como o banco devolve (int, às vezes texto): número inteiro positivo ou null. */
function diasOuNulo(v: unknown): number | null {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
}

/** O efeito de salvar uma oferta, da RPC `guru_oferta_salvar`. */
export interface PreviaDaOferta {
  oferta_id: string;
  nome: string;
  produto_nome: string | null;
  group_id: string | null;
  /** A validade em dias que a oferta passa a ter (null: sem prazo). */
  duracao_dias: number | null;
  /**
   * A validade gravada no banco agora (null: sem prazo). undefined quando o
   * banco não manda a chave: aí vale a que a tela mostra.
   */
  duracao_dias_antes?: number | null;
  /** A validade é diferente da que está gravada no banco agora. */
  muda_validade: boolean;
  muda_grupo: boolean;
  /** Validade ou grupo mudam: só então o acesso de quem comprou é recalculado. */
  muda_acesso: boolean;
  /** Contas que continuam com acesso, mas com fim mais cedo. */
  contas_encurtam: number;
  /** O fim mais próximo entre as contas que encurtam. */
  primeiro_corte_em: string | null;
  /** Contas sem acesso hoje por esta oferta que passam a ter. */
  contas_voltam: number;
  /**
   * Das que voltam, as que hoje estão sem linha nenhuma no grupo da oferta,
   * apesar da compra, e que a gravação devolve: quase sempre alguém tirou o
   * grupo à mão. Pede confirmação. 0 com o banco que não tem a chave.
   */
  contas_voltam_sem_vinculo?: number;
  /** Pessoas com venda paga desta oferta, com ou sem conta. */
  compradores: number;
  /**
   * Das de cima, as que pela validade nova já estão com o prazo acabado (o
   * fim contado da compra delas já passou): pagaram e não têm acesso por esta
   * oferta. 0 sem validade.
   */
  compradores_prazo_acabado: number;
  /**
   * Das mesmas pessoas, as que já estavam com o prazo acabado pela validade
   * gravada agora: a diferença é quem ESTA mudança corta. undefined quando o
   * banco não manda a chave.
   */
  compradores_prazo_acabado_antes?: number;
  contas_com_acesso_hoje: number;
  /** Contas que ficam sem o grupo desta oferta no momento em que salvar. */
  contas_perdem_agora: number;
  simulado: boolean;
  resultado: { direitos_alterados: number; contas_sincronizadas: number } | null;
  /**
   * Vendas paradas por esta oferta (sem grupo ou com o prazo acabado) que a
   * gravação devolveu para a fila (migração 20260916120000). 0 na simulação,
   * quando o grupo e a validade não mudaram e com o banco que não tem a chave.
   */
  reenfileiradas?: number;
}

/**
 * Grupo e validade (em dias) de UMA oferta.
 *
 * Com `simular` (padrão) não grava: devolve o efeito, que a tela mostra antes
 * de gravar. Sem, grava, recalcula o fim do acesso de quem já comprou (pela
 * data da compra de cada um) e ressincroniza as contas (migração
 * 20261006230000).
 *
 * O banco de antes da migração só conhece `p_data_vencimento`: a chamada volta
 * PGRST202 e a tela diz que falta aplicar a atualização no banco. As chaves da
 * resposta são as da migração (`duracao_dias`, `duracao_dias_antes`,
 * `muda_validade`, `compradores_prazo_acabado`, `compradores_prazo_acabado_antes`,
 * `contas_voltam_sem_vinculo`); os nomes de antes
 * (`muda_vencimento`, `compradores_sem_acesso_pela_data`), que ela repete
 * com o sentido novo, só valem quando os novos faltam.
 */
export async function salvarOferta(
  ofertaId: string,
  campos: { group_id: string | null; duracao_dias: number | null },
  simular = true,
): Promise<PreviaDaOferta> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (cal() as any).rpc('guru_oferta_salvar', {
    p_oferta_id: ofertaId,
    p_group_id: campos.group_id,
    p_duracao_dias: campos.duracao_dias,
    p_simular: simular,
  });
  if (error) throw error;
  const p = (data ?? {}) as Partial<PreviaDaOferta> & {
    muda_vencimento?: boolean; compradores_sem_acesso_pela_data?: number;
  };
  const n = (v: unknown) => Number(v ?? 0);
  const mudaValidade = !!(p.muda_validade ?? p.muda_vencimento);
  return {
    oferta_id: p.oferta_id ?? ofertaId,
    nome: p.nome ?? ofertaId,
    produto_nome: p.produto_nome ?? null,
    group_id: p.group_id ?? null,
    // O banco devolve a validade que grava; sem a chave, vale a que foi pedida.
    duracao_dias: 'duracao_dias' in p ? diasOuNulo(p.duracao_dias) : campos.duracao_dias,
    duracao_dias_antes: 'duracao_dias_antes' in p ? diasOuNulo(p.duracao_dias_antes) : undefined,
    muda_validade: mudaValidade,
    muda_grupo: !!p.muda_grupo,
    muda_acesso: p.muda_acesso == null ? mudaValidade || !!p.muda_grupo : !!p.muda_acesso,
    contas_encurtam: n(p.contas_encurtam),
    primeiro_corte_em: p.primeiro_corte_em ?? null,
    contas_voltam: n(p.contas_voltam),
    contas_voltam_sem_vinculo: n(p.contas_voltam_sem_vinculo),
    compradores: n(p.compradores),
    compradores_prazo_acabado: n(p.compradores_prazo_acabado ?? p.compradores_sem_acesso_pela_data),
    compradores_prazo_acabado_antes: p.compradores_prazo_acabado_antes == null ? undefined : n(p.compradores_prazo_acabado_antes),
    contas_com_acesso_hoje: n(p.contas_com_acesso_hoje),
    contas_perdem_agora: n(p.contas_perdem_agora),
    simulado: p.simulado !== false,
    resultado: p.resultado ?? null,
    reenfileiradas: n(p.reenfileiradas),
  };
}

/** Uma pessoa (pelo e-mail) na prévia da mudança de uma oferta. */
export interface CompradorDaPrevia {
  /** O e-mail normalizado da pessoa; sem e-mail, o id do comprador. */
  chave: string;
  nome: string | null;
  email: string | null;
  /** A compra paga mais recente desta oferta (confirmação, senão pedido). */
  compra_em: string | null;
  /** Até quando vale pela validade pedida; null é sem prazo. */
  fim: string | null;
  /** Ainda dentro do prazo (ou sem prazo). Fora dele a tela deixa a data em branco. */
  vale: boolean;
  /** Dentro do prazo pela validade gravada agora. vale_antes e não vale = ESTA mudança corta. */
  vale_antes: boolean;
}

/**
 * Quem comprou a oferta e até quando cada um fica com acesso pela validade
 * `dias` (null: sem prazo), contada da compra de cada um. Uma linha por
 * pessoa (e-mail), como o banco libera; direito retirado à mão não vale (RPC
 * guru_oferta_compradores_previa, migrações 20261007150000 e 20261007160000).
 * O grupo não entra: sem grupo ninguém tem acesso, e quem decide isso é a
 * tela. Só lê.
 */
export async function listarCompradoresDaPrevia(
  ofertaId: string,
  dias: number | null,
): Promise<CompradorDaPrevia[]> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (cal() as any).rpc('guru_oferta_compradores_previa', {
    p_oferta_id: ofertaId,
    p_duracao_dias: dias,
  });
  if (error) throw error;
  return ((data ?? []) as Array<Record<string, unknown>>).map((l, i) => ({
    chave: String(l.chave ?? l.comprador_id ?? i),
    nome: (l.nome as string | null) ?? null,
    email: (l.email as string | null) ?? null,
    compra_em: (l.compra_em as string | null) ?? null,
    fim: (l.fim as string | null) ?? null,
    vale: l.vale !== false,
    vale_antes: l.vale_antes !== false,
  }));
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

// ── Ofertas antes da primeira venda (Edge Function guru-ofertas) ──────────
//
// Pedido do dono (05/10/2026): oferta nova do Guru e do Kirvano aparece em
// Grupos de acesso, Ofertas ANTES da primeira venda, para ele marcar o grupo e
// a validade antes de abrir as vendas. O Guru tem API de ofertas, então a
// guru-ofertas busca sozinha de 10 em 10 minutos e o botão "Atualizar ofertas"
// busca na hora. O Kirvano não tem: o dono cola o link do checkout, a função lê
// o produto e o preço e a tela grava pela RPC guru_oferta_kirvano_adicionar.

/** Uma oferta que a busca no Guru acabou de trazer para a lista. */
export interface NovaOferta { oferta_id: string; nome: string | null; produto_nome: string | null }

export interface ResultadoDasOfertas {
  ok: boolean;
  // `string & {}`: a função pode ganhar um código novo antes da tela; ele cai
  // no aviso de erro com a frase que veio, em vez de quebrar.
  codigo?: 'ocupado' | 'sem_token' | 'guru_recusou' | 'guru_fora' | 'banco_antigo' | 'erro'
         | 'nao_publicada' | 'sem_conexao' | 'recusado' | (string & Record<never, never>);
  erro?: string;
  /**
   * Nenhum produto ficou de fora por motivo PASSAGEIRO (tempo, erro do Guru,
   * 429 repetido). Os recusados não contam aqui: veja `produtos_recusados`.
   */
  completa?: boolean;
  /** Dos que ficaram de fora, algum foi pelo prazo da busca. */
  parou_pelo_tempo?: boolean;
  /**
   * Produtos cujas ofertas o Guru recusou mostrar (403, 404 ou 422 só naquele
   * produto: co-produção, marketplace). Não é falha passageira: a próxima
   * rodada vai recusar de novo, então não pode virar "a busca parou"
   * (crítica de 05/10/2026).
   */
  produtos_recusados?: number;
  /** Os que ficaram de fora por motivo passageiro (sem os recusados). */
  produtos_com_falha?: number;
  ofertas_novas?: number;
  novas?: NovaOferta[];
  ofertas_desativadas?: number;
  produtos_lidos?: number;
  ofertas_lidas?: number;
}

/** As frases de quando a Edge Function nem respondeu como devia. */
interface FrasesDaFuncao {
  naoPublicada: string;
  semConexao: string;
  recusado: string;
  comErro: (status: number) => string;
  semResposta: string;
}

const FRASES_DA_ATUALIZACAO: FrasesDaFuncao = {
  naoPublicada: 'A atualização das ofertas ainda não está publicada.',
  semConexao: 'Sem conexão com a atualização das ofertas.',
  recusado: 'A atualização das ofertas não aceitou o pedido desta tela.',
  comErro: (status) => `A atualização das ofertas respondeu com erro (${status}).`,
  semResposta: 'Não foi possível chamar a atualização das ofertas.',
};

const FRASES_DA_LEITURA: FrasesDaFuncao = {
  naoPublicada: 'A leitura do link do Kirvano ainda não está publicada.',
  semConexao: 'Sem conexão com a leitura do link do Kirvano.',
  recusado: 'A leitura do link do Kirvano não aceitou o pedido desta tela.',
  comErro: (status) => `A leitura do link do Kirvano respondeu com erro (${status}).`,
  semResposta: 'Não foi possível chamar a leitura do link do Kirvano.',
};

/**
 * O que dizer quando o `invoke` falhou. O mesmo jeito de `erroDoProcessador` e
 * de `enviarEmailPara`: 404 é função não publicada, falha de rede é sem
 * conexão, 401 e 403 são a porta recusando e nos outros status a função manda
 * a frase no corpo (`erro`), que o `invoke` esconde atrás de um "non-2xx".
 */
async function falhaDaFuncao(e: unknown, frases: FrasesDaFuncao): Promise<{ ok: false; codigo: string; erro: string }> {
  const erro = e as { name?: string; context?: { status?: unknown; json?: () => Promise<unknown> } } | null;
  const status = typeof erro?.context?.status === 'number' ? erro.context.status : null;
  if (status === 404) return { ok: false, codigo: 'nao_publicada', erro: frases.naoPublicada };
  if (erro?.name === 'FunctionsFetchError' || erro?.name === 'FunctionsRelayError' || e instanceof TypeError) {
    return { ok: false, codigo: 'sem_conexao', erro: frases.semConexao };
  }
  if (status === 401 || status === 403) return { ok: false, codigo: 'recusado', erro: frases.recusado };
  if (status) {
    let corpo: unknown = null;
    try {
      corpo = typeof erro?.context?.json === 'function' ? await erro.context.json() : null;
    } catch {
      corpo = null;
    }
    const frase = corpo && typeof corpo === 'object' ? (corpo as { erro?: unknown }).erro : null;
    return {
      ok: false, codigo: 'erro',
      erro: typeof frase === 'string' && frase.trim() ? frase.trim() : frases.comErro(status),
    };
  }
  return { ok: false, codigo: 'erro', erro: frases.semResposta };
}

/** Número que veio da função, ou undefined (nunca NaN na tela). */
const numeroOuNada = (v: unknown): number | undefined =>
  v == null || v === '' || !Number.isFinite(Number(v)) ? undefined : Number(v);

const textoOuNulo = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);

const corpoDaFuncao = (data: unknown): Record<string, unknown> | null =>
  data && typeof data === 'object' && !Array.isArray(data) ? data as Record<string, unknown> : null;

/**
 * Busca no Guru as ofertas novas agora (o botão "Atualizar ofertas"). O mesmo
 * que o agendador faz de 10 em 10 minutos.
 *
 * NUNCA lança: o botão só mostra o aviso. Resposta da função com `ok: false`
 * (Guru recusou o token, outra busca em curso, banco sem a migração) vem com o
 * código e a frase dela. Qualquer corpo que não diga `ok: true` com todas as
 * letras não prova que a busca rodou.
 */
export async function atualizarOfertas(): Promise<ResultadoDasOfertas> {
  try {
    const { data, error } = await supabase.functions.invoke('guru-ofertas', { body: { modo: 'sincronizar' } });
    if (error) return await falhaDaFuncao(error, FRASES_DA_ATUALIZACAO);
    const corpo = corpoDaFuncao(data);
    if (corpo?.ok === true) {
      const novas = (Array.isArray(corpo.novas) ? corpo.novas : [])
        .map(corpoDaFuncao)
        .filter((n): n is Record<string, unknown> => !!n && typeof n.oferta_id === 'string' && !!n.oferta_id)
        .map((n) => ({
          oferta_id: String(n.oferta_id), nome: textoOuNulo(n.nome), produto_nome: textoOuNulo(n.produto_nome),
        }));
      return {
        ok: true,
        completa: typeof corpo.completa === 'boolean' ? corpo.completa : undefined,
        parou_pelo_tempo: typeof corpo.parou_pelo_tempo === 'boolean' ? corpo.parou_pelo_tempo : undefined,
        produtos_recusados: numeroOuNada(corpo.produtos_recusados),
        produtos_com_falha: numeroOuNada(corpo.produtos_com_falha),
        ofertas_novas: numeroOuNada(corpo.ofertas_novas),
        novas,
        ofertas_desativadas: numeroOuNada(corpo.ofertas_desativadas),
        produtos_lidos: numeroOuNada(corpo.produtos_lidos),
        ofertas_lidas: numeroOuNada(corpo.ofertas_lidas),
      };
    }
    const frase = textoOuNulo(corpo?.erro);
    if (corpo?.ok === false && frase) {
      return { ok: false, codigo: textoOuNulo(corpo.codigo) ?? 'erro', erro: frase };
    }
    return { ok: false, codigo: 'erro', erro: 'A atualização das ofertas não confirmou o resultado.' };
  } catch (e) {
    return falhaDaFuncao(e, FRASES_DA_ATUALIZACAO);
  }
}

/**
 * A busca deixou de fora produto que a próxima rodada pega: parou pelo tempo
 * ou teve falha passageira. Produto que o Guru RECUSA (403 só nas ofertas
 * dele) não conta: ele recusaria sempre e o aviso "continua sozinha" ficaria
 * na tela para sempre, prometendo o que não vem (crítica de 05/10/2026). A
 * guru-ofertas já deixa os recusados fora do `completa`, então basta ele.
 */
const buscaParouAntesDoFim = (r: ResultadoDasOfertas): boolean => r.completa === false;

/**
 * O aviso do botão "Atualizar ofertas": o tipo do toast, a frase e, quando há
 * oferta nova, os nomes. Sempre começa por "Guru": o Kirvano não tem busca, e
 * "nenhuma oferta nova" leria como "em lugar nenhum".
 */
export function avisoDasOfertas(r: ResultadoDasOfertas): {
  tipo: 'success' | 'warning' | 'info' | 'error'; titulo: string; descricao?: string;
} {
  if (!r.ok && r.codigo === 'ocupado') {
    return { tipo: 'info', titulo: 'As ofertas do Guru já estão sendo atualizadas. Tente de novo em 1 minuto.' };
  }
  if (!r.ok) return { tipo: 'error', titulo: r.erro || 'Não foi possível atualizar as ofertas.' };

  const n = r.ofertas_novas ?? 0;
  let titulo = n === 0 ? 'Guru: nenhuma oferta nova.'
    : n === 1 ? 'Guru: 1 oferta nova.'
      : `Guru: ${n.toLocaleString('pt-BR')} ofertas novas.`;
  const parou = buscaParouAntesDoFim(r);
  if (parou) titulo += ' A busca parou antes do fim e continua sozinha em alguns minutos.';

  const partes: string[] = [];
  if (n > 0) {
    const nomes = (r.novas ?? []).slice(0, 3).map((o) => (o.nome || o.produto_nome || o.oferta_id).replace(/\s+/g, ' ').trim());
    if (nomes.length) partes.push(`${nomes.join('; ')}${n > 3 ? ` e mais ${(n - 3).toLocaleString('pt-BR')}` : ''}`);
  }
  // Os recusados vão na descrição, sem virar aviso amarelo: não há o que o
  // dono fazer, mas sem a frase ele não saberia por que a oferta daquele
  // produto não aparece.
  const recusados = r.produtos_recusados ?? 0;
  if (recusados > 0) {
    partes.push(recusados === 1
      ? 'O Guru não deixou ler as ofertas de 1 produto.'
      : `O Guru não deixou ler as ofertas de ${recusados.toLocaleString('pt-BR')} produtos.`);
  }
  return {
    tipo: parou ? 'warning' : 'success',
    titulo,
    ...(partes.length ? { descricao: partes.join('. ') } : {}),
  };
}

/** A oferta principal do link do Kirvano, como a guru-ofertas leu. */
export interface OfertaKirvanoLida {
  oferta_uuid: string; oferta_id: string; produto_id: string | null; produto_nome: string | null;
  valor: number | null; checkout_url: string; ja_existe: boolean; tem_vendas: boolean;
}
/** Um order bump da oferta lida (o JSON do checkout lista os uuids deles). */
export interface OrderBumpKirvano {
  oferta_uuid: string; oferta_id: string; nome: string | null; produto_id: string | null;
  produto_nome: string | null; valor: number | null; ja_existe: boolean;
}
export interface LeituraKirvano {
  ok: boolean;
  codigo?: 'link_invalido' | 'nao_encontrada' | 'nao_publicada' | 'sem_conexao' | 'recusado' | 'erro'
         | (string & Record<never, never>);
  erro?: string;
  /** O produto e o preço vieram do Kirvano. false: o dono escolhe o produto. */
  lida?: boolean;
  motivo?: string | null;
  oferta?: OfertaKirvanoLida;
  order_bumps?: OrderBumpKirvano[];
}

const ofertaKirvanoDaResposta = (x: unknown): OfertaKirvanoLida | null => {
  const o = corpoDaFuncao(x);
  const uuid = textoOuNulo(o?.oferta_uuid);
  const id = textoOuNulo(o?.oferta_id);
  if (!o || !uuid || !id) return null;
  return {
    oferta_uuid: uuid, oferta_id: id,
    produto_id: textoOuNulo(o.produto_id), produto_nome: textoOuNulo(o.produto_nome),
    valor: numeroOuNada(o.valor) ?? null,
    checkout_url: textoOuNulo(o.checkout_url) ?? `https://pay.kirvano.com/${uuid}`,
    ja_existe: o.ja_existe === true, tem_vendas: o.tem_vendas === true,
  };
};

const bumpDaResposta = (x: unknown): OrderBumpKirvano | null => {
  const b = corpoDaFuncao(x);
  const uuid = textoOuNulo(b?.oferta_uuid);
  const id = textoOuNulo(b?.oferta_id);
  if (!b || !uuid || !id) return null;
  return {
    oferta_uuid: uuid, oferta_id: id, nome: textoOuNulo(b.nome),
    produto_id: textoOuNulo(b.produto_id), produto_nome: textoOuNulo(b.produto_nome),
    valor: numeroOuNada(b.valor) ?? null, ja_existe: b.ja_existe === true,
  };
};

/**
 * Lê o link do checkout do Kirvano na guru-ofertas (modo kirvano_ler): o uuid
 * da oferta, o produto, o preço e os order bumps. Não grava nada; quem grava é
 * `adicionarOfertaKirvano`. NUNCA lança.
 */
export async function lerOfertaKirvano(link: string): Promise<LeituraKirvano> {
  try {
    const { data, error } = await supabase.functions.invoke('guru-ofertas', { body: { modo: 'kirvano_ler', link } });
    if (error) return await falhaDaFuncao(error, FRASES_DA_LEITURA);
    const corpo = corpoDaFuncao(data);
    if (corpo?.ok === true) {
      const oferta = ofertaKirvanoDaResposta(corpo.oferta);
      if (oferta) {
        return {
          ok: true,
          lida: corpo.lida === true,
          motivo: textoOuNulo(corpo.motivo),
          oferta,
          order_bumps: (Array.isArray(corpo.order_bumps) ? corpo.order_bumps : [])
            .map(bumpDaResposta)
            .filter((b): b is OrderBumpKirvano => !!b),
        };
      }
    } else {
      const frase = textoOuNulo(corpo?.erro);
      if (corpo?.ok === false && frase) return { ok: false, codigo: textoOuNulo(corpo.codigo) ?? 'erro', erro: frase };
    }
    return { ok: false, codigo: 'erro', erro: 'A leitura do link do Kirvano não confirmou o resultado.' };
  } catch (e) {
    return falhaDaFuncao(e, FRASES_DA_LEITURA);
  }
}

export interface OfertaKirvanoAdicionada {
  oferta_id: string; produto_id: string; nome: string; produto_nome: string | null;
  ja_existia: boolean; tem_vendas: boolean;
}

/**
 * Grava a oferta do Kirvano em `guru_ofertas` (RPC guru_oferta_kirvano_adicionar):
 * `oferta` é o uuid, o link ou `kirvano:<uuid>`; o banco tira o uuid e confere
 * o produto. Nunca muda grupo, validade nem o produto de oferta que já existe.
 * Lança o erro do banco.
 */
export async function adicionarOfertaKirvano(c: {
  oferta: string; produto_id: string; produto_nome?: string | null; nome?: string | null; valor?: number | null;
}): Promise<OfertaKirvanoAdicionada> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (cal() as any).rpc('guru_oferta_kirvano_adicionar', {
    p_oferta: c.oferta,
    p_produto_id: c.produto_id,
    p_produto_nome: c.produto_nome ?? null,
    p_nome: c.nome ?? null,
    p_valor: c.valor ?? null,
  });
  if (error) throw error;
  const d = corpoDaFuncao(data) ?? {};
  return {
    oferta_id: String(d.oferta_id ?? ''),
    produto_id: String(d.produto_id ?? c.produto_id),
    nome: typeof d.nome === 'string' ? d.nome : '',
    produto_nome: textoOuNulo(d.produto_nome),
    ja_existia: d.ja_existia === true,
    tem_vendas: d.tem_vendas === true,
  };
}

/**
 * Tira da lista a oferta do Kirvano adicionada pelo link e ainda sem venda
 * (RPC guru_oferta_kirvano_remover; o banco recusa as outras). Lança o erro.
 */
export async function removerOfertaKirvano(ofertaId: string): Promise<void> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { error } = await (cal() as any).rpc('guru_oferta_kirvano_remover', { p_oferta_id: ofertaId });
  if (error) throw error;
}

/** Os produtos do Kirvano que o sistema conhece (guru_produtos com id 'kirvano:%'), por nome. Lança. */
export async function listarProdutosKirvano(): Promise<Array<{ produto_id: string; nome: string }>> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (cal() as any).from('guru_produtos')
    .select('produto_id, nome').like('produto_id', 'kirvano:%').order('nome');
  if (error) throw error;
  return ((data ?? []) as Array<{ produto_id: string; nome: string | null }>)
    .map((p) => ({ produto_id: p.produto_id, nome: (p.nome ?? '').replace(/\s+/g, ' ').trim() }));
}

/** Frase do banco com ponto final, para não emendar na frase seguinte. */
const comPonto = (s: string) => (/[.!?]$/.test(s.trim()) ? s.trim() : `${s.trim()}.`);

/**
 * A frase do erro das RPCs do Kirvano para o toast. PGRST202 é o banco sem a
 * migração 20261005200000 (o site pode ir antes do banco).
 */
export function erroDaOfertaKirvano(e: unknown, acao: 'adicionar' | 'remover'): string {
  const erro = e as { code?: string; message?: string } | null;
  if (erro?.code === 'PGRST202') {
    return acao === 'adicionar'
      ? 'A adição de ofertas do Kirvano ainda não está disponível: falta aplicar no banco a atualização das ofertas.'
      : 'A remoção de ofertas do Kirvano ainda não está disponível: falta aplicar no banco a atualização das ofertas.';
  }
  const msg = (erro?.message ?? '').trim();
  return `Não foi possível ${acao} a oferta${msg ? `: ${comPonto(msg)}` : '.'}`;
}

export interface EstadoDasOfertas {
  ultima_em: string | null; ultima_completa: boolean | null;
  ultimo_erro: string | null; ultimo_erro_em: string | null; rodando_desde: string | null;
}

/**
 * A linha de guru_ofertas_sincronizacao: quando a busca no Guru rodou por
 * último e a última falha. null em QUALQUER erro (banco antigo, sem
 * permissão): o aviso de falha só some, nunca quebra a tela.
 */
export async function lerEstadoDasOfertas(): Promise<EstadoDasOfertas | null> {
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data, error } = await (cal() as any).from('guru_ofertas_sincronizacao')
      .select('ultima_em, ultima_completa, ultimo_erro, ultimo_erro_em, rodando_desde')
      .maybeSingle();
    const d = corpoDaFuncao(data);
    if (error || !d) return null;
    return {
      ultima_em: textoOuNulo(d.ultima_em),
      ultima_completa: typeof d.ultima_completa === 'boolean' ? d.ultima_completa : null,
      ultimo_erro: textoOuNulo(d.ultimo_erro),
      ultimo_erro_em: textoOuNulo(d.ultimo_erro_em),
      rodando_desde: textoOuNulo(d.rodando_desde),
    };
  } catch {
    return null;
  }
}

// ── Vendas paradas de volta à fila ────────────────────────────────────────

export interface ResultadoDoProcessamento {
  ok: boolean;
  /** Frase para o admin quando não deu certo. Nunca é o erro cru. */
  erro?: string;
}

/** O que dizer quando o processador não respondeu como devia. */
function erroDoProcessador(e: unknown): string {
  const erro = e as { name?: string; context?: { status?: unknown } } | null;
  const status = typeof erro?.context?.status === 'number' ? erro.context.status : null;
  if (status === 404) return 'O processador de vendas ainda não está publicado.';
  if (erro?.name === 'FunctionsFetchError' || erro?.name === 'FunctionsRelayError' || e instanceof TypeError) {
    return 'Sem conexão com o processador de vendas.';
  }
  if (status === 401 || status === 403) return 'O processador de vendas não aceitou o pedido desta tela.';
  if (status) return `O processador de vendas respondeu com erro (${status}).`;
  return 'Não foi possível chamar o processador de vendas.';
}

/**
 * Pede ao processador para andar com a fila agora.
 *
 * Gravar o grupo ou a validade de uma oferta devolve para a fila as vendas
 * que estavam paradas por ela (`guru_reenfileirar_por_oferta`, migração
 * 20260916120000). Só que não existe rotina periódica: sem este empurrão, a
 * venda devolvida só andaria quando chegasse a próxima venda pelo webhook. Até
 * lá, o cliente que pagou ficaria esperando sem ninguém saber.
 *
 * NUNCA lança: quando isto roda, a gravação da oferta já deu certo. Uma falha
 * aqui só adia a conferência para a próxima venda, e quem chama decide se avisa.
 *
 * Uma chamada basta: o próprio processador repete os lotes até a fila esvaziar
 * ou o tempo acabar. Os números que ele devolve (inclusive quantas vendas
 * ficaram na fila) não mudam nada na tela; só o `ok` é lido.
 */
export async function processarVendasParadas(): Promise<ResultadoDoProcessamento> {
  try {
    const { data, error } = await supabase.functions.invoke('guru-processador', {
      body: { modo: 'processar' },
    });
    if (error) return { ok: false, erro: erroDoProcessador(error) };
    // O processador responde `{ ok: true, ... }`. Qualquer outra coisa (corpo
    // vazio, texto, `ok` ausente) não prova que a fila andou.
    const corpo = (data && typeof data === 'object' ? data : {}) as { ok?: unknown };
    if (corpo.ok !== true) return { ok: false, erro: 'O processador de vendas não confirmou o processamento.' };
    return { ok: true };
  } catch (e) {
    return { ok: false, erro: erroDoProcessador(e) };
  }
}

// ── Clientes por oferta ───────────────────────────────────────────────────

/** Tamanho da página da lista de Clientes: o banco pagina, a tela só pede. */
const POR_PAGINA = 50;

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
  /**
   * O período da COMPRA, em aaaa-mm-dd, pelo dia de Brasília (o banco faz a
   * conta do fuso). Os dois valem sozinhos: só `de` é "daquele dia em diante"
   * e só `ate` é "até aquele dia". Vazio = sem limite daquele lado.
   */
  de?: string;
  ate?: string;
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
    // O período só vai quando está escolhido (06/10/2026). Sem período a
    // chamada é a mesma de antes do filtro, e a lista continua abrindo com o
    // banco ainda sem p_de e p_ate: o PostgREST recusa nome de parâmetro que a
    // função não tem, até com valor nulo.
    ...(filtro.de ? { p_de: filtro.de } : {}),
    ...(filtro.ate ? { p_ate: filtro.ate } : {}),
  });
  if (error) throw error;

  const linhas = (data ?? []) as Array<ClienteOferta & { total: number }>;
  return {
    linhas: linhas.map((l) => ({ ...l, valor: l.valor == null ? null : Number(l.valor) })),
    total: linhas.length ? Number(linhas[0].total) : 0,
  };
}
