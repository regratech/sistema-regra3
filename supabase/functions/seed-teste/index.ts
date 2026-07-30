// seed-teste: DESATIVADA. Utilitário temporário usado uma vez para gerar dados
// de teste (20 buffets com 5–10 membros, senha 'senha123', emails @teste.local).
// Foi neutralizada após o uso para não deixar um criador de contas em massa ativo.
// Se precisar gerar mais dados de teste, peça para reativar a versão completa.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

Deno.serve((req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  return new Response(JSON.stringify({ error: "Função de seed desativada." }), {
    status: 410,
    headers: { ...cors, "Content-Type": "application/json" },
  });
});
