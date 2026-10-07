// Edge Function: apagar-buffets-vencidos
//
// Apaga DE VEZ os buffets que estão "em exclusão" há 30 dias (Configurações,
// Usuários, Excluir o buffet). Pedido do dono de 07/10/2026: excluir bloqueia
// na hora e marca a data; até lá o admin pode desfazer; depois disso tudo é
// apagado sozinho. Esta função é esse "sozinho": quem chama é o pg_cron
// (supabase/agendador/apagar-buffets-vencidos.sql), uma vez por dia.
//
// O CAMINHO, um buffet de cada vez (no máximo 5 por rodada):
//   1. a RPC `calendario.buffet_apagar` (só service_role) apaga o banco
//      inteiro do buffet numa transação, das folhas para a raiz, e devolve o
//      que sobra fora do banco: as contas de login, as pastas de arquivos e as
//      contas compartilhadas com outro buffet (que perdem só este vínculo).
//      Ela recusa o buffet que não está em exclusão, o do admin e o que ainda
//      não venceu o prazo, e trava tudo se aparecer tabela nova sem regra;
//   2. os arquivos (avatars/<conta>/, crm-documentos/<empresa>/,
//      whatsapp-midia/<empresa>/) saem pela Storage API: o banco barra o
//      DELETE direto em storage.objects;
//   3. as contas de login saem pelo Auth (`deleteUser`);
//   4. as contas compartilhadas que ficaram livres perdem o ban;
//   5. tudo certo: a RPC `buffet_exclusao_concluida` grava o rastro final e
//      tira o buffet da lista. Algo falhou: o item fica "pendente" e a próxima
//      rodada retoma (a `buffet_apagar` responde `ja_apagado` e devolve de novo
//      as contas e as pastas; tudo aqui é idempotente).
//
// O ENSAIO (`ensaio: true`) roda a mesma RPC, que apaga dentro de um bloco e
// desfaz no fim: devolve as contagens do que sairia e NÃO toca em arquivo nem
// em conta. No ensaio o buffet pode estar em exclusão antes do prazo.
//
// A PORTA tem duas chaves, e só estas duas:
//   . o cabeçalho x-exclusao-secret (o agendador, que não tem JWT; publicada
//     com verify_jwt = false, ver supabase/config.toml). O segredo mora SÓ no
//     Vault do banco: a função pergunta pela RPC
//     `buffet_exclusao_segredo_confere` (só service_role). Veio o cabeçalho,
//     mesmo vazio, a porta é só ele;
//   . o JWT de um admin, e SÓ para o ensaio. Apagar de verdade é só do
//     agendador.
//
// POST { "ensaio": false, "owner_id": "uuid opcional", "origem": "agendador" | "manual" }.
// Segredos de ambiente: SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY. Nada aqui
// grava nome, e-mail, token ou link no log.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient, type SupabaseClient } from "jsr:@supabase/supabase-js@2";
import {
  contaNaoExiste,
  desbanir,
  ehAdmin,
  ehUuid,
  idsUnicos,
  paraOLog,
  quemChama,
  resultadoDaRpc,
} from "../_shared/conta-admin.ts";

const CAL = "calendario";

/** Buffets por rodada. O resto fica para a rodada seguinte. */
const LIMITE_POR_RODADA = 5;
/** Depois deste tempo nenhum buffet novo começa (o pg_cron espera 150 s). */
const ORCAMENTO_MS = 100_000;
/** Arquivos por pedido de remoção na Storage API. */
const LOTE_DE_REMOCAO = 100;
/** Itens por página da listagem na Storage API. */
const PAGINA_DA_LISTAGEM = 1_000;
/** Teto de pastas visitadas por prefixo: uma árvore maior que isto é estranha. */
const LIMITE_DE_PASTAS = 2_000;

/** As únicas áreas de arquivos que têm pasta por conta ou por empresa. */
const BUCKETS_DO_BUFFET = new Set(["avatars", "crm-documentos", "whatsapp-midia"]);
/** A pasta é sempre `<uuid>/`: nunca a raiz de uma área de arquivos. */
const PASTA_VALIDA = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/$/i;

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-exclusao-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status, headers: { ...cors, "Content-Type": "application/json" },
  });

const MSG = {
  naoAutorizado: "Não autorizado.",
  semSegredo: "O segredo do agendador não está no cofre do banco.",
  segredoNaoConferido: "Não foi possível conferir o segredo do agendador.",
  soEnsaio: "Fora do ensaio, só o agendador apaga.",
  pedidoInvalido: "Pedido inválido.",
  metodo: "Use POST.",
  listaFalhou: "Não foi possível ler os buffets em exclusão.",
  erroInterno: "Não foi possível concluir agora. Tente de novo.",
};

type Quem = "agendador" | "admin";
type Resultado = "apagado" | "ensaio" | "pendente" | "recusado";

interface Item {
  owner_id: string;
  resultado: Resultado;
  codigo?: string;
  contagens: Record<string, unknown>;
  arquivos_apagados: number;
  contas_apagadas: number;
  falhas: string[];
}

interface Pasta { bucket: string; prefixo: string }

// ── A porta ───────────────────────────────────────────────────────────────

async function porta(admin: SupabaseClient, req: Request): Promise<Quem | Response> {
  // Veio o cabeçalho do agendador (mesmo vazio): a porta é SÓ ele.
  const segredo = req.headers.get("x-exclusao-secret");
  if (segredo !== null) {
    const { data, error } = await admin.schema(CAL)
      .rpc("buffet_exclusao_segredo_confere", { p_segredo: segredo });
    if (error) {
      console.error("apagar-buffets-vencidos: não conferiu o segredo do agendador:", paraOLog(error));
      return json({ erro: MSG.segredoNaoConferido }, 503);
    }
    if (data === "sem_segredo") return json({ erro: MSG.semSegredo }, 503);
    if (data !== "ok") return json({ erro: MSG.naoAutorizado }, 401);
    return "agendador";
  }

  const quem = await quemChama(admin, req);
  if (!quem) return json({ erro: MSG.naoAutorizado }, 401);
  if (!(await ehAdmin(admin, quem.id))) return json({ erro: MSG.naoAutorizado }, 401);
  return "admin";
}

/** O corpo do pedido, ou `null` quando não é um pedido válido. Vazio vale `{}`. */
async function lerPedido(req: Request): Promise<{ ensaio: boolean; ownerId: string | null; origem: string } | null> {
  let corpo: unknown;
  try {
    const texto = await req.text();
    corpo = texto.trim() ? JSON.parse(texto) : {};
  } catch {
    return null;
  }
  if (!corpo || typeof corpo !== "object" || Array.isArray(corpo)) return null;
  const c = corpo as Record<string, unknown>;
  if (c.ensaio !== undefined && typeof c.ensaio !== "boolean") return null;
  if (c.owner_id !== undefined && c.owner_id !== null && !ehUuid(c.owner_id)) return null;
  if (c.origem !== undefined && c.origem !== "agendador" && c.origem !== "manual") return null;
  return {
    ensaio: c.ensaio === true,
    ownerId: ehUuid(c.owner_id) ? c.owner_id : null,
    origem: typeof c.origem === "string" ? c.origem : "",
  };
}

// ── Os arquivos ───────────────────────────────────────────────────────────

/** A Storage API respondeu que a área de arquivos não existe? */
function bucketNaoExiste(e: unknown): boolean {
  if (!e || typeof e !== "object") return false;
  const o = e as { status?: unknown; statusCode?: unknown; message?: unknown };
  return Number(o.status) === 404 || String(o.statusCode ?? "") === "404" || /bucket not found/i.test(String(o.message ?? ""));
}

/**
 * Todos os arquivos debaixo da pasta, descendo nas subpastas (item com `id`
 * nulo é pasta). `semBucket` quando a área de arquivos não existe.
 */
async function listarArquivos(
  admin: SupabaseClient, bucket: string, prefixo: string,
): Promise<{ caminhos: string[]; semBucket: boolean } | null> {
  const caminhos: string[] = [];
  const pastas = [prefixo.replace(/\/+$/, "")];
  let visitadas = 0;
  while (pastas.length) {
    const pasta = pastas.shift()!;
    if (++visitadas > LIMITE_DE_PASTAS) {
      console.error(`apagar-buffets-vencidos: mais de ${LIMITE_DE_PASTAS} pastas em ${bucket}.`);
      return null;
    }
    for (let offset = 0; ; offset += PAGINA_DA_LISTAGEM) {
      const { data, error } = await admin.storage.from(bucket).list(pasta, {
        limit: PAGINA_DA_LISTAGEM, offset, sortBy: { column: "name", order: "asc" },
      });
      if (error) {
        if (bucketNaoExiste(error)) return { caminhos: [], semBucket: true };
        console.error(`apagar-buffets-vencidos: ${bucket} não listado:`, paraOLog(error));
        return null;
      }
      const itens = (data ?? []) as Array<{ name?: string | null; id?: string | null }>;
      for (const item of itens) {
        if (!item?.name) continue;
        const caminho = `${pasta}/${item.name}`;
        if (item.id == null) pastas.push(caminho);
        else caminhos.push(caminho);
      }
      if (itens.length < PAGINA_DA_LISTAGEM) break;
    }
  }
  return { caminhos, semBucket: false };
}

/** Apaga a pasta inteira. Devolve quantos arquivos saíram e a falha, se houve. */
async function apagarPasta(admin: SupabaseClient, alvo: Pasta): Promise<{ apagados: number; falha: string | null }> {
  if (!BUCKETS_DO_BUFFET.has(alvo.bucket)) {
    return { apagados: 0, falha: "Área de arquivos fora da lista: nada apagado nela." };
  }
  if (!PASTA_VALIDA.test(alvo.prefixo)) {
    return { apagados: 0, falha: `Pasta inválida em ${alvo.bucket}: nada apagado nela.` };
  }
  const lista = await listarArquivos(admin, alvo.bucket, alvo.prefixo);
  if (!lista) return { apagados: 0, falha: `Arquivos de ${alvo.bucket} não listados.` };
  let apagados = 0;
  let falha: string | null = null;
  for (let i = 0; i < lista.caminhos.length; i += LOTE_DE_REMOCAO) {
    const lote = lista.caminhos.slice(i, i + LOTE_DE_REMOCAO);
    const { data, error } = await admin.storage.from(alvo.bucket).remove(lote);
    if (error) {
      console.error(`apagar-buffets-vencidos: ${alvo.bucket} não apagado:`, paraOLog(error));
      falha = `Arquivos de ${alvo.bucket} não apagados.`;
      continue;
    }
    apagados += Array.isArray(data) ? data.length : 0;
  }
  return { apagados, falha };
}

/** As pastas que a RPC devolveu, no formato certo. */
function pastasDe(lista: unknown): Pasta[] {
  if (!Array.isArray(lista)) return [];
  const pastas: Pasta[] = [];
  for (const p of lista) {
    if (!p || typeof p !== "object") continue;
    const { bucket, prefixo } = p as Record<string, unknown>;
    if (typeof bucket === "string" && typeof prefixo === "string") pastas.push({ bucket, prefixo });
  }
  return pastas;
}

// ── As contas ─────────────────────────────────────────────────────────────

/** Apaga as contas no Auth. A que já não existe conta como apagada. */
async function apagarContas(admin: SupabaseClient, ids: string[]): Promise<{ apagadas: number; falhas: number }> {
  let apagadas = 0;
  let falhas = 0;
  for (const id of idsUnicos(ids)) {
    try {
      const { error } = await admin.auth.admin.deleteUser(id);
      if (!error || contaNaoExiste(error)) {
        apagadas++;
      } else {
        console.error("apagar-buffets-vencidos: conta não apagada:", paraOLog(error));
        falhas++;
      }
    } catch (e) {
      console.error("apagar-buffets-vencidos: conta não apagada:", paraOLog(e));
      falhas++;
    }
  }
  return { apagadas, falhas };
}

// ── Um buffet ─────────────────────────────────────────────────────────────

async function processar(admin: SupabaseClient, ownerId: string, ensaio: boolean): Promise<Item> {
  const item: Item = {
    owner_id: ownerId, resultado: "pendente", contagens: {},
    arquivos_apagados: 0, contas_apagadas: 0, falhas: [],
  };

  const { data, error } = await admin.schema(CAL).rpc("buffet_apagar", { p_owner: ownerId, p_ensaio: ensaio });
  if (error) {
    console.error("apagar-buffets-vencidos: buffet_apagar falhou:", paraOLog(error));
    return { ...item, codigo: "erro_banco", falhas: ["O banco não conseguiu apagar os dados deste buffet."] };
  }
  const r = resultadoDaRpc(data);
  if (!r) return { ...item, codigo: "erro_banco", falhas: ["A resposta do banco veio fora do formato."] };
  if (r.contagens && typeof r.contagens === "object" && !Array.isArray(r.contagens)) {
    item.contagens = r.contagens as Record<string, unknown>;
  }
  if (!r.ok) {
    // Recusa de regra (não está em exclusão, prazo, admin, tabela sem regra).
    // O `detalhe` da tabela sem regra traz só nomes de tabela.
    const detalhe = Array.isArray(r.detalhe) ? r.detalhe.map(String) : [];
    return { ...item, resultado: "recusado", codigo: typeof r.codigo === "string" ? r.codigo : "erro_banco", falhas: detalhe };
  }
  if (ensaio) return { ...item, resultado: "ensaio" };

  // O banco já foi apagado. Agora o que mora fora dele.
  for (const pasta of pastasDe(r.storage)) {
    const { apagados, falha } = await apagarPasta(admin, pasta);
    item.arquivos_apagados += apagados;
    if (falha) item.falhas.push(falha);
  }

  const contas = await apagarContas(admin, idsUnicos(r.contas_auth));
  item.contas_apagadas = contas.apagadas;
  if (contas.falhas) item.falhas.push(`${contas.falhas} conta(s) de login não apagada(s).`);

  const presas = await desbanir(admin, idsUnicos(r.contas_para_liberar));
  if (presas.length) item.falhas.push(`${presas.length} conta(s) de outro buffet continuam travadas no login.`);

  if (item.falhas.length) return { ...item, resultado: "pendente" };

  const { data: fim, error: fimErr } = await admin.schema(CAL)
    .rpc("buffet_exclusao_concluida", { p_owner: ownerId });
  const concluida = fimErr ? null : resultadoDaRpc(fim);
  if (!concluida || !concluida.ok) {
    if (fimErr) console.error("apagar-buffets-vencidos: buffet_exclusao_concluida falhou:", paraOLog(fimErr));
    return {
      ...item,
      resultado: "pendente",
      codigo: concluida && typeof concluida.codigo === "string" ? concluida.codigo : "erro_banco",
      falhas: ["O fechamento da exclusão não foi gravado."],
    };
  }
  return { ...item, resultado: "apagado" };
}

// ── A rodada ──────────────────────────────────────────────────────────────

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ erro: MSG.metodo }, 405);

  try {
    const admin = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
      { auth: { persistSession: false } },
    );

    // A porta vem antes de ler o corpo.
    const quem = await porta(admin, req);
    if (quem instanceof Response) return quem;

    const pedido = await lerPedido(req);
    if (!pedido) return json({ erro: MSG.pedidoInvalido, codigo: "pedido_invalido" }, 400);
    if (quem === "admin" && !pedido.ensaio) return json({ erro: MSG.soEnsaio }, 403);

    let alvos: string[];
    if (pedido.ownerId) {
      alvos = [pedido.ownerId];
    } else {
      const { data, error } = await admin.schema(CAL).rpc("buffet_exclusoes_pendentes");
      if (error) {
        console.error("apagar-buffets-vencidos: buffet_exclusoes_pendentes falhou:", paraOLog(error));
        return json({ erro: MSG.listaFalhou, codigo: "erro_banco" }, 500);
      }
      alvos = idsUnicos(((data ?? []) as Array<{ owner_id?: unknown }>).map((l) => l?.owner_id));
    }

    const inicio = Date.now();
    const processados: Item[] = [];
    for (const ownerId of alvos.slice(0, LIMITE_POR_RODADA)) {
      if (Date.now() - inicio > ORCAMENTO_MS) break;
      const item = await processar(admin, ownerId, pedido.ensaio);
      console.log(`apagar-buffets-vencidos: ${ownerId} ${item.resultado}${item.codigo ? ` (${item.codigo})` : ""}`);
      processados.push(item);
    }
    console.log(
      `apagar-buffets-vencidos: ${processados.length} de ${alvos.length} buffet(s), ` +
      `ensaio ${pedido.ensaio ? "sim" : "não"}, origem ${pedido.origem || quem}.`,
    );

    return json({ ok: true, ensaio: pedido.ensaio, processados });
  } catch (e) {
    console.error("apagar-buffets-vencidos:", paraOLog(e));
    return json({ erro: MSG.erroInterno }, 500);
  }
});
