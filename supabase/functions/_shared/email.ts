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
//     Nunca derruba o envio;
//   . `checarEnderecos` e `acessoDaConta`: o que decide se um e-mail pode sair
//     (pedido do dono em 15/09/2026, evitar devolução). Endereço, domínio no DNS
//     (./dns-email.ts), lista de bloqueio e acesso da conta, sempre com tempo
//     curto e deixando passar quando a consulta falha;
//   . `lerCorpoLimitado`: o corpo cru com teto, para quem confere assinatura
//     (o gancho e o webhook do Resend).
//
// Segredos lidos aqui:
//   EMAIL_PROVEDOR   opcional, padrão "resend"
//   RESEND_API_KEY   obrigatório com o Resend
//   RESEND_FROM      obrigatório com o Resend, remetente de domínio verificado
import type { SupabaseClient } from "jsr:@supabase/supabase-js@2";
import { MODELOS_DE_FABRICA } from "./modelos-de-fabrica.ts";
import { dominioRecebeEmail } from "./dns-email.ts";

// ╔══════════════════════ ESPELHO-EMAIL-INICIO ══════════════════════╗

/**
 * De onde saiu o e-mail. É o que a subaba Enviados mostra e filtra.
 *
 * `aviaozinho`, `automatico` e `grupo` são gravados direto pelo servidor que envia;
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
  'grupo',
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
  grupo: 'Envio para grupo',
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

/**
 * O que tem na linha `situacao` da auditoria.
 *
 * `bloqueado` é o envio que o sistema recusou antes do provedor (endereço
 * inválido, domínio que não recebe, lista de bloqueio, conta sem acesso, regras
 * do aviãozinho); `devolvido` é o que o provedor aceitou e depois contou que
 * voltou, foi marcado como spam ou já estava suprimido (webhook resend-webhook).
 */
export type SituacaoDeEnvio = 'enviado' | 'falhou' | 'ignorado' | 'bloqueado' | 'devolvido';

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
 * Até 15/09/2026 a tela só gastava o token no clique de Continuar, contra robô
 * de antivírus e prévia de e-mail. O dono pediu para tirar esse passo: agora a
 * tela (RedefinirSenhaPage) confere o token ao abrir, e quem pega o link gasto
 * cai no recado de link vencido. O formato continua melhor que o
 * /auth/v1/verify, que gasta o token até em robô que só baixa a página, sem
 * rodar o site. Do endereço de volta só passam `tipo` e `origem`, e só quando
 * ele é do próprio site.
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

// ─── Validação do endereço antes de qualquer envio ───────────────────────────
//
// PEDIDO DO DONO (15/09/2026): evitar ao máximo e-mail que volta. O Resend grátis
// manda 100 por dia, e devolução acima de 4% pode pausar a conta: com 100 envios,
// 4 devoluções no mesmo dia já bastam. Por isso todo caminho de envio (gancho do
// Auth, aviãozinho, Novo usuário) confere o endereço ANTES de chamar o provedor.
//
// O que mora aqui é só a parte que não precisa de rede (formato, domínio
// reservado, erro de digitação), para a tela dar o retorno na hora com a mesma
// regra do servidor. A consulta do domínio no DNS fica em
// supabase/functions/_shared/dns-email.ts e a lista de bloqueio no banco. O
// servidor é a trava de verdade: a tela só adianta o recado.

/** Por que um endereço foi recusado sem consultar a rede. */
export type MotivoDoEndereco =
  | 'vazio'
  | 'formato'
  | 'caractere_invisivel'
  | 'acento'
  | 'muito_longo'
  | 'ip_no_dominio'
  | 'dominio_sem_ponto'
  | 'dominio_reservado'
  | 'dominio_de_teste'
  | 'endereco_de_exemplo'
  | 'digitacao'
  | 'formato_do_provedor';

/** Por que o domínio foi recusado pela consulta do DNS (dns-email.ts). */
export type MotivoDoDominio = 'dominio_nao_existe' | 'dominio_nao_recebe';

/** Por que o gancho do Auth não mandou, olhando o banco. */
export type MotivoDaConta = 'endereco_bloqueado' | 'conta_sem_acesso' | 'conta_acesso_vencido';

/**
 * Por que o aviãozinho não manda. É a lista `motivos_bloqueio` que a RPC
 * `guru_previa_acesso` devolve (migração 20260915100000), na mesma ordem.
 */
export const MOTIVOS_DO_AVIAOZINHO = [
  'endereco_bloqueado',
  'membro_de_equipe',
  'nao_e_comprador',
  'compras_canceladas',
  'sem_grupo',
  'sem_acesso_novo',
  'envio_recente',
] as const;

export type MotivoDoAviaozinho = typeof MOTIVOS_DO_AVIAOZINHO[number];

/** O que o Resend contou depois do envio (webhook resend-webhook). */
export type MotivoDoRetorno = 'devolucao' | 'reclamacao' | 'supressao';

/** Todo `motivo_codigo` que a auditoria pode ter. */
export type MotivoDeBloqueio =
  | MotivoDoEndereco
  | MotivoDoDominio
  | MotivoDaConta
  | MotivoDoAviaozinho
  | MotivoDoRetorno;

/**
 * A frase de cada motivo, para a tela e para a auditoria.
 *
 * Nenhuma frase tem "limit", "rate" nem "email" sem hífen: o criar-usuario
 * traduz a mensagem do Auth procurando essas palavras, e o motivo do bloqueio
 * virava "Limite de e-mails atingido" ou "E-mail inválido". As frases de
 * devolução são as mesmas da função `email_mensagem_do_retorno` da migração
 * 20260915100000 (conferido por teste).
 */
export const MENSAGEM_DO_MOTIVO: Record<MotivoDeBloqueio, string> = {
  vazio: 'Informe o e-mail.',
  formato: 'O endereço não está no formato de e-mail. Confira o que foi digitado.',
  caractere_invisivel: 'O endereço tem um caractere invisível, comum quando ele é copiado de outro lugar. Digite o e-mail de novo.',
  acento: 'E-mail não pode ter acento nem cedilha.',
  muito_longo: 'O endereço é longo demais para ser um e-mail de verdade.',
  ip_no_dominio: 'Depois do @ precisa vir um domínio como gmail.com, não um número de IP.',
  dominio_sem_ponto: 'O domínio depois do @ está incompleto. Ele precisa ter ponto, como gmail.com.',
  dominio_reservado: 'O domínio deste endereço é de uso interno e não recebe e-mail de fora.',
  dominio_de_teste: 'O domínio deste endereço é de teste ou de exemplo. A mensagem iria para o dono do domínio em vez da pessoa.',
  endereco_de_exemplo: 'Este endereço é de exemplo e pertence a outra pessoa. Use o e-mail real de quem vai receber.',
  digitacao: 'Parece erro de digitação no domínio do endereço.',
  formato_do_provedor: 'Este endereço não existe no provedor: confira o que vem antes do @.',
  dominio_nao_existe: 'O domínio deste endereço não existe. Confira o que vem depois do @.',
  dominio_nao_recebe: 'O domínio deste endereço não recebe e-mail. Confira o que vem depois do @.',
  endereco_bloqueado: 'Este endereço está na lista de bloqueio porque uma mensagem anterior voltou ou foi marcada como spam. Um administrador pode liberar em Configurações, E-mails.',
  conta_sem_acesso: 'A conta não tem acesso a nenhuma tela do sistema, então o link não foi enviado.',
  conta_acesso_vencido: 'O acesso da conta venceu, então o link não foi enviado.',
  membro_de_equipe: 'Esta pessoa é membro da equipe de outro buffet. O acesso dela vem do dono da equipe.',
  nao_e_comprador: 'Este endereço não tem compra paga no Guru nem na Kirvano.',
  compras_canceladas: 'As compras deste endereço foram canceladas, reembolsadas ou estão em contestação.',
  // Decisão do dono de 16/09/2026: quem dá o grupo é a oferta, até o vencimento
  // dela, e ligar o produto deixou de existir junto com a aba Plataformas. A
  // compra toda vencida também cai aqui, por isso a frase fala do prazo.
  sem_grupo: 'Nenhuma oferta que esta pessoa comprou dá um grupo de acesso com tela dentro do prazo, então ela entraria sem ver nada. Confira o grupo e o vencimento da oferta em Configurações, Grupos de acesso, Ofertas e tente de novo.',
  sem_acesso_novo: 'Esta pessoa já tem conta com senha e as compras não liberam nenhuma tela nova. Não há o que avisar.',
  envio_recente: 'Uma mensagem do aviãozinho saiu para este endereço há menos de 10 minutos. Espere um pouco antes de mandar de novo.',
  devolucao: 'A mensagem voltou: o endereço não existe ou não aceita mensagens (devolução definitiva). O endereço entrou na lista de bloqueio.',
  reclamacao: 'A pessoa marcou a mensagem como spam. O endereço entrou na lista de bloqueio.',
  supressao: 'O Resend não entregou porque o endereço já estava na lista de supressão dele. O endereço entrou na lista de bloqueio.',
};

/**
 * O começo da mensagem de erro que o gancho devolve ao Auth quando bloqueia.
 * O criar-usuario reconhece o começo e mostra a frase como veio, sem traduzir.
 */
export const PREFIXO_DE_BLOQUEIO = 'Envio bloqueado. ';

export type ValidacaoDeEndereco =
  | {
    ok: true;
    /** Minúsculo e sem espaço nas pontas: é assim que o sistema grava. */
    email: string;
    dominio: string;
    /** Endereço aceito, mas estranho (ex.: gm.com). Não trava nada. */
    aviso?: string;
    sugestao?: string;
    /** Nunca presentes quando aceito: existem para a tela ler sem estreitar o tipo. */
    motivo?: undefined;
    mensagem?: undefined;
  }
  | { ok: false; motivo: MotivoDoEndereco; mensagem: string; sugestao?: string; email?: undefined; aviso?: undefined };

/** O domínio de um endereço (o que vem depois do último @), minúsculo. */
export function dominioDoEmail(email: string | null | undefined): string {
  const s = (email ?? '').trim().toLowerCase();
  const i = s.lastIndexOf('@');
  return i < 0 ? '' : s.slice(i + 1);
}

/**
 * Terminações reservadas que nunca recebem e-mail da internet (RFC 2606,
 * 6761, 6762, 9476 e o .internal da ICANN). Olhadas no fim do domínio.
 */
const TERMINACOES_RESERVADAS = [
  'local', 'localhost', 'test', 'example', 'invalid', 'internal', 'alt', 'onion', 'home.arpa',
];

/**
 * Domínios de teste ou de exemplo que EXISTEM e têm dono. Não voltam: entregam
 * para um desconhecido (teste.com e teste.com.br têm MX de verdade, conferido em
 * 15/09/2026). O test.com e os example.* são os mesmos que o Supabase Auth recusa.
 */
const DOMINIOS_DE_TESTE = new Set([
  'example.com', 'example.net', 'example.org', 'test.com', 'teste.com', 'teste.com.br',
  'exemplo.com', 'exemplo.com.br',
]);

/**
 * Provedores de verdade. Nunca contam como erro de digitação, mesmo a uma letra
 * de outro: ymail.com, mail.com e email.com estão a uma letra de gmail.com, e
 * uol.com.br a uma de bol.com.br. Os mais comuns aparecem na base de compradores.
 */
const PROVEDORES_CONHECIDOS = new Set([
  'gmail.com', 'googlemail.com', 'hotmail.com', 'hotmail.com.br', 'outlook.com', 'outlook.com.br',
  'live.com', 'msn.com', 'yahoo.com', 'yahoo.com.br', 'ymail.com', 'rocketmail.com', 'icloud.com',
  'me.com', 'mac.com', 'uol.com.br', 'bol.com.br', 'terra.com.br', 'ig.com.br', 'globo.com',
  'globomail.com', 'aol.com', 'mail.com', 'email.com', 'gmx.com', 'protonmail.com', 'proton.me',
  'zoho.com', 'yandex.com',
]);

/**
 * Os provedores comparados letra a letra. Só os de nome comprido: com nome
 * curto (live, msn, me, bol) uma letra trocada é quase sempre outro domínio que
 * existe, e o bloqueio travaria gente de verdade.
 */
const ALVOS_DE_DIGITACAO = [
  'gmail.com', 'hotmail.com', 'outlook.com', 'yahoo.com', 'yahoo.com.br', 'icloud.com',
  'hotmail.com.br', 'outlook.com.br', 'googlemail.com', 'protonmail.com',
];

/**
 * Erros que ficam a mais de uma letra do certo, vistos na base ou comuns no
 * Brasil. O gmail.com.br tem MX nulo (não recebe) e 4 compradores; o hoail.com é
 * domínio estacionado; bol.com é uma loja holandesa.
 */
const ERROS_DE_DIGITACAO: Record<string, string> = {
  'gmail.com.br': 'gmail.com',
  'gmail.con.br': 'gmail.com',
  'gmail.combr': 'gmail.com',
  'gmail.com.com': 'gmail.com',
  'gmial.com.br': 'gmail.com',
  'gamail.com': 'gmail.com',
  'hoail.com': 'hotmail.com',
  'hotmail.com.com': 'hotmail.com',
  'rotmail.com.br': 'hotmail.com.br',
  'live.com.br': 'live.com',
  'bol.com': 'bol.com.br',
  'icloud.com.br': 'icloud.com',
  'yahoo.com.br.br': 'yahoo.com.br',
};

/**
 * Domínios de verdade a uma letra de um provedor comparado letra a letra. Não
 * são provedores, mas quem trabalha lá usa o endereço: cloud.com é da Citrix e
 * wahoo.com de uma empresa de equipamento esportivo (os dois com MX do Google,
 * conferido em 15/09/2026).
 */
const DOMINIOS_REAIS_PERTO_DE_PROVEDOR = new Set(['cloud.com', 'wahoo.com']);

/**
 * Provedores que não têm versão .com.br. O Brasil acrescenta o ".br" por
 * costume, e o erro de digitação junto (gmai.com.br) cai em domínio de
 * terceiro: gmai.com.br tem MX de verdade (uni5.net), e o link de senha iria
 * para um desconhecido.
 */
const PROVEDORES_SEM_COM_BR = ['gmail.com', 'googlemail.com', 'icloud.com', 'protonmail.com'];

/** Terminações que não existem e são o ".com" mal digitado. */
const TERMINACOES_ERRADAS = new Set(['con', 'cmo', 'ocm', 'vom', 'xom', 'comm', 'coom', 'cpm', 'clm', 'cim', 'copm']);

/**
 * Os dois domínios só mudam na terminação de país: hotmail.com.ar e
 * hotmail.com.br, yahoo.com.ar e yahoo.com.br. Não é digitação: a Microsoft e o
 * Yahoo têm endereço em vários países (hotmail.com.ar, hotmail.com.tr,
 * outlook.com.gr, yahoo.com.ar recebem, conferido em 15/09/2026). Se a
 * terminação não existir, o DNS recusa depois.
 */
function soMudaOPais(a: string, b: string): boolean {
  const pa = a.split('.');
  const pb = b.split('.');
  return pa.length === pb.length && pa.length >= 3
    && pa.slice(0, -1).join('.') === pb.slice(0, -1).join('.')
    && /^[a-z]{2}$/.test(pa[pa.length - 1]) && /^[a-z]{2}$/.test(pb[pb.length - 1]);
}

/**
 * Parte antes do @ que é de exemplo. Nos provedores grandes essas contas
 * existem e são de outra pessoa: o link de senha iria para ela.
 */
const LOCAIS_DE_EXEMPLO = new Set([
  'test', 'teste', 'testes', 'example', 'exemplo', 'someone', 'fulano', 'fulanodetal', 'seuemail',
  'seu.email', 'email', 'nome', 'usuario', 'user', 'xxx', 'xxxx', 'asdf', 'abc', 'abc123', '123',
  'naotem', 'nao.tem', 'sememail', 'nenhum',
]);
const PROVEDORES_COM_EXEMPLO = new Set([
  'gmail.com', 'hotmail.com', 'outlook.com', 'yahoo.com', 'yahoo.com.br', 'email.com', 'mail.com',
  'icloud.com', 'uol.com.br', 'bol.com.br',
]);

/**
 * Domínios que existem e recebem, mas que quase sempre são outro domínio mal
 * digitado. Passam com aviso: gm.com é da General Motors, e o dono dele não
 * devolve nada.
 */
const DOMINIOS_SUSPEITOS: Record<string, string> = {
  'gm.com': 'gmail.com',
};

/** Distância entre dois textos contando troca de duas letras vizinhas como um erro só. */
function distanciaDeDigitacao(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 2) return 3;
  const d: number[][] = [];
  for (let i = 0; i <= a.length; i++) {
    d.push(new Array<number>(b.length + 1).fill(0));
    d[i][0] = i;
  }
  for (let j = 0; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const custo = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + custo);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    }
  }
  return d[a.length][b.length];
}

/** O domínio certo, quando o digitado parece erro de um provedor conhecido. */
function dominioCorrigido(dominio: string): string | null {
  if (PROVEDORES_CONHECIDOS.has(dominio) || DOMINIOS_REAIS_PERTO_DE_PROVEDOR.has(dominio)) return null;
  if (ERROS_DE_DIGITACAO[dominio]) return ERROS_DE_DIGITACAO[dominio];
  let melhor: string | null = null;
  let menor = 2;
  for (const alvo of ALVOS_DE_DIGITACAO) {
    if (soMudaOPais(dominio, alvo)) continue;
    const dist = distanciaDeDigitacao(dominio, alvo);
    if (dist < menor) {
      menor = dist;
      melhor = alvo;
    }
  }
  if (melhor) return melhor;
  if (dominio.endsWith('.com.br')) {
    const semBr = dominio.slice(0, -3);
    if (!PROVEDORES_CONHECIDOS.has(semBr) && !DOMINIOS_REAIS_PERTO_DE_PROVEDOR.has(semBr)) {
      const alvo = PROVEDORES_SEM_COM_BR.find((p) => distanciaDeDigitacao(semBr, p) <= 1);
      if (alvo) return alvo;
    }
  }
  // Só a terminação (ou a penúltima parte antes de um país, como em
  // empresa.con.br) conta: no meio do nome "cim" ou "cpm" pode ser sigla de
  // verdade (alunos.cim.escola.com.br).
  const partes = dominio.split('.');
  const ultima = partes.length - 1;
  const trocavel = (p: string, i: number) => i > 0 && TERMINACOES_ERRADAS.has(p)
    && (i === ultima || (i === ultima - 1 && /^[a-z]{2}$/.test(partes[ultima])));
  if (partes.some(trocavel)) {
    const trocado = partes.map((p, i) => (trocavel(p, i) ? 'com' : p)).join('.');
    if (trocado !== dominio) return trocado;
  }
  return null;
}

/**
 * Caracteres que não aparecem na tela e quebram o endereço: controle, espaço
 * sem quebra, hífen suave, os de largura zero e as marcas de direção. Chegam
 * quando o e-mail é copiado de planilha, PDF ou WhatsApp.
 */
function ehInvisivel(codigo: number): boolean {
  return codigo < 32
    || (codigo >= 127 && codigo <= 160)
    || codigo === 0xAD || codigo === 0x34F || codigo === 0x61C
    || codigo === 0x115F || codigo === 0x1160 || codigo === 0x17B4 || codigo === 0x17B5
    || (codigo >= 0x180B && codigo <= 0x180E)
    || (codigo >= 0x2000 && codigo <= 0x200F)
    || (codigo >= 0x2028 && codigo <= 0x202F)
    || (codigo >= 0x205F && codigo <= 0x206F)
    || codigo === 0x3000 || codigo === 0x3164 || codigo === 0xFEFF;
}

const PARTE_LOCAL = /^[a-z0-9!#$%&'*+/=?^_`{|}~-]+(\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*$/;
const ROTULO_DE_DOMINIO = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/;
const TERMINACAO_VALIDA = /^([a-z]{2,63}|xn--[a-z0-9-]{1,59})$/;

const recusa = (motivo: MotivoDoEndereco, mensagem?: string, sugestao?: string): ValidacaoDeEndereco =>
  (sugestao ? { ok: false, motivo, mensagem: mensagem ?? MENSAGEM_DO_MOTIVO[motivo], sugestao }
    : { ok: false, motivo, mensagem: mensagem ?? MENSAGEM_DO_MOTIVO[motivo] });

/**
 * Confere um endereço sem rede nenhuma.
 *
 * Recusa o que com certeza volta ou vai para a pessoa errada: formato fora do
 * padrão, caractere invisível, acento, domínio reservado ou de teste, endereço
 * de exemplo e erro de digitação óbvio num provedor conhecido (com a sugestão
 * do certo). Aceita `+` e subdomínio, e não diferencia maiúscula.
 *
 * O que ela NÃO pega, e fica para o servidor: domínio que não existe ou não
 * recebe (DNS) e endereço que já voltou (lista de bloqueio).
 */
export function validarEndereco(bruto: string | null | undefined): ValidacaoDeEndereco {
  const email = (bruto ?? '').trim().toLowerCase();
  if (!email) return recusa('vazio');

  if (Array.from(email).some((c) => ehInvisivel(c.codePointAt(0) ?? 0))) {
    const limpo = Array.from(email).filter((c) => !ehInvisivel(c.codePointAt(0) ?? 0)).join('');
    const sugestao = limpo && limpo !== email && validarEndereco(limpo).ok ? limpo : undefined;
    return recusa('caractere_invisivel', undefined, sugestao);
  }
  if (/\s/.test(email)) {
    const junto = email.replace(/\s+/g, '');
    return recusa('formato', 'O endereço tem espaço no meio.', validarEndereco(junto).ok ? junto : undefined);
  }
  if (Array.from(email).some((c) => (c.codePointAt(0) ?? 0) > 127)) {
    const semAcento = email.normalize('NFD').replace(/\p{M}/gu, '');
    return recusa('acento', undefined, validarEndereco(semAcento).ok ? semAcento : undefined);
  }

  const arrobas = email.split('@').length - 1;
  if (arrobas === 0) return recusa('formato', 'Falta o @ no endereço.');
  if (arrobas > 1) return recusa('formato', 'O endereço tem mais de um @.');
  const [local, dominioBruto] = email.split('@');
  if (!local) return recusa('formato', 'Falta a parte antes do @.');
  if (!dominioBruto) return recusa('formato', 'Falta o domínio depois do @.');
  if (email.length > 254 || local.length > 64 || dominioBruto.length > 253) return recusa('muito_longo');

  if (!PARTE_LOCAL.test(local)) {
    if (local.startsWith('.') || local.endsWith('.') || local.includes('..')) {
      return recusa('formato', 'O endereço tem ponto no começo, no fim ou dois pontos seguidos antes do @.');
    }
    return recusa('formato', 'O endereço tem um caractere que não pode estar antes do @.');
  }

  if (dominioBruto.startsWith('[') || /^\d{1,3}(\.\d{1,3}){3}$/.test(dominioBruto)) return recusa('ip_no_dominio');

  // Ponto no fim, vírgula no lugar do ponto e ponto repetido: o certo é óbvio.
  const arrumado = dominioBruto.replace(/,/g, '.').replace(/\.{2,}/g, '.').replace(/^\.+|\.+$/g, '');
  const sugerirArrumado = () => {
    if (arrumado === dominioBruto || !arrumado) return undefined;
    const outra = validarEndereco(`${local}@${arrumado}`);
    return outra.ok ? outra.email : outra.sugestao;
  };
  const rotulos = dominioBruto.split('.');
  if (!rotulos.every((r) => ROTULO_DE_DOMINIO.test(r)) && (rotulos.length > 1 || dominioBruto.includes(','))) {
    return recusa('formato', 'O domínio depois do @ tem caractere inválido ou ponto sobrando.', sugerirArrumado());
  }
  if (rotulos.length < 2) {
    if (TERMINACOES_RESERVADAS.includes(dominioBruto)) {
      return recusa('dominio_reservado', `O domínio ${dominioBruto} é de uso interno e não recebe e-mail de fora.`);
    }
    const alvo = [...PROVEDORES_CONHECIDOS].find((p) => p.replace(/\./g, '') === dominioBruto);
    return recusa('dominio_sem_ponto', undefined, alvo ? `${local}@${alvo}` : undefined);
  }
  const dominio = dominioBruto;
  const terminacao = rotulos[rotulos.length - 1];
  if (/^\d+$/.test(terminacao)) return recusa('ip_no_dominio');

  const reservada = TERMINACOES_RESERVADAS.find((t) => dominio === t || dominio.endsWith(`.${t}`));
  if (reservada) {
    return recusa('dominio_reservado', `O domínio .${reservada} é de uso interno e não recebe e-mail de fora.`);
  }
  if (DOMINIOS_DE_TESTE.has(dominio)) {
    return recusa('dominio_de_teste', `O domínio ${dominio} é de teste ou de exemplo. A mensagem iria para o dono do domínio em vez da pessoa.`);
  }

  const corrigido = dominioCorrigido(dominio);
  if (corrigido) {
    // A sugestão só é oferecida quando ela mesma passa por esta validação. Sem
    // isto a tela oferecia um endereço que ela recusa no clique seguinte (um
    // nome comprido demais para a regra do Gmail, por exemplo).
    const sugestao = `${local}@${corrigido}`;
    const vale = validarEndereco(sugestao).ok;
    return recusa(
      'digitacao',
      vale
        ? `Parece erro de digitação no domínio (${dominio}). Você quis dizer ${sugestao}?`
        : `Parece erro de digitação no domínio (${dominio}). Confira o que vem depois do @.`,
      vale ? sugestao : undefined,
    );
  }
  if (!TERMINACAO_VALIDA.test(terminacao)) {
    return recusa('formato', `A terminação .${terminacao} não existe. Confira o que vem depois do @.`);
  }

  if (PROVEDORES_COM_EXEMPLO.has(dominio) && LOCAIS_DE_EXEMPLO.has(local.split('+')[0])) {
    return recusa('endereco_de_exemplo');
  }

  // Gmail: de 6 a 30 letras ou números, pontos à parte, e o que vem depois do +
  // é apelido. Traço e sublinhado não existem lá: o endereço volta na certa.
  if (dominio === 'gmail.com' || dominio === 'googlemail.com') {
    const base = local.split('+')[0].replace(/\./g, '');
    if (!/^[a-z0-9]+$/.test(base)) {
      return recusa('formato_do_provedor', 'Endereço do Gmail só tem letras, números e ponto antes do @.');
    }
    if (base.length < 6 || base.length > 30) {
      return recusa('formato_do_provedor', 'Endereço do Gmail tem de 6 a 30 letras ou números antes do @.');
    }
  }

  const suspeito = DOMINIOS_SUSPEITOS[dominio];
  if (suspeito) {
    return {
      ok: true, email, dominio,
      aviso: `O domínio ${dominio} existe, mas é raro para pessoa física. Confira se não era ${local}@${suspeito}.`,
      sugestao: `${local}@${suspeito}`,
    };
  }
  return { ok: true, email, dominio };
}

/**
 * A regra de "a conta precisa ter acesso" do gancho vale para este pedido?
 *
 * O Auth é dividido com o app de precificação, e o gancho vale para o projeto
 * inteiro. Uma conta de lá não tem vínculo no calendário e teria a recuperação
 * de senha bloqueada calada. Por isso a regra só vale quando o link volta para
 * o próprio site ou não tem endereço de volta (painel do Supabase). Forjar o
 * endereço de volta só consegue mandar um e-mail já validado para uma conta que
 * existe: o mesmo que acontecia antes desta regra.
 */
export function regraDeAcessoVale(redirectTo: string | null | undefined, appUrl: string): boolean {
  return !(redirectTo ?? '').trim() || ehDoSite(redirectTo, appUrl);
}

/**
 * Os motivos da prévia que travam o modelo pedido.
 *
 * O aviãozinho da tela usa sempre o "automatico" e todos os motivos valem. O
 * "recuperar" pedido pelo nome (sem tela que o use hoje) é para quem já tem
 * senha: "sem acesso novo" não é motivo para negar a senha de volta.
 */
export function motivosQueTravam(modelo: string, motivos: readonly string[]): MotivoDoAviaozinho[] {
  const conhecidos = motivos.filter((m): m is MotivoDoAviaozinho =>
    (MOTIVOS_DO_AVIAOZINHO as readonly string[]).includes(m));
  return modelo === 'recuperar' ? conhecidos.filter((m) => m !== 'sem_acesso_novo') : conhecidos;
}

// ── Comunicado para um grupo de acesso ────────────────────────────────────────
//
// DECISÃO DO DONO (15/09/2026): o envio em massa para um grupo escolhe entre
// mensagens prontas. Os comunicados são escritos pelo admin (Configurações,
// E-mails, Comunicados) e entram na moldura supabase/emails/moldura/comunicado.html.
// Comunicado NUNCA leva credencial: o texto é de todo mundo do grupo e fica
// guardado inteiro na auditoria. As regras abaixo são as mesmas dos CHECKs de
// `calendario.email_comunicados` (migração 20260915235000), para a tela avisar
// antes do banco recusar.

/** As variáveis que um comunicado pode usar, sem as chaves. */
export const VARIAVEIS_DO_COMUNICADO = ['Nome', 'PrimeiroNome', 'Email', 'SiteURL'] as const;

export const LIMITES_DO_COMUNICADO = { nome: 80, assunto: 150, texto: 10000 } as const;

export interface PartesDoComunicado {
  assunto: string;
  texto: string;
  comBotao: boolean;
}

const VARIAVEL = /\{\{\s*\.([A-Za-z_][A-Za-z0-9_]*)\s*\}\}/g;
const VARIAVEL_PERMITIDA = /\{\{\s*\.(Nome|PrimeiroNome|Email|SiteURL)\s*\}\}/g;
const VARIAVEIS_DE_CREDENCIAL = ['ConfirmationURL', 'Token', 'TokenHash', 'RedirectTo', 'NewEmail'];
const LINK_COM_TOKEN = /token(_hash)?(=|%3d)[a-z0-9_.-]{20,}/i;

/**
 * O que impede o comunicado de ser salvo. Lista vazia quer dizer que pode.
 *
 * Qualquer `{{` que sobre depois de tirar as variáveis permitidas é erro, e não
 * só a variável desconhecida: `{{ nome }}` sem o ponto sairia cru no e-mail de
 * todo mundo do grupo.
 */
export function validarComunicado(p: { nome: string; assunto: string; texto: string }): string[] {
  const erros: string[] = [];
  const nome = (p.nome ?? '').trim();
  const assunto = (p.assunto ?? '').trim();
  const texto = (p.texto ?? '').trim();
  if (!nome) erros.push('Dê um nome ao comunicado.');
  else if (nome.length > LIMITES_DO_COMUNICADO.nome) erros.push(`O nome passa de ${LIMITES_DO_COMUNICADO.nome} caracteres.`);
  if (!assunto) erros.push('Escreva o assunto do e-mail.');
  else if (assunto.length > LIMITES_DO_COMUNICADO.assunto) erros.push(`O assunto passa de ${LIMITES_DO_COMUNICADO.assunto} caracteres.`);
  if (!texto) erros.push('Escreva o texto do e-mail.');
  else if (texto.length > LIMITES_DO_COMUNICADO.texto) erros.push(`O texto passa de ${LIMITES_DO_COMUNICADO.texto} caracteres.`);

  for (const [campo, valor] of [['assunto', assunto], ['texto', texto]] as const) {
    const usadas = [...valor.matchAll(VARIAVEL)].map((m) => m[1]);
    const credenciais = [...new Set(usadas.filter((v) => VARIAVEIS_DE_CREDENCIAL.includes(v)))];
    const desconhecidas = [...new Set(usadas.filter((v) =>
      !(VARIAVEIS_DO_COMUNICADO as readonly string[]).includes(v) && !VARIAVEIS_DE_CREDENCIAL.includes(v)))];
    if (credenciais.length) {
      erros.push(`Comunicado não pode levar link de acesso nem código: tire {{ .${credenciais[0]} }} do ${campo}.`);
    }
    if (desconhecidas.length) {
      erros.push(`A variável {{ .${desconhecidas[0]} }} do ${campo} não existe. Use {{ .Nome }}, {{ .PrimeiroNome }}, {{ .Email }} ou {{ .SiteURL }}.`);
    }
    if (!credenciais.length && !desconhecidas.length && valor.replace(VARIAVEL_PERMITIDA, '').includes('{{')) {
      erros.push(`O ${campo} tem chaves {{ que não formam uma variável. Escreva como {{ .Nome }}.`);
    }
    if (LINK_COM_TOKEN.test(valor)) {
      erros.push(`O ${campo} tem um link com código de acesso. Comunicado não leva credencial: tire o link.`);
    }
  }
  return erros;
}

/**
 * O texto do admin em HTML: escapado, linha em branco separa parágrafo e quebra
 * simples vira `<br>`. As variáveis sobrevivem ao escape (não têm `< > & " '`)
 * e são preenchidas depois, já com os valores escapados.
 */
export function textoDoComunicadoEmHtml(texto: string): string {
  return (texto ?? '')
    .replace(/\r\n?/g, '\n')
    .trim()
    .split(/\n[ \t]*\n+/)
    .map((paragrafo) => paragrafo.trim())
    .filter(Boolean)
    .map((paragrafo) =>
      '<p style="margin:0 0 16px;font-size:15px;line-height:1.65;color:#374151;">' +
      paragrafo.split('\n').map((linha) => escaparHtml(linha.trim())).join('<br>') +
      '</p>')
    .join('\n');
}

/** O botão do comunicado. O endereço é o login: não é credencial. */
export const BOTAO_DO_COMUNICADO =
  '        <tr>\n' +
  '          <td align="center" style="padding:6px 32px 28px;">\n' +
  '            <table cellpadding="0" cellspacing="0" border="0">\n' +
  '              <tr>\n' +
  '                <td align="center" style="background:#d38f24;border-radius:10px;">\n' +
  '                  <a href="{{ .SiteURL }}/login"\n' +
  '                     style="display:inline-block;padding:14px 30px;font-size:15px;font-weight:700;color:#ffffff;text-decoration:none;">\n' +
  '                    Entrar no sistema\n' +
  '                  </a>\n' +
  '                </td>\n' +
  '              </tr>\n' +
  '            </table>\n' +
  '          </td>\n' +
  '        </tr>';

/**
 * Encaixa o comunicado na moldura. Troca por split/join, NUNCA por
 * `String.replace`: no texto novo do replace `$&` e `$$` viram outra coisa, e o
 * texto é o admin quem escreve. Devolve o HTML ainda com as variáveis, para
 * `montarCorpos` preencher com os dados de cada pessoa.
 */
export function montarComunicado(moldura: string, partes: PartesDoComunicado): string {
  return moldura
    .split('<!--TITULO-->').join(escaparHtml((partes.assunto ?? '').trim()))
    .split('<!--CORPO-->').join(textoDoComunicadoEmHtml(partes.texto))
    .split('<!--BOTAO-->').join(partes.comBotao ? BOTAO_DO_COMUNICADO : '');
}

/**
 * Os valores das variáveis do comunicado para uma pessoa. Nome e e-mail vêm do
 * cadastro, que a própria pessoa edita: vão escapados. Sem nome, "cliente".
 */
export function valoresDoComunicado(p: { nome: string | null; email: string; siteUrl: string }): Record<string, string> {
  const nome = (p.nome ?? '').trim().replace(/\s+/g, ' ');
  return {
    Nome: nome ? escaparHtml(nome) : 'cliente',
    PrimeiroNome: nome ? escaparHtml(nome.split(' ')[0]) : 'cliente',
    Email: escaparHtml((p.email ?? '').trim()),
    SiteURL: (p.siteUrl ?? '').replace(/\/+$/, ''),
  };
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
  | {
    ok: false; provedor: string; erro: string; motivo: MotivoDaFalha;
    /**
     * O status HTTP da resposta, quando houve resposta. Serve a quem precisa
     * separar a recusa do e-mail (4xx) da chave errada (401, 403) e do provedor
     * fora do ar (5xx): o convite da compra volta para a fila nos dois últimos.
     */
    status?: number;
    /** O nome do erro que o provedor deu (no Resend, `name`), quando deu. */
    codigo?: string;
  };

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
      status: r.status,
      ...(nome ? { codigo: nome } : {}),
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
  /** A frase simples do motivo (falha, bloqueio ou devolução). */
  erro?: string | null;
  /** O código estável do bloqueio (`MotivoDeBloqueio`), para filtrar e contar. */
  motivo_codigo?: string | null;
  provedor?: string | null;
  provedor_id?: string | null;
  link_tipo: LinkTipo;
  /** O corpo COMO SAIU, com o link e os códigos já trocados pelos marcadores. */
  html?: string | null;
  /** `metadata.uuid` do gancho: a retentativa do Auth atualiza a mesma linha. */
  evento_id?: string | null;
  /** O lote do envio para um grupo (`calendario.email_lotes`). Solto, sem chave estrangeira. */
  lote_id?: string | null;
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

// ═════════════════════════════════════════════════════════════════════════════
// CHECAGENS ANTES DO ENVIO (pedido do dono em 15/09/2026: evitar devolução)
// ═════════════════════════════════════════════════════════════════════════════
//
// Quem chama decide o que fazer com a resposta (erro para o Auth, {} calado,
// 400 para o admin); daqui só sai o veredito e a frase. Toda consulta tem teto
// de tempo e, se falhar ou estourar, DEIXA PASSAR: travar o "Esqueci minha
// senha" de alguém porque o banco ou o DNS demorou é pior que um e-mail a mais.

export type Checagem =
  | { ok: true; aviso?: string }
  | { ok: false; codigo: MotivoDeBloqueio; mensagem: string; sugestao?: string };

const pausa = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** A promessa ou, se passar do tempo, o valor de reserva. Nunca lança. */
async function comTeto<T>(tarefa: Promise<T>, ms: number, reserva: T): Promise<T> {
  try {
    return await Promise.race([tarefa, pausa(Math.max(0, ms)).then(() => reserva)]);
  } catch {
    return reserva;
  }
}

/**
 * Os endereços (já minúsculos) que estão ATIVOS na lista de bloqueio.
 * `null` quando não deu para ler: quem chama deixa passar.
 */
export async function enderecosBloqueados(
  admin: SupabaseClient, emails: string[], tempoMs: number,
): Promise<Map<string, string> | null> {
  const lista = [...new Set(emails.map((e) => e.trim().toLowerCase()).filter(Boolean))];
  if (!lista.length) return new Map();
  const leitura = (async () => {
    const { data, error } = await admin.schema(CAL).from("email_bloqueios")
      .select("email, motivo")
      .in("email", lista)
      .is("liberado_em", null)
      .abortSignal(AbortSignal.timeout(Math.max(1, tempoMs)));
    if (error) {
      console.error("email: lista de bloqueio não lida:", error.message);
      return null;
    }
    const mapa = new Map<string, string>();
    for (const linha of (data ?? []) as Array<{ email: string; motivo: string }>) mapa.set(linha.email, linha.motivo);
    return mapa;
  })();
  return await comTeto(leitura, tempoMs, null);
}

/**
 * Confere cada endereço: formato e digitação (`validarEndereco`), domínio no DNS
 * e lista de bloqueio, as consultas em paralelo. Devolve um veredito por
 * endereço, na chave minúscula.
 *
 * Só o DOMÍNIO vai para a consulta de DNS, e cada domínio uma vez só.
 */
export async function checarEnderecos(
  admin: SupabaseClient, emails: string[], opcoes: { tempoMs: number },
): Promise<Map<string, Checagem>> {
  const resultado = new Map<string, Checagem>();
  const aceitos: Array<{ email: string; dominio: string; aviso?: string }> = [];
  for (const bruto of emails) {
    const chave = bruto.trim().toLowerCase();
    if (resultado.has(chave) || aceitos.some((a) => a.email === chave)) continue;
    const v = validarEndereco(chave);
    if (!v.ok) {
      resultado.set(chave, { ok: false, codigo: v.motivo, mensagem: v.mensagem, sugestao: v.sugestao });
    } else {
      aceitos.push({ email: v.email, dominio: v.dominio, aviso: v.aviso });
    }
  }
  if (!aceitos.length) return resultado;

  const dominios = [...new Set(aceitos.map((a) => a.dominio))];
  const [dns, bloqueados] = await Promise.all([
    Promise.all(dominios.map(async (d) =>
      [d, await comTeto(dominioRecebeEmail(d, { tempoMs: opcoes.tempoMs }), opcoes.tempoMs + 100,
        { situacao: "indeterminado" as const, emCache: false })] as const)),
    enderecosBloqueados(admin, aceitos.map((a) => a.email), opcoes.tempoMs),
  ]);
  const doDominio = new Map(dns);

  for (const a of aceitos) {
    if (bloqueados?.has(a.email)) {
      resultado.set(a.email, { ok: false, codigo: "endereco_bloqueado", mensagem: MENSAGEM_DO_MOTIVO.endereco_bloqueado });
      continue;
    }
    const d = doDominio.get(a.dominio);
    if (d?.situacao === "nao_recebe") {
      const naoExiste = d.motivo === "nao_existe";
      resultado.set(a.email, {
        ok: false,
        codigo: naoExiste ? "dominio_nao_existe" : "dominio_nao_recebe",
        mensagem: naoExiste
          ? `O domínio ${a.dominio} não existe. Confira o que vem depois do @.`
          : `O domínio ${a.dominio} não recebe e-mail. Confira o que vem depois do @.`,
      });
      continue;
    }
    resultado.set(a.email, a.aviso ? { ok: true, aviso: a.aviso } : { ok: true });
  }
  return resultado;
}

/** O que `calendario.email_acesso_da_conta` devolve (migração 20260915100000). */
export interface AcessoDaConta {
  tem_conta: boolean;
  tem_acesso: boolean;
  /** admin, grupo, acesso_vencido, sem_acesso ou sem_conta. */
  motivo: string;
}

/**
 * A conta tem acesso a alguma tela do sistema? `null` quando não deu para saber
 * (erro ou tempo): quem chama deixa passar.
 *
 * É a mesma regra do App: admin, ou grupo vigente (próprio, ou do dono quando é
 * membro de equipe) com pelo menos uma funcionalidade que abre tela. O grupo
 * "Nenhum" sozinho não conta, porque o App manda essa pessoa para /sem-acesso.
 */
export async function acessoDaConta(
  admin: SupabaseClient, userId: string, tempoMs: number,
): Promise<AcessoDaConta | null> {
  const leitura = (async () => {
    const { data, error } = await admin.schema(CAL)
      .rpc("email_acesso_da_conta", { p_user_id: userId })
      .abortSignal(AbortSignal.timeout(Math.max(1, tempoMs)));
    if (error) {
      console.error("email: acesso da conta não lido:", error.message);
      return null;
    }
    const r = (data ?? {}) as Record<string, unknown>;
    if (typeof r.tem_acesso !== "boolean") return null;
    return { tem_conta: r.tem_conta === true, tem_acesso: r.tem_acesso, motivo: String(r.motivo ?? "") };
  })();
  return await comTeto(leitura, tempoMs, null);
}

/**
 * O veredito da conta para o gancho. Só bloqueia quando a leitura deu certo e
 * disse, com todas as letras, que a conta existe e não tem acesso.
 */
export function checagemDaConta(acesso: AcessoDaConta | null): Checagem {
  if (!acesso || !acesso.tem_conta || acesso.tem_acesso) return { ok: true };
  return acesso.motivo === "acesso_vencido"
    ? { ok: false, codigo: "conta_acesso_vencido", mensagem: MENSAGEM_DO_MOTIVO.conta_acesso_vencido }
    : { ok: false, codigo: "conta_sem_acesso", mensagem: MENSAGEM_DO_MOTIVO.conta_sem_acesso };
}

// ═════════════════════════════════════════════════════════════════════════════
// CORPO CRU COM TETO (gancho e webhook do Resend)
// ═════════════════════════════════════════════════════════════════════════════

/**
 * O corpo como texto, ou `null` se passar do limite. Mesmos bytes do `req.text()`.
 *
 * A assinatura (do Auth e do Resend) só pode ser conferida com o corpo inteiro
 * na mão, e as duas funções são públicas (sem JWT): sem teto, qualquer um fazia
 * a função segurar na memória o que quisesse mandar antes de ser recusado. O
 * Auth manda no máximo 20 kB; um evento do Resend fica bem abaixo disso.
 */
export async function lerCorpoLimitado(req: Request, limiteBytes = 256_000): Promise<string | null> {
  const declarado = Number(req.headers.get("content-length") ?? "0");
  if (declarado > limiteBytes) return null;
  if (!req.body) return "";
  const leitor = req.body.getReader();
  const pedacos: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await leitor.read();
    if (done) break;
    total += value.byteLength;
    if (total > limiteBytes) {
      await leitor.cancel().catch(() => {});
      return null;
    }
    pedacos.push(value);
  }
  const bytes = new Uint8Array(total);
  let pos = 0;
  for (const p of pedacos) {
    bytes.set(p, pos);
    pos += p.byteLength;
  }
  return new TextDecoder().decode(bytes);
}
