// Edge Function: guru-webhook
//
// A porta de entrada das vendas do Digital Manager Guru. Ela faz UMA coisa:
// valida, poda e grava o evento na fila (`calendario.guru_eventos`). Não decide
// nada, não cria conta, não manda e-mail, e não conhece o token de API do Guru.
//
// Por que tão pouco: se a taxa de falha deste endpoint subir, **o Guru desativa
// o webhook sozinho** e TODAS as vendas param de provisionar, em silêncio. É o
// incidente mais caro possível. Um INSERT com `on conflict do nothing` é o
// menor código que se consegue escrever aqui, e é por isso que ele é o único.
// Quem decide é a `guru-processador`, e um erro dela custa um reprocessamento.
//
// Por isso também a resposta é 200 sempre que o segredo confere — inclusive
// para duplicata, status que ignoramos e produto desconhecido. "Não me
// interessa" não é falha de entrega.
//
// AUTENTICAÇÃO — o segredo mora NA URL, e não há alternativa.
//
// Conferido na documentação do Guru (Configurações → Webhooks → Vendas): o
// formulário de webhook tem Nome, URL, envios simultâneos, status e filtro por
// produto/marketplace. Só isso. **Não existe campo de header customizado nem
// assinatura HMAC.** Então a única forma de o Guru provar quem é ao chamar é a
// própria URL carregar um segredo nosso:
//
//     https://<projeto>.supabase.co/functions/v1/guru-webhook/<GURU_URL_SLUG>
//
// Duas consequências que valem registrar:
//   • Esta função precisa ser PÚBLICA (verify_jwt = false). Não é preguiça: o
//     Guru não tem onde colocar a chave anônima que o gateway do Supabase pede.
//   • Segredo em URL vaza mais fácil que header (log de proxy, histórico). Por
//     isso ele é longo, aleatório, e NÃO é a última linha de defesa: quem
//     impede acesso indevido de verdade é a conferência da venda na API do
//     Guru, feita pela processadora antes de provisionar. Ver docs/GURU.md,
//     decisão 3. O aceite do header `x-guru-secret` fica como porta alternativa
//     caso o Guru passe a oferecer isso.
//
// Segredos (Supabase → Edge Functions → Secrets):
//   GURU_URL_SLUG                OBRIGATÓRIO — o segredo que vai no fim da URL
//   GURU_DOC_PEPPER              obrigatório — tempera o hash do CPF
//   GURU_ACCOUNT_TOKEN           OPCIONAL — só ligue depois de confirmar, num
//                                POST real, que o campo `api_token` vem e com
//                                qual valor. Ver o passo 2 lá embaixo
//   GURU_ACCOUNT_TOKEN_ANTERIOR  opcional — rotação sem janela de falha
//   GURU_PROCESSADOR_SECRET      opcional — empurra a fila logo após gravar
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-guru-secret",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });
}

/** Comparação em tempo constante — o mesmo helper do agente de WhatsApp. */
function segredoConfere(recebido: string, esperado: string): boolean {
  const enc = new TextEncoder();
  const a = enc.encode(recebido);
  const b = enc.encode(esperado);
  if (a.length !== b.length) return false;
  let diferenca = 0;
  for (let i = 0; i < a.length; i++) diferenca |= a[i] ^ b[i];
  return diferenca === 0;
}

const texto = (v: unknown): string | null => {
  const s = v == null ? "" : String(v).trim();
  return s ? s : null;
};

const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : {};

async function sha256(valor: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(valor));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * O que sobra do payload.
 *
 * ALLOWLIST, não blocklist: o que não está aqui não entra no banco. IP, user
 * agent, JA4, cookies de anúncio do Facebook e do Google, endereço completo e
 * dados de cartão ficam de fora — não servem para liberar acesso e virariam
 * passivo de LGPD guardado para sempre. Blocklist erraria no primeiro campo
 * novo que o Guru inventasse.
 */
function podar(corpo: Record<string, unknown>): Record<string, unknown> {
  const contato = obj(corpo.contact);
  const produto = obj(corpo.product);
  const oferta = obj(produto.offer);
  const assinatura = obj(corpo.subscription);
  const pagamento = obj(corpo.payment);
  const datas = obj(corpo.dates);
  const extras = obj(corpo.extras);

  const itens = Array.isArray(corpo.items)
    ? corpo.items.map((i) => {
        const p = obj(obj(i).product ?? i);
        return {
          internal_id: texto(p.internal_id),
          name: texto(p.name),
          offer: texto(obj(p.offer).id),
        };
      })
    : [];

  return {
    id: texto(corpo.id),
    status: texto(corpo.status),
    webhook_type: texto(corpo.webhook_type),
    contact: {
      name: texto(contato.name),
      email: texto(contato.email),
      phone_local_code: texto(contato.phone_local_code),
      phone_number: texto(contato.phone_number),
      // `doc` NÃO entra: sai daqui só como hash, no campo próprio.
    },
    product: {
      internal_id: texto(produto.internal_id),
      name: texto(produto.name),
      type: texto(produto.type),
      offer: { id: texto(oferta.id), name: texto(oferta.name) },
    },
    items: itens,
    subscription: {
      id: texto(assinatura.id),
      subscription_code: texto(assinatura.subscription_code),
      last_status: texto(assinatura.last_status),
      charged_every_days: assinatura.charged_every_days ?? null,
      trial_days: assinatura.trial_days ?? null,
      cycle: assinatura.cycle ?? assinatura.charges ?? null,
    },
    payment: {
      method: texto(pagamento.method),
      total: pagamento.total ?? null,
      marketplace_name: texto(pagamento.marketplace_name),
    },
    dates: {
      created_at: datas.created_at ?? null,
      ordered_at: datas.ordered_at ?? null,
      confirmed_at: datas.confirmed_at ?? null,
      updated_at: datas.updated_at ?? null,
      canceled_at: datas.canceled_at ?? null,
      refunded_at: datas.refunded_at ?? null,
      warranty_until: datas.warranty_until ?? null,
    },
    extras: {
      accepted_terms_url: texto(extras.accepted_terms_url),
      accepted_privacy_policy_url: texto(extras.accepted_privacy_policy_url),
    },
  };
}

/** O carimbo DO GURU, que é o que ordena os eventos — não a hora de chegada. */
function carimbo(datas: Record<string, unknown>): string | null {
  for (const k of ["canceled_at", "refunded_at", "confirmed_at", "updated_at", "created_at", "ordered_at"]) {
    const v = texto(datas[k]);
    if (!v) continue;
    const t = new Date(v);
    if (!Number.isNaN(t.getTime())) return t.toISOString();
  }
  return null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });

  // GET responde 200 de propósito: é o "estou vivo".
  //
  // Painel de webhook costuma validar a URL com um GET antes de deixar salvar,
  // e 405 pode ser lido como endereço inválido. Também serve para quem colar a
  // URL no navegador conferir que chegou no lugar certo.
  //
  // A resposta é a MESMA com slug certo ou errado — não confirma nem desmente o
  // segredo. E não faz nada: não grava, não empurra fila, não devolve dado.
  if (req.method === "GET") {
    return json({ ok: true, servico: "guru-webhook", aceita: "POST" });
  }

  if (req.method !== "POST") return json({ erro: "Método não suportado" }, 405);

  try {
    // ── 1. O segredo nosso ────────────────────────────────────────────────
    const slugEsperado = Deno.env.get("GURU_URL_SLUG") ?? "";
    const doHeader = req.headers.get("x-guru-secret") ?? "";
    const daUrl = new URL(req.url).pathname.split("/").filter(Boolean).pop() ?? "";

    if (!slugEsperado) {
      // Sem segredo configurado o endpoint seria aberto. Recusar é o certo, e
      // 503 (e não 4xx) porque o Guru precisa RETENTAR depois do conserto —
      // alguns 4xx suprimem a reentrega e a venda se perderia em silêncio.
      console.error("GURU_URL_SLUG não configurado");
      return json({ erro: "Integração não configurada" }, 503);
    }
    if (!segredoConfere(doHeader, slugEsperado) && !segredoConfere(daUrl, slugEsperado)) {
      return json({ erro: "não autorizado" }, 401);
    }

    const corpo = obj(await req.json().catch(() => ({})));

    // ── 2. O token que o Guru manda no corpo — camada OPCIONAL ────────────
    //
    // O formulário de webhook do Guru não tem campo de header nem de segredo:
    // só nome, URL, envios simultâneos, status e filtro. Por isso o segredo do
    // passo 1 (na URL) é a autenticação de verdade, e esta camada aqui é
    // reforço.
    //
    // E ela é opcional DE PROPÓSITO. Enquanto ninguém tiver visto um POST real
    // desta conta, exigir o `api_token` seria apostar a integração inteira numa
    // suposição: se o campo não vier, ou vier diferente do esperado, TODA venda
    // seria recusada com 401 e nenhuma provisionaria — falha total e silenciosa,
    // com o cliente pagando e não recebendo.
    //
    // Então: se GURU_ACCOUNT_TOKEN não estiver configurado, a camada não roda.
    // Se estiver e o corpo trouxer um token DIFERENTE, recusa (é sinal de
    // origem errada). Se estiver e o corpo não trouxer token nenhum, aceita e
    // registra — o segredo da URL já provou de onde veio.
    const tokenEsperado = Deno.env.get("GURU_ACCOUNT_TOKEN") ?? "";
    if (tokenEsperado) {
      const tokenRecebido = String(corpo.api_token ?? "");
      const tokenAnterior = Deno.env.get("GURU_ACCOUNT_TOKEN_ANTERIOR") ?? "";
      if (!tokenRecebido) {
        console.error("guru-webhook: POST sem api_token no corpo — conferir o formato do payload");
      } else if (!segredoConfere(tokenRecebido, tokenEsperado)
                 && !(tokenAnterior && segredoConfere(tokenRecebido, tokenAnterior))) {
        return json({ erro: "não autorizado" }, 401);
      }
    }

    // O api_token vale pela conta Guru INTEIRA: sai da memória antes de
    // qualquer log ou gravação. Nada abaixo daqui pode enxergá-lo.
    delete (corpo as Record<string, unknown>).api_token;

    // ── 3. Poda e derivados ───────────────────────────────────────────────
    const limpo = podar(corpo);
    const contato = obj(limpo.contact);
    const produto = obj(limpo.product);
    const assinatura = obj(limpo.subscription);
    const datas = obj(limpo.dates);

    const pepper = Deno.env.get("GURU_DOC_PEPPER") ?? "";
    const docBruto = String(obj(corpo.contact).doc ?? "").replace(/\D/g, "");
    // Sem pepper o hash de um CPF é quebrável por força bruta em segundos (são
    // 10^11 possibilidades). Sem ele configurado, não guardamos nada.
    const docHash = docBruto && pepper ? await sha256(`${docBruto}:${pepper}`) : null;

    const tipo = texto(limpo.webhook_type) ?? "transaction";
    const objetoId = tipo === "subscription"
      ? (texto(assinatura.id) ?? texto(limpo.id))
      : texto(limpo.id);
    const status = (texto(limpo.status) ?? "").toLowerCase();
    const ciclo = assinatura.cycle == null ? "0" : String(assinatura.cycle);

    // Chave de idempotência DE NEGÓCIO. O identificador que o Guru manda no
    // cabeçalho de cada disparo é gerado a CADA envio — retentativa e reenvio
    // manual chegam com id novo, e ancorar nele produziria dois convites (o
    // segundo invalidando o link do primeiro, que é o que o cliente abre).
    const eventoChave = [tipo, objetoId ?? "sem-objeto", status || "sem-status", ciclo].join(":");

    // ── 4. Grava e responde ───────────────────────────────────────────────
    const url = Deno.env.get("SUPABASE_URL")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const admin = createClient(url, serviceKey);

    const { error } = await admin.schema("calendario").from("guru_eventos").insert({
      evento_chave: eventoChave,
      request_id: req.headers.get("x-request-id"),
      webhook_type: tipo,
      status_guru: status || null,
      transacao_id: texto(limpo.id),
      assinatura_id: texto(assinatura.id),
      ciclo,
      produto_id: texto(produto.internal_id),
      produto_nome: texto(produto.name),
      oferta_id: texto(obj(produto.offer).id),
      contato_email: texto(contato.email),
      contato_nome: texto(contato.name),
      contato_doc_hash: docHash,
      carimbo_origem: carimbo(datas),
      confirmado_em: datas.confirmed_at ?? null,
      garantia_ate: datas.warranty_until ?? null,
      aceite_termos_url: texto(obj(limpo.extras).accepted_terms_url),
      aceite_privacidade_url: texto(obj(limpo.extras).accepted_privacy_policy_url),
      payload: limpo,
      origem_dados: "corpo",
      situacao: "pendente",
    });

    // Violação de chave única = o mesmo evento de novo. Isso é SUCESSO: a fila
    // já tem o que precisa, e responder erro faria o Guru retentar para sempre.
    const duplicado = error?.code === "23505";
    if (error && !duplicado) {
      // Aqui sim é falha nossa de verdade: 500 para o Guru reentregar. É o
      // único caminho deste arquivo que devolve erro depois de autenticar.
      console.error("guru-webhook: falha ao gravar", error.message);
      return json({ erro: "não foi possível registrar" }, 500);
    }

    // Empurra a fila sem segurar a resposta. Se falhar, o evento espera o
    // próximo empurrão (outra venda ou a tela de Ofertas ao salvar): não há
    // rotina periódica.
    const segredoProc = Deno.env.get("GURU_PROCESSADOR_SECRET");
    if (!duplicado && segredoProc) {
      EdgeRuntime.waitUntil(
        fetch(`${url}/functions/v1/guru-processador`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${serviceKey}`,
            "Content-Type": "application/json",
            "x-guru-secret": segredoProc,
          },
          body: JSON.stringify({ modo: "processar" }),
          signal: AbortSignal.timeout(20_000),
        }).catch((e) => console.error("empurrão da fila falhou:", String(e))),
      );
    }

    return json({ ok: true, duplicado });
  } catch (e) {
    console.error("guru-webhook:", String((e as Error)?.message ?? e));
    return json({ erro: "erro interno" }, 500);
  }
});
