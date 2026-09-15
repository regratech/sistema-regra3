// Edge Function: activecampaign-contato
//
// Ponte entre o sistema e o ActiveCampaign. Cria/atualiza o contato e aplica
// tags — é a tag que dispara a automação de boas-vindas lá no AC. Assim o
// texto e o layout do e-mail ficam com o marketing, sem passar por deploy.
//
// NÃO manda link de recuperação de senha para cá. Link de redefinição é
// credencial de uso único: ele sai pelo SMTP do Supabase e não fica gravado
// em ficha de contato de ferramenta de marketing.
//
// Segredos (Supabase → Project Settings → Edge Functions → Secrets):
//   AC_API_URL   ex.: https://suaconta.api-us1.com   (obrigatório)
//   AC_API_KEY   a API Key da conta                  (obrigatório)
//   AC_LIST_ID   id da lista para inscrever o contato (opcional)
//   AC_TAG_BOAS_VINDAS  tag padrão (opcional, default "novo-usuario")
//
// Sem AC_API_URL/AC_API_KEY a função não falha: ela responde
// { ok: true, pulado: "nao_configurado" }. É de propósito — enquanto o AC não
// estiver ligado, criar usuário continua funcionando normalmente.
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

/** Papel declarado no JWT. A assinatura já foi conferida pelo gateway
 *  (verify_jwt), então aqui só precisamos ler a claim. */
function papelDoToken(token: string): string | null {
  try {
    const p = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const payload = JSON.parse(atob(p.padEnd(Math.ceil(p.length / 4) * 4, "=")));
    return payload.role ?? null;
  } catch {
    return null;
  }
}

// ── Cliente do ActiveCampaign (API v3) ────────────────────────────────────

class ErroAC extends Error {
  constructor(public status: number, msg: string) { super(msg); }
}

function clienteAC(base: string, chave: string) {
  return async function ac(caminho: string, init: RequestInit = {}) {
    const resp = await fetch(`${base.replace(/\/+$/, "")}/api/3/${caminho}`, {
      ...init,
      headers: { "Api-Token": chave, "Content-Type": "application/json", ...(init.headers ?? {}) },
      // O AC às vezes demora; melhor devolver erro do que segurar o cadastro.
      signal: AbortSignal.timeout(10_000),
    });
    const texto = await resp.text();
    const corpo = texto ? JSON.parse(texto) : {};
    if (!resp.ok) throw new ErroAC(resp.status, corpo?.message ?? `HTTP ${resp.status}`);
    return corpo;
  };
}

type AC = ReturnType<typeof clienteAC>;

/** Upsert pelo e-mail: cria se não existe, atualiza se existe. */
async function sincronizarContato(
  ac: AC,
  dados: { email: string; nome?: string; telefone?: string },
): Promise<string> {
  const partes = (dados.nome ?? "").trim().split(/\s+/).filter(Boolean);
  const r = await ac("contact/sync", {
    method: "POST",
    body: JSON.stringify({
      contact: {
        email: dados.email,
        firstName: partes[0] ?? "",
        lastName: partes.slice(1).join(" "),
        ...(dados.telefone ? { phone: dados.telefone } : {}),
      },
    }),
  });
  return String(r.contact.id);
}

/** Acha a tag pelo nome ou cria. O AC não tem "upsert" de tag. */
async function idDaTag(ac: AC, nome: string): Promise<string> {
  const busca = await ac(`tags?search=${encodeURIComponent(nome)}&limit=100`);
  const achada = (busca.tags ?? []).find(
    (t: { tag: string }) => t.tag.toLowerCase() === nome.toLowerCase(),
  );
  if (achada) return String(achada.id);

  const criada = await ac("tags", {
    method: "POST",
    body: JSON.stringify({
      tag: { tag: nome, tagType: "contact", description: "Criada pelo Sistema Regra 3" },
    }),
  });
  return String(criada.tag.id);
}

async function aplicarTag(ac: AC, contatoId: string, tagId: string) {
  try {
    await ac("contactTags", {
      method: "POST",
      body: JSON.stringify({ contactTag: { contact: contatoId, tag: tagId } }),
    });
  } catch (e) {
    // 422 aqui é "esse contato já tem essa tag" — não é problema.
    if (!(e instanceof ErroAC && e.status === 422)) throw e;
  }
}

async function inscreverNaLista(ac: AC, contatoId: string, listaId: string) {
  await ac("contactLists", {
    method: "POST",
    body: JSON.stringify({
      contactList: { list: listaId, contact: contatoId, status: 1 }, // 1 = inscrito
    }),
  });
}

// ── Handler ───────────────────────────────────────────────────────────────

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const url = Deno.env.get("SUPABASE_URL")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const admin = createClient(url, serviceKey);

    // Só o próprio sistema (service_role) ou um admin logado sincroniza contato.
    // A chamada interna manda a própria service key: nas chaves novas do
    // Supabase (`sb_secret_…`) ela não é JWT, então o papel não vem no token e
    // a comparação direta com o segredo é o que reconhece o sistema.
    const token = (req.headers.get("Authorization") ?? "").replace("Bearer ", "");
    let autorizado = token === serviceKey || papelDoToken(token) === "service_role";
    if (!autorizado) {
      const { data: caller } = await admin.auth.getUser(token);
      if (!caller?.user) return json({ error: "Não autenticado" }, 401);
      const { data: papeis } = await admin
        .schema("calendario").from("user_roles")
        .select("role").eq("user_id", caller.user.id).eq("role", "admin");
      autorizado = (papeis?.length ?? 0) > 0;
    }
    if (!autorizado) return json({ error: "Sem permissão" }, 403);

    const body = await req.json().catch(() => ({}));
    const email = String(body.email ?? "").trim().toLowerCase();
    if (!email) return json({ error: "E-mail obrigatório" }, 400);

    // Contas fictícias de teste não vão para a base de marketing.
    if (email.endsWith("@teste.local")) {
      return json({ ok: true, pulado: "email_de_teste" });
    }

    const base = Deno.env.get("AC_API_URL");
    const chave = Deno.env.get("AC_API_KEY");
    if (!base || !chave) return json({ ok: true, pulado: "nao_configurado" });

    const ac = clienteAC(base, chave);
    const contatoId = await sincronizarContato(ac, {
      email,
      nome: body.nome ? String(body.nome) : undefined,
      telefone: body.telefone ? String(body.telefone) : undefined,
    });

    const tags: string[] = Array.isArray(body.tags) && body.tags.length > 0
      ? body.tags.map(String)
      : [Deno.env.get("AC_TAG_BOAS_VINDAS") ?? "novo-usuario"];
    for (const nome of tags) {
      await aplicarTag(ac, contatoId, await idDaTag(ac, nome));
    }

    const lista = Deno.env.get("AC_LIST_ID");
    if (lista) await inscreverNaLista(ac, contatoId, lista);

    return json({ ok: true, contato_id: contatoId, tags });
  } catch (e) {
    const msg = e instanceof ErroAC ? `ActiveCampaign: ${e.message}` : String((e as Error)?.message ?? e);
    return json({ error: msg }, 502);
  }
});
