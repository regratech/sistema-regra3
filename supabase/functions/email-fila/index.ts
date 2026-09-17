// Edge Function: email-fila
//
// Manda, aos poucos, os e-mails dos envios para um grupo de acesso. A tela
// (Configurações, Grupos de acesso, lista de usuários do grupo) NÃO manda nada:
// ela cria um LOTE no banco (`calendario.email_lote_criar`, migração
// 20260915235000) e esta função esvazia a fila quando é chamada: de hora em
// hora pelo pg_cron, depois que o agendador for ligado na publicação
// (supabase/agendador/email-fila.sql), ou quando o admin clica em "Processar
// agora" em Configurações, E-mails, Comunicados.
//
// O CONVITE DA COMPRA (decisão do dono em 17/09/2026, migração 20260917130000):
// quem compra no Guru ou na Kirvano DAQUI EM DIANTE recebe o e-mail de acesso
// sozinho. O guru-processador cria a conta e deixa a linha em
// `guru_envio_email` (enviado_em nulo); esta função manda essas linhas ANTES dos
// lotes, com a mesma pausa e as mesmas conferências. Não passa pela trava do
// envio em massa: quem manda é o corte `email_config.convites_desde` (nulo =
// desligado), e compra anterior a ele não recebe nada sozinha. O agendador
// chama o modo "compras" de 5 em 5 minutos, para o comprador não esperar a hora
// cheia.
//
// POR QUE FILA (decisão do dono em 15/09/2026): o Resend grátis manda 100 por
// dia e 3.000 por mês. A cota é a MESMA dos e-mails de senha. Um grupo de 400
// pessoas mandado de uma vez travaria o "Esqueci minha senha" de todo mundo por
// dias. Quem decide quantos saem é o banco (`email_fila_pegar` usa
// `email_cota_disponivel`, que já desconta a reserva dos transacionais); aqui só
// se respeita o que ele entrega.
//
// A PORTA tem duas chaves, e só estas duas:
//   . o cabeçalho x-fila-secret igual ao segredo EMAIL_FILA_SECRET (o agendador,
//     que não tem JWT; publicado com verify_jwt = false, ver supabase/config.toml);
//   . o JWT de um admin (o botão da tela), conferido como no enviar-email.
//
// A TRAVA DE CLIENTE REAL (regra da casa: nada sai para cliente de verdade até o
// dono testar e aprovar) mora no servidor, em três camadas:
//   1. `email_fila_pegar` só entrega quem pode receber agora: item de lote real
//      com o envio em massa liberado, ou item de lote de teste cujo endereço
//      está na lista de teste ATUAL (liberar não abre lote de teste para ninguém);
//   2. `email_fila_conferir` confere de novo, destinatário por destinatário;
//   3. IMEDIATAMENTE antes de chamar o provedor, `email_config` é relida. Se o
//      dono travou o envio no meio da execução, o e-mail não sai. No lote de
//      acesso, `email_fila_conferir` também é chamada de novo nesse ponto: se a
//      pessoa saiu do grupo ou do filtro, virou membro de equipe, o grupo perdeu
//      as telas, o vínculo venceu ou a conta perdeu o acesso, o e-mail não sai.
//
// A ORDEM DE CADA DESTINATÁRIO: conferências (banco, endereço, DNS, lista de
// bloqueio), modelo, marca de "vai chamar o provedor", link, corpos, trava (e,
// no lote de acesso, o acesso) de novo, provedor, resultado. A marca vem antes
// do link porque, se a função morrer daí em diante, `email_fila_destravar` põe
// o destinatário em "incerto" e não reenvia: um convite novo invalidaria o link
// que talvez já tenha chegado.
//
// O LINK DO CONVITE é credencial de uso único. Ele só existe na memória desta
// execução e no corpo que vai para o provedor: NUNCA na fila, no log nem na
// auditoria (o corpo guardado é montado com o marcador, por `montarCorpos`).
//
// ERRO DE UM DESTINATÁRIO NÃO DERRUBA OS OUTROS: cada um roda no seu try. Erro
// antes do provedor devolve à fila com hora marcada; erro depois vira "incerto".
//
// Modos (no corpo, `{ modo }`):
//   processar   (padrão) manda os convites das compras e depois esvazia a fila
//               dos lotes, dentro do orçamento de tempo e do teto `por_execucao`
//   compras     só os convites das compras (o agendador de 5 em 5 minutos)
//   testar      diagnóstico sem segredo: liberado, pausa, cota, pendentes, provedor
//
// Resposta do processar: { ok, processados, enviados, bloqueados, falharam,
// incertos, adiados, convites_enviados, parou_por }. As contagens somam lotes e
// convites; `convites_enviados` diz quantos dos enviados eram convites de
// compra. Os valores de `parou_por` (a tela traduz):
//   null              a fila esvaziou (ou a cota disponível acabou): nada mais a pegar
//   devolucao         devolução acima do limite nas últimas 24 h: a fila foi pausada por 24 h
//   pausa             a fila está pausada (pausado_ate no futuro)
//   cota              o provedor respondeu que o limite dele acabou: a fila foi pausada por 1 h
//   tempo             o orçamento de tempo desta execução acabou
//   limite_da_rodada  a rodada já reservou `por_execucao` itens
//   auditoria         o provedor aceitou e a auditoria não gravou: a rodada para,
//                     porque a cota conta pelo que ficou registrado
//   configuracao      o provedor não está configurado (antes do laço: ok falso, 503) ou
//                     recusou um envio pela configuração (no meio do laço; no
//                     convite da compra, também a chave recusada: 401 ou 403)
//   provedor          o provedor está fora do ar (5xx) num convite da compra: o
//                     convite volta para a fila e a próxima rodada tenta de novo
//   erro              o banco falhou em algum passo da rodada (ok falso)
//
// Segredos:
//   EMAIL_FILA_SECRET   obrigatório para o agendador (o botão da tela usa o JWT)
//   RESEND_API_KEY, RESEND_FROM, EMAIL_PROVEDOR  ver ../_shared/email.ts
//   APP_URL             opcional (padrão https://regramais.regra3.com.br)
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient, type SupabaseClient } from "jsr:@supabase/supabase-js@2";
import {
  carregarModelo,
  checarEnderecos,
  enviarPeloProvedor,
  linkDaTelaDeSenha,
  MARCADOR_LINK,
  MENSAGEM_DO_MOTIVO,
  montarComunicado,
  montarCorpos,
  preencher,
  provedorAtual,
  provedorConfigurado,
  registrarEnvio,
  validarEndereco,
  valoresDoComunicado,
  type LinkTipo,
  type RegistroDeEnvio,
  type SituacaoDeEnvio,
} from "../_shared/email.ts";
import { MOLDURA_DO_COMUNICADO } from "../_shared/modelos-de-fabrica.ts";

/**
 * Até quando a função pega destinatário novo, contado da chegada do pedido. O
 * teto do Supabase é de 150 s de relógio: o destinatário que começa perto do
 * fim ainda tem conferências (3 s), modelo (5 s) e provedor (15 s) para caber.
 */
const ORCAMENTO_MS = 100_000;
/** Quantos destinatários cada ida ao banco reserva. Pouco, para a reserva não segurar cota à toa. */
const POR_VEZ = 5;
/** Teto do DNS e da lista de bloqueio. Ninguém está olhando: vale esperar um pouco. */
const TEMPO_DAS_CHECAGENS_MS = 3_000;
const TEMPO_DO_MODELO_MS = 5_000;
const TEMPO_DO_PROVEDOR_MS = 15_000;
/** Minutos sem resposta para uma reserva "enviando" voltar à fila (ou virar incerta). */
const MINUTOS_PARA_DESTRAVAR = 15;
/**
 * O disjuntor de devolução só olha a porcentagem a partir deste tanto de
 * envios em 24 h: com 3 envios, uma devolução já seria 33%.
 */
const MINIMO_PARA_O_DISJUNTOR = 20;
/**
 * Erro antes do provedor volta à fila; no erro de número igual a este vira
 * "falhou" com o motivo, para o lote não ficar pendente para sempre sem ninguém
 * saber por quê. Conta só os ERROS (`erros` da fila) e não as reservas: adiar
 * por cota, por link recente ou devolver a sobra da rodada não é erro.
 */
const MAX_ERROS = 5;

const QUINZE_MIN_MS = 15 * 60_000;
const UMA_HORA_MS = 60 * 60_000;
const UM_DIA_MS = 24 * UMA_HORA_MS;
/**
 * A chave de idempotência do Resend vale 24 h. Comunicado que ficou sem resposta
 * do provedor há mais que isto não é mandado de novo: se a primeira chamada
 * saiu, a mesma chave já não impediria a repetição. A hora de folga cobre a
 * diferença entre a chamada e a gravação de `sem_resposta_desde`.
 */
const PRAZO_DA_REPETICAO_MS = 23 * UMA_HORA_MS;

const CAL = "calendario";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-fila-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status, headers: { ...cors, "Content-Type": "application/json" },
  });

/** Comparação que não para no primeiro byte diferente (a mesma do guru-processador). */
function segredoConfere(recebido: string, esperado: string): boolean {
  const enc = new TextEncoder();
  const a = enc.encode(recebido);
  const b = enc.encode(esperado);
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i];
  return d === 0;
}

const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : {};
const texto = (v: unknown): string => (v == null ? "" : String(v).trim());
const numero = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const daquiA = (ms: number) => new Date(Date.now() + ms).toISOString();

/**
 * A mensagem de um erro, pronta para o log: sem endereço de e-mail e sem
 * sequência longa (link ou hash que um dia apareça numa mensagem de erro).
 */
const paraOLog = (e: unknown): string => {
  const bruto = e instanceof Error ? e.message : typeof e === "string" ? e : String(obj(e).message ?? e);
  return bruto
    .replace(/[^\s@<>()"',;]+@[^\s@<>()"',;]+/g, "[e-mail]")
    .replace(/[A-Za-z0-9_\-%.~]{24,}/g, "[...]")
    .slice(0, 300);
};

// ── O que vem do banco ────────────────────────────────────────────────────

/** Uma linha de `email_fila_pegar`: o destinatário com os dados do lote. */
interface ItemDaFila {
  id: string;
  lote_id: string;
  user_id: string;
  email: string;
  nome: string | null;
  /** Reservas, já contando esta. */
  tentativas: number;
  /** Tentativas anteriores que terminaram em erro interno. */
  erros: number;
  /** Primeira vez que o provedor não respondeu a este item (ISO), ou nulo. */
  sem_resposta_desde: string | null;
  mensagem: "comunicado" | "acesso";
  modo: "teste" | "real";
  assunto: string | null;
  texto: string | null;
  com_botao: boolean | null;
  nome_mensagem: string;
  criado_por: string | null;
  group_id: string;
  filtro: string;
}

/**
 * Por que a mensagem de acesso não sai para a conta, na ordem de
 * `email_fila_conferir`: o grupo do lote não abre nenhuma tela, o vínculo com
 * ele venceu ou a regra da conta (`email_acesso_da_conta`) diz que ela não entra.
 */
type MotivoDoAcesso = "grupo_sem_tela" | "conta_sem_acesso" | "conta_acesso_vencido";

/** O retorno de `email_fila_conferir`. */
interface Conferencia {
  lote_situacao: string;
  liberado: boolean;
  modo_ok: boolean;
  no_grupo: boolean;
  no_filtro: boolean;
  membro: boolean;
  bloqueio: unknown;
  email_atual: string | null;
  tem_senha: boolean;
  link_recente_em: string | null;
  /**
   * Só no lote de acesso: null quando a conta entra no sistema agora, senão o
   * código do bloqueio. No lote de comunicado é sempre null.
   */
  acesso_motivo: MotivoDoAcesso | null;
}

/**
 * O `acesso_motivo` da conferência de um lote de acesso. Um valor que não seja
 * um dos três códigos (não deveria vir) conta como sem acesso: na dúvida, não
 * manda. A chave AUSENTE quer dizer banco sem a regra do acesso (migração
 * 20260915235000 antiga) e vira erro, que devolve o item à fila sem mandar.
 */
function motivoDoAcesso(r: Record<string, unknown>): MotivoDoAcesso | null {
  if (!("acesso_motivo" in r)) {
    throw new Error("conferência sem acesso_motivo: falta aplicar a migração nova do envio para grupos");
  }
  const codigo = r.acesso_motivo;
  if (codigo == null) return null;
  return codigo === "grupo_sem_tela" || codigo === "conta_acesso_vencido" ? codigo : "conta_sem_acesso";
}

interface ConfigDaFila {
  massa_liberada: boolean;
  emails_de_teste: string[];
  /** O corte do convite automático da compra (ISO), ou nulo quando ele está desligado. */
  convites_desde: string | null;
  pausado_ate: string | null;
  pausa_motivo: string | null;
  limite_devolucao_pct: number;
  /** Teto de itens reservados na rodada inteira. */
  por_execucao: number;
}

/**
 * A linha única de `email_config`. `null` quando não deu para ler: quem chama
 * trata como TRAVADO (na dúvida, não manda).
 */
async function lerConfig(admin: SupabaseClient): Promise<ConfigDaFila | null> {
  try {
    const { data, error } = await admin.schema(CAL).from("email_config")
      .select("massa_liberada, emails_de_teste, convites_desde, pausado_ate, pausa_motivo, limite_devolucao_pct, por_execucao")
      .eq("id", true)
      .maybeSingle();
    if (error || !data) {
      if (error) console.error("email-fila: configuração não lida:", paraOLog(error));
      return null;
    }
    const r = obj(data);
    // O CHECK da tabela garante 1 a 100; fora disso (não deveria), o menor teto.
    const porExecucao = Math.floor(numero(r.por_execucao));
    return {
      massa_liberada: r.massa_liberada === true,
      emails_de_teste: Array.isArray(r.emails_de_teste)
        ? r.emails_de_teste.map((e) => texto(e).toLowerCase()).filter(Boolean)
        : [],
      convites_desde: texto(r.convites_desde) || null,
      pausado_ate: texto(r.pausado_ate) || null,
      pausa_motivo: texto(r.pausa_motivo) || null,
      limite_devolucao_pct: numero(r.limite_devolucao_pct),
      por_execucao: porExecucao >= 1 ? Math.min(porExecucao, 100) : 1,
    };
  } catch (e) {
    console.error("email-fila: configuração não lida:", paraOLog(e));
    return null;
  }
}

/**
 * A mesma regra de `email_fila_pegar`: lote de teste só para a lista de teste
 * atual (liberado ou não); lote real só com o envio em massa liberado.
 */
const podeReceber = (cfg: ConfigDaFila, item: ItemDaFila): boolean =>
  item.modo === "teste" ? cfg.emails_de_teste.includes(item.email) : cfg.massa_liberada;

/** Comunicado que ficou sem resposta do provedor há mais tempo do que a chave de idempotência cobre. */
const semRespostaVencida = (item: ItemDaFila): boolean => {
  if (!item.sem_resposta_desde) return false;
  const desde = new Date(item.sem_resposta_desde).getTime();
  // Data ilegível: na dúvida, não repete.
  return !Number.isFinite(desde) || Date.now() - desde > PRAZO_DA_REPETICAO_MS;
};

const pausadoAgora = (cfg: ConfigDaFila): boolean =>
  !!cfg.pausado_ate && new Date(cfg.pausado_ate).getTime() > Date.now();

type SituacaoFinal = "pendente" | "enviado" | "falhou" | "bloqueado" | "incerto" | "cancelado";

interface Conclusao {
  motivo?: string | null;
  erro?: string | null;
  provedorId?: string | null;
  modeloUsado?: string | null;
  linkTipo?: LinkTipo | null;
  proximaEm?: string | null;
}

/**
 * Tira o destinatário de "enviando". NUNCA lança: se o banco falhar, a reserva
 * fica e `email_fila_destravar` resolve na próxima execução (volta à fila se o
 * provedor não foi chamado, "incerto" se foi).
 */
async function concluir(
  admin: SupabaseClient, id: string, situacao: SituacaoFinal, c: Conclusao = {},
): Promise<boolean> {
  try {
    const { error } = await admin.schema(CAL).rpc("email_fila_concluir", {
      p_id: id,
      p_situacao: situacao,
      p_motivo: c.motivo ?? null,
      p_erro: c.erro ?? null,
      p_provedor_id: c.provedorId ?? null,
      p_modelo_usado: c.modeloUsado ?? null,
      p_link_tipo: c.linkTipo ?? null,
      p_proxima_em: c.proximaEm ?? null,
    });
    if (error) {
      console.error(`email-fila: item ${id} não concluído (${situacao}):`, paraOLog(error));
      return false;
    }
    return true;
  } catch (e) {
    console.error(`email-fila: item ${id} não concluído (${situacao}):`, paraOLog(e));
    return false;
  }
}

// ── Um destinatário ───────────────────────────────────────────────────────

type Desfecho = "enviado" | "bloqueado" | "falhou" | "incerto" | "adiado" | "cancelado";

interface Resultado {
  desfecho: Desfecho;
  /** Motivo para parar o laço inteiro (cota do provedor, pausa, configuração). */
  parar?: string;
}

/** As frases dos bloqueios que só a fila conhece (as outras vêm de MENSAGEM_DO_MOTIVO). */
const FRASE_DA_FILA = {
  fora_do_grupo: "Esta pessoa saiu do grupo ou do filtro do envio depois que o lote foi criado.",
  email_mudou: "O e-mail da conta mudou depois que o lote foi criado. Para avisar o endereço novo, crie outro envio.",
  sem_email: "A conta ficou sem e-mail depois que o lote foi criado.",
  fora_da_lista_de_teste: "O endereço saiu da lista de teste antes de a mensagem sair. Um envio de teste só manda para a lista atual.",
  envio_travado: "O envio em massa está travado. Esta mensagem só sai depois que ele for liberado.",
  sem_resposta_vencida: "O provedor não respondeu a uma tentativa anterior e o prazo em que ele reconhece a repetição acabou. A mensagem pode ter saído e não será reenviada.",
  grupo_sem_tela: "O grupo deste envio não abre nenhuma tela, então a mensagem de acesso não serve para ele.",
  // No envio para um grupo, conta_acesso_vencido quase sempre quer dizer que o
  // vínculo com ESTE grupo venceu: a conta pode continuar entrando por outro
  // grupo. A frase de MENSAGEM_DO_MOTIVO ("o acesso da conta venceu") diria mais
  // do que se sabe. A mesma frase está em MOTIVO_DA_FILA (EnvioEmMassaLotes).
  conta_acesso_vencido: "O prazo desta conta neste grupo venceu, então a mensagem de acesso não saiu.",
} as const;

/**
 * A frase de cada motivo do acesso: a do grupo e a do prazo vencido neste grupo
 * só a fila conhece; a da conta sem acesso é a de sempre.
 */
const fraseDoAcesso = (m: MotivoDoAcesso): string =>
  m === "conta_sem_acesso" ? MENSAGEM_DO_MOTIVO[m] : FRASE_DA_FILA[m];

/** Um bloqueio achado pela conferência: o código gravado e a frase para quem lê. */
interface BloqueioDaConta {
  motivo: string;
  frase: string;
}

/**
 * O que a conferência diz da conta, na ordem do passo a): fora do grupo ou do
 * filtro, membro de equipe e, só no lote de acesso (no comunicado
 * `acesso_motivo` é sempre null), o acesso. null quando nada disso barra. A
 * primeira conferência e a última olhada antes do provedor usam esta mesma
 * regra, então o código e a frase são os mesmos nas duas.
 */
function bloqueioDaConta(
  c: Pick<Conferencia, "no_grupo" | "no_filtro" | "membro" | "acesso_motivo">,
): BloqueioDaConta | null {
  if (!c.no_grupo || !c.no_filtro) return { motivo: "fora_do_grupo", frase: FRASE_DA_FILA.fora_do_grupo };
  if (c.membro) return { motivo: "membro_de_equipe", frase: MENSAGEM_DO_MOTIVO.membro_de_equipe };
  if (c.acesso_motivo) return { motivo: c.acesso_motivo, frase: fraseDoAcesso(c.acesso_motivo) };
  return null;
}

/** As chaves da conferência que a última olhada exige, além de `acesso_motivo`. */
const CHAVES_DA_ULTIMA_OLHADA = ["no_grupo", "no_filtro", "membro"] as const;

/**
 * Relê a conta de um item de acesso pelo mesmo caminho da conferência. Serve
 * para a última olhada antes do provedor: depois da conferência a pessoa pode
 * ter saído do grupo ou do filtro, virado membro de equipe, o grupo pode ter
 * perdido as telas, o vínculo pode ter vencido ou a conta pode ter perdido o
 * acesso. Só `no_grupo` e `no_filtro` iguais a true deixam passar. Erro do
 * banco ou chave ausente LANÇAM: quem chama ainda não chamou o provedor e
 * devolve o item à fila.
 */
async function acessoAgora(admin: SupabaseClient, id: string): Promise<BloqueioDaConta | null> {
  const { data, error } = await admin.schema(CAL).rpc("email_fila_conferir", { p_id: id });
  if (error) throw new Error(`conferência do acesso: ${error.message}`);
  const r = obj(data);
  const faltam = CHAVES_DA_ULTIMA_OLHADA.filter((k) => !(k in r));
  if (faltam.length) throw new Error(`conferência do acesso sem ${faltam.join(", ")}`);
  return bloqueioDaConta({
    no_grupo: r.no_grupo === true,
    no_filtro: r.no_filtro === true,
    membro: r.membro === true,
    acesso_motivo: motivoDoAcesso(r),
  });
}

async function processarItem(
  admin: SupabaseClient, item: ItemDaFila, appUrl: string,
): Promise<Resultado> {
  // Muda para verdadeiro logo antes do provedor: decide, no catch, se o item
  // volta à fila (nada saiu) ou vira "incerto" (pode ter saído).
  let provedorChamado = false;
  // O que a auditoria precisa em toda linha deste destinatário. `evento_id` com o
  // id do destinatário faz da linha uma só: a tentativa seguinte atualiza a mesma.
  const base = {
    para: item.email,
    para_nome: texto(item.nome) || null,
    user_id: item.user_id,
    origem: "grupo" as const,
    disparado_por: item.criado_por,
    evento_id: `grupo:${item.id}`,
    lote_id: item.lote_id,
  };
  const registrar = (r: Omit<RegistroDeEnvio, keyof typeof base> & { situacao: SituacaoDeEnvio }) =>
    registrarEnvio(admin, { ...base, ...r });

  let modeloUsado: string | null = item.mensagem === "comunicado" ? "comunicado" : null;

  const bloquear = async (motivo: string, erro: string, linkTipo: LinkTipo = "nenhum"): Promise<Resultado> => {
    // Só o código no log; o endereço e a frase ficam na auditoria.
    console.error(`email-fila: item ${item.id} bloqueado (${motivo})`);
    await registrar({ modelo: modeloUsado, situacao: "bloqueado", erro, motivo_codigo: motivo, link_tipo: linkTipo });
    await concluir(admin, item.id, "bloqueado", { motivo, erro, modeloUsado, linkTipo });
    return { desfecho: "bloqueado" };
  };
  const adiar = async (proximaEm: string | null, motivo: string | null, erro: string | null): Promise<Resultado> => {
    await concluir(admin, item.id, "pendente", { proximaEm, motivo, erro });
    return { desfecho: "adiado" };
  };

  try {
    const email = texto(item.email).toLowerCase();
    if (!email || email !== item.email) throw new Error("destinatário sem e-mail normalizado na fila");

    // a) O banco confere de novo: o lote pode ter sido pausado ou cancelado, a
    //    pessoa pode ter saído do grupo, virado membro de equipe, perdido o
    //    acesso ao sistema, trocado de e-mail ou entrado na lista de bloqueio
    //    depois que o lote nasceu.
    const { data: dadosConferencia, error: errConferencia } = await admin.schema(CAL)
      .rpc("email_fila_conferir", { p_id: item.id });
    if (errConferencia) throw new Error(`conferência: ${errConferencia.message}`);
    const r = obj(dadosConferencia);
    const conf: Conferencia = {
      lote_situacao: texto(r.lote_situacao),
      liberado: r.liberado === true,
      modo_ok: r.modo_ok === true,
      no_grupo: r.no_grupo === true,
      no_filtro: r.no_filtro === true,
      membro: r.membro === true,
      bloqueio: r.bloqueio ?? null,
      email_atual: texto(r.email_atual).toLowerCase() || null,
      tem_senha: r.tem_senha === true,
      link_recente_em: texto(r.link_recente_em) || null,
      acesso_motivo: item.mensagem === "acesso" ? motivoDoAcesso(r) : null,
    };
    if (item.mensagem === "acesso") modeloUsado = conf.tem_senha ? "ampliado" : "convite";

    if (conf.lote_situacao === "cancelado") {
      await concluir(admin, item.id, "cancelado");
      return { desfecho: "cancelado" };
    }
    // Pausado (ou qualquer situação que não seja "ativo"): volta sem hora
    // marcada. A fila só pega lote ativo, então ele sai quando o admin retomar.
    if (conf.lote_situacao !== "ativo") return await adiar(null, null, null);

    // Comunicado que já ficou sem resposta do provedor há mais de 23 h: a chave
    // de idempotência venceu (ou vence durante a chamada), então mandar de novo
    // poderia duplicar. Vira "incerto" sem chamar. Uma verificação só basta: a
    // execução inteira dura menos que a hora de folga do prazo.
    if (item.mensagem === "comunicado" && semRespostaVencida(item)) {
      console.error(`email-fila: item ${item.id} incerto (sem resposta do provedor há mais de 23 horas)`);
      const linkTipo: LinkTipo = item.com_botao !== false ? "login" : "nenhum";
      await registrar({
        modelo: modeloUsado, situacao: "falhou",
        erro: FRASE_DA_FILA.sem_resposta_vencida, motivo_codigo: "provedor_sem_resposta", link_tipo: linkTipo,
      });
      await concluir(admin, item.id, "incerto", {
        motivo: "provedor_sem_resposta", erro: FRASE_DA_FILA.sem_resposta_vencida, modeloUsado, linkTipo,
      });
      return { desfecho: "incerto" };
    }

    // A trava de cliente real. Lote de teste só manda para a lista de teste
    // ATUAL: endereço que saiu da lista não volta a ser pego (email_fila_pegar),
    // então fica bloqueado, como faz email_config_salvar com os pendentes.
    // Lote real espera a liberação.
    if (item.modo === "teste") {
      if (!conf.modo_ok) return await bloquear("fora_da_lista_de_teste", FRASE_DA_FILA.fora_da_lista_de_teste);
    } else if (!conf.liberado) {
      return await adiar(daquiA(UMA_HORA_MS), "envio_travado", FRASE_DA_FILA.envio_travado);
    }
    // Fora do grupo ou do filtro, membro de equipe e o acesso, nesta ordem.
    // Decisão do dono de 16/09/2026: com o prazo vencido a pessoa não tem acesso
    // ao sistema. Convite ou aviso de acesso só sai para quem o grupo do lote dá
    // acesso agora: grupo sem tela, vínculo vencido ou conta sem acesso ficam de
    // fora. O comunicado não passa pelo acesso (`acesso_motivo` fica null): é um
    // aviso e não um link de entrada.
    const barrado = bloqueioDaConta(conf);
    if (barrado) return await bloquear(barrado.motivo, barrado.frase);
    if (conf.bloqueio) return await bloquear("endereco_bloqueado", MENSAGEM_DO_MOTIVO.endereco_bloqueado);
    if (!conf.email_atual) return await bloquear("sem_email", FRASE_DA_FILA.sem_email);
    if (conf.email_atual !== email) return await bloquear("email_mudou", FRASE_DA_FILA.email_mudou);

    // b) O endereço: sem rede primeiro, depois DNS e lista de bloqueio. Falha de
    //    consulta deixa passar (regra de `checarEnderecos`).
    const endereco = validarEndereco(email);
    if (!endereco.ok) return await bloquear(endereco.motivo, endereco.mensagem);
    const checagem = (await checarEnderecos(admin, [email], { tempoMs: TEMPO_DAS_CHECAGENS_MS })).get(email);
    if (checagem && !checagem.ok) return await bloquear(checagem.codigo, checagem.mensagem);

    // c) A mensagem.
    let html: string;
    let assuntoBase: string;
    let convite = false;
    if (item.mensagem === "acesso") {
      convite = !conf.tem_senha;
      if (convite && conf.link_recente_em) {
        // Um link de senha saiu nas últimas 24 h (aviãozinho, Esqueci minha
        // senha, outro lote). Um convite agora invalidaria esse link, que pode
        // ser justamente o que a pessoa vai abrir. Espera ele vencer.
        const quando = new Date(conf.link_recente_em).getTime();
        const proxima = Number.isFinite(quando) ? new Date(quando + UM_DIA_MS).toISOString() : daquiA(UM_DIA_MS);
        return await adiar(proxima, "link_recente",
          "Um link de acesso saiu para este endereço nas últimas 24 horas. O convite sai quando ele vencer.");
      }
      const carregado = await carregarModelo(admin, modeloUsado!, { seFalhar: "erro", tempoMs: TEMPO_DO_MODELO_MS });
      if (!carregado.ok) throw new Error(`modelo: ${carregado.erro}`);
      html = carregado.modelo.html;
      assuntoBase = carregado.modelo.assunto;
    } else {
      if (!texto(item.assunto) || !texto(item.texto)) throw new Error("lote de comunicado sem assunto ou sem texto");
      // A CÓPIA do comunicado guardada no lote: editar o comunicado depois não
      // muda o que este lote manda.
      html = montarComunicado(MOLDURA_DO_COMUNICADO, {
        assunto: item.assunto!, texto: item.texto!, comBotao: item.com_botao !== false,
      });
      assuntoBase = item.assunto!;
    }

    // d) A marca de "vai chamar o provedor". Sem ela gravada, não chama: se a
    //    função morrer depois, o destravar precisa saber que pode ter saído.
    const { error: errMarca } = await admin.schema(CAL).rpc("email_fila_marcar_chamada", { p_id: item.id });
    if (errMarca) throw new Error(`marca da chamada: ${errMarca.message}`);

    // e) O link do botão.
    let link = "";
    let linkTipo: LinkTipo;
    if (item.mensagem === "acesso") {
      if (convite) {
        // Recuperação, e não convite do Auth: a conta já existe, sem senha. A
        // tela reconhece o primeiro acesso por `tipo=convite`. `origem=grupo` é
        // só rótulo. O link é montado direto para a tela, como no gancho.
        const redirectTo = `${appUrl}/redefinir-senha?tipo=convite&origem=grupo`;
        const { data, error } = await admin.auth.admin.generateLink({
          type: "recovery", email, options: { redirectTo },
        });
        const hash = texto(data?.properties?.hashed_token);
        if (error || !hash) throw new Error(`link: ${error?.message ?? "sem hash na resposta"}`);
        link = linkDaTelaDeSenha(appUrl, hash, "recovery", redirectTo, true);
        linkTipo = "convite";
      } else {
        // Quem já tem senha entra pela tela de login: não há credencial no e-mail.
        link = `${appUrl}/login`;
        linkTipo = "login";
      }
    } else {
      linkTipo = item.com_botao !== false ? "login" : "nenhum";
    }

    // f) Os corpos: o que sai, com o link, e o que fica na auditoria, com o
    //    marcador no lugar do link de convite. O link de login não é credencial.
    const valores: Record<string, string> = valoresDoComunicado({ nome: item.nome, email, siteUrl: appUrl });
    if (item.mensagem === "acesso") valores.ConfirmationURL = link;
    const corpos = montarCorpos(html, valores, convite ? { ConfirmationURL: MARCADOR_LINK } : {});
    // O assunto é texto puro: sem o escape de HTML e nunca com o link.
    const nomeLimpo = texto(item.nome).replace(/\s+/g, " ");
    const assunto = preencher(assuntoBase, {
      Nome: nomeLimpo || "cliente",
      PrimeiroNome: nomeLimpo ? nomeLimpo.split(" ")[0] : "cliente",
      Email: email,
      SiteURL: appUrl,
      ConfirmationURL: MARCADOR_LINK,
    });

    // g) A trava de cliente real, relida AGORA. O dono pode ter travado o envio
    //    (ou a lista de teste mudou) enquanto esta execução rodava. A regra é a
    //    de `email_fila_pegar` (podeReceber): lote de teste só para a lista atual.
    const cfg = await lerConfig(admin);
    if (!cfg) {
      return await adiar(daquiA(UMA_HORA_MS), "envio_travado", "Não foi possível conferir a trava do envio em massa.");
    }
    if (!podeReceber(cfg, item)) {
      if (item.modo === "teste") {
        return await bloquear("fora_da_lista_de_teste", FRASE_DA_FILA.fora_da_lista_de_teste, linkTipo);
      }
      return await adiar(daquiA(UMA_HORA_MS), "envio_travado", "O envio em massa foi travado antes desta mensagem sair.");
    }
    if (pausadoAgora(cfg)) {
      const resultado = await adiar(null, null, null);
      return { ...resultado, parar: "pausa" };
    }
    // A conta, relida AGORA pela mesma conferência e pela mesma regra do passo
    // a): a pessoa pode ter saído do grupo ou do filtro, virado membro de
    // equipe, o grupo pode ter perdido as telas, o vínculo pode ter vencido ou a
    // conta pode ter perdido o acesso enquanto esta execução montava a mensagem.
    // Só no lote de acesso. No convite o link já foi gerado, mas não sai: ele só
    // existia na memória desta execução. Erro aqui cai no catch sem o provedor
    // chamado: o item volta à fila.
    if (item.mensagem === "acesso") {
      const barradoAgora = await acessoAgora(admin, item.id);
      if (barradoAgora) return await bloquear(barradoAgora.motivo, barradoAgora.frase, linkTipo);
    }

    // h) O provedor, pelo único ponto que o conhece. A chave de idempotência
    //    impede que a mesma mensagem saia duas vezes em 24 h para este destinatário.
    provedorChamado = true;
    const envio = await enviarPeloProvedor({
      para: email,
      assunto,
      html: corpos.enviar,
      idempotencia: `grupo:${item.id}`,
      tempoMs: TEMPO_DO_PROVEDOR_MS,
    });

    // i) O resultado.
    const auditoria = {
      modelo: modeloUsado, assunto, provedor: envio.provedor, link_tipo: linkTipo, html: corpos.registrar,
    };
    if (envio.ok) {
      const registrado = await registrar({ ...auditoria, situacao: "enviado", provedor_id: envio.id });
      await concluir(admin, item.id, "enviado", { provedorId: envio.id, modeloUsado, linkTipo });
      if (!registrado) {
        // O e-mail saiu, mas a cota conta pelas linhas da auditoria. O
        // destinatário 'enviado' sem linha ainda pesa (email_cota_usados), mas
        // com o banco recusando gravar, seguir mandando é arriscar passar do
        // limite do provedor: a rodada para.
        console.error(`email-fila: item ${item.id} enviado sem registro na auditoria`);
        return { desfecho: "enviado", parar: "auditoria" };
      }
      return { desfecho: "enviado" };
    }

    console.error(`email-fila: item ${item.id} não saiu (${envio.motivo}):`, paraOLog(envio.erro));
    if (envio.motivo === "cota") {
      // Nada saiu. Volta daqui a uma hora, a fila pausa e o laço para: insistir
      // só gastaria chamadas e poderia pesar contra a conta no provedor.
      await concluir(admin, item.id, "pendente", {
        proximaEm: daquiA(UMA_HORA_MS), motivo: "limite_do_provedor", erro: envio.erro,
      });
      const { error: errPausa } = await admin.schema(CAL)
        .rpc("email_fila_pausar", { p_minutos: 60, p_motivo: "Limite do provedor atingido" });
      if (errPausa) console.error("email-fila: pausa não gravada:", paraOLog(errPausa));
      return { desfecho: "adiado", parar: "cota" };
    }
    if (envio.motivo === "recusado" || envio.motivo === "configuracao") {
      await registrar({ ...auditoria, situacao: "falhou", erro: envio.erro });
      await concluir(admin, item.id, "falhou", { erro: envio.erro, modeloUsado, linkTipo });
      return { desfecho: "falhou", ...(envio.motivo === "configuracao" ? { parar: "configuracao" } : {}) };
    }
    // Tempo esgotado ou rede: pode ter saído.
    if (item.mensagem === "comunicado") {
      // O comunicado sai igual na próxima tentativa, e a mesma chave de
      // idempotência faz o provedor devolver o envio já feito em vez de repetir.
      // A chave só vale 24 h: `email_fila_concluir` guarda a hora da primeira
      // falta de resposta (sem_resposta_desde) e, passadas 23 h, a próxima
      // tentativa vira "incerto" sem chamar (semRespostaVencida).
      await concluir(admin, item.id, "pendente", {
        proximaEm: daquiA(QUINZE_MIN_MS), motivo: "provedor_sem_resposta", erro: envio.erro,
      });
      return { desfecho: "adiado" };
    }
    // A mensagem de acesso NÃO é repetida: no convite, um link novo invalidaria
    // o que talvez já tenha chegado.
    const erroIncerto = `${envio.erro.replace(/[.\s]+$/, "")}. A mensagem pode ter saído e não será reenviada.`;
    await registrar({ ...auditoria, situacao: "falhou", erro: erroIncerto });
    await concluir(admin, item.id, "incerto", { motivo: "provedor_sem_resposta", erro: erroIncerto, modeloUsado, linkTipo });
    return { desfecho: "incerto" };
  } catch (e) {
    console.error(`email-fila: item ${item.id} com erro${provedorChamado ? " depois do provedor" : ""}:`, paraOLog(e));
    // O motivo guardado na fila vai sem link: nenhuma mensagem acima leva o link.
    const erro = `Erro no envio: ${paraOLog(e)}`;
    if (provedorChamado) {
      await concluir(admin, item.id, "incerto", { motivo: "erro_interno", erro, modeloUsado });
      return { desfecho: "incerto" };
    }
    // Este erro soma 1 aos anteriores (`erros`): no de número MAX_ERROS o item
    // vira "falhou". O corte olha só os erros, não as reservas.
    if (numero(item.erros) + 1 >= MAX_ERROS) {
      await concluir(admin, item.id, "falhou", { motivo: "erro_interno", erro, modeloUsado });
      return { desfecho: "falhou" };
    }
    return await adiar(daquiA(QUINZE_MIN_MS), "erro_interno", erro);
  }
}

// ── O convite da compra ───────────────────────────────────────────────────

/** Uma linha de `email_compra_pegar`: o convite de uma compra, já reservado. */
interface ConviteDaFila {
  id: string;
  user_id: string;
  email: string;
  tipo: string;
  /** Reservas, já contando esta. */
  tentativas: number;
  /** Tentativas anteriores que terminaram em erro interno. */
  erros: number;
  /** Quando a compra deixou o convite na fila (ISO). */
  criado_em: string;
}

/** O acesso da conta, como `email_acesso_da_conta` devolve. */
interface AcessoDoConvite {
  tem_conta: boolean;
  tem_acesso: boolean;
  /** admin, grupo, acesso_vencido, sem_acesso ou sem_conta. */
  motivo: string;
}

/** O retorno de `email_compra_conferir`. */
interface ConferenciaDaCompra {
  reservado: boolean;
  ligado: boolean;
  compra_nova: boolean;
  email_atual: string | null;
  nome: string;
  tem_senha: boolean;
  membro: boolean;
  bloqueio: unknown;
  link_recente_em: string | null;
  avisado_em: string | null;
  mesma_compra: boolean;
  acesso: AcessoDoConvite | null;
}

/** As chaves que a conferência do convite precisa trazer. Chave ausente é erro: volta à fila sem mandar. */
const CHAVES_DA_CONFERENCIA_DA_COMPRA = [
  "reservado", "ligado", "compra_nova", "email_atual", "nome", "tem_senha", "membro", "bloqueio",
  "link_recente_em", "avisado_em", "mesma_compra", "acesso",
] as const;

/** Quantos convites uma rodada reserva no máximo. As compras são poucas por dia: o teto só segura um acúmulo. */
const CONVITES_POR_RODADA = 20;
/**
 * Por quanto tempo, contado da compra, a conta sem acesso ainda é esperada. O
 * processador grava o convite antes de dar o grupo, e uma falha passageira dele
 * pode atrasar o grupo; passado este prazo, o convite é barrado.
 */
const ESPERA_PELO_ACESSO_MS = UM_DIA_MS;

/** As frases dos bloqueios que só o convite da compra conhece (as outras vêm de MENSAGEM_DO_MOTIVO). */
const FRASE_DA_COMPRA = {
  sem_email: "A conta ficou sem e-mail depois da compra.",
  email_mudou: "O e-mail da conta mudou depois da compra. O convite não saiu para o endereço novo.",
  ja_avisado: "Esta pessoa já recebeu um e-mail de acesso depois da compra, então o convite automático não saiu de novo.",
  mesma_compra: "Esta compra já tem um e-mail de acesso enviado ou na fila. A confirmação ou a renovação dela não manda outro.",
} as const;

/**
 * Os bloqueios que só evitam repetição: a pessoa já foi (ou vai ser) avisada por
 * outro caminho. Eles encerram a linha sem virar linha "bloqueado" em Enviados,
 * senão cada renovação de assinatura deixaria um registro na auditoria.
 */
const BLOQUEIOS_SEM_AUDITORIA: ReadonlySet<string> = new Set(["ja_avisado", "mesma_compra"]);

/**
 * Lê a conferência do convite. Erro do banco ou chave ausente LANÇAM: quem
 * chama ainda não chamou o provedor e devolve o convite à fila.
 */
async function conferirCompra(admin: SupabaseClient, id: string): Promise<ConferenciaDaCompra> {
  const { data, error } = await admin.schema(CAL).rpc("email_compra_conferir", { p_id: id });
  if (error) throw new Error(`conferência do convite: ${error.message}`);
  const r = obj(data);
  const faltam = CHAVES_DA_CONFERENCIA_DA_COMPRA.filter((k) => !(k in r));
  if (faltam.length) throw new Error(`conferência do convite sem ${faltam.join(", ")}`);
  const a = r.acesso == null ? null : obj(r.acesso);
  return {
    reservado: r.reservado === true,
    ligado: r.ligado === true,
    compra_nova: r.compra_nova === true,
    email_atual: texto(r.email_atual).toLowerCase() || null,
    nome: texto(r.nome),
    tem_senha: r.tem_senha === true,
    membro: r.membro === true,
    bloqueio: r.bloqueio ?? null,
    link_recente_em: texto(r.link_recente_em) || null,
    avisado_em: texto(r.avisado_em) || null,
    mesma_compra: r.mesma_compra === true,
    acesso: a && typeof a.tem_acesso === "boolean"
      ? { tem_conta: a.tem_conta === true, tem_acesso: a.tem_acesso, motivo: texto(a.motivo) }
      : null,
  };
}

/** O que a conferência manda fazer com o convite, antes do endereço e do modelo. */
type Barreira =
  | { acao: "bloquear"; motivo: string; frase: string }
  | { acao: "adiar"; proximaEm: string | null; motivo: string }
  | null;

/**
 * A regra da conferência, a mesma na primeira olhada e na última antes do
 * provedor. Nesta ordem: o convite automático ligado, a compra depois do corte,
 * membro de equipe, o e-mail da conta, a lista de bloqueio, o aviso já dado, a
 * mesma compra e o acesso ao sistema. null quando nada barra.
 *
 * O CORTE só ADIA, sem hora: `email_compra_pegar` não pega o convite desligado
 * nem o de compra anterior ao corte, e a linha fica parada na tabela. Chegar
 * aqui assim só acontece se alguém mexeu no corte depois da reserva.
 *
 * A MESMA COMPRA: o processador anota um e-mail a cada evento que libera uma
 * conta que já existe, e a mesma venda manda mais de um (aprovada e depois
 * concluída, cada renovação da assinatura). Só o primeiro sai.
 *
 * Conta sem acesso espera até `ESPERA_PELO_ACESSO_MS` depois da compra (o grupo
 * pode estar chegando); acesso vencido barra na hora.
 */
function barreiraDaCompra(c: ConferenciaDaCompra, item: ConviteDaFila, email: string): Barreira {
  if (!c.ligado) return { acao: "adiar", proximaEm: null, motivo: "convites_desligados" };
  if (!c.compra_nova) return { acao: "adiar", proximaEm: null, motivo: "compra_anterior" };
  if (c.membro) return { acao: "bloquear", motivo: "membro_de_equipe", frase: MENSAGEM_DO_MOTIVO.membro_de_equipe };
  if (!c.email_atual) return { acao: "bloquear", motivo: "sem_email", frase: FRASE_DA_COMPRA.sem_email };
  if (c.email_atual !== email) return { acao: "bloquear", motivo: "email_mudou", frase: FRASE_DA_COMPRA.email_mudou };
  if (c.bloqueio) return { acao: "bloquear", motivo: "endereco_bloqueado", frase: MENSAGEM_DO_MOTIVO.endereco_bloqueado };
  if (c.avisado_em) return { acao: "bloquear", motivo: "ja_avisado", frase: FRASE_DA_COMPRA.ja_avisado };
  if (c.mesma_compra) return { acao: "bloquear", motivo: "mesma_compra", frase: FRASE_DA_COMPRA.mesma_compra };
  // A conta tem e-mail, então o banco leu o acesso: sem a leitura, na dúvida, não manda.
  if (!c.acesso) throw new Error("conferência do convite sem a leitura do acesso da conta");
  if (c.acesso.tem_acesso) return null;
  if (c.acesso.motivo === "acesso_vencido") {
    return { acao: "bloquear", motivo: "conta_acesso_vencido", frase: MENSAGEM_DO_MOTIVO.conta_acesso_vencido };
  }
  const criado = new Date(item.criado_em).getTime();
  if (Number.isFinite(criado) && Date.now() - criado < ESPERA_PELO_ACESSO_MS) {
    return { acao: "adiar", proximaEm: daquiA(QUINZE_MIN_MS), motivo: "aguardando_acesso" };
  }
  return { acao: "bloquear", motivo: "conta_sem_acesso", frase: MENSAGEM_DO_MOTIVO.conta_sem_acesso };
}

type SituacaoDoConvite = "pendente" | "enviado" | "falhou" | "bloqueado" | "incerto";

/**
 * Tira o convite de "enviando". NUNCA lança: se o banco falhar, a reserva fica
 * e `email_compra_destravar` resolve na próxima execução.
 */
async function concluirCompra(
  admin: SupabaseClient, id: string, situacao: SituacaoDoConvite,
  c: { motivo?: string | null; erro?: string | null; provedorId?: string | null; proximaEm?: string | null } = {},
): Promise<boolean> {
  try {
    const { error } = await admin.schema(CAL).rpc("email_compra_concluir", {
      p_id: id,
      p_situacao: situacao,
      p_motivo: c.motivo ?? null,
      p_erro: c.erro ?? null,
      p_provedor_id: c.provedorId ?? null,
      p_proxima_em: c.proximaEm ?? null,
    });
    if (error) {
      console.error(`email-fila: convite ${id} não concluído (${situacao}):`, paraOLog(error));
      return false;
    }
    return true;
  } catch (e) {
    console.error(`email-fila: convite ${id} não concluído (${situacao}):`, paraOLog(e));
    return false;
  }
}

/**
 * O provedor devolveu 5xx: está fora do ar. Um erro destes não diz nada sobre o
 * endereço, então o convite volta para a fila e a rodada para.
 */
const provedorForaDoAr = (status: number | undefined) => typeof status === "number" && status >= 500;
/** 401 e 403: a chave do provedor ou o domínio do remetente estão errados. */
const chaveRecusada = (status: number | undefined) => status === 401 || status === 403;
/**
 * A chave de idempotência recusou a repetição: uma tentativa anterior com a
 * mesma chave pode ter saído (no Resend, 409 concurrent_idempotent_requests e
 * 422 invalid_idempotent_request).
 */
const repeticaoRecusada = (status: number | undefined, codigo: string | undefined) =>
  status === 409 || /idempot/i.test(codigo ?? "");

/**
 * Um convite de compra, do começo ao fim, nesta ordem: conferência, endereço,
 * modelo, marca da chamada, trava e conta relidas, trava do endereço, link,
 * corpos, provedor, resultado. O modelo sai pelo estado da conta agora (sem
 * senha: convite; com senha: ampliado), não pelo tipo que a compra anotou.
 *
 * O LINK NASCE POR ÚLTIMO, logo antes do provedor. Um link de recuperação novo
 * invalida o anterior da mesma pessoa, então ele só é gerado depois da última
 * conferência e com a trava de 10 minutos do endereço na mão
 * (`email_travar_aviaozinho`, a mesma do aviãozinho). Com a trava ocupada (o
 * aviãozinho mandou agora ou está mandando) o convite espera, e na volta a
 * conferência enxerga o aviso já dado. A trava é solta quando nada saiu e fica
 * quando o e-mail saiu ou pode ter saído.
 *
 * ERRO DO PROVEDOR. Chave recusada (401, 403) e provedor fora do ar (5xx) não
 * encerram o convite: ele volta para a fila e a rodada para. A recusa do
 * próprio e-mail (outro 4xx) encerra como falhou. Repetição recusada pela chave
 * de idempotência vira incerto: a tentativa anterior pode ter saído.
 */
async function processarCompra(
  admin: SupabaseClient, item: ConviteDaFila, appUrl: string,
): Promise<Resultado> {
  let provedorChamado = false;
  let travaPega = false;
  let nome: string | null = null;
  let modeloUsado: string | null = null;
  const email = texto(item.email).toLowerCase();
  // `evento_id` com o id da linha faz da auditoria uma linha só por convite.
  const registrar = (r: Omit<RegistroDeEnvio, "para" | "para_nome" | "user_id" | "origem" | "disparado_por" | "evento_id">
    & { situacao: SituacaoDeEnvio }) =>
    registrarEnvio(admin, {
      para: item.email,
      para_nome: nome,
      user_id: item.user_id,
      origem: "automatico",
      disparado_por: null,
      evento_id: `compra:${item.id}`,
      ...r,
    });

  /** Solta a trava do endereço, se esta execução a pegou. Nunca lança. */
  const soltarTrava = async () => {
    if (!travaPega) return;
    travaPega = false;
    try {
      const { error } = await admin.schema(CAL).rpc("email_destravar_aviaozinho", { p_email: email });
      if (error) console.error(`email-fila: trava do convite ${item.id} não foi solta:`, paraOLog(error));
    } catch (e) {
      console.error(`email-fila: trava do convite ${item.id} não foi solta:`, paraOLog(e));
    }
  };
  const bloquear = async (motivo: string, erro: string): Promise<Resultado> => {
    await soltarTrava();
    console.error(`email-fila: convite ${item.id} bloqueado (${motivo})`);
    if (!BLOQUEIOS_SEM_AUDITORIA.has(motivo)) {
      await registrar({ modelo: modeloUsado, situacao: "bloqueado", erro, motivo_codigo: motivo, link_tipo: "nenhum" });
    }
    await concluirCompra(admin, item.id, "bloqueado", { motivo, erro });
    return { desfecho: "bloqueado" };
  };
  const adiar = async (proximaEm: string | null, motivo: string | null): Promise<Resultado> => {
    await soltarTrava();
    await concluirCompra(admin, item.id, "pendente", { proximaEm, motivo });
    return { desfecho: "adiado" };
  };
  const seguirBarreira = async (b: Exclude<Barreira, null>): Promise<Resultado> =>
    b.acao === "bloquear" ? await bloquear(b.motivo, b.frase) : await adiar(b.proximaEm, b.motivo);
  /** Um link de senha que saiu nas últimas 24 h seria invalidado pelo convite: espera ele vencer. */
  const esperarLinkRecente = async (quandoIso: string): Promise<Resultado> => {
    const quando = new Date(quandoIso).getTime();
    const proxima = Number.isFinite(quando) ? new Date(quando + UM_DIA_MS).toISOString() : daquiA(UM_DIA_MS);
    return await adiar(proxima, "link_recente");
  };

  try {
    if (!email || email !== item.email) throw new Error("convite sem e-mail normalizado na fila");

    // a) A conferência: a trava, a conta, o endereço bloqueado, o aviso já
    //    dado, a mesma compra e o acesso, como estão agora.
    const conf = await conferirCompra(admin, item.id);
    // Outra rodada ou o destravar já mexeram na linha: não é deste pedido.
    if (!conf.reservado) return { desfecho: "adiado" };
    nome = conf.nome || null;
    const modelo = conf.tem_senha ? "ampliado" : "convite";
    modeloUsado = modelo;
    const barrado = barreiraDaCompra(conf, item, email);
    if (barrado) return await seguirBarreira(barrado);

    // b) O endereço: sem rede primeiro, depois DNS e lista de bloqueio.
    const endereco = validarEndereco(email);
    if (!endereco.ok) return await bloquear(endereco.motivo, endereco.mensagem);
    const checagem = (await checarEnderecos(admin, [email], { tempoMs: TEMPO_DAS_CHECAGENS_MS })).get(email);
    if (checagem && !checagem.ok) return await bloquear(checagem.codigo, checagem.mensagem);

    // c) O modelo.
    const convite = !conf.tem_senha;
    if (convite && conf.link_recente_em) return await esperarLinkRecente(conf.link_recente_em);
    const carregado = await carregarModelo(admin, modelo, { seFalhar: "erro", tempoMs: TEMPO_DO_MODELO_MS });
    if (!carregado.ok) throw new Error(`modelo: ${carregado.erro}`);

    // d) A marca de "vai chamar o provedor". Sem ela, não chama.
    const { data: marcou, error: errMarca } = await admin.schema(CAL)
      .rpc("email_compra_marcar_chamada", { p_id: item.id });
    if (errMarca) throw new Error(`marca da chamada: ${errMarca.message}`);
    if (marcou !== true) return { desfecho: "adiado" };

    // e) O corte e a pausa, relidos AGORA, e a conta pela mesma regra do passo
    //    a). O dono pode ter desligado o convite automático, a pessoa pode ter
    //    recebido outro e-mail ou criado a senha enquanto esta execução
    //    conferia o endereço.
    const cfg = await lerConfig(admin);
    if (!cfg) return await adiar(daquiA(UMA_HORA_MS), "erro_interno");
    if (!cfg.convites_desde) return await adiar(null, "convites_desligados");
    if (pausadoAgora(cfg)) {
      const resultado = await adiar(null, null);
      return { ...resultado, parar: "pausa" };
    }
    const agora = await conferirCompra(admin, item.id);
    if (!agora.reservado) throw new Error("o convite deixou de estar reservado antes do provedor");
    const barradoAgora = barreiraDaCompra(agora, item, email);
    if (barradoAgora) return await seguirBarreira(barradoAgora);
    // A pessoa criou a senha no meio: o modelo carregado já não serve. Volta e
    // sai certa na próxima rodada.
    if (agora.tem_senha !== conf.tem_senha) return await adiar(null, null);
    if (convite && agora.link_recente_em) return await esperarLinkRecente(agora.link_recente_em);

    // f) A trava de 10 minutos do endereço, a mesma do aviãozinho.
    const { data: trava, error: errTrava } = await admin.schema(CAL)
      .rpc("email_travar_aviaozinho", { p_email: email, p_disparado_por: null });
    if (errTrava) throw new Error(`trava do endereço: ${errTrava.message}`);
    if (obj(trava).travado !== true) return await adiar(daquiA(QUINZE_MIN_MS), "envio_recente");
    travaPega = true;

    // g) O link do botão. Sem senha: recuperação com `tipo=convite`, que a tela
    //    reconhece como primeiro acesso (a conta já existe). Com senha: a tela de
    //    login, que não é credencial.
    let link: string;
    let linkTipo: LinkTipo;
    if (convite) {
      const redirectTo = `${appUrl}/redefinir-senha?tipo=convite&origem=automatico`;
      const { data, error } = await admin.auth.admin.generateLink({
        type: "recovery", email, options: { redirectTo },
      });
      const hash = texto(data?.properties?.hashed_token);
      if (error || !hash) throw new Error(`link: ${error?.message ?? "sem hash na resposta"}`);
      link = linkDaTelaDeSenha(appUrl, hash, "recovery", redirectTo, true);
      linkTipo = "convite";
    } else {
      link = `${appUrl}/login`;
      linkTipo = "login";
    }

    // h) Os corpos: o que sai, com o link, e o que fica na auditoria, com o
    //    marcador no lugar do link de convite.
    const valores: Record<string, string> = valoresDoComunicado({ nome, email, siteUrl: appUrl });
    valores.ConfirmationURL = link;
    const corpos = montarCorpos(carregado.modelo.html, valores, convite ? { ConfirmationURL: MARCADOR_LINK } : {});
    const nomeLimpo = texto(nome).replace(/\s+/g, " ");
    const assunto = preencher(carregado.modelo.assunto, {
      Nome: nomeLimpo || "cliente",
      PrimeiroNome: nomeLimpo ? nomeLimpo.split(" ")[0] : "cliente",
      Email: email,
      SiteURL: appUrl,
      ConfirmationURL: MARCADOR_LINK,
    });

    // i) O provedor. A chave de idempotência impede que o mesmo convite saia
    //    duas vezes em 24 h.
    provedorChamado = true;
    const envio = await enviarPeloProvedor({
      para: email,
      assunto,
      html: corpos.enviar,
      idempotencia: `compra:${item.id}`,
      tempoMs: TEMPO_DO_PROVEDOR_MS,
    });

    // j) O resultado.
    const auditoria = {
      modelo: modeloUsado, assunto, provedor: envio.provedor, link_tipo: linkTipo, html: corpos.registrar,
    };
    if (envio.ok) {
      const registrado = await registrar({ ...auditoria, situacao: "enviado", provedor_id: envio.id });
      await concluirCompra(admin, item.id, "enviado", { provedorId: envio.id });
      if (!registrado) {
        console.error(`email-fila: convite ${item.id} enviado sem registro na auditoria`);
        return { desfecho: "enviado", parar: "auditoria" };
      }
      return { desfecho: "enviado" };
    }

    console.error(`email-fila: convite ${item.id} não saiu (${envio.motivo}, ${envio.status ?? "sem status"}):`,
      paraOLog(envio.erro));
    if (envio.motivo === "cota") {
      const resultado = await adiar(daquiA(UMA_HORA_MS), "limite_do_provedor");
      const { error: errPausa } = await admin.schema(CAL)
        .rpc("email_fila_pausar", { p_minutos: 60, p_motivo: "Limite do provedor atingido" });
      if (errPausa) console.error("email-fila: pausa não gravada:", paraOLog(errPausa));
      return { ...resultado, parar: "cota" };
    }
    if (envio.motivo === "configuracao" || (envio.motivo === "recusado" && chaveRecusada(envio.status))) {
      // A culpa é da configuração, não do endereço: o convite espera o conserto.
      await registrar({ ...auditoria, situacao: "falhou", erro: envio.erro });
      const resultado = await adiar(daquiA(UMA_HORA_MS), "provedor_configuracao");
      return { ...resultado, parar: "configuracao" };
    }
    if (envio.motivo === "recusado" && provedorForaDoAr(envio.status)) {
      await registrar({ ...auditoria, situacao: "falhou", erro: envio.erro });
      const resultado = await adiar(daquiA(QUINZE_MIN_MS), "provedor_fora");
      return { ...resultado, parar: "provedor" };
    }
    if (envio.motivo === "recusado" && !repeticaoRecusada(envio.status, envio.codigo)) {
      await soltarTrava();
      await registrar({ ...auditoria, situacao: "falhou", erro: envio.erro });
      await concluirCompra(admin, item.id, "falhou", { motivo: "provedor_recusou", erro: envio.erro });
      return { desfecho: "falhou" };
    }
    // Tempo esgotado, rede ou repetição recusada: pode ter saído, e no convite
    // um link novo invalidaria o que talvez já tenha chegado. Não repete.
    const erroIncerto = `${envio.erro.replace(/[.\s]+$/, "")}. O convite pode ter saído e não será reenviado.`;
    await registrar({ ...auditoria, situacao: "falhou", erro: erroIncerto });
    await concluirCompra(admin, item.id, "incerto", { motivo: "provedor_sem_resposta", erro: erroIncerto });
    return { desfecho: "incerto" };
  } catch (e) {
    console.error(`email-fila: convite ${item.id} com erro${provedorChamado ? " depois do provedor" : ""}:`, paraOLog(e));
    const erro = `Erro no envio: ${paraOLog(e)}`;
    if (provedorChamado) {
      await concluirCompra(admin, item.id, "incerto", { motivo: "erro_interno", erro });
      return { desfecho: "incerto" };
    }
    await soltarTrava();
    if (numero(item.erros) + 1 >= MAX_ERROS) {
      await concluirCompra(admin, item.id, "falhou", { motivo: "erro_interno", erro });
      return { desfecho: "falhou" };
    }
    await concluirCompra(admin, item.id, "pendente", { proximaEm: daquiA(QUINZE_MIN_MS), motivo: "erro_interno" });
    return { desfecho: "adiado" };
  }
}

// ── O laço ────────────────────────────────────────────────────────────────

interface Contagem {
  ok: boolean;
  processados: number;
  enviados: number;
  bloqueados: number;
  falharam: number;
  incertos: number;
  adiados: number;
  /** Quantos dos enviados eram convites de compra. */
  convites_enviados: number;
  parou_por: string | null;
  erro?: string;
}

/** Soma o desfecho de um destinatário (lote ou convite) na contagem. */
function contar(conta: Contagem, desfecho: Desfecho) {
  if (desfecho === "enviado") conta.enviados++;
  else if (desfecho === "bloqueado") conta.bloqueados++;
  else if (desfecho === "falhou") conta.falharam++;
  else if (desfecho === "incerto") conta.incertos++;
  else if (desfecho === "adiado") conta.adiados++;
}

/**
 * Os convites das compras, até a fila deles esvaziar, o tempo acabar ou a rodada
 * chegar a `CONVITES_POR_RODADA`. Devolve por que parou (null quando esvaziou
 * ou chegou ao teto, e a rodada segue para os lotes); "erro" quando o banco não
 * entregou a fila.
 */
async function processarConvites(
  admin: SupabaseClient, inicio: number, appUrl: string, conta: Contagem,
): Promise<string | null> {
  const vistos = new Set<string>();
  let reservados = 0;
  while (Date.now() - inicio < ORCAMENTO_MS && reservados < CONVITES_POR_RODADA) {
    const pedido = Math.min(POR_VEZ, CONVITES_POR_RODADA - reservados);
    const { data, error } = await admin.schema(CAL).rpc("email_compra_pegar", { p_limite: pedido });
    if (error) {
      console.error("email-fila: convites não lidos:", paraOLog(error));
      return "erro";
    }
    const pegos = (Array.isArray(data) ? data : []) as ConviteDaFila[];
    if (!pegos.length) return null;
    reservados += pegos.length;
    // A mesma rede de segurança dos lotes: convite devolvido sem hora marcada
    // não é tratado de novo na mesma execução.
    const repetidos = pegos.filter((i) => vistos.has(i.id));
    for (const i of repetidos) await concluirCompra(admin, i.id, "pendente");
    const itens = pegos.filter((i) => !vistos.has(i.id));
    if (!itens.length) return null;

    for (let n = 0; n < itens.length; n++) {
      const item = itens[n];
      vistos.add(item.id);
      conta.processados++;
      const resultado = await processarCompra(admin, item, appUrl);
      contar(conta, resultado.desfecho);
      if (resultado.desfecho === "enviado") conta.convites_enviados++;

      const resto = itens.slice(n + 1);
      const semTempo = Date.now() - inicio >= ORCAMENTO_MS;
      if ((resultado.parar || semTempo) && resto.length) {
        for (const r of resto) {
          conta.processados++;
          if (await concluirCompra(admin, r.id, "pendente")) conta.adiados++;
        }
      }
      if (resultado.parar) return resultado.parar;
      if (semTempo) return "tempo";
    }
  }
  return Date.now() - inicio >= ORCAMENTO_MS ? "tempo" : null;
}

async function processar(
  admin: SupabaseClient, inicio: number, appUrl: string, alvo: "tudo" | "compras" = "tudo",
): Promise<Contagem> {
  const conta: Contagem = {
    ok: true, processados: 0, enviados: 0, bloqueados: 0, falharam: 0, incertos: 0, adiados: 0,
    convites_enviados: 0, parou_por: null,
  };
  const falhar = (parouPor: string, erro: string): Contagem => ({ ...conta, ok: false, parou_por: parouPor, erro });

  // 1. Reservas esquecidas por uma execução que morreu no meio: dos lotes e dos convites.
  const { data: destravados, error: errDestravar } = await admin.schema(CAL)
    .rpc("email_fila_destravar", { p_minutos: MINUTOS_PARA_DESTRAVAR });
  if (errDestravar) {
    console.error("email-fila: destravar falhou:", paraOLog(errDestravar));
    return falhar("erro", "Não foi possível preparar a fila no banco.");
  }
  const d = obj(destravados);
  if (numero(d.voltaram) || numero(d.cancelados) || numero(d.incertos)) {
    console.log(
      `email-fila: reservas antigas: ${numero(d.voltaram)} voltaram, ` +
      `${numero(d.cancelados)} canceladas (lote cancelado), ${numero(d.incertos)} incertas`,
    );
  }
  const { data: convitesDestravados, error: errDestravarConvites } = await admin.schema(CAL)
    .rpc("email_compra_destravar", { p_minutos: MINUTOS_PARA_DESTRAVAR });
  if (errDestravarConvites) {
    console.error("email-fila: destravar convites falhou:", paraOLog(errDestravarConvites));
    return falhar("erro", "Não foi possível preparar os convites das compras no banco.");
  }
  const dc = obj(convitesDestravados);
  if (numero(dc.voltaram) || numero(dc.incertos)) {
    console.log(`email-fila: convites presos: ${numero(dc.voltaram)} voltaram, ${numero(dc.incertos)} incertos`);
  }

  // Sem provedor configurado, cada destinatário viraria "falhou" à toa: nada é
  // pego da fila.
  const configuracao = provedorConfigurado();
  if (!configuracao.ok) return falhar("configuracao", configuracao.erro);

  // 2. O disjuntor. Devolução acima do limite pode pausar a conta no provedor,
  //    e aí nem o "Esqueci minha senha" sai. Sem conseguir medir, não manda.
  const cfg = await lerConfig(admin);
  if (!cfg) return falhar("erro", "Não foi possível ler a configuração do envio.");
  const { data: dadosDevolucao, error: errDevolucao } = await admin.schema(CAL).rpc("email_fila_devolucao_24h");
  if (errDevolucao) {
    console.error("email-fila: devolução não medida:", paraOLog(errDevolucao));
    return falhar("erro", "Não foi possível medir a devolução das últimas 24 horas.");
  }
  const devolucao = obj(dadosDevolucao);
  if (numero(devolucao.enviados) >= MINIMO_PARA_O_DISJUNTOR && numero(devolucao.pct) > cfg.limite_devolucao_pct) {
    const { error: errPausa } = await admin.schema(CAL)
      .rpc("email_fila_pausar", { p_minutos: 1440, p_motivo: "Devolução alta nas últimas 24 horas" });
    if (errPausa) console.error("email-fila: pausa não gravada:", paraOLog(errPausa));
    console.error(`email-fila: disjuntor de devolução (${numero(devolucao.pct)}%)`);
    return { ...conta, parou_por: "devolucao" };
  }
  // Pausada (limite do provedor, disjuntor): email_fila_pegar não entregaria
  // nada. Dizer por quê ajuda quem clicou em "Processar agora".
  if (pausadoAgora(cfg)) return { ...conta, parou_por: "pausa" };

  // 3. Os convites das compras primeiro: é quem acabou de pagar esperando para
  //    entrar. O teto `por_execucao` é só dos lotes.
  const parouNosConvites = await processarConvites(admin, inicio, appUrl, conta);
  if (parouNosConvites === "erro") return falhar("erro", "Não foi possível ler os convites das compras no banco.");
  if (parouNosConvites) {
    conta.parou_por = parouNosConvites;
    return conta;
  }
  if (alvo === "compras") return conta;

  // 4. Os lotes, até a fila esvaziar, o tempo acabar ou a rodada chegar ao teto
  //    `por_execucao`. O banco limita cada chamada; o teto da RODADA é daqui:
  //    soma o que já foi reservado e pede só o que falta. Sem isso, um teto
  //    baixo para espalhar o envio pelo dia não teria efeito (o laço chamaria
  //    de novo até a cota acabar).
  const vistos = new Set<string>();
  let reservados = 0;
  // A última chamada veio cheia? Se veio com menos do que cabia, a fila acabou:
  // chegar ao teto depois disso não foi o teto que segurou nada.
  let veioCheia = true;
  while (Date.now() - inicio < ORCAMENTO_MS) {
    const falta = cfg.por_execucao - reservados;
    if (falta <= 0) {
      if (veioCheia) conta.parou_por = "limite_da_rodada";
      return conta;
    }
    const pedido = Math.min(POR_VEZ, falta);
    const { data: lote, error: errPegar } = await admin.schema(CAL)
      .rpc("email_fila_pegar", { p_limite: pedido });
    if (errPegar) {
      console.error("email-fila: fila não lida:", paraOLog(errPegar));
      return falhar("erro", "Não foi possível ler a fila no banco.");
    }
    const pegos = (Array.isArray(lote) ? lote : []) as ItemDaFila[];
    veioCheia = pegos.length >= pedido;
    if (!pegos.length) break;
    // Conta tudo que o banco reservou, até o repetido que volta sem sair: na
    // dúvida, a rodada termina antes.
    reservados += pegos.length;
    // Rede de segurança contra laço sem fim: um item devolvido sem hora marcada
    // não é tratado de novo na mesma execução. Volta à fila e fica para a próxima.
    const repetidos = pegos.filter((i) => vistos.has(i.id));
    for (const i of repetidos) await concluir(admin, i.id, "pendente");
    const itens = pegos.filter((i) => !vistos.has(i.id));
    if (!itens.length) break;

    for (let n = 0; n < itens.length; n++) {
      const item = itens[n];
      vistos.add(item.id);
      conta.processados++;
      const resultado = await processarItem(admin, item, appUrl);
      contar(conta, resultado.desfecho);

      const resto = itens.slice(n + 1);
      const semTempo = Date.now() - inicio >= ORCAMENTO_MS;
      if ((resultado.parar || semTempo) && resto.length) {
        // O que já estava reservado volta à fila sem hora marcada: nada saiu.
        for (const r of resto) {
          conta.processados++;
          if (await concluir(admin, r.id, "pendente")) conta.adiados++;
        }
      }
      if (resultado.parar) {
        conta.parou_por = resultado.parar;
        return conta;
      }
      if (semTempo) break;
    }
  }
  if (Date.now() - inicio >= ORCAMENTO_MS) conta.parou_por = "tempo";
  return conta;
}

// ── A porta ───────────────────────────────────────────────────────────────

Deno.serve(async (req) => {
  const inicio = Date.now();
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ ok: false, erro: "Método não suportado" }, 405);

  try {
    const admin = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
      { auth: { persistSession: false, autoRefreshToken: false } },
    );

    // Quem veio com o cabeçalho do agendador é conferido SÓ pelo segredo; quem
    // veio sem ele precisa ser admin logado. O segredo vem antes de ler o corpo.
    const segredoRecebido = req.headers.get("x-fila-secret");
    let quem: "agendador" | "admin";
    if (segredoRecebido !== null) {
      const esperado = Deno.env.get("EMAIL_FILA_SECRET") ?? "";
      if (!esperado) return json({ ok: false, erro: "EMAIL_FILA_SECRET não configurado" }, 503);
      if (!segredoConfere(segredoRecebido, esperado)) return json({ ok: false, erro: "Não autorizado" }, 401);
      quem = "agendador";
    } else {
      const bearer = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
      if (!bearer) return json({ ok: false, erro: "Não autorizado" }, 401);
      const { data: usuario } = await admin.auth.getUser(bearer);
      if (!usuario?.user) return json({ ok: false, erro: "Não autorizado" }, 401);
      const { data: papeis } = await admin.schema(CAL).from("user_roles")
        .select("role").eq("user_id", usuario.user.id).eq("role", "admin");
      if (!papeis?.length) return json({ ok: false, erro: "Não autorizado" }, 401);
      quem = "admin";
    }

    const corpo = obj(await req.json().catch(() => ({})));
    const modo = texto(corpo.modo) || "processar";
    const appUrl = (Deno.env.get("APP_URL") ?? "https://regramais.regra3.com.br").replace(/\/+$/, "");

    // Diagnóstico. Nunca devolve segredo nem endereço: só se está presente e os
    // números que a tela também mostra.
    if (modo === "testar") {
      const cfg = await lerConfig(admin);
      const { data: cota, error: errCota } = await admin.schema(CAL).rpc("email_cota_disponivel");
      const { count: pendentes, error: errPendentes } = await admin.schema(CAL).from("email_lote_destinatarios")
        .select("id, email_lotes!inner(situacao)", { count: "exact", head: true })
        .eq("situacao", "pendente")
        .eq("email_lotes.situacao", "ativo");
      const { data: cotaDosConvites, error: errCotaConvites } = await admin.schema(CAL).rpc("email_cota_compras");
      const { count: convites, error: errConvites } = await admin.schema(CAL).from("guru_envio_email")
        .select("id", { count: "exact", head: true })
        .is("enviado_em", null)
        .is("erro", null)
        .not("user_id", "is", null)
        .in("tipo", ["convite", "ampliado"]);
      if (errCota) console.error("email-fila: cota não lida:", paraOLog(errCota));
      if (errPendentes) console.error("email-fila: pendentes não contados:", paraOLog(errPendentes));
      if (errCotaConvites) console.error("email-fila: cota dos convites não lida:", paraOLog(errCotaConvites));
      if (errConvites) console.error("email-fila: convites não contados:", paraOLog(errConvites));
      const configuracao = provedorConfigurado();
      return json({
        ok: !!cfg,
        chamado_por: quem,
        liberado: cfg?.massa_liberada ?? null,
        pausado: cfg ? pausadoAgora(cfg) : null,
        pausado_ate: cfg?.pausado_ate ?? null,
        pausa_motivo: cfg?.pausa_motivo ?? null,
        emails_de_teste: cfg?.emails_de_teste.length ?? null,
        por_execucao: cfg?.por_execucao ?? null,
        cota_disponivel: errCota ? null : numero(cota),
        pendentes: errPendentes ? null : pendentes ?? 0,
        convites_desde: cfg?.convites_desde ?? null,
        cota_dos_convites: errCotaConvites ? null : numero(cotaDosConvites),
        // Todas as linhas sem envio nem erro, inclusive as de compras anteriores ao
        // corte, que a fila não pega (a tela mostra só as que vão sair).
        linhas_sem_envio: errConvites ? null : convites ?? 0,
        provedor: provedorAtual(),
        provedor_configurado: configuracao.ok,
        segredo_do_agendador: !!Deno.env.get("EMAIL_FILA_SECRET"),
        ...(cfg ? {} : { erro: "Não foi possível ler a configuração do envio." }),
      });
    }

    if (modo !== "processar" && modo !== "compras") {
      return json({
        ok: false, erro: `Modo desconhecido: ${modo.slice(0, 40)}`, modos: ["processar", "compras", "testar"],
      }, 400);
    }

    const resultado = await processar(admin, inicio, appUrl, modo === "compras" ? "compras" : "tudo");
    // A origem vem do corpo, escrita por quem chama: só entra no log se for uma das conhecidas.
    const origem = ["tela", "agendador"].includes(texto(corpo.origem)) ? ` (${texto(corpo.origem)})` : "";
    console.log(
      `email-fila: ${quem}${origem}, ${modo}: ` +
      `${resultado.processados} processados, ${resultado.enviados} enviados ` +
      `(${resultado.convites_enviados} convites de compra), ${resultado.bloqueados} bloqueados, ` +
      `${resultado.falharam} falharam, ${resultado.incertos} incertos, ${resultado.adiados} adiados` +
      `${resultado.parou_por ? `, parou por ${resultado.parou_por}` : ""}`,
    );
    return json(resultado, resultado.ok ? 200 : resultado.parou_por === "configuracao" ? 503 : 500);
  } catch (e) {
    console.error("email-fila:", paraOLog(e));
    return json({ ok: false, erro: "Erro interno na fila." }, 500);
  }
});
