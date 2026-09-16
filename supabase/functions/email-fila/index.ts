// Edge Function: email-fila
//
// Manda, aos poucos, os e-mails dos envios para um grupo de acesso. A tela
// (Configurações, Grupos de acesso, lista de usuários do grupo) NÃO manda nada:
// ela cria um LOTE no banco (`calendario.email_lote_criar`, migração
// 20260915235000) e esta função esvazia a fila de hora em hora, chamada pelo
// pg_cron (supabase/agendador/email-fila.sql), ou quando o admin clica em
// "Processar agora" em Configurações, E-mails, Comunicados.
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
//      dono travou o envio no meio da execução, o e-mail não sai.
//
// A ORDEM DE CADA DESTINATÁRIO: conferências (banco, endereço, DNS, lista de
// bloqueio), modelo, marca de "vai chamar o provedor", link, corpos, trava de
// novo, provedor, resultado. A marca vem antes do link porque, se a função
// morrer daí em diante, `email_fila_destravar` põe o destinatário em "incerto" e
// não reenvia: um convite novo invalidaria o link que talvez já tenha chegado.
//
// O LINK DO CONVITE é credencial de uso único. Ele só existe na memória desta
// execução e no corpo que vai para o provedor: NUNCA na fila, no log nem na
// auditoria (o corpo guardado é montado com o marcador, por `montarCorpos`).
//
// ERRO DE UM DESTINATÁRIO NÃO DERRUBA OS OUTROS: cada um roda no seu try. Erro
// antes do provedor devolve à fila com hora marcada; erro depois vira "incerto".
//
// Modos (no corpo, `{ modo }`):
//   processar   (padrão) esvazia a fila dentro do orçamento de tempo e do teto
//               `por_execucao` da rodada
//   testar      diagnóstico sem segredo: liberado, pausa, cota, pendentes, provedor
//
// Resposta do processar: { ok, processados, enviados, bloqueados, falharam,
// incertos, adiados, parou_por }. Os valores de `parou_por` (a tela traduz):
//   null              a fila esvaziou (ou a cota disponível acabou): nada mais a pegar
//   devolucao         devolução acima do limite nas últimas 24 h: a fila foi pausada por 24 h
//   pausa             a fila está pausada (pausado_ate no futuro)
//   cota              o provedor respondeu que o limite dele acabou: a fila foi pausada por 1 h
//   tempo             o orçamento de tempo desta execução acabou
//   limite_da_rodada  a rodada já reservou `por_execucao` itens
//   auditoria         o provedor aceitou e a auditoria não gravou: a rodada para,
//                     porque a cota conta pelo que ficou registrado
//   configuracao      o provedor não está configurado (antes do laço: ok falso, 503) ou
//                     recusou um envio pela configuração (no meio do laço)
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
}

interface ConfigDaFila {
  massa_liberada: boolean;
  emails_de_teste: string[];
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
      .select("massa_liberada, emails_de_teste, pausado_ate, pausa_motivo, limite_devolucao_pct, por_execucao")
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
  envio_travado: "O envio em massa está travado. Esta mensagem sai quando ele for liberado.",
  sem_resposta_vencida: "O provedor não respondeu a uma tentativa anterior e o prazo em que ele reconhece a repetição acabou. A mensagem pode ter saído e não será reenviada.",
} as const;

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
    //    pessoa pode ter saído do grupo, virado membro de equipe, trocado de
    //    e-mail ou entrado na lista de bloqueio depois que o lote nasceu.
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
    if (!conf.no_grupo || !conf.no_filtro) return await bloquear("fora_do_grupo", FRASE_DA_FILA.fora_do_grupo);
    if (conf.membro) return await bloquear("membro_de_equipe", MENSAGEM_DO_MOTIVO.membro_de_equipe);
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

// ── O laço ────────────────────────────────────────────────────────────────

interface Contagem {
  ok: boolean;
  processados: number;
  enviados: number;
  bloqueados: number;
  falharam: number;
  incertos: number;
  adiados: number;
  parou_por: string | null;
  erro?: string;
}

async function processar(admin: SupabaseClient, inicio: number, appUrl: string): Promise<Contagem> {
  const conta: Contagem = {
    ok: true, processados: 0, enviados: 0, bloqueados: 0, falharam: 0, incertos: 0, adiados: 0, parou_por: null,
  };
  const falhar = (parouPor: string, erro: string): Contagem => ({ ...conta, ok: false, parou_por: parouPor, erro });

  // 1. Reservas esquecidas por uma execução que morreu no meio.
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

  // 3. O laço, até a fila esvaziar, o tempo acabar ou a rodada chegar ao teto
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
      if (resultado.desfecho === "enviado") conta.enviados++;
      else if (resultado.desfecho === "bloqueado") conta.bloqueados++;
      else if (resultado.desfecho === "falhou") conta.falharam++;
      else if (resultado.desfecho === "incerto") conta.incertos++;
      else if (resultado.desfecho === "adiado") conta.adiados++;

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
      if (errCota) console.error("email-fila: cota não lida:", paraOLog(errCota));
      if (errPendentes) console.error("email-fila: pendentes não contados:", paraOLog(errPendentes));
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
        provedor: provedorAtual(),
        provedor_configurado: configuracao.ok,
        segredo_do_agendador: !!Deno.env.get("EMAIL_FILA_SECRET"),
        ...(cfg ? {} : { erro: "Não foi possível ler a configuração do envio." }),
      });
    }

    if (modo !== "processar") {
      return json({ ok: false, erro: `Modo desconhecido: ${modo.slice(0, 40)}`, modos: ["processar", "testar"] }, 400);
    }

    const resultado = await processar(admin, inicio, appUrl);
    // A origem vem do corpo, escrita por quem chama: só entra no log se for uma das conhecidas.
    const origem = ["tela", "agendador"].includes(texto(corpo.origem)) ? ` (${texto(corpo.origem)})` : "";
    console.log(
      `email-fila: ${quem}${origem}: ` +
      `${resultado.processados} processados, ${resultado.enviados} enviados, ${resultado.bloqueados} bloqueados, ` +
      `${resultado.falharam} falharam, ${resultado.incertos} incertos, ${resultado.adiados} adiados` +
      `${resultado.parou_por ? `, parou por ${resultado.parou_por}` : ""}`,
    );
    return json(resultado, resultado.ok ? 200 : resultado.parou_por === "configuracao" ? 503 : 500);
  } catch (e) {
    console.error("email-fila:", paraOLog(e));
    return json({ ok: false, erro: "Erro interno na fila." }, 500);
  }
});
