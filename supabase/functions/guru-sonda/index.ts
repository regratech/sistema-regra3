// Edge Function: guru-sonda
//
// ANDAIME, não produção. Serve para fazer perguntas à API do Guru com dados
// reais e responder o que a documentação não responde — ela já errou duas vezes
// hoje (o número de tokens e o domínio da aplicação).
//
// Vive separada da `guru-processador` de propósito: a processadora é código de
// produção, grande, e republicá-la inteira a cada pergunta é caro e arriscado.
// Esta aqui é para ser jogada fora quando a integração estabilizar.
//
// A PERGUNTA DE AGORA: o produto que chega numa venda se identifica com a mesma
// chave que a listagem de produtos usa? A listagem devolve `id` e NÃO tem
// `internal_id`; o webhook, pela doc, manda `product.internal_id`. Se os dois
// valores forem diferentes, todo produto mapeado na tela deixa de casar na hora
// da venda e TUDO cai em "produto não mapeado" — em silêncio, com o cliente
// pagando e sem acesso.
//
// Só leitura. Não escreve nada, em lugar nenhum.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-guru-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status, headers: { ...cors, "Content-Type": "application/json" },
  });

function segredoConfere(recebido: string, esperado: string): boolean {
  const enc = new TextEncoder();
  const a = enc.encode(recebido);
  const b = enc.encode(esperado);
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i];
  return d === 0;
}

const texto = (v: unknown): string | null => {
  const s = v == null ? "" : String(v).trim();
  return s ? s : null;
};
const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : {};

const API_BASE = Deno.env.get("GURU_API_BASE") ?? "https://digitalmanager.guru/api/v2";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ erro: "Método não suportado" }, 405);

  const esperado = Deno.env.get("GURU_PROCESSADOR_SECRET") ?? "";
  if (!esperado) return json({ erro: "GURU_PROCESSADOR_SECRET não configurado" }, 503);
  if (!segredoConfere(req.headers.get("x-guru-secret") ?? "", esperado)) {
    return json({ erro: "não autorizado" }, 401);
  }

  const token = Deno.env.get("GURU_API_TOKEN");
  if (!token) return json({ erro: "GURU_API_TOKEN não configurado" }, 400);

  try {
    const admin = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    const dia = (offset: number) =>
      new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

    // A doc pede filtro de data mas não diz de forma confiável o nome dos
    // parâmetros. Tenta as grafias plausíveis e relata QUAL funcionou — assim a
    // resposta serve para escrever o código depois, sem adivinhar de novo.
    const tentativas = [
      `ordered_at_ini=${dia(-365)}&ordered_at_end=${dia(1)}`,
      `started_at_ini=${dia(-365)}&started_at_end=${dia(1)}`,
      `confirmed_at_ini=${dia(-365)}&confirmed_at_end=${dia(1)}`,
      `created_at_ini=${dia(-365)}&created_at_end=${dia(1)}`,
      "",
    ];

    const falhas: Array<{ url: string; http: number; corpo: string }> = [];

    for (const qs of tentativas) {
      const url = `${API_BASE}/transactions${qs ? `?${qs}` : ""}`;
      const r = await fetch(url, {
        headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
        signal: AbortSignal.timeout(20_000),
      });
      if (!r.ok) {
        falhas.push({ url, http: r.status, corpo: (await r.text().catch(() => "")).slice(0, 200) });
        continue;
      }

      const corpo = obj(await r.json().catch(() => ({})));
      const vendas = (Array.isArray(corpo.data) ? corpo.data : []).map((x) => obj(x));
      if (!vendas.length) {
        falhas.push({ url, http: 200, corpo: "respondeu, mas sem vendas na janela" });
        continue;
      }

      // Para cada venda, quais chaves o produto carrega — e se algum desses
      // valores casa com os 137 produtos que já importamos.
      const amostra = [];
      for (const v of vendas.slice(0, 5)) {
        const prod = obj(v.product);
        const candidatos = [texto(prod.internal_id), texto(prod.id), texto(prod.marketplace_id)]
          .filter(Boolean) as string[];
        const { data: achados } = await admin.schema("calendario").from("guru_produtos")
          .select("produto_id, nome").in("produto_id", candidatos.length ? candidatos : ["-"]);

        amostra.push({
          transacao: texto(v.id),
          status: texto(v.status),
          campos_do_produto: Object.keys(prod).sort(),
          internal_id: prod.internal_id ?? null,
          id: prod.id ?? null,
          marketplace_id: prod.marketplace_id ?? null,
          nome: texto(prod.name),
          CASOU_NO_CATALOGO: (achados ?? []).map((a) => a.produto_id),
          tem_offer: !!obj(prod.offer).id,
          offer_id: obj(prod.offer).id ?? null,
          tem_items: Array.isArray(v.items) ? (v.items as unknown[]).length : 0,
        });
      }

      return json({
        ok: true,
        url_que_funcionou: url,
        vendas_na_pagina: vendas.length,
        campos_da_venda: Object.keys(vendas[0]).sort(),
        amostra,
        falhas_antes: falhas,
      });
    }

    return json({ ok: false, erro: "nenhuma grafia funcionou, ou não há vendas na janela", falhas }, 502);
  } catch (e) {
    console.error("guru-sonda:", String((e as Error)?.message ?? e));
    return json({ erro: String((e as Error)?.message ?? e) }, 500);
  }
});
