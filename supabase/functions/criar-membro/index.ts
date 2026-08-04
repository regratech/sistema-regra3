// Edge Function: criar-membro
// Cria a conta de login (auth) de um membro já cadastrado e vincula em members.member_user_id.
// Autorização: quem chama precisa ser o DONO daquele membro OU um admin.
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

/**
 * Joga o novo usuário no ActiveCampaign com a tag de boas-vindas — é a tag que
 * dispara a automação com o e-mail. Nunca derruba a criação da conta: se o AC
 * estiver fora do ar ou nem configurado, o acesso já está criado e válido, e o
 * contato pode ser sincronizado depois.
 */
async function avisarActiveCampaign(
  url: string, serviceKey: string, dados: { email: string; nome?: string },
): Promise<string | null> {
  try {
    const resp = await fetch(`${url}/functions/v1/activecampaign-contato`, {
      method: "POST",
      headers: { Authorization: `Bearer ${serviceKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ ...dados, tags: ["novo-usuario"] }),
      signal: AbortSignal.timeout(12_000),
    });
    const corpo = await resp.json().catch(() => ({}));
    if (!resp.ok) return String(corpo?.error ?? `HTTP ${resp.status}`);
    return null;
  } catch (e) {
    return String((e as Error)?.message ?? e);
  }
}

function traduzAuth(msg: string): string {
  const m = (msg || "").toLowerCase();
  if (m.includes("already") && m.includes("regist")) return "Já existe uma conta com esse e-mail.";
  if (m.includes("password")) return "Senha inválida (mínimo 6 caracteres).";
  return msg || "Erro ao criar acesso.";
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const url = Deno.env.get("SUPABASE_URL")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const admin = createClient(url, serviceKey);

    // Identidade de quem chama (via JWT).
    const token = (req.headers.get("Authorization") ?? "").replace("Bearer ", "");
    const { data: caller, error: cErr } = await admin.auth.getUser(token);
    if (cErr || !caller?.user) return json({ error: "Não autenticado" }, 401);
    const callerId = caller.user.id;

    const body = await req.json().catch(() => ({}));
    const memberId = String(body.member_id ?? "");
    const password = String(body.password ?? "");
    if (!memberId) return json({ error: "member_id obrigatório" }, 400);
    if (password.length < 6) return json({ error: "A senha deve ter ao menos 6 caracteres." }, 400);

    // Membro alvo + autorização.
    const { data: member, error: mErr } = await admin
      .schema("calendario").from("members").select("*").eq("id", memberId).maybeSingle();
    if (mErr) return json({ error: mErr.message }, 500);
    if (!member) return json({ error: "Membro não encontrado" }, 404);

    const { data: roleRows } = await admin
      .schema("calendario").from("user_roles").select("role").eq("user_id", callerId).eq("role", "admin");
    const isAdmin = (roleRows?.length ?? 0) > 0;
    if (!isAdmin && member.owner_id !== callerId) return json({ error: "Sem permissão" }, 403);

    if (member.member_user_id) return json({ error: "Este membro já tem acesso." }, 400);
    if (!member.email) return json({ error: "Cadastre um e-mail para o membro antes de criar o acesso." }, 400);

    // Cria a conta (já confirmada) — o trigger do banco provisiona perfil + papel 'user'.
    const { data: created, error: createErr } = await admin.auth.admin.createUser({
      email: member.email,
      password,
      email_confirm: true,
      // app:'calendario' → o trigger de precificação ignora este usuário.
      user_metadata: { nome: member.name, app: "calendario" },
    });
    if (createErr || !created?.user) return json({ error: traduzAuth(createErr?.message ?? "") }, 400);

    const { error: linkErr } = await admin
      .schema("calendario").from("members").update({ member_user_id: created.user.id }).eq("id", memberId);
    if (linkErr) {
      // rollback para não deixar conta órfã
      await admin.auth.admin.deleteUser(created.user.id);
      return json({ error: linkErr.message }, 500);
    }

    // Boas-vindas: o e-mail sai da automação do ActiveCampaign, disparada pela
    // tag. Falha aqui é avisada na resposta, mas não invalida o acesso criado.
    const avisoAC = await avisarActiveCampaign(url, serviceKey, {
      email: member.email, nome: member.name,
    });
    if (avisoAC) console.error("activecampaign-contato falhou:", avisoAC);

    return json({ ok: true, member_user_id: created.user.id, aviso_boas_vindas: avisoAC });
  } catch (e) {
    return json({ error: String((e as Error)?.message ?? e) }, 500);
  }
});
