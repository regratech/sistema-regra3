// Edge Function: guru-importar
//
// Traz o histórico de vendas do Guru para dentro do sistema: quem comprou, o
// quê, quando, por quanto e com qual desfecho. É a matéria-prima do painel de
// análise de clientes e produtos.
//
// O QUE ELA NÃO FAZ, e é o ponto principal:
//   • não cria conta de login
//   • não manda e-mail para ninguém
//   • não libera acesso a nada
//
// Ela só escreve em `guru_compradores` e `guru_vendas`, que são tabelas de
// dado, sem ligação com autenticação. Promover um comprador a usuário é outra
// ação, explícita, feita depois.
//
// A DATA DE INSCRIÇÃO vem junto quando dá: se a transação não a trouxer, a
// função busca o cadastro do contato — com orçamento de 40 buscas por chamada.
// É o suficiente para o botão "Buscar vendas novas" (poucos compradores em 30
// dias) e não vira 2.000 requisições numa reimportação do histórico, onde o
// modo `contatos` continua sendo a ferramenta certa.
//
// COMO ELA LIDA COM VOLUME: a API do Guru pagina e limita a janela de datas.
// Esta função trabalha por um orçamento de tempo (não por "tudo de uma vez"),
// grava onde parou em `guru_importacao` e devolve o estado. Chamar de novo
// continua de onde ficou. Assim ela nunca estoura o tempo da Edge Function nem
// perde o trabalho já feito.
//
// Corpo: { modo?: "vendas" | "contatos", dias?: number, reiniciar?: boolean }
//   dias       até quantos dias atrás buscar (padrão 1095, três anos)
//   reiniciar  ignora o progresso salvo e começa do zero
//
// O modo `contatos` busca outra coisa: a DATA DE INSCRIÇÃO de cada cliente —
// quando a pessoa virou contato no Guru. Ela não sai das vendas (alguém pode
// ter entrado como lead e comprado meses depois) e não é a data em que a linha
// entrou aqui. Corpo: { modo: "contatos", sonda?: true, caminho?: string,
// cursor?: string }. Com `sonda` ele só olha a primeira página e devolve os
// nomes dos campos, sem gravar nada.
//
// Segredos: GURU_PROCESSADOR_SECRET (porta), GURU_API_TOKEN, GURU_DOC_PEPPER
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient, type SupabaseClient } from "jsr:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-guru-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status, headers: { ...cors, "Content-Type": "application/json" },
  });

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
const numero = (v: unknown): number | null => {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

/**
 * Data do Guru para o formato que o Postgres aceita.
 *
 * A API manda epoch em SEGUNDOS (`"created_at": 1720012772`), não texto ISO.
 * Mandar o número cru para uma coluna `timestamptz` faz o Postgres recusar o
 * lote INTEIRO — foi o que aconteceu na primeira importação: 1.000 compradores
 * gravados e zero vendas, porque a tabela de vendas é a única com data.
 *
 * Aceita as duas formas de propósito: se o Guru mudar para ISO, ou se um
 * endpoint devolver diferente do outro, não quebra de novo.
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

// A janela máxima que a API aceita por consulta. Passar disso devolve erro.
const JANELA_DIAS = 180;
// Orçamento de tempo por chamada. A Edge Function tem teto próprio; parar antes
// e salvar o progresso é melhor do que ser cortado no meio e perder a página.
const ORCAMENTO_MS = 55_000;

const ISO = (d: Date) => d.toISOString().slice(0, 10);

async function sha256(valor: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(valor));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Só os status em que o dinheiro efetivamente entrou e ficou. */
const PAGOU = new Set(["approved", "completed", "paid"]);

/**
 * A API pede filtro de data e a documentação não é confiável quanto ao nome dos
 * parâmetros. Descobre na primeira vez e guarda qual funcionou, para não pagar
 * as tentativas em toda página.
 */
async function buscarPagina(
  token: string, ini: string, fim: string, cursor: string | null, grafia: string | null,
): Promise<{ ok: true; dados: Record<string, unknown>; grafia: string } | { ok: false; erro: string }> {
  const grafias = grafia ? [grafia] : ["ordered_at", "started_at", "confirmed_at", "created_at"];

  for (const g of grafias) {
    const u = new URL(`${API_BASE}/transactions`);
    u.searchParams.set(`${g}_ini`, ini);
    u.searchParams.set(`${g}_end`, fim);
    if (cursor) u.searchParams.set("cursor", cursor);

    const r = await fetch(u, {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
      signal: AbortSignal.timeout(25_000),
    });
    if (r.status === 401 || r.status === 403) {
      return { ok: false, erro: "token recusado pela API do Guru" };
    }
    if (r.status === 429) return { ok: false, erro: "a API do Guru pediu para desacelerar (429)" };
    if (!r.ok) continue;
    return { ok: true, dados: obj(await r.json().catch(() => ({}))), grafia: g };
  }
  return { ok: false, erro: "nenhuma grafia de filtro de data foi aceita" };
}

/**
 * Quantas vendas do lote são NOVAS (compra paga que não estava aqui como paga,
 * ver abaixo) e quantas MUDARAM de situação, lido do banco ANTES do upsert.
 *
 * Por que existe: o upsert regrava todas as linhas da página, e o botão
 * Atualizar mostrava essas regravações como vendas trazidas. Em 05/10/2026 ele
 * disse "35 venda(s) trazida(s)" em quatro cliques seguidos sem nenhuma venda
 * nova. O que interessa a quem clica é o que mudou, e isso só se sabe olhando o
 * que já estava gravado antes de gravar por cima.
 *
 * Falhar aqui NÃO para a importação, que é o trabalho de verdade: devolve null
 * e a tela diz só que a busca terminou, sem número. Número errado no aviso foi
 * justamente o defeito que trouxe esta função.
 */
async function contarMudancas(
  admin: SupabaseClient, linhas: Array<Record<string, unknown>>,
): Promise<{ novas: number; statusMudou: number } | null> {
  const ids = [...new Set(linhas.map((l) => String(l.transacao_id)))];
  const antes = new Map<string, string>();
  try {
    // Uma consulta por lote. O corte em 100 é só proteção: o filtro `.in()` vai
    // na URL, e uma página grande do histórico passaria do tamanho que o caminho
    // até o banco aceita. A página do botão (30 dias) cabe numa consulta só.
    for (let i = 0; i < ids.length; i += 100) {
      const { data, error } = await admin.schema(CAL).from("guru_vendas")
        .select("transacao_id, status").in("transacao_id", ids.slice(i, i + 100));
      if (error) {
        console.error("guru-importar: não conferiu as vendas já gravadas.", error.message);
        return null;
      }
      for (const r of (data ?? []) as Array<Record<string, unknown>>) {
        antes.set(String(r.transacao_id), (texto(r.status) ?? "").toLowerCase());
      }
    }
  } catch (e) {
    console.error("guru-importar: não conferiu as vendas já gravadas.", String((e as Error)?.message ?? e));
    return null;
  }

  // VENDA NOVA é compra paga que não estava aqui como paga: a transação que não
  // existia e já chega paga, ou a que existia sem pagar (boleto, pix) e agora
  // pagou. É o que vira linha nova na lista de Clientes, que mostra só compra
  // aprovada, com o contador "N compras aprovadas" ao lado do botão. Contar
  // toda transação que não existia diria "1 venda nova" para um pix cancelado
  // ou expirado (15 das 35 transações do Guru nos 30 dias até 05/10/2026), e o
  // contador ao lado não mexeria. A transação nova que não pagou não entra em
  // conta nenhuma: para quem olha a lista, nada aconteceu.
  let novas = 0;
  let statusMudou = 0;
  // A mesma transação duas vezes no lote conta uma vez só.
  const vistas = new Set<string>();
  for (const l of linhas) {
    const id = String(l.transacao_id);
    if (vistas.has(id)) continue;
    vistas.add(id);
    const anterior = antes.get(id);
    const agora = String(l.status ?? "");
    if (PAGOU.has(agora) && (anterior === undefined || !PAGOU.has(anterior))) novas++;
    else if (anterior !== undefined && anterior !== agora) statusMudou++;
  }
  return { novas, statusMudou };
}

/**
 * Grava um lote de vendas e mantém o resumo do comprador em dia.
 *
 * `vendas` é tudo o que o upsert gravou, inclusive o que só foi regravado igual.
 * `novas` e `statusMudou` são o que de fato mudou (null quando a conferência do
 * que já estava gravado falhou).
 */
async function gravarLote(
  admin: SupabaseClient, vendas: Array<Record<string, unknown>>, pepper: string,
  token: string, orcamento: { contatos: number },
): Promise<{ vendas: number; compradores: number; novas: number | null; statusMudou: number | null }> {
  const compradores = new Map<string, Record<string, unknown>>();
  const linhas: Array<Record<string, unknown>> = [];
  // E-mail sem id de contato já resolvido neste lote: a mesma pessoa em várias
  // vendas custa uma consulta só.
  const porEmail = new Map<string, string | null>();

  for (const v of vendas) {
    const contato = obj(v.contact);
    const produto = obj(v.product);
    const oferta = obj(produto.offer);
    const pagamento = obj(v.payment);
    const datas = obj(v.dates);

    const email = texto(contato.email);
    // Chave do comprador: o id do Guru quando existe; senão o e-mail, que é o
    // que de fato identifica a pessoa para o painel.
    const chaveEmail = email ? `email:${email.toLowerCase()}` : null;
    let compradorId = texto(contato.id) ?? chaveEmail;
    const transacaoId = texto(v.id);
    if (!transacaoId || !compradorId) continue;

    // Sem id de contato, a mesma resolução do processador: se o e-mail já é de
    // um contato do Guru, a venda vai para ele (decisão do dono em 14/09/2026,
    // "junta pelo e-mail"). Falhou a consulta: fica a chave `email:` de sempre
    // e a fusão do fim da rodada junta.
    let linhaExistente = false;
    if (!texto(contato.id) && email && chaveEmail) {
      if (!porEmail.has(chaveEmail)) {
        const { data: achado, error: errAchado } = await admin.schema(CAL)
          .rpc("guru_comprador_por_email", { p_email: email });
        if (errAchado) console.error("guru-importar: não achou o comprador pelo e-mail.", errAchado.message);
        porEmail.set(chaveEmail, !errAchado && typeof achado === "string" && achado ? achado : null);
      }
      const achado = porEmail.get(chaveEmail);
      if (achado && achado !== chaveEmail) {
        compradorId = achado;
        linhaExistente = true;
      }
    }

    const docBruto = String(contato.doc ?? "").replace(/\D/g, "");
    const docHash = docBruto && pepper ? await sha256(`${docBruto}:${pepper}`) : null;

    // A linha achada pelo e-mail é de outro contato que já existe: NÃO entra no
    // upsert, que reescreveria nome, telefone e doc_hash dele (doc_hash com
    // null, inclusive) com o que veio numa venda sem id de contato. Ela já
    // existe, então a chave estrangeira da venda está atendida.
    if (!linhaExistente && !compradores.has(compradorId)) {
      // A DATA DE INSCRIÇÃO não vem na venda: ela mora no cadastro do contato.
      // Primeiro tentamos o que veio junto (custo zero); só então gastamos uma
      // chamada, e com ORÇAMENTO — numa reimportação do histórico inteiro seriam
      // 1.976 idas à API do Guru, o que estoura o tempo da função e não cabe.
      // Para volume, o modo `contatos` continua sendo o certo.
      let cadastro = dataDeCadastro(contato);
      if (!cadastro && texto(contato.id) && orcamento.contatos > 0) {
        orcamento.contatos--;
        cadastro = await cadastroDoContato(token, texto(contato.id)!);
      }

      const comprador: Record<string, unknown> = {
        comprador_id: compradorId,
        nome: texto(contato.name),
        email,
        telefone: texto(contato.phone_number),
        doc_hash: docHash,
        atualizado_em: new Date().toISOString(),
      };
      // Só entra quando tem valor: mandar null apagaria a data que a varredura
      // de contatos já preencheu.
      if (cadastro) comprador.cadastro_guru = cadastro;
      compradores.set(compradorId, comprador);
    }

    const status = (texto(v.status) ?? "").toLowerCase();
    linhas.push({
      transacao_id: transacaoId,
      comprador_id: compradorId,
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
    });
  }

  // Comprador antes da venda: a chave estrangeira exige que ele exista.
  //
  // E os DOIS erros são conferidos. A primeira versão desta função ignorava o
  // retorno e devolvia `linhas.length` como "gravadas" — o Postgres recusava o
  // lote por causa do formato da data e a função relatava sucesso. Foram 1.599
  // vendas "importadas" que nunca existiram. Falha silenciosa é o único tipo de
  // falha que esta integração inteira foi desenhada para não ter.
  //
  // Em DOIS lotes, e não num só: quem tem data de inscrição carrega uma coluna
  // a mais, e o PostgREST recusa um upsert em massa cujos objetos não tenham
  // exatamente as mesmas chaves. Preencher com null resolveria o formato e
  // criaria um problema pior — apagaria a data que a varredura de contatos já
  // gravou.
  const todos = [...compradores.values()];
  for (const grupo of [todos.filter((c) => c.cadastro_guru), todos.filter((c) => !c.cadastro_guru)]) {
    if (!grupo.length) continue;
    const { error } = await admin.schema(CAL).from("guru_compradores")
      .upsert(grupo, { onConflict: "comprador_id", ignoreDuplicates: false });
    if (error) throw new Error(`falha ao gravar compradores: ${error.message}`);
  }
  // A conferência vem antes do upsert das vendas: depois dele toda transação
  // do lote já existe e tudo pareceria regravação.
  let mudancas: { novas: number; statusMudou: number } | null = { novas: 0, statusMudou: 0 };
  if (linhas.length) {
    mudancas = await contarMudancas(admin, linhas);
    const { error } = await admin.schema(CAL).from("guru_vendas")
      .upsert(linhas, { onConflict: "transacao_id", ignoreDuplicates: false });
    if (error) throw new Error(`falha ao gravar vendas: ${error.message}`);
  }
  return {
    vendas: linhas.length, compradores: compradores.size,
    novas: mudancas?.novas ?? null, statusMudou: mudancas?.statusMudou ?? null,
  };
}

// ── Contatos: a data de inscrição ─────────────────────────────────────────

/**
 * Onde a data de cadastro pode estar.
 *
 * A documentação da API do Guru é uma página que só carrega no navegador, então
 * o nome do campo não dá para conferir sem chamar. Em vez de chutar um e falhar
 * calado, tenta os nomes plausíveis e devolve no relatório quantos contatos
 * ficaram sem data — se vier tudo sem data, o nome é outro e o modo `sonda`
 * mostra a lista real de campos.
 */
const CAMPOS_DE_DATA = [
  "created_at", "date_created", "created", "registered_at", "date_add", "signup_at",
];

function dataDeCadastro(c: Record<string, unknown>): string | null {
  for (const k of CAMPOS_DE_DATA) {
    const d = quando(c[k]);
    if (d) return d;
  }
  // Alguns endpoints do Guru agrupam as datas num objeto `dates`.
  const datas = obj(c.dates);
  for (const k of CAMPOS_DE_DATA) {
    const d = quando(datas[k]);
    if (d) return d;
  }
  return null;
}

/** O cadastro de UM contato — usado quando a venda não trouxe a data junto. */
async function cadastroDoContato(token: string, contatoId: string): Promise<string | null> {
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

async function paginaDeContatos(
  token: string, caminho: string, cursor: string | null,
): Promise<{ status: number; dados: Record<string, unknown> }> {
  const u = new URL(`${API_BASE}/${caminho}`);
  if (cursor) u.searchParams.set("cursor", cursor);

  const r = await fetch(u, {
    headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
    signal: AbortSignal.timeout(25_000),
  });
  const dados = r.ok ? obj(await r.json().catch(() => ({}))) : {};
  return { status: r.status, dados };
}

async function importarContatos(
  admin: SupabaseClient, token: string, corpo: Record<string, unknown>, comeco: number,
): Promise<Record<string, unknown>> {
  const caminho = (texto(corpo.caminho) ?? "contacts").replace(/^\/+/, "");
  const sonda = corpo.sonda === true;
  let cursor: string | null = texto(corpo.cursor);

  let paginas = 0;
  let lidos = 0;
  let gravados = 0;
  let semData = 0;
  let campos: string[] = [];

  while (Date.now() - comeco < ORCAMENTO_MS) {
    const r = await paginaDeContatos(token, caminho, cursor);

    if (r.status === 401 || r.status === 403) {
      return { ok: false, erro: "token recusado pela API do Guru" };
    }
    if (r.status === 404) {
      return {
        ok: false,
        erro: `a API do Guru não respondeu em /${caminho}`,
        recado: "Chame de novo passando outro `caminho`.",
      };
    }
    if (r.status === 429) return { ok: false, erro: "a API do Guru pediu para desacelerar (429)" };
    if (r.status < 200 || r.status >= 300) {
      return { ok: false, erro: `a API do Guru devolveu HTTP ${r.status} em /${caminho}` };
    }

    const lote = (Array.isArray(r.dados.data) ? r.dados.data : []).map((x) => obj(x));
    paginas++;
    lidos += lote.length;
    if (!campos.length && lote.length) campos = Object.keys(lote[0]);

    // Sonda: olha e vai embora. Devolve os NOMES dos campos e só os valores que
    // parecem data — o resto do contato é dado pessoal que não precisa passear.
    //
    // Aceita qualquer formato porque serve para espiar QUALQUER caminho da API:
    // a lista devolve `{data:[...]}`, o item devolve `{data:{...}}` ou o objeto
    // pelado, e é justamente isso que a sonda existe para descobrir.
    if (sonda) {
      const cru = r.dados.data ?? r.dados;
      const primeiro = obj(Array.isArray(cru) ? cru[0] : cru);
      const datas: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(primeiro)) {
        if (/date|created|_at$|cadastr/i.test(k)) datas[k] = v;
      }
      return {
        ok: true, sonda: true, caminho,
        formato: Array.isArray(cru) ? `lista de ${cru.length}` : "objeto",
        chaves_da_resposta: Object.keys(r.dados),
        campos: Object.keys(primeiro),
        campos_de_data: datas,
        data_que_seria_usada: dataDeCadastro(primeiro),
        recado: "Nada foi gravado. É só o retrato do que a API devolve.",
      };
    }

    const pares = lote.map((c) => ({
      id: texto(c.id),
      email: texto(c.email),
      em: dataDeCadastro(c),
    })).filter((p) => p.em && (p.id || p.email));
    semData += lote.length - pares.length;

    if (pares.length) {
      const { data, error } = await admin.schema(CAL).rpc("guru_gravar_cadastro", { p_dados: pares });
      if (error) return { ok: false, erro: `falha ao gravar as datas: ${error.message}`, paginas, lidos };
      gravados += Number(data ?? 0);
    }

    const proximo = texto(r.dados.next_cursor) ?? texto(obj(r.dados.meta).next_cursor);
    if (!proximo) {
      return {
        ok: true, modo: "contatos", terminou: true, paginas,
        contatos_lidos: lidos, datas_gravadas: gravados, contatos_sem_data: semData,
        campos,
        recado: gravados
          ? "Data de inscrição preenchida. Nenhuma conta foi criada e nenhum e-mail foi enviado."
          : "Terminou sem gravar nada: provavelmente o campo de data tem outro nome. Rode com { sonda: true }.",
      };
    }
    cursor = proximo;
  }

  return {
    ok: true, modo: "contatos", terminou: false, paginas,
    contatos_lidos: lidos, datas_gravadas: gravados, contatos_sem_data: semData,
    proximo_cursor: cursor, campos,
    recado: "Acabou o tempo desta chamada. Chame de novo mandando o `proximo_cursor` como `cursor`.",
  };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ erro: "Método não suportado" }, 405);

  const admin = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );

  // Duas portas, e a segunda é a que importa no dia a dia.
  //
  // 1. Segredo compartilhado: para chamada entre máquinas (uma rotina, outra
  //    função).
  // 2. Admin logado no sistema: para o BOTÃO da tela. Sem isso, importar exige
  //    colar um segredo no terminal, e segredo colado em terminal é segredo que
  //    uma hora vai parar num lugar errado — já aconteceu nesta integração.
  const segredo = Deno.env.get("GURU_PROCESSADOR_SECRET") ?? "";
  const porSegredo = !!segredo && segredoConfere(req.headers.get("x-guru-secret") ?? "", segredo);

  let porAdmin = false;
  if (!porSegredo) {
    const bearer = (req.headers.get("Authorization") ?? "").replace("Bearer ", "");
    const { data: quem } = await admin.auth.getUser(bearer);
    if (quem?.user) {
      const { data: papeis } = await admin.schema(CAL).from("user_roles")
        .select("role").eq("user_id", quem.user.id).eq("role", "admin");
      porAdmin = (papeis?.length ?? 0) > 0;
    }
  }

  if (!porSegredo && !porAdmin) return json({ erro: "não autorizado" }, 401);

  const token = Deno.env.get("GURU_API_TOKEN");
  if (!token) return json({ erro: "GURU_API_TOKEN não configurado" }, 400);
  const pepper = Deno.env.get("GURU_DOC_PEPPER") ?? "";

  const comeco = Date.now();

  try {
    const corpo = obj(await req.json().catch(() => ({})));

    // Outro assunto, outro endpoint: a data de inscrição vem dos contatos, não
    // das vendas. Sai por aqui antes de montar a janela de datas das vendas.
    if (texto(corpo.modo) === "contatos") {
      const r = await importarContatos(admin, token, corpo, comeco);
      return json({ ...r, segundos: Math.round((Date.now() - comeco) / 1000) });
    }

    const dias = Math.min(Math.max(Number(corpo.dias ?? 1095), 1), 3650);
    const reiniciar = corpo.reiniciar === true;

    const { data: prog } = await admin.schema(CAL).from("guru_importacao")
      .select("*").maybeSingle();

    const limite = new Date(Date.now() - dias * 86_400_000);
    // Onde continuar: o fim da janela atual. Na primeira vez, amanhã (para
    // pegar o que entrou hoje).
    let fim = (!reiniciar && prog?.ate_data)
      ? new Date(`${prog.ate_data}T00:00:00Z`)
      : new Date(Date.now() + 86_400_000);
    let cursor: string | null = reiniciar ? null : (prog?.cursor ?? null);
    let grafia: string | null = null;

    let totalVendas = reiniciar ? 0 : (prog?.vendas ?? 0);
    let totalCompradores = reiniciar ? 0 : (prog?.compradores ?? 0);
    let paginas = reiniciar ? 0 : (prog?.paginas ?? 0);
    let terminou = false;
    let erro: string | null = null;
    let nestaChamada = 0;
    let compradoresNestaChamada = 0;
    // O que mudou de verdade nesta chamada, somado página a página. Uma página
    // sem a conferência deixa a soma inteira em null: um total que esconde uma
    // página sem contagem diria menos do que aconteceu.
    let novasNestaChamada: number | null = 0;
    let statusMudouNestaChamada: number | null = 0;
    const somar = (total: number | null, desta: number | null) =>
      total == null || desta == null ? null : total + desta;
    // Quantas idas à API do Guru esta chamada pode gastar buscando data de
    // inscrição de comprador novo. 40 cobre com folga o uso real do botão
    // "Buscar vendas novas" (poucos compradores em 30 dias) e impede que uma
    // reimportação do histórico vire 2.000 requisições.
    const orcamentoDeContatos = { contatos: 40 };

    while (Date.now() - comeco < ORCAMENTO_MS) {
      if (fim <= limite) { terminou = true; break; }

      const ini = new Date(Math.max(fim.getTime() - JANELA_DIAS * 86_400_000, limite.getTime()));
      const r = await buscarPagina(token, ISO(ini), ISO(fim), cursor, grafia);
      if (!r.ok) { erro = r.erro; break; }

      grafia = r.grafia;
      const lote = (Array.isArray(r.dados.data) ? r.dados.data : []).map((x) => obj(x));
      paginas++;

      if (lote.length) {
        try {
          const g = await gravarLote(admin, lote, pepper, token, orcamentoDeContatos);
          totalVendas += g.vendas;
          nestaChamada += g.vendas;
          compradoresNestaChamada += g.compradores;
          novasNestaChamada = somar(novasNestaChamada, g.novas);
          statusMudouNestaChamada = somar(statusMudouNestaChamada, g.statusMudou);
        } catch (e) {
          // Para aqui e SALVA o progresso. Continuar depois de um lote recusado
          // acumularia buraco no meio do histórico sem ninguém notar.
          erro = String((e as Error)?.message ?? e);
          break;
        }
      }

      const proximo = texto(r.dados.next_cursor) ?? texto(obj(r.dados.meta).next_cursor);
      if (proximo) {
        cursor = proximo;                 // mesma janela, próxima página
      } else {
        cursor = null;                    // janela esgotada: recua no tempo
        fim = ini;
      }
    }

    // A rodada gravou contato do Guru: algum deles pode ser a mesma pessoa de
    // uma linha `email:` que já estava aqui (compra no Kirvano antes de virar
    // contato do Guru). Uma fusão só, no fim, e não por lote: ela varre os
    // e-mails de uma vez e, sem nada para juntar, não escreve nada. Fica ANTES
    // dos totais e do resumo para os dois já saírem com a pessoa contada uma
    // vez. Falhar aqui não desfaz a importação: log e segue.
    if (compradoresNestaChamada > 0) {
      try {
        const { data: unido, error: errUnir } = await admin.schema(CAL)
          .rpc("guru_unir_compradores_por_email", { p_email: null });
        if (errUnir) {
          console.error("guru-importar: não juntou compradores pelo e-mail.", errUnir.message);
        } else if (Number(obj(unido).conflitos ?? 0) > 0) {
          // A fusão manteve a conta do contato do Guru e descartou a outra. O
          // retorno é o único registro disso: sem este log ninguém ficaria sabendo.
          console.error("guru-importar: a fusão pelo e-mail achou contas diferentes nas duas linhas e manteve a do contato do Guru.",
            JSON.stringify(obj(unido).conflitos_detalhe ?? []));
        }
      } catch (e) {
        // Sem este catch, um erro de rede aqui pularia a gravação do progresso
        // logo abaixo, e a próxima chamada recomeçaria de onde já tinha passado.
        console.error("guru-importar: não juntou compradores pelo e-mail.", String((e as Error)?.message ?? e));
      }
    }

    // Totais lidos do BANCO, não somados em memória: a mesma pessoa aparece em
    // páginas diferentes, e o número que interessa é o que está gravado.
    const { count: qtdCompradores } = await admin.schema(CAL).from("guru_compradores")
      .select("comprador_id", { count: "exact", head: true });
    totalCompradores = qtdCompradores ?? totalCompradores;

    const { count: qtdVendas } = await admin.schema(CAL).from("guru_vendas")
      .select("transacao_id", { count: "exact", head: true });
    totalVendas = qtdVendas ?? totalVendas;

    // Primeira compra, última, quantas e quanto gastou. Recalculado do zero
    // porque somar incrementalmente erraria em qualquer reimportação.
    await admin.schema(CAL).rpc("guru_resumir_compradores");

    await admin.schema(CAL).from("guru_importacao").update({
      cursor, ate_data: ISO(fim), paginas, vendas: totalVendas,
      compradores: totalCompradores, terminou, erro,
      iniciado_em: prog?.iniciado_em ?? new Date().toISOString(),
      atualizado_em: new Date().toISOString(),
    }).eq("id", true);

    return json({
      ok: !erro,
      erro,
      terminou,
      // Tudo o que o upsert gravou, inclusive o que só foi regravado igual. Fica
      // pela tela publicada antes de 05/10/2026, que ainda lê este campo.
      importadas_nesta_chamada: nestaChamada,
      // O que o botão Atualizar mostra: compras pagas que não estavam aqui como
      // pagas (transação nova paga, ou boleto e pix que pagaram agora) e as
      // outras mudanças de situação. Transação nova sem pagamento não conta.
      // null quando a conferência falhou em alguma página; a tela então não
      // mostra número.
      novas_nesta_chamada: novasNestaChamada,
      status_mudou_nesta_chamada: statusMudouNestaChamada,
      total_vendas: totalVendas,
      total_compradores: totalCompradores,
      paginas,
      voltou_ate: ISO(fim),
      segundos: Math.round((Date.now() - comeco) / 1000),
      recado: terminou
        ? "Histórico completo. Nenhuma conta foi criada e nenhum e-mail foi enviado."
        : erro
          ? "Parou com erro. O progresso foi salvo; corrija e chame de novo."
          : "Ainda faltam períodos. Chame de novo para continuar de onde parou.",
    });
  } catch (e) {
    console.error("guru-importar:", String((e as Error)?.message ?? e));
    return json({ erro: String((e as Error)?.message ?? e) }, 500);
  }
});
