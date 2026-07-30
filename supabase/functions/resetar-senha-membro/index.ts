// Edge Function: resetar-senha-membro
// Troca a senha de login de um membro. Autorização: DONO do membro OU admin.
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

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const url = Deno.env.get("SUPABASE_URL")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const admin = createClient(url, serviceKey);

    const token = (req.headers.get("Authorization") ?? "").replace("Bearer ", "");
    const { data: caller, error: cErr } = await admin.auth.getUser(token);
    if (cErr || !caller?.user) return json({ error: "Não autenticado" }, 401);
    const callerId = caller.user.id;

    const body = await req.json().catch(() => ({}));
    const memberId = String(body.member_id ?? "");
    const password = String(body.password ?? "");
    if (!memberId) return json({ error: "member_id obrigatório" }, 400);
    if (password.length < 6) return json({ error: "A senha deve ter ao menos 6 caracteres." }, 400);

    const { data: member, error: mErr } = await admin
      .schema("calendario").from("members").select("*").eq("id", memberId).maybeSingle();
    if (mErr) return json({ error: mErr.message }, 500);
    if (!member) return json({ error: "Membro não encontrado" }, 404);

    const { data: roleRows } = await admin
      .schema("calendario").from("user_roles").select("role").eq("user_id", callerId).eq("role", "admin");
    const isAdmin = (roleRows?.length ?? 0) > 0;
    if (!isAdmin && member.owner_id !== callerId) return json({ error: "Sem permissão" }, 403);

    if (!member.member_user_id) return json({ error: "Este membro ainda não tem acesso." }, 400);

    const { error } = await admin.auth.admin.updateUserById(member.member_user_id, { password });
    if (error) return json({ error: error.message }, 400);

    return json({ ok: true });
  } catch (e) {
    return json({ error: String((e as Error)?.message ?? e) }, 500);
  }
});
