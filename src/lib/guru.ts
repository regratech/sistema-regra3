// Guru — as decisões que não dependem de rede.
//
// Tudo aqui é função pura: entra payload ou string, sai decisão. É de propósito
// que este arquivo não importe o cliente do Supabase nem nada do Deno — é o que
// permite testar o miolo da integração no vitest (src/test/guru.test.ts), sem
// banco, sem Edge Function e sem uma venda real no Guru (que não tem sandbox).
//
// O que NÃO mora aqui: a precedência de status e a ação de cada status, que
// vivem na tabela `calendario.guru_status` — catálogo em banco justamente para
// que um status novo do Guru se resolva com um UPDATE em vez de um deploy. As
// funções abaixo recebem esse catálogo como argumento.
//
// Ver docs/GURU.md para o desenho inteiro.
import { parsePhoneNumberFromString } from 'libphonenumber-js';

export const soDigitos = (v: unknown) => String(v ?? '').replace(/\D/g, '');

// ─────────────────────────────────────────────────────────────────── catálogo

export type AcaoGuru = 'liberar' | 'revogar' | 'aguardar' | 'ignorar' | 'revisar';

export interface StatusGuru {
  status: string;
  rank: number;
  acao: AcaoGuru;
  terminal: boolean;
}

/**
 * O que fazer com um status.
 *
 * Status que não está no catálogo cai em `revisar` — NUNCA em `liberar` nem em
 * `ignorar`. A lista do Guru é longa e a documentação se contradiz; um status
 * novo que caísse em "ignorar" viraria cliente pagando e não recebendo acesso,
 * em silêncio, e um que caísse em "liberar" viraria acesso de graça.
 */
export function decidirAcao(status: string | null | undefined, catalogo: StatusGuru[]): AcaoGuru {
  const s = (status ?? '').trim().toLowerCase();
  if (!s) return 'revisar';
  return catalogo.find((c) => c.status === s)?.acao ?? 'revisar';
}

/** Precedência do status. Desconhecido é 0: nunca sobrescreve nada. */
export function precedencia(status: string | null | undefined, catalogo: StatusGuru[]): number {
  const s = (status ?? '').trim().toLowerCase();
  return catalogo.find((c) => c.status === s)?.rank ?? 0;
}

export function ehTerminal(status: string | null | undefined, catalogo: StatusGuru[]): boolean {
  const s = (status ?? '').trim().toLowerCase();
  return catalogo.find((c) => c.status === s)?.terminal ?? false;
}

// ────────────────────────────────────────────────────────────────── identidade

/**
 * O e-mail como chave de login. Maiúscula e espaço em volta são erro de
 * digitação no checkout, não outra pessoa — sem isso, "Joao@Buffet.com " e
 * "joao@buffet.com" viram duas contas e dois workspaces de CRM.
 */
export const normalizarEmail = (v: unknown) => String(v ?? '').trim().toLowerCase();

/** Nome vazio (ou só espaço) vira o e-mail: empresa sem nome no CRM é pior. */
export function nomeOuEmail(nome: unknown, email: unknown): string {
  const n = String(nome ?? '').trim();
  return n || normalizarEmail(email);
}

// ──────────────────────────────────────────────────────────────────── telefone

/**
 * Monta o telefone em E.164 a partir dos dois campos do Guru.
 *
 * AMBIGUIDADE REAL: o campo se chama `phone_local_code` (que seria o DDD), mas
 * a documentação o descreve como "indicativo" e mostra `55` no exemplo — que é
 * o DDI. Como ninguém viu ainda um POST real da conta da Regra 3, as duas
 * leituras são tentadas e vale a que o libphonenumber validar:
 *
 *   local_code = "11", numero = "987650001"    → +5511987650001  (DDD)
 *   local_code = "55", numero = "11987650001"  → +5511987650001  (DDI)
 *
 * Devolve null quando não dá para formar um número válido — e null aqui é
 * tratado como "sem telefone", nunca como erro que trava a venda.
 */
export function normalizarTelefone(
  localCode: unknown,
  numero: unknown,
  ddiPadrao = '55',
): string | null {
  const cod = soDigitos(localCode);
  const num = soDigitos(numero);
  if (!num) return null;

  // A ORDEM É O QUE IMPORTA AQUI, e errá-la custa caro: metade dos DDDs
  // brasileiros também é DDI de algum país. Tentar "local_code = DDI" primeiro
  // manda 27 para a África do Sul, 31 para a Holanda, 34 para a Espanha, 41
  // para a Suíça, 48 para a Polônia, 51 para o Peru, 62 para a Indonésia e 81
  // para o Japão — todos números VÁLIDOS lá, então o validador aprova e o erro
  // passa silencioso. O campo se chama `phone_local_code` (DDD): essa leitura
  // vem primeiro, e a de DDI fica como plano B para o "55" que a doc mostra no
  // exemplo.
  const candidatos: string[] = [];
  // local_code é o DDD, o país é o padrão. É o nome do campo.
  if (cod) candidatos.push(`+${ddiPadrao}${cod}${num}`);
  // O número já veio completo com país.
  if (num.length >= 12) candidatos.push(`+${num}`);
  // local_code é o DDI (o caso do "55" do exemplo da doc).
  if (cod) candidatos.push(`+${cod}${num}`);
  // Sem local_code: número nacional do país padrão.
  candidatos.push(`+${ddiPadrao}${num}`);

  for (const c of candidatos) {
    const tel = parsePhoneNumberFromString(c);
    if (tel?.isValid()) return tel.number;
  }
  return null;
}

/**
 * A senha inicial no modo `telefone` (docs/GURU.md, decisão 5 — modo opcional
 * por produto, NÃO o recomendado).
 *
 * É o número nacional completo, só dígitos — não "os 8 últimos". Contar dígitos
 * gera chamado de suporte, e a ambiguidade celular × fixo gera outro.
 *
 * Devolve null para número de fora do Brasil ou inválido: nesse caso o
 * processador cai no convite em silêncio, porque o cliente pagou e tem que
 * entrar de algum jeito.
 */
export function senhaDoTelefone(e164: string | null | undefined): string | null {
  if (!e164) return null;
  const tel = parsePhoneNumberFromString(String(e164));
  if (!tel?.isValid() || tel.country !== 'BR') return null;
  const nacional = soDigitos(tel.nationalNumber);
  // O Supabase Auth exige 6 caracteres; telefone brasileiro tem 10 ou 11.
  return nacional.length >= 10 ? nacional : null;
}

// ───────────────────────────────────────────────────────────────────── payload

export interface ProdutoDoEvento {
  produtoId: string;
  nome: string;
  ofertaId: string | null;
  principal: boolean;
}

const texto = (v: unknown): string => (v == null ? '' : String(v).trim());

/** Um item do payload (produto principal ou linha de `items[]`). */
function produtoDeUmItem(item: unknown, principal: boolean): ProdutoDoEvento | null {
  if (!item || typeof item !== 'object') return null;
  const o = item as Record<string, unknown>;
  const prod = (o.product && typeof o.product === 'object' ? o.product : o) as Record<string, unknown>;

  // `internal_id` é a chave: é o UUID do produto no Guru, estável mesmo se a
  // Regra 3 trocar de gateway. `marketplace_id` NÃO serve — ele é o id no
  // processador de pagamento e muda junto com o gateway.
  const produtoId = texto(prod.internal_id) || texto(prod.internalId);
  if (!produtoId) return null;

  const oferta = (prod.offer && typeof prod.offer === 'object'
    ? (prod.offer as Record<string, unknown>)
    : null);

  return {
    produtoId,
    nome: texto(prod.name) || texto(prod.nome),
    ofertaId: oferta ? texto(oferta.id) || null : null,
    principal,
  };
}

/**
 * Todos os produtos que a venda libera.
 *
 * Percorre o produto principal E `items[]`, porque order bump e upsell são
 * produtos próprios com acesso próprio — tratar só o principal deixaria o
 * cliente pagando por dois e recebendo um. Deduplica por produtoId mantendo o
 * principal na frente.
 */
export function produtosDoEvento(payload: unknown): ProdutoDoEvento[] {
  if (!payload || typeof payload !== 'object') return [];
  const p = payload as Record<string, unknown>;

  const achados: ProdutoDoEvento[] = [];
  const principal = produtoDeUmItem(p.product, true);
  if (principal) achados.push(principal);

  if (Array.isArray(p.items)) {
    for (const item of p.items) {
      const encontrado = produtoDeUmItem(item, false);
      if (encontrado) achados.push(encontrado);
    }
  }

  const vistos = new Set<string>();
  return achados.filter((a) => {
    if (vistos.has(a.produtoId)) return false;
    vistos.add(a.produtoId);
    return true;
  });
}

/**
 * O carimbo de tempo DO GURU, que é o que ordena os eventos.
 *
 * A hora de chegada não serve: retentativa, blackout do nosso lado e reenvio
 * manual pelo painel fazem um evento antigo chegar depois de um novo. Pega o
 * carimbo mais específico disponível, na ordem em que ele descreve o momento em
 * que o status mudou.
 */
export function extrairCarimbo(payload: unknown): string | null {
  if (!payload || typeof payload !== 'object') return null;
  const dates = (payload as Record<string, unknown>).dates;
  const d = (dates && typeof dates === 'object' ? dates : {}) as Record<string, unknown>;

  const ordem = ['canceled_at', 'refunded_at', 'confirmed_at', 'updated_at', 'created_at', 'ordered_at'];
  for (const k of ordem) {
    const v = texto(d[k]);
    if (!v) continue;
    const t = new Date(v);
    if (!Number.isNaN(t.getTime())) return t.toISOString();
  }
  return null;
}

/**
 * A chave de idempotência: tipo + objeto + status + ciclo.
 *
 * O identificador que o Guru manda no cabeçalho de cada disparo é gerado a CADA
 * envio — retentativa e reenvio manual chegam com id novo, então ele não
 * deduplica nada. Dois convites para a mesma pessoa não são um incômodo: o
 * segundo INVALIDA o link do primeiro, que é o que o cliente costuma abrir.
 */
export function chaveDoEvento(e: {
  tipo?: string | null;
  objetoId?: string | null;
  status?: string | null;
  ciclo?: string | number | null;
}): string {
  const partes = [
    texto(e.tipo) || 'transaction',
    texto(e.objetoId) || 'sem-objeto',
    normalizarEmail(e.status) || 'sem-status',
    texto(e.ciclo) || '0',
  ];
  return partes.join(':');
}

// ────────────────────────────────────────────────────────────── grupo efetivo

// Aqui morava `grupoEfetivo`, que ESCOLHIA um grupo vencedor entre os direitos,
// por prioridade. Ela saiu em 03/09/2026, quando o dono do produto decidiu que
// produto = grupo e que os grupos SOMAM: escolher um vencedor é exatamente o
// rebaixamento que a união existe para eliminar — quem compra o produto pequeno
// depois do grande não pode perder nada.
//
// O que vale agora é `unirFuncionalidades` em `src/lib/permissoes.ts`, que
// espelha `calendario.minhas_funcionalidades()`.

/**
 * O modo senha-do-telefone é IGNORADO quando o grupo abre CRM, Financeiro ou
 * Conversas. Senha previsível não abre o funil, as propostas, o faturamento e
 * as conversas de WhatsApp dos clientes de um buffet para o concorrente da
 * mesma turma (os clientes são todos alunos da mesma escola). Ver
 * docs/GURU.md, decisão 5. Quando o modo for ligado no servidor, a mesma lista
 * vale lá.
 */
const FUNCIONALIDADES_SENSIVEIS = ['crm', 'financeiro', 'conversas'];

export function modoSenhaPermitido(funcionalidadesDoGrupo: string[]): boolean {
  return !funcionalidadesDoGrupo.some((f) => FUNCIONALIDADES_SENSIVEIS.includes(f));
}
