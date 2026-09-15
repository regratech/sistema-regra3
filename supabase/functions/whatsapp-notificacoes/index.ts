// Edge Function: whatsapp-notificacoes
//
// Digest proativo do agente WhatsApp (fase 1): o n8n chama esta função num
// cron diário (07h30 America/Sao_Paulo), recebe a lista de envios prontos e só
// despacha cada um pela Evolution API. Nenhuma lógica de negócio fica no n8n —
// o cérebro é esta função, versionada no git.
//
// Auth idêntica ao agente-whatsapp: o gateway do Supabase exige o
// `Authorization: Bearer <ANON_KEY>` e a função confere o header
// `x-agente-secret` contra AGENTE_WHATSAPP_SECRET em tempo constante. O canal
// é servidor→servidor; não existe JWT de usuário aqui.
//
// ISOLAMENTO: o client é service_role (bypassa RLS). Por decisão de 17/08/2026
// (registrada em docs/AGENTE-WHATSAPP.md), TODA query de negócio nasce no
// helper `escopoEmpresa`, que amarra `.eq('empresa_id', ...)` — o digest de
// cada empresa só enxerga os dados dela, e o escopo mora em código versionado,
// nunca no n8n.
//
// Contrato:
//   POST { instancia: string, tipo: 'diario' }
//   → { envios: [{ telefone, mensagem }] }   (uma mensagem por empresa,
//                                             replicada para cada vínculo
//                                             ativo que recebe notificações)
//
// Segredos (Supabase → Project Settings → Edge Functions → Secrets):
//   AGENTE_WHATSAPP_SECRET  obrigatório — o mesmo usado pelo agente-whatsapp
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient, type SupabaseClient } from "jsr:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-agente-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });
}

// Janela do bloco financeiro: contas em aberto vencendo de hoje até +3 dias.
const JANELA_CONTAS_DIAS = 3;
// Fallback quando o jsonb `notificacoes` não trouxer `dias_lead_parado`.
const DIAS_LEAD_PARADO_PADRAO = 3;
// A partir daqui a lista de leads vira "e mais N" — WhatsApp não é relatório.
const MAX_NOMES_LISTADOS = 5;

// ── Auth ──────────────────────────────────────────────────────────────────

/** Comparação em tempo constante: o tempo de resposta não pode contar quantos
 *  bytes do segredo bateram (timing attack). O tamanho não é secreto. */
function segredoConfere(recebido: string, esperado: string): boolean {
  const enc = new TextEncoder();
  const a = enc.encode(recebido);
  const b = enc.encode(esperado);
  if (a.length !== b.length) return false;
  let diferenca = 0;
  for (let i = 0; i < a.length; i++) diferenca |= a[i] ^ b[i];
  return diferenca === 0;
}

// ── Datas em America/Sao_Paulo ────────────────────────────────────────────

/** 'AAAA-MM-DD' do dia em America/Sao_Paulo, deslocado de N dias. Intl resolve
 *  o fuso de verdade — nada de offset fixo -03:00 na mão: se o horário de
 *  verão voltar um dia, o cálculo continua certo sem mexer aqui. */
function dataSaoPaulo(maisDias = 0): string {
  const instante = new Date(Date.now() + maisDias * 24 * 3600_000);
  // en-CA formata como AAAA-MM-DD, o mesmo formato das colunas `date`.
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(instante);
}

/** 'AAAA-MM-DD' → 'DD/MM/AAAA' (datas em pt-BR na mensagem). */
const dataBR = (iso: string) => iso.split("-").reverse().join("/");

/** R$ 1.234,56 — formatação manual para não depender do ICU do runtime. */
function moedaBR(valor: number): string {
  const [inteiro, centavos] = valor.toFixed(2).split(".");
  return `R$ ${inteiro.replace(/\B(?=(\d{3})+(?!\d))/g, ".")},${centavos}`;
}

const plural = (n: number, um: string, muitos: string) => (n === 1 ? um : muitos);

// ── Escopo por empresa (o guarda-corpo do service_role) ───────────────────

/** Toda query de negócio nasce aqui. O service_role bypassa RLS, então o
 *  escopo por empresa É o isolamento — nenhum select sem `.eq('empresa_id')`. */
function escopoEmpresa(svc: SupabaseClient, empresaId: string) {
  return (tabela: string, colunas: string) =>
    svc.from(tabela).select(colunas).eq("empresa_id", empresaId);
}

type QueryEmpresa = ReturnType<typeof escopoEmpresa>;

// ── Seções do digest (null = sem conteúdo, seção não entra) ───────────────

/** 📅 Eventos de hoje e de amanhã, com tipo e pax. Cancelado não é agenda. */
async function secaoAgenda(q: QueryEmpresa, hoje: string, amanha: string): Promise<string | null> {
  const { data, error } = await q("fato_evento", "data, pax_previsto, status, tipo_evento:dim_tipo_evento(nome)")
    .in("data", [hoje, amanha])
    .neq("status", "cancelado")
    .order("data");
  if (error) throw new Error(`fato_evento: ${error.message}`);

  const eventos = (data ?? []) as Array<{
    data: string;
    pax_previsto: number | null;
    tipo_evento: { nome: string } | null;
  }>;
  if (eventos.length === 0) return null;

  const detalhe = (lista: typeof eventos) =>
    lista.map((e) => `${e.tipo_evento?.nome ?? "Evento"} · ${e.pax_previsto ?? "?"} pax`).join("; ");

  const deHoje = eventos.filter((e) => e.data === hoje);
  const deAmanha = eventos.filter((e) => e.data === amanha);

  const parteHoje =
    `hoje ${deHoje.length} ${plural(deHoje.length, "evento", "eventos")}` +
    (deHoje.length ? ` (${detalhe(deHoje)})` : "");
  const parteAmanha = `amanhã ${deAmanha.length}` + (deAmanha.length ? ` (${detalhe(deAmanha)})` : "");

  return `📅 Agenda: ${parteHoje}, ${parteAmanha}.`;
}

/** 💰 Lançamentos em aberto vencendo de hoje até +3 dias, total a pagar e a
 *  receber. Status 'atrasado' fica de fora de propósito: o digest olha para a
 *  frente; cobrança de atraso é outra conversa. */
async function secaoContas(q: QueryEmpresa, hoje: string, limite: string): Promise<string | null> {
  const { data, error } = await q("fato_lancamento_financeiro", "tipo, valor")
    .eq("status", "aberto")
    .gte("vencimento", hoje)
    .lte("vencimento", limite);
  if (error) throw new Error(`fato_lancamento_financeiro: ${error.message}`);

  const contas = (data ?? []) as Array<{ tipo: "pagar" | "receber"; valor: number | null }>;
  if (contas.length === 0) return null;

  const total = (tipo: "pagar" | "receber") =>
    contas.filter((c) => c.tipo === tipo).reduce((soma, c) => soma + Number(c.valor ?? 0), 0);
  const nPagar = contas.filter((c) => c.tipo === "pagar").length;
  const nReceber = contas.length - nPagar;

  const partes: string[] = [];
  if (nPagar) partes.push(`a pagar ${moedaBR(total("pagar"))} (${nPagar})`);
  if (nReceber) partes.push(`a receber ${moedaBR(total("receber"))} (${nReceber})`);

  return `💰 Contas em aberto até ${dataBR(limite)}: ${partes.join(", ")}.`;
}

/** ⚠️ Leads em etapa ativa (nem fechado nem perdido) parados há mais de N dias
 *  na mesma etapa — `etapa_alterada_em` é mantido pelo trigger crm_lead_touch. */
async function secaoLeadsParados(q: QueryEmpresa, dias: number): Promise<string | null> {
  const corte = new Date(Date.now() - dias * 24 * 3600_000).toISOString();
  const { data, error } = await q("fato_lead", "titulo, cliente:dim_cliente(nome)")
    .not("etapa_funil", "in", "(fechado,perdido)")
    .lt("etapa_alterada_em", corte)
    .order("etapa_alterada_em", { ascending: true });
  if (error) throw new Error(`fato_lead: ${error.message}`);

  const leads = (data ?? []) as Array<{ titulo: string | null; cliente: { nome: string } | null }>;
  if (leads.length === 0) return null;

  const nomes = leads.map((l) => l.cliente?.nome ?? l.titulo ?? "(sem nome)");
  const lista =
    nomes.slice(0, MAX_NOMES_LISTADOS).join(", ") +
    (nomes.length > MAX_NOMES_LISTADOS ? ` e mais ${nomes.length - MAX_NOMES_LISTADOS}` : "");

  return `⚠️ ${leads.length} ${plural(leads.length, "lead", "leads")} sem movimento há mais de ${dias} dias: ${lista}.`;
}

// ── Handler ───────────────────────────────────────────────────────────────

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ erro: "Método não suportado" }, 405);

  try {
    const segredo = Deno.env.get("AGENTE_WHATSAPP_SECRET");
    if (!segredo) {
      return json({ erro: "AGENTE_WHATSAPP_SECRET não configurado nos secrets da função." }, 503);
    }
    if (!segredoConfere(req.headers.get("x-agente-secret") ?? "", segredo)) {
      return json({ erro: "Não autorizado" }, 401);
    }

    const body = await req.json().catch(() => ({}));
    const instanciaNome = String(body.instancia ?? "").trim();
    const tipo = String(body.tipo ?? "").trim();
    if (!instanciaNome) return json({ erro: "instância obrigatória" }, 400);
    // Só existe o digest diário por enquanto; 'semanal' etc. ficam para a fase 2.
    if (tipo !== "diario") return json({ erro: "tipo inválido (esperado: 'diario')" }, 400);

    const svc = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
      { auth: { persistSession: false, autoRefreshToken: false } },
    );

    // ── Instância ─────────────────────────────────────────────────────────
    // Instância desconhecida ou agente desligado não é erro de cron: só não
    // há nada a enviar hoje.
    const { data: inst, error: erroInst } = await svc
      .from("whatsapp_instancia")
      .select("id, agente_ativo, nome_agente, notificacoes")
      .eq("instance_name", instanciaNome)
      .maybeSingle();
    if (erroInst) throw new Error(`whatsapp_instancia: ${erroInst.message}`);
    if (!inst || !inst.agente_ativo) return json({ envios: [] });

    // ── Vínculos que recebem, agrupados por empresa ───────────────────────
    // Cada vínculo tem empresa_id próprio: o digest é POR EMPRESA e a mesma
    // mensagem vai para todos os telefones vinculados dela.
    const { data: vinculos, error: erroVinc } = await svc
      .from("whatsapp_vinculo")
      .select("empresa_id, telefone")
      .eq("ativo", true)
      .eq("recebe_notificacoes", true);
    if (erroVinc) throw new Error(`whatsapp_vinculo: ${erroVinc.message}`);

    const porEmpresa = new Map<string, string[]>();
    for (const v of (vinculos ?? []) as Array<{ empresa_id: string; telefone: string }>) {
      porEmpresa.set(v.empresa_id, [...(porEmpresa.get(v.empresa_id) ?? []), v.telefone]);
    }
    if (porEmpresa.size === 0) return json({ envios: [] });

    // ── Config das seções (jsonb `notificacoes` da instância) ─────────────
    const cfg = (inst.notificacoes ?? {}) as Record<string, unknown>;
    // Chave ausente conta como ligada — é o default do jsonb na migration.
    const ligada = (chave: string) => cfg[chave] !== false;
    const diasParado =
      Math.max(1, Math.trunc(Number(cfg.dias_lead_parado))) || DIAS_LEAD_PARADO_PADRAO;

    const hoje = dataSaoPaulo(0);
    const amanha = dataSaoPaulo(1);
    const limiteContas = dataSaoPaulo(JANELA_CONTAS_DIAS);

    // ── Digest por empresa ────────────────────────────────────────────────
    const envios: Array<{ telefone: string; mensagem: string }> = [];

    for (const [empresaId, telefones] of porEmpresa) {
      const q = escopoEmpresa(svc, empresaId);

      const [agenda, contas, parados] = await Promise.all([
        ligada("agenda_diaria") ? secaoAgenda(q, hoje, amanha) : Promise.resolve(null),
        ligada("contas_a_vencer") ? secaoContas(q, hoje, limiteContas) : Promise.resolve(null),
        ligada("leads_parados") ? secaoLeadsParados(q, diasParado) : Promise.resolve(null),
      ]);

      const secoes = [agenda, contas, parados].filter((s): s is string => Boolean(s));
      if (secoes.length === 0) continue; // nada relevante → não incomoda ninguém

      const mensagem = `☀️ Bom dia! ${inst.nome_agente} · resumo de ${dataBR(hoje)}\n\n${secoes.join("\n\n")}`;
      for (const telefone of telefones) envios.push({ telefone, mensagem });
    }

    return json({ envios });
  } catch (e) {
    console.error("whatsapp-notificacoes", e);
    return json({ erro: String((e as Error)?.message ?? e) }, 500);
  }
});
