// Edge Function: enviar-email
//
// Manda UM e-mail, para UMA pessoa, quando um admin clica. Não existe envio em
// massa aqui de propósito: a base tem 1.976 clientes reais, e um laço num botão
// é a diferença entre um erro que custa um pedido de desculpas e um que custa a
// reputação do domínio.
//
// O CORPO É O MODELO QUE O ADMIN EDITA em Configurações → E-mails
// (`calendario.email_modelos`). Se ele nunca foi salvo, o `html` está vazio e
// vale a cópia de fábrica (../_shared/modelos-de-fabrica.ts, gerada de
// supabase/emails/*.html), a mesma que a tela mostra. Até 14/09/2026 esta
// função recusava modelo vazio; com o gancho de envio do Auth lendo os mesmos
// modelos, "nunca salvo" passou a querer dizer "vale o de fábrica" nos dois.
//
// Toda tentativa vira linha em DOIS lugares, com o mesmo resultado:
//   . `guru_envio_email`, com `enviado_em` quando deu certo e `erro` quando não
//     deu. É por essa tabela que a lista de clientes pinta a bolinha de verde;
//   . `email_envios`, a auditoria da subaba Enviados (origem "aviaozinho", quem
//     clicou e o corpo como saiu, com o link trocado pelo marcador).
// O envio e o registro passam pelo módulo ../_shared/email.ts, que é o único
// lugar que conhece o provedor.
//
// O MODELO "automatico" (é o que o aviãozinho da lista de clientes manda) decide
// pelo estado da conta, porque quem clica não tem como saber se a pessoa já
// criou senha:
//   • sem conta ou conta sem senha ..... modelo "convite"
//   • conta com senha .................. modelo "ampliado"
// Os modelos pedidos pelo nome ("convite", "ampliado", "recuperar") continuam
// valendo, com as recusas de `montarLink`.
//
// O LINK DO BOTÃO ({{ .ConfirmationURL }}) é gerado aqui, por pessoa, no
// servidor. Até 14/09/2026 ele virava só o endereço do site, sem token: o
// e-mail dizia "Criar minha senha" e quem clicava caía no login sem ter senha
// nenhuma. A regra agora mora em `montarLink` e depende de quem recebe:
//   • sem conta ........................ convite (só o modelo "convite")
//   • conta sem senha definida ......... link de recuperação, que cria a senha
//   • conta com senha .................. tela de login (não há senha a criar);
//                                        o modelo "convite" é recusado
//   • modelo "recuperar" ............... sempre link de recuperação
//
// O ACESSO PELAS COMPRAS (decisão do dono, 14/09/2026): a conta criada pelo
// convite, e a conta que já existe quando o modo é "automatico", recebem os
// mesmos grupos que a liberação automática de uma compra daria. Quem grava é a
// RPC `guru_liberar_por_compras` (migração 20260914180000), que é idempotente e
// nunca reativa direito revogado. Se ela falhar, o e-mail sai mesmo assim e a
// resposta avisa (`acesso_liberado: false` com o motivo): a pessoa com conta e
// sem grupo ainda consegue entrar, e o admin corrige o grupo depois; o contrário
// (não mandar) deixaria a conta criada sem ninguém saber do link.
//
// A ORDEM: todas as checagens, depois o link (é ele que cria a credencial e, no
// convite, a conta), depois o acesso, por último o envio. O link é credencial
// de uso único: gerar um novo invalida o anterior da mesma pessoa, por isso ele
// só nasce quando nada mais pode recusar o pedido. O acesso vem antes do envio
// para a pessoa clicar e já encontrar as telas liberadas.
//
// NOVA TENTATIVA DEPOIS DE FALHA NO PROVEDOR: se o convite criou a conta e o
// Resend recusou o e-mail, a conta fica criada, sem senha (a marca
// `precisa_definir_senha` vai no convite). No clique seguinte ela já existe, o
// modo automático escolhe o convite de novo e `montarLink` gera o link de
// recuperação com ?tipo=convite, que é o que cria a senha. A liberação roda de
// novo e não duplica nada.
//
// O QUE TRAVA O ENVIO ANTES DE TUDO (pedido do dono em 15/09/2026: evitar ao
// máximo e-mail que volta). Nada abaixo gera link, cria conta nem gasta cota:
//   1. o endereço sem rede (`validarEndereco`: formato, acento, caractere
//      invisível, domínio reservado ou de teste, erro de digitação) ...... 400
//   2. o domínio no DNS (não existe, ou não recebe) ...................... 400
//   3. a lista de bloqueio (já voltou ou foi marcado como spam) ........... 409
//   4. a situação da pessoa, pela MESMA função da prévia da tela
//      (`guru_previa_acesso_interna`): não é compradora paga, compras
//      canceladas, membro de equipe, as compras não dão tela nenhuma, conta
//      com senha sem acesso novo, envio do aviãozinho nos últimos 10 min ... 409
//   5. a trava de 10 minutos por endereço (`email_travar_aviaozinho`), que
//      segura dois cliques ao mesmo tempo sem corrida ...................... 409
// Todo bloqueio vira linha "bloqueado" em `email_envios`, com o motivo, e volta
// com `bloqueado: true`, `codigo` e `erro` (a frase). NÃO vira linha em
// `guru_envio_email`: aquela tabela é das tentativas no provedor e pinta a
// bolinha da lista de clientes.
//
// Segredos:
//   RESEND_API_KEY   obrigatório — a chave do provedor
//   RESEND_FROM      obrigatório — remetente verificado, ex.: "Regra 3 <nao-responda@regra3.com.br>"
//   EMAIL_PROVEDOR   opcional — padrão "resend" (ver ../_shared/email.ts)
//   APP_URL          opcional — base dos links (default https://regramais.regra3.com.br)
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient, type SupabaseClient } from "jsr:@supabase/supabase-js@2";
import {
  carregarModelo,
  checarEnderecos,
  enviarPeloProvedor,
  escaparHtml,
  MARCADOR_LINK,
  MENSAGEM_DO_MOTIVO,
  montarCorpos,
  MOTIVOS_DO_AVIAOZINHO,
  motivosQueTravam,
  preencher,
  provedorConfigurado,
  registrarEnvio,
  validarEndereco,
  type MotivoDeBloqueio,
} from "../_shared/email.ts";

/**
 * Teto da consulta do domínio no DNS e da lista de bloqueio. Aqui não há os 5 s
 * do Auth: o admin está olhando, e um pouco mais de espera vale mais que deixar
 * passar um domínio que não recebe. Falha de consulta continua deixando passar.
 */
const TEMPO_DAS_CHECAGENS_MS = 3_000;

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status, headers: { ...cors, "Content-Type": "application/json" },
  });

const texto = (v: unknown): string | null => {
  const s = v == null ? "" : String(v).trim();
  return s ? s : null;
};
const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : {};

const CAL = "calendario";

// `preencher` (troca `{{ .Var }}`, com ou sem espaço nas chaves) mora agora em
// ../_shared/email.ts, junto do gancho do Auth, para os dois caminhos
// preencherem o modelo do mesmo jeito.

interface Conta {
  userId: string | null;
  /** Conta com a marca `precisa_definir_senha = true`: existe, mas nunca teve senha. */
  semSenha: boolean;
}

type LeituraDaConta =
  | { ok: true; conta: Conta }
  | { ok: false; status: number; erro: string };

/**
 * Quem é a pessoa no Auth, sem gerar nada.
 *
 * Fica separado de `montarLink` porque o modo automático precisa desta resposta
 * ANTES de escolher o modelo, e o modelo precisa ser conferido antes de gerar a
 * credencial.
 *
 * `precisa_definir_senha` é a marca gravada por quem cria conta sem senha
 * (`criar-usuario`, `guru-processador` e o convite daqui) e apagada pela tela
 * /redefinir-senha quando a senha é salva. Contas criadas com senha
 * (`criar-membro`) e as antigas não têm a marca e contam como "já tem senha".
 * A prévia da tela (`guru_previa_acesso`) usa exatamente a mesma regra.
 */
async function lerConta(admin: SupabaseClient, email: string): Promise<LeituraDaConta> {
  // A identidade vem de auth.users (nunca de profiles, que o próprio cliente
  // edita). Mesma função que o guru-processador usa.
  const { data: userId, error: errId } = await admin.schema(CAL)
    .rpc("guru_user_por_email", { p_email: email });
  if (errId) {
    return { ok: false, status: 500, erro: `Não foi possível procurar a conta: ${errId.message}` };
  }
  if (!userId) return { ok: true, conta: { userId: null, semSenha: false } };

  const { data: conta, error: errConta } = await admin.auth.admin.getUserById(String(userId));
  if (errConta || !conta?.user) {
    return { ok: false, status: 500, erro: `Não foi possível ler a conta: ${errConta?.message ?? "sem detalhe"}` };
  }
  return {
    ok: true,
    conta: { userId: String(userId), semSenha: conta.user.user_metadata?.precisa_definir_senha === true },
  };
}

/**
 * O modelo que sai de verdade.
 *
 * "automatico" escolhe pelo estado da conta: quem ainda não tem senha precisa do
 * convite (criar a senha), quem tem senha precisa do aviso de acesso ampliado
 * (o botão leva ao login). Qualquer outro nome passa como veio.
 */
const modeloEfetivo = (pedido: string, conta: Conta): string =>
  pedido !== "automatico" ? pedido : (!conta.userId || conta.semSenha ? "convite" : "ampliado");

type Link =
  | {
    ok: true;
    url: string;
    como: "convite" | "recuperacao" | "login";
    /** Id da conta criada agora pelo convite; nulo quando a conta já existia. */
    contaCriada: string | null;
  }
  | { ok: false; status: number; erro: string; recado?: string };

/**
 * Decide para onde o botão do e-mail leva e gera o link de verdade.
 *
 * NUNCA devolve o endereço puro do site para um modelo que manda criar senha:
 * sem token, o clique cai no login e a pessoa não tem como entrar.
 */
async function montarLink(
  admin: SupabaseClient, chave: string, conta: Conta, email: string, nome: string, appUrl: string,
): Promise<Link> {
  const { userId, semSenha } = conta;

  // `tipo=convite` vai na query, e não só no hash, porque a query sobrevive ao
  // redirecionamento de erro do Supabase (link vencido ou já usado). Com ela a
  // tela dá o recado de convite em vez do de recuperação.
  const telaDeSenha = `${appUrl}/redefinir-senha`;
  const telaDeCriarSenha = `${telaDeSenha}?tipo=convite`;
  // Quem já tem senha não precisa de credencial nenhuma no e-mail: o botão
  // leva à tela de login, e é por lá que a pessoa entra.
  const telaDeLogin = `${appUrl}/login`;

  const gerar = async (
    tipo: "invite" | "recovery", redirectTo: string, como: "convite" | "recuperacao",
  ): Promise<Link> => {
    const { data, error } = tipo === "invite"
      ? await admin.auth.admin.generateLink({
        type: "invite",
        email,
        // `app: 'calendario'` é obrigatório: sem ele o gatilho do outro app que
        // divide esta autenticação derruba a criação. A marca prende a conta
        // na tela de senha até a pessoa escolher uma.
        options: { redirectTo, data: { nome: nome || email, app: "calendario", precisa_definir_senha: true } },
      })
      : await admin.auth.admin.generateLink({ type: "recovery", email, options: { redirectTo } });
    const url = data?.properties?.action_link;
    if (error || !url) {
      const m = (error?.message ?? "").toLowerCase();
      const codigo = String((error as { code?: unknown } | null)?.code ?? "");
      // A conta apareceu entre a leitura e o convite (o processador de vendas
      // criou, ou outro admin clicou ao mesmo tempo). Não é defeito: o próximo
      // clique lê a conta de novo e escolhe o e-mail certo para ela. O código
      // `email_exists` vem primeiro porque o texto do Auth pode mudar; o texto
      // fica de reserva para versões que não mandam código.
      if (
        tipo === "invite"
        && (codigo === "email_exists"
          || (m.includes("already") && (m.includes("regist") || m.includes("exist"))))
      ) {
        return {
          ok: false, status: 409, erro: "A conta desta pessoa acabou de ser criada",
          recado: "Clique de novo: o envio confere a conta outra vez e manda o e-mail certo para ela.",
        };
      }
      return { ok: false, status: 502, erro: `Não foi possível gerar o link: ${error?.message ?? "sem link na resposta"}` };
    }
    // O id só interessa quando o convite CRIOU a conta: é com ele que o acesso
    // pelas compras é gravado logo em seguida.
    let contaCriada = tipo === "invite" ? texto(data?.user?.id) : null;
    if (tipo === "invite" && !contaCriada) {
      // A resposta do Auth traz o usuário criado. Se um dia não trouxer, o id
      // sai do banco: sem ele a conta nasceria sem o acesso das compras.
      const { data: id } = await admin.schema(CAL).rpc("guru_user_por_email", { p_email: email });
      contaCriada = texto(id);
    }
    return { ok: true, url, como, contaCriada };
  };

  if (chave === "recuperar") {
    if (!userId) {
      return {
        ok: false, status: 400, erro: "Este e-mail não tem conta no sistema",
        recado: "Não há senha para recuperar. Crie a conta em Configurações, Usuários.",
      };
    }
    return gerar("recovery", semSenha ? telaDeCriarSenha : telaDeSenha, "recuperacao");
  }

  if (!userId) {
    // Só o convite cria conta, porque é o único modelo escrito para quem nunca
    // teve acesso. "Acesso ampliado" para quem não tem conta não faz sentido e
    // é recusado com o motivo (o modo automático nunca chega aqui com ele).
    if (chave === "convite") return gerar("invite", telaDeCriarSenha, "convite");
    return {
      ok: false, status: 400, erro: "Este e-mail ainda não tem conta no sistema",
      recado: "Use o envio automático da lista de clientes: ele manda o link para criar a conta.",
    };
  }

  // Conta que existe mas nunca teve senha (convidada ou criada pelo Guru ou
  // pela Kirvano). O convite do Supabase recusa e-mail já cadastrado, então o
  // link que cria a senha é o de recuperação. A tela reconhece o primeiro
  // acesso pela marca e mostra "Criar minha senha".
  if (semSenha) {
    // O "ampliado" tem arquivo próprio desde 14/09/2026, com o botão "Entrar no
    // sistema": atrás dele um link de criar senha seria outra mentira, só que
    // do lado contrário. Recusa e aponta o caminho certo.
    if (chave === "ampliado") {
      return {
        ok: false, status: 400, erro: "Esta pessoa ainda não criou a senha",
        recado: "O aviso de acesso ampliado é para quem já entra no sistema. Use o envio automático, que manda o link para criar a senha.",
      };
    }
    return gerar("recovery", telaDeCriarSenha, "convite");
  }

  // O convite é todo escrito em volta de "crie a sua senha". Para quem já tem
  // senha ele mente: o botão levaria ao login e a pessoa ficaria procurando uma
  // senha nova para criar. Recusa e aponta o modelo certo.
  if (chave === "convite") {
    return {
      ok: false, status: 400, erro: "Esta pessoa já tem senha",
      recado: "O convite é para quem ainda não criou a senha. Se ela esqueceu a senha, use o modelo de recuperação.",
    };
  }

  return { ok: true, url: telaDeLogin, como: "login", contaCriada: null };
}

interface Acesso {
  acesso_liberado: boolean;
  /** Frase pronta para a tela, quando o acesso não foi liberado. */
  motivo?: string;
  grupos?: string[];
  produtos_sem_grupo?: string[];
}

/**
 * Grava o acesso que as compras pagas desta pessoa dão (ver o comentário do
 * topo). NUNCA lança: falhar aqui não pode impedir o e-mail, só avisar.
 *
 * O log leva só a mensagem do banco. As mensagens da RPC não citam e-mail nem
 * id, e a linha de `guru_envio_email` já diz para quem foi.
 */
async function liberarAcesso(admin: SupabaseClient, userId: string, email: string): Promise<Acesso> {
  try {
    const { data, error } = await admin.schema(CAL)
      .rpc("guru_liberar_por_compras", { p_user_id: userId, p_email: email });
    if (error) {
      console.error("enviar-email: acesso pelas compras não liberado:", error.message);
      return {
        acesso_liberado: false,
        motivo: "Não foi possível liberar o acesso pelas compras. Confira os grupos da pessoa em Configurações, Usuários.",
      };
    }
    const r = obj(data);
    const nomes = (v: unknown): string[] =>
      Array.isArray(v) ? v.map((g) => texto(obj(g).nome) ?? texto(g) ?? "").filter(Boolean) : [];
    const grupos = nomes(r.grupos);
    const produtosSemGrupo = nomes(r.produtos_sem_grupo);
    if (r.liberado === true) return { acesso_liberado: true, grupos, produtos_sem_grupo: produtosSemGrupo };
    return {
      acesso_liberado: false,
      grupos,
      produtos_sem_grupo: produtosSemGrupo,
      // "sem_grupo" diz só que as COMPRAS não deram grupo. A conta que já existia
      // pode ter grupo posto à mão, então a frase não afirma que ela ficou sem
      // tela nenhuma (a prévia faz a mesma distinção). Desde a decisão do dono
      // de 16/09/2026 quem dá o grupo é a oferta, até o vencimento dela: a frase
      // fala em oferta e diz onde se confere, já que a aba Plataformas saiu.
      motivo: r.motivo === "e_membro_de_equipe"
        ? "Ela é membro da equipe de outro buffet: o acesso vem do dono da equipe e as compras dela não liberam grupo."
        : "Nenhuma oferta que ela comprou dá grupo de acesso dentro do prazo: as compras não liberaram acesso a nenhuma tela. Confira o grupo e o vencimento das ofertas em Configurações, Grupos de acesso, Ofertas.",
    };
  } catch (e) {
    console.error("enviar-email: acesso pelas compras não liberado:", String((e as Error)?.message ?? e));
    return {
      acesso_liberado: false,
      motivo: "Não foi possível liberar o acesso pelas compras. Confira os grupos da pessoa em Configurações, Usuários.",
    };
  }
}

type LeituraDaPrevia =
  | { ok: true; motivos: string[]; modelo: string | null }
  | { ok: false; erro: string };

/**
 * A situação da pessoa pela MESMA função que a prévia da tela mostra
 * (`guru_previa_acesso_interna`, migração 20260915100000): o que a janela diz
 * que trava é exatamente o que trava aqui. A versão da tela
 * (`guru_previa_acesso`) exige admin por `auth.uid()`, que a service_role não
 * tem; a interna só roda com a service_role.
 */
async function lerPrevia(admin: SupabaseClient, email: string): Promise<LeituraDaPrevia> {
  try {
    const { data, error } = await admin.schema(CAL).rpc("guru_previa_acesso_interna", { p_email: email });
    if (error) return { ok: false, erro: error.message };
    const r = obj(data);
    const motivos = Array.isArray(r.motivos_bloqueio) ? r.motivos_bloqueio.map(String) : [];
    return { ok: true, motivos, modelo: texto(r.modelo) };
  } catch (e) {
    return { ok: false, erro: String((e as Error)?.message ?? e) };
  }
}

type Trava = { ok: true } | { ok: false; ocupada: boolean; erro?: string };

/**
 * A trava de 10 minutos por endereço. É um INSERT atômico no banco: dois
 * cliques ao mesmo tempo não passam os dois, coisa que conferir por SELECT e
 * depois enviar não garante.
 */
async function travar(admin: SupabaseClient, email: string, quem: string): Promise<Trava> {
  try {
    const { data, error } = await admin.schema(CAL)
      .rpc("email_travar_aviaozinho", { p_email: email, p_disparado_por: quem });
    if (error) return { ok: false, ocupada: false, erro: error.message };
    return obj(data).travado === true ? { ok: true } : { ok: false, ocupada: true };
  } catch (e) {
    return { ok: false, ocupada: false, erro: String((e as Error)?.message ?? e) };
  }
}

/**
 * Solta a trava quando nada saiu (link não gerado, provedor recusou), para o
 * admin poder tentar de novo na hora. Nunca lança. Quando o provedor NÃO
 * RESPONDEU a tempo a trava fica: o e-mail pode ter saído.
 */
async function destravar(admin: SupabaseClient, email: string): Promise<void> {
  try {
    const { error } = await admin.schema(CAL).rpc("email_destravar_aviaozinho", { p_email: email });
    if (error) console.error("enviar-email: trava não solta:", error.message);
  } catch (e) {
    console.error("enviar-email: trava não solta:", String((e as Error)?.message ?? e));
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ erro: "Método não suportado" }, 405);

  const admin = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );

  // Só admin logado. Sem porta de segredo compartilhado: isto manda e-mail para
  // cliente real, e a única origem legítima é alguém clicando na tela.
  const bearer = (req.headers.get("Authorization") ?? "").replace("Bearer ", "");
  const { data: quem } = await admin.auth.getUser(bearer);
  if (!quem?.user) return json({ erro: "Não autorizado" }, 401);
  const { data: papeis } = await admin.schema(CAL).from("user_roles")
    .select("role").eq("user_id", quem.user.id).eq("role", "admin");
  if (!papeis?.length) return json({ erro: "Não autorizado" }, 401);
  const quemClicou = quem.user.id;

  try {
    const corpo = obj(await req.json().catch(() => ({})));
    const para = texto(corpo.email)?.toLowerCase();
    const nome = texto(corpo.nome) ?? "";
    const pedido = texto(corpo.modelo) ?? "ampliado";
    const automatico = pedido === "automatico";
    if (!para) return json({ erro: MENSAGEM_DO_MOTIVO.vazio, bloqueado: true, codigo: "vazio" }, 400);

    // Bloqueio: linha "bloqueado" na auditoria (com quem clicou) e a resposta
    // com o motivo. Nada foi gerado nem enviado até aqui.
    const bloquear = async (
      status: number,
      b: { codigo: MotivoDeBloqueio; mensagem: string; sugestao?: string; modelo?: string | null; outros?: MotivoDeBloqueio[] },
    ) => {
      console.error(`enviar-email: bloqueado (${b.codigo})`);
      await registrarEnvio(admin, {
        para,
        para_nome: nome || null,
        modelo: b.modelo ?? null,
        origem: "aviaozinho",
        disparado_por: quemClicou,
        situacao: "bloqueado",
        erro: b.mensagem,
        motivo_codigo: b.codigo,
        link_tipo: "nenhum",
      });
      return json({
        ok: false,
        bloqueado: true,
        codigo: b.codigo,
        erro: b.mensagem,
        ...(b.sugestao ? { sugestao: b.sugestao } : {}),
        motivos: [b.codigo, ...(b.outros ?? [])].map((c) => ({ codigo: c, mensagem: MENSAGEM_DO_MOTIVO[c] })),
      }, status);
    };

    // 0. As travas contra devolução (ver o topo), antes de ler a conta: o
    //    endereço sem rede primeiro, depois DNS, lista e prévia juntos.
    const endereco = validarEndereco(para);
    if (!endereco.ok) {
      return await bloquear(400, { codigo: endereco.motivo, mensagem: endereco.mensagem, sugestao: endereco.sugestao });
    }
    const [checagens, previa] = await Promise.all([
      checarEnderecos(admin, [para], { tempoMs: TEMPO_DAS_CHECAGENS_MS }),
      lerPrevia(admin, para),
    ]);
    const doEndereco = checagens.get(para);
    if (doEndereco && !doEndereco.ok) {
      return await bloquear(doEndereco.codigo === "endereco_bloqueado" ? 409 : 400, {
        codigo: doEndereco.codigo, mensagem: doEndereco.mensagem, sugestao: doEndereco.sugestao,
      });
    }
    if (!previa.ok) {
      // Sem a prévia não há como saber se a pessoa pode receber. O admin está
      // olhando: melhor o motivo agora que um e-mail que não devia sair.
      console.error("enviar-email: prévia não lida:", previa.erro);
      return json({ erro: "Não foi possível conferir a situação desta pessoa agora. Tente de novo em instantes." }, 500);
    }
    // Motivo que este código ainda não conhece (a migração ganhou um novo e a
    // função não foi publicada de novo) TRAVA: `motivosQueTravam` descarta o
    // desconhecido, e o servidor é a trava de verdade. A tela faz o mesmo.
    const desconhecidos = previa.motivos.filter((m) => !(MOTIVOS_DO_AVIAOZINHO as readonly string[]).includes(m));
    if (desconhecidos.length) {
      console.error(`enviar-email: bloqueado por motivo desconhecido (${desconhecidos.join(", ").slice(0, 100)})`);
      const mensagem = "A conferência desta pessoa trouxe um motivo de bloqueio que esta versão do envio não conhece. Nada foi enviado.";
      await registrarEnvio(admin, {
        para, para_nome: nome || null, modelo: previa.modelo, origem: "aviaozinho",
        disparado_por: quemClicou, situacao: "bloqueado", erro: mensagem, link_tipo: "nenhum",
      });
      return json({ ok: false, bloqueado: true, erro: mensagem, motivos: [] }, 409);
    }
    const travam = motivosQueTravam(pedido, previa.motivos);
    if (travam.length) {
      const [primeiro, ...outros] = travam;
      return await bloquear(409, { codigo: primeiro, mensagem: MENSAGEM_DO_MOTIVO[primeiro], modelo: previa.modelo, outros });
    }

    // 1. Quem é a pessoa. Só leitura: nada é gerado ainda.
    const leitura = await lerConta(admin, para);
    if (!leitura.ok) {
      console.error("enviar-email: conta não lida:", leitura.erro);
      return json({ erro: leitura.erro }, leitura.status);
    }
    const conta = leitura.conta;
    const chave = modeloEfetivo(pedido, conta);

    // 2. O modelo. Vazio = nunca salvo na tela: vale a cópia de fábrica. Aqui o
    //    erro do banco e o modelo inexistente voltam para o admin (`seFalhar:
    //    "erro"`): ele está olhando, e o motivo certo vale mais que o e-mail sair.
    const carregado = await carregarModelo(admin, chave, { seFalhar: "erro" });
    if (!carregado.ok) {
      console.error("enviar-email: modelo indisponível:", carregado.erro);
      return json({ erro: carregado.erro }, carregado.status);
    }
    const modelo = carregado.modelo;

    // 3. O provedor. Conferido antes do link: sem segredo, nada de criar conta
    //    nem credencial que não vai sair.
    const configuracao = provedorConfigurado();
    if (!configuracao.ok) {
      return json({ erro: configuracao.erro, recado: configuracao.recado }, 503);
    }

    // 3b. A trava de 10 minutos, a última recusa possível: depois dela vem o
    //     link, que é credencial e, no convite, cria a conta.
    const trava = await travar(admin, para, quemClicou);
    if (!trava.ok) {
      if (trava.ocupada) return await bloquear(409, { codigo: "envio_recente", mensagem: MENSAGEM_DO_MOTIVO.envio_recente, modelo: chave });
      console.error("enviar-email: trava não conferida:", trava.erro);
      return json({ erro: "Não foi possível conferir o último envio para esta pessoa. Tente de novo em instantes." }, 500);
    }

    // 4. O link do botão, gerado para esta pessoa (ver `montarLink`). A partir
    //    daqui existe credencial, e no convite existe conta.
    const appUrl = (Deno.env.get("APP_URL") ?? "https://regramais.regra3.com.br").replace(/\/+$/, "");
    const link = await montarLink(admin, chave, conta, para, nome, appUrl);
    if (!link.ok) {
      console.error("enviar-email: sem link:", link.erro);
      await destravar(admin, para);
      return json({ erro: link.erro, recado: link.recado }, link.status);
    }

    // 5. O acesso pelas compras: na conta que o convite acabou de criar (com
    //    qualquer modelo) e, no modo automático, também na conta que já existia.
    //    Modelo pedido pelo nome para conta existente não mexe em acesso: quem
    //    pede "recuperar" quer só a senha de volta.
    const idParaLiberar = link.contaCriada ?? (automatico ? conta.userId : null);
    const acesso: Acesso | null = idParaLiberar
      ? await liberarAcesso(admin, idParaLiberar, para)
      // Convite gerado sem conta identificável: o e-mail segue, mas quem enviou
      // precisa saber que o acesso não entrou.
      : link.como === "convite" && !conta.userId
        ? { acesso_liberado: false, motivo: "Não foi possível identificar a conta criada para liberar o acesso pelas compras." }
        : null;

    // Dois corpos do mesmo modelo: o que sai, com o link, e o que fica na
    // auditoria, com o marcador no lugar do link. O link de login do "ampliado"
    // não é credencial e fica visível. O nome é escapado: vem da tela ou do
    // cadastro e vai dentro do HTML.
    const valores = {
      ConfirmationURL: link.url,
      SiteURL: appUrl,
      Nome: escaparHtml(nome || para),
      Email: escaparHtml(para),
    };
    const corpos = montarCorpos(
      modelo.html, valores, link.como === "login" ? {} : { ConfirmationURL: MARCADOR_LINK },
    );
    // Assunto é texto puro e nunca leva o link.
    const assunto = preencher(modelo.assunto, {
      SiteURL: appUrl, Nome: nome || para, Email: para, ConfirmationURL: MARCADOR_LINK,
    });

    // 6. Manda, pelo único ponto que conhece o provedor.
    const envio = await enviarPeloProvedor({ para, assunto, html: corpos.enviar, tempoMs: 20_000 });
    const idDoProvedor = envio.ok ? envio.id : null;
    const erroDoEnvio = envio.ok ? null : envio.erro;
    if (!envio.ok && envio.motivo !== "tempo") await destravar(admin, para);

    // 7. Registra a tentativa — deu certo ou não. A lista de clientes lê daqui.
    //    Nunca falha o pedido por causa do registro: o e-mail já saiu.
    //    `user_id` fica de fora de propósito: o índice único
    //    `uniq_guru_convite_por_usuario` (um convite por conta) recusaria a
    //    segunda tentativa de convite e o registro se perderia.
    const { error: errReg } = await admin.schema(CAL).from("guru_envio_email").insert({
      email: para,
      tipo: chave,
      provedor_id: idDoProvedor,
      enviado_em: erroDoEnvio ? null : new Date().toISOString(),
      erro: erroDoEnvio,
    });
    if (errReg) console.error("enviar-email: não registrou o envio:", errReg.message);

    //    E a auditoria da subaba Enviados. Aqui o `user_id` entra: a tabela não
    //    tem índice único por conta. Quem clicou vem do token já conferido.
    await registrarEnvio(admin, {
      para,
      para_nome: nome || null,
      user_id: link.contaCriada ?? conta.userId,
      modelo: chave,
      assunto,
      origem: "aviaozinho",
      disparado_por: quem.user.id,
      situacao: envio.ok ? "enviado" : "falhou",
      erro: erroDoEnvio,
      provedor: envio.provedor,
      provedor_id: idDoProvedor,
      link_tipo: link.como,
      html: corpos.registrar,
    });

    if (erroDoEnvio) {
      return json({
        ok: false,
        erro: erroDoEnvio,
        // A conta criada não se desfaz. O recado evita que o admin ache que
        // nada aconteceu: o próximo clique vai pelo link de criar a senha.
        recado: link.contaCriada
          ? "A conta foi criada, mas o e-mail não saiu. Tente de novo: o próximo envio vai com o link para criar a senha."
          : undefined,
        conta_criada: !!link.contaCriada,
        ...(acesso ?? {}),
      }, 502);
    }
    // `link` diz o que o botão faz (convite, recuperacao ou login). Nunca volta
    // o link em si: é credencial e não tem por que passar pelo navegador do admin.
    return json({
      ok: true,
      para,
      chave,
      modelo: modelo.nome,
      provedor_id: idDoProvedor,
      link: link.como,
      conta_criada: !!link.contaCriada,
      ...(acesso ?? {}),
    });
  } catch (e) {
    console.error("enviar-email:", String((e as Error)?.message ?? e));
    return json({ erro: String((e as Error)?.message ?? e) }, 500);
  }
});
