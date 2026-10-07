// Edge Function: resetar-senha-membro (DESCONTINUADA em 07/10/2026)
//
// Até essa data o dono do buffet (ou o admin) digitava uma senha nova para o
// membro. Pedido do dono de 07/10/2026: ninguém cria senha para outra pessoa,
// nem o dono do buffet nem o admin. A tela troca o "Trocar senha" por "Enviar
// link para redefinir a senha", que manda o e-mail pelo Auth e a própria pessoa
// escolhe a senha.
//
// Fica publicada só para o site antigo receber um recado claro (410) em vez de
// trocar a senha. Não toca no banco nem no Auth (o mesmo molde da seed-teste).
import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

Deno.serve((req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  return new Response(
    JSON.stringify({
      error: "Trocar a senha de outra pessoa saiu do sistema. Use \"Enviar link para redefinir a senha\".",
      codigo: "descontinuada",
    }),
    { status: 410, headers: { ...cors, "Content-Type": "application/json" } },
  );
});
