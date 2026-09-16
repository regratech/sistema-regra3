// Edge Function: guru-processador
//
// Onde mora toda a decisão da integração com o Guru. A `guru-webhook` só grava;
// esta aqui lê a fila e resolve: confere a venda na API do Guru, descobre qual
// grupo o produto libera, cria ou migra a conta e sincroniza os grupos.
//
// ELA NÃO MANDA E-MAIL. Nenhum, em nenhuma situação. O convite de boas-vindas é
// ENFILEIRADO em `guru_envio_email` com `enviado_em` nulo, e quem dispara é
// outra coisa, em lote, quando o dono liberar (decisão de 08/09/2026: "o resto
// tem que estar tudo funcionando, só não quero disparar e-mail porque ali temos
// clientes reais"). Por isso a conta nasce por `createUser` e não por
// `inviteUserByEmail` — este último cria e avisa no mesmo comando.
//
// Também alimenta a BASE DE ANÁLISE (`guru_compradores` e `guru_vendas`), que é
// o que a aba Guru mostra: cliente novo entra na lista com a data de inscrição
// dele, e a coluna "Conta" passa a dizer a verdade. Isso é contabilidade, não
// acesso — se falhar, o cliente é liberado do mesmo jeito.
//
// Roda com `service_role` e NUNCA é chamada de fora: o segredo
// GURU_PROCESSADOR_SECRET protege a porta. Quem a chama é o empurrão do webhook
// (logo depois de gravar) e a rotina periódica.
//
// TRÊS REGRAS QUE VALEM PARA O ARQUIVO INTEIRO:
//
// 1. A VERDADE É A API, NÃO O CORPO DO POST. O `api_token` que chega no webhook
//    é o token da conta — vai igual para todos os destinos e aparece em texto no
//    painel do Guru. Antes de liberar E antes de revogar, a venda é conferida em
//    GET /transactions/{id}. É isso que torna um POST forjado inofensivo nos
//    dois sentidos. Ver docs/GURU.md, decisão 3.
//
// 2. NA DÚVIDA, NÃO LIBERA. Status desconhecido, produto não mapeado, identidade
//    ambígua: tudo isso vira pendência para um humano decidir, nunca acesso.
//    Liberar por omissão é acesso de graça; ignorar por omissão é cliente
//    pagante sem acesso, em silêncio. Revisão é o único default seguro.
//
// 3. ERRO PERMANENTE NÃO ENTRA NO BACKOFF. Um e-mail inválido não melhora se
//    tentar de novo oito vezes — vai direto para revisão. Senão a fila "anda"
//    enquanto falha, e o alarme de fila parada nunca acende.
//
// Modos (no corpo, `{ modo }`):
//   processar   (padrão) consome o lote pendente
//   testar      diagnóstico da configuração — nunca devolve segredo nenhum
//   catalogo    importa os produtos do Guru para o admin mapear na tela
//   destravar   devolve à fila o que ficou preso em "processando"
//
// Segredos:
//   GURU_PROCESSADOR_SECRET  obrigatório — protege a porta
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
    console.error("guru-processador: não ligou a conta ao comprador —", error.message);
  }
}

// ── Produtos ──────────────────────────────────────────────────────────────

interface ProdutoDoEvento { produtoId: string; nome: string; ofertaId: string | null }

/** Produto principal + `items[]`: order bump é produto próprio e libera acesso próprio. */
function produtosDoEvento(ev: Evento): ProdutoDoEvento[] {
  const p = obj(ev.payload);
  const principal = obj(p.product);
  const achados: ProdutoDoEvento[] = [];

  const id = texto(principal.internal_id) ?? ev.produto_id;
  if (id) achados.push({ produtoId: id, nome: texto(principal.name) ?? ev.produto_nome ?? "", ofertaId: texto(obj(principal.offer).id) ?? ev.oferta_id });

  if (Array.isArray(p.items)) {
    for (const item of p.items) {
      const i = obj(item);
      const iid = texto(i.internal_id);
      if (iid) achados.push({ produtoId: iid, nome: texto(i.name) ?? "", ofertaId: texto(i.offer) });
    }
  }

  const vistos = new Set<string>();
  return achados.filter((a) => (vistos.has(a.produtoId) ? false : (vistos.add(a.produtoId), true)));
}

/**
 * O sistema APRENDE o produto na primeira venda, mas ele nasce desligado e sem
 * grupo: nada é liberado até o admin dizer o que aquele produto abre. Mesma
 * disciplina da tela de criar usuário, que recusa cadastro sem grupo.
 */
async function garantirProduto(admin: SupabaseClient, p: ProdutoDoEvento) {
  await admin.schema(CAL).from("guru_produtos")
    .upsert({ produto_id: p.produtoId, nome: p.nome, visto_em: new Date().toISOString() },
            { onConflict: "produto_id", ignoreDuplicates: false });
  if (p.ofertaId) {
    await admin.schema(CAL).from("guru_ofertas")
      .upsert({ oferta_id: p.ofertaId, produto_id: p.produtoId, visto_em: new Date().toISOString() },
              { onConflict: "oferta_id", ignoreDuplicates: false });
  }
}

/**
 * O instante em que vence a oferta com vencimento no dia `dia` (aaaa-mm-dd): o
 * fim do dia em Brasília, a mesma conta de `calendario.guru_fim_do_vencimento`
 * e de `fimDoDiaEmSP` no front.
 */
function fimDoVencimento(dia: string): string {
  return `${dia}T23:59:59.999-03:00`;
}

/**
 * O grupo e o prazo que valem: a oferta manda, o produto é a rede.
 *
 * O fim do acesso (migração 20260915210000): o VENCIMENTO da oferta, quando
 * existe, igual para todo mundo que comprou; senão os dias da oferta, senão os
 * do produto, contados de agora; senão vitalício. Oferta já vencida não fica
 * pronta: sem isto a conta era criada e o convite ia para a fila de alguém que
 * nasceria sem acesso nenhum.
 */
async function resolverAcesso(admin: SupabaseClient, p: ProdutoDoEvento, agora: Date) {
  const { data: prod } = await admin.schema(CAL).from("guru_produtos")
    .select("group_id, ativo, duracao_dias, exige_oferta_mapeada, nome")
    .eq("produto_id", p.produtoId).maybeSingle();
  const { data: of } = p.ofertaId
    ? await admin.schema(CAL).from("guru_ofertas")
        .select("group_id, duracao_dias, data_vencimento").eq("oferta_id", p.ofertaId).maybeSingle()
    : { data: null };

  const groupId = of?.group_id ?? prod?.group_id ?? null;
  const dias = of?.duracao_dias ?? prod?.duracao_dias ?? null;
  const vencimento = (of?.data_vencimento as string | null | undefined) ?? null;
  const fim = vencimento
    ? fimDoVencimento(vencimento)
    : dias ? new Date(agora.getTime() + dias * 86_400_000).toISOString() : null;
  const exigeOferta = !!prod?.exige_oferta_mapeada;
  // Na mesma ordem de `guru_acessos_por_compras`: desligado, sem grupo e oferta
  // não mapeada vêm ANTES de vencido. Senão a pendência mandava mudar o
  // vencimento de um produto que nem está ligado, e depois de mudar abria outra.
  const configurado = !!prod?.ativo && !!groupId && (!exigeOferta || !!of?.group_id);
  const vencida = configurado && !!vencimento && new Date(fim!).getTime() <= agora.getTime();
  return { groupId, fim, vencimento, vencida, pronto: configurado && !vencida, nome: prod?.nome ?? p.nome };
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
 * uma.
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
    if (m.includes("already") && (m.includes("regist") || m.includes("exist"))) {
      throw transitorio("conta apareceu entre a consulta e a criação. Reprocessar resolve");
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
 */
async function enfileirarEmail(
  admin: SupabaseClient, eventoId: string, userId: string, email: string, tipo: string,
) {
  const { error } = await admin.schema(CAL).from("guru_envio_email").insert({
    evento_id: eventoId, user_id: userId, email, tipo, enviado_em: null,
  });
  // 23505 = já existe convite para esta pessoa. É o índice fazendo o trabalho
  // dele, não um erro: segue em frente.
  if (error && error.code !== "23505") {
    console.error("guru-processador: não enfileirou o e-mail —", error.message);
  }
}

async function abrirPendencia(
  admin: SupabaseClient, eventoId: string, tipo: string, resumo: string, sugestao: unknown = {},
) {
  await admin.schema(CAL).from("guru_pendencias")
    .insert({ evento_id: eventoId, tipo, resumo, sugestao });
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
        produtos = [{ produtoId: conf.produtoId, nome: ev.produto_nome ?? "", ofertaId: conf.ofertaId },
                    ...produtos.filter((p) => p.produtoId !== conf.produtoId)];
      }
      origem = "api";
      bruto = conf.bruto;
    }
  }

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
    // Entrega atrasada. Não é erro: é o desenho funcionando.
    return "ignorado";
  }

  // 3b. A base de análise (lista de clientes e de vendas).
  //
  // Fica DEPOIS da lápide de propósito: um "aprovado" que chega atrasado, já
  // depois do reembolso, pararia acima — se gravasse antes, a venda apareceria
  // como paga no painel enquanto o acesso, corretamente, estava revogado.
  //
  // E fica ANTES das decisões de acesso, porque reembolso e produto sem grupo
  // também são vendas e precisam aparecer na lista. Falhar aqui não trava quem
  // pagou: vai para o log e a varredura do `guru-importar` repõe a linha.
  try {
    compradorId = await registrarNaBase(admin, bruto, ehKirvano ? "kirvano" : "guru");
  } catch (e) {
    console.error("guru-processador: base de análise não gravou —", String((e as Error)?.message ?? e));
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

  // O produto entra no catálogo mesmo sem estar mapeado — é assim que ele
  // aparece na tela para o admin decidir o que libera.
  for (const p of produtos) await garantirProduto(admin, p);

  const agora = new Date();
  const liberar: Array<{ p: ProdutoDoEvento; groupId: string; fim: string | null }> = [];
  const bloqueados: string[] = [];
  const vencidas: Array<{ nome: string; vencimento: string; ofertaId: string | null }> = [];
  for (const p of produtos) {
    const r = await resolverAcesso(admin, p, agora);
    if (r.pronto && r.groupId) liberar.push({ p, groupId: r.groupId, fim: r.fim });
    else if (r.vencida && r.vencimento) vencidas.push({ nome: r.nome || p.produtoId, vencimento: r.vencimento, ofertaId: p.ofertaId });
    else bloqueados.push(r.nome || p.produtoId);
  }

  // Pagou uma oferta que já venceu. Pendência própria, e não "sem grupo": o
  // produto está configurado, e quem resolve é mudar o vencimento (ou devolver
  // o dinheiro), não definir grupo. Abre SEMPRE que houver oferta vencida,
  // inclusive num pedido em que o principal libera e só o order bump venceu:
  // senão quem pagou o bump ficava sem ele e ninguém sabia. No pedido misto ela
  // só é gravada no FIM, depois de liberar o resto: gravada antes, cada nova
  // tentativa de um erro passageiro (limite do Auth, falha na sincronização)
  // repetia a pendência, e o texto "o resto foi liberado" saía antes de ser.
  const dia = (iso: string) => iso.split("-").reverse().join("/");
  const pendenciaDasVencidas = (resto: string) => abrirPendencia(admin, ev.id, "oferta_vencida",
    `Venda ${liberar.length ? "com" : "de"} oferta vencida (${vencidas.map((v) => `${v.nome}, vencida em ${dia(v.vencimento)}`).join("; ")}). ${resto}`,
    { ofertas: vencidas.map((v) => v.ofertaId), vencimentos: vencidas.map((v) => v.vencimento), email });

  if (vencidas.length && !liberar.length) {
    await pendenciaDasVencidas(
      "Nenhuma conta foi criada. Se ela ainda deve liberar acesso, mude o vencimento em Grupos de acesso, Ofertas e libere.");
    if (!bloqueados.length) return "revisao";
  }

  if (!liberar.length) {
    await abrirPendencia(admin, ev.id, "produto_nao_mapeado",
      `Venda de produto sem grupo definido (${bloqueados.join(", ")}). Nenhuma conta foi criada. Defina o grupo em Plataformas, Produtos e libere.`,
      { produtos: produtos.map((p) => p.produtoId), email });
    return "revisao";
  }

  // Identidade. `auth.users`, nunca `profiles`: a coluna de e-mail de lá já foi
  // editável pelo próprio cliente, e usá-la como chave permitiria sequestrar a
  // compra de um concorrente.
  let userId = await acharUsuario(admin, email);
  const jaExistia = !!userId;

  if (!userId) {
    // Trava anti-corrida: quem ganha esta linha é o único que cria a conta.
    // Compra + order bump chegando juntos não viram duas contas.
    const { error: errTrava } = await admin.schema(CAL).from("guru_conta")
      .insert({ email_norm: email });
    if (errTrava && errTrava.code !== "23505") {
      throw transitorio(`falha na trava de conta: ${errTrava.message}`);
    }
    if (errTrava?.code === "23505") {
      userId = await acharUsuario(admin, email);
      if (!userId) throw transitorio("outra execução está criando esta conta agora");
    } else {
      userId = await criarConta(admin, email, ev.contato_nome ?? "");
      await admin.schema(CAL).from("guru_conta").update({ user_id: userId }).eq("email_norm", email);
      await enfileirarEmail(admin, ev.id, userId, email, "convite");
    }
  }

  if (compradorId && userId) await ligarConta(admin, compradorId, userId);

  // O membro de equipe de outro buffet não tem grupo próprio: o dele vem do
  // dono. Gravar aqui não teria efeito nenhum e daria falsa sensação de acesso.
  const { data: ehMembro } = await admin.schema(CAL).from("members")
    .select("id").eq("member_user_id", userId).maybeSingle();
  if (ehMembro) {
    await abrirPendencia(admin, ev.id, "comprador_e_membro",
      "Quem comprou já é membro de equipe de outro buffet, e o acesso dele vem do dono. Decida: promover a dono próprio ou vincular a compra ao dono da equipe.",
      { user_id: userId, email });
    return "revisao";
  }

  // Os direitos. Um por (usuário, produto, transação). O fim já veio pronto de
  // `resolverAcesso`: o vencimento da oferta ou os dias contados de agora.
  for (const { p, fim } of liberar) {
    const { error } = await admin.schema(CAL).from("guru_direitos").upsert({
      user_id: userId, produto_id: p.produtoId, oferta_id: p.ofertaId,
      // A plataforma fica registrada onde ela é sempre inequívoca: no direito e
      // na venda. O vínculo em `user_access_groups` continua nascendo 'guru',
      // que ali significa "veio de uma compra" — o CHECK de lá só aceita
      // 'manual' e 'guru', e a reconciliação de `guru_sincronizar_grupos` apaga
      // filtrando por esse valor.
      origem: ehKirvano ? "kirvano" : "guru",
      origem_id: objetoId, status: "ativo", origem_status: status,
      inicio: agora.toISOString(), fim,
      verificado_em: origem === "api" ? agora.toISOString() : null,
      atualizado_em: agora.toISOString(),
    }, { onConflict: "user_id,produto_id,origem_id" });
    if (error) throw transitorio(`falha ao gravar o direito: ${error.message}`);
  }

  const { error: errSync } = await admin.schema(CAL).rpc("guru_sincronizar_grupos", { p_user_id: userId });
  if (errSync) throw transitorio(`falha ao sincronizar grupos: ${errSync.message}`);

  // O resto do pedido já foi liberado: agora sim a pendência da oferta vencida.
  if (vencidas.length) {
    await pendenciaDasVencidas(
      "O resto do pedido foi liberado, a oferta vencida não. Se ela ainda deve liberar acesso, mude o vencimento em Grupos de acesso, Ofertas e reprocesse.");
  }

  // Cliente que já existia não recebe convite de novo — ele já tem senha. O
  // aviso de "acesso ampliado" também só entra na fila.
  if (jaExistia) await enfileirarEmail(admin, ev.id, userId, email, "ampliado");

  await admin.schema(CAL).from("guru_eventos").update({ user_id: userId }).eq("id", ev.id);
  return "concluido";
}

// ── O laço ────────────────────────────────────────────────────────────────

async function rodarLote(admin: SupabaseClient): Promise<Record<string, number>> {
  const { data: cfgRow } = await admin.schema(CAL).from("guru_config").select("*").maybeSingle();
  const cfg: Config = {
    processar: cfgRow?.processar ?? true,
    conferir_na_api: cfgRow?.conferir_na_api ?? true,
    modo_seguro: cfgRow?.modo_seguro ?? false,
    contas_por_hora: cfgRow?.contas_por_hora ?? 50,
  };
  if (!cfg.processar) return { desligado: 1 };

  const { data: lote, error } = await admin.schema(CAL).rpc("guru_pegar_lote", { p_limite: 20 });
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

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ erro: "Método não suportado" }, 405);

  const esperado = Deno.env.get("GURU_PROCESSADOR_SECRET") ?? "";
  if (!esperado) return json({ erro: "GURU_PROCESSADOR_SECRET não configurado" }, 503);
  if (!segredoConfere(req.headers.get("x-guru-secret") ?? "", esperado)) {
    return json({ erro: "não autorizado" }, 401);
  }

  try {
    const admin = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );
    const modo = String(obj(await req.json().catch(() => ({}))).modo ?? "processar");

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
      const { count: produtos } = await admin.schema(CAL).from("guru_produtos")
        .select("produto_id", { count: "exact", head: true }).eq("ativo", true);
      const { count: fila } = await admin.schema(CAL).from("guru_eventos")
        .select("id", { count: "exact", head: true }).in("situacao", ["pendente", "erro"]);
      // Quantas boas-vindas estão devendo. É o número que diz o tamanho do
      // disparo em lote quando o dono liberar.
      const { count: emailsNaFila } = await admin.schema(CAL).from("guru_envio_email")
        .select("id", { count: "exact", head: true }).is("enviado_em", null);

      return json({ ok: true, segredos, api, config: cfg, produtos_ativos: produtos, fila,
                    emails_esperando_disparo: emailsNaFila });
    }

    // Traz o catálogo de produtos do Guru para dentro de `guru_produtos`, para
    // o admin mapear na tela sem digitar UUID nenhum. Todos entram DESLIGADOS e
    // sem grupo: importar não é liberar.
    //
    // Devolve também os nomes dos campos do primeiro produto — é como se
    // descobre, sem adivinhação, se a chave do produto se chama `internal_id`
    // (como no webhook) ou `id` (como na listagem da API). Errar isso faria
    // todo de-para não casar na hora da venda.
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

    return json({ ok: true, ...(await rodarLote(admin)) });
  } catch (e) {
    console.error("guru-processador:", String((e as Error)?.message ?? e));
    return json({ erro: "erro interno" }, 500);
  }
});
