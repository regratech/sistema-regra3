// Módulo compartilhado das funções de login do admin e do dono do buffet.
//
// Pedido do dono de 07/10/2026 (Configurações, Usuários): o administrador dá e
// tira o acesso de um membro, bloqueia, ativa e exclui um buffet; ninguém cria
// senha para outra pessoa. Importado com caminho relativo
// (`../_shared/conta-admin.ts`) por situacao-buffet, apagar-buffets-vencidos,
// bloqueio-membro, revogar-acesso-membro e criar-membro. A pasta começa com `_`
// para o Supabase não publicá-la como função própria: ela vai junto no pacote
// de cada função que a importa.
//
// O QUE MORA AQUI
//   . a resposta padrão (`cors`, `json`, `erro`) e o corpo de erro que a tela
//     lê: `{ "error": "<texto>", "codigo": "<codigo>" }` (invokeMemberFn);
//   . quem chama (`quemChama`, pelo JWT do Authorization) e se é o admin do
//     sistema (`ehAdmin`, linha 'admin' em calendario.user_roles);
//   . o ban do Auth (`banir`, `desbanir`). O banco muda ANTES do Auth em todas
//     as funções: se o ban falhar, a conta já está fora pelo banco (as funções
//     de acesso e as políticas restritivas da migração 20261007180000) e repetir
//     a ação, que é idempotente, tenta o ban de novo;
//   . a tradução do `{ ok: false, codigo, mensagem }` das RPCs para o status
//     HTTP (`STATUS_DO_CODIGO`, `respostaDaRpc`);
//   . o bloqueio do membro (`atenderBloqueioDeMembro`), o mesmo para
//     bloqueio-membro e revogar-acesso-membro (o site antigo);
//   . o endereço de volta do convite (`enderecoDoConvite`), o mesmo do
//     criar-usuario.
//
// Nada aqui lê nem grava nome, e-mail, token ou link no log.
//
// O access token já emitido NÃO pode ser revogado: vale até expirar (padrão de
// 1 hora). O ban corta o login e a renovação; a janela do token já emitido é
// fechada no banco (políticas `conta_bloqueada_fora` e funções de acesso).
// O Deno resolve o jsr:; o tsc do app (que vê este arquivo pelo teste
// situacao-buffet-funcao) não, e o tipo vira any lá.
// @ts-ignore: módulo jsr: fora do Deno
import type { SupabaseClient } from "jsr:@supabase/supabase-js@2";

const CAL = "calendario";

/** Cem anos: o "para sempre" do Auth. Desfazer é `ban_duration: "none"`. */
export const BAN_LONGO = "876000h";

export const cors: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });
}

/** O corpo de erro que a tela lê (`invokeMemberFn` guarda o `codigo`). */
export function erro(status: number, codigo: string, mensagem: string): Response {
  return json({ error: mensagem, codigo }, status);
}

export const MENSAGEM_ERRO_BANCO = "Não foi possível concluir agora. Tente de novo.";

export const naoAutenticado = () => erro(401, "nao_autenticado", "Não autenticado.");
export const pedidoInvalido = () => erro(400, "pedido_invalido", "Pedido inválido.");
export const erroBanco = () => erro(500, "erro_banco", MENSAGEM_ERRO_BANCO);
export const metodoInvalido = () => erro(405, "pedido_invalido", "Use POST.");

/**
 * O que vai para o log de um erro: código e mensagem, curtos. Nunca o `details`
 * do Postgres (ele repete os valores da linha) nem o objeto inteiro.
 */
export function paraOLog(e: unknown): string {
  if (!e || typeof e !== "object") return String(e ?? "").slice(0, 200);
  const o = e as { code?: unknown; status?: unknown; message?: unknown; name?: unknown };
  const partes = [o.name, o.code, o.status, o.message]
    .filter((p) => p !== undefined && p !== null && String(p) !== "")
    .map(String);
  return partes.join(" ").slice(0, 200);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function ehUuid(v: unknown): v is string {
  return typeof v === "string" && UUID.test(v);
}

/** Os ids válidos, sem repetir, na ordem em que vieram. */
export function idsUnicos(lista: unknown): string[] {
  if (!Array.isArray(lista)) return [];
  return [...new Set(lista.filter(ehUuid))];
}

/** O corpo JSON como objeto, ou `null` quando não é um objeto. */
export async function lerCorpo(req: Request): Promise<Record<string, unknown> | null> {
  try {
    const v = await req.json();
    return v && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : null;
  } catch {
    return null;
  }
}

/** O token do cabeçalho Authorization, ou "" sem token. */
export function tokenDoPedido(req: Request): string {
  const m = (req.headers.get("Authorization") ?? "").match(/^Bearer\s+(.+)$/i);
  return m ? m[1].trim() : "";
}

/** A conta dona do JWT, ou `null` sem token ou com token recusado pelo Auth. */
export async function quemChama(admin: SupabaseClient, req: Request): Promise<{ id: string } | null> {
  const token = tokenDoPedido(req);
  if (!token) return null;
  const { data, error } = await admin.auth.getUser(token);
  if (error || !data?.user?.id) return null;
  return { id: data.user.id };
}

/** A conta é o admin do sistema? Lança quando a consulta falha (vira 500). */
export async function ehAdmin(admin: SupabaseClient, userId: string): Promise<boolean> {
  const { data, error } = await admin.schema(CAL).from("user_roles")
    .select("role").eq("user_id", userId).eq("role", "admin");
  if (error) throw new Error(`user_roles: ${paraOLog(error)}`);
  return (data?.length ?? 0) > 0;
}

/**
 * `calendario.conta_bloqueada`: `null` (livre), `'buffet'` ou `'membro'`.
 * Devolve `null` para o admin (regra da própria RPC). Lança quando falha.
 */
export async function contaBloqueada(admin: SupabaseClient, userId: string): Promise<string | null> {
  const { data, error } = await admin.schema(CAL).rpc("conta_bloqueada", { p_user_id: userId });
  if (error) throw new Error(`conta_bloqueada: ${paraOLog(error)}`);
  return typeof data === "string" && data ? data : null;
}

/** O erro do Auth diz que a conta não existe (já foi apagada)? */
export function contaNaoExiste(e: unknown): boolean {
  if (!e || typeof e !== "object") return false;
  const o = e as { status?: unknown; code?: unknown };
  return Number(o.status) === 404 || o.code === "user_not_found";
}

/** O erro do convite diz que o e-mail já tem conta? */
export function contaJaExiste(e: unknown): boolean {
  if (!e || typeof e !== "object") return false;
  const o = e as { code?: unknown; message?: unknown };
  if (o.code === "email_exists" || o.code === "user_already_exists") return true;
  const m = String(o.message ?? "").toLowerCase();
  return m.includes("already") && (m.includes("regist") || m.includes("exist"));
}

async function mudarBan(admin: SupabaseClient, ids: string[], duracao: string): Promise<string[]> {
  const falhas: string[] = [];
  for (const id of idsUnicos(ids)) {
    try {
      const { error } = await admin.auth.admin.updateUserById(id, { ban_duration: duracao });
      // A conta que não existe mais não entra de jeito nenhum: conta como feito.
      if (error && !contaNaoExiste(error)) {
        console.error(`conta-admin: ban "${duracao}" recusado pelo Auth:`, paraOLog(error));
        falhas.push(id);
      }
    } catch (e) {
      console.error(`conta-admin: ban "${duracao}" não chegou ao Auth:`, paraOLog(e));
      falhas.push(id);
    }
  }
  return falhas;
}

/** Bane as contas no Auth (login e renovação). Devolve os ids que falharam. */
export function banir(admin: SupabaseClient, ids: string[]): Promise<string[]> {
  return mudarBan(admin, ids, BAN_LONGO);
}

/** Tira o ban das contas. Devolve os ids que falharam. */
export function desbanir(admin: SupabaseClient, ids: string[]): Promise<string[]> {
  return mudarBan(admin, ids, "none");
}

/** O status HTTP de cada código de recusa (a tabela da SPEC, parte B). */
export const STATUS_DO_CODIGO: Record<string, number> = {
  nao_encontrado: 404,
  nao_admin: 403,
  sem_permissao: 403,
  conta_bloqueada: 403,
  protegido_admin: 403,
  protegido_voce: 403,
  em_exclusao: 409,
  nao_esta_em_exclusao: 409,
  ja_apagando: 409,
  tem_whatsapp: 409,
  sem_login: 409,
  buffet_bloqueado: 409,
  ja_tem_login: 409,
  conta_existe: 409,
  acao_invalida: 400,
  falta_confirmar: 400,
  sem_email: 400,
  pedido_invalido: 400,
};

/** O que as RPCs de gravação devolvem (`ok: false` = recusa de regra). */
export interface RespostaDaRpc {
  ok: boolean;
  codigo?: string;
  mensagem?: string;
  [chave: string]: unknown;
}

/** O retorno da RPC no formato `{ ok: boolean, ... }`, ou `null` fora dele. */
export function resultadoDaRpc(data: unknown): RespostaDaRpc | null {
  if (!data || typeof data !== "object" || Array.isArray(data)) return null;
  const r = data as Record<string, unknown>;
  return typeof r.ok === "boolean" ? r as RespostaDaRpc : null;
}

/**
 * A recusa da RPC como resposta HTTP, ou `null` quando deu certo. Código fora
 * da tabela vira 400; recusa sem código vira erro do banco (500).
 */
export function respostaDaRpc(r: { ok: boolean; codigo?: string; mensagem?: string }): Response | null {
  if (r.ok) return null;
  const codigo = typeof r.codigo === "string" && r.codigo ? r.codigo : "";
  if (!codigo) return erroBanco();
  const mensagem = typeof r.mensagem === "string" && r.mensagem ? r.mensagem : MENSAGEM_ERRO_BANCO;
  return erro(STATUS_DO_CODIGO[codigo] ?? 400, codigo, mensagem);
}

export const AVISO_DO_BLOQUEIO = {
  bloquear: "O acesso foi bloqueado no sistema, mas o login ainda pode renovar. Tente de novo.",
  liberar: "O acesso foi liberado no sistema, mas o login continua travado. Tente liberar de novo.",
} as const;

/**
 * Bloqueia ou libera o login de um membro (bloqueio-membro e
 * revogar-acesso-membro). Nunca apaga conta, calendário, perfil ou papel: a
 * linha do membro ganha a marca de bloqueio pela RPC e a conta leva o ban.
 * Quem pode (admin, ou o dono do membro com a própria conta livre) é conferido
 * pela RPC `membro_definir_bloqueio`.
 */
export async function atenderBloqueioDeMembro(
  admin: SupabaseClient, quem: { id: string }, memberId: string, bloquear: boolean,
): Promise<Response> {
  // Quem não é admin e está bloqueado não mexe em equipe nenhuma. A RPC
  // devolve null para o admin, então a mesma pergunta serve para os dois.
  if ((await contaBloqueada(admin, quem.id)) !== null) {
    return erro(403, "conta_bloqueada", "Esta conta está bloqueada.");
  }

  const { data, error } = await admin.schema(CAL).rpc("membro_definir_bloqueio", {
    p_member_id: memberId, p_bloquear: bloquear, p_por: quem.id,
  });
  if (error) {
    console.error("conta-admin: membro_definir_bloqueio falhou:", paraOLog(error));
    return erroBanco();
  }
  const r = resultadoDaRpc(data);
  if (!r) return erroBanco();
  const recusa = respostaDaRpc(r);
  if (recusa) return recusa;

  // O banco já mudou. Agora o Auth: banir corta o login e a renovação do
  // token; desbanir só quando a conta ficou livre de verdade (`desbanir` da
  // RPC), senão o membro de um buffet bloqueado voltaria a renovar o login.
  const userId = ehUuid(r.user_id) ? r.user_id : null;
  let falhas: string[] = [];
  if (userId && r.banir === true && userId !== quem.id) falhas = await banir(admin, [userId]);
  else if (userId && r.desbanir === true) falhas = await desbanir(admin, [userId]);

  return json({
    ok: true,
    member_id: ehUuid(r.member_id) ? r.member_id : memberId,
    bloqueado: r.bloqueado === true,
    ja_estava: r.ja_estava === true,
    aviso: falhas.length ? AVISO_DO_BLOQUEIO[bloquear ? "bloquear" : "liberar"] : null,
  });
}

/**
 * Para onde o link do convite leva. O app manda a própria origem, mas em
 * desenvolvimento isso seria `http://localhost:...`: só https é aceito; fora
 * disso vale APP_URL. `tipo=convite` vai na query porque sobrevive ao
 * redirecionamento de erro do Supabase (link vencido); `origem=convite_usuario`
 * é o rótulo da subaba Enviados, lido pelo gancho de envio. Mesma regra do
 * criar-usuario.
 */
export function enderecoDoConvite(appUrl: string, pedido: unknown): string {
  const base = appUrl.replace(/\/+$/, "");
  let destino = `${base}/redefinir-senha?tipo=convite&origem=convite_usuario`;
  const p = typeof pedido === "string" ? pedido.trim() : "";
  if (p.startsWith("https://")) {
    try {
      const url = new URL(p);
      url.searchParams.set("tipo", "convite");
      url.searchParams.set("origem", "convite_usuario");
      destino = url.toString();
    } catch {
      /* endereço malformado: fica o padrão */
    }
  }
  return destino;
}
