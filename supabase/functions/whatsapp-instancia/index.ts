// Edge Function: whatsapp-instancia
//
// O WhatsApp de cada buffet na central de conversas (marco 1, o espelho):
// aceitar o checklist, criar a instância na Evolution API, mostrar o QR ou o
// código de pareamento, consultar o status, desconectar e apagar. E o vigia,
// que o pg_cron chama de 10 em 10 minutos para acompanhar a conexão.
//
// UM NÚMERO POR BUFFET. A instância se chama r3-<id do número> (nunca o nome
// do buffet) e o buffet é SEMPRE o de quem chamou, lido pela RPC
// whatsapp_meu_acesso com o JWT da pessoa: nenhuma ação aceita empresa_id no
// corpo. O admin da Regra 3 não tem caminho especial aqui.
//
// Quem pode (o nível vem de private.nivel_conversas, pela RPC):
//   status, fotos                              quem vê as conversas
//   aceitar_checklist, conectar,
//   codigo_pareamento, desconectar,
//   trocar_numero                              quem administra
//   apagar                                     só o dono do buffet
//   vigiar                                     só o agendador (x-fila-secret)
//
// A PORTA: publicada com verify_jwt = false (ver supabase/config.toml) porque
// o agendador chama o vigia sem JWT. Por isso a função confere o JWT ela mesma
// em toda ação de tela e o vigia só entra com o segredo WHATSAPP_FILA_SECRET.
//
// O SEGREDO DO WEBHOOK: cada conexão gera um segredo novo, que só existe na
// memória desta execução e na configuração da Evolution; o banco guarda o
// sha256 (whatsapp_numero_segredo). Recriar o webhook troca o segredo, e o
// anterior continua valendo por 30 minutos: o evento que a Evolution emitiu
// antes da troca (e repete, se a entrada falhou) chega com ele. Um "Conectar"
// por vez em cada número (conectando_ate): dois ao mesmo tempo deixariam o
// banco com o hash de um e a Evolution com o segredo do outro. O token da
// instância (o `hash` do create) fica na mesma tabela, que só o servidor lê.
// Nada disso aparece em resposta nem em log.
//
// A TROCA DE NÚMERO (decisão do dono, 01/10/2026; antes havia a trava, que
// desfazia a conexão de outro celular): o buffet conecta e troca de número
// quantas vezes quiser, por qualquer número. O número conectado passa a ser o
// gravado e a troca vai para o registro (troca_de_numero, só os 4 últimos
// dígitos). As conversas não se misturam porque cada uma é do número do
// buffet em que aconteceu (whatsapp_conversa.telefone_do_buffet, gravado pela
// whatsapp-entrada); as do número anterior continuam guardadas. A ação
// trocar_numero desconecta o número atual e a tela segue com o checklist e o
// QR de sempre.
//
// O CHECKLIST A CADA NÚMERO (decisão do dono, 01/10/2026): o checklist inteiro
// (número exclusivo, saudação, ausência e IA da Meta desligadas, a equipe vê
// tudo, o risco) é confirmado de novo para cada número novo. A trocar_numero
// zera o aceite junto com o logout, e o conectar recusa sem ele: a tela cai no
// checklist antes do QR. A troca achada sem o botão (alguém desconectou e leu
// o QR com outro celular) também zera, mas não derruba nada: o número segue
// conectado e quem administra confirma o checklist dele (aceitar_checklist
// vale com o número conectado). A troca desistida (o botão, o checklist e o QR
// lido pelo mesmo celular) fecha a janela do botão no registro. Ver
// trocaPeloBotao e fecharTrocaDesfeita.
//
// A FOTO DO CONTATO (ação fotos): a tela manda as conversas que mostrou sem
// foto válida e esta função busca uma de cada vez na Evolution (a regra mora
// em _shared/foto-do-contato.ts, a mesma da whatsapp-entrada).
//
// Segredos (Supabase, Edge Functions, Secrets):
//   EVOLUTION_API_URL     ex.: https://evolution.seudominio.com (sem barra final)
//   EVOLUTION_API_KEY     a chave global da Evolution, só no servidor
//   WHATSAPP_FILA_SECRET  o do agendador (o mesmo da whatsapp-entrada)
//   SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY  (a plataforma põe)
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient, type SupabaseClient } from "jsr:@supabase/supabase-js@2";
import {
  clienteEvolution,
  CONFIGURACOES_DA_INSTANCIA,
  corpoDaCriacao,
  estadoDaConexao,
  extrairInstancia,
  mapearStatus,
  mensagemEvolution,
  qrDaConexao,
  tokenDaCriacao,
  webhookDaInstancia,
  type Evo,
} from "../_shared/evolution.ts";
import {
  buscarFotoDaConversa,
  COLUNAS_DA_FOTO,
  precisaBuscarFoto,
  type ConversaDaFoto,
} from "../_shared/foto-do-contato.ts";
import { segredoConfere, segredoNovo, sha256Hex } from "../_shared/segredo.ts";
import {
  chaveDoTelefone,
  compararNumero,
  finalDoTelefone,
  MOTIVO_RECONECTANDO,
  MOTIVO_TROCA_DE_NUMERO,
  type StatusDoNumero,
} from "../_shared/whatsapp-mensagem.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-fila-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });
}

const COLUNAS_DO_NUMERO =
  "id, empresa_id, instance_name, telefone, nome_perfil, status, status_em, status_motivo, checklist_aceito_em";
const COLUNAS_DO_SEGREDO = "segredo_webhook_hash, segredo_anterior_hash, segredo_anterior_ate, token_instancia";

/** Quanto o segredo anterior continua valendo depois da troca: cobre as 10
 *  tentativas da Evolution (de 5 s a 300 s entre elas, uns 25 minutos). */
const CONVIVENCIA_DO_SEGREDO_MS = 30 * 60_000;
/** Quando não se sabe se a Evolution ficou com o segredo novo (a chamada caiu
 *  no meio), os dois valem por uma semana: o próximo "Conectar" acerta. */
const CONVIVENCIA_SE_INCERTO_MS = 7 * 24 * 60 * 60_000;
/** A vez de quem conecta: o pior caso de uma chamada (create 30 s, webhook,
 *  settings e connect 20 s cada), com folga. */
const VEZ_DE_CONECTAR_MS = 2 * 60_000;
/** A ação fotos: até 30 conversas por chamada, uma busca de cada vez com 250
 *  ms de intervalo (a Evolution pede ao WhatsApp uma a uma; rajada é o que
 *  faz o WhatsApp desconfiar do número). */
const FOTOS_POR_CHAMADA = 30;
const INTERVALO_DAS_FOTOS_MS = 250;
/** Depois disto a ação fotos não começa outra busca (o tempo de parede da
 *  função acaba em 150 s; cada busca espera até 10 s). */
const ORCAMENTO_DAS_FOTOS_MS = 100_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Obj = Record<string, unknown>;

const obj = (v: unknown): Obj =>
  v && typeof v === "object" && !Array.isArray(v) ? v as Obj : {};

/** Só a mensagem do erro, curta. */
function paraOLog(e: unknown): string {
  const m = e instanceof Error ? e.message : obj(e).message ?? String(e);
  return String(m).slice(0, 300);
}

/** Erro que vai para a tela com a mensagem e o status HTTP. */
class ErroDaAcao extends Error {
  status: number;
  constructor(mensagem: string, status = 400) {
    super(mensagem);
    this.status = status;
  }
}

interface Numero {
  id: string;
  empresa_id: string;
  instance_name: string;
  telefone: string | null;
  nome_perfil: string | null;
  status: StatusDoNumero;
  status_em: string | null;
  status_motivo: string | null;
  checklist_aceito_em: string | null;
  /** Não vem no select (a tela não precisa): só é gravado, junto com o aceite. */
  checklist_aceito_por?: string | null;
}

interface Contexto {
  svc: SupabaseClient;
  evo: Evo | null;
  empresaId: string;
  usuarioId: string | null;
  /** SUPABASE_URL, para o endereço do webhook. */
  url: string;
}

type Nivel = "nao_ve" | "ve" | "responde" | "administra";
const ORDEM_DO_NIVEL: Record<Nivel, number> = { nao_ve: 0, ve: 1, responde: 2, administra: 3 };

/** O que cada ação de tela exige. */
const EXIGE: Record<string, Nivel | "dono"> = {
  status: "ve",
  fotos: "ve",
  aceitar_checklist: "administra",
  conectar: "administra",
  codigo_pareamento: "administra",
  desconectar: "administra",
  trocar_numero: "administra",
  apagar: "dono",
};

const inst = (n: Numero) => encodeURIComponent(n.instance_name);

function precisaDaEvolution(ctx: Contexto): Evo {
  if (!ctx.evo) throw new ErroDaAcao("A Evolution API não está configurada no servidor.", 503);
  return ctx.evo;
}

/** O que a tela recebe do número. Nunca o token nem o segredo. */
function resposta(n: Numero | null) {
  if (!n) {
    return {
      existe: false, status: "nao_conectado", telefone: null, nome_perfil: null,
      status_em: null, status_motivo: null, checklist_aceito_em: null,
    };
  }
  return {
    existe: true,
    status: n.status,
    telefone: n.telefone,
    nome_perfil: n.nome_perfil,
    status_em: n.status_em,
    status_motivo: n.status_motivo,
    checklist_aceito_em: n.checklist_aceito_em,
  };
}

// ── Banco ─────────────────────────────────────────────────────────────────

async function lerNumero(ctx: Contexto): Promise<Numero | null> {
  const { data, error } = await ctx.svc.from("whatsapp_numero")
    .select(COLUNAS_DO_NUMERO).eq("empresa_id", ctx.empresaId).maybeSingle();
  if (error) throw new Error(`número não lido: ${paraOLog(error)}`);
  return (data as Numero | null) ?? null;
}

/** O registro da central (whatsapp_registro). Nunca derruba a ação. */
async function registrar(ctx: Contexto, numeroId: string | null, tipo: "erro" | "acao", origem: string, detalhe: Obj = {}) {
  const { error } = await ctx.svc.from("whatsapp_registro").insert({
    empresa_id: ctx.empresaId, numero_id: numeroId, tipo, origem, usuario_id: ctx.usuarioId, detalhe,
  });
  if (error) console.error("whatsapp-instancia: registro não gravado:", paraOLog(error));
}

/** Grava status (e outros campos) quando algo mudou. status_em é a hora da
 *  última MUDANÇA de status: a whatsapp-entrada usa para não aplicar evento
 *  velho por cima. */
async function gravarStatus(
  ctx: Contexto,
  n: Numero,
  status: StatusDoNumero,
  motivo: string | null,
  campos: Partial<Numero> = {},
): Promise<Numero> {
  const mudou = status !== n.status;
  if (!mudou && motivo === n.status_motivo && !Object.keys(campos).length) return n;
  const novo: Partial<Numero> = {
    ...campos,
    status,
    status_motivo: motivo,
    ...(mudou ? { status_em: new Date().toISOString() } : {}),
  };
  const { error } = await ctx.svc.from("whatsapp_numero").update(novo).eq("id", n.id);
  if (error) throw new Error(`número não atualizado: ${paraOLog(error)}`);
  return { ...n, ...novo };
}

interface SegredoGuardado {
  segredo_webhook_hash: string;
  segredo_anterior_hash: string | null;
  segredo_anterior_ate: string | null;
  token_instancia: string | null;
}

const OCUPADO = "Outra pessoa está conectando o WhatsApp do buffet agora. Tente de novo em instantes.";

/**
 * Pega a vez de conectar e troca o segredo, numa escrita só. Sem linha, o
 * insert é a vez (a unique do numero_id barra o segundo). Com linha, o update
 * só passa se ninguém está conectando e o hash ainda é o que foi lido: o
 * segundo "Conectar" ao mesmo tempo recebe 409 antes de mexer na Evolution. O
 * hash que estava vira o anterior, que vale por mais 30 minutos.
 */
async function trocarSegredo(ctx: Contexto, numeroId: string, lido: SegredoGuardado | null, hash: string) {
  const agora = new Date();
  const vez = new Date(agora.getTime() + VEZ_DE_CONECTAR_MS).toISOString();
  if (!lido) {
    const { error } = await ctx.svc.from("whatsapp_numero_segredo").insert({
      numero_id: numeroId, segredo_webhook_hash: hash, token_instancia: null, conectando_ate: vez,
    });
    if (error && (error as { code?: string }).code === "23505") throw new ErroDaAcao(OCUPADO, 409);
    if (error) throw new Error(`segredo não guardado: ${paraOLog(error)}`);
    return;
  }
  const { data, error } = await ctx.svc.from("whatsapp_numero_segredo")
    .update({
      segredo_webhook_hash: hash,
      segredo_anterior_hash: lido.segredo_webhook_hash,
      segredo_anterior_ate: new Date(agora.getTime() + CONVIVENCIA_DO_SEGREDO_MS).toISOString(),
      conectando_ate: vez,
      atualizado_em: agora.toISOString(),
    })
    .eq("numero_id", numeroId).eq("segredo_webhook_hash", lido.segredo_webhook_hash)
    .or(`conectando_ate.is.null,conectando_ate.lt."${agora.toISOString()}"`)
    .select("numero_id");
  if (error) throw new Error(`segredo não guardado: ${paraOLog(error)}`);
  if (!data?.length) throw new ErroDaAcao(OCUPADO, 409);
}

/** Grava campos do segredo sem derrubar a ação (a devolução e o fim da vez). */
async function mexerNoSegredo(ctx: Contexto, numeroId: string, campos: Obj) {
  const { error } = await ctx.svc.from("whatsapp_numero_segredo").update(campos).eq("numero_id", numeroId);
  if (error) console.error("whatsapp-instancia: segredo não atualizado:", paraOLog(error));
}

// ── A troca de número e a conferência na Evolution ────────────────────────

/** As origens do registro que abrem e fecham a janela do botão "Trocar de
 *  número" (ver trocaPeloBotao). A mesma lista está na whatsapp-entrada. */
const ORIGENS_DA_TROCA = ["trocar_numero", "troca_de_numero", "troca_desfeita"];

/**
 * A troca de número que passou pelo botão já tem o checklist do número novo:
 * a trocar_numero zerou o aceite e o conectar só mostra o QR depois de a
 * pessoa confirmar de novo. A que aparece sem o botão (alguém desconectou e
 * leu o QR com outro celular) não passou por ele. Quem diz qual foi é o
 * registro: é a do botão quando o último registro de troca é o trocar_numero.
 * A janela fecha com a troca_de_numero (o celular novo conectou) ou com a
 * troca_desfeita (o mesmo celular conectou de novo: a pessoa desistiu da
 * troca, ver fecharTrocaDesfeita); depois disso, a próxima troca já não conta
 * com o botão. Sem conseguir ler o registro, conta como sem o botão: pedir o
 * checklist de novo custa um clique, deixar passar um número sem ele é o que
 * o dono não quer. A mesma regra está na whatsapp-entrada.
 */
async function trocaPeloBotao(ctx: Contexto, numeroId: string): Promise<boolean> {
  const { data, error } = await ctx.svc.from("whatsapp_registro").select("origem")
    .eq("empresa_id", ctx.empresaId).eq("numero_id", numeroId).eq("tipo", "acao")
    .in("origem", ORIGENS_DA_TROCA)
    .order("criado_em", { ascending: false }).order("id", { ascending: false }).limit(1);
  if (error) {
    console.error("whatsapp-instancia: registro não lido:", paraOLog(error));
    return false;
  }
  return (data as Array<{ origem?: string }> | null)?.[0]?.origem === "trocar_numero";
}

/**
 * O mesmo número conectou com a janela do botão aberta: a pessoa clicou em
 * "Trocar de número", confirmou o checklist e leu o QR com o mesmo celular.
 * Sem fechar a janela, o trocar_numero seguia como o último registro de troca
 * para sempre, e o outro número conectado sem o botão semanas depois herdava
 * o checklist. Roda a cada conexão aberta com o mesmo número (o registro só
 * ganha linha quando a janela está aberta). A whatsapp-entrada faz o mesmo no
 * CONNECTION_UPDATE: as duas podem gravar juntas, e a linha a mais não muda
 * nada (vale o último registro). Sem conseguir ler o registro, não grava: a
 * próxima conferência (o vigia, a cada 10 minutos) tenta de novo.
 */
async function fecharTrocaDesfeita(ctx: Contexto, n: Numero) {
  if (!(await trocaPeloBotao(ctx, n.id))) return;
  await registrar(ctx, n.id, "acao", "troca_desfeita", {
    final: finalDoTelefone(n.telefone),
    por: ctx.usuarioId ? "tela" : "vigia",
  });
}

/**
 * O número conectado passa a ser o gravado (o primeiro, ou outro: o buffet
 * trocou de número). O update só vale se o gravado ainda é o que foi lido: a
 * whatsapp-entrada (CONNECTION_UPDATE) e o vigia também gravam a troca, e ela
 * vai para o registro uma vez só, com os 4 últimos dígitos de cada número.
 *   A troca sem o botão zera o checklist no mesmo update (ver trocaPeloBotao):
 * o número continua conectado e fica com o checklist pendente. O primeiro
 * número não zera nada (o checklist acabou de ser aceito para ele). A troca
 * com o checklist que já estava pendente não tem o que zerar: o registro diz
 * isso (checklist_ja_pendente), para não parecer uma troca pelo botão.
 */
async function trocarNumeroGravado(ctx: Contexto, n: Numero, conectado: string): Promise<Numero> {
  const pendente = !n.checklist_aceito_em;
  const zerar = !!n.telefone && !pendente && !(await trocaPeloBotao(ctx, n.id));
  const campos: Partial<Numero> = {
    telefone: conectado,
    ...(zerar ? { checklist_aceito_em: null, checklist_aceito_por: null } : {}),
  };
  let q = ctx.svc.from("whatsapp_numero").update(campos).eq("id", n.id);
  q = n.telefone ? q.eq("telefone", n.telefone) : q.is("telefone", null);
  const { data, error } = await q.select("id");
  if (error) throw new Error(`número não atualizado: ${paraOLog(error)}`);
  // Outra ponta gravou a troca antes: vale o que ela deixou (o checklist
  // inclusive), não o que esta leu.
  if (!data?.length) return (await lerNumero(ctx)) ?? { ...n, telefone: conectado };
  if (n.telefone) {
    await registrar(ctx, n.id, "acao", "troca_de_numero", {
      final_anterior: finalDoTelefone(n.telefone),
      final_novo: finalDoTelefone(conectado),
      por: ctx.usuarioId ? "tela" : "vigia",
      checklist_zerado: zerar,
      ...(pendente ? { checklist_ja_pendente: true } : {}),
    });
  }
  return { ...n, ...campos };
}

/**
 * Pergunta à Evolution como está a conexão e grava. Com o número aberto,
 * grava o número conectado (o primeiro, ou o novo depois de uma troca).
 * Número que nunca passou do checklist não tem instância: fica como está.
 */
async function conferirNaEvolution(ctx: Contexto, n: Numero, opcoes: { forcar?: boolean } = {}): Promise<Numero> {
  if (n.status === "nao_conectado" && !opcoes.forcar) return n;
  const evo = precisaDaEvolution(ctx);

  const estado = await evo(`/instance/connectionState/${inst(n)}`);
  let novo: StatusDoNumero;
  let motivo: string | null = null;
  if (estado.status === 404) {
    novo = "desconectado";
    motivo = "A conexão não existe mais na Evolution API";
  } else if (estado.status >= 400) {
    throw new ErroDaAcao(mensagemEvolution(estado), 502);
  } else {
    novo = mapearStatus(estadoDaConexao(estado.corpo));
  }
  // O número pareado que caiu e está voltando sozinho fica em connecting: não
  // é "aguardando o QR" (ver MOTIVO_RECONECTANDO). Continua conectado, com o
  // motivo; se a Evolution desistir (close), o vigia religa uma vez.
  if (novo === "aguardando_qr" && n.status === "conectado") {
    return await gravarStatus(ctx, n, "conectado", MOTIVO_RECONECTANDO);
  }

  const campos: Partial<Numero> = {};
  if (novo === "conectado") {
    const lista = await evo(`/instance/fetchInstances?instanceName=${inst(n)}`);
    const info = lista.status < 400
      ? extrairInstancia(lista.corpo, n.instance_name)
      : { telefone: null, nomePerfil: null, aberta: false };
    if (info.nomePerfil && info.nomePerfil !== n.nome_perfil) campos.nome_perfil = info.nomePerfil;
    const comparacao = compararNumero(n.telefone, info.telefone);
    if (comparacao === "primeiro" || comparacao === "outro") n = await trocarNumeroGravado(ctx, n, info.telefone!);
    // "Mesmo" só fecha a janela do botão com o número já gravado pela Evolution
    // (info.aberta): logo depois da leitura do QR o fetchInstances ainda
    // devolve o número anterior, e fechar ali faria o celular novo da troca
    // pelo botão perder o checklist que acabou de ser confirmado.
    else if (comparacao === "mesmo" && info.aberta) await fecharTrocaDesfeita(ctx, n);
  }
  // O connectionState não diz o motivo da queda: fica o que o evento gravou.
  // Conectado de novo, o "Reconectando" sai.
  if (novo === n.status && !motivo && novo !== "conectado") motivo = n.status_motivo;
  return await gravarStatus(ctx, n, novo, motivo, campos);
}

// ── Ações de tela ─────────────────────────────────────────────────────────

async function acaoStatus(ctx: Contexto) {
  const n = await lerNumero(ctx);
  if (!n) return resposta(null);
  // Sem a Evolution configurada, a tela ainda vê o que os eventos gravaram.
  if (!ctx.evo) return resposta(n);
  return resposta(await conferirNaEvolution(ctx, n));
}

/**
 * Aceitar o checklist cria a linha do número (sem instância na Evolution). Com
 * o número conectado, é a confirmação do checklist que ficou pendente (outro
 * celular conectou sem passar pelo "Trocar de número"): grava o aceite e não
 * mexe na conexão.
 */
async function acaoAceitarChecklist(ctx: Contexto) {
  const agora = new Date().toISOString();
  const aceite = { checklist_aceito_em: agora, checklist_aceito_por: ctx.usuarioId };
  let n = await lerNumero(ctx);
  if (!n) {
    const id = crypto.randomUUID();
    const { data, error } = await ctx.svc.from("whatsapp_numero").insert({
      id, empresa_id: ctx.empresaId, instance_name: `r3-${id}`, status: "nao_conectado", ...aceite,
    }).select(COLUNAS_DO_NUMERO).maybeSingle();
    // Duas pessoas aceitando ao mesmo tempo: vale a linha que ficou.
    if (error && (error as { code?: string }).code === "23505") n = await lerNumero(ctx);
    else if (error || !data) throw new Error(`número não criado: ${paraOLog(error ?? "sem retorno")}`);
    else {
      await registrar(ctx, (data as Numero).id, "acao", "aceitar_checklist");
      return resposta(data as Numero);
    }
  }
  if (!n) throw new Error("número não encontrado depois do aceite");
  const { error } = await ctx.svc.from("whatsapp_numero").update(aceite).eq("id", n.id);
  if (error) throw new Error(`aceite não gravado: ${paraOLog(error)}`);
  await registrar(ctx, n.id, "acao", "aceitar_checklist", n.status === "conectado" ? { numero_conectado: true } : {});
  return resposta({ ...n, checklist_aceito_em: agora });
}

/**
 * Só um QR novo, sem mexer no webhook: a tela troca o QR a cada 40 s enquanto
 * ele está à mostra (renovar_qr). Trocar o segredo a cada QR abriria, de 40 em
 * 40 s, uma janela em que a Evolution ainda manda o segredo velho e a entrada
 * recusa com 401, que não se repete; se a pessoa lê o QR nessa hora, a
 * sincronização que vem logo depois da leitura se perde. O webhook já foi
 * configurado pelo conectar completo que mostrou o primeiro QR.
 */
async function qrNovo(ctx: Contexto, evo: Evo, n: Numero, estado: { corpo: unknown }) {
  if (estadoDaConexao(estado.corpo) === "open") return resposta(await conferirNaEvolution(ctx, n, { forcar: true }));
  const c = await evo(`/instance/connect/${inst(n)}`);
  if (c.status >= 400) throw new ErroDaAcao(mensagemEvolution(c), 502);
  if (estadoDaConexao(c.corpo) === "open") return resposta(await conferirNaEvolution(ctx, n, { forcar: true }));
  const q = qrDaConexao(c.corpo);
  await gravarStatus(ctx, n, "aguardando_qr", null);
  return { status: "aguardando_qr", qr_base64: q.base64, qr_texto: q.texto };
}

/**
 * Conectar: cria a instância na Evolution (se ainda não existe) ou refaz o
 * webhook e as configurações dela. Devolve o QR. O segredo do webhook é
 * novo a cada chamada: pega a vez, grava o hash e manda para a Evolution.
 * Se a Evolution recusar (resposta de erro), o hash antigo volta, para não
 * trancar o webhook que já funcionava. Se a chamada cair no meio (tempo
 * esgotado, rede), não dá para saber com qual segredo a Evolution ficou: os
 * dois valem por uma semana, até o próximo "Conectar". Com `renovar_qr` e a
 * instância já configurada, só pede o QR (qrNovo).
 */
async function acaoConectar(ctx: Contexto, corpo: Obj = {}) {
  const evo = precisaDaEvolution(ctx);
  const n = await lerNumero(ctx);
  if (!n?.checklist_aceito_em) throw new ErroDaAcao("Aceite o checklist antes de conectar.", 409);

  const estado = await evo(`/instance/connectionState/${inst(n)}`);
  if (estado.status >= 400 && estado.status !== 404) throw new ErroDaAcao(mensagemEvolution(estado), 502);
  const existe = estado.status !== 404;

  const { data: lido, error: erroLido } = await ctx.svc.from("whatsapp_numero_segredo")
    .select(COLUNAS_DO_SEGREDO).eq("numero_id", n.id).maybeSingle();
  if (erroLido) throw new Error(`segredo não lido: ${paraOLog(erroLido)}`);
  const antigo = (lido as SegredoGuardado | null) ?? null;
  // Sem instância ou sem segredo guardado, o QR novo passa pelo caminho completo.
  if (corpo.renovar_qr === true && existe && antigo) return await qrNovo(ctx, evo, n, estado);

  const segredo = segredoNovo();
  const hash = await sha256Hex(segredo);
  await trocarSegredo(ctx, n.id, antigo, hash);
  const urlDaEntrada = `${ctx.url.replace(/\/+$/, "")}/functions/v1/whatsapp-entrada`;

  // "recusou": a Evolution respondeu erro e ficou com o segredo de antes.
  // "incerto": a chamada caiu no meio. "aceitou": o webhook tem o segredo novo.
  let webhook: "recusou" | "incerto" | "aceitou" = "incerto";
  let qr = { base64: null as string | null, texto: null as string | null };
  let aberto = false;
  try {
    if (!existe) {
      const criada = await evo("/instance/create", {
        method: "POST",
        body: JSON.stringify(corpoDaCriacao(n.instance_name, urlDaEntrada, segredo)),
      }, 30_000);
      if (criada.status >= 400) {
        webhook = "recusou";
        throw new ErroDaAcao(mensagemEvolution(criada), 502);
      }
      webhook = "aceitou";
      const token = tokenDaCriacao(criada.corpo);
      if (token) await mexerNoSegredo(ctx, n.id, { token_instancia: token });
      const q = qrDaConexao(criada.corpo);
      qr = { base64: q.base64, texto: q.texto };
    } else {
      const w = await evo(`/webhook/set/${inst(n)}`, {
        method: "POST",
        body: JSON.stringify({ webhook: webhookDaInstancia(urlDaEntrada, segredo) }),
      });
      if (w.status >= 400) {
        webhook = "recusou";
        throw new ErroDaAcao(mensagemEvolution(w), 502);
      }
      // O webhook já está com o segredo novo: daqui em diante não se devolve nada.
      webhook = "aceitou";
      const s = await evo(`/settings/set/${inst(n)}`, {
        method: "POST",
        body: JSON.stringify(CONFIGURACOES_DA_INSTANCIA),
      });
      if (s.status >= 400) throw new ErroDaAcao(mensagemEvolution(s), 502);
      aberto = estadoDaConexao(estado.corpo) === "open";
    }
  } catch (e) {
    const agora = Date.now();
    if (webhook === "recusou" && antigo) {
      // O hash antigo volta a ser o atual, com o anterior que ele tinha.
      await mexerNoSegredo(ctx, n.id, {
        segredo_webhook_hash: antigo.segredo_webhook_hash,
        segredo_anterior_hash: antigo.segredo_anterior_hash,
        segredo_anterior_ate: antigo.segredo_anterior_ate,
      });
    } else if (webhook === "incerto" && antigo) {
      await mexerNoSegredo(ctx, n.id, {
        segredo_anterior_ate: new Date(agora + CONVIVENCIA_SE_INCERTO_MS).toISOString(),
      });
    }
    throw e;
  } finally {
    // A vez de conectar acaba aqui, dê certo ou não.
    await mexerNoSegredo(ctx, n.id, { conectando_ate: null });
  }

  if (!aberto && !qr.base64) {
    const c = await evo(`/instance/connect/${inst(n)}`);
    if (c.status >= 400) throw new ErroDaAcao(mensagemEvolution(c), 502);
    if (estadoDaConexao(c.corpo) === "open") aberto = true;
    else {
      const q = qrDaConexao(c.corpo);
      qr = { base64: q.base64, texto: q.texto };
    }
  }
  await registrar(ctx, n.id, "acao", "conectar", { criou_instancia: !existe });

  // Já aberto: grava o número conectado e devolve o status.
  if (aberto) return resposta(await conferirNaEvolution(ctx, n, { forcar: true }));
  await gravarStatus(ctx, n, "aguardando_qr", null);
  return { status: "aguardando_qr", qr_base64: qr.base64, qr_texto: qr.texto };
}

/** O código de 8 letras para conectar sem ler o QR (Aparelhos conectados,
 *  Conectar com número de telefone). */
async function acaoCodigoPareamento(ctx: Contexto, corpo: Obj) {
  const evo = precisaDaEvolution(ctx);
  const n = await lerNumero(ctx);
  if (!n?.checklist_aceito_em) throw new ErroDaAcao("Aceite o checklist antes de conectar.", 409);
  const digitos = chaveDoTelefone(corpo.telefone);
  if (!digitos || digitos.length < 10 || digitos.length > 15) {
    throw new ErroDaAcao("Informe o número do WhatsApp do buffet com DDD.", 400);
  }
  // Qualquer número vale (a troca de número é livre desde 01/10/2026).
  const r = await evo(`/instance/connect/${inst(n)}?number=${digitos}`);
  if (r.status === 404) throw new ErroDaAcao("Toque em conectar antes de pedir o código.", 409);
  if (r.status >= 400) throw new ErroDaAcao(mensagemEvolution(r), 502);
  if (estadoDaConexao(r.corpo) === "open") return resposta(await conferirNaEvolution(ctx, n, { forcar: true }));
  const { codigo } = qrDaConexao(r.corpo);
  if (!codigo) throw new ErroDaAcao("A Evolution API não devolveu o código. Tente de novo.", 502);
  await gravarStatus(ctx, n, "aguardando_qr", null);
  await registrar(ctx, n.id, "acao", "codigo_pareamento");
  return { codigo };
}

/** Sai da sessão do WhatsApp na Evolution. O logout recusa conexão já
 *  fechada: aí não é erro, já está desconectado. */
async function sairDaSessao(evo: Evo, n: Numero) {
  const r = await evo(`/instance/logout/${inst(n)}`, { method: "DELETE" });
  if (r.status >= 400 && r.status !== 404) {
    const e = await evo(`/instance/connectionState/${inst(n)}`);
    const fechada = e.status === 404 || (e.status < 400 && estadoDaConexao(e.corpo) === "close");
    if (!fechada) throw new ErroDaAcao(mensagemEvolution(r), 502);
  }
}

async function acaoDesconectar(ctx: Contexto) {
  const evo = precisaDaEvolution(ctx);
  const n = await lerNumero(ctx);
  if (!n) throw new ErroDaAcao("O WhatsApp do buffet ainda não foi conectado.", 404);
  await sairDaSessao(evo, n);
  const atualizado = await gravarStatus(ctx, n, "desconectado", "Desconectado pelo Regra+");
  await registrar(ctx, n.id, "acao", "desconectar");
  return resposta(atualizado);
}

/**
 * Trocar de número: sai da sessão do número atual (tolerando já
 * desconectado), deixa o status desconectado com o motivo "Troca de número" e
 * zera o checklist (decisão do dono, 01/10/2026: cada número novo passa pelo
 * checklist inteiro). A tela cai no checklist e só depois no conectar, para o
 * QR do outro celular (o conectar recusa sem o aceite). As conversas do número
 * atual ficam guardadas (são do telefone_do_buffet dele) e o número gravado
 * só muda quando o outro celular conectar. O registro trocar_numero é o que
 * diz, quando o outro celular conectar, que a troca veio do botão e já tem o
 * checklist novo (ver trocaPeloBotao).
 */
async function acaoTrocarNumero(ctx: Contexto) {
  const evo = precisaDaEvolution(ctx);
  const n = await lerNumero(ctx);
  if (!n) throw new ErroDaAcao("O WhatsApp do buffet ainda não foi conectado.", 404);
  await sairDaSessao(evo, n);
  const atualizado = await gravarStatus(ctx, n, "desconectado", MOTIVO_TROCA_DE_NUMERO, {
    checklist_aceito_em: null,
    checklist_aceito_por: null,
  });
  await registrar(ctx, n.id, "acao", "trocar_numero", {
    final_anterior: finalDoTelefone(n.telefone),
    checklist_zerado: true,
  });
  return resposta(atualizado);
}

/** A Evolution diz que a conexão do número está aberta agora? Qualquer erro
 *  conta como não. */
async function conexaoAberta(evo: Evo, n: Numero): Promise<boolean> {
  try {
    const e = await evo(`/instance/connectionState/${inst(n)}`);
    return e.status < 400 && estadoDaConexao(e.corpo) === "open";
  } catch {
    return false;
  }
}

/** Os ids de conversa que a tela mandou: só uuid, sem repetir, até 30. */
function idsDasConversas(v: unknown): string[] {
  const lista = Array.isArray(v) ? v : [];
  const ids = lista.filter((x): x is string => typeof x === "string" && UUID.test(x)).map((x) => x.toLowerCase());
  return [...new Set(ids)].slice(0, FOTOS_POR_CHAMADA);
}

/**
 * A foto das conversas que a tela mostrou sem foto válida. Só as conversas do
 * buffet de quem chamou (o empresa_id vem do acesso, nunca do corpo), só com o
 * número conectado, uma busca de cada vez com 250 ms de intervalo e a mesma
 * regra da whatsapp-entrada (sem foto válida e sem busca nas últimas 24 h).
 * Com `nao_abriu`, a tela avisa que a foto guardada não carregou no navegador
 * (a URL morreu antes do vencimento): a busca vale mesmo com a foto no prazo,
 * no máximo uma vez por hora por conversa (ver _shared/foto-do-contato.ts).
 * Devolve quantas ganharam foto, quantas não têm (privacidade) e o resto.
 *   Com a conexão caída a Evolution responde 200 e "sem foto" para todas (o
 * socket fechado vira profilePictureUrl nulo): buscar aí gravaria "sem foto"
 * por 24 horas em até 30 conversas. Por isso nada é buscado com o número
 * religando (o motivo "Reconectando") e, antes da primeira busca, a Evolution
 * confirma que a conexão está aberta (o banco pode dizer conectado com ela
 * fechada, se o aviso da queda se perdeu). Sem isso, todas ficam puladas, sem
 * gravar nada.
 */
async function acaoFotos(ctx: Contexto, corpo: Obj) {
  const inicio = Date.now();
  const ids = idsDasConversas(corpo.conversas);
  const opcoes = { naoAbriu: corpo.nao_abriu === true };
  const conta = { atualizadas: 0, sem_foto: 0, falharam: 0, puladas: 0 };
  if (!ids.length) return conta;
  const n = await lerNumero(ctx);
  if (!n || n.status !== "conectado" || n.status_motivo === MOTIVO_RECONECTANDO || !ctx.evo) {
    return { ...conta, puladas: ids.length };
  }

  const { data, error } = await ctx.svc.from("whatsapp_conversa").select(COLUNAS_DA_FOTO)
    .eq("empresa_id", ctx.empresaId).in("id", ids);
  if (error) throw new Error(`conversas não lidas: ${paraOLog(error)}`);
  const agora = new Date();
  const precisam = ((data ?? []) as ConversaDaFoto[]).filter((c) => precisaBuscarFoto(c, agora, opcoes));
  conta.puladas += ids.length - precisam.length;
  if (!precisam.length) return conta;
  if (!(await conexaoAberta(ctx.evo, n))) return { ...conta, puladas: ids.length };

  let buscou = false;
  for (const c of precisam) {
    if (Date.now() - inicio > ORCAMENTO_DAS_FOTOS_MS) {
      conta.puladas++;
      continue;
    }
    if (buscou) await new Promise((ok) => setTimeout(ok, INTERVALO_DAS_FOTOS_MS));
    buscou = true;
    const r = await buscarFotoDaConversa(ctx.svc, ctx.evo, n.instance_name, c, new Date(), opcoes);
    if (r === "atualizada") conta.atualizadas++;
    else if (r === "sem_foto") conta.sem_foto++;
    else if (r === "falhou") conta.falharam++;
    else conta.puladas++;
  }
  return conta;
}

/** Apaga os arquivos do buffet no bucket (pastas <empresa>/<conversa>/). */
async function apagarArquivos(ctx: Contexto): Promise<number> {
  const bucket = ctx.svc.storage.from("whatsapp-midia");
  let apagados = 0;
  // Cada volta apaga até 100 conversas; o teto evita laço sem fim se o
  // Storage devolver sempre a mesma coisa.
  for (let volta = 0; volta < 100; volta++) {
    const { data: pastas, error } = await bucket.list(ctx.empresaId, { limit: 100 });
    if (error) throw new Error(`arquivos não listados: ${paraOLog(error)}`);
    const caminhos: string[] = [];
    for (const p of pastas ?? []) {
      // Na listagem do Storage, pasta vem com id nulo.
      if (p.id) {
        caminhos.push(`${ctx.empresaId}/${p.name}`);
        continue;
      }
      const { data: arquivos, error: erroPasta } = await bucket.list(`${ctx.empresaId}/${p.name}`, { limit: 1000 });
      if (erroPasta) throw new Error(`arquivos não listados: ${paraOLog(erroPasta)}`);
      for (const a of arquivos ?? []) if (a.id) caminhos.push(`${ctx.empresaId}/${p.name}/${a.name}`);
    }
    if (!caminhos.length) break;
    const { error: erroRemove } = await bucket.remove(caminhos);
    if (erroRemove) throw new Error(`arquivos não apagados: ${paraOLog(erroRemove)}`);
    apagados += caminhos.length;
  }
  return apagados;
}

/**
 * Apagar a conexão (só o dono): apaga a instância na Evolution, os arquivos
 * no Storage e a linha do número. As conversas e mensagens do buffet vão
 * junto, em cascata (o diálogo da tela avisa). O registro fica.
 */
async function acaoApagar(ctx: Contexto) {
  const evo = precisaDaEvolution(ctx);
  const n = await lerNumero(ctx);
  if (!n) return resposta(null);
  const r = await evo(`/instance/delete/${inst(n)}`, { method: "DELETE" });
  if (r.status >= 400 && r.status !== 404) throw new ErroDaAcao(mensagemEvolution(r), 502);

  let arquivos = 0;
  try {
    arquivos = await apagarArquivos(ctx);
  } catch (e) {
    // Arquivo que sobrar fica na pasta do buffet, invisível sem a conversa.
    await registrar(ctx, n.id, "erro", "apagar", { erro: paraOLog(e) });
  }
  const { error } = await ctx.svc.from("whatsapp_numero").delete().eq("id", n.id);
  if (error) throw new Error(`número não apagado: ${paraOLog(error)}`);
  // Só o final do número, como na troca: o registro fica depois da conexão
  // apagada e o número que saiu do buffet não precisa ficar inteiro nele.
  await registrar(ctx, n.id, "acao", "apagar", { instance_name: n.instance_name, final: finalDoTelefone(n.telefone), arquivos });
  return resposta(null);
}

// ── O vigia (agendador) ───────────────────────────────────────────────────

/**
 * Para cada número que já passou do checklist: pergunta a conexão e grava. Se
 * caiu estando conectado, pede uma reconexão (a Evolution religa sozinha na
 * maioria das quedas, mas a 2.4 deixou de religar a queda por tempo) e
 * registra. O aviso por e-mail ao dono fica para depois.
 */
async function acaoVigiar(svc: SupabaseClient, evo: Evo, url: string) {
  const { data, error } = await svc.from("whatsapp_numero").select(COLUNAS_DO_NUMERO).neq("status", "nao_conectado");
  if (error) throw new Error(`números não lidos: ${paraOLog(error)}`);
  const conta = { verificados: 0, mudaram: 0, reconectados: 0, falharam: 0 };
  for (const n of (data ?? []) as Numero[]) {
    const ctx: Contexto = { svc, evo, empresaId: n.empresa_id, usuarioId: null, url };
    try {
      const depois = await conferirNaEvolution(ctx, n);
      conta.verificados++;
      if (depois.status !== n.status) conta.mudaram++;
      if (depois.status === "desconectado" && n.status === "conectado") {
        const c = await evo(`/instance/connect/${inst(n)}`);
        conta.reconectados++;
        await registrar(ctx, n.id, "acao", "vigia", {
          reconectar: c.status < 400 ? (estadoDaConexao(c.corpo) ?? "pedido") : mensagemEvolution(c),
        });
      }
    } catch (e) {
      conta.falharam++;
      await registrar(ctx, n.id, "erro", "vigia", { erro: paraOLog(e) });
    }
  }
  return { ok: true, ...conta };
}

// ── Handler ───────────────────────────────────────────────────────────────

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ erro: "Use POST" }, 405);

  let ctx: Contexto | null = null;
  let acao = "";
  try {
    const url = Deno.env.get("SUPABASE_URL")!;
    const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const svc = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

    const baseEvo = Deno.env.get("EVOLUTION_API_URL");
    const chaveEvo = Deno.env.get("EVOLUTION_API_KEY");
    const evo = baseEvo && chaveEvo ? clienteEvolution(baseEvo, chaveEvo) : null;

    // ── O agendador: só o vigia, só com o segredo ─────────────────────────
    const segredoDaFila = req.headers.get("x-fila-secret");
    const corpo = obj(await req.json().catch(() => ({})));
    acao = String(corpo.acao ?? "");
    if (segredoDaFila !== null) {
      const esperado = Deno.env.get("WHATSAPP_FILA_SECRET") ?? "";
      if (!esperado) return json({ erro: "WHATSAPP_FILA_SECRET não configurado" }, 503);
      if (!segredoConfere(segredoDaFila, esperado)) return json({ erro: "Não autorizado" }, 401);
      if (acao !== "vigiar") return json({ erro: "O agendador só chama o vigia" }, 400);
      if (!evo) return json({ erro: "A Evolution API não está configurada no servidor." }, 503);
      const r = await acaoVigiar(svc, evo, url);
      console.log(`whatsapp-instancia: vigia, ${r.verificados} verificados, ${r.mudaram} mudaram, ${r.reconectados} reconectados, ${r.falharam} falharam`);
      return json(r);
    }

    // ── A tela: o JWT de quem chamou ──────────────────────────────────────
    const bearer = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
    if (!bearer) return json({ erro: "Não autenticado" }, 401);
    const { data: quem } = await svc.auth.getUser(bearer);
    const usuarioId = quem?.user?.id ?? null;
    if (!usuarioId) return json({ erro: "Não autenticado" }, 401);

    const exige = EXIGE[acao];
    if (!exige) {
      return json({ erro: `Ação inválida (${Object.keys(EXIGE).join(", ")})` }, 400);
    }

    // O nível e o buffet vêm do banco, lidos COMO a pessoa (a mesma função das
    // policies): nunca do corpo.
    const comoAPessoa = createClient(url, anon, {
      global: { headers: { Authorization: `Bearer ${bearer}` } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: acesso, error: erroAcesso } = await comoAPessoa.rpc("whatsapp_meu_acesso");
    if (erroAcesso) {
      console.error("whatsapp-instancia: acesso não lido:", paraOLog(erroAcesso));
      return json({ erro: "Não foi possível conferir o seu acesso às conversas." }, 500);
    }
    const a = obj(acesso);
    const nivel = (String(a.nivel ?? "nao_ve") in ORDEM_DO_NIVEL ? String(a.nivel ?? "nao_ve") : "nao_ve") as Nivel;
    const empresaId = typeof a.empresa_id === "string" ? a.empresa_id : null;
    if (nivel === "nao_ve" || !empresaId) return json({ erro: "Sem acesso às conversas deste buffet." }, 403);
    if (exige === "dono" ? a.eh_dono !== true : ORDEM_DO_NIVEL[nivel] < ORDEM_DO_NIVEL[exige]) {
      return json({
        erro: exige === "dono"
          ? "Só o dono do buffet pode apagar a conexão."
          : "Só quem administra as conversas do buffet pode fazer isso.",
      }, 403);
    }

    ctx = { svc, evo, empresaId, usuarioId, url };
    switch (acao) {
      case "status":
        return json(await acaoStatus(ctx));
      case "aceitar_checklist":
        return json(await acaoAceitarChecklist(ctx));
      case "conectar":
        return json(await acaoConectar(ctx, corpo));
      case "codigo_pareamento":
        return json(await acaoCodigoPareamento(ctx, corpo));
      case "desconectar":
        return json(await acaoDesconectar(ctx));
      case "trocar_numero":
        return json(await acaoTrocarNumero(ctx));
      case "fotos":
        return json(await acaoFotos(ctx, corpo));
      case "apagar":
        return json(await acaoApagar(ctx));
    }
    return json({ erro: "Ação inválida" }, 400);
  } catch (e) {
    // Nunca logar a chave da Evolution nem o segredo: aqui só passa a mensagem.
    const mensagem = paraOLog(e);
    // Pedido fora de ordem (checklist, número errado) não é erro do sistema:
    // o log e o registro guardam só o que falhou no servidor ou na Evolution.
    if (!(e instanceof ErroDaAcao) || e.status >= 500) {
      console.error(`whatsapp-instancia (${acao || "sem ação"}):`, mensagem);
      if (ctx) {
        const n = await lerNumero(ctx).catch(() => null);
        await registrar(ctx, n?.id ?? null, "erro", acao || "sem_acao", { erro: mensagem });
      }
    }
    if (e instanceof ErroDaAcao) return json({ erro: e.message }, e.status);
    return json({ erro: "Erro interno ao falar com o WhatsApp do buffet." }, 500);
  }
});
