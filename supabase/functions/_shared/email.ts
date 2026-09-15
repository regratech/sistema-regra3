// Módulo compartilhado de e-mail das Edge Functions.
//
// Importado com caminho relativo (`../_shared/email.ts`) pelo gancho de envio
// do Auth (email-auth-hook), pelo aviãozinho (enviar-email) e pelo
// criar-usuario. A pasta começa com `_` para o Supabase não publicá-la como
// função própria; ela vai junto no pacote de cada função que a importa.
//
// O QUE MORA AQUI
//   . a lógica pura (bloco ESPELHO-EMAIL, repetido em src/lib/email-envio.ts e
//     conferido byte a byte por src/test/email-envio.test.ts);
//   . `enviarPeloProvedor`: o ÚNICO ponto do código que conhece o provedor.
//     Trocar o Resend pelo transacional do ActiveCampaign (Postmark) é mexer
//     só nele e no segredo EMAIL_PROVEDOR. O ActiveCampaign de marketing
//     continua fora disto: link de senha nunca vai para ferramenta de marketing;
//   . `carregarModelo`: lê `calendario.email_modelos` e cai no HTML de fábrica
//     (modelos-de-fabrica.ts, gerado de supabase/emails/*.html) quando o modelo
//     nunca foi salvo;
//   . `registrarEnvio`: a linha de `calendario.email_envios` (subaba Enviados).
//     Nunca derruba o envio.
//
// Segredos lidos aqui:
//   EMAIL_PROVEDOR   opcional, padrão "resend"
//   RESEND_API_KEY   obrigatório com o Resend
//   RESEND_FROM      obrigatório com o Resend, remetente de domínio verificado
import type { SupabaseClient } from "jsr:@supabase/supabase-js@2";
import { MODELOS_DE_FABRICA } from "./modelos-de-fabrica.ts";

// ╔══════════════════════ ESPELHO-EMAIL-INICIO ══════════════════════╗

/**
 * De onde saiu o e-mail. É o que a subaba Enviados mostra e filtra.
 *
 * `aviaozinho` e `automatico` são gravados direto pelo servidor que envia;
 * `painel_supabase` e `outro` são deduzidos pelo gancho. As demais chegam
 * declaradas no `?origem=` do endereço de volta (ver `ORIGENS_PELO_LINK`).
 */
export const ORIGENS_DE_EMAIL = [
  'aviaozinho',
  'convite_usuario',
  'esqueci_senha',
  'reenvio_envelope',
  'meus_dados',
  'troca_email',
  'automatico',
  'painel_supabase',
  'outro',
] as const;

export type OrigemDeEmail = typeof ORIGENS_DE_EMAIL[number];

/** O nome de cada origem na tela. */
export const ROTULO_DA_ORIGEM: Record<OrigemDeEmail, string> = {
  aviaozinho: 'Aviãozinho da lista de clientes',
  convite_usuario: 'Convite de usuário',
  esqueci_senha: 'Esqueci minha senha',
  reenvio_envelope: 'Reenvio pelo envelope',
  meus_dados: 'Meus dados',
  troca_email: 'Troca de e-mail',
  automatico: 'Automático do Guru ou da Kirvano',
  painel_supabase: 'Painel do Supabase',
  outro: 'Outro',
};

/**
 * As origens que o gancho aceita no `?origem=`.
 *
 * A origem do link é DECLARADA por quem chama o Auth: qualquer pessoa pode
 * pedir /recover com `?origem=aviaozinho`. Serve de rótulo, nunca de prova. Por
 * isso só entram aqui as origens que de fato passam pelo gancho; as que o
 * servidor grava direto (aviãozinho, automático) e as deduzidas (painel) viram
 * "outro" se alguém tentar declarar.
 */
export const ORIGENS_PELO_LINK: readonly OrigemDeEmail[] = [
  'convite_usuario',
  'esqueci_senha',
  'reenvio_envelope',
  'meus_dados',
  'troca_email',
];

/** O que tem na linha `situacao` da auditoria. */
export type SituacaoDeEnvio = 'enviado' | 'falhou' | 'ignorado';

/**
 * O que o botão do e-mail faz. `login` é link de entrada (o do aviso de acesso
 * ampliado não é credencial; o do magiclink é), `codigo` é pedido só de código.
 */
export type LinkTipo =
  | 'convite'
  | 'recuperacao'
  | 'login'
  | 'confirmacao'
  | 'troca_email'
  | 'codigo'
  | 'nenhum';

/** Chaves dos modelos que nasceram com o gancho (migração 20260914190000). */
export const MODELO_TROCA_EMAIL = 'troca_email';
export const MODELO_LINK_DE_ACESSO = 'link_de_acesso';

/**
 * O que fica no lugar da credencial no corpo GUARDADO. O link e o código são de
 * uso único: quem abre a auditoria não pode conseguir entrar na conta de
 * ninguém com o que está gravado.
 */
export const MARCADOR_LINK = '[link de acesso removido]';
export const MARCADOR_CODIGO = '[código removido]';

/**
 * Troca `{{ .Var }}` pelos valores reais. Mesma grafia do Supabase Auth.
 *
 * Aceita espaço ou não dentro das chaves (`{{.ConfirmationURL}}`): o painel do
 * Supabase aceita as duas formas, e um HTML colado de lá sem os espaços saía
 * com a variável crua no botão. Variável sem valor fica como está.
 *
 * UMA passada só, de propósito. Trocando variável por variável, o que um valor
 * trazia era lido de novo pelas trocas seguintes: um nome escrito
 * `{{ .ConfirmationURL }}` (o nome vem do `user_metadata`, que a própria pessoa
 * edita) podia virar o link, no assunto ou no corpo guardado, dependendo só da
 * ordem das chaves. Assim o que vem de um valor nunca é lido como variável.
 */
export function preencher(html: string, valores: Record<string, string>): string {
  return html.replace(/\{\{\s*\.([A-Za-z_][A-Za-z0-9_]*)\s*\}\}/g, (inteira, chave: string) =>
    (Object.prototype.hasOwnProperty.call(valores, chave) ? valores[chave] : inteira));
}

/**
 * Escapa texto que vai dentro do HTML. Nome e e-mail vêm do `user_metadata`,
 * que a própria pessoa edita: sem isto um nome com `<a href>` virava link no
 * e-mail que o sistema assina.
 */
export function escaparHtml(texto: string): string {
  return texto
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export interface Segredo {
  valor: string;
  marcador: string;
}

/**
 * Troca cada credencial pelo marcador visível, onde quer que ela apareça.
 *
 * É a rede de segurança do corpo guardado: o corpo de registro já é montado com
 * os marcadores no lugar das variáveis (`montarCorpos`), e isto pega a
 * credencial que tenha entrado por outro caminho (colada no HTML, dentro de
 * outro link). Procura também as formas com `&amp;` e codificada para URL. A
 * mais longa vai primeiro, para o link inteiro sumir antes do pedaço dele.
 * Valor com menos de 6 caracteres é ignorado: não é credencial e trocaria texto
 * comum.
 */
export function mascarar(html: string, segredos: Segredo[]): string {
  const formas = segredos
    .filter((s) => typeof s.valor === 'string' && s.valor.length >= 6)
    .flatMap((s) =>
      [...new Set([s.valor, s.valor.replace(/&/g, '&amp;'), encodeURIComponent(s.valor)])]
        .map((forma) => ({ forma, marcador: s.marcador })))
    .sort((a, b) => b.forma.length - a.forma.length);
  return formas.reduce((texto, f) => texto.split(f.forma).join(f.marcador), html);
}

export interface Corpos {
  /** O que vai para o provedor, com o link de verdade. */
  enviar: string;
  /** O que vai para `email_envios.html`, com os marcadores. */
  registrar: string;
}

/**
 * Os dois corpos do mesmo envio. O de registro é renderizado de novo com o
 * marcador no lugar de cada variável secreta, em vez de limpar o HTML pronto
 * depois: assim o link nunca chega a existir no texto guardado.
 *
 * @param secretas variável → marcador (ex.: `{ ConfirmationURL: MARCADOR_LINK }`)
 */
export function montarCorpos(
  html: string,
  valores: Record<string, string>,
  secretas: Record<string, string>,
): Corpos {
  const enviar = preencher(html, valores);
  const segredos = Object.entries(secretas)
    .map(([chave, marcador]) => ({ valor: valores[chave] ?? '', marcador }));
  const registrar = mascarar(preencher(html, { ...valores, ...secretas }), segredos);
  return { enviar, registrar };
}

export interface ModeloEscolhido {
  modelo: string;
  link: LinkTipo;
}

/**
 * O modelo de cada `email_action_type` do Auth.
 *
 * `recovery` de conta que nunca teve senha (`precisa_definir_senha`) usa o
 * convite: é a mesma regra do aviãozinho (enviar-email), porque para essa
 * pessoa o link cria a senha, não recupera.
 *
 * Os avisos (`*_notification`) e qualquer tipo novo devolvem `null`: o gancho
 * responde que deu certo e só registra "ignorado". Erro aqui travaria o fluxo
 * de quem pediu (inclusive do outro app que divide esta autenticação).
 */
export function modeloDoTipo(tipo: string, contaSemSenha = false): ModeloEscolhido | null {
  switch (tipo) {
    case 'invite':
      return { modelo: 'convite', link: 'convite' };
    case 'recovery':
      return contaSemSenha
        ? { modelo: 'convite', link: 'convite' }
        : { modelo: 'recuperar', link: 'recuperacao' };
    case 'email_change':
      return { modelo: MODELO_TROCA_EMAIL, link: 'troca_email' };
    case 'magiclink':
      return { modelo: MODELO_LINK_DE_ACESSO, link: 'login' };
    case 'signup':
      return { modelo: MODELO_LINK_DE_ACESSO, link: 'confirmacao' };
    case 'reauthentication':
    case 'email':
      return { modelo: MODELO_LINK_DE_ACESSO, link: 'codigo' };
    default:
      return null;
  }
}

const semBarraNoFim = (url: string): string => url.replace(/\/+$/, '');

function lerUrl(bruto: string | null | undefined): URL | null {
  const s = (bruto ?? '').trim();
  if (!s) return null;
  try {
    return new URL(s);
  } catch {
    return null;
  }
}

/**
 * A origem declarada no `?origem=` do endereço de volta.
 *
 * `null` quando não há origem (ou o endereço não é URL): quem chama decide pelo
 * tipo. Valor fora de `ORIGENS_PELO_LINK` vira "outro", nunca passa como veio.
 */
export function origemDoRedirect(redirectTo: string | null | undefined): OrigemDeEmail | null {
  const url = lerUrl(redirectTo);
  if (!url) return null;
  const pedida = url.searchParams.get('origem');
  if (pedida === null) return null;
  return (ORIGENS_PELO_LINK as readonly string[]).includes(pedida) ? pedida as OrigemDeEmail : 'outro';
}

/** O endereço é do próprio site (mesmo esquema, host e porta). */
export function ehDoSite(url: string | null | undefined, appUrl: string): boolean {
  const a = lerUrl(url);
  const b = lerUrl(appUrl);
  return !!a && !!b && a.origin === b.origin;
}

/**
 * A origem de um pedido que chegou pelo gancho.
 *
 * Sem `?origem=`: troca de e-mail é "troca_email"; convite, recuperação e link
 * de entrada apontando para a raiz pura do site (ou sem endereço) são o painel
 * do Supabase, que não manda `redirect_to` e o Auth completa com o Site URL.
 * O resto é "outro" (inclusive o app de precificação, que divide o Auth).
 */
export function origemDoGancho(tipo: string, redirectTo: string, appUrl: string): OrigemDeEmail {
  const declarada = origemDoRedirect(redirectTo);
  if (declarada) return declarada;
  if (tipo === 'email_change') return 'troca_email';
  if (tipo === 'invite' || tipo === 'recovery' || tipo === 'magiclink') {
    const url = lerUrl(redirectTo);
    if (!redirectTo.trim()) return 'painel_supabase';
    if (url && ehDoSite(redirectTo, appUrl) && (url.pathname === '/' || url.pathname === '') && !url.search) {
      return 'painel_supabase';
    }
  }
  return 'outro';
}

/**
 * O link documentado do Auth: `/auth/v1/verify?token=&type=&redirect_to=`.
 *
 * O `redirect_to` vai CODIFICADO (URLSearchParams). Os exemplos da documentação
 * montam com template string, e o `&origem=` do nosso endereço de volta virava
 * parâmetro do /verify e se perdia.
 */
export function linkDeVerificacao(
  supabaseUrl: string,
  tokenHash: string,
  tipo: string,
  redirectTo: string,
): string {
  const p = new URLSearchParams({ token: tokenHash, type: tipo });
  if (redirectTo) p.set('redirect_to', redirectTo);
  return `${semBarraNoFim(supabaseUrl)}/auth/v1/verify?${p.toString()}`;
}

/**
 * Os ÚNICOS parâmetros do endereço de volta que passam para o link da tela.
 *
 * Lista do que entra, e não do que fica de fora: o endereço de volta é escolhido
 * por quem chama o Auth, e o /recover é público. Com a lista do que ficava de
 * fora, um pedido com `?error=x` ou `?error_code=otp_expired` chegava ao e-mail
 * da vítima e a tela mostrava "link expirado" num link bom; um parâmetro novo
 * que a tela passasse a ler viraria a mesma porta. `tipo` só troca o texto da
 * tela e `origem` só o rótulo da auditoria.
 */
const PARAMETROS_DO_ENDERECO_DE_VOLTA = ['tipo', 'origem'];

/**
 * O link direto para a tela /redefinir-senha, no formato `?token_hash=&type=`.
 *
 * A tela (RedefinirSenhaPage, estado "confirmar") só gasta o token no clique de
 * Continuar. Robô de antivírus e prévia de e-mail abrem a página mas não
 * clicam, e o link continua valendo; com o /auth/v1/verify eles gastavam o
 * token e a pessoa via "link expirado". Do endereço de volta só passam `tipo` e
 * `origem`, e só quando ele é do próprio site.
 */
export function linkDaTelaDeSenha(
  appUrl: string,
  tokenHash: string,
  tipo: 'invite' | 'recovery',
  redirectTo: string,
  convite: boolean,
): string {
  const destino = new URL(`${semBarraNoFim(appUrl)}/redefinir-senha`);
  const pedido = lerUrl(redirectTo);
  if (pedido && pedido.origin === destino.origin) {
    pedido.searchParams.forEach((valor, nome) => {
      if (PARAMETROS_DO_ENDERECO_DE_VOLTA.includes(nome)) destino.searchParams.set(nome, valor);
    });
  }
  if (convite) destino.searchParams.set('tipo', 'convite');
  destino.searchParams.set('token_hash', tokenHash);
  destino.searchParams.set('type', tipo);
  return destino.toString();
}

export interface PedidoDeLink {
  tipo: string;
  tokenHash: string;
  redirectTo: string;
  appUrl: string;
  supabaseUrl: string;
  /** O e-mail é de convite (cria a senha): a tela mostra "Criar minha senha". */
  convite: boolean;
}

/**
 * O endereço do botão para um pedido do gancho.
 *
 *   . reautenticação e código sem hash: não há link, o botão leva ao site;
 *   . convite e recuperação do próprio site (ou sem endereço de volta, que é o
 *     painel): direto na tela, protegido contra prévia (`linkDaTelaDeSenha`);
 *   . o resto (troca de e-mail, link de entrada, cadastro, outro app, pedido
 *     com PKCE, cujo hash vem com prefixo `pkce_`): o /auth/v1/verify
 *     documentado, com o endereço de volta preservado.
 */
export function linkDoGancho(p: PedidoDeLink): string {
  const site = semBarraNoFim(p.appUrl);
  if (!p.tokenHash || p.tipo === 'reauthentication' || p.tipo === 'email') return site;
  const doSite = !p.redirectTo.trim() || ehDoSite(p.redirectTo, p.appUrl);
  if ((p.tipo === 'invite' || p.tipo === 'recovery') && doSite && !p.tokenHash.startsWith('pkce_')) {
    return linkDaTelaDeSenha(site, p.tokenHash, p.tipo, p.redirectTo, p.convite);
  }
  return linkDeVerificacao(p.supabaseUrl, p.tokenHash, p.tipo, p.redirectTo.trim() || site);
}

export interface UsuarioDoGancho {
  id?: unknown;
  email?: unknown;
  new_email?: unknown;
  user_metadata?: unknown;
}

export interface DadosDoGancho {
  token?: unknown;
  token_hash?: unknown;
  token_new?: unknown;
  token_hash_new?: unknown;
  redirect_to?: unknown;
  email_action_type?: unknown;
  old_email?: unknown;
}

export interface Destinatario {
  para: string;
  tokenHash: string;
  token: string;
  /** `unico` fora da troca de e-mail; `atual` e `novo` na troca. */
  papel: 'unico' | 'atual' | 'novo';
}

/** Os pedidos do Auth cujo e-mail só serve com o link (e o link precisa do hash). */
const TIPOS_COM_LINK = ['invite', 'recovery', 'magiclink', 'signup'];

const textoLimpo = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
const emailLimpo = (v: unknown): string => textoLimpo(v).toLowerCase();

/**
 * Para quem vai cada e-mail do pedido, com a credencial de cada um.
 *
 * TROCA DE E-MAIL, conforme a documentação do gancho (nomes invertidos "por
 * compatibilidade", aviso da própria Supabase):
 *   . troca segura LIGADA (vêm `token_hash` e `token_hash_new`): dois e-mails.
 *     Endereço atual (`user.email`) recebe `token` com `token_hash_new`;
 *     endereço novo (`user.new_email`) recebe `token_new` com `token_hash`.
 *   . troca segura DESLIGADA (só `token_hash`): um e-mail só, para o endereço
 *     NOVO, com `token_hash` (o código vem em `token_new` ou em `token`).
 * Errar aqui manda o link de confirmação para o endereço errado.
 *
 * PEDIDO SEM A CREDENCIAL não tem destinatário (lista vazia, e o gancho falha
 * com motivo): convite, recuperação, link de entrada e cadastro sem
 * `token_hash`, ou pedido só de código (reautenticação) sem `token`. Sem
 * isto o e-mail saía com o botão levando só ao site, dizendo "crie a sua senha"
 * para quem não tem como.
 */
export function destinatariosDoGancho(user: UsuarioDoGancho, dados: DadosDoGancho): Destinatario[] {
  const tipo = textoLimpo(dados.email_action_type);
  const atual = emailLimpo(user.email);
  const novo = emailLimpo(user.new_email);
  const hash = textoLimpo(dados.token_hash);
  const hashNovo = textoLimpo(dados.token_hash_new);
  const token = textoLimpo(dados.token);
  const tokenNovo = textoLimpo(dados.token_new);

  if (tipo !== 'email_change') {
    if (!atual) return [];
    if (TIPOS_COM_LINK.includes(tipo) && !hash) return [];
    if ((tipo === 'reauthentication' || tipo === 'email') && !token) return [];
    return [{ para: atual, tokenHash: hash, token, papel: 'unico' }];
  }
  if (hash && hashNovo) {
    const lista: Destinatario[] = [];
    if (atual) lista.push({ para: atual, tokenHash: hashNovo, token, papel: 'atual' });
    if (novo) lista.push({ para: novo, tokenHash: hash, token: tokenNovo, papel: 'novo' });
    return lista;
  }
  if (!hash || !novo) return [];
  return [{ para: novo, tokenHash: hash, token: tokenNovo || token, papel: 'novo' }];
}

/** O nome de quem recebe, do jeito que as contas deste sistema gravam. */
export function nomeDoUsuario(user: UsuarioDoGancho): string {
  const m = user.user_metadata && typeof user.user_metadata === 'object'
    ? user.user_metadata as Record<string, unknown>
    : {};
  return textoLimpo(m.nome) || textoLimpo(m.name) || textoLimpo(m.full_name);
}

/** A conta existe mas nunca teve senha (marca gravada por quem cria sem senha). */
export function contaSemSenha(user: UsuarioDoGancho): boolean {
  const m = user.user_metadata && typeof user.user_metadata === 'object'
    ? user.user_metadata as Record<string, unknown>
    : {};
  return m.precisa_definir_senha === true;
}

/** Tolerância de relógio do cabeçalho `webhook-timestamp`, a mesma da biblioteca oficial. */
export const TOLERANCIA_DO_GANCHO_SEG = 5 * 60;

export interface CabecalhosDoGancho {
  id: string | null;
  timestamp: string | null;
  assinatura: string | null;
}

function base64ParaBytes(b64: string): ArrayBuffer {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}

function bytesParaBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

/** Comparação que não para no primeiro caractere diferente. */
function iguaisEmTempoConstante(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diferenca = 0;
  for (let i = 0; i < a.length; i++) diferenca |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diferenca === 0;
}

/**
 * Confere a assinatura Standard Webhooks que o Auth manda no gancho.
 *
 * Assinado: `${webhook-id}.${webhook-timestamp}.${corpo cru}` com HMAC-SHA256,
 * em base64. O corpo tem de ser o TEXTO recebido: com o JSON já convertido a
 * assinatura nunca bate. A chave é o base64 depois de `v1,whsec_`. O segredo
 * pode ter vários valores separados por `|` (troca de segredo sem parada) e o
 * cabeçalho pode trazer várias assinaturas `v1,<base64>`; basta uma casar.
 * Horário fora da tolerância é recusado (reenvio de pedido velho).
 */
export async function assinaturaDoGanchoConfere(
  segredos: string,
  cabecalhos: CabecalhosDoGancho,
  corpo: string,
  agoraSeg: number,
): Promise<boolean> {
  const { id, timestamp, assinatura } = cabecalhos;
  if (!id || !timestamp || !assinatura) return false;
  if (!/^\d+$/.test(timestamp)) return false;
  if (Math.abs(agoraSeg - Number(timestamp)) > TOLERANCIA_DO_GANCHO_SEG) return false;

  const recebidas = [...assinatura.matchAll(/v1,([A-Za-z0-9+/=]+)/g)].map((m) => m[1]);
  if (!recebidas.length) return false;

  const conteudo = new TextEncoder().encode(`${id}.${timestamp}.${corpo}`);
  for (const bruto of segredos.split('|')) {
    const chave = bruto.trim().replace(/^v1,/, '').replace(/^whsec_/, '');
    if (!chave) continue;
    let bytes: ArrayBuffer;
    try {
      bytes = base64ParaBytes(chave);
    } catch {
      continue;
    }
    const k = await crypto.subtle.importKey('raw', bytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const esperada = bytesParaBase64(await crypto.subtle.sign('HMAC', k, conteudo));
    let casou = false;
    for (const r of recebidas) casou = iguaisEmTempoConstante(r, esperada) || casou;
    if (casou) return true;
  }
  return false;
}

// ╚══════════════════════ ESPELHO-EMAIL-FIM ══════════════════════╝

const CAL = "calendario";

/** Texto de erro curto: a auditoria guarda o motivo, não um despejo. */
const curto = (s: string, max = 500): string => (s.length > max ? `${s.slice(0, max)}…` : s);

// ═════════════════════════════════════════════════════════════════════════════
// PROVEDOR (o único ponto que sabe qual é)
// ═════════════════════════════════════════════════════════════════════════════

export interface MensagemDeEmail {
  para: string;
  assunto: string;
  html: string;
  /**
   * Chave de idempotência do provedor. O gancho usa o `metadata.uuid` do Auth,
   * que é o mesmo nas retentativas: se o Auth repetir o pedido depois de uma
   * resposta lenta, o provedor devolve o envio já feito em vez de mandar de novo.
   */
  idempotencia?: string;
  /** Tempo máximo da chamada ao provedor, em milissegundos. */
  tempoMs?: number;
}

/**
 * Por que não saiu. `cota` separa o limite do provedor (a tela diz "aguarde")
 * dos outros erros; `tempo` é o provedor que não respondeu no prazo, caso em
 * que o e-mail PODE ter saído.
 */
export type MotivoDaFalha = "configuracao" | "cota" | "recusado" | "tempo" | "rede";

export type ResultadoDoProvedor =
  | { ok: true; provedor: string; id: string | null }
  | { ok: false; provedor: string; erro: string; motivo: MotivoDaFalha };

/** O provedor em uso, pelo segredo EMAIL_PROVEDOR. Sem segredo, o Resend. */
export function provedorAtual(): string {
  return (Deno.env.get("EMAIL_PROVEDOR") ?? "").trim().toLowerCase() || "resend";
}

/**
 * Confere a configuração ANTES de gerar qualquer credencial. O aviãozinho usa
 * isto para recusar o clique sem criar conta nem link quando falta segredo.
 */
export function provedorConfigurado(): { ok: true } | { ok: false; erro: string; recado: string } {
  const provedor = provedorAtual();
  if (provedor === "resend") {
    if (Deno.env.get("RESEND_API_KEY") && Deno.env.get("RESEND_FROM")) return { ok: true };
    return {
      ok: false,
      erro: "Provedor de e-mail não configurado",
      recado: "Falta RESEND_API_KEY e/ou RESEND_FROM nos segredos do Supabase. " +
        "O remetente precisa ser de um domínio verificado no provedor.",
    };
  }
  return {
    ok: false,
    erro: `Provedor de e-mail "${provedor}" não implementado`,
    recado: "Confira o segredo EMAIL_PROVEDOR. Hoje só o Resend está implementado.",
  };
}

/**
 * Manda UM e-mail pelo provedor configurado. Nunca lança.
 *
 * Para trocar de provedor: escreva o ramo novo aqui e em `provedorConfigurado`,
 * e mude o segredo EMAIL_PROVEDOR. Nenhuma função que envia precisa mudar.
 */
export async function enviarPeloProvedor(mensagem: MensagemDeEmail): Promise<ResultadoDoProvedor> {
  const provedor = provedorAtual();
  // O assunto leva o nome do `user_metadata`, que a própria pessoa edita. Quebra
  // de linha ali é o velho truque de enfiar cabeçalho no e-mail; qualquer
  // provedor recebe o assunto já numa linha só.
  const assunto = Array.from(mensagem.assunto, (c) => {
    const codigo = c.charCodeAt(0);
    return codigo < 32 || codigo === 127 ? " " : c;
  }).join("").replace(/ {2,}/g, " ").trim();
  const m = { ...mensagem, assunto };
  switch (provedor) {
    case "resend":
      return await enviarPeloResend(m);
    // TODO(postmark): o transacional do ActiveCampaign. NÃO implementado de
    // propósito; entra quando o dono decidir a troca. O ramo seria um POST em
    // https://api.postmarkapp.com/email com o cabeçalho X-Postmark-Server-Token
    // (segredo novo POSTMARK_SERVER_TOKEN), corpo { From, To, Subject,
    // HtmlBody, MessageStream }, id do envio em `MessageID` e erro em
    // `ErrorCode`. Conferir na documentação do Postmark da época antes de
    // escrever, inclusive o equivalente da chave de idempotência.
    default:
      return {
        ok: false, provedor, motivo: "configuracao",
        erro: `Provedor de e-mail "${provedor}" não implementado`,
      };
  }
}

/** Nomes de erro do Resend que são limite de uso, e não recusa do e-mail. */
const LIMITES_DO_RESEND = ["daily_quota_exceeded", "monthly_quota_exceeded", "rate_limit_exceeded"];

async function enviarPeloResend(m: MensagemDeEmail): Promise<ResultadoDoProvedor> {
  const provedor = "resend";
  const apiKey = Deno.env.get("RESEND_API_KEY");
  const from = Deno.env.get("RESEND_FROM");
  if (!apiKey || !from) {
    return { ok: false, provedor, motivo: "configuracao", erro: "Falta RESEND_API_KEY ou RESEND_FROM" };
  }
  const headers: Record<string, string> = {
    Authorization: `Bearer ${apiKey}`,
    "Content-Type": "application/json",
  };
  // Até 256 caracteres e válida por 24 horas, pela documentação do Resend.
  if (m.idempotencia) headers["Idempotency-Key"] = m.idempotencia.slice(0, 256);
  try {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers,
      body: JSON.stringify({ from, to: [m.para], subject: m.assunto, html: m.html }),
      signal: AbortSignal.timeout(m.tempoMs ?? 20_000),
    });
    const resposta = await r.json().catch(() => ({})) as Record<string, unknown>;
    if (r.ok) return { ok: true, provedor, id: typeof resposta.id === "string" ? resposta.id : null };
    const nome = typeof resposta.name === "string" ? resposta.name : "";
    const mensagem = typeof resposta.message === "string" && resposta.message.trim()
      ? resposta.message.trim()
      : `Provedor devolveu ${r.status}`;
    return {
      ok: false, provedor, erro: curto(mensagem),
      motivo: r.status === 429 || LIMITES_DO_RESEND.includes(nome) ? "cota" : "recusado",
    };
  } catch (e) {
    const err = e as Error;
    const tempo = err?.name === "TimeoutError" || err?.name === "AbortError";
    return {
      ok: false, provedor,
      erro: tempo ? "O provedor não respondeu a tempo" : curto(String(err?.message ?? e)),
      motivo: tempo ? "tempo" : "rede",
    };
  }
}

// ═════════════════════════════════════════════════════════════════════════════
// MODELO
// ═════════════════════════════════════════════════════════════════════════════

export interface ModeloCarregado {
  chave: string;
  nome: string;
  assunto: string;
  html: string;
  /** O HTML veio da cópia de fábrica (o modelo nunca foi salvo, ou o banco falhou). */
  deFabrica: boolean;
}

export type Carregamento =
  | { ok: true; modelo: ModeloCarregado }
  | { ok: false; status: number; erro: string };

export interface OpcoesDoModelo {
  /**
   * O que fazer se o banco falhar ou a linha não existir:
   *   "fabrica" usa a cópia de fábrica (o gancho: "Esqueci minha senha" não
   *             pode parar porque a leitura do modelo demorou);
   *   "erro"    devolve o erro (o aviãozinho: o admin está olhando e o motivo
   *             certo vale mais que o e-mail sair).
   * Linha que existe com `html` vazio usa a fábrica nos dois casos: é o
   * significado de vazio desde a criação da tabela.
   */
  seFalhar: "fabrica" | "erro";
  tempoMs?: number;
}

/** Lê o modelo pelo nome da chave, com a cópia de fábrica de reserva. */
export async function carregarModelo(
  admin: SupabaseClient, chave: string, opcoes: OpcoesDoModelo,
): Promise<Carregamento> {
  const fabrica = MODELOS_DE_FABRICA[chave];
  const daFabrica = (nome?: string, assunto?: string): Carregamento =>
    fabrica
      ? {
        ok: true,
        modelo: {
          chave, nome: nome || fabrica.nome, assunto: assunto || fabrica.assunto,
          html: fabrica.html, deFabrica: true,
        },
      }
      : { ok: false, status: 400, erro: `Modelo "${chave}" não existe` };

  type Linha = { nome: string | null; assunto: string | null; html: string | null };
  let linha: Linha | null = null;
  try {
    const { data, error } = await admin.schema(CAL).from("email_modelos")
      .select("nome, assunto, html")
      .eq("chave", chave)
      .abortSignal(AbortSignal.timeout(opcoes.tempoMs ?? 10_000))
      .maybeSingle();
    // O erro do banco vem separado do dado: ignorá-lo fazia falta de PERMISSÃO
    // virar "o modelo não existe", e o diagnóstico ia para o lado errado.
    if (error) throw new Error(error.message);
    linha = data as Linha | null;
  } catch (e) {
    const msg = String((e as Error)?.message ?? e);
    console.error(`email: modelo "${chave}" não lido:`, msg);
    if (opcoes.seFalhar === "fabrica" && fabrica) return daFabrica();
    return { ok: false, status: 500, erro: `Não foi possível ler o modelo: ${msg}` };
  }

  if (!linha) {
    return opcoes.seFalhar === "fabrica" ? daFabrica() : { ok: false, status: 400, erro: `Modelo "${chave}" não existe` };
  }
  const nome = String(linha.nome ?? "").trim();
  const assunto = String(linha.assunto ?? "").trim();
  const html = String(linha.html ?? "");
  if (!html.trim()) {
    if (!fabrica) return { ok: false, status: 400, erro: `Modelo "${chave}" sem conteúdo` };
    return daFabrica(nome, assunto);
  }
  return {
    ok: true,
    modelo: {
      chave, nome: nome || fabrica?.nome || chave,
      assunto: assunto || fabrica?.assunto || "Sistema Regra 3",
      html, deFabrica: false,
    },
  };
}

// ═════════════════════════════════════════════════════════════════════════════
// AUDITORIA (calendario.email_envios)
// ═════════════════════════════════════════════════════════════════════════════

export interface RegistroDeEnvio {
  para: string;
  para_nome?: string | null;
  /** Conta de quem recebe. Solta, sem chave estrangeira (ver a migração). */
  user_id?: string | null;
  modelo?: string | null;
  assunto?: string | null;
  origem: OrigemDeEmail;
  /** `email_action_type` do Auth, quando veio do gancho. */
  tipo_auth?: string | null;
  /** Quem clicou, quando foi clique de alguém logado. Nulo no gancho. */
  disparado_por?: string | null;
  situacao: SituacaoDeEnvio;
  erro?: string | null;
  provedor?: string | null;
  provedor_id?: string | null;
  link_tipo: LinkTipo;
  /** O corpo COMO SAIU, com o link e os códigos já trocados pelos marcadores. */
  html?: string | null;
  /** `metadata.uuid` do gancho: a retentativa do Auth atualiza a mesma linha. */
  evento_id?: string | null;
}

/**
 * Grava a linha da auditoria. NUNCA lança e nunca derruba o envio: o e-mail já
 * saiu (ou já falhou) quando isto roda. O log leva só a mensagem do banco.
 */
export async function registrarEnvio(admin: SupabaseClient, r: RegistroDeEnvio): Promise<boolean> {
  try {
    const linha = {
      ...r,
      para: r.para.trim().toLowerCase(),
      erro: r.erro ? curto(r.erro) : null,
    };
    const tabela = admin.schema(CAL).from("email_envios");
    const { error } = r.evento_id
      ? await tabela.upsert(linha, { onConflict: "evento_id,para" })
      : await tabela.insert(linha);
    if (error) {
      console.error("email: envio não registrado:", error.message);
      return false;
    }
    return true;
  } catch (e) {
    console.error("email: envio não registrado:", String((e as Error)?.message ?? e));
    return false;
  }
}

/**
 * Completa o "quem disparou" da linha que o gancho gravou.
 *
 * O Auth não repassa ao gancho quem pediu o e-mail. Quando o pedido parte de
 * uma Edge Function que sabe quem clicou (criar-usuario), ela chama isto depois
 * que o Auth respondeu. Casa pelo destinatário, pela origem e pelo horário do
 * próprio pedido, e só em linha ainda sem dono. Nunca lança.
 *
 * O gancho só espera a gravação da auditoria enquanto sobra tempo do orçamento
 * dos 5 s do Auth; o resto termina depois da resposta. Por isso, se a linha
 * ainda não apareceu, tenta de novo duas vezes (0,5 s e 1 s) antes de desistir.
 * Com o gancho desligado não há linha e custa só essa espera.
 *
 * @param desde ISO do instante logo antes de chamar o Auth
 */
export async function marcarQuemDisparou(
  admin: SupabaseClient,
  p: { para: string; origem: OrigemDeEmail; disparadoPor: string; desde: string },
): Promise<void> {
  const esperas = [0, 500, 1_000];
  try {
    for (const ms of esperas) {
      if (ms) await new Promise((resolve) => setTimeout(resolve, ms));
      const { data, error } = await admin.schema(CAL).from("email_envios")
        .update({ disparado_por: p.disparadoPor })
        .eq("para", p.para.trim().toLowerCase())
        .eq("origem", p.origem)
        .is("disparado_por", null)
        .gte("criado_em", p.desde)
        .select("id");
      if (error) {
        console.error("email: quem disparou não registrado:", error.message);
        return;
      }
      if (data?.length) return;
    }
  } catch (e) {
    console.error("email: quem disparou não registrado:", String((e as Error)?.message ?? e));
  }
}
