// Funções do admin para as compras das plataformas de venda (Guru e Kirvano):
// buscar vendas novas, a prévia e o envio do aviãozinho em Configurações,
// Clientes, e o grupo e o vencimento de cada oferta em Configurações, Grupos de
// acesso, Ofertas.
//
// Decisão do dono de 16/09/2026: a aba Plataformas saiu e o acesso de quem
// compra depende só do grupo e do vencimento da OFERTA. Produto ligado, grupo
// do produto e prazo em dias deixaram de contar, e as funções que só serviam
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
  /**
   * Vendas paradas por esta oferta (sem grupo ou vencida) que a gravação
   * devolveu para a fila (migração 20260916120000). 0 na simulação, quando o
   * grupo e o vencimento não mudaram e com o banco anterior, que não tem a chave.
   */
  reenfileiradas?: number;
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
    reenfileiradas: n(p.reenfileiradas),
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
 * Gravar o grupo ou o vencimento de uma oferta devolve para a fila as vendas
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
