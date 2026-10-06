// Edge Function: guru-ofertas
//
// Faz as ofertas novas aparecerem em Configurações, Grupos de acesso, Ofertas
// ANTES da primeira venda, para o dono escolher o grupo de acesso e o
// vencimento antes de abrir as vendas (migração 20261005200000). Até aqui a
// aba saía só de `guru_vendas`: oferta nova só existia depois do primeiro
// evento de venda.
//
// DOIS MODOS:
//   sincronizar  lê na API do Guru todos os produtos e as ofertas de cada um e
//                grava em lote pela RPC `guru_ofertas_sincronizar`. O Guru não
//                tem webhook de produto nem de oferta, então a única forma de
//                saber de uma oferta nova é perguntar. Chamado pelo pg_cron
//                (supabase/agendador/guru-ofertas.sql) e pelo botão
//                "Atualizar ofertas". Com `ensaio: true` lê tudo e devolve só
//                os números, sem gravar nada e sem pegar a trava: é o pré-voo
//                da publicação, chamado pelo SQL Editor com o segredo do
//                agendador (bloco D1 de supabase/agendador/guru-ofertas.sql)
//                ou por um admin.
//   kirvano_ler  o Kirvano não tem API pública. O dono cola o link do checkout
//                (https://pay.kirvano.com/<uuid da oferta>) e esta função lê o
//                produto, o preço e os order bumps no servidor, porque o
//                navegador não pode ler outro domínio. NÃO grava: quem grava é a
//                tela, pela RPC `guru_oferta_kirvano_adicionar`.
//
// O QUE A SINCRONIZAÇÃO NUNCA FAZ: mandar `group_id`, `data_vencimento`,
// `duracao_dias`, `prioridade` ou qualquer coisa que dê ou tire acesso. O lote
// leva só o que a plataforma informa (nome, ativa, datas, valor, link). Uma
// linha de `guru_ofertas` sem grupo é inerte: o acesso continua decidido pelo
// dono na tela.
//
// A PORTA tem duas chaves, e só estas duas:
//   . o cabeçalho x-ofertas-secret (o agendador, que não tem JWT; publicado com
//     verify_jwt = false, ver supabase/config.toml). O segredo mora SÓ no Vault
//     do banco: não deu para criar segredo de ambiente para esta função, então
//     ela pergunta ao banco pela RPC `guru_ofertas_segredo_confere` (só
//     service_role). Veio o cabeçalho, mesmo vazio, a porta é só ele, mesmo
//     que venha um JWT junto;
//   . o JWT de um admin (o botão e o diálogo da tela), conferido como no
//     guru-importar.
//
// O RITMO: a API do Guru aceita 360 pedidos por minuto POR CONTA, e o mesmo
// token é usado pelo processador e pelo guru-importar. Esta função faz no
// máximo 4 por segundo (240 por minuto), respeita o Retry-After do 429 e pausa
// sozinha quando o X-RateLimit-Remaining fica baixo. Uma varredura por vez (a
// trava em `guru_ofertas_sincronizacao`): o Guru recusa com 429 dois pedidos
// idênticos ao mesmo tempo, que é o que o agendador e o botão fariam juntos.
//
// O TEMPO tem dois limites, e o segundo é de verdade:
//   . ORCAMENTO_MS (100 s): depois dele nenhum produto novo começa a ser lido;
//   . PRAZO_FINAL_MS (120 s): nenhum pedido começa, espera ou continua depois
//     dele. Cada pedido tem o tempo cortado pelo que falta até lá, inclusive a
//     nova tentativa e a pausa do limite da API. Sem este segundo limite a
//     soma de páginas lentas, novas tentativas e pausas passava dos 150 s do
//     pg_cron e do gateway: o botão girava 2,5 minutos e a resposta se perdia.
//   Se nem a lista de produtos terminar no prazo, a rodada não grava nada.
//
// Segredos de ambiente (todos já existem no projeto): SUPABASE_URL,
// SUPABASE_SERVICE_ROLE_KEY, GURU_API_TOKEN. Opcionais com valor padrão:
// GURU_API_BASE e KIRVANO_OFERTA_API.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient, type SupabaseClient } from "jsr:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-ofertas-secret",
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
/** Número ou null. Vazio e null são null (Number(null) daria 0). */
const numero = (v: unknown): number | null => {
  if (v == null || (typeof v === "string" && v.trim() === "")) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

/**
 * Data do Guru para o formato que o Postgres aceita (cópia da do
 * guru-importar). A API manda epoch em SEGUNDOS; aceita também milissegundo e
 * texto ISO, para não quebrar se o Guru mudar.
 */
const quando = (v: unknown): string | null => {
  if (v == null || v === "") return null;

  if (typeof v === "number" || /^\d+$/.test(String(v).trim())) {
    const n = Number(v);
    if (!Number.isFinite(n) || n <= 0) return null;
    // Acima de 1e11 já é milissegundo; abaixo disso é segundo.
    const d = new Date(n > 1e11 ? n : n * 1000);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }

  const d = new Date(String(v).trim());
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
};

const CAL = "calendario";
const API_BASE = (Deno.env.get("GURU_API_BASE") ?? "https://digitalmanager.guru/api/v2").replace(/\/+$/, "");
// O JSON que o próprio checkout do Kirvano consome (bundle endpoint-builder de
// pay.kirvano.com, `getOffer: /offer/v2/:offerUuid`). Não é oficial: por isso
// existe a página como plano B e a escolha manual do produto como plano C.
const KIRVANO_OFERTA_API = (Deno.env.get("KIRVANO_OFERTA_API") ??
  "https://7gevum3nv9.execute-api.us-east-1.amazonaws.com/production/offer/v2/").replace(/\/*$/, "/");
const KIRVANO_PAGINA = "https://pay.kirvano.com/";

// Toda leitura de tempo e toda espera passam por aqui: os testes trocam os dois
// métodos por um relógio de mentira e conferem o ritmo sem esperar de verdade.
const relogio = {
  agora: () => Date.now(),
  esperar: (ms: number) => new Promise<void>((r) => setTimeout(r, ms)),
};

// Um pedido a cada 250 ms: no máximo 240 por minuto, sobrando folga dos 360 da
// conta para o processador e o guru-importar, que usam o mesmo token.
const INTERVALO_MS = 250;
const PARALELAS = 3;
// Depois disso nenhum produto novo começa a ser lido.
const ORCAMENTO_MS = 100_000;
// Depois disso nenhum pedido começa, espera ou continua (ver o cabeçalho).
const PRAZO_FINAL_MS = 120_000;
// Pedido que teria menos que isso até o prazo final nem começa: um pedido de
// 1 s ao Guru quase sempre morreria no meio e só gastaria a cota.
const FOLGA_MINIMA_MS = 3_000;
// Abaixo disso no X-RateLimit-Remaining, todos param até a janela renovar.
const RESERVA_MINIMA = 40;
const ESPERA_MAXIMA_MS = 30_000;
const TIMEOUT_GURU_MS = 20_000;
const MAX_PAGINAS = 10;
const MAX_TENTATIVAS_429 = 3;
// Leitura do link do Kirvano: o dono está olhando o botão girar.
const PRAZO_KIRVANO_MS = 25_000;
const TIMEOUT_KIRVANO_MS = 8_000;
const MAX_BUMPS = 5;
const MAX_UUIDS_DO_LINK = 3;
// A página do checkout tem uns 16 KB; 2 MB é teto contra resposta absurda
// antes de rodar expressão regular nela.
const LIMITE_LEITURA_BYTES = 2_000_000;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// O id da oferta do Guru só entra em minúsculas: os 357 `oferta_id` do Guru em
// `guru_vendas` estão assim (05/10/2026). Um id em outro formato criaria uma
// linha que nunca casa com a venda; fica fora e é contado no resumo.
const UUID_MINUSCULO = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const MSG = {
  metodo: "Método não suportado.",
  naoAutorizado: "Não autorizado.",
  segredoNaoConferido: "Não foi possível conferir o segredo do agendador.",
  semSegredo: "O segredo do agendador não está no cofre do banco.",
  soAdmin: "Este modo só aceita o login de um administrador.",
  modoDesconhecido: "Modo desconhecido.",
  erroInterno: "Erro interno.",
  semToken: "O token da API do Guru não está configurado.",
  bancoAntigo: "Falta aplicar no banco a atualização das ofertas.",
  naoComecou: "Não foi possível começar a atualização das ofertas.",
  ocupado: "As ofertas do Guru já estão sendo atualizadas. Tente de novo em 1 minuto.",
  guruRecusou: "O Guru recusou o token da API. Gere outro token no Guru e troque o segredo GURU_API_TOKEN.",
  guruFora: "Não foi possível falar com o Guru agora. As ofertas serão atualizadas sozinhas mais tarde.",
  naoGravou: "Não foi possível gravar as ofertas no banco.",
  idsNaoCasam: "As ofertas lidas no Guru não casaram com nenhuma venda daqui. Nada foi gravado.",
  semOfertas: "O Guru não devolveu nenhuma oferta. Nada foi gravado.",
  linkInvalido: "Cole o link do checkout do Kirvano, como https://pay.kirvano.com/...",
  naoEncontrada: "O Kirvano não encontrou esta oferta. Confira o link do checkout.",
  kirvanoIlegivel: "Não foi possível ler a página do Kirvano. Escolha o produto desta oferta.",
};

/** Só o tipo e a mensagem do erro: nunca o objeto inteiro, que pode trazer dado de cliente. */
const paraOLog = (e: unknown): string => {
  const o = obj(e);
  const partes = [texto(o.code), texto(o.message) ?? texto((e as Error)?.message) ?? String(e)];
  return partes.filter(Boolean).join(" ").slice(0, 300);
};

// ── Guru: o que vem da API ────────────────────────────────────────────────

interface ProdutoLido { produto_id: string; nome: string }
interface OfertaLida {
  oferta_id: string;
  produto_id: string;
  nome: string;
  ativa: boolean;
  criada_em: string | null;
  // `updated_at` do Guru: uma oferta antiga relançada (alterada agora) volta a
  // contar como recente no corte de idade do catálogo.
  alterada_em: string | null;
  valor: number | null;
  checkout_url: string | null;
}

/**
 * O produto da listagem. O `id` é o mesmo valor de `guru_vendas.produto_id`
 * (conferido pela sonda de 05/10/2026). Sem id, ou com id que não é uuid, fica
 * fora: não é consultado nem gravado.
 */
function produtoDaApi(p: Record<string, unknown>): ProdutoLido | null {
  const id = texto(p.id) ?? texto(p.internal_id);
  if (!id || !UUID.test(id)) return null;
  return { produto_id: id, nome: texto(p.name) ?? "" };
}

/**
 * A oferta de `/products/{id}/offers`. A API não manda o produto na oferta: ele
 * vem de quem pediu. O preço só entra em real (outra moeda não é o que o dono
 * cobra aqui) e o link só com https (a coluna recusa o resto).
 */
function ofertaDaApi(o: Record<string, unknown>, produtoId: string): OfertaLida | null {
  const id = texto(o.id);
  if (!id || !UUID_MINUSCULO.test(id)) return null;
  const moeda = (texto(o.currency) ?? "BRL").toUpperCase();
  const v = numero(o.value);
  const link = texto(o.checkout_url);
  return {
    oferta_id: id,
    produto_id: produtoId,
    nome: texto(o.name) ?? "",
    ativa: o.is_active === 1 || o.is_active === true || o.is_active === "1",
    criada_em: quando(o.created_at),
    alterada_em: quando(o.updated_at),
    valor: moeda === "BRL" && v !== null && v >= 0 ? Math.round(v * 100) / 100 : null,
    checkout_url: link && link.startsWith("https://") && link.length <= 500 ? link : null,
  };
}

/**
 * Os mais recentes primeiro (maior entre criação e alteração): se o tempo
 * acabar no meio, a varredura já leu os produtos onde é mais provável ter
 * oferta nova. Empate mantém a ordem da API.
 */
function ordenarProdutos<T extends Record<string, unknown>>(lista: T[]): T[] {
  const chave = (p: T) => Math.max(numero(p.created_at) ?? 0, numero(p.updated_at) ?? 0);
  return lista
    .map((p, i) => ({ p, i, k: chave(p) }))
    .sort((a, b) => b.k - a.k || a.i - b.i)
    .map((x) => x.p);
}

// ── Guru: o ritmo dos pedidos ─────────────────────────────────────────────

interface Ritmo {
  /** Quando o próximo pedido pode sair (reservado por quem chegou antes). */
  proximoEm: number;
  /** Pausa para todos (429 ou limite da API quase no fim). */
  pausaAte: number;
  /** Pedidos feitos à API, contando as novas tentativas. */
  chamadas: number;
  /** Alguém mandou parar: nenhum trabalhador pega produto novo. */
  parar: boolean;
}

type Pedido =
  | { tipo: "ok"; corpo: Record<string, unknown> }
  | { tipo: "recusado"; status: number }
  | { tipo: "tempo" }
  | { tipo: "falhou"; status: number | null };

const cabecalho = (r: Response, nome: string): string | null => {
  try {
    // O fetch falso dos testes pode não ter cabeçalho nenhum.
    const v = (r as unknown as { headers?: { get?: (n: string) => string | null } }).headers?.get?.(nome);
    return v == null ? null : String(v);
  } catch {
    return null;
  }
};

/** Retry-After em segundos (número ou data HTTP). Sem ele, 10 s. */
function segundosDeEspera(r: Response): number {
  const bruto = cabecalho(r, "Retry-After");
  const n = numero(bruto);
  if (n !== null && n > 0) return n;
  if (bruto) {
    const em = Date.parse(bruto);
    if (Number.isFinite(em)) {
      const s = (em - relogio.agora()) / 1000;
      if (s > 0) return s;
    }
  }
  return 10;
}

/**
 * A vez de cada pedido. A reserva do horário é síncrona (o JavaScript não
 * interrompe no meio), então os trabalhadores nunca saem juntos. Devolve false
 * quando a vez só chegaria perto demais do prazo final.
 */
async function aguardarVez(ritmo: Ritmo, prazoFinal: number): Promise<boolean> {
  for (;;) {
    const agora = relogio.agora();
    const inicio = Math.max(agora, ritmo.proximoEm, ritmo.pausaAte);
    if (inicio + FOLGA_MINIMA_MS > prazoFinal) return false;
    ritmo.proximoEm = inicio + INTERVALO_MS;
    if (inicio <= agora) return true;
    await relogio.esperar(inicio - agora);
    // Uma pausa pode ter sido marcada enquanto esperava (429 de outro
    // trabalhador): aí espera de novo, em vez de furar a pausa.
    if (ritmo.pausaAte <= relogio.agora()) return true;
  }
}

/** Limite da API quase no fim: pausa todos até a janela renovar (no máximo 30 s). */
function lerLimites(r: Response, ritmo: Ritmo): void {
  const resta = numero(cabecalho(r, "X-RateLimit-Remaining"));
  if (resta === null || resta >= RESERVA_MINIMA) return;
  const agora = relogio.agora();
  const reset = numero(cabecalho(r, "X-RateLimit-Reset"));
  const fim = reset !== null && reset * 1000 > agora ? reset * 1000 : agora + segundosDeEspera(r) * 1000;
  ritmo.pausaAte = Math.max(ritmo.pausaAte, Math.min(agora + ESPERA_MAXIMA_MS, fim));
}

/**
 * Um GET na API do Guru com o ritmo, o 429, uma nova tentativa para erro
 * passageiro e os dois prazos.
 *
 *   ok        corpo lido
 *   recusado  4xx (menos 429): quem chamou decide se é o token ou só aquele produto
 *   tempo     não coube no prazo (inclusive o 429 que mandaria esperar além dele)
 *   falhou    5xx, rede ou tempo esgotado duas vezes, ou 429 três vezes
 */
async function pedirGuru(
  url: string, token: string, ritmo: Ritmo, prazo: number, prazoFinal: number,
): Promise<Pedido> {
  let vezes429 = 0;
  let novaTentativa = false;
  for (;;) {
    if (!(await aguardarVez(ritmo, prazoFinal))) return { tipo: "tempo" };
    // Conferido de novo DEPOIS da espera: o tempo do pedido é cortado pelo que
    // falta até o prazo final.
    const restante = prazoFinal - relogio.agora();
    if (restante < FOLGA_MINIMA_MS) return { tipo: "tempo" };

    ritmo.chamadas++;
    let r: Response | null = null;
    try {
      r = await fetch(url, {
        headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
        signal: AbortSignal.timeout(Math.min(TIMEOUT_GURU_MS, restante)),
      });
    } catch {
      r = null; // rede ou tempo esgotado
    }

    let status: number | null = null;
    if (r) {
      status = r.status;
      lerLimites(r, ritmo);
      if (r.status === 429) {
        vezes429++;
        if (vezes429 >= MAX_TENTATIVAS_429) return { tipo: "falhou", status: 429 };
        const espera = Math.min(ESPERA_MAXIMA_MS, segundosDeEspera(r) * 1000);
        const agora = relogio.agora();
        if (agora + espera >= prazo) {
          // Não dá para esperar: desiste deste e ninguém pega produto novo.
          ritmo.parar = true;
          return { tipo: "tempo" };
        }
        // A pausa vale para os três trabalhadores, e o MESMO pedido é repetido.
        ritmo.pausaAte = Math.max(ritmo.pausaAte, agora + espera);
        continue;
      }
      if (r.ok) {
        let corpo: unknown = null;
        try {
          corpo = await r.json();
        } catch {
          corpo = null; // corpo cortado ou ilegível: erro passageiro
        }
        if (corpo && typeof corpo === "object" && !Array.isArray(corpo)) {
          return { tipo: "ok", corpo: corpo as Record<string, unknown> };
        }
      } else if (r.status >= 400 && r.status < 500) {
        return { tipo: "recusado", status: r.status };
      }
    }

    // 5xx, rede, tempo esgotado ou corpo ilegível: uma nova tentativa, se couber.
    if (novaTentativa) {
      return relogio.agora() + FOLGA_MINIMA_MS > prazoFinal ? { tipo: "tempo" } : { tipo: "falhou", status };
    }
    novaTentativa = true;
    if (relogio.agora() + 1000 + FOLGA_MINIMA_MS > prazoFinal) return { tipo: "tempo" };
    await relogio.esperar(1000);
  }
}

// ── Guru: a varredura ─────────────────────────────────────────────────────

interface Varredura {
  produtos: ProdutoLido[];
  ofertas: OfertaLida[];
  /**
   * Produtos com TODAS as páginas de ofertas lidas e nenhuma oferta com id
   * fora do formato. Só nestes o banco pode desativar a oferta que sumiu.
   */
  completos: string[];
  /**
   * Produtos que ficaram de fora por motivo PASSAGEIRO (tempo, erro do Guru,
   * 429 repetido, limite de páginas). São os que a próxima rodada resolve.
   */
  produtos_com_falha: number;
  /** Destes, os que ficaram de fora só pelo prazo. */
  produtos_sem_tempo: number;
  /**
   * Produtos cujas ofertas o Guru recusou (403, 404, 422). Repetir não
   * resolve, então NÃO tiram a varredura de completa: sem isso um único
   * produto recusado (co-produção, marketplace) faria a tela dizer para sempre
   * que a busca parou antes do fim.
   */
  produtos_recusados: number;
  /** Ofertas sem id ou com id fora do formato do Guru: não entram. */
  ofertas_fora_do_formato: number;
  /**
   * Produtos lidos inteiros, mas com alguma oferta fora do formato. Ficam
   * fora de `completos` (a linha que já existe com o id em outro formato
   * seria desativada por não vir no lote) e, como os recusados, não tiram a
   * varredura de completa: o Guru mandaria o mesmo id na próxima rodada.
   */
  produtos_fora_do_formato: number;
  chamadas: number;
  /** A lista de produtos chegou ao fim (não bateu o limite de páginas). */
  listagem_completa: boolean;
  /** Nenhum produto ficou de fora por motivo passageiro. */
  completa: boolean;
  erro: null | { codigo: "guru_recusou" | "guru_fora"; mensagem: string };
}

type SituacaoDoProduto = "completo" | "recusado" | "falhou" | "tempo" | "token_morto";

async function lerOfertasDoProduto(
  produtoId: string, token: string, ritmo: Ritmo, prazo: number, prazoFinal: number,
): Promise<{ situacao: SituacaoDoProduto; ofertas: OfertaLida[]; foraDoFormato: number }> {
  const ofertas: OfertaLida[] = [];
  let foraDoFormato = 0;
  let cursor: string | null = null;
  for (let pagina = 0; pagina < MAX_PAGINAS; pagina++) {
    const u = new URL(`${API_BASE}/products/${encodeURIComponent(produtoId)}/offers`);
    if (cursor) u.searchParams.set("cursor", cursor);
    const r = await pedirGuru(u.toString(), token, ritmo, prazo, prazoFinal);
    if (r.tipo === "recusado") {
      // 401 é o token: vale para tudo. 403, 404 (produto apagado entre a
      // listagem e agora) ou 422 é só deste produto.
      return { situacao: r.status === 401 ? "token_morto" : "recusado", ofertas, foraDoFormato };
    }
    if (r.tipo !== "ok") return { situacao: r.tipo, ofertas, foraDoFormato };
    const lista = Array.isArray(r.corpo.data) ? r.corpo.data : [];
    for (const cru of lista) {
      const o = ofertaDaApi(obj(cru), produtoId);
      if (o) ofertas.push(o);
      else foraDoFormato++;
    }
    const proximo = texto(r.corpo.next_cursor);
    if (!proximo || !lista.length) return { situacao: "completo", ofertas, foraDoFormato };
    cursor = proximo;
  }
  // Mais de 500 ofertas num produto: fica com o que leu, sem desativar nada.
  return { situacao: "falhou", ofertas, foraDoFormato };
}

/**
 * Lê os produtos e as ofertas de cada um. `prazo` é o fim do orçamento (nenhum
 * produto novo depois dele) e `prazoFinal` o limite de verdade (nenhum pedido
 * depois dele).
 */
async function varrerGuru(token: string, prazo: number, prazoFinal: number): Promise<Varredura> {
  const ritmo: Ritmo = { proximoEm: 0, pausaAte: 0, chamadas: 0, parar: false };
  const semNada = (erro: NonNullable<Varredura["erro"]>): Varredura => ({
    produtos: [], ofertas: [], completos: [], produtos_com_falha: 0, produtos_sem_tempo: 0,
    produtos_recusados: 0, ofertas_fora_do_formato: 0, produtos_fora_do_formato: 0, chamadas: ritmo.chamadas,
    listagem_completa: false, completa: false, erro,
  });
  const recusou = { codigo: "guru_recusou" as const, mensagem: MSG.guruRecusou };
  const fora = { codigo: "guru_fora" as const, mensagem: MSG.guruFora };

  // 1. Os produtos. Falhou qualquer página (inclusive pelo prazo): não grava
  // nada, porque sem a lista inteira não dá para saber o que é novo.
  const crus: Record<string, unknown>[] = [];
  let cursor: string | null = null;
  let listagemCompleta = false;
  for (let pagina = 0; pagina < MAX_PAGINAS; pagina++) {
    const u = new URL(`${API_BASE}/products`);
    if (cursor) u.searchParams.set("cursor", cursor);
    const r = await pedirGuru(u.toString(), token, ritmo, prazo, prazoFinal);
    if (r.tipo === "recusado") return semNada(r.status === 401 || r.status === 403 ? recusou : fora);
    if (r.tipo !== "ok") return semNada(fora);
    const lista = (Array.isArray(r.corpo.data) ? r.corpo.data : []).map((x) => obj(x));
    crus.push(...lista);
    const proximo = texto(r.corpo.next_cursor);
    if (!proximo || !lista.length) { listagemCompleta = true; break; }
    cursor = proximo;
  }

  // 2 e 3. Os mais recentes primeiro, sem repetir e só com id de uuid.
  const produtos: ProdutoLido[] = [];
  const vistos = new Set<string>();
  for (const p of ordenarProdutos(crus)) {
    const m = produtoDaApi(p);
    if (!m || vistos.has(m.produto_id)) continue;
    vistos.add(m.produto_id);
    produtos.push(m);
  }

  // 4. As ofertas, com três trabalhadores tirando produtos de uma fila comum.
  const fila = [...produtos];
  const ofertas = new Map<string, OfertaLida>();
  const completos: string[] = [];
  let comFalha = 0;
  let semTempo = 0;
  let recusados = 0;
  let foraDoFormato = 0;
  let produtosForaDoFormato = 0;
  let tokenMorto = false;

  const trabalhador = async () => {
    for (;;) {
      if (ritmo.parar || relogio.agora() >= prazo) return;
      const p = fila.shift();
      if (!p) return;
      const r = await lerOfertasDoProduto(p.produto_id, token, ritmo, prazo, prazoFinal);
      foraDoFormato += r.foraDoFormato;
      // A mesma oferta em dois produtos entra uma vez (a primeira).
      for (const o of r.ofertas) if (!ofertas.has(o.oferta_id)) ofertas.set(o.oferta_id, o);
      if (r.situacao === "completo") {
        // Com oferta fora do formato o produto não é "completo" para o banco:
        // a linha que já existe com aquele id seria desativada por não ter
        // vindo no lote (revisão final de 05/10/2026).
        if (r.foraDoFormato === 0) completos.push(p.produto_id);
        else produtosForaDoFormato++;
      } else if (r.situacao === "recusado") recusados++;
      else if (r.situacao === "token_morto") { tokenMorto = true; ritmo.parar = true; }
      else {
        comFalha++;
        if (r.situacao === "tempo") semTempo++;
      }
    }
  };
  await Promise.all(Array.from({ length: PARALELAS }, () => trabalhador()));

  // 5. O token morreu no meio: não grava nada pela metade.
  if (tokenMorto) return semNada(recusou);

  // Os que sobraram na fila ficaram de fora pelo prazo (ou pelo 429 que
  // mandou todos pararem).
  comFalha += fila.length;
  semTempo += fila.length;

  return {
    produtos,
    ofertas: [...ofertas.values()],
    completos,
    produtos_com_falha: comFalha,
    produtos_sem_tempo: semTempo,
    produtos_recusados: recusados,
    ofertas_fora_do_formato: foraDoFormato,
    produtos_fora_do_formato: produtosForaDoFormato,
    chamadas: ritmo.chamadas,
    listagem_completa: listagemCompleta,
    completa: listagemCompleta && comFalha === 0,
    erro: null,
  };
}

/** Os números da varredura que vão para a resposta e para `ultimo_resumo`. */
function numerosDaVarredura(v: Varredura, inicio: number) {
  return {
    completa: v.completa,
    parou_pelo_tempo: v.produtos_sem_tempo > 0,
    produtos_lidos: v.produtos.length,
    produtos_completos: v.completos.length,
    produtos_com_falha: v.produtos_com_falha,
    produtos_sem_tempo: v.produtos_sem_tempo,
    produtos_recusados: v.produtos_recusados,
    produtos_fora_do_formato: v.produtos_fora_do_formato,
    ofertas_lidas: v.ofertas.length,
    ofertas_fora_do_formato: v.ofertas_fora_do_formato,
    chamadas: v.chamadas,
    duracao_ms: Math.max(0, relogio.agora() - inicio),
  };
}

// ── Guru: conferências contra as vendas ───────────────────────────────────

/**
 * Alguma destas ofertas já vendeu? Para no primeiro bloco que achar. `.in()`
 * vai na URL: blocos de 100 uuids ficam em uns 4 KB. null quando o banco não
 * respondeu.
 */
async function algumaJaVendida(admin: SupabaseClient, ids: string[]): Promise<boolean | null> {
  try {
    for (let i = 0; i < ids.length; i += 100) {
      const { data, error } = await admin.schema(CAL).from("guru_vendas")
        .select("oferta_id").in("oferta_id", ids.slice(i, i + 100)).limit(1);
      if (error) return null;
      if ((data ?? []).length) return true;
    }
    return false;
  } catch {
    return null;
  }
}

/** Existe alguma venda do Guru com oferta aqui? null quando o banco não respondeu. */
async function haVendasDoGuru(admin: SupabaseClient): Promise<boolean | null> {
  try {
    const { data, error } = await admin.schema(CAL).from("guru_vendas")
      .select("oferta_id").eq("origem", "guru").not("oferta_id", "is", null).limit(1);
    if (error) return null;
    return (data ?? []).length > 0;
  } catch {
    return null;
  }
}

/** Todas as ofertas que já venderam, em páginas de 1.000 (o teto do PostgREST). */
async function ofertasVendidas(admin: SupabaseClient): Promise<Set<string> | null> {
  const ids = new Set<string>();
  try {
    for (let de = 0; de < 100_000; de += 1000) {
      const { data, error } = await admin.schema(CAL).from("guru_vendas")
        .select("oferta_id").not("oferta_id", "is", null).order("transacao_id").range(de, de + 999);
      if (error) return null;
      const linhas = (data ?? []) as Array<Record<string, unknown>>;
      for (const l of linhas) {
        const id = texto(l.oferta_id);
        if (id) ids.add(id);
      }
      if (linhas.length < 1000) break;
    }
    return ids;
  } catch {
    return null;
  }
}

// ── Guru: o modo sincronizar ──────────────────────────────────────────────

type Quem = "agendador" | "admin";

/** Registra o fim (ou a falha) e solta a trava. Nunca lança. */
async function terminar(
  admin: SupabaseClient, token: string | null, quem: Quem,
  completa: boolean, resumo: Record<string, unknown> | null, erro: string | null,
): Promise<void> {
  try {
    const { error } = await admin.schema(CAL).rpc("guru_ofertas_sinc_terminar", {
      p_token: token, p_origem: quem, p_completa: completa, p_resumo: resumo, p_erro: erro,
    });
    if (error) console.error("guru-ofertas: não registrou o fim da atualização.", paraOLog(error));
  } catch (e) {
    console.error("guru-ofertas: não registrou o fim da atualização.", paraOLog(e));
  }
}

const inteiro = (v: unknown): number => numero(v) ?? 0;

function listaDeNovas(v: unknown): Array<{ oferta_id: string; nome: string | null; produto_nome: string | null }> {
  if (!Array.isArray(v)) return [];
  return v.slice(0, 20).map((x) => {
    const n = obj(x);
    return { oferta_id: texto(n.oferta_id) ?? "", nome: texto(n.nome), produto_nome: texto(n.produto_nome) };
  }).filter((n) => n.oferta_id);
}

async function sincronizar(admin: SupabaseClient, quem: Quem): Promise<Response> {
  const inicio = relogio.agora();
  const tokenGuru = Deno.env.get("GURU_API_TOKEN") ?? "";
  if (!tokenGuru) {
    // Sem trava: só registra a falha para a tela mostrar o aviso.
    await terminar(admin, null, quem, false, null, MSG.semToken);
    return json({ ok: false, codigo: "sem_token", erro: MSG.semToken });
  }

  const { data: trava, error: errTrava } = await admin.schema(CAL)
    .rpc("guru_ofertas_sinc_comecar", { p_origem: quem });
  if (errTrava) {
    // PGRST202: a função não existe, a migração ainda não foi aplicada. Não
    // chama o Guru: sem as RPCs não haveria onde gravar.
    if (errTrava.code === "PGRST202") return json({ ok: false, codigo: "banco_antigo", erro: MSG.bancoAntigo });
    console.error("guru-ofertas: não pegou a trava.", paraOLog(errTrava));
    return json({ ok: false, codigo: "erro", erro: MSG.naoComecou });
  }
  if (!trava) return json({ ok: false, codigo: "ocupado", erro: MSG.ocupado });
  const token = String(trava);

  // Daqui em diante a trava é nossa: qualquer saída, até exceção, solta ela.
  let terminado = false;
  const fechar = async (completa: boolean, resumo: Record<string, unknown> | null, erro: string | null) => {
    terminado = true;
    await terminar(admin, token, quem, completa, resumo, erro);
  };
  try {
    const v = await varrerGuru(tokenGuru, inicio + ORCAMENTO_MS, inicio + PRAZO_FINAL_MS);
    if (v.erro) {
      await fechar(false, null, v.erro.mensagem);
      return json({ ok: false, codigo: v.erro.codigo, erro: v.erro.mensagem });
    }

    // Trava contra ids que não batem: numa varredura completa, centenas de
    // ofertas do Guru já venderam aqui. Se nenhuma casar com uma venda, o id
    // da API não é o id da venda, e gravar criaria centenas de ofertas
    // duplicadas na tela. Só vale na varredura completa: uma parcial pode ter
    // lido só produtos novos, ainda sem venda. Uma varredura completa com ZERO
    // ofertas (o Guru devolvendo listas vazias) também não grava: sem isso o
    // resumo dizia ok com nada lido (revisão final de 05/10/2026).
    if (v.completa) {
      const casa = v.ofertas.length ? await algumaJaVendida(admin, v.ofertas.map((o) => o.oferta_id)) : false;
      if (casa === false && (await haVendasDoGuru(admin)) !== false) {
        const frase = v.ofertas.length ? MSG.idsNaoCasam : MSG.semOfertas;
        console.error(`guru-ofertas: ${v.ofertas.length} ofertas lidas e nenhuma casou com venda; nada gravado.`);
        await fechar(false, null, frase);
        return json({ ok: false, codigo: "erro", erro: frase });
      }
    }

    const { data: gravado, error: errGravar } = await admin.schema(CAL).rpc("guru_ofertas_sincronizar", {
      p_produtos: v.produtos,
      p_ofertas: v.ofertas,
      // Desativar a oferta que sumiu da listagem só em varredura completa:
      // numa parcial, uma oferta gravada com outro produto (o da venda) que a
      // API lista num produto não lido seria desligada por engano.
      // O banco trata a lista preenchida como "leitura completa" e só
      // desativa nos produtos dela: o recusado e o de id fora do formato
      // nunca entram.
      p_produtos_completos: v.completa ? v.completos : [],
    });
    if (errGravar) {
      console.error("guru-ofertas: não gravou o lote.", paraOLog(errGravar));
      // 22023: a própria RPC recusou o lote porque nenhuma oferta casou com
      // venda (a mesma trava de cima, do lado do banco, que vale mesmo quando
      // a conferência daqui não conseguiu ler as vendas).
      const frase = errGravar.code === "22023" ? MSG.idsNaoCasam : MSG.naoGravou;
      await fechar(false, null, frase);
      return json({ ok: false, codigo: "erro", erro: frase });
    }

    const g = obj(gravado);
    const resumo = {
      ...numerosDaVarredura(v, inicio),
      produtos_novos: inteiro(g.produtos_novos),
      ofertas_inseridas: inteiro(g.ofertas_inseridas),
      ofertas_atualizadas: inteiro(g.ofertas_atualizadas),
      ofertas_novas: inteiro(g.ofertas_novas),
      ofertas_desativadas: inteiro(g.ofertas_desativadas),
      // O que o banco deixou de fora (id que não é do Guru) e se ele tratou a
      // leitura como completa: o roteiro da publicação pede esses números.
      ofertas_ignoradas: inteiro(g.ofertas_ignoradas),
      produtos_ignorados: inteiro(g.produtos_ignorados),
      leitura_completa: g.leitura_completa === true,
    };
    await fechar(v.completa, resumo, null);
    console.log("guru-ofertas: " + JSON.stringify({ quem, ...resumo }));
    return json({ ok: true, ...resumo, novas: listaDeNovas(g.novas) });
  } finally {
    if (!terminado) await terminar(admin, token, quem, false, null, MSG.erroInterno);
  }
}

/**
 * O pré-voo da publicação: lê tudo como a sincronização e devolve só os
 * números, sem gravar e sem pegar a trava. Responde antes de ligar o
 * agendador quantas ofertas da API casam com as vendas daqui (o esperado são
 * centenas; zero quer dizer id que não bate) e quantas apareceriam sem venda.
 */
async function ensaiar(admin: SupabaseClient): Promise<Record<string, unknown>> {
  const inicio = relogio.agora();
  const tokenGuru = Deno.env.get("GURU_API_TOKEN") ?? "";
  if (!tokenGuru) return { ok: false, codigo: "sem_token", erro: MSG.semToken };

  const v = await varrerGuru(tokenGuru, inicio + ORCAMENTO_MS, inicio + PRAZO_FINAL_MS);
  if (v.erro) return { ok: false, codigo: v.erro.codigo, erro: v.erro.mensagem };

  const vendidas = await ofertasVendidas(admin);
  const agora = relogio.agora();
  const dia = 86_400_000;
  const idade = { ate_30_dias: 0, ate_60_dias: 0, ate_180_dias: 0, ate_365_dias: 0, mais_antigas: 0, sem_data: 0 };
  let casam = 0;
  let semVenda = 0;
  let semVendaAtivas = 0;
  for (const o of v.ofertas) {
    if (vendidas?.has(o.oferta_id)) { casam++; continue; }
    semVenda++;
    if (o.ativa) semVendaAtivas++;
    // A mais recente entre criação e alteração: a oferta antiga relançada conta como nova.
    const datas = [o.criada_em, o.alterada_em].filter(Boolean).map((d) => Date.parse(String(d)));
    if (!datas.length) { idade.sem_data++; continue; }
    const dias = (agora - Math.max(...datas)) / dia;
    if (dias <= 30) idade.ate_30_dias++;
    else if (dias <= 60) idade.ate_60_dias++;
    else if (dias <= 180) idade.ate_180_dias++;
    else if (dias <= 365) idade.ate_365_dias++;
    else idade.mais_antigas++;
  }

  return {
    ok: true,
    ensaio: true,
    recado: "Ensaio: nada foi gravado.",
    ...numerosDaVarredura(v, inicio),
    ofertas_ativas: v.ofertas.filter((o) => o.ativa).length,
    ofertas_inativas: v.ofertas.filter((o) => !o.ativa).length,
    ofertas_que_casam_com_vendas: vendidas ? casam : null,
    ofertas_sem_venda: vendidas ? semVenda : null,
    sem_venda_ativas: vendidas ? semVendaAtivas : null,
    sem_venda_por_idade: vendidas ? idade : null,
    // A trava de ids da sincronização deixaria gravar?
    gravaria: !vendidas || !v.completa || casam > 0 || vendidas.size === 0,
  };
}

// ── Kirvano: o link do checkout ───────────────────────────────────────────

/**
 * Os uuids do link colado, em minúsculas e sem repetir (no máximo 3). Aceita
 * só o link do checkout (pay.kirvano.com, com ou sem https), o uuid puro e
 * `kirvano:<uuid>`. Outro endereço não vale, nem de outro lugar do Kirvano: o
 * link do painel (app.kirvano.com/products/<produto>/offers/<oferta>) traz
 * primeiro o uuid do PRODUTO, e gravar ele como oferta criaria uma linha que
 * nunca casa com a venda (revisão final de 05/10/2026). Texto sem endereço só
 * vale com um uuid só.
 */
function uuidsDoLink(link: unknown): string[] {
  const s = String(link ?? "").trim();
  if (!s || s.length > 500) return [];
  const achados = s.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi);
  if (!achados) return [];
  const unicos = [...new Set(achados.map((u) => u.toLowerCase()))];
  const comEsquema = /^[a-z][a-z0-9+.-]*:\/\//i.test(s);
  const comHost = comEsquema || /^[\w-]+(\.[\w-]+)+\//.test(s);
  if (comHost) {
    try {
      const host = new URL(comEsquema ? s : `https://${s}`).hostname.toLowerCase();
      if (host !== "pay.kirvano.com") return [];
    } catch {
      return [];
    }
    return unicos.slice(0, MAX_UUIDS_DO_LINK);
  }
  return unicos.length === 1 ? unicos : [];
}

/** O primeiro uuid do link (o da oferta, no link normal do checkout). */
function uuidDoLink(link: unknown): string | null {
  return uuidsDoLink(link)[0] ?? null;
}

type LeituraDoKirvano =
  | { situacao: "nao_encontrada" }
  | { situacao: "falhou"; motivo: string }
  | {
    situacao: "lida"; produto_uuid: string; produto_nome: string; valor: number | null;
    bumps: Array<{
      oferta_uuid: string; nome: string | null; produto_uuid: string | null;
      produto_nome: string | null; valor: number | null;
    }>;
  };

type JsonDoKirvano =
  | { situacao: "nao_encontrada" }
  | { situacao: "falhou" }
  | { situacao: "lida"; produto_uuid: string; produto_nome: string; valor: number | null; dados: Record<string, unknown> };

const precoOuNulo = (v: unknown): number | null => {
  const n = numero(v);
  return n !== null && n >= 0 ? Math.round(n * 100) / 100 : null;
};

/** O corpo como texto, lendo no máximo `limite` bytes. null se a leitura falhou. */
async function textoLimitado(r: Response, limite: number): Promise<string | null> {
  try {
    const leitor = (r as unknown as { body?: { getReader?: () => ReadableStreamDefaultReader<Uint8Array> } })
      .body?.getReader?.();
    if (!leitor) {
      const t = await r.text();
      return t.length > limite ? t.slice(0, limite) : t;
    }
    const pedacos: Uint8Array[] = [];
    let total = 0;
    while (total < limite) {
      const { done, value } = await leitor.read();
      if (done || !value) break;
      pedacos.push(value);
      total += value.length;
    }
    if (total >= limite) leitor.cancel().catch(() => {});
    const tudo = new Uint8Array(Math.min(total, limite));
    let pos = 0;
    for (const p of pedacos) {
      if (pos >= tudo.length) break;
      const parte = p.subarray(0, tudo.length - pos);
      tudo.set(parte, pos);
      pos += parte.length;
    }
    return new TextDecoder().decode(tudo);
  } catch {
    return null;
  }
}

/** Fonte 1: o JSON que o checkout consome. */
async function lerJsonDoKirvano(uuid: string, prazo: number): Promise<JsonDoKirvano> {
  const restante = prazo - relogio.agora();
  if (restante < 1000) return { situacao: "falhou" };
  let r: Response;
  try {
    r = await fetch(KIRVANO_OFERTA_API + uuid, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(Math.min(TIMEOUT_KIRVANO_MS, restante)),
    });
  } catch {
    return { situacao: "falhou" };
  }
  if (r.status === 404) return { situacao: "nao_encontrada" };
  if (!r.ok) return { situacao: "falhou" };

  const bruto = await textoLimitado(r, LIMITE_LEITURA_BYTES);
  if (bruto == null) return { situacao: "falhou" };
  let corpo: Record<string, unknown>;
  try {
    corpo = obj(JSON.parse(bruto));
  } catch {
    return { situacao: "falhou" };
  }
  // A resposta vem embrulhada: HTTP 200 com { statusCode, headers, body }, onde
  // body é TEXTO com o JSON. Sem o embrulho, vale o próprio corpo.
  let status = r.status;
  let dados = corpo;
  if (typeof corpo.body === "string") {
    status = corpo.statusCode == null ? r.status : Number(corpo.statusCode);
    try {
      dados = obj(JSON.parse(corpo.body));
    } catch {
      return { situacao: "falhou" };
    }
  }
  if (status === 404 || dados.message === "Registro não encontrado.") return { situacao: "nao_encontrada" };
  if (!(status >= 200 && status < 300)) return { situacao: "falhou" };

  const produto = obj(dados.product);
  const produtoUuid = texto(produto.uuid)?.toLowerCase() ?? null;
  const produtoNome = texto(produto.name);
  // Sem o nome do produto a leitura não serve: produto novo sem nome o banco
  // recusa ("Escolha o produto"), e a tela, achando que leu, não mostraria a
  // escolha (revisão final de 05/10/2026). Cai para a página e, se ela também
  // não der o nome, o dono escolhe o produto.
  if (!produtoUuid || !UUID.test(produtoUuid) || !produtoNome) return { situacao: "falhou" };
  return {
    situacao: "lida",
    produto_uuid: produtoUuid,
    produto_nome: produtoNome,
    valor: precoOuNulo(produto.price),
    dados,
  };
}

/** Desfaz os escapes de texto do estado serializado da página: \" \\ \xHH \uHHHH. */
function desfazerEscapes(s: string): string {
  return s.replace(/\\(x[0-9a-fA-F]{2}|u[0-9a-fA-F]{4}|.)/g, (_, c: string) => {
    if (c.length === 3 && c[0] === "x") return String.fromCharCode(parseInt(c.slice(1), 16));
    if (c.length === 5 && c[0] === "u") return String.fromCharCode(parseInt(c.slice(1), 16));
    if (c === "n") return "\n";
    if (c === "t") return "\t";
    return c;
  });
}

/**
 * O produto e o preço no estado que a página do checkout traz serializado
 * (`product:$R[31]={uuid:"...",name:"...",...,price:197,...}`, conferido na
 * página real de 05/10/2026). Formato não oficial: se mudar, devolve null e o
 * dono escolhe o produto.
 */
function lerEstadoDaPagina(pagina: string): { produto_uuid: string; produto_nome: string; valor: number | null } | null {
  const m = /product:\$R\[\d+\]=\{uuid:"([0-9a-fA-F-]{36})",name:"((?:[^"\\]|\\.)*)"/.exec(pagina);
  if (!m || !UUID.test(m[1])) return null;
  // Sem nome não é leitura (o mesmo motivo do JSON).
  const nome = desfazerEscapes(m[2]).trim();
  if (!nome) return null;
  const depois = pagina.slice(m.index + m[0].length, m.index + m[0].length + 2000);
  const preco = /,price:(\d+(?:\.\d+)?)[,}]/.exec(depois);
  return {
    produto_uuid: m[1].toLowerCase(),
    produto_nome: nome,
    valor: preco ? precoOuNulo(preco[1]) : null,
  };
}

/** Fonte 2: a página pública do checkout. */
async function lerPaginaDoKirvano(uuid: string, prazo: number) {
  const restante = prazo - relogio.agora();
  if (restante < 1000) return null;
  try {
    const r = await fetch(KIRVANO_PAGINA + uuid, {
      headers: { Accept: "text/html", "User-Agent": "Mozilla/5.0 (compatible; RegraMais/1.0)" },
      signal: AbortSignal.timeout(Math.min(TIMEOUT_KIRVANO_MS, restante)),
    });
    if (!r.ok) return null;
    const pagina = await textoLimitado(r, LIMITE_LEITURA_BYTES);
    // A marca de rota da página é `$offerUuid` cercado por caracteres NUL: por
    // isso a conferência de que é a página desta oferta é só achar o uuid.
    if (!pagina || !pagina.includes(uuid)) return null;
    return lerEstadoDaPagina(pagina);
  } catch {
    return null;
  }
}

/**
 * Lê uma oferta do Kirvano: o JSON primeiro (traz os order bumps), a página se
 * o JSON falhar. Oferta que o Kirvano diz não existir não tenta a página.
 */
async function lerKirvano(uuid: string, prazo = relogio.agora() + PRAZO_KIRVANO_MS): Promise<LeituraDoKirvano> {
  const j = await lerJsonDoKirvano(uuid, prazo);
  if (j.situacao === "nao_encontrada") return j;
  if (j.situacao === "lida") {
    // Os order bumps: um pedido do próprio uuid de cada um, em sequência, para
    // saber o produto dele (o item do bump só traz o nome do produto).
    const itens = Array.isArray(j.dados.order_bumps) ? j.dados.order_bumps : [];
    const vistos = new Set<string>([uuid]);
    const bumps: Extract<LeituraDoKirvano, { situacao: "lida" }>["bumps"] = [];
    for (const cru of itens) {
      if (bumps.length >= MAX_BUMPS) break;
      const item = obj(cru);
      const bumpUuid = texto(item.uuid)?.toLowerCase() ?? null;
      if (!bumpUuid || !UUID.test(bumpUuid) || item.status === false || vistos.has(bumpUuid)) continue;
      vistos.add(bumpUuid);
      const dele = await lerJsonDoKirvano(bumpUuid, prazo);
      bumps.push({
        oferta_uuid: bumpUuid,
        nome: texto(item.name),
        produto_uuid: dele.situacao === "lida" ? dele.produto_uuid : null,
        produto_nome: (dele.situacao === "lida" ? texto(dele.produto_nome) : null) ?? texto(item.product_name),
        valor: precoOuNulo(item.price),
      });
    }
    return { situacao: "lida", produto_uuid: j.produto_uuid, produto_nome: j.produto_nome, valor: j.valor, bumps };
  }
  const p = await lerPaginaDoKirvano(uuid, prazo);
  if (p) return { situacao: "lida", ...p, bumps: [] };
  return { situacao: "falhou", motivo: MSG.kirvanoIlegivel };
}

/** Quais destes ids estão na tabela. Erro vale como "nenhum": não derruba a leitura. */
async function idsNaTabela(admin: SupabaseClient, tabela: string, ids: string[]): Promise<Set<string>> {
  try {
    const { data, error } = await admin.schema(CAL).from(tabela)
      .select("oferta_id").in("oferta_id", ids).limit(1000);
    if (error) return new Set();
    return new Set(((data ?? []) as Array<Record<string, unknown>>).map((l) => String(l.oferta_id)));
  } catch {
    return new Set();
  }
}

async function lerLinkDoKirvano(admin: SupabaseClient, link: unknown): Promise<Record<string, unknown>> {
  const candidatos = uuidsDoLink(link);
  if (!candidatos.length) return { ok: false, codigo: "link_invalido", erro: MSG.linkInvalido };

  // Link com mais de um uuid (parâmetro de afiliado, por exemplo): o primeiro
  // que o Kirvano reconhece como oferta é a oferta. Sem nenhuma leitura boa,
  // só o PRIMEIRO uuid (o do caminho do checkout) pode seguir para o dono
  // escolher o produto: adivinhar entre os outros gravaria o uuid de um
  // afiliado ou de um cupom, que nunca casa com a venda (revisão final).
  const prazo = relogio.agora() + PRAZO_KIRVANO_MS;
  let escolhido: { uuid: string; leitura: LeituraDoKirvano } | null = null;
  let primeiraFalha: { uuid: string; leitura: LeituraDoKirvano } | null = null;
  for (const [i, uuid] of candidatos.entries()) {
    const leitura = await lerKirvano(uuid, prazo);
    if (leitura.situacao === "lida") { escolhido = { uuid, leitura }; break; }
    if (leitura.situacao === "falhou" && i === 0) primeiraFalha = { uuid, leitura };
  }
  escolhido = escolhido ?? primeiraFalha;
  if (!escolhido) return { ok: false, codigo: "nao_encontrada", erro: MSG.naoEncontrada };

  const { uuid, leitura } = escolhido;
  const ofertaId = `kirvano:${uuid}`;
  const lida = leitura.situacao === "lida" ? leitura : null;
  const bumps = (lida?.bumps ?? []).map((b) => ({
    oferta_uuid: b.oferta_uuid,
    oferta_id: `kirvano:${b.oferta_uuid}`,
    nome: b.nome,
    produto_id: b.produto_uuid ? `kirvano:${b.produto_uuid}` : null,
    produto_nome: b.produto_nome,
    valor: b.valor,
  }));

  // Já está na lista quem já está em guru_ofertas ou já vendeu (as duas formas
  // de aparecer na aba Ofertas).
  const ids = [ofertaId, ...bumps.map((b) => b.oferta_id)];
  const cadastradas = await idsNaTabela(admin, "guru_ofertas", ids);
  const vendidas = await idsNaTabela(admin, "guru_vendas", ids);
  const jaExiste = (id: string) => cadastradas.has(id) || vendidas.has(id);

  return {
    ok: true,
    lida: !!lida,
    motivo: leitura.situacao === "falhou" ? leitura.motivo : null,
    oferta: {
      oferta_uuid: uuid,
      oferta_id: ofertaId,
      produto_id: lida ? `kirvano:${lida.produto_uuid}` : null,
      produto_nome: lida ? lida.produto_nome || null : null,
      valor: lida ? lida.valor : null,
      checkout_url: KIRVANO_PAGINA + uuid,
      ja_existe: jaExiste(ofertaId),
      tem_vendas: vendidas.has(ofertaId),
    },
    order_bumps: bumps.map((b) => ({ ...b, ja_existe: jaExiste(b.oferta_id) })),
  };
}

// ── A porta ───────────────────────────────────────────────────────────────

/** Quem chamou, ou a resposta de recusa. */
async function porta(admin: SupabaseClient, req: Request): Promise<Quem | Response> {
  // Veio o cabeçalho do agendador (mesmo vazio): a porta é SÓ ele.
  const segredo = req.headers.get("x-ofertas-secret");
  if (segredo !== null) {
    const { data, error } = await admin.schema(CAL)
      .rpc("guru_ofertas_segredo_confere", { p_segredo: segredo });
    if (error) {
      console.error("guru-ofertas: não conferiu o segredo do agendador.", paraOLog(error));
      return json({ erro: MSG.segredoNaoConferido }, 503);
    }
    if (data === "sem_segredo") return json({ erro: MSG.semSegredo }, 503);
    if (data !== "ok") return json({ erro: MSG.naoAutorizado }, 401);
    return "agendador";
  }

  const bearer = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  if (!bearer) return json({ erro: MSG.naoAutorizado }, 401);
  const { data: usuario, error: errUsuario } = await admin.auth.getUser(bearer);
  if (errUsuario || !usuario?.user) return json({ erro: MSG.naoAutorizado }, 401);
  const { data: papeis, error: errPapeis } = await admin.schema(CAL).from("user_roles")
    .select("role").eq("user_id", usuario.user.id).eq("role", "admin");
  if (errPapeis || !papeis?.length) return json({ erro: MSG.naoAutorizado }, 401);
  return "admin";
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ erro: MSG.metodo }, 405);

  try {
    const admin = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
      { auth: { persistSession: false, autoRefreshToken: false } },
    );

    // A porta vem antes de ler o corpo.
    const quem = await porta(admin, req);
    if (quem instanceof Response) return quem;

    const corpo = obj(await req.json().catch(() => ({})));
    const modo = texto(corpo.modo) ?? "sincronizar";
    if (modo !== "sincronizar" && modo !== "kirvano_ler") {
      return json({ erro: MSG.modoDesconhecido, modos: ["sincronizar", "kirvano_ler"] }, 400);
    }
    const ensaio = modo === "sincronizar" && corpo.ensaio === true;
    // O agendador só sincroniza (ou ensaia, que só lê e responde números: é
    // assim que o roteiro da publicação roda o ensaio pelo SQL Editor, sem
    // copiar o JWT de ninguém). A leitura do link é do dono.
    if (quem === "agendador" && modo !== "sincronizar") {
      return json({ erro: MSG.soAdmin }, 403);
    }

    if (modo === "kirvano_ler") return json(await lerLinkDoKirvano(admin, corpo.link));
    if (ensaio) return json(await ensaiar(admin));
    return await sincronizar(admin, quem);
  } catch (e) {
    console.error("guru-ofertas:", paraOLog(e));
    return json({ erro: MSG.erroInterno }, 500);
  }
});
