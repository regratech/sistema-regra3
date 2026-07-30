// Edge Function: revogar-acesso-membro
// Remove o LOGIN de um membro (apaga a conta auth + o calendário dele), mas
// MANTÉM a linha do membro (member_user_id volta a null → fica "sem acesso").
// Autorização: DONO do membro OU admin.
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

    const uid = member.member_user_id as string | null;
    if (!uid) return json({ error: "Este membro não tem acesso." }, 400);

    // Solta o vínculo antes de apagar a conta (evita ponteiro para usuário inexistente).
    const c = admin.schema("calendario");
    await c.from("members").update({ member_user_id: null }).eq("id", memberId);

    // Apaga os dados do calendário do membro (eventos cascateiam ações).
    await c.from("events").delete().eq("user_id", uid);
    await c.from("actions").delete().eq("user_id", uid);
    await c.from("profiles").delete().eq("user_id", uid);
    await c.from("user_roles").delete().eq("user_id", uid);

    const { error: dErr } = await admin.auth.admin.deleteUser(uid);
    if (dErr) return json({ error: dErr.message }, 400);

    return json({ ok: true });
  } catch (e) {
    return json({ error: String((e as Error)?.message ?? e) }, 500);
  }
});
