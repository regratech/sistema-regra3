// Edge Function: criar-membro
//
// Dá acesso a um membro já cadastrado na equipe: CONVITE POR E-MAIL, sem senha.
// Pedido do dono de 07/10/2026: "não quero ninguém criando senha, nem dono de
// buffet nem adm". Até essa data quem clicava digitava a senha do membro e a
// conta nascia pronta; agora o Supabase manda o convite e a própria pessoa
// escolhe a senha ao abrir o link, como no Novo usuário (criar-usuario).
// O campo `password` que o site antigo ainda manda é IGNORADO.
//
// O CAMINHO, nesta ordem:
//   1. quem chama, o membro e a permissão (admin, ou o dono do membro com a
//      própria conta livre);
//   2. o buffet não pode estar bloqueado nem em exclusão, o membro não pode
//      já ter login e precisa ter e-mail;
//   3. o endereço é conferido ANTES do convite (formato, domínio no DNS e
//      lista de bloqueio), como no criar-usuario; o bloqueio vira linha
//      "bloqueado" na subaba Enviados, com quem clicou;
//   4. o convite (`inviteUserByEmail`) com `precisa_definir_senha`, que trava a
//      conta na tela de senha até a pessoa escolher a dela. O e-mail sai pelo
//      gancho de envio do Auth (email-auth-hook), modelo "convite";
//   5. a RPC `calendario.membro_vincular_login` grava o login no membro, com o
//      papel inicial editor (o papel passa a ser do servidor; a tela não chama
//      mais o setMemberRole). Se ela falhar, a conta do convite é desfeita.
// Nada vai para o ActiveCampaign: o convite é o e-mail de boas-vindas.
//
// POST { "member_id": "uuid", "redirect_to": "https://... opcional" }.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient, type SupabaseClient } from "jsr:@supabase/supabase-js@2";
import {
  checarEnderecos,
  marcarQuemDisparou,
  PREFIXO_DE_BLOQUEIO,
  registrarEnvio,
  validarEndereco,
  type MotivoDeBloqueio,
} from "../_shared/email.ts";
import {
  contaBloqueada,
  contaJaExiste,
  contaNaoExiste,
  cors,
  ehAdmin,
  ehUuid,
  enderecoDoConvite,
  erro,
  erroBanco,
  json,
  lerCorpo,
  metodoInvalido,
  naoAutenticado,
  paraOLog,
  pedidoInvalido,
  quemChama,
  respostaDaRpc,
  resultadoDaRpc,
} from "../_shared/conta-admin.ts";

/** Teto do DNS e da lista de bloqueio. Quem clicou está olhando; falha deixa passar. */
const TEMPO_DAS_CHECAGENS_MS = 3_000;

/** A frase do erro do Auth no convite que não é bloqueio nem conta repetida. */
function traduzConvite(msg: string): string {
  const m = (msg || "").toLowerCase();
  if (m.includes("rate") || m.includes("limit")) {
    return "Limite de e-mails atingido. Aguarde alguns minutos e tente de novo.";
  }
  if (m.includes("redirect")) {
    return "Endereço de volta não autorizado no Supabase (Authentication, URL Configuration).";
  }
  if (m.includes("email")) return "E-mail inválido.";
  return "Não foi possível enviar o convite agora. Tente de novo.";
}

/** Desfaz a conta do convite quando o vínculo com o membro não foi gravado. */
async function desfazerConta(admin: SupabaseClient, userId: string): Promise<void> {
  try {
    const { error } = await admin.auth.admin.deleteUser(userId);
    if (error && !contaNaoExiste(error)) {
      console.error("criar-membro: a conta do convite não foi desfeita:", paraOLog(error));
    }
  } catch (e) {
    console.error("criar-membro: a conta do convite não foi desfeita:", paraOLog(e));
  }
}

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
    const memberId = corpo.member_id;

    // 1. O membro e quem pode convidar.
    const { data: membro, error: mErr } = await admin.schema("calendario").from("members")
      .select("id, owner_id, member_user_id, name, email")
      .eq("id", memberId)
      .maybeSingle();
    if (mErr) {
      console.error("criar-membro: membro não lido:", paraOLog(mErr));
      return erroBanco();
    }
    if (!membro) return erro(404, "nao_encontrado", "Membro não encontrado.");

    const souAdmin = await ehAdmin(admin, quem.id);
    if (!souAdmin && membro.owner_id !== quem.id) {
      return erro(403, "sem_permissao", "Sem permissão para mexer na equipe deste buffet.");
    }
    if (!souAdmin && (await contaBloqueada(admin, quem.id)) !== null) {
      return erro(403, "conta_bloqueada", "Esta conta está bloqueada.");
    }

    // 2. O buffet e o membro.
    if ((await contaBloqueada(admin, membro.owner_id)) === "buffet") {
      return erro(409, "buffet_bloqueado", "O buffet está bloqueado. Ative o buffet antes de convidar alguém da equipe.");
    }
    if (membro.member_user_id) return erro(409, "ja_tem_login", "Este membro já tem login.");
    const cadastrado = String(membro.email ?? "").trim();
    if (!cadastrado) return erro(400, "sem_email", "Cadastre um e-mail para o membro antes de convidar.");

    // 3. O endereço, sem rede e depois com o DNS e a lista de bloqueio.
    const endereco = validarEndereco(cadastrado);
    if (!endereco.ok) {
      return json({ error: endereco.mensagem, codigo: endereco.motivo, sugestao: endereco.sugestao ?? null }, 400);
    }
    const email = endereco.email;
    const nome = String(membro.name ?? "").trim();

    const checagem = (await checarEnderecos(admin, [email], { tempoMs: TEMPO_DAS_CHECAGENS_MS })).get(email);
    if (checagem && !checagem.ok) {
      const codigo: MotivoDeBloqueio = checagem.codigo;
      console.error(`criar-membro: bloqueado (${codigo})`);
      await registrarEnvio(admin, {
        para: email,
        para_nome: nome || null,
        modelo: "convite",
        origem: "convite_usuario",
        tipo_auth: "invite",
        disparado_por: quem.id,
        situacao: "bloqueado",
        erro: checagem.mensagem,
        motivo_codigo: codigo,
        link_tipo: "convite",
      });
      return json({ error: checagem.mensagem, codigo, sugestao: checagem.sugestao ?? null }, 400);
    }

    // 4. O convite.
    const redirectTo = enderecoDoConvite(
      Deno.env.get("APP_URL") ?? "https://regramais.regra3.com.br",
      corpo.redirect_to,
    );
    // `desde` marca o instante do pedido, com folga para relógio: é por ele que
    // a linha da auditoria gravada pelo gancho é achada logo depois do convite.
    const desde = new Date(Date.now() - 5_000).toISOString();
    const { data: convidado, error: invErr } = await admin.auth.admin.inviteUserByEmail(email, {
      data: { nome: nome || email, app: "calendario", precisa_definir_senha: true },
      redirectTo,
    });
    if (invErr || !convidado?.user?.id) {
      const bruta = String(invErr?.message ?? "");
      // O gancho barrou o convite: a linha "bloqueado" que ele gravou ganha
      // quem clicou, e a frase dele vai como veio.
      if (bruta.startsWith(PREFIXO_DE_BLOQUEIO)) {
        await marcarQuemDisparou(admin, {
          para: email, origem: "convite_usuario", disparadoPor: quem.id, desde,
        });
        return json({ error: bruta.slice(PREFIXO_DE_BLOQUEIO.length), codigo: "envio_bloqueado", bloqueado: true }, 400);
      }
      if (contaJaExiste(invErr)) {
        return erro(409, "conta_existe", "Já existe uma conta com esse e-mail. Use outro e-mail para este membro.");
      }
      console.error("criar-membro: convite recusado pelo Auth:", paraOLog(invErr));
      return erro(400, "convite_falhou", traduzConvite(bruta));
    }
    const novoId = convidado.user.id;

    // Quem clicou, na linha que o gancho gravou. Nunca derruba o convite.
    await marcarQuemDisparou(admin, {
      para: email, origem: "convite_usuario", disparadoPor: quem.id, desde,
    });

    // 5. O login no membro. Se falhar, desfaz a conta: melhor não existir do
    // que existir solta, sem membro.
    const { data: vinculo, error: vErr } = await admin.schema("calendario").rpc("membro_vincular_login", {
      p_member_id: memberId, p_user_id: novoId, p_por: quem.id,
    });
    if (vErr) console.error("criar-membro: membro_vincular_login falhou:", paraOLog(vErr));
    const r = vErr ? null : resultadoDaRpc(vinculo);
    if (!r || !r.ok) {
      await desfazerConta(admin, novoId);
      return r ? respostaDaRpc(r) ?? erroBanco() : erroBanco();
    }

    return json({
      ok: true,
      member_user_id: novoId,
      papel: typeof r.papel === "string" && r.papel ? r.papel : "editor",
      convite: "enviado",
    });
  } catch (e) {
    console.error("criar-membro:", paraOLog(e));
    return erroBanco();
  }
});
