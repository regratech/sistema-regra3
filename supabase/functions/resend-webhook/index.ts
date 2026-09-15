// Edge Function: resend-webhook
//
// O RESEND CONTA O QUE ACONTECEU DEPOIS DO ENVIO. Pedido do dono em 15/09/2026:
// evitar ao máximo e-mail que volta. O sistema confere o endereço antes de
// mandar, mas só o provedor sabe se a caixa existe de verdade; quando ele conta
// que voltou, o endereço entra na lista de bloqueio e nunca mais recebe, até um
// admin liberar (Configurações, E-mails).
//
// PUBLICAR COM verify_jwt = false (está no supabase/config.toml). O Resend não
// manda JWT: a porta é a ASSINATURA do webhook, conferida com o segredo
// RESEND_WEBHOOK_SECRET ("whsec_..." do painel do Resend) antes de ler qualquer
// coisa do corpo.
//
// A ASSINATURA (resend.com/docs/webhooks/verify-webhooks-requests, que usa o
// esquema do Svix): cabeçalhos svix-id, svix-timestamp e svix-signature;
// conteúdo assinado `${svix-id}.${svix-timestamp}.${corpo CRU}`, HMAC-SHA256 em
// base64, chave = o base64 depois de "whsec_"; várias assinaturas "v1,<base64>"
// no cabeçalho, basta uma casar; horário com tolerância de 5 minutos. É o mesmo
// esquema do gancho do Auth (Standard Webhooks), por isso a conferência é a
// mesma `assinaturaDoGanchoConfere`. Os nomes webhook-* também são aceitos.
//
// OS EVENTOS (resend.com/docs/webhooks/event-types):
//   email.bounced com bounce.type "Permanent" .... lista de bloqueio (devolucao)
//                                                  e o envio vira "devolvido"
//   email.bounced de outro tipo (Temporary, Transient, Undetermined): só fica
//                                                  registrado, NÃO bloqueia. A
//                                                  caixa cheia de hoje recebe amanhã
//   email.complained ............................. lista (reclamacao) e "devolvido"
//   email.suppressed ............................. lista (supressao) e "devolvido":
//                                                  o Resend nem tentou, porque o
//                                                  endereço já está na supressão dele
//   email.delivered .............................. grava entregue_em
//   email.failed, email.delivery_delayed ......... só registrados
//   o resto (aberto, clicado, domínio, contato) .. 200 e nada
// Só "Permanent" é definitivo: as páginas do Resend não escrevem o tipo
// temporário do mesmo jeito (Temporary numa, Transient na outra).
//
// ENTREGA "PELO MENOS UMA VEZ": o mesmo evento pode chegar de novo. A RPC
// `email_registrar_evento_provedor` (migração 20260915100000) deduplica pelo
// svix-id e faz tudo numa transação só. Se o evento chegar ANTES da linha de
// `email_envios` existir (o gancho grava a auditoria depois de responder ao
// Auth), o evento fica guardado e o gatilho da tabela aplica quando a linha
// aparecer: por isso esta função não precisa pedir ao Resend para tentar de novo.
//
// RESPOSTA: 200 rápido. Erro do banco devolve 500, e o Resend tenta de novo (5 s,
// 5 min, 30 min, 2 h...). Assinatura errada devolve 401.
//
// O QUE NUNCA VAI PARA O LOG: endereço, assunto, remetente e o texto da
// devolução. Só o tipo do evento e o resultado.
//
// Segredos:
//   RESEND_WEBHOOK_SECRET  obrigatório: o "Signing secret" do webhook no painel do
//                          Resend; vários separados por "|" durante a troca
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { assinaturaDoGanchoConfere, lerCorpoLimitado } from "../_shared/email.ts";

const responder = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), { status, headers: { "Content-Type": "application/json" } });

const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : {};
const texto = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

/** Os eventos que a função leva ao banco. Os outros respondem 200 e acabam aqui. */
const EVENTOS_TRATADOS = [
  "email.bounced", "email.complained", "email.suppressed", "email.delivered",
  "email.failed", "email.delivery_delayed",
];

/** Um evento do Resend fica bem abaixo disto; o teto é só contra abuso. */
const LIMITE_DO_CORPO_BYTES = 128_000;

/** Horário ISO válido, ou nulo (a RPC usa o horário do banco). */
const horario = (v: unknown): string | null => {
  const s = texto(v);
  return s && !Number.isNaN(Date.parse(s)) ? new Date(s).toISOString() : null;
};

Deno.serve(async (req) => {
  try {
    return await atender(req);
  } catch (e) {
    const err = e as Error;
    console.error("resend-webhook: erro inesperado:", `${err?.name ?? "Erro"}`);
    return responder({ ok: false }, 500);
  }
});

async function atender(req: Request): Promise<Response> {
  if (req.method !== "POST") return responder({ ok: false, erro: "Método não suportado" }, 405);

  // 1. A porta. Sem segredo ninguém passa.
  const segredo = (Deno.env.get("RESEND_WEBHOOK_SECRET") ?? "").trim();
  if (!segredo) {
    console.error("resend-webhook: RESEND_WEBHOOK_SECRET não configurado");
    return responder({ ok: false }, 500);
  }
  // O corpo como TEXTO, antes de qualquer JSON: a assinatura é sobre os bytes.
  const corpoCru = await lerCorpoLimitado(req, LIMITE_DO_CORPO_BYTES);
  if (corpoCru === null) return responder({ ok: false, erro: "Corpo grande demais" }, 413);
  const cabecalho = (nome: string) => req.headers.get(`svix-${nome}`) ?? req.headers.get(`webhook-${nome}`);
  const idDoEvento = cabecalho("id");
  const confere = await assinaturaDoGanchoConfere(
    segredo,
    { id: idDoEvento, timestamp: cabecalho("timestamp"), assinatura: cabecalho("signature") },
    corpoCru,
    Math.floor(Date.now() / 1000),
  );
  if (!confere || !idDoEvento) {
    console.error("resend-webhook: assinatura recusada");
    return responder({ ok: false, erro: "Assinatura inválida" }, 401);
  }

  let evento: Record<string, unknown>;
  try {
    evento = obj(JSON.parse(corpoCru));
  } catch {
    return responder({ ok: false, erro: "Corpo inválido" }, 400);
  }
  const tipo = texto(evento.type);
  if (!EVENTOS_TRATADOS.includes(tipo)) return responder({ ok: true, ignorado: true });

  const dados = obj(evento.data);
  // `to` é lista na documentação; aceita texto solto por garantia.
  const destinos = (Array.isArray(dados.to) ? dados.to : [dados.to])
    .map((d) => texto(d).toLowerCase())
    .filter((d) => d.includes("@"));
  const devolucao = obj(dados.bounce);
  const suprimido = obj(dados.suppressed);
  const detalhe = tipo === "email.bounced"
    ? [texto(devolucao.type), texto(devolucao.subType)].filter(Boolean).join("/")
      + (texto(devolucao.message) ? `: ${texto(devolucao.message)}` : "")
    : tipo === "email.suppressed"
      ? texto(suprimido.message) || texto(suprimido.type)
      : "";

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await admin.schema("calendario").rpc("email_registrar_evento_provedor", {
    p_evento_id: idDoEvento,
    p_tipo: tipo,
    p_provedor_id: texto(dados.email_id) || null,
    p_para: destinos,
    p_ocorrido_em: horario(evento.created_at) ?? horario(dados.created_at),
    p_devolucao_tipo: texto(devolucao.type) || null,
    p_detalhe: detalhe.slice(0, 500) || null,
  });
  if (error) {
    // Só a mensagem do banco, que não cita o endereço. O Resend tenta de novo.
    console.error(`resend-webhook: ${tipo} não registrado:`, error.message);
    return responder({ ok: false }, 500);
  }
  const r = obj(data);
  console.log(
    `resend-webhook: ${tipo} ${r.registrado === true ? "registrado" : `não registrado (${texto(r.motivo)})`}`
      + (typeof r.bloqueados === "number" ? `, bloqueados ${r.bloqueados}` : "")
      + (typeof r.envios_marcados === "number" ? `, envios ${r.envios_marcados}` : ""),
  );
  return responder({ ok: true });
}
