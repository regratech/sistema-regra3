// Edge Function: editar-usuario
// Edita nome/e-mail de um usuário (dono/buffet): atualiza a conta auth + o profile.
// Autorização: SOMENTE admin (é ação do painel de administração).
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
}
function traduz(msg: string): string {
  const m = (msg || "").toLowerCase();
  if (m.includes("already") && (m.includes("regist") || m.includes("exist"))) return "Já existe uma conta com esse e-mail.";
  if (m.includes("email")) return "E-mail inválido.";
  return msg || "Erro ao editar.";
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const url = Deno.env.get("SUPABASE_URL")!;
    const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

    const token = (req.headers.get("Authorization") ?? "").replace("Bearer ", "");
    const { data: caller, error: cErr } = await admin.auth.getUser(token);
    if (cErr || !caller?.user) return json({ error: "Não autenticado" }, 401);

    const { data: roleRows } = await admin
      .schema("calendario").from("user_roles").select("role").eq("user_id", caller.user.id).eq("role", "admin");
    if ((roleRows?.length ?? 0) === 0) return json({ error: "Apenas admin" }, 403);

    const body = await req.json().catch(() => ({}));
    const userId = String(body.user_id ?? "");
    if (!userId) return json({ error: "user_id obrigatório" }, 400);

    const newName = String(body.name ?? "").trim();
    const newEmail = String(body.email ?? "").trim();
    if (!newEmail) return json({ error: "Informe o e-mail." }, 400);
    if (newName.length > 100) return json({ error: "Nome muito longo." }, 400);

    const { error: authErr } = await admin.auth.admin.updateUserById(userId, {
      email: newEmail, email_confirm: true, user_metadata: { nome: newName || newEmail },
    });
    if (authErr) return json({ error: traduz(authErr.message) }, 400);

    const { error: upErr } = await admin.schema("calendario").from("profiles")
      .update({ name: newName || null, email: newEmail }).eq("user_id", userId);
    if (upErr) return json({ error: upErr.message }, 500);

    return json({ ok: true });
  } catch (e) {
    return json({ error: String((e as Error)?.message ?? e) }, 500);
  }
});
