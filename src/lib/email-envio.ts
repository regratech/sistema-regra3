// A lógica pura do envio de e-mail do sistema: preencher o modelo, esconder o
// link antes de gravar, escolher o modelo pelo pedido do Supabase Auth, ler a
// origem e montar o link. Sem cliente do Supabase e sem nada do Deno.
//
// DECISÃO DO DONO (14/09/2026): todo e-mail do sistema sai dos modelos de
// Configurações, E-mails (`calendario.email_modelos`), inclusive os que o Auth
// mandava pelo painel (convite, "Esqueci minha senha", envelope, troca de
// e-mail). O caminho é o gancho de envio do Auth (Send Email Hook), que chama a
// Edge Function `email-auth-hook`. Cada envio vira uma linha em
// `calendario.email_envios`, a auditoria da subaba Enviados.
//
// ══ ESPELHO ══════════════════════════════════════════════════════════════════
// O trecho entre as duas marcas de espelho, que começa logo abaixo deste
// cabeçalho, está repetido, caractere por caractere, dentro de
// supabase/functions/_shared/email.ts. Uma Edge Function roda no Deno, é
// publicada a partir da pasta `supabase/functions` e NÃO enxerga `src/`; o
// costume da casa é duplicar e provar a igualdade por teste (o mesmo desenho de
// src/lib/kirvano.ts). Quem mudar um lado sem colar no outro quebra
// src/test/email-envio.test.ts, que é exatamente o que se quer.
// ═════════════════════════════════════════════════════════════════════════════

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
