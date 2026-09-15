// O domínio de um endereço recebe e-mail? Consulta do DNS, com tempo curto e cache.
//
// Parte do pedido do dono de 15/09/2026 (evitar e-mail que volta): antes de
// chamar o provedor, o gancho do Auth, o aviãozinho e o Novo usuário perguntam
// ao DNS se o domínio existe e aceita mensagem. Sem este passo, um
// `maria@gmial.com.br` gastava cota e virava devolução.
//
// POR QUE DNS-OVER-HTTPS (fetch na porta 443) E NÃO Deno.resolveDns
//   . o Deno.resolveDns existe no código do Edge Runtime, mas não está na
//     documentação do Supabase, e não há prova de que o resolvedor responde no
//     ambiente hospedado (consulta pela porta 53);
//   . na versão do runtime (deno_net 0.174, linha 2.1 do Deno) domínio que não
//     existe e domínio sem MX lançam o MESMO erro NotFound, e é justamente essa
//     diferença que decide aqui;
//   . o fetch pela 443 já funciona nas funções (é o que fala com o Resend).
// Se um dia o resolveDns for testado lá, ele entra como mais uma fonte em
// `consultarNaFonte`, sem mexer em quem chama.
//
// O QUE SAI DAQUI PARA FORA: só o DOMÍNIO (ex.: gmail.com), nunca o endereço.
// Mesmo assim, em domínio de empresa pequena o domínio identifica o negócio.
// Primeiro a Cloudflare; o Google só se ela falhar e ainda sobrar tempo.
//
// A DECISÃO (RFC 5321 seção 5.1 e RFC 7505)
//   . NXDOMAIN (Status 3) ............................ não existe, bloqueia
//   . MX só com o registro nulo "0 ." ................ não recebe, bloqueia
//     (gmail.com.br, gmail.co, yaoo.com.br: o dono declarou que não recebe)
//   . MX apontando para "localhost" .................. não recebe, bloqueia
//   . MX de verdade .................................. recebe
//   . sem MX, mas com A ou AAAA ...................... recebe (MX implícito)
//   . sem MX e sem A nem AAAA ........................ não recebe, bloqueia
//   . qualquer falha (tempo, rede, HTTP, SERVFAIL, resposta truncada, JSON
//     torto) ......................................... INDETERMINADO, não bloqueia
// Deixar passar na dúvida é de propósito: é melhor um e-mail a mais que travar
// a recuperação de senha de alguém porque o DNS demorou. É também o que o próprio
// Supabase Auth faz na validação dele (validateclient.go).
//
// O QUE O DNS NÃO PEGA: domínio de erro de digitação que é de terceiro e aceita
// mensagem (gmsil.com, hotmsil.com). Esses ficam com o dicionário de digitação
// de `validarEndereco` (email.ts).
//
// CACHE em memória, por domínio: "recebe" vale 24 h, "não recebe" 1 h, falha
// nunca entra. O cache só vive enquanto o worker da função vive (minutos), e
// isso basta: o que ele evita é repetir a consulta no mesmo minuto (duas
// tentativas, dois destinatários do mesmo domínio). Uma tabela no banco custaria
// uma leitura a mais dentro dos 5 s do gancho para ganhar pouco.
//
// Este arquivo não importa nada do Supabase nem do Deno: os testes do projeto
// (src/test/email-validacao.test.ts) rodam ele no Node com um fetch falso.

export type SituacaoDoDominio = "recebe" | "nao_recebe" | "indeterminado";

export type MotivoDoDns = "nao_existe" | "mx_nulo" | "sem_mx_nem_a";

export interface ResultadoDoDominio {
  situacao: SituacaoDoDominio;
  /** Só quando `nao_recebe`. */
  motivo?: MotivoDoDns;
  /** A resposta veio do cache deste worker. */
  emCache: boolean;
}

/** Uma resposta de uma consulta, já lida. `ok: false` é falha de consulta. */
export type RespostaDns =
  | { ok: true; status: number; registros: Array<{ tipo: number; dado: string }> }
  | { ok: false };

const TIPO_A = 1;
const TIPO_MX = 15;
const TIPO_AAAA = 28;
const NXDOMAIN = 3;
const NOERROR = 0;

/** Validade do cache por situação, em milissegundos. */
export const VALIDADE_DO_CACHE_MS = { recebe: 24 * 60 * 60 * 1000, nao_recebe: 60 * 60 * 1000 };
/** Teto de domínios guardados: a função é pública em parte (gancho) e não pode crescer sem fim. */
const MAXIMO_NO_CACHE = 1_000;

const cache = new Map<string, { resultado: Omit<ResultadoDoDominio, "emCache">; expira: number }>();

/** Esvazia o cache. Só os testes usam. */
export function limparCacheDeDominios(): void {
  cache.clear();
}

/** O MX não serve para entregar: nulo ("0 .") ou apontando para a própria máquina. */
function mxInutil(dado: string): boolean {
  const partes = dado.trim().split(/\s+/);
  const destino = (partes.length >= 2 ? partes[1] : partes[0] ?? "").toLowerCase();
  return destino === "." || destino === "" || destino === "localhost" || destino === "localhost.";
}

/**
 * A decisão, sem rede. Recebe as três respostas (MX, A e AAAA) e diz o que o
 * domínio é. Ver a tabela do topo.
 */
export function interpretarRespostas(
  mx: RespostaDns, a: RespostaDns, aaaa: RespostaDns,
): Omit<ResultadoDoDominio, "emCache"> {
  const tem = (r: RespostaDns, tipo: number) => r.ok && r.status === NOERROR && r.registros.some((x) => x.tipo === tipo);
  const indeterminado = { situacao: "indeterminado" as const };

  if (mx.ok && mx.status === NXDOMAIN) {
    // Resposta contraditória (o A diz que o nome existe): não dá para afirmar.
    if (tem(a, TIPO_A) || tem(aaaa, TIPO_AAAA)) return indeterminado;
    return { situacao: "nao_recebe", motivo: "nao_existe" };
  }
  if (!mx.ok) {
    if (a.ok && aaaa.ok && a.status === NXDOMAIN && aaaa.status === NXDOMAIN) {
      return { situacao: "nao_recebe", motivo: "nao_existe" };
    }
    return indeterminado;
  }
  if (mx.status !== NOERROR) return indeterminado;

  // A lista pode trazer CNAME antes: só os registros do tipo pedido contam.
  const mxs = mx.registros.filter((r) => r.tipo === TIPO_MX);
  if (mxs.length) {
    return mxs.some((r) => !mxInutil(r.dado)) ? { situacao: "recebe" } : { situacao: "nao_recebe", motivo: "mx_nulo" };
  }
  if (tem(a, TIPO_A) || tem(aaaa, TIPO_AAAA)) return { situacao: "recebe" };
  const semEndereco = (r: RespostaDns) => r.ok && (r.status === NOERROR || r.status === NXDOMAIN);
  if (semEndereco(a) && semEndereco(aaaa)) return { situacao: "nao_recebe", motivo: "sem_mx_nem_a" };
  return indeterminado;
}

interface Fonte {
  nome: string;
  url: (dominio: string, tipo: string) => string;
  cabecalhos: Record<string, string>;
}

/**
 * As fontes, na ordem. Formato JSON das duas documentado em
 * developers.cloudflare.com/1.1.1.1/encryption/dns-over-https/make-api-requests/dns-json/
 * e developers.google.com/speed/public-dns/docs/doh/json. A Cloudflare avisa
 * que esse JSON não tem RFC: por isso a leitura aceita só o que precisa
 * (Status, TC, Answer) e trata o resto como falha.
 */
const FONTES: Fonte[] = [
  {
    nome: "cloudflare",
    url: (d, t) => `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(d)}&type=${t}`,
    cabecalhos: { accept: "application/dns-json" },
  },
  {
    nome: "google",
    url: (d, t) => `https://dns.google/resolve?name=${encodeURIComponent(d)}&type=${t}`,
    cabecalhos: {},
  },
];

async function consultar(
  buscar: typeof fetch, fonte: Fonte, dominio: string, tipo: string, tempoMs: number,
): Promise<RespostaDns> {
  // AbortController com setTimeout, e não AbortSignal.timeout: o mesmo arquivo
  // roda nos testes do projeto, cujo ambiente (jsdom) não tem o atalho.
  const controle = new AbortController();
  const relogio = setTimeout(() => controle.abort(), Math.max(1, tempoMs));
  // A corrida com o próprio relógio garante o teto mesmo se quem busca não
  // respeitar o sinal (ou se o corpo demorar depois do cabeçalho).
  const expirou = new Promise<never>((_, rejeitar) => {
    controle.signal.addEventListener("abort", () => rejeitar(new Error("tempo")));
  });
  try {
    const r = await Promise.race([
      buscar(fonte.url(dominio, tipo), { headers: fonte.cabecalhos, signal: controle.signal }),
      expirou,
    ]);
    if (r.status !== 200) return { ok: false };
    const j = await Promise.race([r.json(), expirou]) as Record<string, unknown>;
    if (typeof j.Status !== "number" || j.TC === true) return { ok: false };
    const lista = Array.isArray(j.Answer) ? j.Answer : [];
    const registros = lista
      .filter((x): x is Record<string, unknown> => !!x && typeof x === "object")
      .filter((x) => typeof x.type === "number" && typeof x.data === "string")
      .map((x) => ({ tipo: x.type as number, dado: x.data as string }));
    return { ok: true, status: j.Status, registros };
  } catch {
    return { ok: false };
  } finally {
    clearTimeout(relogio);
  }
}

async function consultarNaFonte(
  buscar: typeof fetch, fonte: Fonte, dominio: string, tempoMs: number,
): Promise<Omit<ResultadoDoDominio, "emCache">> {
  // As três perguntas juntas: esperar o MX para só então perguntar o A dobraria
  // o tempo justamente no caso raro (domínio sem MX).
  const [mx, a, aaaa] = await Promise.all([
    consultar(buscar, fonte, dominio, "MX", tempoMs),
    consultar(buscar, fonte, dominio, "A", tempoMs),
    consultar(buscar, fonte, dominio, "AAAA", tempoMs),
  ]);
  return interpretarRespostas(mx, a, aaaa);
}

export interface OpcoesDoDns {
  /** Tempo máximo de tudo, fontes somadas. */
  tempoMs: number;
  /** Para os testes: o fetch e o relógio. */
  buscar?: typeof fetch;
  agora?: () => number;
}

/** Um nome de domínio que pode ir para a consulta (a validação já barrou o resto). */
const DOMINIO_CONSULTAVEL = /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9-]{2,63}$/;

/**
 * O domínio recebe e-mail? Nunca lança. Falha de consulta é "indeterminado".
 *
 * @param dominio só o domínio, minúsculo (use `dominioDoEmail`)
 */
export async function dominioRecebeEmail(dominio: string, opcoes: OpcoesDoDns): Promise<ResultadoDoDominio> {
  const agora = opcoes.agora ?? Date.now;
  const buscar = opcoes.buscar ?? fetch;
  const nome = dominio.trim().toLowerCase();
  if (!DOMINIO_CONSULTAVEL.test(nome)) return { situacao: "indeterminado", emCache: false };

  const guardado = cache.get(nome);
  if (guardado && guardado.expira > agora()) return { ...guardado.resultado, emCache: true };
  if (guardado) cache.delete(nome);

  const inicio = agora();
  let resultado: Omit<ResultadoDoDominio, "emCache"> = { situacao: "indeterminado" };
  for (const fonte of FONTES) {
    const restante = opcoes.tempoMs - (agora() - inicio);
    // Menos que isto não dá nem para abrir a conexão com a segunda fonte.
    if (restante < 250) break;
    resultado = await consultarNaFonte(buscar, fonte, nome, restante);
    if (resultado.situacao !== "indeterminado") break;
  }

  if (resultado.situacao !== "indeterminado") {
    if (cache.size >= MAXIMO_NO_CACHE) {
      const maisVelho = cache.keys().next().value;
      if (maisVelho !== undefined) cache.delete(maisVelho);
    }
    cache.set(nome, { resultado, expira: agora() + VALIDADE_DO_CACHE_MS[resultado.situacao] });
  }
  return { ...resultado, emCache: false };
}
