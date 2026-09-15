// Edge Function: email-auth-hook
//
// O GANCHO DE ENVIO DE E-MAIL do Supabase Auth (Send Email Hook). Com ele
// ligado no painel (Authentication, Hooks), TODO e-mail que o Auth mandaria
// pelo SMTP passa por aqui: convite de usuário, "Esqueci minha senha", reenvio
// pelo envelope, Meus dados, troca de e-mail e o que sair do próprio painel.
// Decisão do dono em 14/09/2026: o e-mail sai do modelo que o admin edita em
// Configurações, E-mails, pelo provedor do sistema (Resend), e cada envio vira
// uma linha em `calendario.email_envios` (subaba Enviados).
//
// PUBLICAR COM verify_jwt = false (`--no-verify-jwt`; está no
// supabase/config.toml). O Auth não manda JWT: com a verificação ligada o
// gateway recusa e o Auth devolve "Hook requires authorization token" para
// todo mundo. A porta é a ASSINATURA (Standard Webhooks) com o segredo
// SEND_EMAIL_HOOK_SECRET, conferida antes de ler qualquer coisa do corpo.
//
// O CONTRATO COM O AUTH (documentação do gancho e código do Auth, conferidos
// em 14/09/2026):
//   . sucesso: 200 com Content-Type application/json e corpo {};
//   . erro que a pessoa precisa ver: 200 com {"error":{"http_code","message"}}.
//     O Auth só lê o corpo com 200/202; outro status vira um 500 genérico e a
//     mensagem se perde. Limite do provedor vai como 429 "email rate limit
//     exceeded", que a tela de entrada e o envelope já reconhecem (/rate limit/);
//   . NUNCA 429 ou 503 com retry-after: o Auth repetiria à toa;
//   . orçamento de 5 s para tudo, retentativas incluídas. Se o gancho falhar ou
//     passar do tempo, o Auth desfaz a transação: no convite a conta não é
//     criada, na recuperação o token não é salvo. Nada some calado, mas o fluxo
//     para. Plano de volta: desligar o gancho no painel reativa o SMTP na hora.
//
// DENTRO DA TRANSAÇÃO DO AUTH: no convite, a conta ainda não existe para outras
// conexões. Por isso esta função não chama API admin do Auth, não grava nada
// com chave estrangeira para a conta e usa o nome que veio no payload.
//
// O LINK
//   . convite e recuperação do próprio site: direto na tela /redefinir-senha
//     com `?token_hash=&type=`, que só gasta o token no clique (robô de
//     antivírus e prévia de e-mail não queimam o link). A query do endereço de
//     volta (tipo, origem) é mantida;
//   . troca de e-mail, link de entrada, cadastro, pedido com PKCE e endereço de
//     volta de outro site: o /auth/v1/verify documentado, com o endereço de
//     volta codificado;
//   . `email_data.site_url` NÃO é usado: é o endereço da API do Auth, não o do
//     site. A base dos links vem de APP_URL e SUPABASE_URL.
//
// CONTAS DO APP DE PRECIFICAÇÃO. O Auth deste projeto é dividido com o app de
// precificação R3, e o gancho vale para o projeto inteiro. `user_metadata.app`
// não separa as contas (2 das 4 contas deste sistema não têm a marca), então
// ninguém é recusado por conta: todo pedido recebe o modelo do tipo, com a
// marca Regra 3 (é a mesma empresa). O que protege o outro app é o LINK:
// endereço de volta de outro site vai pelo /auth/v1/verify e volta para ele,
// como antes. Tipo sem modelo (os avisos de segurança e qualquer tipo novo)
// responde {} e só registra "ignorado", para nunca travar um fluxo de lá.
//
// CHECAGENS ANTES DO PROVEDOR (pedido do dono em 15/09/2026: evitar ao máximo
// e-mail que volta). Por tipo de pedido:
//   . convite (invite): endereço (formato, digitação, domínio no DNS) e lista de
//     bloqueio. Grupo NÃO é olhado: o criar-usuario grava o grupo DEPOIS do
//     convite, e durante o gancho a conta ainda nem existe para outra conexão.
//     Bloqueado = erro para o Auth: a conta não é criada e o admin lê o motivo;
//   . recuperação e link de entrada (recovery, magiclink): endereço, lista E a
//     conta precisa ter acesso a alguma tela (`acessoDaConta`). A regra de acesso
//     só vale quando o link volta para o próprio site ou não tem endereço de
//     volta (`regraDeAcessoVale`): o app de precificação divide o Auth e as
//     contas de lá não têm vínculo aqui. Bloqueado = {} para o Auth, e a tela de
//     entrada continua dizendo "se este e-mail tiver conta você recebe", sem
//     revelar se a conta existe ou tem acesso. Fica a linha "bloqueado";
//   . troca de e-mail: o endereço NOVO e a lista. Bloqueado = erro com motivo. Se
//     só o endereço ATUAL (troca segura) não recebe, o e-mail dele não sai e o do
//     novo sai: mandar para um endereço que volta só gastaria cota;
//   . cadastro e código (signup, reauthentication): endereço e lista. Erro com
//     motivo, que fala do endereço e nunca da conta.
// As consultas rodam em paralelo com a leitura do modelo, com teto de
// TEMPO_DAS_CHECAGENS_MS, e falha de consulta deixa passar. "Esqueci minha
// senha" para e-mail sem conta nem chega aqui: o Auth responde {} antes
// (recover.go), sem gastar cota.
//
// O QUE NUNCA VAI PARA O LOG NEM PARA A AUDITORIA: token, token_hash, link,
// corpo com o link e `metadata.ip_address`. O corpo guardado é renderizado de
// novo com "[link de acesso removido]" e "[código removido]".
//
// Segredos:
//   SEND_EMAIL_HOOK_SECRET  obrigatório: "v1,whsec_<base64>" do painel; vários
//                           separados por "|" durante a troca de segredo
//   RESEND_API_KEY, RESEND_FROM, EMAIL_PROVEDOR  ver ../_shared/email.ts
//   APP_URL                 opcional (padrão https://regramais.regra3.com.br)
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import {
  acessoDaConta,
  assinaturaDoGanchoConfere,
  carregarModelo,
  checagemDaConta,
  checarEnderecos,
  contaSemSenha,
  destinatariosDoGancho,
  enviarPeloProvedor,
  escaparHtml,
  lerCorpoLimitado,
  linkDoGancho,
  MARCADOR_CODIGO,
  MARCADOR_LINK,
  modeloDoTipo,
  montarCorpos,
  nomeDoUsuario,
  origemDoGancho,
  preencher,
  PREFIXO_DE_BLOQUEIO,
  provedorAtual,
  provedorConfigurado,
  registrarEnvio,
  regraDeAcessoVale,
  type Destinatario,
  type MotivoDeBloqueio,
  type RegistroDeEnvio,
} from "../_shared/email.ts";

/**
 * Até onde esta função pode ir, contado da chegada do pedido. Os 5 s do Auth
 * incluem também a partida a frio da função e a ida e volta da rede, que o
 * relógio daqui não vê: por isso 1 s de folga. Estourar é o pior caso possível,
 * porque o provedor já aceitou o e-mail e o Auth desfaz o token: a pessoa recebe
 * um link que nasce morto.
 *
 * As partes somadas nunca passam disto: modelo e checagens juntos, até o maior
 * dos dois tempos (TEMPO_DO_MODELO_MS, TEMPO_DAS_CHECAGENS_MS mais 0,1 s de
 * margem do DNS), provedor até o que sobrar (no máximo 3 s) e a espera da
 * auditoria só com o que ainda sobrar depois.
 */
const ORCAMENTO_MS = 4_000;
/** Leitura do modelo no banco; passou disto, vale a cópia de fábrica. */
const TEMPO_DO_MODELO_MS = 1_200;
/**
 * Endereço no DNS, lista de bloqueio e acesso da conta. Rodam JUNTO com a
 * leitura do modelo, então não somam ao tempo dela: o provedor continua com
 * pelo menos 2,5 s. Passou disto, a consulta que faltou deixa passar. Cada
 * consulta de DNS medida levou de 0,22 a 0,69 s com conexão nova.
 */
const TEMPO_DAS_CHECAGENS_MS = 1_200;
/**
 * Quanto a resposta espera a gravação da auditoria antes de seguir sem ela (a
 * gravação continua depois, em waitUntil). Serve para a linha já existir quando
 * o criar-usuario for completar quem disparou; nunca passa do orçamento.
 */
const ESPERA_DO_REGISTRO_MS = 800;

const responder = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), { status, headers: { "Content-Type": "application/json" } });

/** Erro no formato que o Auth repassa para quem pediu o e-mail (ver o topo). */
const erroParaOAuth = (httpCode: number, mensagem: string) =>
  responder({ error: { http_code: httpCode, message: mensagem } });

const MSG_FALHA = "Não foi possível enviar o e-mail agora. Tente de novo em alguns minutos.";
// Em inglês de propósito: é o texto que LoginPage e supabase-store já
// reconhecem para mostrar "aguarde alguns minutos".
const MSG_LIMITE = "email rate limit exceeded";

const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : {};
const texto = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

const esperar = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * O motivo de um erro inesperado, para o log. Sequências longas de letras e
 * números viram "[...]": se um dia a mensagem citar um endereço com o hash, ele
 * não vai para o log.
 */
const motivoSemCredencial = (e: unknown): string => {
  const err = e as Error;
  const bruto = `${err?.name ?? "Erro"}: ${String(err?.message ?? e)}`;
  return bruto.replace(/[A-Za-z0-9_\-%.~]{24,}/g, "[...]").slice(0, 300);
};

// O corpo cru com teto (`lerCorpoLimitado`, 256 kB) mora em ../_shared/email.ts
// desde 15/09/2026: o webhook do Resend confere assinatura do mesmo jeito.

/** Os pedidos em que o bloqueio responde {} ao Auth, calado (ver o topo). */
const TIPOS_QUE_CALAM = ["recovery", "magiclink"];

// Qualquer exceção que escape vira erro no formato do Auth. Sem isto o runtime
// devolvia um 500 sem JSON (o Auth mostraria "Unexpected status code") e
// despejava a pilha no log.
Deno.serve(async (req) => {
  try {
    return await atender(req);
  } catch (e) {
    console.error("email-auth-hook: erro inesperado:", motivoSemCredencial(e));
    return erroParaOAuth(500, MSG_FALHA);
  }
});

async function atender(req: Request): Promise<Response> {
  const inicio = Date.now();
  if (req.method !== "POST") return responder({ error: { http_code: 405, message: "Método não suportado" } }, 405);

  // 1. A porta. Sem segredo, ninguém passa: melhor todo e-mail do Auth falhar
  //    com motivo no log do que aceitar pedido sem assinatura.
  const segredo = (Deno.env.get("SEND_EMAIL_HOOK_SECRET") ?? "").trim();
  if (!segredo) {
    console.error("email-auth-hook: SEND_EMAIL_HOOK_SECRET não configurado");
    return responder({ error: { http_code: 500, message: "Envio de e-mail sem configuração" } }, 500);
  }
  // O corpo como TEXTO, antes de qualquer JSON: a assinatura é sobre os bytes.
  const corpoCru = await lerCorpoLimitado(req);
  if (corpoCru === null) {
    console.error("email-auth-hook: corpo acima do limite, recusado");
    return responder({ error: { http_code: 413, message: "Corpo grande demais" } }, 413);
  }
  const confere = await assinaturaDoGanchoConfere(
    segredo,
    {
      id: req.headers.get("webhook-id"),
      timestamp: req.headers.get("webhook-timestamp"),
      assinatura: req.headers.get("webhook-signature"),
    },
    corpoCru,
    Math.floor(Date.now() / 1000),
  );
  if (!confere) {
    console.error("email-auth-hook: assinatura recusada");
    return responder({ error: { http_code: 401, message: "Assinatura inválida" } }, 401);
  }

  let payload: Record<string, unknown>;
  try {
    payload = obj(JSON.parse(corpoCru));
  } catch {
    return responder({ error: { http_code: 400, message: "Corpo inválido" } }, 400);
  }

  const user = obj(payload.user);
  const dados = obj(payload.email_data);
  // `metadata.uuid` é o mesmo nas retentativas do Auth (o `webhook-id` muda a
  // cada tentativa): é a chave de idempotência do provedor e da auditoria.
  // `metadata.ip_address` é dado pessoal e não é lido.
  const eventoId = texto(obj(payload.metadata).uuid) || null;
  const tipo = texto(dados.email_action_type);
  const redirectTo = texto(dados.redirect_to);
  const userId = texto(user.id) || null;

  const appUrl = (Deno.env.get("APP_URL") ?? "https://regramais.regra3.com.br").replace(/\/+$/, "");
  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const admin = createClient(supabaseUrl, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const origem = origemDoGancho(tipo, redirectTo, appUrl);
  const semSenha = contaSemSenha(user);
  const escolha = modeloDoTipo(tipo, semSenha);
  const nome = nomeDoUsuario(user);
  // `disparado_por` fica FORA de propósito (nem nulo): na retentativa o upsert
  // sobrescreveria o "quem disparou" que o criar-usuario já tenha completado.
  const base = {
    para_nome: nome || null,
    user_id: userId,
    origem,
    tipo_auth: tipo || null,
    evento_id: eventoId,
  };

  // Grava a auditoria sem segurar o Auth: espera um pouco (para a linha já
  // existir quando o criar-usuario for completar quem disparou) e deixa o resto
  // para depois da resposta.
  const gravar = async (registros: RegistroDeEnvio[]) => {
    const tarefa = Promise.all(registros.map((r) => registrarEnvio(admin, r)));
    EdgeRuntime.waitUntil(tarefa);
    // A espera sai do que sobrou do orçamento: e-mail aceito pelo provedor e
    // resposta atrasada por causa da auditoria seria link morto na caixa.
    const folga = Math.min(ESPERA_DO_REGISTRO_MS, ORCAMENTO_MS - (Date.now() - inicio));
    if (folga > 0) await Promise.race([tarefa, esperar(folga)]);
  };

  // 2. Tipo sem modelo: os avisos de segurança e o que o Auth inventar depois.
  if (!escolha) {
    const para = texto(tipo === "email_changed_notification" ? dados.old_email : user.email).toLowerCase();
    console.error(`email-auth-hook: tipo sem modelo, ignorado: ${tipo || "(vazio)"}`);
    if (para) {
      await gravar([{
        ...base, para, situacao: "ignorado", link_tipo: "nenhum",
        erro: `O sistema não tem modelo para este aviso do Supabase Auth (${tipo || "sem tipo"}). Nada foi enviado.`,
      }]);
    }
    return responder({});
  }

  const destinatarios = destinatariosDoGancho(user, dados);
  if (!destinatarios.length) {
    console.error(`email-auth-hook: pedido sem destinatário (${tipo})`);
    const para = texto(user.email).toLowerCase();
    if (para) {
      await gravar([{
        ...base, para, modelo: escolha.modelo, situacao: "falhou", link_tipo: escolha.link,
        erro: "O pedido do Supabase Auth veio sem endereço ou sem credencial para montar o e-mail.",
      }]);
    }
    return erroParaOAuth(500, MSG_FALHA);
  }

  // 3. O provedor, antes de ler o modelo: sem segredo não adianta montar nada.
  const configuracao = provedorConfigurado();
  if (!configuracao.ok) {
    console.error("email-auth-hook:", configuracao.erro);
    await gravar(destinatarios.map((d) => ({
      ...base, para: d.para, modelo: escolha.modelo, situacao: "falhou" as const,
      link_tipo: escolha.link, provedor: provedorAtual(), erro: configuracao.erro,
    })));
    return erroParaOAuth(500, MSG_FALHA);
  }

  // 4. As checagens (ver o topo) e o modelo, JUNTOS: nenhuma das duas depende
  //    da outra, e em série não caberiam nos 5 s do Auth. Banco lento ou fora
  //    não pode parar o "Esqueci minha senha": o modelo cai na cópia de fábrica
  //    e a checagem que não respondeu deixa passar.
  const acessoVale = TIPOS_QUE_CALAM.includes(tipo) && !!userId && regraDeAcessoVale(redirectTo, appUrl);
  const [checagens, acesso, carregado] = await Promise.all([
    checarEnderecos(admin, destinatarios.map((d) => d.para), { tempoMs: TEMPO_DAS_CHECAGENS_MS }),
    acessoVale && userId ? acessoDaConta(admin, userId, TEMPO_DAS_CHECAGENS_MS) : Promise.resolve(null),
    carregarModelo(admin, escolha.modelo, { seFalhar: "fabrica", tempoMs: TEMPO_DO_MODELO_MS }),
  ]);

  interface Barrado {
    destinatario: Destinatario;
    codigo: MotivoDeBloqueio;
    mensagem: string;
  }
  const barrados: Barrado[] = [];
  for (const d of destinatarios) {
    const doEndereco = checagens.get(d.para) ?? { ok: true as const };
    const veredito = doEndereco.ok ? checagemDaConta(acesso) : doEndereco;
    if (!veredito.ok) barrados.push({ destinatario: d, codigo: veredito.codigo, mensagem: veredito.mensagem });
  }

  let paraEnviar = destinatarios;
  // Os barrados que não pararam o pedido (só o endereço atual da troca segura)
  // vão para a auditoria junto com os envios, numa gravação só.
  let barradosQueSeguem: RegistroDeEnvio[] = [];
  if (barrados.length) {
    // Só o código no log; o endereço e a frase ficam na auditoria.
    for (const b of barrados) console.error(`email-auth-hook: bloqueado (${tipo}, ${b.codigo})`);
    const registrosBarrados: RegistroDeEnvio[] = barrados.map((b) => ({
      ...base, para: b.destinatario.para, modelo: escolha.modelo, situacao: "bloqueado",
      link_tipo: escolha.link, erro: b.mensagem, motivo_codigo: b.codigo,
    }));

    if (TIPOS_QUE_CALAM.includes(tipo)) {
      await gravar(registrosBarrados);
      return responder({});
    }
    // Na troca segura, o endereço ATUAL que não recebe só perde o próprio e-mail.
    const soOAtual = tipo === "email_change" && barrados.every((b) => b.destinatario.papel === "atual");
    if (!soOAtual) {
      await gravar(registrosBarrados);
      const principal = barrados.find((b) => b.destinatario.papel !== "atual") ?? barrados[0];
      return erroParaOAuth(400, `${PREFIXO_DE_BLOQUEIO}${principal.mensagem}`);
    }
    barradosQueSeguem = registrosBarrados;
    paraEnviar = destinatarios.filter((d) => !barrados.some((b) => b.destinatario === d));
  }

  if (!carregado.ok) {
    console.error(`email-auth-hook: modelo "${escolha.modelo}" indisponível:`, carregado.erro);
    await gravar([...barradosQueSeguem, ...paraEnviar.map((d) => ({
      ...base, para: d.para, modelo: escolha.modelo, situacao: "falhou" as const,
      link_tipo: escolha.link, erro: carregado.erro,
    }))]);
    return erroParaOAuth(500, MSG_FALHA);
  }
  const modelo = carregado.modelo;

  // 5. Um e-mail por destinatário (dois só na troca de e-mail segura).
  const convite = escolha.link === "convite";
  const enviarUm = async (d: Destinatario) => {
    const link = linkDoGancho({
      tipo, tokenHash: d.tokenHash, redirectTo, appUrl, supabaseUrl, convite,
    });
    const valores: Record<string, string> = {
      ConfirmationURL: link,
      Token: d.token,
      SiteURL: appUrl,
      Nome: escaparHtml(nome || texto(user.email)),
      // Grafia do Supabase: Email é o endereço atual da conta, NewEmail o novo.
      Email: escaparHtml(texto(user.email)),
      NewEmail: escaparHtml(texto(user.new_email)),
    };
    // No pedido só de código o botão leva ao site, que não é credencial.
    const secretas: Record<string, string> = escolha.link === "codigo"
      ? { Token: MARCADOR_CODIGO }
      : { ConfirmationURL: MARCADOR_LINK, Token: MARCADOR_CODIGO };
    const corpos = montarCorpos(modelo.html, valores, secretas);
    // Assunto é texto puro: vai sem o escape de HTML e nunca com credencial.
    const assunto = preencher(modelo.assunto, {
      SiteURL: appUrl,
      Nome: nome || texto(user.email),
      Email: texto(user.email),
      NewEmail: texto(user.new_email),
      ConfirmationURL: MARCADOR_LINK,
      Token: MARCADOR_CODIGO,
    });

    const restante = ORCAMENTO_MS - (Date.now() - inicio);
    const resultado = await enviarPeloProvedor({
      para: d.para,
      // Se o admin puser {{ .Token }} no assunto, sai o marcador: assunto
      // aparece em notificação de celular e na lista da auditoria.
      assunto,
      html: corpos.enviar,
      idempotencia: eventoId ? `auth-hook:${eventoId}:${d.papel}` : undefined,
      // Nunca mais que o que sobrou: o piso de 500 ms só vale se algo antes
      // demorou fora do previsto, e aí um pouco além é melhor que nem tentar.
      tempoMs: Math.max(500, Math.min(3_000, restante)),
    });

    const registro: RegistroDeEnvio = {
      ...base,
      para: d.para,
      modelo: modelo.chave,
      assunto,
      situacao: resultado.ok ? "enviado" : "falhou",
      erro: resultado.ok ? null : resultado.erro,
      provedor: resultado.provedor,
      provedor_id: resultado.ok ? resultado.id : null,
      link_tipo: escolha.link,
      html: corpos.registrar,
    };
    return { resultado, registro };
  };

  const envios = await Promise.all(paraEnviar.map(enviarUm));
  await gravar([...barradosQueSeguem, ...envios.map((e) => e.registro)]);

  const falhas = envios.filter((e) => !e.resultado.ok);
  if (!falhas.length) return responder({});

  // Só o motivo e o tipo no log; quem recebeu está na auditoria.
  for (const f of falhas) {
    if (!f.resultado.ok) {
      console.error(`email-auth-hook: não saiu (${tipo}, ${f.resultado.motivo}):`, f.resultado.erro);
    }
  }
  const limite = falhas.some((f) => !f.resultado.ok && f.resultado.motivo === "cota");
  return limite ? erroParaOAuth(429, MSG_LIMITE) : erroParaOAuth(500, MSG_FALHA);
}
