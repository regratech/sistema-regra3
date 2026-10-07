// Edge Function: situacao-buffet
//
// Bloquear, ativar, excluir e desfazer a exclusão de um buffet (Configurações,
// Usuários). Pedido do dono de 07/10/2026; decisões:
//   . bloquear tira o acesso do dono e de toda a equipe sem apagar nada;
//     ativar devolve tudo como estava (quem foi bloqueado um a um continua);
//   . excluir bloqueia na hora e marca o buffet "em exclusão" por 30 dias; até
//     lá desfazer devolve o buffet ativo. Depois do prazo quem apaga de vez é o
//     agendador (função apagar-buffets-vencidos), nunca esta função;
//   . o buffet do admin e a própria conta de quem chama nunca são bloqueados
//     nem excluídos (conferido pela RPC).
//
// O CAMINHO: a RPC `calendario.buffet_definir_situacao` (só service_role)
// confere as regras, muda o estado, grava o rastro em acesso_conta_log e
// devolve as contas a banir ou a liberar. Só DEPOIS vem o Auth: se o ban
// falhar, a conta já está fora pelo banco e repetir a ação tenta de novo
// (a RPC devolve a lista também quando o buffet já estava no estado pedido).
//
// Autorização: SOMENTE o admin do sistema (linha 'admin' em
// calendario.user_roles), conferido aqui e de novo dentro da RPC.
//
// POST { "owner_id": "uuid", "acao": "bloquear" | "ativar" | "excluir" |
// "desfazer_exclusao", "confirmar": true }. `confirmar` só é exigido em excluir.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import {
  banir,
  cors,
  desbanir,
  ehAdmin,
  ehUuid,
  erro,
  erroBanco,
  idsUnicos,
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

const ACOES = ["bloquear", "ativar", "excluir", "desfazer_exclusao"];

const AVISO = {
  bloqueio: "O buffet foi bloqueado, mas algumas contas ainda conseguem renovar o login. Tente de novo.",
  ativacao: "O buffet foi ativado, mas algumas contas continuam sem conseguir entrar. Tente ativar de novo.",
};

/** Bloquear e excluir banem; ativar e desfazer liberam. */
function bloqueia(acao: string): boolean {
  return acao === "bloquear" || acao === "excluir";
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
    if (!corpo || !ehUuid(corpo.owner_id) || typeof corpo.acao !== "string") return pedidoInvalido();
    const ownerId = corpo.owner_id;
    const acao = corpo.acao;

    if (!(await ehAdmin(admin, quem.id))) {
      return erro(403, "apenas_admin", "Apenas o administrador pode fazer isso.");
    }
    if (!ACOES.includes(acao)) return erro(400, "acao_invalida", "Ação desconhecida.");
    if (acao === "excluir" && corpo.confirmar !== true) {
      return erro(400, "falta_confirmar", "Confirme a exclusão.");
    }

    const { data, error } = await admin.schema("calendario").rpc("buffet_definir_situacao", {
      p_owner: ownerId, p_acao: acao, p_por: quem.id,
    });
    if (error) {
      console.error("situacao-buffet: buffet_definir_situacao falhou:", paraOLog(error));
      return erroBanco();
    }
    const r = resultadoDaRpc(data);
    if (!r) return erroBanco();
    const recusa = respostaDaRpc(r);
    if (recusa) return recusa;

    // O banco já mudou; agora o Auth. Quem chama nunca entra na lista de ban
    // (a RPC já tira, isto é só a segunda trava).
    const banindo = bloqueia(acao);
    const contas = banindo
      ? idsUnicos(r.contas_para_banir).filter((id) => id !== quem.id)
      : idsUnicos(r.contas_para_liberar);
    const falhas = banindo ? await banir(admin, contas) : await desbanir(admin, contas);
    if (falhas.length) {
      console.error(`situacao-buffet: ${falhas.length} de ${contas.length} conta(s) sem mudar no Auth (${acao}).`);
    }

    return json({
      ok: true,
      owner_id: ehUuid(r.owner_id) ? r.owner_id : ownerId,
      situacao: r.situacao,
      apagar_em: r.apagar_em ?? null,
      ja_estava: r.ja_estava === true,
      contas_afetadas: contas.length - falhas.length,
      aviso: falhas.length ? (banindo ? AVISO.bloqueio : AVISO.ativacao) : null,
    });
  } catch (e) {
    console.error("situacao-buffet:", paraOLog(e));
    return erroBanco();
  }
});
