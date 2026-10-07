// Edge Function: guru-processador
//
// Onde mora toda a decisão da integração com o Guru. A `guru-webhook` só grava;
// esta aqui lê a fila e resolve: confere a venda na API do Guru, descobre qual
// grupo a oferta comprada libera e até quando, cria ou migra a conta e
// sincroniza os grupos.
//
// O ACESSO VEM SÓ DA OFERTA (decisão do dono de 16/09/2026, quando a aba
// Plataformas saiu do sistema): libera o grupo definido na oferta em
// Configurações, Grupos de acesso, Ofertas. Ligar ou não o produto deixou de
// importar, e o que o produto guarda (grupo, prazo em dias, "exige oferta") não
// é mais lido: nenhuma tela edita esses campos. "Se acabou o prazo, já era":
// compra fora do prazo não libera. A regra é a mesma das funções do banco
// (`guru_acessos_por_compras`, `guru_sincronizar_grupos`).
//
// O PRAZO É A VALIDADE DA OFERTA EM DIAS, CONTADA DA COMPRA (pedido do dono de
// 06/10/2026, migração 20261006230000): o dia da compra é o primeiro e o acesso
// vale até o fim do último dia em Brasília. Oferta de 30 dias comprada em 01/10
// vale até 30/10; comprada em 02/10, até 31/10. Sem dias, sem prazo. A data
// fixa da oferta (`data_vencimento`) saiu da regra. A conta é `fimDaCompra`,
// a mesma de `calendario.guru_fim_da_compra`.
//
// ELA NÃO MANDA E-MAIL. Nenhum, em nenhuma situação. O convite de boas-vindas é
// ENFILEIRADO em `guru_envio_email` com `enviado_em` nulo, e quem dispara é
// outra coisa, em lote, quando o dono liberar (decisão de 08/09/2026: "o resto
// tem que estar tudo funcionando, só não quero disparar e-mail porque ali temos
// clientes reais"). Por isso a conta nasce por `createUser` e não por
// `inviteUserByEmail` — este último cria e avisa no mesmo comando.
//
// Também alimenta a BASE DE ANÁLISE (`guru_compradores` e `guru_vendas`), que é
// de onde Configurações, Clientes lê as compras (`guru_clientes_ofertas`):
// cliente novo entra na lista com a data de inscrição dele, e a coluna "Conta"
// passa a dizer a verdade. Isso é contabilidade, não acesso. Se falhar, o
// cliente é liberado do mesmo jeito.
//
// Roda com `service_role`. Quem a chama é o empurrão do webhook (`guru-webhook`
// e `kirvano-webhook`, logo depois de gravar) e a tela de Ofertas ao salvar
// (Configurações, Grupos de acesso: a tabela de Ofertas e o diálogo do grupo,
// por `processarVendasParadas` em src/lib/guru-admin.ts). Não há rotina
// periódica no banco: a venda devolvida para a fila por uma oferta só anda
// quando alguém chama esta função. É por isso que a tela chama. E é por isso
// que a chamada da tela não para no primeiro lote (ver `rodarLotesDoAdmin`).
//
// A PORTA tem duas chaves e só estas duas:
//   . o cabeçalho x-guru-secret igual ao segredo GURU_PROCESSADOR_SECRET,
//     comparado em tempo constante. É a chave do webhook e a única que abre os
//     modos testar, catalogo e destravar;
//   . o JWT de um admin (a tela), conferido como no enviar-email e na
//     email-fila. Só vale para o modo processar.
// Quem manda o cabeçalho é conferido só pelo segredo, mesmo com JWT de admin
// junto. O gateway continua exigindo um JWT válido antes de tudo (esta função
// não está em supabase/config.toml, então fica com verify_jwt ligado). O
// webhook manda a service key no Authorization.
//
// TRÊS REGRAS QUE VALEM PARA O ARQUIVO INTEIRO:
//
// 1. A VERDADE É A API, NÃO O CORPO DO POST. O `api_token` que chega no webhook
//    é o token da conta — vai igual para todos os destinos e aparece em texto no
//    painel do Guru. Antes de liberar E antes de revogar, a venda é conferida em
//    GET /transactions/{id}. É isso que torna um POST forjado inofensivo nos
//    dois sentidos. Ver docs/GURU.md, decisão 3.
//
// 2. NA DÚVIDA, NÃO LIBERA. Status desconhecido, oferta sem grupo, venda sem
//    oferta ou sem produto, compra fora da validade da oferta, identidade
//    ambígua: tudo isso vira pendência para um humano decidir, nunca acesso.
//    Liberar por omissão é acesso de graça; ignorar por omissão é cliente
//    pagante sem acesso, em silêncio. Revisão é o único default seguro.
//
// 3. ERRO PERMANENTE NÃO ENTRA NO BACKOFF. Um e-mail inválido não melhora se
//    tentar de novo oito vezes — vai direto para revisão. Senão a fila "anda"
//    enquanto falha, e o alarme de fila parada nunca acende.
//
// Modos (no corpo, `{ modo }`):
//   processar   (padrão) consome a fila. O único que aceita o JWT de admin.
//               Pelo webhook, um lote de 20; pelo admin, lotes seguidos até
//               a fila esvaziar ou até 60 s, com a soma e quantos ficaram
//   testar     diagnóstico da configuração — nunca devolve segredo nenhum
//   catalogo    importa os produtos do Guru para `guru_produtos`, que só existe
//               por causa das chaves estrangeiras (nenhuma tela chama mais)
//   destravar   devolve à fila o que ficou preso em "processando"
//
// Segredos:
//   GURU_PROCESSADOR_SECRET  obrigatório para o webhook e para os modos de
//                            diagnóstico (a tela entra com o JWT de admin)
//   GURU_API_TOKEN          conferência na API. Sem ele, ver guru_config
//   GURU_API_BASE            opcional (default https://digitalmanager.guru/api/v2)
//   APP_URL                  destino do link do convite (usado por quem DISPARA
//                            a fila, não por esta função)
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient, type SupabaseClient } from "jsr:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-guru-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status, headers: { ...cors, "Content-Type": "application/json" },
  });
}

function segredoConfere(recebido: string, esperado: string): boolean {
  const enc = new TextEncoder();
  const a = enc.encode(recebido);
  const b = enc.encode(esperado);
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i];
  return d === 0;
}

const texto = (v: unknown): string | null => {
  const s = v == null ? "" : String(v).trim();
  return s ? s : null;
};
const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : {};
const emailNorm = (v: unknown) => String(v ?? "").trim().toLowerCase();
const numero = (v: unknown): number | null => {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

/**
 * Data do Guru no formato que o Postgres aceita.
 *
 * A API manda epoch em SEGUNDOS (`"created_at": 1720012772`), não texto ISO —
 * e o número cru numa coluna `timestamptz` faz o Postgres recusar a gravação
 * inteira. Foi assim que a primeira importação gravou 1.000 compradores e zero
 * vendas. Aceita as duas formas de propósito.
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
const API_BASE = Deno.env.get("GURU_API_BASE") ?? "https://digitalmanager.guru/api/v2";

// ── Erros com classificação ───────────────────────────────────────────────
// `permanente` não volta sozinho: vai para revisão com alerta. `transitorio`
// entra no backoff e tenta de novo. Confundir os dois é como uma venda some.
class ErroDoFluxo extends Error {
  constructor(msg: string, readonly tipo: "permanente" | "transitorio", readonly revisao = false) {
    super(msg);
  }
}
const permanente = (m: string) => new ErroDoFluxo(m, "permanente", true);
const transitorio = (m: string) => new ErroDoFluxo(m, "transitorio");

interface Config {
  processar: boolean;
  conferir_na_api: boolean;
  modo_seguro: boolean;
  contas_por_hora: number;
}

interface Evento {
  id: string;
  /**
   * 'guru' ou 'kirvano'. Coluna de `calendario.guru_eventos`, gravada pelo
   * webhook de cada plataforma. Não foi preciso mexer em `guru_pegar_lote`: ela
   * é RETURNS SETOF da tabela, então a coluna nova entra no retorno sozinha.
   */
  origem: string;
  webhook_type: string;
  status_guru: string | null;
  transacao_id: string | null;
  assinatura_id: string | null;
  produto_id: string | null;
  produto_nome: string | null;
  oferta_id: string | null;
  contato_email: string | null;
  contato_email_norm: string | null;
  contato_nome: string | null;
  contato_doc_hash: string | null;
  carimbo_origem: string | null;
  payload: Record<string, unknown>;
  tentativas: number;
}

// ── A API do Guru ─────────────────────────────────────────────────────────

/**
 * Confere a venda na fonte. Devolve os campos de decisão, ou null quando a
 * conferência está desligada em `guru_config`.
 *
 * 401/403 é PERMANENTE de propósito: o token do Guru é pessoal e morre quando a
 * pessoa que o gerou sai da empresa. Deixar isso no backoff faria a fila girar
 * em silêncio enquanto nenhuma venda provisiona.
 */
async function conferirNaApi(
  transacaoId: string,
): Promise<
  {
    status: string | null; email: string | null; produtoId: string | null; ofertaId: string | null;
    /** A transação inteira como a API devolveu — é dela que sai a base de análise. */
    bruto: Record<string, unknown>;
  } | null
> {
  const token = Deno.env.get("GURU_API_TOKEN");
  if (!token) throw permanente("GURU_API_TOKEN não configurado: sem ele não há como conferir a venda");

  let resp: Response;
  try {
    resp = await fetch(`${API_BASE}/transactions/${encodeURIComponent(transacaoId)}`, {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
      signal: AbortSignal.timeout(15_000),
    });
  } catch (e) {
    throw transitorio(`API do Guru fora do ar: ${String((e as Error)?.message ?? e)}`);
  }

  if (resp.status === 401 || resp.status === 403) {
    throw permanente(`API do Guru recusou o token (${resp.status}). Gere um token novo`);
  }
  if (resp.status === 404) throw permanente("Transação não existe na API do Guru");
  if (resp.status === 429) throw transitorio("API do Guru pediu para desacelerar (429)");
  if (!resp.ok) throw transitorio(`API do Guru devolveu ${resp.status}`);

  const dados = obj(await resp.json().catch(() => ({})));
  const contato = obj(dados.contact);
  const produto = obj(dados.product);
  return {
    status: (texto(dados.status) ?? "").toLowerCase() || null,
    email: texto(contato.email),
    produtoId: texto(produto.internal_id),
    ofertaId: texto(obj(produto.offer).id),
    bruto: dados,
  };
}

// ── A base de análise: clientes e vendas ──────────────────────────────────
//
// Estas duas tabelas (`guru_compradores`, `guru_vendas`) são o painel de
// análise, não o acesso. Até aqui elas só tinham o histórico importado de uma
// vez: quem comprasse depois não aparecia na lista de clientes — e, sem linha,
// não havia onde escrever a data de inscrição.
//
// Nada aqui decide acesso. Se falhar, o cliente continua sendo liberado
// normalmente: o erro vai para o log e a próxima varredura do `guru-importar`
// repõe a linha. O contrário — travar a liberação de quem pagou porque uma
// estatística não gravou — seria o erro caro.

const CAMPOS_DE_CADASTRO = [
  "created_at", "date_created", "created", "registered_at", "date_add", "signup_at",
];

/**
 * A data em que a pessoa virou contato no Guru.
 *
 * Procura em vários nomes porque a API não documenta este campo em página que
 * dê para ler fora do navegador, e o nome varia entre endpoints. Sem data,
 * devolve null — a coluna fica vazia e a varredura de contatos preenche depois.
 */
function dataDeCadastro(c: Record<string, unknown>): string | null {
  for (const k of CAMPOS_DE_CADASTRO) {
    const d = quando(c[k]);
    if (d) return d;
  }
  const datas = obj(c.dates);
  for (const k of CAMPOS_DE_CADASTRO) {
    const d = quando(datas[k]);
    if (d) return d;
  }
  return null;
}

/** O cadastro do contato, quando a transação não trouxe a data junto. */
async function cadastroDoContato(contatoId: string): Promise<string | null> {
  const token = Deno.env.get("GURU_API_TOKEN");
  if (!token) return null;
  try {
    const r = await fetch(`${API_BASE}/contacts/${encodeURIComponent(contatoId)}`, {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
      signal: AbortSignal.timeout(10_000),
    });
    if (!r.ok) return null;
    const corpo = obj(await r.json().catch(() => ({})));
    // O endpoint de item pode devolver `{data:{...}}` ou o objeto pelado.
    const cru = corpo.data ?? corpo;
    return dataDeCadastro(obj(Array.isArray(cru) ? cru[0] : cru));
  } catch {
    return null;
  }
}

async function sha256(valor: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(valor));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Só os status em que o dinheiro entrou e ficou — o mesmo conjunto do importador. */
const PAGOU = new Set(["approved", "completed", "paid"]);

/**
 * Grava o comprador e a venda na base de análise.
 *
 * `dados` é a transação como a API devolveu; quando a conferência está
 * desligada, é o payload podado do webhook — que não traz o id do contato, daí
 * a chave `email:` igual à do importador.
 *
 * Sem id de contato (toda venda do Kirvano), a pessoa é procurada pelo e-mail
 * antes: se ela já existe como contato do Guru, a venda entra direto nessa
 * linha, e a lista de clientes não ganha a mesma pessoa duas vezes. Decisão do
 * dono em 14/09/2026 ("junta pelo e-mail"); a regra de qual linha vale mora em
 * `guru_comprador_por_email`, na migração 20260914130000.
 */
async function registrarNaBase(
  admin: SupabaseClient, dados: Record<string, unknown>, origem: string,
): Promise<string | null> {
  const contato = obj(dados.contact);
  const produto = obj(dados.product);
  const oferta = obj(produto.offer);
  const pagamento = obj(dados.payment);
  const datas = obj(dados.dates);

  const email = texto(contato.email);
  const contatoId = texto(contato.id);
  const chaveEmail = email ? `email:${email.toLowerCase()}` : null;
  let compradorId = contatoId ?? chaveEmail;
  const transacaoId = texto(dados.id);
  if (!transacaoId || !compradorId) return null;

  // Sem id de contato: quem já tem este e-mail? Falhar aqui não é motivo para
  // perder a venda nem travar nada: cai na chave `email:` de sempre, e a fusão
  // da próxima venda do Guru ou da próxima varredura do importador junta depois.
  let outraLinhaExistente = false;
  if (!contatoId && email) {
    try {
      const { data: achado, error: errAchado } = await admin.schema(CAL)
        .rpc("guru_comprador_por_email", { p_email: email });
      if (errAchado) {
        console.error("guru-processador: não achou o comprador pelo e-mail.", errAchado.message);
      } else if (typeof achado === "string" && achado) {
        compradorId = achado;
        outraLinhaExistente = achado !== chaveEmail;
      }
    } catch (e) {
      console.error("guru-processador: não achou o comprador pelo e-mail.", String((e as Error)?.message ?? e));
    }
  }

  const pepper = Deno.env.get("GURU_DOC_PEPPER") ?? "";
  const docBruto = String(contato.doc ?? "").replace(/\D/g, "");
  const docHash = docBruto && pepper ? await sha256(`${docBruto}:${pepper}`) : null;

  // A inscrição: primeiro o que veio junto com a venda; só então uma chamada a
  // mais. Uma venda não vale duas idas à API do Guru se a primeira já responde.
  let cadastro = dataDeCadastro(contato);
  if (!cadastro && texto(contato.id)) cadastro = await cadastroDoContato(texto(contato.id)!);

  // A linha achada pelo e-mail é de um contato do Guru que já existe. O upsert
  // de sempre NÃO serve para ela: ele reescreve nome, e-mail e telefone com o
  // que veio agora, e o Kirvano não manda telefone, então o telefone que o Guru
  // gravou viraria nulo (e o nome do Guru, o do checkout do Kirvano). O dado do
  // Guru vem da API e é o melhor que existe; daqui só se preenche o que estiver
  // vazio. A linha já existe, então a chave estrangeira da venda está atendida
  // mesmo quando nem esse preenchimento dá certo.
  let pularUpsert = false;
  if (outraLinhaExistente) {
    const { data: lida, error: errAtual } = await admin.schema(CAL).from("guru_compradores")
      .select("nome, telefone, doc_hash, cadastro_guru")
      .eq("comprador_id", compradorId).maybeSingle();
    const atual = lida as Record<string, unknown> | null;
    if (errAtual) {
      console.error("guru-processador: não leu o comprador achado pelo e-mail.", errAtual.message);
      pularUpsert = true;
    } else if (atual) {
      pularUpsert = true;
      const vazios: Record<string, unknown> = {};
      if (!texto(atual.nome) && texto(contato.name)) vazios.nome = texto(contato.name);
      if (!texto(atual.telefone) && texto(contato.phone_number)) vazios.telefone = texto(contato.phone_number);
      if (!atual.doc_hash && docHash) vazios.doc_hash = docHash;
      if (!atual.cadastro_guru && cadastro) vazios.cadastro_guru = cadastro;
      if (Object.keys(vazios).length) {
        const { error: errVazios } = await admin.schema(CAL).from("guru_compradores")
          .update({ ...vazios, atualizado_em: new Date().toISOString() })
          .eq("comprador_id", compradorId);
        if (errVazios) {
          console.error("guru-processador: não completou o comprador achado pelo e-mail.", errVazios.message);
        }
      }
    } else if (chaveEmail) {
      // Sumiu entre a consulta e agora (não deveria: contato do Guru não é
      // apagado). Volta para a chave `email:` e grava do jeito de sempre.
      compradorId = chaveEmail;
    }
  }

  if (!pularUpsert) {
    const comprador: Record<string, unknown> = {
      comprador_id: compradorId,
      nome: texto(contato.name),
      email,
      telefone: texto(contato.phone_number),
      atualizado_em: new Date().toISOString(),
    };
    // Só entra no upsert o que tem valor: mandar null apagaria o que a
    // importação já preencheu (a data de inscrição, principalmente).
    if (docHash) comprador.doc_hash = docHash;
    if (cadastro) comprador.cadastro_guru = cadastro;

    const { error: errC } = await admin.schema(CAL).from("guru_compradores")
      .upsert(comprador, { onConflict: "comprador_id", ignoreDuplicates: false });
    if (errC) throw new Error(`comprador: ${errC.message}`);
  }

  const status = (texto(dados.status) ?? "").toLowerCase();
  const { error: errV } = await admin.schema(CAL).from("guru_vendas").upsert({
    transacao_id: transacaoId,
    comprador_id: compradorId,
    // De onde veio a compra. Sem isto a venda do Kirvano cairia no default
    // 'guru' da coluna e a coluna Origem da tela de clientes mentiria.
    origem,
    produto_id: texto(produto.internal_id) ?? texto(produto.id),
    produto_nome: texto(produto.name),
    oferta_id: texto(oferta.id),
    oferta_nome: texto(oferta.name),
    status,
    pagou: PAGOU.has(status),
    valor: numero(pagamento.total),
    metodo: texto(pagamento.method),
    marketplace: texto(pagamento.marketplace_name),
    criada_em: quando(datas.ordered_at) ?? quando(datas.created_at),
    confirmada_em: quando(datas.confirmed_at),
    atualizada_em: quando(datas.updated_at),
    garantia_ate: quando(datas.warranty_until),
    importado_em: new Date().toISOString(),
  }, { onConflict: "transacao_id", ignoreDuplicates: false });
  if (errV) throw new Error(`venda: ${errV.message}`);

  // O resumo (quantas compras, quanto gastou, primeira e última) sai do zero
  // para ESTE comprador — somar incrementalmente erraria a cada
  // reprocessamento, e varrer a base inteira a cada venda escreveria 2.000
  // linhas para atualizar uma.
  await admin.schema(CAL).rpc("guru_resumir_compradores", { p_comprador_id: compradorId });

  // Venda do Guru, com id de contato: se esta pessoa já tinha comprado no
  // Kirvano ANTES de existir como contato do Guru, sobrou uma linha `email:`
  // dela. A fusão move as vendas de lá para o contato do Guru mais antigo com
  // este e-mail (quase sempre este mesmo) e apaga a sobra. Não mexe no
  // `compradorId` desta venda: contato do Guru nunca é fundido em outra linha
  // (o importador o recriaria). Chamar sem ter o que fundir não faz nada. E
  // falhar aqui é só a lista com a pessoa duas vezes por mais um tempo: log e
  // segue, porque a liberação de quem pagou vem logo depois.
  //
  // Também roda quando a venda sem id de contato caiu num contato do Guru: uma
  // linha `email:` que tenha sobrado de uma consulta que falhou antes seria
  // deixada para trás, já que esta venda foi para a outra linha. Custa uma
  // chamada que, sem sobra, não escreve nada.
  if ((contatoId || outraLinhaExistente) && email) {
    try {
      const { data: unido, error: errUnir } = await admin.schema(CAL)
        .rpc("guru_unir_compradores_por_email", { p_email: email });
      if (errUnir) {
        console.error("guru-processador: não juntou o comprador pelo e-mail.", errUnir.message);
      } else if (Number(obj(unido).conflitos ?? 0) > 0) {
        // A fusão manteve a conta do contato do Guru e descartou a outra. O
        // retorno é o único registro disso: sem este log ninguém ficaria sabendo.
        console.error("guru-processador: a fusão pelo e-mail achou contas diferentes nas duas linhas e manteve a do contato do Guru.",
          JSON.stringify(obj(unido).conflitos_detalhe ?? []));
      }
    } catch (e) {
      console.error("guru-processador: não juntou o comprador pelo e-mail.", String((e as Error)?.message ?? e));
    }
  }

  return compradorId;
}

/**
 * Amarra o comprador do Guru à conta que ele ganhou aqui.
 *
 * É o que faz a coluna "Conta" da lista de clientes dizer a verdade daqui para
 * frente — e, mais adiante, o que evita convidar de novo quem já entrou.
 */
async function ligarConta(admin: SupabaseClient, compradorId: string, userId: string) {
  const { error } = await admin.schema(CAL).from("guru_compradores")
    .update({ user_id: userId, atualizado_em: new Date().toISOString() })
    .eq("comprador_id", compradorId);
  if (error) {
    console.error("guru-processador: não ligou a conta ao comprador:", error.message);
  }
}

// ── Produtos ──────────────────────────────────────────────────────────────

/**
 * Um item do pedido. `produtoId` nulo quer dizer que a venda trouxe só a
 * oferta: `completarProdutos` busca o produto dela no catálogo.
 */
interface ProdutoDoEvento { produtoId: string | null; nome: string; ofertaId: string | null }

/**
 * Produto principal + `items[]`: order bump é produto próprio e libera acesso próprio.
 *
 * Item sem produto e sem oferta é descartado: não há o que liberar nem onde
 * definir grupo. Com a oferta e sem o produto ele fica, e o produto sai da
 * oferta, como no banco (`coalesce(v.produto_id, o.produto_id)` em
 * `guru_acessos_por_compras`). Até 16/09/2026 esse item era descartado aqui, e
 * a mesma venda que o banco liberava ficava sem acesso por este caminho.
 */
function produtosDoEvento(ev: Evento): ProdutoDoEvento[] {
  const p = obj(ev.payload);
  const principal = obj(p.product);
  const achados: ProdutoDoEvento[] = [];

  const id = texto(principal.internal_id) ?? ev.produto_id;
  const oferta = texto(obj(principal.offer).id) ?? ev.oferta_id;
  if (id || oferta) {
    achados.push({ produtoId: id, nome: texto(principal.name) ?? ev.produto_nome ?? "", ofertaId: oferta });
  }

  if (Array.isArray(p.items)) {
    for (const item of p.items) {
      const i = obj(item);
      const iid = texto(i.internal_id);
      const iof = texto(i.offer);
      if (iid || iof) achados.push({ produtoId: iid, nome: texto(i.name) ?? "", ofertaId: iof });
    }
  }
  return achados;
}

/**
 * Preenche o produto de quem veio só com a oferta e tira os repetidos.
 *
 * Sem a oferta no catálogo o item continua sem produto e vira pendência: a
 * oferta não pode ser gravada sem ele (chave estrangeira), então nem aparece em
 * Ofertas para ganhar grupo. A repetição sai DEPOIS de preencher, pelo produto:
 * o Guru repete o principal em `items[]`, e o item repetido pode vir sem o id.
 */
async function completarProdutos(admin: SupabaseClient, itens: ProdutoDoEvento[]): Promise<ProdutoDoEvento[]> {
  const faltam = [...new Set(itens.filter((i) => !i.produtoId && i.ofertaId).map((i) => i.ofertaId as string))];
  const produtoDaOferta = new Map<string, string>();
  if (faltam.length) {
    const { data, error } = await admin.schema(CAL).from("guru_ofertas")
      .select("oferta_id, produto_id").in("oferta_id", faltam);
    if (error) throw transitorio(`falha ao ler o produto da oferta: ${error.message}`);
    for (const linha of (data ?? []) as Array<{ oferta_id: string; produto_id: string }>) {
      produtoDaOferta.set(linha.oferta_id, linha.produto_id);
    }
  }

  const vistos = new Set<string>();
  return itens
    .map((i) => (i.produtoId || !i.ofertaId ? i : { ...i, produtoId: produtoDaOferta.get(i.ofertaId) ?? null }))
    .filter((i) => {
      const chave = i.produtoId ?? `oferta:${i.ofertaId}`;
      if (vistos.has(chave)) return false;
      vistos.add(chave);
      return true;
    });
}

/**
 * Põe o produto e a oferta da venda no catálogo, se ainda não estiverem.
 *
 * Não decide acesso nenhum (decisão do dono de 16/09/2026: quem libera é o grupo
 * da oferta, e ligar o produto deixou de existir). A linha do produto continua
 * obrigatória por causa das chaves estrangeiras: `guru_ofertas.produto_id` e
 * `guru_direitos.produto_id` apontam para `guru_produtos`, e sem ela o direito
 * não grava. A linha da oferta é a que aparece em Configurações, Grupos de
 * acesso, Ofertas, onde o admin define o grupo e a validade; o upsert não
 * mexe nesses campos. Produto nunca é apagado daqui: o CASCADE levaria
 * junto o grupo e a validade das ofertas dele.
 *
 * Item sem produto não grava nada (a oferta sozinha quebraria a chave
 * estrangeira) e vira pendência logo adiante. Nome vazio não entra no upsert:
 * o item que só trouxe a oferta apagaria o nome do produto que já está no
 * catálogo.
 */
async function garantirProduto(admin: SupabaseClient, p: ProdutoDoEvento) {
  if (!p.produtoId) return;
  await admin.schema(CAL).from("guru_produtos")
    .upsert({ produto_id: p.produtoId, ...(p.nome ? { nome: p.nome } : {}), visto_em: new Date().toISOString() },
            { onConflict: "produto_id", ignoreDuplicates: false });
  if (p.ofertaId) {
    await admin.schema(CAL).from("guru_ofertas")
      .upsert({ oferta_id: p.ofertaId, produto_id: p.produtoId, visto_em: new Date().toISOString() },
              { onConflict: "oferta_id", ignoreDuplicates: false });
  }
}

/**
 * O instante em que termina o dia `dia` (aaaa-mm-dd) em Brasília: 23:59:59.999
 * de -03:00, a mesma conta de `calendario.guru_fim_do_vencimento` e de
 * `fimDoDiaEmSP` no front.
 */
function fimDoDia(dia: string): string {
  return `${dia}T23:59:59.999-03:00`;
}

/** Três horas: Brasília é UTC-3 o ano inteiro (sem horário de verão desde 2019). */
const TRES_HORAS_MS = 3 * 60 * 60 * 1000;

/**
 * Até quando vale a compra feita em `compraEm` de uma oferta com validade de
 * `dias` dias (pedido do dono de 06/10/2026). O dia da compra, em Brasília, é
 * o primeiro dia; o acesso vale até o fim do último:
 *   fim = fim do dia de (dia da compra em Brasília + dias - 1).
 * 30 dias comprados em 01/10, a qualquer hora (23:50 inclusive), valem até
 * 30/10 23:59:59.999; comprados em 02/10, até 31/10. 1 dia vale só no dia da
 * compra. A compra de 30/10 às 23:30 de Brasília, que em UTC já é 31/10, conta
 * como 30/10.
 *
 * Sem dias (nulo), sem prazo: devolve null. É a mesma conta de
 * `calendario.guru_fim_da_compra` (migração 20261006230000), com o mesmo fuso
 * fixo de -03:00, e o resultado sai no mesmo formato de `fimDoDia`. Dias abaixo
 * de 1 (a regra da coluna não deixa gravar) contam como 1, como no banco.
 *
 * "Na dúvida, não libera": data da compra ilegível ou dias que não são número
 * viram erro permanente, nunca acesso sem prazo.
 */
function fimDaCompra(compraEm: string, dias: number | null | undefined): string | null {
  if (dias == null) return null;
  const n = Math.trunc(Number(dias));
  if (!Number.isFinite(n)) throw permanente(`validade da oferta ilegível: ${String(dias)}`);
  const t = new Date(compraEm).getTime();
  if (Number.isNaN(t)) throw permanente(`data da compra ilegível: ${String(compraEm)}`);
  // O dia de Brasília da compra: a hora de lá lida como se fosse UTC.
  const diaDaCompra = new Date(t - TRES_HORAS_MS);
  const ultimo = new Date(Date.UTC(
    diaDaCompra.getUTCFullYear(), diaDaCompra.getUTCMonth(), diaDaCompra.getUTCDate() + Math.max(1, n) - 1,
  ));
  return fimDoDia(ultimo.toISOString().slice(0, 10));
}

/**
 * A data da compra, a mesma que `registrarNaBase` grava e que o banco lê
 * (`coalesce(confirmada_em, criada_em, importado_em)` da venda): a confirmação
 * do pagamento, senão o pedido, senão a criação; sem nenhuma delas, agora (o
 * `importado_em` da venda é gravado nesta mesma passada).
 */
function dataDaCompra(bruto: Record<string, unknown>, agora: Date): string {
  const datas = obj(bruto.dates);
  return quando(datas.confirmed_at) ?? quando(datas.ordered_at) ?? quando(datas.created_at)
    ?? agora.toISOString();
}

/** A validade da oferta como o banco devolve: inteiro ou nulo. */
const diasDaOferta = (v: unknown): number | null => (v == null || v === "" ? null : Number(v));

/**
 * O grupo e o prazo que valem para um item do pedido: os DA OFERTA, e só eles.
 *
 * Decisão do dono de 16/09/2026: "o sistema não deve depender de ligar ou não o
 * produto". Libera quando a oferta comprada tem grupo. Até aqui o produto era a
 * rede (grupo e dias do produto, "ligado", "exige oferta mapeada"). Saiu tudo:
 * nenhuma tela edita mais esses campos, e um grupo esquecido no produto voltaria
 * a liberar em silêncio (o "(Rastreamento) Global" aponta para "Todos"). Venda
 * sem oferta não tem onde definir grupo, então não libera.
 *
 * O fim é a VALIDADE da oferta em dias contada da data DESTA compra (pedido do
 * dono de 06/10/2026): cada comprador tem o seu. Sem dias, sem prazo.
 *
 * Compra já fora do prazo não fica pronta ("se acabou o prazo, já era"): sem
 * isto a conta era criada e o convite ia para a fila de alguém que nasceria sem
 * acesso nenhum. Vale também para a venda que ficou parada (sem grupo, por
 * exemplo) e só é decidida depois do prazo dela: a regra conta da compra, não
 * de quando a venda é liberada. O catálogo de produtos nem é consultado: o nome
 * que vai no texto da pendência é o da venda (o mesmo que `garantirProduto`
 * acabou de gravar) e, na falta dele, o da oferta.
 */
async function resolverAcesso(admin: SupabaseClient, p: ProdutoDoEvento, agora: Date, compraEm: string) {
  const { data: of } = p.ofertaId
    ? await admin.schema(CAL).from("guru_ofertas")
        .select("group_id, duracao_dias, nome").eq("oferta_id", p.ofertaId).maybeSingle()
    : { data: null };

  const groupId = (of?.group_id as string | null | undefined) ?? null;
  const dias = diasDaOferta(of?.duracao_dias);
  const fim = fimDaCompra(compraEm, dias);
  // Na mesma ordem de `guru_acessos_por_compras`: sem grupo vem ANTES de
  // vencido. Oferta sem grupo não libera com prazo nenhum, e a pendência que
  // manda aumentar a validade dela deixaria o admin mudar os dias e ganhar outra
  // pendência em seguida, a de definir o grupo.
  const vencida = !!groupId && !!fim && new Date(fim).getTime() <= agora.getTime();
  return {
    groupId, fim, dias, vencida,
    pronto: !!groupId && !vencida,
    nome: texto(p.nome) ?? texto(of?.nome) ?? "",
    semOferta: !p.ofertaId,
  };
}

/**
 * Se alguma destas ofertas libera agora a compra feita em `compraEm`: tem grupo
 * e a compra está dentro da validade, a mesma conta de `resolverAcesso`.
 *
 * É a segunda leitura da corrida com a tela de Ofertas (ver "A corrida" em
 * `processarEvento`). Erro de leitura é transitório: sem a resposta, a venda
 * iria para revisão com uma pendência que talvez já não valha. Dali ela só
 * sairia na próxima mudança de alguma oferta.
 */
async function algumaOfertaLiberaAgora(
  admin: SupabaseClient, ofertaIds: string[], agora: Date, compraEm: string,
): Promise<boolean> {
  const { data, error } = await admin.schema(CAL).from("guru_ofertas")
    .select("oferta_id, group_id, duracao_dias").in("oferta_id", ofertaIds);
  if (error) throw transitorio(`falha ao reler as ofertas: ${error.message}`);
  return ((data ?? []) as Array<{ group_id: string | null; duracao_dias: unknown }>).some((o) => {
    if (!o.group_id) return false;
    const fim = fimDaCompra(compraEm, diasDaOferta(o.duracao_dias));
    return !fim || new Date(fim).getTime() > agora.getTime();
  });
}

// ── Pendências e conferências (funções puras, testadas em src/test/guru.test.ts) ──
//
// Desde 16/09/2026 (decisão do dono) a aba Plataformas não existe, e com ela
// saíram os botões de liberar e de reprocessar. O lugar que resolve é
// Configurações, Grupos de acesso, Ofertas: definir o grupo ou mudar a
// validade ali devolve a venda para a fila (`guru_reenfileirar_por_oferta`,
// migração 20260916120000, que pega o evento em revisão ou concluído com
// pendência aberta destes dois tipos), e o próximo processamento libera. O
// aviãozinho não entra nos textos: o envio está travado na tela, e ele não
// enxerga order bump.

/** Um item do pedido que não liberou, fora os vencidos. */
interface Bloqueado {
  nome: string;
  produtoId: string | null;
  ofertaId: string | null;
  /** `sem_grupo`: a oferta existe e não tem grupo. Nos outros dois não há onde definir grupo. */
  motivo: "sem_grupo" | "sem_oferta" | "sem_produto";
}

/**
 * Um item do pedido comprado fora da validade da oferta. `fim` é o que
 * `fimDaCompra` devolveu (o fim do último dia, em Brasília) e `dias` a
 * validade da oferta.
 */
interface Vencida { nome: string; fim: string; dias: number; ofertaId: string | null }

const VOLTA_PARA_A_FILA = "em Configurações, Grupos de acesso, Ofertas: a venda volta para a fila sozinha.";

/** aaaa-mm-dd (ou o começo de um instante ISO) para dd/mm/aaaa. */
const dataBr = (iso: string) => iso.slice(0, 10).split("-").reverse().join("/");

/**
 * O resumo da pendência `produto_nao_mapeado`. O tipo ficou com o nome antigo
 * para não quebrar as linhas que já existem nem quem filtra por ele; hoje quer
 * dizer "item que não liberou por falta de grupo, de oferta ou de produto".
 * `liberou` diz se o resto do pedido foi liberado (pedido misto). Lista vazia é
 * a venda que não trouxe nem produto nem oferta.
 */
function resumoDosBloqueados(bloqueados: Bloqueado[], liberou: boolean): string {
  const nomes = (m: Bloqueado["motivo"]) => bloqueados.filter((b) => b.motivo === m).map((b) => b.nome);
  const semGrupo = nomes("sem_grupo");
  const semOferta = nomes("sem_oferta");
  const semProduto = nomes("sem_produto");
  const item = liberou ? "com item " : "";
  const partes: string[] = [];
  if (semGrupo.length) partes.push(`Venda ${liberou ? "com" : "de"} oferta sem grupo de acesso (${semGrupo.join("; ")}).`);
  if (semOferta.length) partes.push(`Venda ${item}sem oferta (${semOferta.join("; ")}): não há onde definir grupo.`);
  if (semProduto.length) partes.push(`Venda ${item}sem produto (${semProduto.join("; ")}): não há onde definir grupo.`);
  if (!bloqueados.length) partes.push("Venda sem oferta nem produto: não há onde definir grupo.");
  if (liberou) {
    const varios = bloqueados.length > 1;
    const quais = semOferta.length || semProduto.length
      ? (varios ? "estes itens" : "este item")
      : (varios ? "as ofertas sem grupo" : "a oferta sem grupo");
    partes.push(`O resto do pedido foi liberado, ${quais} não.`);
  } else {
    partes.push("Nenhuma conta foi criada.");
  }
  if (semGrupo.length) {
    partes.push(`Defina o grupo ${semGrupo.length > 1 ? "das ofertas" : "da oferta"} ${VOLTA_PARA_A_FILA}`);
  }
  if (semOferta.length || semProduto.length || !bloqueados.length) partes.push("Confira a venda com o suporte.");
  return partes.join(" ");
}

/**
 * O resumo da pendência `oferta_vencida`. O tipo ficou com o nome antigo
 * (`guru_reenfileirar_por_oferta` filtra por ele); desde 06/10/2026 quer dizer
 * "compra feita há mais tempo do que a validade da oferta". Pendência própria, e
 * não "sem grupo": a oferta tem grupo, e quem resolve é aumentar a validade (ou
 * devolver o dinheiro). "Se ainda deve" porque acabar o prazo é, na maioria das
 * vezes, o combinado.
 */
function resumoDasVencidas(vencidas: Vencida[], liberou: boolean): string {
  const varias = vencidas.length > 1;
  const lista = vencidas
    .map((v) => `${v.nome}, validade de ${v.dias} ${v.dias === 1 ? "dia" : "dias"}, acabou em ${dataBr(v.fim)}`)
    .join("; ");
  const meio = liberou
    ? `O resto do pedido foi liberado, ${varias ? "estes itens" : "este item"} não.`
    : "Nenhuma conta foi criada.";
  const saida = varias
    ? "Se as compras ainda devem liberar acesso, aumente a validade das ofertas"
    : "Se a compra ainda deve liberar acesso, aumente a validade da oferta";
  const quem = liberou ? (varias ? "Venda com itens" : "Venda com item") : "Venda";
  return `${quem} fora da validade ${varias ? "das ofertas" : "da oferta"} (${lista}). ${meio} ${saida} ${VOLTA_PARA_A_FILA}`;
}

/**
 * Por que a sincronização não deu grupo nenhum, ou null quando deu.
 *
 * Só é chamada quando havia grupo a liberar, então zero grupos é defeito, e não
 * resultado. É o que acontece se esta função for publicada antes da migração
 * 20260916120000: a sincronização antiga ainda exige o produto ligado, e nenhum
 * está. Sem esta conferência a venda ficava "concluido" com o cliente sem
 * acesso e sem pendência nenhuma. O retorno é `{grupos, incluidos, removidos}`
 * ou `{erro}` (`sem_usuario`, `e_membro_de_equipe`). `grupos` conta as compras
 * todas da pessoa, então a rede é grossa: pega o "nenhum grupo", que é o caso
 * da ordem de publicação trocada.
 */
function faltouGrupoNaSincronizacao(retorno: unknown): string | null {
  const r = obj(retorno);
  const erro = texto(r.erro);
  if (erro) return `erro ${erro}`;
  const grupos = Number(r.grupos);
  return Number.isFinite(grupos) && grupos > 0 ? null : `grupos ${texto(r.grupos) ?? "ausente"}`;
}

/**
 * Se o estado gravado do objeto (`guru_objeto`) é exatamente o deste evento.
 *
 * `guru_avancar_objeto` só anda para frente e devolve false também para o
 * MESMO evento lido de novo: mesmo status, mesmo carimbo. Sem esta conferência
 * toda retentativa depois de um erro passageiro virava "ignorado", e quem pagou
 * ficava sem acesso em silêncio. É o caso do erro de sincronização logo abaixo,
 * que depende disto para a próxima tentativa liberar. A venda devolvida por
 * `guru_reenfileirar_por_oferta` já chega com a lápide recuada e nem passa por
 * aqui; a conferência cobre também qualquer outra volta à fila. Entrega
 * atrasada de verdade tem status ou carimbo diferente do gravado e continua
 * ignorada, inclusive o "aprovado" depois do reembolso. Sem carimbo não
 * confere: quando o gravado também não tem, a lápide já deixou passar.
 */
function eOEstadoGravado(gravado: unknown, status: string, carimbo: string | null): boolean {
  const g = obj(gravado);
  const statusGravado = (texto(g.status_guru) ?? "").toLowerCase();
  if (!statusGravado || statusGravado !== status.trim().toLowerCase()) return false;
  const quandoGravado = texto(g.evento_em) ? new Date(String(g.evento_em)).getTime() : NaN;
  const quandoEvento = carimbo ? new Date(carimbo).getTime() : NaN;
  return Number.isFinite(quandoGravado) && quandoGravado === quandoEvento;
}

// ── Contas ────────────────────────────────────────────────────────────────

async function acharUsuario(admin: SupabaseClient, email: string): Promise<string | null> {
  const { data, error } = await admin.schema(CAL).rpc("guru_user_por_email", { p_email: email });
  if (error) throw transitorio(`falha ao resolver identidade: ${error.message}`);
  return (data as string | null) ?? null;
}

/**
 * Cria a conta e devolve o id — SEM MANDAR E-MAIL NENHUM.
 *
 * Decisão de 08/09/2026, do dono: "o resto tem que estar tudo funcionando, só
 * não quero disparar e-mail porque ali temos clientes reais". Provisionar e
 * avisar eram a MESMA chamada — `inviteUserByEmail` cria a conta e manda o link
 * no mesmo comando, sem opção de calar. Por isso a conta agora nasce por
 * `createUser`: o cliente que pagou ganha o acesso na hora, e o e-mail de
 * boas-vindas fica enfileirado em `guru_envio_email` (enviado_em nulo) para
 * sair em lote quando o dono testar tudo e liberar.
 *
 * A conta nasce SEM SENHA. Ninguém entra nela até receber o link — a não ser
 * pelo "esqueci minha senha", que é do próprio dono do e-mail e portanto
 * legítimo. `email_confirm` marca o e-mail como confirmado porque a compra no
 * Guru já é a prova de que ele existe.
 *
 * `app: 'calendario'` é obrigatório no metadata: sem ele o gatilho do outro app
 * que compartilha esta autenticação derruba a criação. `precisa_definir_senha`
 * trava a conta na tela de senha, para ninguém entrar sem nunca ter escolhido
 * uma. É também por ela que se decide, depois, entre convite e ampliado.
 *
 * Erro de rede do Auth (status 0, que o supabase-js dá quando a resposta nem
 * chegou, ou 5xx) é transitório: a conta pode ter sido criada e a resposta se
 * perdido. Como permanente, a venda ia para revisão sem voltar sozinha; como
 * transitório, a próxima tentativa acha a conta e segue.
 */
async function criarConta(admin: SupabaseClient, email: string, nome: string): Promise<string> {
  const { data, error } = await admin.auth.admin.createUser({
    email,
    email_confirm: true,
    user_metadata: { nome: nome || email, app: "calendario", precisa_definir_senha: true },
  });
  if (error || !data?.user) {
    const m = (error?.message ?? "").toLowerCase();
    if (m.includes("rate") || m.includes("limit")) {
      throw transitorio("limite do Auth atingido");
    }
    const lido = (error as { status?: unknown } | null)?.status;
    const httpStatus = typeof lido === "number" ? lido : null;
    if (error && (httpStatus === 0 || (httpStatus !== null && httpStatus >= 500 && httpStatus <= 599)
        || error.name === "AuthRetryableFetchError")) {
      throw transitorio(`falha de rede ou do servidor do Auth ao criar a conta (status ${httpStatus ?? "ausente"}): ${error.message}. A próxima tentativa confere se ela nasceu`);
    }
    if (m.includes("already") && (m.includes("regist") || m.includes("exist"))) {
      // Transitório: a próxima tentativa da fila acha a conta. O texto antigo
      // mandava reprocessar, que era um botão da aba Plataformas.
      throw transitorio("conta apareceu entre a consulta e a criação. A próxima tentativa resolve");
    }
    throw permanente(`não foi possível criar a conta: ${error?.message ?? "sem detalhe"}`);
  }
  return data.user.id;
}

/**
 * Põe o e-mail na FILA. Não envia — nada nesta função envia nada.
 *
 * `enviado_em` nulo é o que marca "devendo": quem for disparar em lote procura
 * exatamente por isso e carimba a data ao mandar. O índice único garante UM
 * convite por pessoa, para sempre — o link é credencial de uso único, e mandar
 * o segundo invalida o primeiro, que é justamente o que o cliente costuma abrir.
 *
 * Devolve "repetido" quando o índice barrou (só o convite tem índice único). É
 * assim que quem chama sabe que a pessoa já tinha convite na fila.
 */
async function enfileirarEmail(
  admin: SupabaseClient, eventoId: string, userId: string, email: string, tipo: string,
): Promise<"ok" | "repetido" | "falhou"> {
  const { error } = await admin.schema(CAL).from("guru_envio_email").insert({
    evento_id: eventoId, user_id: userId, email, tipo, enviado_em: null,
  });
  if (!error) return "ok";
  // 23505 = já existe convite para esta pessoa. É o índice fazendo o trabalho
  // dele, não um erro: segue em frente.
  if (error.code === "23505") return "repetido";
  console.error("guru-processador: não enfileirou o e-mail:", error.message);
  return "falhou";
}

/**
 * Se a conta nunca teve senha: a marca `user_metadata.precisa_definir_senha`,
 * a mesma regra de `lerConta` no enviar-email. Ela é gravada por quem cria
 * conta sem senha (`criarConta` aqui, `criar-usuario` e o convite do
 * enviar-email) e apagada pela tela /redefinir-senha quando a senha é salva.
 *
 * Até 16/09/2026 a pergunta era "a trava de `guru_conta` aponta para esta
 * conta?". Ela errava em dois casos: a conta criada com a resposta perdida
 * (a trava era solta sem usuário) e a gravação do usuário na trava que falhou.
 * Nos dois, a próxima compra mandava o ampliado para quem não tinha senha. A
 * marca é da conta, então não depende de nenhuma gravação daqui.
 *
 * Na dúvida (leitura com erro) responde que não: a pessoa recebe o aviso de
 * ampliado, como antes.
 */
async function contaSemSenha(admin: SupabaseClient, userId: string): Promise<boolean> {
  const { data, error } = await admin.auth.admin.getUserById(userId);
  if (error || !data?.user) {
    console.error("guru-processador: não leu a conta para escolher o e-mail.", error?.message ?? "sem detalhe");
    return false;
  }
  return data.user.user_metadata?.precisa_definir_senha === true;
}

/**
 * Depois deste tempo, a trava de `guru_conta` sem usuário é de uma execução que
 * morreu entre o insert da trava e o `createUser` (limite de tempo da função,
 * por exemplo). A criação leva segundos; 15 minutos é folga de sobra e é o
 * mesmo prazo do modo destravar.
 */
const TRAVA_ABANDONADA_MS = 15 * 60_000;

/**
 * Trava anti-corrida: quem ganha a linha de `guru_conta` deste e-mail é o único
 * que cria a conta. Compra e order bump chegando juntos não viram duas contas.
 * Devolve false quando a linha já existia (23505).
 */
async function pegarTravaDeConta(admin: SupabaseClient, email: string): Promise<boolean> {
  const { error } = await admin.schema(CAL).from("guru_conta").insert({ email_norm: email });
  if (!error) return true;
  if (error.code !== "23505") throw transitorio(`falha na trava de conta: ${error.message}`);
  return false;
}

/**
 * Fica com a trava existente quando ela não tem usuário e tem mais de
 * `TRAVA_ABANDONADA_MS`. Sem isso, toda venda desse e-mail cairia em "outra
 * execução está criando esta conta agora", um erro transitório que nunca se
 * resolveria. Tomar a trava é um update só, que renova `criado_em`: duas
 * execuções chegando juntas não ganham as duas, porque a segunda relê a linha
 * depois da primeira e ela já não está velha. Só é chamada depois de conferir
 * que a conta não existe: a execução que morreu pode ter criado a conta antes
 * de gravar o usuário na trava.
 */
async function tomarTravaAbandonada(admin: SupabaseClient, email: string): Promise<boolean> {
  const limite = new Date(Date.now() - TRAVA_ABANDONADA_MS).toISOString();
  const { data, error } = await admin.schema(CAL).from("guru_conta")
    .update({ criado_em: new Date().toISOString() })
    .eq("email_norm", email).is("user_id", null).lt("criado_em", limite)
    .select("email_norm");
  if (error) throw transitorio(`falha ao conferir a trava de conta: ${error.message}`);
  return Array.isArray(data) && data.length > 0;
}

async function abrirPendencia(
  admin: SupabaseClient, eventoId: string, tipo: string, resumo: string, sugestao: unknown = {},
) {
  await admin.schema(CAL).from("guru_pendencias")
    .insert({ evento_id: eventoId, tipo, resumo, sugestao });
}

/**
 * A conta de quem ainda não tem uma: cria com a trava e põe o convite na fila.
 *
 * Quem perde a trava para outra execução usa a conta que ela criou; sem conta
 * ainda, a trava só é tomada se estiver abandonada (`tomarTravaAbandonada`), e
 * senão a venda tenta de novo mais tarde.
 */
async function contaParaQuemNaoTem(admin: SupabaseClient, ev: Evento, email: string): Promise<string> {
  if (!(await pegarTravaDeConta(admin, email))) {
    const achada = await acharUsuario(admin, email);
    if (achada) return achada;
    if (!(await tomarTravaAbandonada(admin, email))) {
      throw transitorio("outra execução está criando esta conta agora");
    }
  }

  let userId: string;
  try {
    userId = await criarConta(admin, email, ev.contato_nome ?? "");
  } catch (e) {
    // A trava é desta execução e ficou sem usuário. Sem soltá-la, toda nova
    // tentativa esbarraria em "outra execução está criando esta conta agora"
    // por 15 minutos (o limite do Auth, por exemplo, passa antes). O filtro por
    // usuário nulo não toca numa trava que já apontou para uma conta.
    const { error: errSoltar } = await admin.schema(CAL).from("guru_conta")
      .delete().eq("email_norm", email).is("user_id", null);
    if (errSoltar) console.error("guru-processador: não soltou a trava de conta.", errSoltar.message);
    throw e;
  }
  // Falhar aqui não troca o e-mail de ninguém (quem decide entre convite e
  // ampliado é a marca da conta), só deixa a trava sem usuário.
  const { error: errTrava } = await admin.schema(CAL).from("guru_conta")
    .update({ user_id: userId }).eq("email_norm", email);
  if (errTrava) console.error("guru-processador: não gravou a conta na trava.", errTrava.message);
  await enfileirarEmail(admin, ev.id, userId, email, "convite");
  return userId;
}

// ── O processamento de um evento ──────────────────────────────────────────

async function processarEvento(admin: SupabaseClient, ev: Evento, cfg: Config): Promise<string> {
  const objetoId = ev.webhook_type === "subscription"
    ? (ev.assinatura_id ?? ev.transacao_id) : ev.transacao_id;
  if (!objetoId) throw permanente("evento sem id de transação nem de assinatura");

  let status = (ev.status_guru ?? "").toLowerCase();
  let email = ev.contato_email_norm ?? emailNorm(ev.contato_email);
  let produtos = produtosDoEvento(ev);
  let origem: "corpo" | "api" = "corpo";

  // Venda do Kirvano NÃO é conferida na API do Guru, e este desvio é o que faz
  // a segunda plataforma caber no mesmo caminho: o id dela não existe lá, a
  // resposta seria 404, e 404 está classificado como erro PERMANENTE — o evento
  // iria para revisão e não voltaria sozinho, ou seja, ninguém seria liberado.
  // O preço é honesto e está registrado: sem a conferência, a única defesa do
  // Kirvano é o segredo na URL do webhook.
  const ehKirvano = ev.origem === "kirvano";

  // 1. A verdade vem da API.
  let bruto: Record<string, unknown> = obj(ev.payload);
  if (cfg.conferir_na_api && !ehKirvano) {
    const conf = await conferirNaApi(objetoId);
    if (conf) {
      status = conf.status ?? status;
      if (conf.email) email = emailNorm(conf.email);
      if (conf.produtoId) {
        // O produto confirmado manda; os itens do corpo continuam valendo para
        // order bump, que a consulta de uma transação nem sempre detalha.
        // O item do corpo que só trouxe a oferta confirmada é o mesmo principal.
        produtos = [{ produtoId: conf.produtoId, nome: ev.produto_nome ?? "", ofertaId: conf.ofertaId },
                    ...produtos.filter((p) => (p.produtoId ? p.produtoId !== conf.produtoId : p.ofertaId !== conf.ofertaId))];
      }
      origem = "api";
      bruto = conf.bruto;
    }
  }

  // Quem veio só com a oferta ganha o produto dela, antes de qualquer decisão.
  produtos = await completarProdutos(admin, produtos);

  let compradorId: string | null = null;

  // 2. O que fazer com este status. Desconhecido nunca libera.
  const { data: cat } = await admin.schema(CAL).from("guru_status")
    .select("acao").eq("status", status).maybeSingle();
  const acao = cat?.acao as string | undefined;
  if (!acao) {
    await abrirPendencia(admin, ev.id, "status_desconhecido",
      `A plataforma mandou o status "${status || "(vazio)"}", que não está no catálogo. Ninguém foi liberado.`,
      { status });
    return "revisao";
  }

  // 3. Estado por objeto: barra o "aprovado" atrasado depois do reembolso.
  const { data: avancou, error: errObj } = await admin.schema(CAL).rpc("guru_avancar_objeto", {
    p_tipo: ev.webhook_type, p_objeto_id: objetoId, p_status: status,
    p_evento_em: ev.carimbo_origem, p_produto_id: produtos[0]?.produtoId ?? null,
    p_user_id: null, p_email_norm: email || null,
  });
  if (errObj) throw transitorio(`falha ao avançar o objeto: ${errObj.message}`);
  if (avancou === false) {
    // Não avançou: ou é entrega atrasada, ou é este mesmo evento lido de novo
    // (retentativa, volta para a fila). Só o gravado diz qual dos dois.
    const { data: gravado, error: errGravado } = await admin.schema(CAL).from("guru_objeto")
      .select("status_guru, evento_em").eq("tipo", ev.webhook_type).eq("objeto_id", objetoId).maybeSingle();
    if (errGravado) throw transitorio(`falha ao ler o objeto: ${errGravado.message}`);
    // Entrega atrasada. Não é erro: é o desenho funcionando.
    if (!eOEstadoGravado(gravado, status, ev.carimbo_origem)) return "ignorado";
  }

  // 3b. A base de análise (lista de clientes e de vendas).
  //
  // Fica DEPOIS da lápide de propósito: um "aprovado" que chega atrasado, já
  // depois do reembolso, pararia acima — se gravasse antes, a venda apareceria
  // como paga no painel enquanto o acesso, corretamente, estava revogado.
  //
  // E fica ANTES das decisões de acesso, porque reembolso e oferta sem grupo
  // também são vendas e precisam aparecer na lista. Falhar aqui não trava quem
  // pagou: vai para o log e a varredura do `guru-importar` repõe a linha.
  try {
    compradorId = await registrarNaBase(admin, bruto, ehKirvano ? "kirvano" : "guru");
  } catch (e) {
    console.error("guru-processador: base de análise não gravou:", String((e as Error)?.message ?? e));
  }

  if (acao === "aguardar" || acao === "ignorar") return "ignorado";

  if (acao === "revisar") {
    await abrirPendencia(admin, ev.id, `status_${status}`,
      `Venda com status "${status}" precisa de decisão humana. Nada foi alterado.`, { status });
    return "revisao";
  }

  if (!email) throw permanente("venda sem e-mail: não há como identificar o comprador");

  // ── REVOGAR ────────────────────────────────────────────────────────────
  if (acao === "revogar") {
    const userId = await acharUsuario(admin, email);
    if (!userId) {
      // Reembolso de uma venda que nunca virou direito. NÃO morre em silêncio:
      // a lápide já ficou gravada em guru_objeto (passo 3), e é ela que impede
      // a liberação em massa de ressuscitar esta venda depois.
      return "ignorado";
    }
    if (compradorId) await ligarConta(admin, compradorId, userId);

    const { error } = await admin.schema(CAL).from("guru_direitos")
      .update({ status: "revogado", motivo: status, atualizado_em: new Date().toISOString() })
      .eq("user_id", userId).eq("origem_id", objetoId);
    if (error) throw transitorio(`falha ao revogar: ${error.message}`);

    const { error: errSync } = await admin.schema(CAL).rpc("guru_sincronizar_grupos", { p_user_id: userId });
    if (errSync) throw transitorio(`falha ao sincronizar grupos: ${errSync.message}`);
    return "concluido";
  }

  // ── LIBERAR ────────────────────────────────────────────────────────────
  if (cfg.modo_seguro) {
    await abrirPendencia(admin, ev.id, "modo_seguro",
      "O modo seguro está ligado: nenhuma conta é criada automaticamente até alguém desligar.", {});
    return "revisao";
  }

  // Produto e oferta entram no catálogo antes de decidir: o direito precisa da
  // linha do produto (chave estrangeira), e a oferta nova precisa aparecer em
  // Configurações, Grupos de acesso, Ofertas para o admin definir o grupo.
  for (const p of produtos) await garantirProduto(admin, p);

  const agora = new Date();
  // A data da compra, uma só para o pedido inteiro (o order bump foi comprado
  // junto). É dela que se conta a validade de cada oferta, e é ela que vai no
  // `inicio` do direito.
  const compraEm = dataDaCompra(bruto, agora);
  let liberar: Array<{ produtoId: string; ofertaId: string | null; fim: string | null }> = [];
  // "Bloqueado" é o item sem grupo, sem oferta ou sem produto. O que passou da
  // validade tem lista própria, porque a saída é outra (aumentar a validade).
  let bloqueados: Bloqueado[] = [];
  let vencidas: Vencida[] = [];
  const decidir = async () => {
    liberar = [];
    bloqueados = [];
    vencidas = [];
    for (const p of produtos) {
      const r = await resolverAcesso(admin, p, agora, compraEm);
      const nome = r.nome || p.produtoId || p.ofertaId || "";
      if (r.pronto && r.groupId && p.produtoId) {
        liberar.push({ produtoId: p.produtoId, ofertaId: p.ofertaId, fim: r.fim });
      } else if (r.vencida && r.fim && r.dias != null) {
        vencidas.push({ nome, fim: r.fim, dias: r.dias, ofertaId: p.ofertaId });
      } else {
        bloqueados.push({
          nome, produtoId: p.produtoId, ofertaId: p.ofertaId,
          motivo: r.semOferta ? "sem_oferta" : p.produtoId ? "sem_grupo" : "sem_produto",
        });
      }
    }
  };
  await decidir();

  // A corrida com a tela de Ofertas. `guru_reenfileirar_por_oferta` pula o
  // evento em "processando": se o admin der grupo à oferta (ou mudar a
  // validade) depois da leitura acima e antes de este evento terminar, a venda
  // gravaria revisão com a pendência de uma oferta que já libera. A tela, ao
  // chamar o processador, não acharia nada na fila. A venda só sairia dali na
  // próxima mudança de alguma oferta. Por isso, antes de gravar revisão por
  // oferta sem grupo ou compra fora da validade, essas ofertas são relidas e,
  // se alguma agora libera, a decisão é refeita nesta mesma passada (uma vez
  // só). Sobra a janela de milissegundos entre a releitura e a gravação da
  // situação.
  let redecidiu = false;
  const redecidirSeMudou = async (): Promise<boolean> => {
    if (redecidiu) return false;
    const ids = [...new Set([
      ...bloqueados.filter((b) => b.motivo === "sem_grupo").map((b) => b.ofertaId),
      ...vencidas.map((v) => v.ofertaId),
    ].filter((id): id is string => !!id))];
    if (!ids.length || !(await algumaOfertaLiberaAgora(admin, ids, agora, compraEm))) return false;
    redecidiu = true;
    await decidir();
    return true;
  };

  // As pendências de liberação deste evento. Abrem SEMPRE que algum item fica
  // de fora, inclusive no pedido em que o principal libera e só o order bump
  // não: senão quem pagou o bump ficava sem ele e ninguém sabia.
  //
  // Antes de abrir, fecha as que este mesmo evento abriu numa passada anterior:
  // descrevem uma avaliação velha, e ficariam duas. `guru_reenfileirar_por_oferta`
  // já as resolve quando devolve a venda; aqui é a rede para qualquer outra
  // volta à fila. A sugestão leva só os itens de cada pendência.
  const registrarPendencias = async () => {
    const { error: errVelhas } = await admin.schema(CAL).from("guru_pendencias")
      .update({ situacao: "resolvida", resolvido_em: new Date().toISOString() })
      .eq("evento_id", ev.id).eq("situacao", "aberta")
      .in("tipo", ["produto_nao_mapeado", "oferta_vencida"]);
    if (errVelhas) console.error("guru-processador: não fechou as pendências antigas do evento.", errVelhas.message);

    const liberou = liberar.length > 0;
    if (vencidas.length) {
      // `vencimentos` é o último dia de acesso (aaaa-mm-dd) de cada item, a
      // chave de antes; `dias` e `compra_em` explicam de onde ele saiu.
      await abrirPendencia(admin, ev.id, "oferta_vencida", resumoDasVencidas(vencidas, liberou), {
        ofertas: vencidas.map((v) => v.ofertaId), vencimentos: vencidas.map((v) => v.fim.slice(0, 10)),
        dias: vencidas.map((v) => v.dias), compra_em: compraEm, email,
      });
    }
    if (bloqueados.length || !produtos.length) {
      await abrirPendencia(admin, ev.id, "produto_nao_mapeado", resumoDosBloqueados(bloqueados, liberou),
        { produtos: bloqueados.map((b) => b.produtoId), ofertas: bloqueados.map((b) => b.ofertaId), email });
    }
  };

  // Nada a liberar: nenhuma conta é criada, e a venda espera em revisão até a
  // oferta mudar (depois de conferir que ela não mudou agora mesmo).
  if (!liberar.length) await redecidirSeMudou();
  if (!liberar.length) {
    await registrarPendencias();
    return "revisao";
  }

  // Identidade. `auth.users`, nunca `profiles`: a coluna de e-mail de lá já foi
  // editável pelo próprio cliente, e usá-la como chave permitiria sequestrar a
  // compra de um concorrente.
  const achado = await acharUsuario(admin, email);
  const jaExistia = !!achado;
  const userId = achado ?? await contaParaQuemNaoTem(admin, ev, email);

  if (compradorId) await ligarConta(admin, compradorId, userId);

  // O membro de equipe de outro buffet não tem grupo próprio: o dele vem do
  // dono. Gravar aqui não teria efeito nenhum e daria falsa sensação de acesso.
  const { data: ehMembro } = await admin.schema(CAL).from("members")
    .select("id").eq("member_user_id", userId).maybeSingle();
  if (ehMembro) {
    await abrirPendencia(admin, ev.id, "comprador_e_membro",
      "Quem comprou já é membro de equipe de outro buffet e o acesso dele vem do dono. Decida: promover a dono próprio ou vincular a compra ao dono da equipe.",
      { user_id: userId, email });
    return "revisao";
  }

  // Os direitos. Um por (usuário, produto, transação). O fim já veio pronto de
  // `resolverAcesso`: a validade da oferta contada da compra, ou nulo (sem
  // prazo) quando ela não tem dias. O `inicio` é a data da compra (até
  // 06/10/2026 era a hora desta passada): é dela que `guru_recalcular_oferta`
  // conta quando a venda não está na base. Fica numa função porque a decisão
  // refeita pela corrida (logo abaixo) grava de novo: o que já estava liberado
  // é regravado igual.
  const gravarDireitos = async () => {
    for (const { produtoId, ofertaId, fim } of liberar) {
      const { error } = await admin.schema(CAL).from("guru_direitos").upsert({
        user_id: userId, produto_id: produtoId, oferta_id: ofertaId,
        // A plataforma fica registrada onde ela é sempre inequívoca: no direito e
        // na venda. O vínculo em `user_access_groups` continua nascendo 'guru',
        // que ali significa "veio de uma compra" — o CHECK de lá só aceita
        // 'manual' e 'guru', e a reconciliação de `guru_sincronizar_grupos` apaga
        // filtrando por esse valor.
        origem: ehKirvano ? "kirvano" : "guru",
        origem_id: objetoId, status: "ativo", origem_status: status,
        inicio: compraEm, fim,
        verificado_em: origem === "api" ? agora.toISOString() : null,
        atualizado_em: agora.toISOString(),
      }, { onConflict: "user_id,produto_id,origem_id" });
      if (error) throw transitorio(`falha ao gravar o direito: ${error.message}`);
    }

    const { data: sincronizado, error: errSync } = await admin.schema(CAL)
      .rpc("guru_sincronizar_grupos", { p_user_id: userId });
    if (errSync) throw transitorio(`falha ao sincronizar grupos: ${errSync.message}`);
    // Havia grupo a liberar, então sincronizar sem grupo nenhum não é "pronto".
    // Transitório de propósito: a conta, o convite e o direito já estão gravados
    // (a próxima passada os acha e não repete), e o que falta é o banco.
    const faltou = faltouGrupoNaSincronizacao(sincronizado);
    if (faltou) {
      throw transitorio(`a sincronização voltou sem nenhum grupo (${faltou}) para uma oferta com grupo. Se a migração 20260916120000 ainda não foi aplicada, a próxima tentativa resolve depois dela`);
    }
  };
  await gravarDireitos();

  // A corrida (ver acima), agora no pedido misto: entre a primeira leitura e
  // aqui passaram a criação da conta e a sincronização. Se a oferta de um item
  // de fora passou a liberar, ele é gravado já, em vez de virar pendência.
  if ((vencidas.length || bloqueados.length) && await redecidirSeMudou() && liberar.length) {
    await gravarDireitos();
  }

  // Pedido misto: o resto já foi liberado, e só agora as pendências dos itens
  // que ficaram de fora. Gravadas antes, cada retentativa de um erro passageiro
  // as repetia, e o texto "o resto foi liberado" saía antes de ser verdade. Com
  // tudo liberado, a chamada só fecha as pendências de uma passada anterior.
  await registrarPendencias();

  // Cliente que já existia não recebe convite de novo: ele já tem senha. O
  // aviso de "acesso ampliado" também só entra na fila, e uma vez por evento:
  // na volta para a fila, a conta que ESTE evento criou na passada anterior
  // aparece como "já existia", e o convite dela já está na fila.
  //
  // A exceção é a conta que nunca teve senha (`contaSemSenha`, a marca da
  // própria conta): a que este processador criou numa passada que caiu antes
  // do convite, a criada com a resposta do Auth perdida, a criada sem senha em
  // outro lugar. O aviso de ampliado leva ao login, que ela não tem como usar;
  // para ela vai o convite. Se ela já tinha convite (de outra compra), o índice
  // único barra o segundo e entra o aviso de ampliado, como para qualquer
  // cliente que já existia.
  if (jaExistia) {
    const { count: jaNaFila, error: errFila } = await admin.schema(CAL).from("guru_envio_email")
      .select("id", { count: "exact", head: true }).eq("evento_id", ev.id);
    if (errFila) console.error("guru-processador: não conferiu a fila de e-mail do evento.", errFila.message);
    else if (!jaNaFila) {
      const semSenha = await contaSemSenha(admin, userId);
      const convite = semSenha ? await enfileirarEmail(admin, ev.id, userId, email, "convite") : null;
      if (!semSenha || convite === "repetido") await enfileirarEmail(admin, ev.id, userId, email, "ampliado");
    }
  }

  await admin.schema(CAL).from("guru_eventos").update({ user_id: userId }).eq("id", ev.id);
  // Com item de fora o evento fica em revisão, e não concluído: ainda falta
  // decidir esse item. Quando a oferta ganha grupo ou validade nova, a venda
  // volta para a fila e a próxima passada libera o que faltava (o que já foi
  // liberado é regravado igual, sem novo aviso de e-mail).
  return vencidas.length || bloqueados.length ? "revisao" : "concluido";
}

// ── O laço ────────────────────────────────────────────────────────────────

/** Quantos eventos cada lote pega (`guru_pegar_lote`). */
const TAMANHO_DO_LOTE = 20;

/**
 * Até quando a chamada do admin começa lote novo. Fica bem abaixo do limite de
 * tempo da Edge Function (150 s no plano gratuito), porque o lote que começa
 * perto do teto ainda precisa terminar.
 */
const TETO_DA_CHAMADA_DO_ADMIN_MS = 60_000;

async function rodarLote(admin: SupabaseClient): Promise<Record<string, number>> {
  const { data: cfgRow } = await admin.schema(CAL).from("guru_config").select("*").maybeSingle();
  const cfg: Config = {
    processar: cfgRow?.processar ?? true,
    conferir_na_api: cfgRow?.conferir_na_api ?? true,
    modo_seguro: cfgRow?.modo_seguro ?? false,
    contas_por_hora: cfgRow?.contas_por_hora ?? 50,
  };
  if (!cfg.processar) return { desligado: 1 };

  const { data: lote, error } = await admin.schema(CAL).rpc("guru_pegar_lote", { p_limite: TAMANHO_DO_LOTE });
  if (error) throw new Error(`falha ao pegar o lote: ${error.message}`);
  const eventos = (lote ?? []) as Evento[];

  const conta: Record<string, number> = { pegos: eventos.length, concluido: 0, ignorado: 0, revisao: 0, erro: 0 };

  for (const ev of eventos) {
    const agora = new Date().toISOString();
    try {
      const situacao = await processarEvento(admin, ev, cfg);
      conta[situacao] = (conta[situacao] ?? 0) + 1;
      await admin.schema(CAL).from("guru_eventos")
        .update({ situacao, processado_em: agora, erro: null, erro_tipo: null }).eq("id", ev.id);
    } catch (e) {
      conta.erro++;
      const erro = e instanceof ErroDoFluxo ? e : transitorio(String((e as Error)?.message ?? e));
      // Backoff exponencial com teto de uma hora. Erro permanente NÃO recebe
      // `proxima_em`: ele não volta sozinho, espera decisão humana.
      const espera = Math.min(2 ** Math.min(ev.tentativas, 6) * 60_000, 3600_000);
      const proxima = erro.tipo === "transitorio"
        ? new Date(Date.now() + espera).toISOString() : null;
      await admin.schema(CAL).from("guru_eventos").update({
        situacao: erro.tipo === "permanente" ? "revisao" : "erro",
        erro_tipo: erro.tipo, erro: erro.message,
        proxima_em: proxima, processado_em: agora,
      }).eq("id", ev.id);
      if (erro.revisao) {
        await abrirPendencia(admin, ev.id, "erro_permanente", erro.message, {});
      }
      console.error(`guru-processador evento ${ev.id}: [${erro.tipo}] ${erro.message}`);
    }
  }
  return conta;
}

/**
 * A chamada da tela de Ofertas: lotes seguidos enquanto vierem cheios, até
 * `TETO_DA_CHAMADA_DO_ADMIN_MS`.
 *
 * Um lote só não bastava: a oferta que ganha grupo devolve para a fila todas as
 * vendas paradas, com o mesmo `proxima_em`. As pendentes mais antigas vão
 * antes. Com mais de 20, a venda do cliente em questão podia ficar de fora: a
 * tela dizia que deu certo e ela só andava na próxima venda que chegasse pelo
 * webhook. O laço termina: o evento processado sai de "pendente" e o que dá
 * erro transitório só volta depois do backoff (dois minutos ou mais).
 *
 * Devolve a soma dos números de cada lote, `lotes` e `restantes`: quantos
 * eventos continuam em "pendente" no fim (os em backoff não entram, eles têm
 * hora marcada). Sem essa contagem, `restantes` não vem.
 */
async function rodarLotesDoAdmin(admin: SupabaseClient): Promise<Record<string, number>> {
  const inicio = Date.now();
  const soma: Record<string, number> = {};
  let lotes = 0;
  for (;;) {
    const resumo = await rodarLote(admin);
    lotes++;
    for (const [chave, valor] of Object.entries(resumo)) soma[chave] = (soma[chave] ?? 0) + valor;
    if (resumo.pegos !== TAMANHO_DO_LOTE || Date.now() - inicio >= TETO_DA_CHAMADA_DO_ADMIN_MS) break;
  }
  soma.lotes = lotes;
  if (soma.desligado) return soma;

  const { count, error } = await admin.schema(CAL).from("guru_eventos")
    .select("id", { count: "exact", head: true }).eq("situacao", "pendente");
  if (error) console.error("guru-processador: não contou o que ficou na fila.", error.message);
  else if (typeof count === "number") soma.restantes = count;
  return soma;
}

/**
 * Se o JWT do Authorization é de um admin logado. Mesma conferência do
 * enviar-email e da email-fila: a conta vem do Auth (`getUser` com o token) e o
 * papel de `calendario.user_roles`. A service key e a chave pública não são
 * conta de ninguém, então não passam. Qualquer falha de leitura responde que
 * não é admin.
 */
async function eAdminLogado(admin: SupabaseClient, req: Request): Promise<boolean> {
  const bearer = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  if (!bearer) return false;
  const { data: usuario } = await admin.auth.getUser(bearer);
  if (!usuario?.user) return false;
  const { data: papeis } = await admin.schema(CAL).from("user_roles")
    .select("role").eq("user_id", usuario.user.id).eq("role", "admin");
  return !!papeis?.length;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ erro: "Método não suportado" }, 405);

  // A porta (ver o cabeçalho do arquivo). Quem veio com o cabeçalho do segredo
  // é conferido SÓ por ele, antes de qualquer outra coisa; quem veio sem ele
  // precisa ser admin logado e só entra no modo processar.
  const segredoRecebido = req.headers.get("x-guru-secret");
  let quem: "segredo" | "admin" = "admin";
  if (segredoRecebido !== null) {
    const esperado = Deno.env.get("GURU_PROCESSADOR_SECRET") ?? "";
    if (!esperado) return json({ erro: "GURU_PROCESSADOR_SECRET não configurado" }, 503);
    if (!segredoConfere(segredoRecebido, esperado)) return json({ erro: "não autorizado" }, 401);
    quem = "segredo";
  }

  try {
    const admin = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );
    if (quem === "admin" && !(await eAdminLogado(admin, req))) {
      return json({ erro: "não autorizado" }, 401);
    }
    const modo = String(obj(await req.json().catch(() => ({}))).modo ?? "processar");
    // Diagnóstico, catálogo e destravar ficam só com o segredo: nenhuma tela
    // os chama e o diagnóstico mostra a configuração inteira.
    if (quem === "admin" && modo !== "processar") {
      return json({ erro: "este modo só aceita o segredo do processador" }, 403);
    }

    // Diagnóstico da configuração. Existe porque "não provisionou" tem umas
    // seis causas possíveis, e adivinhar qual delas é custa uma tarde. NUNCA
    // devolve o valor de segredo nenhum — só se está presente ou ausente.
    if (modo === "testar") {
      const segredos = {
        GURU_API_TOKEN: !!Deno.env.get("GURU_API_TOKEN"),
        GURU_PROCESSADOR_SECRET: !!Deno.env.get("GURU_PROCESSADOR_SECRET"),
        GURU_URL_SLUG: !!Deno.env.get("GURU_URL_SLUG"),
        GURU_DOC_PEPPER: !!Deno.env.get("GURU_DOC_PEPPER"),
        GURU_ACCOUNT_TOKEN: !!Deno.env.get("GURU_ACCOUNT_TOKEN"),
        APP_URL: Deno.env.get("APP_URL") ?? "(não configurado)",
      };

      let api: Record<string, unknown> = { testado: false, motivo: "GURU_API_TOKEN ausente" };
      const token = Deno.env.get("GURU_API_TOKEN");
      if (token) {
        try {
          const r = await fetch(`${API_BASE}/products`, {
            headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
            signal: AbortSignal.timeout(15_000),
          });
          const amostra = (await r.text().catch(() => "")).slice(0, 300);
          api = {
            testado: true, http: r.status, url: `${API_BASE}/products`,
            veredito:
              r.status === 401 || r.status === 403 ? "token recusado: gere outro no Guru"
              : r.status === 404 ? "token pode estar ok, mas este caminho não existe nesta API"
              : r.ok ? "token funcionando"
              : `resposta inesperada (${r.status})`,
            amostra,
          };
        } catch (e) {
          api = { testado: true, erro: String((e as Error)?.message ?? e) };
        }
      }

      const { data: cfg } = await admin.schema(CAL).from("guru_config").select("*").maybeSingle();
      // Quantas ofertas liberam alguma coisa. Até 16/09/2026 contava os produtos
      // ligados; pela decisão do dono é o grupo da oferta que dá acesso, e zero
      // aqui quer dizer que nenhuma venda nova libera ninguém.
      const { count: ofertasComGrupo } = await admin.schema(CAL).from("guru_ofertas")
        .select("oferta_id", { count: "exact", head: true }).not("group_id", "is", null);
      const { count: fila } = await admin.schema(CAL).from("guru_eventos")
        .select("id", { count: "exact", head: true }).in("situacao", ["pendente", "erro"]);
      // Quantas boas-vindas estão devendo. É o número que diz o tamanho do
      // disparo em lote quando o dono liberar.
      const { count: emailsNaFila } = await admin.schema(CAL).from("guru_envio_email")
        .select("id", { count: "exact", head: true }).is("enviado_em", null);

      return json({ ok: true, segredos, api, config: cfg, ofertas_com_grupo: ofertasComGrupo, fila,
                    emails_esperando_disparo: emailsNaFila });
    }

    // Traz o catálogo de produtos do Guru para dentro de `guru_produtos`.
    // Importar não libera nada: desde 16/09/2026 (decisão do dono) quem libera
    // é o grupo da oferta, e o catálogo só é preciso porque ofertas e direitos
    // apontam para ele por chave estrangeira. Era o botão Atualizar da aba
    // Plataformas, que saiu; nenhuma tela chama este modo, e a venda nova já
    // põe o produto dela no catálogo sozinha (`garantirProduto`).
    //
    // Devolve também os nomes dos campos do primeiro produto — é como se
    // descobre, sem adivinhação, se a chave do produto se chama `internal_id`
    // (como no webhook) ou `id` (como na listagem da API). Errar isso faria o
    // catálogo não casar com o produto que chega na hora da venda.
    if (modo === "catalogo") {
      const token = Deno.env.get("GURU_API_TOKEN");
      if (!token) return json({ erro: "GURU_API_TOKEN não configurado" }, 400);

      const produtos: Array<Record<string, unknown>> = [];
      let cursor: string | null = null;
      for (let pagina = 0; pagina < 10; pagina++) {
        const u = new URL(`${API_BASE}/products`);
        if (cursor) u.searchParams.set("cursor", cursor);
        const r = await fetch(u, {
          headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
          signal: AbortSignal.timeout(20_000),
        });
        if (!r.ok) return json({ erro: `API do Guru devolveu ${r.status}`, pagina }, 502);
        const corpo = obj(await r.json().catch(() => ({})));
        const lote = Array.isArray(corpo.data) ? corpo.data : [];
        produtos.push(...lote.map((x) => obj(x)));
        cursor = texto(corpo.next_cursor) ?? texto(obj(corpo.meta).next_cursor);
        if (!cursor || !lote.length) break;
      }

      let gravados = 0;
      for (const p of produtos) {
        // Aceita as duas grafias: a listagem da API usa `id`, o webhook usa
        // `internal_id`. Guardamos o que existir, dando preferência ao
        // `internal_id` por ser o que chega na hora da venda.
        const pid = texto(p.internal_id) ?? texto(p.id);
        if (!pid) continue;
        const { error } = await admin.schema(CAL).from("guru_produtos").upsert(
          { produto_id: pid, nome: texto(p.name) ?? "", visto_em: new Date().toISOString() },
          { onConflict: "produto_id", ignoreDuplicates: false },
        );
        if (!error) gravados++;
      }

      return json({
        ok: true,
        encontrados: produtos.length,
        gravados,
        campos_do_primeiro: produtos[0] ? Object.keys(produtos[0]).sort() : [],
        tem_internal_id: produtos.some((p) => !!texto(p.internal_id)),
        exemplo: produtos[0]
          ? { id: produtos[0].id, internal_id: produtos[0].internal_id ?? null,
              marketplace_id: produtos[0].marketplace_id, name: produtos[0].name,
              is_active: produtos[0].is_active }
          : null,
      });
    }

    if (modo === "destravar") {
      const { data, error } = await admin.schema(CAL).rpc("guru_destravar", { p_minutos: 15 });
      if (error) throw new Error(error.message);
      return json({ ok: true, destravados: data });
    }
    if (modo !== "processar") {
      return json({ erro: `modo desconhecido: ${modo}`,
                    modos: ["processar", "testar", "catalogo", "destravar"] }, 400);
    }

    // O webhook continua com um lote só, como antes: cada venda que chega é um
    // empurrão novo. A tela precisa da fila andando até o fim, porque depois
    // dela ninguém empurra.
    const resumo = quem === "admin" ? await rodarLotesDoAdmin(admin) : await rodarLote(admin);
    // A chamada da tela fica registrada só com os números: nem quem clicou nem
    // e-mail de cliente vão para o log.
    if (quem === "admin") console.log(`guru-processador: chamado por um admin: ${JSON.stringify(resumo)}`);
    return json({ ok: true, ...resumo });
  } catch (e) {
    console.error("guru-processador:", String((e as Error)?.message ?? e));
    return json({ erro: "erro interno" }, 500);
  }
});
