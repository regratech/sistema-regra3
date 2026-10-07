// Edge Function: revogar-acesso-membro
//
// Mantida para o site antigo (o botão "Remover acesso" de antes de 07/10/2026).
// Até essa data ela APAGAVA a conta de login, o perfil, o papel e o calendário
// do membro; dar acesso de novo criava outra conta. Pedido do dono de
// 07/10/2026: tirar o acesso é SÓ bloquear. Agora ela faz exatamente o mesmo
// que a bloqueio-membro com `acao: 'bloquear'` (a lógica mora em
// ../_shared/conta-admin.ts) e NUNCA apaga conta, calendário, perfil ou papel.
// Liberar de novo é pela bloqueio-membro (`acao: 'liberar'`).
//
// POST { "member_id": "uuid" }. Mesma resposta da bloqueio-membro.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import {
  atenderBloqueioDeMembro,
  cors,
  ehUuid,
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
    if (!corpo || !ehUuid(corpo.member_id)) return pedidoInvalido();

    return await atenderBloqueioDeMembro(admin, quem, corpo.member_id, true);
  } catch (e) {
    console.error("revogar-acesso-membro:", paraOLog(e));
    return erroBanco();
  }
});
