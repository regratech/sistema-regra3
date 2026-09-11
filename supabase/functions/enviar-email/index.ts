// Edge Function: enviar-email
//
// Manda UM e-mail, para UMA pessoa, quando um admin clica. Não existe envio em
// massa aqui de propósito: a base tem 1.976 clientes reais, e um laço num botão
// é a diferença entre um erro que custa um pedido de desculpas e um que custa a
// reputação do domínio.
//
// O CORPO É O MODELO QUE O ADMIN EDITA em Configurações → E-mails
// (`calendario.email_modelos`). Se ele nunca foi editado, o `html` está vazio e
// esta função recusa — o padrão de fábrica mora no repositório, não no banco, e
// quem sabe resolver isso é a tela, não o servidor.
//
// Toda tentativa vira linha em `guru_envio_email`, com `enviado_em` quando deu
// certo e `erro` quando não deu. É por essa tabela que a lista de clientes pinta
// a bolinha de verde.
//
// Segredos:
//   RESEND_API_KEY   obrigatório — a chave do provedor
//   RESEND_FROM      obrigatório — remetente verificado, ex.: "Regra 3 <nao-responda@regra3.com.br>"
//   APP_URL          opcional — base dos links (default https://regramais.regra3.com.br)
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status, headers: { ...cors, "Content-Type": "application/json" },
  });

const texto = (v: unknown): string | null => {
  const s = v == null ? "" : String(v).trim();
  return s ? s : null;
};
const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : {};

const CAL = "calendario";

/** Troca `{{ .Var }}` pelos valores reais. Mesma grafia do Supabase Auth. */
function preencher(html: string, valores: Record<string, string>): string {
  return Object.entries(valores).reduce(
    (texto, [chave, valor]) => texto.split(`{{ .${chave} }}`).join(valor),
    html,
  );
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ erro: "Método não suportado" }, 405);

  const admin = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );

  // Só admin logado. Sem porta de segredo compartilhado: isto manda e-mail para
  // cliente real, e a única origem legítima é alguém clicando na tela.
  const bearer = (req.headers.get("Authorization") ?? "").replace("Bearer ", "");
  const { data: quem } = await admin.auth.getUser(bearer);
  if (!quem?.user) return json({ erro: "não autorizado" }, 401);
  const { data: papeis } = await admin.schema(CAL).from("user_roles")
    .select("role").eq("user_id", quem.user.id).eq("role", "admin");
  if (!papeis?.length) return json({ erro: "não autorizado" }, 401);

  try {
    const corpo = obj(await req.json().catch(() => ({})));
    const para = texto(corpo.email)?.toLowerCase();
    const nome = texto(corpo.nome) ?? "";
    const chave = texto(corpo.modelo) ?? "ampliado";
    if (!para || !para.includes("@")) return json({ erro: "e-mail inválido" }, 400);

    // 1. O modelo. Vazio = nunca editado na tela; o padrão de fábrica está no
    //    repositório e é a tela que sabe carregá-lo.
    const { data: modelo, error: errModelo } = await admin.schema(CAL).from("email_modelos")
      .select("nome, assunto, html").eq("chave", chave).maybeSingle();
    // O erro do banco vem separado do dado: ignorá-lo fazia falta de PERMISSÃO
    // virar "o modelo não existe", e o diagnóstico ia para o lado errado.
    if (errModelo) {
      console.error("enviar-email: falha ao ler o modelo —", errModelo.message);
      return json({ erro: `não foi possível ler o modelo: ${errModelo.message}` }, 500);
    }
    if (!modelo) return json({ erro: `modelo "${chave}" não existe` }, 400);
    if (!String(modelo.html ?? "").trim()) {
      return json({
        erro: "modelo sem conteúdo",
        recado: "Abra Configurações → E-mails, confira o HTML e clique em Salvar uma vez. " +
                "Só o que foi salvo fica disponível para o envio.",
      }, 400);
    }

    // 2. O provedor.
    const apiKey = Deno.env.get("RESEND_API_KEY");
    const from = Deno.env.get("RESEND_FROM");
    if (!apiKey || !from) {
      return json({
        erro: "provedor de e-mail não configurado",
        recado: "Falta RESEND_API_KEY e/ou RESEND_FROM nos segredos do Supabase. " +
                "O remetente precisa ser de um domínio verificado no provedor.",
      }, 503);
    }

    const appUrl = (Deno.env.get("APP_URL") ?? "https://regramais.regra3.com.br").replace(/\/+$/, "");
    const html = preencher(String(modelo.html), {
      ConfirmationURL: appUrl,
      Nome: nome || para,
      Email: para,
    });

    // 3. Manda.
    let idDoProvedor: string | null = null;
    let erroDoEnvio: string | null = null;
    try {
      const r = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from, to: [para], subject: modelo.assunto, html }),
        signal: AbortSignal.timeout(20_000),
      });
      const resposta = obj(await r.json().catch(() => ({})));
      if (!r.ok) {
        erroDoEnvio = texto(obj(resposta).message) ?? `provedor devolveu ${r.status}`;
      } else {
        idDoProvedor = texto(resposta.id);
      }
    } catch (e) {
      erroDoEnvio = String((e as Error)?.message ?? e);
    }

    // 4. Registra a tentativa — deu certo ou não. A lista de clientes lê daqui.
    //    Nunca falha o pedido por causa do registro: o e-mail já saiu.
    const { error: errReg } = await admin.schema(CAL).from("guru_envio_email").insert({
      email: para,
      tipo: chave,
      provedor_id: idDoProvedor,
      enviado_em: erroDoEnvio ? null : new Date().toISOString(),
      erro: erroDoEnvio,
    });
    if (errReg) console.error("enviar-email: não registrou o envio —", errReg.message);

    if (erroDoEnvio) return json({ ok: false, erro: erroDoEnvio }, 502);
    return json({ ok: true, para, modelo: modelo.nome, provedor_id: idDoProvedor });
  } catch (e) {
    console.error("enviar-email:", String((e as Error)?.message ?? e));
    return json({ erro: String((e as Error)?.message ?? e) }, 500);
  }
});
