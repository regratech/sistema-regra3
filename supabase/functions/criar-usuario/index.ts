// Edge Function: criar-usuario
//
// Cria a conta de um novo cliente (dono/buffet) a partir do painel do admin.
// Ninguém digita senha aqui: o Supabase manda um e-mail de convite e a própria
// pessoa escolhe a senha ao abrir o link. O e-mail de boas-vindas deste fluxo
// sai pelo Auth, nunca pela automação do ActiveCampaign: o link é credencial de
// uso único e não pode passar por ferramenta de marketing. Com o gancho de envio
// do Auth ligado (Edge Function email-auth-hook), ele sai do modelo "convite"
// de Configurações, E-mails, e vira linha na subaba Enviados; com o gancho
// desligado, sai pelo SMTP do Supabase (template "Invite user").
//
// O grupo de acesso é OBRIGATÓRIO: é ele que define o que o cliente enxerga.
// Criar conta sem grupo deixaria a pessoa caindo no grupo padrão sem decisão
// consciente de quem cadastrou.
//
// O ENDEREÇO É CONFERIDO ANTES DO CONVITE (pedido do dono em 15/09/2026: evitar
// e-mail que volta): formato e erro de digitação, domínio no DNS e lista de
// bloqueio. O gancho confere de novo, mas lá o bloqueio desfaz o convite com uma
// mensagem curta; aqui o admin recebe o motivo inteiro, com a sugestão do
// endereço certo, e nada chega ao Auth. O bloqueio vira linha "bloqueado" na
// subaba Enviados, com quem clicou.
//
// Autorização: SOMENTE admin.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import {
  checarEnderecos,
  marcarQuemDisparou,
  PREFIXO_DE_BLOQUEIO,
  registrarEnvio,
  validarEndereco,
  type MotivoDeBloqueio,
} from "../_shared/email.ts";

/** Teto do DNS e da lista de bloqueio. O admin está olhando; falha deixa passar. */
const TEMPO_DAS_CHECAGENS_MS = 3_000;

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

function traduz(msg: string): string {
  // O bloqueio do gancho de envio já vem em português e com o motivo. Sem isto,
  // "não recebe e-mail" caía no teste de "email" e virava "E-mail inválido.".
  if ((msg || "").startsWith(PREFIXO_DE_BLOQUEIO)) return msg.slice(PREFIXO_DE_BLOQUEIO.length);
  const m = (msg || "").toLowerCase();
  if (m.includes("already") && (m.includes("regist") || m.includes("exist"))) {
    return "Já existe uma conta com esse e-mail.";
  }
  if (m.includes("rate") || m.includes("limit")) {
    return "Limite de e-mails atingido. Aguarde alguns minutos e tente de novo.";
  }
  if (m.includes("redirect")) {
    return "URL de redirecionamento não autorizada no Supabase (Authentication → URL Configuration).";
  }
  if (m.includes("email")) return "E-mail inválido.";
  return msg || "Erro ao criar o usuário.";
}

/**
 * Mantém a base do ActiveCampaign em dia com o contato novo. Tag diferente da
 * de boas-vindas de propósito: quem dá as boas-vindas aqui é o convite, e dois
 * e-mails para a mesma pessoa só confundem. Falha aqui nunca derruba a criação.
 */
async function sincronizarContato(
  url: string, serviceKey: string, dados: { email: string; nome?: string },
): Promise<string | null> {
  try {
    const resp = await fetch(`${url}/functions/v1/activecampaign-contato`, {
      method: "POST",
      headers: { Authorization: `Bearer ${serviceKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ ...dados, tags: ["novo-buffet"] }),
      signal: AbortSignal.timeout(12_000),
    });
    const corpo = await resp.json().catch(() => ({}));
    if (!resp.ok) return String(corpo?.error ?? `HTTP ${resp.status}`);
    return null;
  } catch (e) {
    return String((e as Error)?.message ?? e);
  }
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

    const { data: roleRows } = await admin
      .schema("calendario").from("user_roles")
      .select("role").eq("user_id", caller.user.id).eq("role", "admin");
    if ((roleRows?.length ?? 0) === 0) return json({ error: "Apenas admin" }, 403);

    const body = await req.json().catch(() => ({}));
    const nome = String(body.name ?? "").trim();
    const email = String(body.email ?? "").trim().toLowerCase();
    const grupoId = String(body.group_id ?? "").trim();

    // Para onde o link do e-mail leva. O app manda a própria origem, mas em
    // desenvolvimento isso seria `http://localhost:...` — e um cliente real
    // receberia um link que não abre na máquina dele. Só aceitamos https;
    // fora isso vale APP_URL (segredo da função).
    //
    // `tipo=convite` vai na query porque a query sobrevive ao redirecionamento
    // de erro do Supabase (link vencido ou já aberto pela prévia do e-mail) e o
    // hash com `type=invite` não. Sem ela, o convidado que abria um link vencido
    // lia o recado de recuperação de senha. Entra aqui, e não só no app, para
    // valer também com a versão do site que ainda não manda o parâmetro.
    //
    // `origem=convite_usuario` é o rótulo da subaba Enviados: o gancho de envio
    // do Auth lê a origem deste endereço (o Auth não repassa quem pediu). A tela
    // /redefinir-senha ignora o parâmetro.
    const appUrl = (Deno.env.get("APP_URL") ?? "https://regramais.regra3.com.br").replace(/\/+$/, "");
    const pedido = String(body.redirect_to ?? "").trim();
    let redirectTo = `${appUrl}/redefinir-senha?tipo=convite&origem=convite_usuario`;
    if (pedido.startsWith("https://")) {
      try {
        const destino = new URL(pedido);
        destino.searchParams.set("tipo", "convite");
        destino.searchParams.set("origem", "convite_usuario");
        redirectTo = destino.toString();
      } catch {
        /* endereço malformado: fica o padrão */
      }
    }

    // O endereço sem rede, com o motivo e a sugestão do certo (gmial.com vira
    // "você quis dizer gmail.com?"). Nada é registrado ainda: sem nome e sem
    // grupo conferidos, isto é um formulário mal preenchido, não um envio.
    const endereco = validarEndereco(email);
    if (!endereco.ok) {
      return json({ error: endereco.mensagem, codigo: endereco.motivo, sugestao: endereco.sugestao ?? null }, 400);
    }
    if (nome.length > 100) return json({ error: "Nome muito longo." }, 400);
    if (!grupoId) return json({ error: "Escolha o grupo de acesso." }, 400);

    // O grupo tem que existir de verdade — id inválido viraria conta sem acesso.
    const { data: grupo, error: gErr } = await admin
      .schema("calendario").from("access_groups")
      .select("id, name").eq("id", grupoId).maybeSingle();
    if (gErr) return json({ error: gErr.message }, 500);
    if (!grupo) return json({ error: "Grupo de acesso não encontrado." }, 400);

    // O domínio no DNS e a lista de bloqueio, logo antes do convite: é ele que
    // cria a conta e gasta um e-mail da cota.
    const checagem = (await checarEnderecos(admin, [email], { tempoMs: TEMPO_DAS_CHECAGENS_MS })).get(email);
    if (checagem && !checagem.ok) {
      const codigo: MotivoDeBloqueio = checagem.codigo;
      console.error(`criar-usuario: bloqueado (${codigo})`);
      await registrarEnvio(admin, {
        para: email,
        para_nome: nome || null,
        modelo: "convite",
        origem: "convite_usuario",
        tipo_auth: "invite",
        disparado_por: caller.user.id,
        situacao: "bloqueado",
        erro: checagem.mensagem,
        motivo_codigo: codigo,
        link_tipo: "convite",
      });
      return json({ error: checagem.mensagem, codigo, sugestao: checagem.sugestao ?? null }, 400);
    }

    // `desde` marca o instante do pedido, com folga para relógio: é por ele que
    // a linha da auditoria gravada pelo gancho é achada logo depois do convite.
    const desde = new Date(Date.now() - 5_000).toISOString();

    // Convite: cria a conta e manda o e-mail com o link para a pessoa definir a
    // senha. `app: 'calendario'` mantém o padrão das outras contas do sistema.
    // `precisa_definir_senha` é o que trava a conta na tela de senha: a sessão
    // criada pelo link do convite é válida, então sem essa marca a pessoa
    // entraria no sistema sem nunca ter escolhido uma senha. O app limpa a
    // marca junto com o `updateUser({ password })`.
    const { data: convidado, error: invErr } = await admin.auth.admin.inviteUserByEmail(email, {
      data: { nome: nome || email, app: "calendario", precisa_definir_senha: true },
      redirectTo,
    });
    if (invErr || !convidado?.user) {
      const bruta = invErr?.message ?? "";
      // O gancho barrou o convite (o DNS dele respondeu diferente do daqui, ou o
      // endereço entrou na lista neste meio tempo). A linha "bloqueado" que ele
      // gravou ganha quem clicou, como no convite que sai.
      if (bruta.startsWith(PREFIXO_DE_BLOQUEIO)) {
        await marcarQuemDisparou(admin, {
          para: email, origem: "convite_usuario", disparadoPor: caller.user.id, desde,
        });
        return json({ error: traduz(bruta), bloqueado: true }, 400);
      }
      return json({ error: traduz(bruta) }, 400);
    }

    const novoId = convidado.user.id;

    // Quem clicou, na linha que o gancho gravou (ele não sabe quem foi). Com o
    // gancho desligado não há linha e nada acontece. Nunca derruba a criação.
    await marcarQuemDisparou(admin, {
      para: email, origem: "convite_usuario", disparadoPor: caller.user.id, desde,
    });

    // Vínculo com o grupo. Se falhar, desfaz a conta: melhor não existir do que
    // existir com acesso indefinido.
    //
    // INSERT puro, não upsert: a conta acabou de ser criada nesta requisição,
    // então nunca existe vínculo anterior — o `onConflict: "user_id"` nunca
    // teve o que resolver aqui. E ele passaria a ser um problema: quando
    // `user_access_groups` virar muitos-para-muitos (um usuário com vários
    // grupos que se somam), some o índice único em `user_id` sozinho e o
    // upsert falha com 42P10, derrubando a criação de conta na linha de baixo.
    // Assim esta função atravessa a migração sem janela de quebra.
    const { error: vincErr } = await admin
      .schema("calendario").from("user_access_groups")
      .insert({ user_id: novoId, group_id: grupoId });
    if (vincErr) {
      await admin.auth.admin.deleteUser(novoId);
      return json({ error: `Conta não criada: ${vincErr.message}` }, 500);
    }

    // O trigger já provisionou o perfil com o metadata; garante nome/e-mail
    // caso o convite tenha chegado antes do metadata (idempotente).
    await admin.schema("calendario").from("profiles")
      .update({ name: nome || null, email }).eq("user_id", novoId);

    const avisoAC = await sincronizarContato(url, serviceKey, { email, nome });
    if (avisoAC) console.error("activecampaign-contato falhou:", avisoAC);

    return json({ ok: true, user_id: novoId, grupo: grupo.name, aviso_contato: avisoAC });
  } catch (e) {
    return json({ error: String((e as Error)?.message ?? e) }, 500);
  }
});
