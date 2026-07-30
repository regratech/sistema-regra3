// Edge Function: editar-membro
// Edita nome/e-mail de um membro. Se o membro tem login, sincroniza o e-mail e o
// nome na conta auth. Autorização: DONO do membro OU admin.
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
    const callerId = caller.user.id;

    const body = await req.json().catch(() => ({}));
    const memberId = String(body.member_id ?? "");
    if (!memberId) return json({ error: "member_id obrigatório" }, 400);

    const { data: member, error: mErr } = await admin
      .schema("calendario").from("members").select("*").eq("id", memberId).maybeSingle();
    if (mErr) return json({ error: mErr.message }, 500);
    if (!member) return json({ error: "Membro não encontrado" }, 404);

    const { data: roleRows } = await admin
      .schema("calendario").from("user_roles").select("role").eq("user_id", callerId).eq("role", "admin");
    const isAdmin = (roleRows?.length ?? 0) > 0;
    if (!isAdmin && member.owner_id !== callerId) return json({ error: "Sem permissão" }, 403);

    const newName = (String(body.name ?? "").trim()) || member.name;
    if (newName.length > 100) return json({ error: "Nome muito longo." }, 400);
    const rawEmail = body.email === undefined ? member.email : String(body.email).trim();
    const newEmail = rawEmail ? rawEmail : null;

    if (member.member_user_id) {
      if (!newEmail) return json({ error: "Membros com acesso precisam de e-mail." }, 400);
      const { error } = await admin.auth.admin.updateUserById(member.member_user_id, {
        email: newEmail, email_confirm: true, user_metadata: { nome: newName },
      });
      if (error) return json({ error: traduz(error.message) }, 400);
    }

    const { error: upErr } = await admin.schema("calendario").from("members")
      .update({ name: newName, email: newEmail }).eq("id", memberId);
    if (upErr) return json({ error: upErr.message }, 500);

    // Renomeou? Propaga para as ações do calendário do dono em que este membro
    // é o responsável — senão as atribuições (e o papel Editor) quebram.
    if (newName !== member.name) {
      const { error: respErr } = await admin.schema("calendario").from("actions")
        .update({ responsible: newName })
        .eq("user_id", member.owner_id)
        .eq("responsible", member.name);
      if (respErr) return json({ error: respErr.message }, 500);
    }

    return json({ ok: true });
  } catch (e) {
    return json({ error: String((e as Error)?.message ?? e) }, 500);
  }
});
