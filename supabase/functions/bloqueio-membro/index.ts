// Edge Function: bloqueio-membro
//
// Bloquear e liberar o login de um membro da equipe (o escudo da equipe e o
// "Acesso ao sistema" da ficha). Pedido do dono de 07/10/2026: tirar o acesso
// é SÓ bloquear. O membro não entra mais, mas a conta, o calendário, o perfil e
// o papel ficam; liberar devolve o mesmo login, com a mesma senha, sem conta
// nova nem senha nova.
//
// O CAMINHO: a RPC `calendario.membro_definir_bloqueio` (só service_role)
// confere quem pode (o admin, ou o dono do membro com a própria conta livre),
// grava a marca em calendario.members e o rastro em acesso_conta_log. Depois o
// Auth: ban ao bloquear; tirar o ban ao liberar só quando a conta ficou livre de
// verdade (membro de um buffet bloqueado continua sem entrar). A lógica é a
// mesma da revogar-acesso-membro e mora em ../_shared/conta-admin.ts.
//
// POST { "member_id": "uuid", "acao": "bloquear" | "liberar" }.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import {
  atenderBloqueioDeMembro,
  cors,
  ehUuid,
  erro,
  erroBanco,
  lerCorpo,
  metodoInvalido,
  naoAutenticado,
  paraOLog,
  pedidoInvalido,
  quemChama,
} from "../_shared/conta-admin.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return metodoInvalido();
  try {
    const admin = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
      { auth: { persistSession: false } },
    );

    const quem = await quemChama(admin, req);
    if (!quem) return naoAutenticado();

    const corpo = await lerCorpo(req);
    if (!corpo || !ehUuid(corpo.member_id) || typeof corpo.acao !== "string") return pedidoInvalido();
    if (corpo.acao !== "bloquear" && corpo.acao !== "liberar") {
      return erro(400, "acao_invalida", "Ação desconhecida.");
    }

    return await atenderBloqueioDeMembro(admin, quem, corpo.member_id, corpo.acao === "bloquear");
  } catch (e) {
    console.error("bloqueio-membro:", paraOLog(e));
    return erroBanco();
  }
});
