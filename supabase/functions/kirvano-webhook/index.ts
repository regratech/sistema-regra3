// Edge Function: kirvano-webhook
//
// A porta de entrada das vendas do Kirvano. Ela faz UMA coisa: autentica,
// normaliza o payload para o formato do Guru e grava o evento na MESMA fila
// (`calendario.guru_eventos`). Não decide nada, não cria conta e NÃO MANDA
// E-MAIL NENHUM. Quem decide é a `guru-processador`, a mesma que já atende o
// Guru, e é de lá que o Kirvano herda, de graça, a garantia de que nenhum
// e-mail sai: ela apenas enfileira em `guru_envio_email` com `enviado_em` nulo,
// e não existe consumidor dessa fila.
//
// Por que tão pouco aqui: se a taxa de falha deste endpoint subir, a plataforma
// pode desativar o webhook, e TODAS as vendas param de provisionar em silêncio.
// Um INSERT é o menor código que se consegue escrever nesta posição. Por isso
// também a resposta é 200 sempre que a autenticação confere — inclusive para
// duplicata, status que ignoramos e produto desconhecido. "Não me interessa"
// não é falha de entrega.
//
// A IDEIA CENTRAL, e é ela que faz a integração inteira ser pequena: o payload
// do Kirvano é NORMALIZADO aqui para o formato do Guru. Como o resto do caminho
// (produtosDoEvento, registrarNaBase, garantirProduto, resolverAcesso,
// guru_avancar_objeto, guru_sincronizar_grupos) lê o formato do Guru, ele
// continua funcionando sem uma linha de mudança. Sem isso, `registrarNaBase`
// leria `contact`, `product`, `payment` e `dates` num payload que não tem nada
// disso e gravaria a venda toda vazia.
//
// AUTENTICAÇÃO — o segredo mora NA URL, como no Guru.
//
// O formulário de webhook do Kirvano tem Nome, URL, Token, Produto e Evento.
// Não há assinatura HMAC documentada em fonte nenhuma, e a documentação NÃO diz
// em qual cabeçalho o Token viaja. Então quem autentica de verdade é a própria
// URL carregar um segredo nosso:
//
//     https://<projeto>.supabase.co/functions/v1/kirvano-webhook/<KIRVANO_URL_SLUG>
//
// Três consequências que valem registrar:
//   • Esta função precisa ser PÚBLICA (verify_jwt = false). Não é preguiça: o
//     painel do Kirvano não tem onde colocar a chave anônima que o gateway do
//     Supabase exige. É o mesmo que já vale para a `guru-webhook`.
//   • Segredo em URL vaza mais fácil que cabeçalho (log de proxy, histórico,
//     print de tela). Se escapar, troca-se KIRVANO_URL_SLUG e cola-se a URL
//     nova no painel.
//   • E aqui está a diferença honesta para o Guru: no Guru, quem torna um POST
//     forjado inofensivo não é o segredo, é a processadora conferir a venda em
//     GET /transactions/{id} antes de liberar. O Kirvano não tem API de
//     conferência documentada, então para ele o segredo da URL é a única
//     defesa. Três coisas seguram o estrago: o segredo é longo e aleatório,
//     nada é liberado enquanto a oferta não tiver grupo definido em
//     Configurações, Grupos de acesso, Ofertas (e nem depois do vencimento
//     dela), e nenhum e-mail sai. Até 16/09/2026 a barreira era o produto
//     ligado na aba Plataformas; pela decisão do dono dessa data a aba saiu e
//     vale só a oferta. Por isso pôr grupo numa oferta do Kirvano abre acesso
//     para qualquer chamada que tenha o segredo da URL e aquele id.
//
// Segredos (Supabase → Edge Functions → Secrets):
//   KIRVANO_URL_SLUG         OBRIGATÓRIO — o segredo que vai no fim da URL
//   KIRVANO_TOKEN            OPCIONAL — o valor colado no campo Token do painel
//   GURU_PROCESSADOR_SECRET  já existe — serve para empurrar a fila
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });
}

// Teto do corpo, em bytes. Uma venda da Kirvano tem alguns kB; qualquer coisa
// acima disto não é venda. O teto existe porque o isolate que roda esta função
// é compartilhado: um corpo de dezenas de MB o derruba por falta de memória, e
// junto vão as entregas legítimas que estiverem em voo naquele instante.
const LIMITE_CORPO = 1_000_000;

/** Comparação em tempo constante — o mesmo helper da `guru-webhook`. */
function segredoConfere(recebido: string, esperado: string): boolean {
  const enc = new TextEncoder();
  const a = enc.encode(recebido);
  const b = enc.encode(esperado);
  if (a.length !== b.length) return false;
  let diferenca = 0;
  for (let i = 0; i < a.length; i++) diferenca |= a[i] ^ b[i];
  return diferenca === 0;
}

const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : {};

// ╔══════════════════════ ESPELHO-KIRVANO-INICIO ══════════════════════╗

// O prefixo que separa os dois mundos. `guru_vendas.transacao_id` e a chave
// primária de `guru_objeto` são globais, sem espaço de nome por plataforma: um
// id do Kirvano que por acaso fosse igual a um id do Guru sobrescreveria uma
// venda REAL no upsert, sem erro nenhum. Por isso toda chave que nasce aqui já
// nasce prefixada. Isso protege também a chave do React na tela de clientes,
// que é `key={l.transacao_id}`.
const PREFIXO = 'kirvano:';

/** Texto aparado, sempre string. Quem precisa de nulo usa `ouNulo`. */
const str = (v: unknown): string => (v == null ? '' : String(v).trim());
const ouNulo = (v: unknown): string | null => str(v) || null;
const mapa = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};

// ── Duas funções vindas de src/lib/guru.ts ────────────────────────────────
//
// Elas estão DENTRO do espelho de propósito, e isto conserta um defeito real:
// enquanto moravam fora das marcas, o teste de igualdade passava verde
// comparando todo o resto enquanto justamente a chave de idempotência podia
// divergir, em silêncio, entre o lado que tem teste e o lado que roda em
// produção. Divergir aqui não quebra nada na cara: muda a FORMA da chave, e aí
// o mesmo evento reenviado ganha chave nova, escapa da violação de chave única
// e é gravado duas vezes — a retentativa da plataforma deixa de ser
// inofensiva. Dentro das marcas, essa diferença vira teste vermelho.
//
// `src/lib/guru.ts` continua sendo a origem; aqui é um recorte dele, sem o
// helper `texto` (o espelho tem o seu próprio `str`, de comportamento igual).
// Que a cópia não se afastou da origem, quem prova é um teste em
// `src/test/kirvano.test.ts`.
const normalizarEmail = (v: unknown) => String(v ?? '').trim().toLowerCase();

function chaveDoEvento(e: {
  tipo?: string | null;
  objetoId?: string | null;
  status?: string | null;
  ciclo?: string | number | null;
}): string {
  const partes = [
    String(e.tipo ?? '').trim() || 'transaction',
    String(e.objetoId ?? '').trim() || 'sem-objeto',
    normalizarEmail(e.status) || 'sem-status',
    String(e.ciclo ?? '').trim() || '0',
  ];
  return partes.join(':');
}

export interface CompradorKirvano {
  nome: string | null;
  email: string | null;
}

export interface ProdutoKirvano {
  /** Já prefixado: 'kirvano:<id do produto no Kirvano>'. */
  produtoId: string;
  nome: string;
  /** O que a venda vende de fato; os demais são order bump. */
  principal: boolean;
  /**
   * Já prefixado: 'kirvano:<offer_id>'. Quando o Kirvano não manda oferta, é o
   * id do PRODUTO ('kirvano:<id do produto>'): o produto faz as vezes de oferta
   * (decisão do dono em 15/09/2026). Até então ficava nulo, e a venda não tinha
   * como ganhar vencimento nem grupo por oferta.
   */
  ofertaId: string | null;
  /**
   * O nome da oferta. Quando o Kirvano não manda oferta, vale o nome do
   * produto: decisão do dono em 14/09/2026, só para o Kirvano, para a coluna
   * Oferta da lista de clientes não ficar em branco.
   */
  ofertaNome: string;
}

export interface EventoKirvano {
  vendaId: string | null;
  checkoutId: string | null;
  /** O nome do evento como o Kirvano mandou, sem tradução. Só para auditoria. */
  eventoCru: string | null;
  /** Já traduzido para o vocabulário de `calendario.guru_status`. */
  status: string | null;
  comprador: CompradorKirvano;
  produtos: ProdutoKirvano[];
  principal: ProdutoKirvano | null;
  transacaoId: string | null;
  compradorId: string | null;
  eventoChave: string;
  /** ISO, NUNCA nulo. O porquê está em `dataDoPayload`. */
  carimbo: string;
  /** O payload no formato que o resto do caminho do Guru já entende. */
  normalizado: Record<string, unknown>;
}

/**
 * O de-para de vocabulário, e é ele que faz o Kirvano falar a língua do
 * catálogo `calendario.guru_status` sem que o catálogo precise ser tocado.
 *
 * Por que traduzir na borda em vez de inserir o vocabulário do Kirvano no
 * catálogo: `calendario.guru_avancar_objeto` busca o status com
 * `where s.status = v_status`, SEM filtro de origem. Com 'approved' existindo
 * duas vezes, esse `select ... into` do plpgsql pegaria uma linha ARBITRÁRIA e
 * não levantaria erro nenhum — a lápide passaria a usar o rank errado em
 * silêncio e evento atrasado deixaria de ser barrado.
 *
 * ARMADILHA, e ela custa acesso de cliente: PIX_EXPIRED e BANK_SLIP_EXPIRED
 * NÃO podem virar 'expired'. No catálogo 'expired' significa assinatura vencida
 * e a ação dele é REVOGAR; um Pix que venceu sem ninguém pagar passaria a
 * CORTAR o acesso de quem já tinha. Eles viram 'failed', que é ignorar.
 *
 * Os dez destinos abaixo foram conferidos linha a linha no catálogo vivo.
 */
export const STATUS_KIRVANO: Readonly<Record<string, string>> = {
  SALE_APPROVED: 'approved',
  SUBSCRIPTION_RENEWED: 'active',
  SALE_REFUNDED: 'refunded',
  SALE_CHARGEBACK: 'chargeback',
  SUBSCRIPTION_CANCELED: 'canceled',
  SUBSCRIPTION_EXPIRED: 'expired',
  SALE_REFUSED: 'rejected',
  ABANDONED_CART: 'abandoned',
  PIX_GENERATED: 'waiting_payment',
  BANK_SLIP_GENERATED: 'waiting_payment',
  PIX_EXPIRED: 'failed',
  BANK_SLIP_EXPIRED: 'failed',
};

/**
 * O nome do evento, e o campo que NÃO pode ser lido.
 *
 * `type` vale 'ONE_TIME' ou 'RECURRING' no Kirvano: é o tipo de cobrança, não o
 * evento. Ler ele como evento mandaria todo status para revisão, e é o engano
 * mais fácil de cometer neste payload.
 */
export function eventoDoPayload(payload: unknown): string | null {
  const p = mapa(payload);
  return ouNulo(str(p.event) || str(p.event_type) || str(p.event_description));
}

/**
 * O status que o catálogo entende.
 *
 * Evento desconhecido NÃO é traduzido: devolve o valor cru em minúsculas, que
 * não vai estar no catálogo, e aí o processador abre pendência
 * 'status_desconhecido' e devolve 'revisao'. É o único padrão seguro: ninguém é
 * liberado e ninguém é revogado por engano.
 */
export function traduzirStatus(evento: unknown): string | null {
  const bruto = str(evento);
  if (!bruto) return null;
  const chave = bruto.toUpperCase().replace(/[\s-]+/g, '_');
  return STATUS_KIRVANO[chave] ?? bruto.toLowerCase();
}

/**
 * O identificador da venda. Aceita mais de uma grafia em vez de chutar uma: o
 * payload confirmado usa `sale_id`, mas a documentação do Kirvano não é
 * completa e checkout_id é o último recurso.
 */
export function vendaDoPayload(payload: unknown): string | null {
  const p = mapa(payload);
  return ouNulo(
    str(p.sale_id) || str(p.order_id) || str(p.transaction_id) || str(p.id) || str(p.checkout_id),
  );
}

export function checkoutDoPayload(payload: unknown): string | null {
  return ouNulo(mapa(payload).checkout_id);
}

/**
 * Nome e e-mail do comprador, que são dois dos três campos que o dono pediu.
 *
 * O e-mail sai normalizado em minúsculas e sem espaço pelo mesmo motivo do
 * Guru: "Joao@Buffet.com " e "joao@buffet.com" viram duas contas e dois
 * workspaces de CRM. Sem e-mail devolve null, e é isso que faz o processador
 * lançar erro permanente em vez de criar conta anônima.
 */
export function camposDoComprador(payload: unknown): CompradorKirvano {
  const p = mapa(payload);
  const cliente = mapa(p.customer);
  const contato = mapa(p.contact);
  const comprador = mapa(p.buyer);

  const nome = str(cliente.name) || str(cliente.full_name) || str(contato.name)
    || str(comprador.name) || str(p.customer_name);
  const email = normalizarEmail(
    str(cliente.email) || str(contato.email) || str(comprador.email) || str(p.customer_email),
  );

  return { nome: nome || null, email: email || null };
}

/**
 * O apelido estável de um produto quando ele vem sem id.
 *
 * É plano B, e frágil de propósito ser dito em voz alta: o nome muda quando
 * alguém renomeia o produto no checkout. Sem `offer_id` o produto faz as vezes
 * de oferta, então o id da oferta muda junto, e o grupo definido para ela em
 * Configurações, Grupos de acesso, Ofertas deixa de valer em silêncio para as
 * vendas novas (elas caem numa oferta nova, sem grupo, e vão para pendência,
 * que é o sintoma visível).
 */
function apelidoDoNome(nome: string): string {
  return nome
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

/**
 * Todos os produtos que a venda libera.
 *
 * `products` é LISTA no Kirvano, não objeto, e vem com mais de um item quando
 * há order bump. Tratar só o primeiro deixaria o cliente pagando por dois e
 * recebendo um, igual ao que o Guru resolve com `items[]`.
 *
 * O principal é o primeiro com `is_order_bump` falso; os demais seguem como
 * order bump. Lê `name`, e não `offer_name`: no exemplo oficial os dois são
 * iguais, mas são campos distintos e o dono pediu o nome do produto.
 */
export function produtosDoKirvano(payload: unknown): ProdutoKirvano[] {
  const p = mapa(payload);

  let lista: unknown[] = [];
  if (Array.isArray(p.products)) lista = p.products;
  else if (Array.isArray(p.items)) lista = p.items;
  else if (p.product) lista = Array.isArray(p.product) ? p.product : [p.product];
  else if (p.products) lista = [p.products];

  const lidos: Array<{ produtoId: string; nome: string; bump: boolean; ofertaId: string | null; ofertaNome: string }> = [];
  for (const item of lista) {
    const i = mapa(item);
    const nome = str(i.name) || str(i.nome) || str(i.product_name);
    // `offer_id` NÃO serve como id de produto: é outro conceito, e usá-lo
    // faria duas ofertas do mesmo produto virarem dois produtos na tela.
    const id = str(i.id) || str(i.product_id) || apelidoDoNome(nome);
    if (!id) continue;
    const bump = i.is_order_bump === true || str(i.is_order_bump).toLowerCase() === 'true';
    // A oferta vem no mesmo item. Sem ela, O PRODUTO É A OFERTA: mesmo id e
    // mesmo nome (decisão do dono em 15/09/2026, para a venda sem oferta poder
    // ganhar vencimento e grupo na tabela de Ofertas). Antes o id ficava nulo e
    // a venda não aparecia em lugar nenhum por oferta.
    const idOferta = str(i.offer_id);
    lidos.push({
      produtoId: PREFIXO + id, nome, bump,
      ofertaId: idOferta ? PREFIXO + idOferta : PREFIXO + id,
      ofertaNome: str(i.offer_name) || nome,
    });
  }
  if (!lidos.length) return [];

  // Se TODOS vierem marcados como order bump (não deveria acontecer, mas o
  // payload é de fora), o primeiro assume o posto: uma venda sem produto
  // principal não teria o que gravar em `guru_eventos.produto_id`.
  const iPrincipal = Math.max(0, lidos.findIndex((x) => !x.bump));
  const ordenados = [lidos[iPrincipal], ...lidos.filter((_, i) => i !== iPrincipal)];

  const vistos = new Set<string>();
  return ordenados
    .filter((a) => (vistos.has(a.produtoId) ? false : (vistos.add(a.produtoId), true)))
    .map((a, i) => ({
      produtoId: a.produtoId, nome: a.nome, principal: i === 0,
      ofertaId: a.ofertaId, ofertaNome: a.ofertaNome,
    }));
}

/**
 * A data da compra em ISO, e ela NUNCA sai nula.
 *
 * Dois motivos, e o segundo é o que mais dói: `guru_vendas.criada_em` nulo faria
 * a linha afundar para o fim da lista, porque TODOS os ramos de ordenação da
 * RPC da tela usam `nulls last`, inclusive no ascendente, e a tela abre
 * ordenada por compra. A venda existiria e o dono não a veria. Sem data no
 * payload, vale a hora de agora.
 *
 * FUSO, CONFIRMADO NA PRIMEIRA VENDA REAL (14/09/2026): o Kirvano manda
 * "2026-09-14 14:11:16" sem fuso nenhum, e é horário de BRASÍLIA. A chamada
 * dessa venda chegou às 17:11 em UTC, e ler a data como UTC (como se fazia
 * antes) gravou a compra 3 horas antes da hora certa. Por isso, sem fuso, a
 * data é lida como -03:00. É fuso fixo, e não "America/Sao_Paulo", de
 * propósito: o Brasil não tem horário de verão desde 2019, e o fuso fixo dá o
 * mesmo resultado na Edge Function (que roda em UTC) e no vitest da máquina do
 * dono (que roda em horário de Brasília).
 */
export function dataDoPayload(payload: unknown, agora: Date = new Date()): string {
  const p = mapa(payload);
  const pagamento = mapa(p.payment);
  const candidatos = [p.created_at, pagamento.finished_at, p.finished_at, p.updated_at, p.date];

  for (const bruto of candidatos) {
    const v = str(bruto);
    if (!v) continue;
    const semFuso = /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2})?$/.test(v);
    const t = new Date(semFuso ? `${v.replace(' ', 'T')}-03:00` : v);
    if (!Number.isNaN(t.getTime())) return t.toISOString();
  }
  return agora.toISOString();
}

/** A chave de `guru_vendas`, da lápide e do `origem_id` do direito. */
export function chaveTransacao(vendaId: unknown): string | null {
  const id = str(vendaId);
  return id ? PREFIXO + id : null;
}

/**
 * A chave do comprador.
 *
 * É a MESMA convenção que o próprio processador já usa quando não há id de
 * contato (`registrarNaBase`). Não leva o prefixo 'kirvano:' de propósito:
 * assim duas compras da mesma pessoa caem numa linha só. Quando a pessoa também
 * é contato do Guru, o processador usa a linha do Guru no lugar desta chave
 * (ver `guru_comprador_por_email`, migração 20260914130000).
 */
export function chaveComprador(email: unknown): string | null {
  const e = normalizarEmail(email);
  return e ? `email:${e}` : null;
}

/**
 * A chave de idempotência, de NEGÓCIO.
 *
 * O status precisa entrar na chave: a documentação do Kirvano mostra o MESMO
 * sale_id no SALE_APPROVED e no SALE_REFUNDED. Sem o status, o reembolso seria
 * tratado como duplicata, descartado com 200, e o acesso nunca seria revogado.
 *
 * Reusa `chaveDoEvento` do Guru em vez de montar a string à mão para que as
 * duas plataformas tenham uma regra só. Com tipo 'kirvano' o resultado fica
 * 'kirvano:<sale_id>:<status>:0' e não colide com nada do Guru.
 */
export function chaveEventoKirvano(e: { vendaId?: unknown; status?: unknown }): string {
  return chaveDoEvento({
    tipo: 'kirvano',
    objetoId: ouNulo(e.vendaId),
    status: ouNulo(e.status),
    ciclo: '0',
  });
}

/**
 * O payload do Kirvano vestido de payload do Guru.
 *
 * Esta função É a allowlist: entram só nome, e-mail, nome e id de cada produto e
 * da oferta dele, os identificadores da venda, o nome do evento e a data. NÃO
 * entram, e nunca
 * são gravados nem registrados em log, `customer.document` (o CPF),
 * `customer.phone_number`, o bloco `utm` inteiro, `payment` e os preços. O Guru
 * guarda o CPF como hash com pepper; aqui é mais simples e mais seguro: o
 * documento simplesmente não entra, porque o dono pediu três campos e três
 * campos bastam para liberar acesso.
 *
 * Três detalhes do formato, todos de propósito:
 * (a) `contact` sai SEM `id`, e é isso que faz o `registrarNaBase` procurar a
 *     pessoa pelo e-mail: se ela já é contato do Guru, a venda vai para ele
 *     (decisão do dono em 14/09/2026, "junta pelo e-mail"); senão, cai na chave
 *     'email:<e-mail>'. De quebra evita uma chamada à API de contatos do Guru
 *     que nunca funcionaria para uma venda do Kirvano.
 * (b) `dates` nunca sai vazio, pelo motivo explicado em `dataDoPayload`.
 * (c) `id` já sai prefixado, e daí saem coerentes, de uma decisão só, o
 *     `transacao_id` da venda, o `origem_id` do direito e a lápide.
 */
export function normalizarParaGuru(payload: unknown, agora: Date = new Date()): Record<string, unknown> {
  const p = mapa(payload);
  const { nome, email } = camposDoComprador(p);
  const produtos = produtosDoKirvano(p);
  const principal = produtos[0] ?? null;
  const vendaId = vendaDoPayload(p);
  const eventoCru = eventoDoPayload(p);
  const carimbo = dataDoPayload(p, agora);

  return {
    id: chaveTransacao(vendaId),
    status: traduzirStatus(eventoCru),
    webhook_type: 'kirvano',
    contact: { name: nome, email },
    product: {
      internal_id: principal ? principal.produtoId : null,
      name: principal ? principal.nome : null,
      offer: {
        id: principal ? principal.ofertaId : null,
        name: principal ? principal.ofertaNome : null,
      },
    },
    // No item, `offer` é o ID da oferta em texto, que é como o leitor do Guru
    // (`produtosDoEvento`) espera, e não um objeto.
    items: produtos.slice(1).map((x) => ({ internal_id: x.produtoId, name: x.nome, offer: x.ofertaId })),
    dates: { created_at: carimbo, ordered_at: carimbo },
    payment: {},
    subscription: {},
    // Só para auditoria: é o que permite achar a venda no painel do Kirvano
    // depois, sem guardar nada de pessoal.
    kirvano: { event: eventoCru, sale_id: vendaId, checkout_id: checkoutDoPayload(p) },
  };
}

/**
 * Tudo o que a borda precisa para gravar uma linha na fila, de uma vez só.
 *
 * É o que torna a Edge Function uma casca fina: ela autentica, chama isto e
 * grava. Toda a decisão testável fica deste lado.
 */
export function lerEventoKirvano(payload: unknown, agora: Date = new Date()): EventoKirvano {
  const p = mapa(payload);
  const comprador = camposDoComprador(p);
  const produtos = produtosDoKirvano(p);
  const principal = produtos[0] ?? null;
  const vendaId = vendaDoPayload(p);
  const eventoCru = eventoDoPayload(p);
  const status = traduzirStatus(eventoCru);

  return {
    vendaId,
    checkoutId: checkoutDoPayload(p),
    eventoCru,
    status,
    comprador,
    produtos,
    principal,
    transacaoId: chaveTransacao(vendaId),
    compradorId: chaveComprador(comprador.email),
    eventoChave: chaveEventoKirvano({ vendaId, status }),
    carimbo: dataDoPayload(p, agora),
    normalizado: normalizarParaGuru(p, agora),
  };
}

// ╚══════════════════════ ESPELHO-KIRVANO-FIM ══════════════════════╝

/**
 * A camada OPCIONAL do Token, e a parte que resolve o que a documentação não
 * responde.
 *
 * A documentação oficial confirma que o formulário tem um campo Token
 * ("opcional, usado para autenticação das mensagens"), mas NÃO diz em qual
 * cabeçalho HTTP ele chega, e não há assinatura HMAC documentada. Este código
 * NÃO CHUTA o nome do cabeçalho: ele varre todos os cabeçalhos e os campos de
 * primeiro nível do corpo comparando VALORES, em tempo constante.
 *
 * O que sai no log é apenas o NOME do que casou, nunca o valor. É assim que se
 * descobre o nome real em produção, sem adivinhar, e um deploy seguinte pode
 * passar a exigi-lo. Quando nada casa, registra a lista de NOMES de cabeçalho
 * recebidos, também sem valores, para o dono mandar e a dúvida ser fechada.
 */
const CAMPOS_DE_TOKEN = ["token", "security_token", "api_token", "secret"];

function varrerToken(
  req: Request, corpo: Record<string, unknown>, esperado: string,
): { onde: string | null; nomes: string[] } {
  const nomes: string[] = [];
  let onde: string | null = null;

  // Sem retorno antecipado de propósito: a varredura inteira roda sempre.
  for (const [nome, valor] of req.headers.entries()) {
    nomes.push(nome);
    if (segredoConfere(valor, esperado) && !onde) onde = `cabeçalho ${nome}`;
  }
  for (const campo of CAMPOS_DE_TOKEN) {
    const v = corpo[campo];
    if (v != null && segredoConfere(String(v), esperado) && !onde) onde = `corpo.${campo}`;
  }
  return { onde, nomes };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });

  // GET responde 200 de propósito: é o "estou vivo".
  //
  // Painel de webhook costuma validar a URL com um GET antes de deixar salvar,
  // e 405 pode ser lido como endereço inválido. A resposta é a MESMA com slug
  // certo ou errado — não confirma nem desmente o segredo. E não faz nada: não
  // grava, não empurra fila, não devolve dado.
  if (req.method === "GET") {
    return json({ ok: true, servico: "kirvano-webhook", aceita: "POST" });
  }

  if (req.method !== "POST") return json({ erro: "Método não suportado" }, 405);

  try {
    // ── 1. O segredo nosso, no fim da URL ─────────────────────────────────
    const slugEsperado = Deno.env.get("KIRVANO_URL_SLUG") ?? "";
    if (!slugEsperado) {
      // Sem segredo configurado o endpoint seria aberto. Recusar é o certo, e
      // 503 (e não 4xx) porque a plataforma precisa RETENTAR depois do
      // conserto — alguns 4xx suprimem a reentrega e a venda se perderia em
      // silêncio.
      console.error("KIRVANO_URL_SLUG não configurado");
      return json({ erro: "Integração não configurada" }, 503);
    }

    const daUrl = new URL(req.url).pathname.split("/").filter(Boolean).pop() ?? "";
    const slugOk = segredoConfere(daUrl, slugEsperado);
    const tokenEsperado = Deno.env.get("KIRVANO_TOKEN") ?? "";

    // Corpo desconhecido só é lido quando ainda há chance de autenticar: sem
    // slug e sem Token configurado, recusa antes de gastar qualquer parse.
    if (!slugOk && !tokenEsperado) return json({ erro: "não autorizado" }, 401);

    // O tamanho é conferido ANTES de tocar no corpo, e isto importa mais aqui do
    // que na `guru-webhook`: lá o corpo só é lido depois de o segredo conferir,
    // enquanto aqui, com KIRVANO_TOKEN configurado, este ponto é alcançável sem
    // o segredo da URL (o token ainda pode vir num cabeçalho). Sem o teto,
    // qualquer um derrubaria a função mandando um corpo enorme. 413 é 4xx de
    // propósito: reenviar o mesmo corpo gigante não melhora em nada.
    const declarado = Number(req.headers.get("content-length") ?? "0");
    if (Number.isFinite(declarado) && declarado > LIMITE_CORPO) {
      console.error(`kirvano-webhook: corpo de ${declarado} bytes recusado`);
      return json({ erro: "corpo grande demais" }, 413);
    }

    // Corpo vazio e corpo ilegível NÃO são a mesma coisa, e tratar os dois como
    // `{}` custaria uma venda inteira: um POST legítimo que chegasse truncado
    // viraria um evento sem id e sem status, esta função responderia 200, e a
    // plataforma nunca reenviaria. Pior: a chave desse evento é FIXA
    // ('kirvano:sem-objeto:sem-status:0'), então a segunda entrega corrompida
    // seria descartada como duplicata e a venda sumiria em silêncio.
    //
    // Por isso: corpo ilegível devolve 500, que é o único código deste arquivo
    // que pede reentrega. Corpo vazio segue como antes, porque painel de webhook
    // às vezes valida a URL com um POST sem corpo, e isso não é falha.
    const cru = await req.text().catch(() => "");
    // Segunda linha de defesa para quando o `content-length` não vem (envio em
    // pedaços): impede ao menos o JSON.parse, que custa alguns múltiplos do
    // tamanho do texto em memória.
    if (cru.length > LIMITE_CORPO) {
      console.error(`kirvano-webhook: corpo de ${cru.length} bytes recusado`);
      return json({ erro: "corpo grande demais" }, 413);
    }

    let corpo: Record<string, unknown>;
    if (!cru.trim()) {
      corpo = {};
    } else {
      try {
        corpo = obj(JSON.parse(cru));
      } catch {
        // Sem detalhe do erro no log de propósito: a mensagem do parse costuma
        // trazer um pedaço do corpo junto, e o corpo tem nome e e-mail.
        console.error("kirvano-webhook: corpo não é JSON válido");
        return json({ erro: "corpo ilegível" }, 500);
      }
    }

    // ── 2. O Token do painel — camada OPCIONAL ────────────────────────────
    //
    // Opcional pelo mesmo motivo que é opcional no Guru: exigir um campo que
    // ninguém viu num POST real faria TODA venda ser recusada com 401, em
    // silêncio, com o cliente pagando e não recebendo. O segredo da URL já
    // provou de onde veio a chamada; este aqui é reforço.
    let tokenOk = false;
    if (tokenEsperado) {
      const achado = varrerToken(req, corpo, tokenEsperado);
      tokenOk = !!achado.onde;
      if (achado.onde) {
        console.log(`kirvano-webhook: Token conferiu em ${achado.onde}`);
      } else {
        console.error(
          `kirvano-webhook: Token configurado e nenhum valor casou. Cabeçalhos recebidos: ${achado.nomes.join(", ")}`,
        );
      }
    }

    // Qualquer token sai da memória ANTES de qualquer log ou gravação, como a
    // `guru-webhook` faz com `api_token`. A allowlist da normalização já o
    // deixaria de fora do banco; isto é o cinto além do suspensório.
    for (const campo of CAMPOS_DE_TOKEN) delete corpo[campo];

    if (!slugOk && !tokenOk) return json({ erro: "não autorizado" }, 401);

    // ── 3. Normalização: o Kirvano passa a falar a língua do Guru ─────────
    const lido = lerEventoKirvano(corpo);

    // ── 4. Grava e responde ───────────────────────────────────────────────
    const url = Deno.env.get("SUPABASE_URL")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const admin = createClient(url, serviceKey);

    const { error } = await admin.schema("calendario").from("guru_eventos").insert({
      evento_chave: lido.eventoChave,
      // Cabeçalho de fora, guardado só para auditoria, então entra aparado: a
      // coluna é text e não tem teto, e quem conhecesse a URL poderia engordar a
      // tabela um pouco a cada chamada.
      request_id: req.headers.get("x-request-id")?.slice(0, 200) ?? null,
      // `origem` é a coluna que evita o bloqueio número um: com
      // `conferir_na_api` ligado, o processador chamaria a API do GURU pelo id
      // do Kirvano, receberia 404, e 404 é erro PERMANENTE — iria para revisão
      // e não voltaria sozinho. Ninguém seria liberado.
      origem: "kirvano",
      // Tipo próprio mantém as lápides de `guru_objeto` separadas por
      // plataforma, e é o que faz `evento_chave` nunca colidir com o Guru.
      webhook_type: "kirvano",
      status_guru: lido.status,
      transacao_id: lido.transacaoId,
      ciclo: "0",
      produto_id: lido.principal ? lido.principal.produtoId : null,
      produto_nome: lido.principal ? lido.principal.nome : null,
      oferta_id: lido.principal ? lido.principal.ofertaId : null,
      contato_email: lido.comprador.email,
      contato_nome: lido.comprador.nome,
      carimbo_origem: lido.carimbo,
      payload: lido.normalizado,
      origem_dados: "corpo",
      situacao: "pendente",
    });

    // Violação de chave única = o mesmo evento de novo. Isso é SUCESSO: a fila
    // já tem o que precisa, e responder erro faria a plataforma retentar para
    // sempre.
    const duplicado = error?.code === "23505";
    if (error && !duplicado) {
      // Aqui sim é falha nossa de verdade: 500 para a plataforma reentregar. É
      // o único caminho deste arquivo que devolve erro depois de autenticar.
      console.error("kirvano-webhook: falha ao gravar", error.message);
      return json({ erro: "não foi possível registrar" }, 500);
    }

    // ── 5. Empurra a fila sem segurar a resposta ──────────────────────────
    //
    // AVISO herdado do Guru: não existe cron. Este empurrão é o ÚNICO gatilho
    // automático, e um evento que cair em erro transitório só volta a ser
    // tentado quando chegar outra venda.
    const segredoProc = Deno.env.get("GURU_PROCESSADOR_SECRET");
    if (!duplicado && segredoProc) {
      EdgeRuntime.waitUntil(
        fetch(`${url}/functions/v1/guru-processador`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${serviceKey}`,
            "Content-Type": "application/json",
            "x-guru-secret": segredoProc,
          },
          body: JSON.stringify({ modo: "processar" }),
          signal: AbortSignal.timeout(20_000),
        }).catch((e) => console.error("empurrão da fila falhou:", String(e))),
      );
    }

    return json({ ok: true, duplicado });
  } catch (e) {
    console.error("kirvano-webhook:", String((e as Error)?.message ?? e));
    return json({ erro: "erro interno" }, 500);
  }
});
