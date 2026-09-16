// Kirvano — as decisões que não dependem de rede.
//
// Mesmo recorte de `src/lib/guru.ts`, e pelo mesmo motivo: tudo aqui é função
// pura, entra payload e sai decisão. Nada importa o cliente do Supabase nem
// nada do Deno, e é isso que permite testar o miolo da integração no vitest
// (src/test/kirvano.test.ts) sem banco, sem Edge Function e sem uma venda real.
// O Kirvano, como o Guru, não tem sandbox documentado: o teste de ponta a ponta
// é compra com cartão de verdade, reembolsada depois. Então cada regra que dá
// para verificar sem rede TEM de ser verificada sem rede, senão a primeira vez
// que ela roda é com o dinheiro de um aluno em cima.
//
// A IDEIA CENTRAL da integração mora aqui: o payload do Kirvano é NORMALIZADO
// para o formato do Guru antes de entrar na fila. Como o resto do caminho
// (produtosDoEvento, registrarNaBase, garantirProduto, resolverAcesso,
// guru_avancar_objeto, guru_sincronizar_grupos) lê o formato do Guru, ele
// continua funcionando sem uma linha de mudança.
//
// ══ ESPELHO ══════════════════════════════════════════════════════════════════
// O trecho entre as duas marcas de espelho, que começa logo abaixo deste
// cabeçalho, está repetido, caractere por caractere, dentro de
// supabase/functions/kirvano-webhook/index.ts. Não é preguiça nem descuido: uma
// Edge Function roda no Deno, é publicada a partir da própria pasta e NÃO
// enxerga `src/`. Duplicar helper entre a borda e o app já é o costume da casa
// (`segredoConfere`, `texto` e `obj` estão repetidos em guru-webhook e
// guru-processador). O que se ganha marcando o trecho é poder provar a
// igualdade por teste, em vez de confiar na memória de quem editar: basta ler
// os dois arquivos e comparar o texto entre as marcas. Quem mudar um lado sem
// colar no outro quebra o teste de espelho, que é exatamente o que se quer.
// ═════════════════════════════════════════════════════════════════════════════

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
