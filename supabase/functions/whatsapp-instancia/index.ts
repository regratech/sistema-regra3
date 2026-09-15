// Edge Function: whatsapp-instancia
//
// Gestão da instância WhatsApp (Evolution API v2) pelo painel /admin: status,
// conexão via QR code, desconexão, reinício e configuração do webhook que
// entrega as mensagens ao n8n. Só o admin da plataforma chama — o papel é
// conferido via `has_role` no schema calendario, com o JWT de quem chamou.
//
// Dois clients, de propósito:
//   - ANON + JWT do chamador → identifica o usuário e confere o papel admin;
//   - service_role           → grava status/telefone em public.whatsapp_instancia
//                              (o RLS da tabela serve ao painel; aqui é máquina).
//
// Segredos (Supabase → Project Settings → Edge Functions → Secrets):
//   EVOLUTION_API_URL   ex.: https://evolution.seudominio.com (sem barra final)
//   EVOLUTION_API_KEY   apikey global da Evolution — NUNCA aparece em log
//   EVOLUTION_INSTANCE  nome da instância padrão (default "regra3")
//   N8N_WEBHOOK_URL     URL do webhook do n8n (ação configurar_webhook)
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });
}

// ── Cliente da Evolution API (v2) ─────────────────────────────────────────

type RespostaEvo = { status: number; corpo: any };

/** Client mínimo da Evolution. A apikey vai só no header — nunca em log nem
 *  em mensagem devolvida ao front. */
function clienteEvolution(base: string, chave: string) {
  const raiz = base.replace(/\/+$/, "");
  return async function evo(caminho: string, init: RequestInit = {}): Promise<RespostaEvo> {
    const resp = await fetch(`${raiz}${caminho}`, {
      ...init,
      headers: { apikey: chave, "Content-Type": "application/json", ...(init.headers ?? {}) },
      // Criar instância / gerar QR pode demorar; mais que isso é problema na VPS.
      signal: AbortSignal.timeout(20_000),
    });
    const texto = await resp.text();
    let corpo: any = {};
    try {
      corpo = texto ? JSON.parse(texto) : {};
    } catch {
      corpo = { message: texto };
    }
    return { status: resp.status, corpo };
  };
}

type Evo = ReturnType<typeof clienteEvolution>;

/** Mensagem legível a partir do corpo de erro da Evolution (o formato varia
 *  entre versões: { message }, { error }, { response: { message: [...] } }). */
function mensagemEvolution(r: RespostaEvo): string {
  const c = r.corpo ?? {};
  const m = c.response?.message ?? c.message ?? c.error;
  const texto = Array.isArray(m) ? m.map(String).join("; ") : m ? String(m) : "";
  return `Evolution API respondeu ${r.status}${texto ? `: ${texto}` : ""}`;
}

/** 'open' → conectada, 'connecting' → conectando, resto → desconectada. */
function mapearStatus(state: unknown): "conectada" | "conectando" | "desconectada" {
  if (state === "open") return "conectada";
  if (state === "connecting") return "conectando";
  return "desconectada";
}

/** Número conectado a partir do fetchInstances: acha a instância pelo nome e
 *  pega o ownerJid (v2: campo no topo; versões antigas: dentro de `instance`). */
function extrairTelefone(corpo: unknown, nome: string): string | null {
  const lista = Array.isArray(corpo) ? corpo : [];
  for (const item of lista) {
    const plano = (item ?? {}) as Record<string, any>;
    const aninhado = (plano.instance ?? {}) as Record<string, any>;
    const nomeItem = plano.name ?? plano.instanceName ?? aninhado.instanceName;
    if (nomeItem !== nome) continue;
    const jid = plano.ownerJid ?? aninhado.ownerJid ?? aninhado.owner;
    if (jid) return String(jid).split("@")[0].replace(/\D/g, "") || null;
  }
  return null;
}

/** Grava campos na linha da instância (client service_role). Falha aqui não
 *  derruba a ação — o dado de verdade está na Evolution; loga e segue. */
type Atualizar = (campos: Record<string, unknown>) => Promise<void>;

// ── Ações ─────────────────────────────────────────────────────────────────

async function acaoStatus(evo: Evo, nome: string, atualizar: Atualizar) {
  const [estado, lista] = await Promise.all([
    evo(`/instance/connectionState/${nome}`),
    evo(`/instance/fetchInstances?instanceName=${encodeURIComponent(nome)}`),
  ]);
  const statusEm = new Date().toISOString();

  // 404 = a instância nunca foi criada (ou foi apagada) na Evolution.
  if (estado.status === 404) {
    await atualizar({ status: "desconectada", status_em: statusEm });
    return json({ existe: false, status: "desconectada", telefone: null, status_em: statusEm });
  }
  if (estado.status >= 400) return json({ erro: mensagemEvolution(estado) }, 502);

  const status = mapearStatus(estado.corpo?.instance?.state ?? estado.corpo?.state);
  const telefone = lista.status < 400 ? extrairTelefone(lista.corpo, nome) : null;

  // telefone só entra quando veio da Evolution — sem apagar o último conhecido.
  await atualizar({ status, status_em: statusEm, ...(telefone ? { telefone } : {}) });
  return json({ status, telefone, status_em: statusEm });
}

async function acaoConectar(
  evo: Evo,
  nome: string,
  atualizar: Atualizar,
  n8nUrl: string | undefined,
) {
  // A instância existe na Evolution? 404 no estado = precisa criar antes.
  const estado = await evo(`/instance/connectionState/${nome}`);
  if (estado.status === 404) {
    const criada = await evo("/instance/create", {
      method: "POST",
      body: JSON.stringify({ instanceName: nome, integration: "WHATSAPP-BAILEYS", qrcode: true }),
    });
    if (criada.status >= 400) return json({ erro: mensagemEvolution(criada) }, 502);

    // Recém-criada: já aponta o webhook para o n8n, senão as mensagens não
    // chegam ao agente. Falha aqui não impede o QR — dá para reconfigurar
    // depois pelo botão do painel.
    if (n8nUrl) {
      const w = await configurarWebhook(evo, nome, n8nUrl);
      if (w.status >= 400) console.error("configurar_webhook pós-create:", mensagemEvolution(w));
    }
  } else if (estado.status >= 400) {
    return json({ erro: mensagemEvolution(estado) }, 502);
  }

  const conexao = await evo(`/instance/connect/${nome}`);
  if (conexao.status >= 400) return json({ erro: mensagemEvolution(conexao) }, 502);

  await atualizar({ status: "conectando", status_em: new Date().toISOString() });

  // v2 devolve o QR no topo ({ base64, pairingCode }); algumas builds embrulham
  // em `qrcode`. O base64 já vem com o prefixo data:image/png;base64.
  const corpo = conexao.corpo ?? {};
  return json({
    qrcode_base64: corpo.base64 ?? corpo.qrcode?.base64 ?? null,
    pairing_code: corpo.pairingCode ?? corpo.qrcode?.pairingCode ?? null,
    status: "conectando",
  });
}

async function acaoDesconectar(evo: Evo, nome: string, atualizar: Atualizar) {
  // v2 usa DELETE; algumas versões só aceitam POST — tenta na ordem.
  let r = await evo(`/instance/logout/${nome}`, { method: "DELETE" });
  if (r.status === 404 || r.status === 405) {
    r = await evo(`/instance/logout/${nome}`, { method: "POST" });
  }
  // 404 nas duas tentativas = a instância nem existe na Evolution: para efeitos
  // práticos está desconectada — não é erro.
  if (r.status >= 400 && r.status !== 404) return json({ erro: mensagemEvolution(r) }, 502);

  const statusEm = new Date().toISOString();
  await atualizar({ status: "desconectada", status_em: statusEm });
  return json({ status: "desconectada", status_em: statusEm });
}

async function acaoReiniciar(evo: Evo, nome: string) {
  let r = await evo(`/instance/restart/${nome}`, { method: "POST" });
  if (r.status === 404 || r.status === 405) {
    r = await evo(`/instance/restart/${nome}`, { method: "PUT" });
  }
  if (r.status >= 400) return json({ erro: mensagemEvolution(r) }, 502);
  return json({ ok: true });
}

/** POST /webhook/set com o formato v2; se o servidor recusar o wrapper (400),
 *  tenta o corpo plano da linha 1.8. Só MESSAGES_UPSERT — o agente não precisa
 *  dos outros eventos e o n8n agradece o silêncio. */
async function configurarWebhook(evo: Evo, nome: string, urlWebhook: string): Promise<RespostaEvo> {
  const events = ["MESSAGES_UPSERT"];
  let r = await evo(`/webhook/set/${nome}`, {
    method: "POST",
    body: JSON.stringify({
      webhook: { enabled: true, url: urlWebhook, webhookByEvents: false, webhookBase64: false, events },
    }),
  });
  if (r.status === 400) {
    r = await evo(`/webhook/set/${nome}`, {
      method: "POST",
      body: JSON.stringify({ enabled: true, url: urlWebhook, events }),
    });
  }
  return r;
}

async function acaoConfigurarWebhook(evo: Evo, nome: string, n8nUrl: string | undefined) {
  if (!n8nUrl) return json({ erro: "N8N_WEBHOOK_URL não configurada nos secrets." }, 400);
  const r = await configurarWebhook(evo, nome, n8nUrl);
  if (r.status >= 400) return json({ erro: mensagemEvolution(r) }, 502);
  return json({ ok: true });
}

// ── Handler ───────────────────────────────────────────────────────────────

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ erro: "Use POST" }, 405);

  try {
    const url = Deno.env.get("SUPABASE_URL")!;
    const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

    // ── Autorização: só admin da plataforma ───────────────────────────────
    const token = (req.headers.get("Authorization") ?? "").replace("Bearer ", "");
    if (!token) return json({ erro: "Não autenticado" }, 401);

    // Client com o JWT do chamador apontado para o schema calendario: quem
    // decide se é admin é a has_role, a mesma fonte de verdade do front.
    const cal = createClient(url, anon, {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { persistSession: false, autoRefreshToken: false },
      db: { schema: "calendario" },
    });

    const { data: auth } = await cal.auth.getUser();
    const user = auth?.user;
    if (!user) return json({ erro: "Não autenticado" }, 401);

    const { data: ehAdmin, error: erroPapel } = await cal.rpc("has_role", {
      _user_id: user.id,
      _role: "admin",
    });
    if (erroPapel) {
      return json({ erro: `Falha ao verificar permissão: ${erroPapel.message}` }, 500);
    }
    if (!ehAdmin) return json({ erro: "Sem permissão (só admin da plataforma)" }, 403);

    // ── Instância no banco ────────────────────────────────────────────────
    // Client service_role separado, usado SÓ para public.whatsapp_instancia.
    const svc = createClient(url, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const body = await req.json().catch(() => ({}));
    const acao = String(body.acao ?? "");

    const consulta = svc.from("whatsapp_instancia").select("id, instance_name, telefone, status");
    const { data: instancia, error: erroInst } = await (body.instancia_id
      ? consulta.eq("id", String(body.instancia_id))
      : consulta.eq("instance_name", Deno.env.get("EVOLUTION_INSTANCE") ?? "regra3")
    ).maybeSingle();
    if (erroInst) return json({ erro: erroInst.message }, 500);
    if (!instancia) return json({ erro: "Instância não cadastrada no banco" }, 404);

    const baseEvo = Deno.env.get("EVOLUTION_API_URL");
    const chaveEvo = Deno.env.get("EVOLUTION_API_KEY");
    if (!baseEvo || !chaveEvo) {
      return json(
        { erro: "Evolution API não configurada (EVOLUTION_API_URL / EVOLUTION_API_KEY)." },
        503,
      );
    }

    const evo = clienteEvolution(baseEvo, chaveEvo);
    const nome = instancia.instance_name as string;
    const n8nUrl = Deno.env.get("N8N_WEBHOOK_URL") || undefined;

    const atualizar: Atualizar = async (campos) => {
      const { error } = await svc.from("whatsapp_instancia").update(campos).eq("id", instancia.id);
      if (error) console.error("whatsapp_instancia update:", error.message);
    };

    switch (acao) {
      case "status":
        return await acaoStatus(evo, nome, atualizar);
      case "conectar":
        return await acaoConectar(evo, nome, atualizar, n8nUrl);
      case "desconectar":
        return await acaoDesconectar(evo, nome, atualizar);
      case "reiniciar":
        return await acaoReiniciar(evo, nome);
      case "configurar_webhook":
        return await acaoConfigurarWebhook(evo, nome, n8nUrl);
      default:
        return json(
          { erro: "Ação inválida (status | conectar | desconectar | reiniciar | configurar_webhook)" },
          400,
        );
    }
  } catch (e) {
    // Nunca logar EVOLUTION_API_KEY: aqui só passa a exceção, sem headers.
    console.error("whatsapp-instancia", e);
    return json({ erro: String((e as Error)?.message ?? e) }, 500);
  }
});
