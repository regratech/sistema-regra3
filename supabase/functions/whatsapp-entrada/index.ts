// Edge Function: whatsapp-entrada
//
// A porta de entrada da central de conversas (marco 1, o espelho). A Evolution
// API chama aqui a cada mensagem, confirmação de entrega, edição, apagada e
// mudança de conexão do WhatsApp de cada buffet. O que chega vira conversa e
// mensagem no Regra+ e a tela mostra ao vivo pelo Realtime.
//
// DOIS MODOS, decididos pelo cabeçalho:
//   webhook  a Evolution, com x-r3-segredo. A instância vem no corpo e o
//            segredo é conferido contra o hash guardado para ELA
//            (whatsapp_numero_segredo): o buffet é decidido pela instância,
//            nunca pelo telefone de quem escreve. Segredo errado é 401, o
//            ÚNICO 4xx daqui (a Evolution não repete 401 e não deve). O
//            segredo anterior vale por 30 minutos depois de cada "Conectar"
//            (ver a migração 20260930200000): o evento emitido antes da troca
//            ainda chega com ele.
//   fila     o pg_cron (supabase/agendador/whatsapp.sql), com x-fila-secret
//            igual a WHATSAPP_FILA_SECRET: processa o que ficou pendente.
//
// POR QUE FILA (o mesmo racional do guru-webhook): a resposta à Evolution é só
// "gravei". O evento vai cru para `whatsapp_entrada` com `on conflict do
// nothing` (a Evolution repete o mesmo evento até 10 vezes) e a resposta 200
// sai na hora. O processamento roda depois, com EdgeRuntime.waitUntil; se
// falhar, a linha fica na fila com o erro e o agendador tenta de novo (até 8
// vezes, cada vez esperando mais). Um erro nosso custa um reprocessamento,
// nunca uma mensagem perdida. Quem pega uma linha fica com ela até o fim da
// execução (proxima_em): o webhook e o agendador nunca rodam a mesma linha
// juntos. A sincronização grande (MESSAGES_SET, CHATS_SET) entra em pedaços de
// 50 itens, cada um numa linha: um pedaço cabe no tempo de uma execução.
//
// O QUE NÃO VAI PARA A FILA: o apikey que a Evolution manda no corpo (é o token
// da instância, que pode tudo nela), o QR code (quem lê o QR conecta um
// aparelho), o arquivo em base64 (a mídia é baixada à parte), os outros
// campos binários (miniatura, chaves do arquivo) e o conteúdo das mensagens
// antigas: da sincronização fica só quem é o contato (ver O HISTÓRICO, abaixo).
// Também não entra o protocolMessage interno do WhatsApp que a Evolution manda
// como MESSAGES_EDITED (as chaves de sincronização do aparelho, o aviso de
// histórico): o evento só com isso recebe 200 e não é gravado (semRuido).
// Três binários ficam, em base64: o messageSecret da mensagem nova e o
// encPayload e o encIv da edição cifrada (podarBinarios). Sem eles a edição
// nova do WhatsApp não se lê.
//
// O HISTÓRICO (decisão do dono, 05/10/2026): ao conectar (QR, troca de número,
// reconexão que sincroniza), o Regra+ NÃO traz as mensagens antigas do
// celular. O MESSAGES_SET e o CHATS_SET só anotam quem já era contato do
// buffet: a conversa nasce vazia (sem mensagem, por isso fica fora da lista
// da tela) com existia_antes, o telefone, o lid e o nome quando vierem; a que
// já existe ganha a marca. É com ela que o robô não vai responder sozinho o
// cliente que já conversava com o buffet. Na fila, cada item vai reduzido à
// key (id, remoteJid, remoteJidAlt, fromMe), ao pushName e à hora; a conversa
// do CHATS_SET, ao jid e ao nome (historicoReduzido). A mensagem nova de
// verdade continua entrando, inclusive a que chega atrasada depois de uma
// queda: ela vem como MESSAGES_UPSERT, que não é histórico.
//
// TROCA DE NÚMERO (decisão do dono, 01/10/2026): o buffet conecta e troca de
// número quantas vezes quiser. A conversa é do número do buffet em que ela
// aconteceu (telefone_do_buffet, tirado do `sender` de cada evento): as
// conversas de cada número ficam separadas e as do número anterior continuam
// guardadas. O CONNECTION_UPDATE de outro número só troca o número gravado e
// registra a troca (troca_de_numero, só os 4 últimos dígitos). A troca que não
// passou pelo botão "Trocar de número" também zera o checklist (o dono quer o
// checklist a cada número novo): o número segue conectado e quem administra
// confirma o checklist dele na tela. O mesmo número conectado depois do botão
// (a pessoa desistiu da troca) fecha a janela do botão (troca_desfeita).
//
// A EDIÇÃO CIFRADA (secretEncryptedMessage): o texto novo sai com o
// messageSecret da mensagem original, guardado em whatsapp_mensagem_segredo
// quando ela chegou (ver _shared/segredo-da-mensagem.ts). Não deu (sem o
// segredo, sem o @lid do contato), a mensagem fica marcada como editada sem o
// texto novo (editada_sem_texto) e a tela manda ver no celular.
//
// A FOTO DO CONTATO: depois de gravar a mensagem nova do cliente, quando a
// conversa não tem foto válida e ninguém buscou nas últimas 24 horas. Roda
// depois da marca de processado: nunca atrasa nem derruba a mensagem.
//
// NADA DE console.log COM O CORPO: tem telefone e texto de cliente. Os logs
// levam só a mensagem do erro.
//
// Segredos (Supabase, Edge Functions, Secrets):
//   WHATSAPP_FILA_SECRET  obrigatório para o agendador
//   EVOLUTION_API_URL     obrigatório para baixar os arquivos e buscar a foto
//   EVOLUTION_API_KEY     do contato
//   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY  (a plataforma põe sozinha)
//
// Publicada com verify_jwt = false (ver supabase/config.toml): a Evolution e o
// agendador chamam sem JWT.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient, type SupabaseClient } from "jsr:@supabase/supabase-js@2";
import { clienteEvolution, mensagemEvolution, type Evo } from "../_shared/evolution.ts";
import { buscarFotoDaConversa, precisaBuscarFoto } from "../_shared/foto-do-contato.ts";
import { segredoConfere, sha256Hex } from "../_shared/segredo.ts";
import { decifrarEdicao } from "../_shared/segredo-da-mensagem.ts";
import {
  base64ParaBytes,
  caminhoDaMidia,
  chatDoHistorico,
  classificarAutor,
  compararNumero,
  contatoDoJid,
  extrairApagada,
  extrairAtualizacao,
  extrairConexao,
  extrairEdicao,
  extrairMensagem,
  finalDoTelefone,
  formasDoCelular,
  formasDoNumero,
  historicoReduzido,
  itemDoHistorico,
  itensDoEvento,
  lerJid,
  mesmoNumero,
  mimeBase,
  MOTIVO_RECONECTANDO,
  MOTIVO_TROCA_DE_NUMERO,
  nomeDoContato,
  nomeDoEvento,
  numeroDoTimestamp,
  podarBinarios,
  semRuido,
  statusAvanca,
  statusDaMidia,
  telefoneDoBuffet,
  telefoneDoJid,
  TETO_DA_MIDIA,
  type MensagemLida,
  type StatusDaMidia,
} from "../_shared/whatsapp-mensagem.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-r3-segredo, x-fila-secret",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status, headers: { ...cors, "Content-Type": "application/json" },
  });

/** Até 8 tentativas por evento; depois ele fica na fila com o erro, para olhar. */
const MAX_TENTATIVAS = 8;
/** Quantos eventos o agendador processa por chamada. */
const POR_RODADA = 50;
/** O agendador só pega evento com mais de 1 minuto: o mais novo ainda está
 *  sendo processado pela chamada da própria Evolution (waitUntil). */
const IDADE_MINIMA_NA_FILA_MS = 60_000;
/** O tempo de parede de uma Edge Function acaba em 150 s no plano grátis.
 *  Passado o orçamento, o evento fica para a próxima rodada (tudo aqui pode
 *  ser repetido sem duplicar). */
const ORCAMENTO_MS = 120_000;
/** Depois disto o agendador (e o webhook, com vários pedaços) não começa evento novo. */
const PARAR_DE_PEGAR_MS = 90_000;
/** A sincronização entra na fila em pedaços deste tamanho. Cada contato novo
 *  custa de 2 a 5 idas ao banco (achar, casar com o cliente, criar): 2.000
 *  itens numa linha só não cabiam nos 120 s (cada tentativa recomeçava do
 *  primeiro item). */
const POR_PEDACO = 50;
/**
 * Até quando a linha fica com quem a pegou, pela tentativa que começa (1 a 8).
 * A primeira passa do tempo de parede da função (150 s): enquanto uma ponta
 * processa, a outra não pega a mesma linha. Se falhar (ou a função morrer no
 * meio), a próxima tentativa espera cada vez mais: uma queda do banco de meia
 * hora não gasta as 8 tentativas.
 */
const VEZ_DA_TENTATIVA_MS = [150_000, 150_000, 300_000, 600_000, 1_200_000, 2_400_000, 3_600_000, 3_600_000];
/** Reação, edição, apagada e tique que chegam antes da mensagem alvo voltam
 *  para a fila nas duas primeiras tentativas; depois, o alvo é de antes do espelho. */
const REPETIR_SEM_ALVO = 2;
/** O download de um arquivo só começa com este tempo sobrando no orçamento
 *  (o getBase64 espera até 60 s, mais o upload); senão fica para a próxima rodada. */
const RESERVA_PARA_BAIXAR_MS = 70_000;

/** A foto do contato roda depois do evento só com este tempo sobrando (a
 *  busca espera até 10 s). */
const RESERVA_PARA_A_FOTO_MS = 15_000;
/** Fotos buscadas por evento, no máximo (a sincronização não busca nenhuma). */
const FOTOS_POR_EVENTO = 3;

const COLUNAS_DO_NUMERO = "id, empresa_id, instance_name, status, status_em, status_motivo, telefone, checklist_aceito_em";
const COLUNAS_DA_FILA = "id, numero_id, instance_name, evento, corpo, recebido_em, tentativas";
const COLUNAS_DA_CONVERSA =
  "id, jid, telefone, lid, telefone_do_buffet, nome_contato, existia_antes, criado_em, foto_url, foto_expira_em, foto_buscada_em";

type Obj = Record<string, unknown>;

const obj = (v: unknown): Obj =>
  v && typeof v === "object" && !Array.isArray(v) ? v as Obj : {};

const textoDe = (v: unknown): string | null => {
  const s = typeof v === "string" ? v.trim() : "";
  return s ? s : null;
};

/** Só a mensagem do erro, curta: nunca o corpo, nunca um segredo. */
function paraOLog(e: unknown): string {
  const m = e instanceof Error ? e.message : obj(e).message ?? String(e);
  return String(m).slice(0, 300);
}

interface Numero {
  id: string;
  empresa_id: string;
  instance_name: string;
  status: string;
  status_em: string | null;
  status_motivo: string | null;
  telefone: string | null;
  /** A troca de número sem o botão zera (ver trocaPeloBotao). */
  checklist_aceito_em: string | null;
}

interface LinhaDaFila {
  id: number;
  numero_id: string | null;
  instance_name: string;
  evento: string;
  corpo: Obj;
  recebido_em: string;
  tentativas: number;
}

interface Conversa {
  id: string;
  jid: string | null;
  telefone: string | null;
  lid: string | null;
  telefone_do_buffet: string;
  nome_contato: string | null;
  existia_antes: boolean;
  criado_em: string;
  foto_url: string | null;
  foto_expira_em: string | null;
  foto_buscada_em: string | null;
}

interface Contexto {
  svc: SupabaseClient;
  evo: Evo | null;
  numero: Numero;
  linha: LinhaDaFila;
  /** O número do buffet em que o evento aconteceu (o sender dele): é o das
   *  conversas que o evento acha e cria. */
  telefoneDoBuffet: string;
  /** Hora (Date.now) em que o processamento tem de parar. */
  limite: number;
  /** As conversas já achadas nesta rodada, pelo telefone ("t:") e pelo lid ("l:"). */
  conversas: Map<string, Conversa>;
  /** Para registrar a conversa duplicada uma vez só por rodada. */
  duplicadas: Set<string>;
  /** As chaves ("t:", "l:") procuradas nesta rodada sem achar conversa, quando
   *  não se podia criar (o contato só pelo lid do histórico): a sincronização
   *  vem conversa por conversa e o mesmo lid se repete no pedaço inteiro. */
  semConversa: Set<string>;
  /** As conversas do cliente que precisam da foto, buscadas depois da marca
   *  de processado. */
  fotos: Map<string, Conversa>;
}

/** A mensagem que uma reação, edição ou apagada mexe: pelo id do WhatsApp,
 *  dentro do número e, quando se sabe, da conversa e do lado de quem escreveu. */
interface Alvo {
  waId: string;
  conversaId: string | null;
  deMim: boolean | null;
}

function evoDoAmbiente(): Evo | null {
  const base = Deno.env.get("EVOLUTION_API_URL");
  const chave = Deno.env.get("EVOLUTION_API_KEY");
  return base && chave ? clienteEvolution(base, chave) : null;
}

/** O registro próprio da central (whatsapp_registro). Nunca derruba nada. */
async function registrar(
  svc: SupabaseClient,
  numero: Pick<Numero, "id" | "empresa_id">,
  tipo: "erro" | "acao",
  origem: string,
  detalhe: Obj,
) {
  const { error } = await svc.from("whatsapp_registro").insert({
    empresa_id: numero.empresa_id, numero_id: numero.id, tipo, origem, usuario_id: null, detalhe,
  });
  if (error) console.error("whatsapp-entrada: registro não gravado:", paraOLog(error));
}

function noTempo(ctx: Contexto) {
  if (Date.now() > ctx.limite) throw new Error("o tempo da rodada acabou; o evento continua na próxima");
}

/** O evento mexe numa mensagem que ainda não está gravada: ela pode estar só
 *  atrasada (falhou na hora e o agendador ainda vai gravar). Nas duas
 *  primeiras tentativas o evento volta para a fila; depois, a mensagem é de
 *  antes do espelho (a sincronização não traz mensagem antiga) e fica por
 *  isso. */
function semAlvo(ctx: Contexto, qual: string) {
  if (ctx.linha.tentativas < REPETIR_SEM_ALVO) {
    throw new Error(`a mensagem ${qual} ainda não estava gravada; o agendador tenta de novo`);
  }
}

// ── A porta: quem é a instância ───────────────────────────────────────────

/** Segredo errado para uma instância que existe vai para o registro, no máximo
 *  uma vez por minuto: sem isso, um webhook com segredo dessincronizado
 *  parava o espelho em silêncio (o 401 não se repete e o status segue
 *  "Conectado"). Nunca derruba a resposta. */
async function avisarSegredoRecusado(svc: SupabaseClient, numero: Numero) {
  try {
    const desde = new Date(Date.now() - 60_000).toISOString();
    const { data } = await svc.from("whatsapp_registro").select("id")
      .eq("numero_id", numero.id).eq("origem", "segredo_recusado").gt("criado_em", desde).limit(1);
    if ((data ?? []).length) return;
    await registrar(svc, numero, "erro", "segredo_recusado", {
      erro: "Evento da Evolution com o segredo do webhook errado. Se continuar, conecte o número de novo.",
    });
  } catch (e) {
    console.error("whatsapp-entrada: aviso do segredo não gravado:", paraOLog(e));
  }
}

/** O número do buffet cuja instância veio no corpo, se o segredo do cabeçalho
 *  bate com o hash guardado para ela (o atual, ou o anterior ainda no prazo).
 *  Nulo em qualquer outro caso. Erro de banco sobe (vira 500 e a Evolution
 *  repete). */
async function numeroDoSegredo(svc: SupabaseClient, instancia: string, segredo: string): Promise<Numero | null> {
  // O hash é calculado sempre, achando o número ou não: o tempo de resposta
  // não diz se a instância existe.
  const recebido = await sha256Hex(segredo.slice(0, 200));
  if (!instancia || instancia.length > 100 || !segredo) return null;

  const { data: numero, error } = await svc.from("whatsapp_numero")
    .select(COLUNAS_DO_NUMERO).eq("instance_name", instancia).maybeSingle();
  if (error) throw new Error(`número não lido: ${paraOLog(error)}`);
  if (!numero) return null;

  const { data: guardado, error: erroSeg } = await svc.from("whatsapp_numero_segredo")
    .select("segredo_webhook_hash, segredo_anterior_hash, segredo_anterior_ate")
    .eq("numero_id", (numero as Numero).id).maybeSingle();
  if (erroSeg) throw new Error(`segredo não lido: ${paraOLog(erroSeg)}`);
  const g = obj(guardado);
  const atual = String(g.segredo_webhook_hash ?? "");
  const anterior = String(g.segredo_anterior_hash ?? "");
  const anteriorNoPrazo = !!anterior && typeof g.segredo_anterior_ate === "string"
    && Date.parse(g.segredo_anterior_ate) > Date.now();
  if ((atual && segredoConfere(recebido, atual)) || (anteriorNoPrazo && segredoConfere(recebido, anterior))) {
    return numero as Numero;
  }
  await avisarSegredoRecusado(svc, numero as Numero);
  return null;
}

const ehHistorico = (evento: string) => evento === "MESSAGES_SET" || evento === "CHATS_SET";

/**
 * O que fica do corpo. ALLOWLIST: event, instance, data, date_time e sender.
 * Fora: apikey (o token da instância), server_url, destination. No
 * QRCODE_UPDATED, o QR sai e fica só a marca de que havia um. Na
 * sincronização do histórico, `data` vira a lista dos contatos, sem o
 * conteúdo das mensagens (historicoReduzido; decisão de 05/10/2026). Nos
 * outros, os campos binários (o base64 do arquivo, se alguém ligar na
 * Evolution; a miniatura e as chaves do arquivo) saem com podarBinarios,
 * menos os três da edição cifrada, que ficam em base64. `data` já vem sem o
 * ruído (semRuido).
 */
function podarCorpo(corpo: Obj, evento: string, data: unknown): Obj {
  if (evento === "QRCODE_UPDATED") {
    const q = obj(obj(data).qrcode);
    data = { tem_qr: !!(q.base64 || q.code) };
  } else if (ehHistorico(evento)) {
    data = historicoReduzido(evento, data);
  } else {
    data = podarBinarios(evento, data ?? null);
  }
  return {
    event: corpo.event ?? null,
    instance: corpo.instance ?? null,
    date_time: corpo.date_time ?? null,
    sender: corpo.sender ?? null,
    data,
  };
}

/** Os corpos que vão para a fila: um só, ou, na sincronização grande, um por
 *  pedaço de até 50 itens (cada pedaço vira uma linha com a própria chave; a
 *  Evolution repetindo o mesmo corpo dá os mesmos pedaços e as mesmas chaves). */
function corposDaFila(evento: string, podado: Obj): Obj[] {
  if (!ehHistorico(evento)) return [podado];
  const itens = itensDoEvento(podado.data);
  if (itens.length <= POR_PEDACO) return [podado];
  const corpos: Obj[] = [];
  for (let i = 0; i < itens.length; i += POR_PEDACO) {
    corpos.push({ ...podado, data: itens.slice(i, i + POR_PEDACO) });
  }
  return corpos;
}

/** A chave de idempotência: o id da mensagem e o fromMe para mensagem (a mesma
 *  mensagem repetida pela Evolution é a mesma linha); o sha256 do corpo para o
 *  resto. */
async function chaveDaEntrada(evento: string, corpo: Obj): Promise<string> {
  if (evento === "MESSAGES_UPSERT" || evento === "SEND_MESSAGE") {
    const itens = itensDoEvento(corpo.data);
    if (itens.length === 1) {
      const key = obj(obj(itens[0]).key);
      const id = textoDe(key.id);
      if (id) return `${id}:${key.fromMe === true}`;
    }
  }
  return await sha256Hex(JSON.stringify(corpo));
}

// ── A fila ────────────────────────────────────────────────────────────────

/** Filtro das linhas na vez delas: ninguém está com a linha e a espera entre
 *  uma tentativa e outra já passou. */
const naVez = (agora: Date) => `proxima_em.is.null,proxima_em.lt."${agora.toISOString()}"`;

/**
 * Processa uma linha da fila. Antes, PEGA a linha: sobe `tentativas` e empurra
 * `proxima_em` só se ninguém subiu antes e a linha está na vez dela (a mesma
 * linha pode ser vista pelo waitUntil e pelo agendador ao mesmo tempo; quem
 * pega fica com ela até proxima_em). A tentativa conta no começo: um evento
 * que derruba a função também para depois de 8 vezes, e cada vez espera mais.
 */
async function processarLinha(
  svc: SupabaseClient,
  evo: Evo | null,
  numero: Numero,
  linha: LinhaDaFila,
  limite: number,
): Promise<"ok" | "ocupada" | "falhou"> {
  const agora = new Date();
  const vez = VEZ_DA_TENTATIVA_MS[Math.min(linha.tentativas, VEZ_DA_TENTATIVA_MS.length - 1)];
  const { data: pega, error: erroPega } = await svc.from("whatsapp_entrada")
    .update({ tentativas: linha.tentativas + 1, proxima_em: new Date(agora.getTime() + vez).toISOString() })
    .eq("id", linha.id).eq("tentativas", linha.tentativas).is("processado_em", null)
    .or(naVez(agora))
    .select("id");
  if (erroPega) throw new Error(`a linha ${linha.id} não foi pega: ${paraOLog(erroPega)}`);
  if (!pega?.length) return "ocupada";

  const ctx: Contexto = {
    svc, evo, numero, linha, limite,
    telefoneDoBuffet: telefoneDoBuffet(obj(linha.corpo).sender, numero.telefone),
    conversas: new Map(), duplicadas: new Set(), semConversa: new Set(), fotos: new Map(),
  };
  try {
    await processar(ctx);
    const { error } = await svc.from("whatsapp_entrada")
      .update({ processado_em: new Date().toISOString(), erro: null }).eq("id", linha.id);
    if (error) console.error("whatsapp-entrada: linha processada sem a marca:", paraOLog(error));
    await buscarFotos(ctx);
    return "ok";
  } catch (e) {
    const erro = paraOLog(e);
    console.error(`whatsapp-entrada: ${linha.evento} ${linha.id} falhou (${erro})`);
    const { error } = await svc.from("whatsapp_entrada").update({ erro }).eq("id", linha.id);
    if (error) console.error("whatsapp-entrada: erro da linha não gravado:", paraOLog(error));
    // Na última tentativa o erro vai para o registro da central: a fila desistiu.
    if (linha.tentativas + 1 >= MAX_TENTATIVAS) {
      await registrar(svc, numero, "erro", "whatsapp-entrada", { entrada_id: linha.id, evento: linha.evento, erro });
    }
    return "falhou";
  }
}

/** O que a própria chamada da Evolution processa, na ordem em que chegou. O
 *  que não couber no tempo fica para o agendador. */
async function processarNaHora(svc: SupabaseClient, numero: Numero, linhas: LinhaDaFila[], inicio: number) {
  const evo = evoDoAmbiente();
  for (const linha of linhas) {
    if (Date.now() - inicio > PARAR_DE_PEGAR_MS) return;
    await processarLinha(svc, evo, numero, linha, inicio + ORCAMENTO_MS);
  }
}

/** O modo do agendador: até 50 pendentes com mais de 1 minuto e na vez delas,
 *  em ordem de chegada. */
async function processarFila(svc: SupabaseClient, evo: Evo | null, inicio: number) {
  const agora = new Date();
  const corte = new Date(agora.getTime() - IDADE_MINIMA_NA_FILA_MS).toISOString();
  const { data, error } = await svc.from("whatsapp_entrada")
    .select(COLUNAS_DA_FILA)
    .is("processado_em", null)
    .lt("tentativas", MAX_TENTATIVAS)
    .lt("recebido_em", corte)
    .or(naVez(agora))
    .order("recebido_em", { ascending: true })
    .order("id", { ascending: true })
    .limit(POR_RODADA);
  if (error) throw new Error(`fila não lida: ${paraOLog(error)}`);

  const numeros = new Map<string, Numero | null>();
  const conta = { processados: 0, falharam: 0, ocupados: 0, adiados: 0 };
  for (const linha of (data ?? []) as LinhaDaFila[]) {
    if (Date.now() - inicio > PARAR_DE_PEGAR_MS) {
      conta.adiados++;
      continue;
    }
    let numero = linha.numero_id ? numeros.get(linha.numero_id) : null;
    if (linha.numero_id && numero === undefined) {
      const { data: n, error: erroNumero } = await svc.from("whatsapp_numero")
        .select(COLUNAS_DO_NUMERO).eq("id", linha.numero_id).maybeSingle();
      if (erroNumero) throw new Error(`número não lido: ${paraOLog(erroNumero)}`);
      numero = (n as Numero | null) ?? null;
      numeros.set(linha.numero_id, numero);
    }
    if (!numero) {
      // Sem número (apagado no meio do caminho): nada a fazer com o evento.
      await svc.from("whatsapp_entrada")
        .update({ processado_em: new Date().toISOString(), erro: "número não existe mais" }).eq("id", linha.id);
      continue;
    }
    const r = await processarLinha(svc, evo, numero, linha, inicio + ORCAMENTO_MS);
    if (r === "ok") conta.processados++;
    else if (r === "falhou") conta.falharam++;
    else conta.ocupados++;
  }
  return conta;
}

// ── O que cada evento faz ─────────────────────────────────────────────────

async function processar(ctx: Contexto) {
  const data = obj(ctx.linha.corpo).data;
  switch (ctx.linha.evento) {
    case "MESSAGES_UPSERT":
    case "SEND_MESSAGE":
      return await processarMensagens(ctx, data);
    case "MESSAGES_SET":
    case "CHATS_SET":
      return await processarHistorico(ctx, data);
    case "MESSAGES_UPDATE":
      return await processarStatus(ctx, data);
    case "MESSAGES_EDITED":
      return await processarEdicoes(ctx, data);
    case "MESSAGES_DELETE":
      return await processarApagadas(ctx, data);
    case "CONNECTION_UPDATE":
      return await processarConexao(ctx, data);
    case "QRCODE_UPDATED":
      return await processarQr(ctx, data);
    default:
      // Evento que a central não usa: fica marcado como processado.
      return;
  }
}

/** A mensagem nova (MESSAGES_UPSERT e SEND_MESSAGE), inclusive a que chega
 *  atrasada depois de uma queda: vira bolha, com arquivo, segredo e foto. A
 *  sincronização do histórico não passa por aqui (ver processarHistorico). */
async function processarMensagens(ctx: Contexto, data: unknown) {
  let faltouAlvo = false;
  for (const raw of itensDoEvento(data)) {
    noTempo(ctx);
    const m = extrairMensagem(raw);
    if (m.ignorar || !m.waId) continue;
    if (m.reacao || m.edicao || m.edicaoCifrada || m.apagada) {
      // A key de fora é do ponto de vista do buffet: a conversa é a de quem
      // mandou e o fromMe é o lado de quem reagiu, editou ou apagou. Só o
      // autor edita ou apaga a própria mensagem: o cliente nunca reescreve a
      // da equipe. A reação pode ser em qualquer mensagem da conversa.
      const conversa = await conversaExistente(ctx, m.remoteJid, m.remoteJidAlt);
      let achou = false;
      if (conversa && m.reacao) {
        achou = await aplicarReacao(ctx, { waId: m.reacao.alvo, conversaId: conversa.id, deMim: null }, m.reacao.emoji, m.fromMe);
      } else if (conversa && m.edicao) {
        achou = await aplicarEdicao(ctx, { waId: m.edicao.alvo, conversaId: conversa.id, deMim: m.fromMe }, m.edicao.texto, m.enviadaEm);
      } else if (conversa && m.edicaoCifrada) {
        achou = await aplicarEdicaoCifrada(ctx, conversa, m);
      } else if (conversa && m.apagada) {
        achou = await aplicarApagada(ctx, { waId: m.apagada.alvo, conversaId: conversa.id, deMim: m.fromMe }, m.enviadaEm);
      }
      if (!achou) faltouAlvo = true;
      continue;
    }
    const contato = contatoDoJid(m.remoteJid, m.remoteJidAlt);
    if (!contato) continue;
    const conversa = await conversaDoContato(ctx, contato, {
      jid: m.remoteJid,
      // O pushName da mensagem do buffet é o nome do próprio buffet ("Você").
      nome: m.fromMe ? null : nomeDoContato(m.pushName),
      doCliente: !m.fromMe,
      historico: false,
      criar: true,
    });
    if (!conversa) continue;
    await gravarMensagem(ctx, conversa, m);
    // A foto só com a mensagem do cliente (a do buffet não diz nada do contato).
    if (!m.fromMe && ctx.fotos.size < FOTOS_POR_EVENTO && precisaBuscarFoto(conversa)) {
      ctx.fotos.set(conversa.id, conversa);
    }
  }
  if (faltouAlvo) semAlvo(ctx, "da reação, edição ou apagada");
}

/** A mensagem alvo, pelo id do WhatsApp. O número amarra o buffet (o id de
 *  outro buffet nunca é achado aqui); a conversa e o lado, quando vêm, amarram
 *  quem pode mexer nela. */
async function mensagemAlvo(ctx: Contexto, alvo: Alvo, colunas: string): Promise<Obj | null> {
  let q = ctx.svc.from("whatsapp_mensagem").select(colunas)
    .eq("numero_id", ctx.numero.id).eq("wa_id", alvo.waId);
  if (alvo.conversaId) q = q.eq("conversa_id", alvo.conversaId);
  if (alvo.deMim !== null) q = q.eq("de_mim", alvo.deMim);
  const { data, error } = await q.limit(1);
  if (error) throw new Error(`mensagem alvo não lida: ${paraOLog(error)}`);
  return ((data ?? []) as unknown as Obj[])[0] ?? null;
}

async function aplicarReacao(ctx: Contexto, alvo: Alvo, emoji: string, fromMe: boolean): Promise<boolean> {
  const m = await mensagemAlvo(ctx, alvo, "id, reacoes");
  if (!m) return false;
  const reacoes = { ...obj(m.reacoes) };
  const quem = fromMe ? "equipe" : "cliente";
  if (emoji) reacoes[quem] = emoji;
  else delete reacoes[quem];
  const { error } = await ctx.svc.from("whatsapp_mensagem").update({ reacoes }).eq("id", m.id);
  if (error) throw new Error(`reação não gravada: ${paraOLog(error)}`);
  return true;
}

const COLUNAS_DA_EDICAO = "id, texto, texto_original, editada_em, editada_sem_texto";

/**
 * A edição troca o texto e guarda, na primeira vez, o de antes em
 * texto_original: editar pelo WhatsApp não apaga o que o Regra+ registrou.
 * Sem o texto novo, só a hora da edição e a marca editada_sem_texto (a tela
 * mostra o texto de antes com "Editada no celular"). A edição que vem com o
 * texto depois de uma sem texto tira a marca; o texto_original continua o
 * primeiro (a edição sem texto não mexeu no texto).
 */
async function aplicarEdicao(ctx: Contexto, alvo: Alvo, texto: string | null, quando: Date | null): Promise<boolean> {
  const m = await mensagemAlvo(ctx, alvo, COLUNAS_DA_EDICAO);
  if (!m) return false;
  await gravarEdicao(ctx, m, texto, quando);
  return true;
}

async function gravarEdicao(ctx: Contexto, m: Obj, texto: string | null, quando: Date | null) {
  const campos: Obj = {
    editada_em: (quando ?? new Date(ctx.linha.recebido_em)).toISOString(),
    editada_sem_texto: !texto,
  };
  if (texto) {
    campos.texto = texto;
    if (!m.editada_em || (m.editada_sem_texto === true && m.texto_original == null)) {
      campos.texto_original = m.texto ?? null;
    }
  }
  const { error } = await ctx.svc.from("whatsapp_mensagem").update(campos).eq("id", m.id);
  if (error) throw new Error(`edição não gravada: ${paraOLog(error)}`);
}

/**
 * A edição cifrada (secretEncryptedMessage). Acha a mensagem alvo do lado de
 * quem editou (só o autor edita), pega o messageSecret guardado dela e tenta
 * decifrar com o jid do autor: na edição do cliente, o @lid da conversa
 * primeiro (a conversa em modo lid só abre com ele; sem ele, o da conversa do
 * mesmo cliente com outro número do buffet) e o telefone depois; na da
 * equipe pelo celular, o número do buffet (na Evolution 2.3.7 a mensagem que
 * sai do celular do buffet chega sem o segredo, então essa quase sempre fica
 * sem texto). Sem o texto, a marca editada_sem_texto e o registro, sem o
 * conteúdo. Erro de banco sobe (a fila repete); o decifrar nunca lança.
 */
async function aplicarEdicaoCifrada(ctx: Contexto, conversa: Conversa, m: MensagemLida): Promise<boolean> {
  const e = m.edicaoCifrada!;
  const alvo = await mensagemAlvo(ctx, { waId: e.alvo, conversaId: conversa.id, deMim: e.alvoDeMim }, COLUNAS_DA_EDICAO);
  if (!alvo) return false;

  const { data: guardado, error } = await ctx.svc.from("whatsapp_mensagem_segredo")
    .select("segredo").eq("mensagem_id", alvo.id).maybeSingle();
  if (error) throw new Error(`segredo da mensagem não lido: ${paraOLog(error)}`);

  const doBuffet = [obj(ctx.linha.corpo).sender, ctx.telefoneDoBuffet ? `${ctx.telefoneDoBuffet}@s.whatsapp.net` : null];
  const lid = conversa.lid ?? (e.alvoDeMim ? null : await lidDeOutroNumero(ctx, conversa));
  const autores = e.alvoDeMim
    ? doBuffet
    : [
      lid ? `${lid}@lid` : null,
      conversa.telefone ? `${conversa.telefone}@s.whatsapp.net` : null,
      m.remoteJid,
      m.remoteJidAlt,
    ];
  const r = await decifrarEdicao({
    segredo: obj(guardado).segredo ?? null,
    alvo: e.alvo,
    encPayload: e.encPayload,
    encIv: e.encIv,
    autores,
  });
  await gravarEdicao(ctx, alvo, r.ok ? r.texto : null, m.enviadaEm);
  if (!r.ok) {
    await registrar(ctx.svc, ctx.numero, "acao", "edicao_sem_texto", {
      mensagem_id: alvo.id, de_mim: e.alvoDeMim, motivo: r.motivo,
    });
  }
  return true;
}

/**
 * O @lid do mesmo cliente que a conversa dele com outro número do buffet já
 * aprendeu (depois de uma troca de número): o lid é da pessoa, o mesmo para
 * os dois números. Serve só de candidato para decifrar; a conversa daqui não o
 * grava (quem ensina o lid é o tique, o aviso de leitura e a apagada). Falha
 * vira nulo: no pior caso a edição fica sem texto, como antes.
 */
async function lidDeOutroNumero(ctx: Contexto, conversa: Conversa): Promise<string | null> {
  if (!conversa.telefone) return null;
  const { data, error } = await ctx.svc.from("whatsapp_conversa").select("id, lid")
    .eq("numero_id", ctx.numero.id).in("telefone", formasDoNumero(conversa.telefone));
  if (error) {
    console.error("whatsapp-entrada: conversa do outro número não lida:", paraOLog(error));
    return null;
  }
  const outra = ((data ?? []) as Array<{ id: string; lid: string | null }>).find((c) => c.id !== conversa.id && c.lid);
  return outra?.lid ?? null;
}

/** Apagada para todos: marca a hora e guarda o texto (a tela mostra "Mensagem
 *  apagada"). Nada de delete: a tabela só cresce. */
async function aplicarApagada(ctx: Contexto, alvo: Alvo, quando: Date | null): Promise<boolean> {
  const m = await mensagemAlvo(ctx, alvo, "id");
  if (!m) return false;
  const { error } = await ctx.svc.from("whatsapp_mensagem")
    .update({ apagada_em: (quando ?? new Date(ctx.linha.recebido_em)).toISOString() })
    .eq("id", m.id).is("apagada_em", null);
  if (error) throw new Error(`apagada não gravada: ${paraOLog(error)}`);
  return true;
}

/** O jid é o do próprio número do buffet (o gravado, ou o sender do evento)? */
function ehDoBuffet(ctx: Contexto, jid: string | null): boolean {
  const t = telefoneDoJid(jid);
  if (!t) return false;
  return mesmoNumero(t, ctx.numero.telefone) || mesmoNumero(t, telefoneDoJid(obj(ctx.linha.corpo).sender));
}

/**
 * Onde uma edição ou apagada de fora do upsert pode mexer. "ignorar" quando
 * não dá para saber o lado de quem mexeu: sem o lado, o cliente poderia
 * reescrever a mensagem da equipe.
 *   A edição no formato `protocolo` (o da 2.3.7) traz a key vista por quem
 *   editou: remoteJid no número do buffet é o cliente editando a própria
 *   mensagem; a conversa não vem, e vale qualquer mensagem do cliente com
 *   aquele id no número (o id de outra conversa o cliente não conhece).
 *   Na conversa em modo lid, o cliente vê o buffet pelo @lid do buffet, que
 *   não é conversa nenhuma: um @lid com fromMe true que não acha conversa é
 *   o do buffet, e é o cliente editando (conferido no banco em 01/10/2026: o
 *   REVOKE do cliente veio com o @lid do buffet).
 *   No resto, remoteJid é a conversa e fromMe é o lado de quem mexeu.
 */
async function alvoDeFora(
  ctx: Contexto,
  e: { alvo: string; fromMe: boolean | null; remoteJid: string | null; remoteJidAlt: string | null; formato?: string },
): Promise<Alvo | null | "ignorar"> {
  if (e.formato === "protocolo" && ehDoBuffet(ctx, e.remoteJid)) {
    return { waId: e.alvo, conversaId: null, deMim: false };
  }
  if (e.formato === "protocolo" && e.fromMe === true && lerJid(e.remoteJid).tipo === "lid") {
    const conversa = await conversaExistente(ctx, e.remoteJid, null);
    return conversa
      ? { waId: e.alvo, conversaId: conversa.id, deMim: true }
      : { waId: e.alvo, conversaId: null, deMim: false };
  }
  if (e.fromMe === null) return "ignorar";
  const conversa = await conversaExistente(ctx, e.remoteJid, e.remoteJidAlt);
  return conversa ? { waId: e.alvo, conversaId: conversa.id, deMim: e.fromMe } : null;
}

async function processarEdicoes(ctx: Contexto, data: unknown) {
  let faltou = false;
  for (const item of itensDoEvento(data)) {
    noTempo(ctx);
    const e = extrairEdicao(item);
    if (!e) continue;
    const alvo = await alvoDeFora(ctx, e);
    if (alvo === "ignorar") continue;
    if (!alvo || !(await aplicarEdicao(ctx, alvo, e.texto, null))) faltou = true;
  }
  if (faltou) semAlvo(ctx, "da edição");
}

async function processarApagadas(ctx: Contexto, data: unknown) {
  let faltou = false;
  for (const item of itensDoEvento(data)) {
    noTempo(ctx);
    const a = extrairApagada(item);
    if (!a) continue;
    const alvo = await alvoDeFora(ctx, a);
    if (alvo === "ignorar") continue;
    if (!alvo || !(await aplicarApagada(ctx, alvo, null))) faltou = true;
  }
  if (faltou) semAlvo(ctx, "da apagada");
}

// ── A conversa (o contato) ────────────────────────────────────────────────

const chavesDoContato = (contato: { telefone: string | null; lid: string | null }) =>
  [contato.telefone ? `t:${contato.telefone}` : null, contato.lid ? `l:${contato.lid}` : null]
    .filter((k): k is string => !!k);

/** As conversas do número do buffet do evento (telefone_do_buffet) com este
 *  telefone (com e sem o nono dígito) ou com este lid, da mais antiga para a
 *  mais nova. A conversa com o mesmo cliente em outro número do buffet é
 *  outra conversa: nada se mistura entre os números. */
async function acharConversas(ctx: Contexto, contato: { telefone: string | null; lid: string | null }) {
  const achadas = new Map<string, Conversa>();
  if (contato.telefone) {
    const { data, error } = await ctx.svc.from("whatsapp_conversa").select(COLUNAS_DA_CONVERSA)
      .eq("numero_id", ctx.numero.id).eq("telefone_do_buffet", ctx.telefoneDoBuffet)
      .in("telefone", formasDoNumero(contato.telefone));
    if (error) throw new Error(`conversa não lida: ${paraOLog(error)}`);
    for (const c of (data ?? []) as Conversa[]) achadas.set(c.id, c);
  }
  if (contato.lid) {
    const { data, error } = await ctx.svc.from("whatsapp_conversa").select(COLUNAS_DA_CONVERSA)
      .eq("numero_id", ctx.numero.id).eq("telefone_do_buffet", ctx.telefoneDoBuffet)
      .eq("lid", contato.lid);
    if (error) throw new Error(`conversa não lida: ${paraOLog(error)}`);
    for (const c of (data ?? []) as Conversa[]) achadas.set(c.id, c);
  }
  return [...achadas.values()].sort((a, b) => String(a.criado_em).localeCompare(String(b.criado_em)));
}

/**
 * Grava o @lid que faltava na conversa. A Evolution 2.3.7 troca o @lid do
 * cliente pelo telefone antes de mandar a mensagem, então a conversa nasce sem
 * ele; mas a edição cifrada do cliente só abre com o @lid (ver
 * aplicarEdicaoCifrada), e a sincronização só com lid só marca conversa que
 * já o tem. Ele aparece no tique e no aviso de leitura da mensagem do cliente
 * (MESSAGES_UPDATE, o remoteJid) e na apagada
 * (MESSAGES_DELETE, remoteJid com o remoteJidAlt). O lid que já é de outra
 * conversa (a duplicada) fica onde está. Nunca derruba o evento.
 */
async function aprenderLid(ctx: Contexto, conversa: Pick<Conversa, "id" | "lid">, lid: string) {
  if (conversa.lid || !lid) return;
  const { error } = await ctx.svc.from("whatsapp_conversa").update({ lid })
    .eq("id", conversa.id).is("lid", null);
  if (error && (error as { code?: string }).code !== "23505") {
    console.error("whatsapp-entrada: lid não gravado:", paraOLog(error));
    return;
  }
  if (!error) conversa.lid = lid;
}

/** A conversa de quem mandou, sem criar (reação, edição e apagada só mexem em
 *  mensagem que já existe). Só completa o @lid que faltava. */
async function conversaExistente(ctx: Contexto, remoteJid: string | null, remoteJidAlt: string | null): Promise<Conversa | null> {
  const contato = contatoDoJid(remoteJid, remoteJidAlt);
  if (!contato) return null;
  const conversa = chavesDoContato(contato).map((k) => ctx.conversas.get(k)).find(Boolean)
    ?? (await acharConversas(ctx, contato))[0] ?? null;
  if (conversa && contato.lid && !conversa.lid) await aprenderLid(ctx, conversa, contato.lid);
  return conversa;
}

/**
 * O cliente do buffet com este telefone (pela chave, com e sem o nono dígito)
 * e o negócio mais recente dele fora de fechado e perdido. Falha aqui não
 * impede a conversa: ela nasce sem cliente e o erro vai para o registro.
 */
async function casarCliente(ctx: Contexto, telefone: string): Promise<{ cliente_id: string | null; lead_id: string | null }> {
  const empresa = ctx.numero.empresa_id;
  try {
    for (const forma of formasDoCelular(`+${telefone}`)) {
      const { data, error } = await ctx.svc.rpc("crm_cliente_com_telefone", {
        _empresa: empresa, _telefone: forma, _ignorar: null,
      });
      if (error) throw error;
      const cliente = ((data ?? []) as Array<{ id: string }>)[0];
      if (!cliente?.id) continue;
      const { data: leads, error: erroLead } = await ctx.svc.from("fato_lead").select("id")
        .eq("empresa_id", empresa).eq("cliente_id", cliente.id)
        .not("etapa_funil", "in", "(fechado,perdido)")
        .order("criado_em", { ascending: false }).limit(1);
      if (erroLead) throw erroLead;
      return { cliente_id: cliente.id, lead_id: ((leads ?? []) as Array<{ id: string }>)[0]?.id ?? null };
    }
  } catch (e) {
    await registrar(ctx.svc, ctx.numero, "erro", "casar_cliente", { erro: paraOLog(e) });
  }
  return { cliente_id: null, lead_id: null };
}

async function criarConversa(
  ctx: Contexto,
  contato: { telefone: string | null; lid: string | null },
  opcoes: { jid: string | null; nome: string | null; historico: boolean },
): Promise<Conversa> {
  const casamento = contato.telefone ? await casarCliente(ctx, contato.telefone) : { cliente_id: null, lead_id: null };
  const { data, error } = await ctx.svc.from("whatsapp_conversa").insert({
    numero_id: ctx.numero.id,
    empresa_id: ctx.numero.empresa_id,
    telefone_do_buffet: ctx.telefoneDoBuffet,
    jid: opcoes.jid ?? (contato.telefone ? `${contato.telefone}@s.whatsapp.net` : `${contato.lid}@lid`),
    telefone: contato.telefone,
    lid: contato.lid,
    nome_contato: opcoes.nome,
    existia_antes: opcoes.historico,
    ...casamento,
  }).select(COLUNAS_DA_CONVERSA).maybeSingle();
  // Outra chamada criou a mesma conversa entre a busca e o insert (a unique de
  // telefone ou de lid, as duas por número do buffet, recusou): vale a que
  // ficou.
  if (error && (error as { code?: string }).code === "23505") {
    const outra = (await acharConversas(ctx, contato))[0];
    if (outra) return outra;
  }
  if (error || !data) throw new Error(`conversa não criada: ${paraOLog(error ?? "sem retorno")}`);
  return data as Conversa;
}

/**
 * A conversa do contato: acha pelo telefone ou pelo lid, ou cria (com
 * `criar`). Com duas (o mesmo contato chegou uma vez só pelo telefone e outra
 * só pelo lid), fica a mais antiga e o caso vai para o registro; juntar as
 * duas fica para depois. Depois completa o que faltava: lid, telefone, o jid
 * por onde o cliente escreveu por último e o nome que ele usa no WhatsApp.
 */
async function conversaDoContato(
  ctx: Contexto,
  contato: { telefone: string | null; lid: string | null },
  opcoes: { jid: string | null; nome: string | null; doCliente: boolean; historico: boolean; criar: boolean },
): Promise<Conversa | null> {
  const chaves = chavesDoContato(contato);
  let conversa = chaves.map((k) => ctx.conversas.get(k)).find(Boolean) ?? null;

  if (!conversa) {
    // O contato que esta rodada já procurou sem achar, sem poder criar, não
    // vai ao banco de novo: no histórico só pelo lid eram uma consulta por
    // item (2.844 em 05/10/2026), quase todas repetidas e sem resultado.
    if (!opcoes.criar && chaves.every((k) => ctx.semConversa.has(k))) return null;
    const achadas = await acharConversas(ctx, contato);
    if (achadas.length > 1) {
      const ids = achadas.map((c) => c.id);
      const marca = ids.join(",");
      if (!ctx.duplicadas.has(marca)) {
        ctx.duplicadas.add(marca);
        await registrar(ctx.svc, ctx.numero, "erro", "conversa_duplicada", { conversas: ids });
      }
    }
    if (!achadas.length && !opcoes.criar) {
      for (const k of chaves) ctx.semConversa.add(k);
      return null;
    }
    conversa = achadas[0] ?? await criarConversa(ctx, contato, opcoes);
  }

  const mudancas: Partial<Conversa> = {};
  if (contato.lid && !conversa.lid) mudancas.lid = contato.lid;
  if (contato.telefone && !conversa.telefone) mudancas.telefone = contato.telefone;
  // A sincronização é velha: o jid e o nome ficam os da mensagem ao vivo. O
  // MESSAGES_SET só preenche o nome que ainda não existe (e o pushName que ele
  // manda às vezes é o nome da agenda do buffet, "Maria noiva 15/03"); o
  // CHATS_SET vem com doCliente false e só batiza a conversa que nasce.
  if (opcoes.doCliente && !opcoes.historico && opcoes.jid && conversa.jid !== opcoes.jid) mudancas.jid = opcoes.jid;
  if (opcoes.doCliente && opcoes.nome && conversa.nome_contato !== opcoes.nome
      && (!opcoes.historico || !conversa.nome_contato)) {
    mudancas.nome_contato = opcoes.nome;
  }
  if (opcoes.historico && !conversa.existia_antes) mudancas.existia_antes = true;

  if (Object.keys(mudancas).length) {
    let { error } = await ctx.svc.from("whatsapp_conversa").update(mudancas).eq("id", conversa.id);
    if (error && (error as { code?: string }).code === "23505") {
      // O lid ou o telefone já é de outra conversa (a duplicada): grava o resto.
      delete mudancas.lid;
      delete mudancas.telefone;
      ({ error } = Object.keys(mudancas).length
        ? await ctx.svc.from("whatsapp_conversa").update(mudancas).eq("id", conversa.id)
        : { error: null });
    }
    if (error) throw new Error(`conversa não atualizada: ${paraOLog(error)}`);
    conversa = { ...conversa, ...mudancas };
  }
  for (const k of chaves) ctx.conversas.set(k, conversa);
  if (conversa.telefone) ctx.conversas.set(`t:${conversa.telefone}`, conversa);
  if (conversa.lid) ctx.conversas.set(`l:${conversa.lid}`, conversa);
  return conversa;
}

// ── A mensagem ────────────────────────────────────────────────────────────

/**
 * Grava a mensagem (on conflict do nothing: a mesma mensagem de novo não
 * duplica). O autor da mensagem do buffet sai do registro de envios do
 * sistema (whatsapp_envio): achou, foi o robô ou a equipe pelo painel; não
 * achou, foi a equipe pelo celular. No marco 1 o sistema não envia nada, então
 * toda mensagem do buffet é pelo celular.
 */
async function gravarMensagem(ctx: Contexto, conversa: Conversa, m: MensagemLida) {
  const { svc, numero } = ctx;
  type Envio = { id: string; origem: string; usuario_id: string | null; estado: string };
  let envio: Envio | null = null;
  if (m.fromMe) {
    const { data, error } = await svc.from("whatsapp_envio")
      .select("id, origem, usuario_id, estado").eq("numero_id", numero.id).eq("wa_id", m.waId).maybeSingle();
    if (error) throw new Error(`registro de envios não lido: ${paraOLog(error)}`);
    envio = (data as Envio | null) ?? null;
  }
  const noRegistro = envio?.origem === "robo" ? "robo" : envio?.origem === "painel" ? "painel" : null;
  const autor = classificarAutor({ fromMe: m.fromMe, noRegistro });
  const midiaStatus = statusDaMidia(m.tipo, m.midia);

  const { data: inserida, error } = await svc.from("whatsapp_mensagem").upsert({
    numero_id: numero.id,
    empresa_id: numero.empresa_id,
    conversa_id: conversa.id,
    wa_id: m.waId,
    de_mim: m.fromMe,
    autor,
    autor_usuario_id: autor === "equipe_painel" ? envio?.usuario_id ?? null : null,
    tipo: m.tipo,
    texto: m.texto,
    // A sincronização não grava mais mensagem (decisão de 05/10/2026): toda
    // mensagem daqui é nova e pode acender o ponto de não lida.
    do_historico: false,
    midia: m.midia,
    midia_status: midiaStatus,
    responde_a: m.respondeA,
    // Mensagem do buffet que chegou aqui já passou pelo servidor do WhatsApp.
    status_envio: m.fromMe ? (m.statusEnvio ?? "servidor") : null,
    enviada_em: (m.enviadaEm ?? new Date(ctx.linha.recebido_em)).toISOString(),
  }, { onConflict: "numero_id,de_mim,wa_id", ignoreDuplicates: true }).select("id, conversa_id");
  if (error) throw new Error(`mensagem não gravada: ${paraOLog(error)}`);

  if (envio && envio.estado !== "confirmado") {
    const { error: erroEnvio } = await svc.from("whatsapp_envio").update({ estado: "confirmado" }).eq("id", envio.id);
    if (erroEnvio) console.error("whatsapp-entrada: envio não confirmado:", paraOLog(erroEnvio));
  }

  const nova = ((inserida ?? []) as Array<{ id: string; conversa_id: string }>)[0] ?? null;
  if (m.segredo) await guardarSegredo(ctx, m, nova?.id ?? null);

  if (midiaStatus !== "pendente") return;
  let gravada = nova;
  if (!gravada) {
    // A mensagem já estava gravada: se o arquivo dela ficou pendente (a
    // execução que baixava morreu no meio, ou o tempo acabou antes do
    // download), é esta rodada que baixa. Pronto ou desistido, nada a fazer.
    const { data: existente, error: erroExistente } = await svc.from("whatsapp_mensagem")
      .select("id, conversa_id, midia_status")
      .eq("numero_id", numero.id).eq("de_mim", m.fromMe).eq("wa_id", m.waId).maybeSingle();
    if (erroExistente) throw new Error(`mensagem não lida: ${paraOLog(erroExistente)}`);
    const e = obj(existente);
    if (e.midia_status !== "pendente") return;
    gravada = { id: String(e.id), conversa_id: String(e.conversa_id) };
  }
  // Sem tempo para um download inteiro, o evento volta para a fila: a
  // mensagem já está gravada e fica "Baixando o arquivo" até a próxima rodada.
  if (ctx.limite - Date.now() < RESERVA_PARA_BAIXAR_MS) {
    throw new Error("sem tempo para baixar o arquivo; o evento continua na próxima rodada");
  }
  await baixarMidia(ctx, gravada.conversa_id, gravada.id, m);
}

/**
 * Guarda o messageSecret da mensagem nova (whatsapp_mensagem_segredo, que só o
 * servidor lê): é com ele que se decifra uma edição dela depois. A limpeza
 * diária apaga o de mais de 30 dias (o WhatsApp só deixa editar por 15
 * minutos). A mensagem repetida (a fila de novo) não duplica. Falhar aqui só
 * custa o texto de uma edição futura: vai para o log e o evento segue.
 */
async function guardarSegredo(ctx: Contexto, m: MensagemLida, mensagemId: string | null) {
  try {
    let id = mensagemId;
    if (!id) {
      const { data, error } = await ctx.svc.from("whatsapp_mensagem").select("id")
        .eq("numero_id", ctx.numero.id).eq("de_mim", m.fromMe).eq("wa_id", m.waId).maybeSingle();
      if (error) throw error;
      id = (data as { id: string } | null)?.id ?? null;
    }
    if (!id) return;
    const { error } = await ctx.svc.from("whatsapp_mensagem_segredo")
      .upsert({ mensagem_id: id, empresa_id: ctx.numero.empresa_id, segredo: m.segredo },
        { onConflict: "mensagem_id", ignoreDuplicates: true });
    if (error) throw error;
  } catch (e) {
    console.error("whatsapp-entrada: segredo da mensagem não guardado:", paraOLog(e));
  }
}

/** A foto das conversas do cliente que receberam mensagem nova neste evento.
 *  Roda depois da marca de processado e com tempo sobrando; a busca nunca
 *  lança (ver _shared/foto-do-contato.ts). */
async function buscarFotos(ctx: Contexto) {
  if (!ctx.evo || !ctx.fotos.size) return;
  for (const conversa of ctx.fotos.values()) {
    if (ctx.limite - Date.now() < RESERVA_PARA_A_FOTO_MS) return;
    await buscarFotoDaConversa(ctx.svc, ctx.evo, ctx.numero.instance_name, conversa);
  }
}

/**
 * Baixa o arquivo pela Evolution (getBase64FromMediaMessage) e guarda no
 * bucket privado whatsapp-midia. Qualquer falha vira `falhou` e a fila segue:
 * a mensagem não é repetida por causa do arquivo. O nome no bucket é o id da
 * linha: só esta mensagem escreve ali, então o upsert só troca o arquivo dela
 * mesma (o download repetido depois de uma queda no meio).
 */
async function baixarMidia(ctx: Contexto, conversaId: string, mensagemId: string, m: MensagemLida) {
  const { svc, numero, evo } = ctx;
  let status: StatusDaMidia = "falhou";
  let midia: Obj = { ...(m.midia ?? {}) };
  try {
    if (!evo) throw new Error("Evolution API não configurada");
    const r = await evo(`/chat/getBase64FromMediaMessage/${encodeURIComponent(numero.instance_name)}`, {
      method: "POST",
      body: JSON.stringify({
        message: { key: { id: m.waId, remoteJid: m.remoteJid, fromMe: m.fromMe } },
        convertToMp4: false,
      }),
    }, 60_000);
    if (r.status >= 400) throw new Error(mensagemEvolution(r));
    const bytes = base64ParaBytes(obj(r.corpo).base64);
    if (!bytes?.length) throw new Error("a Evolution não devolveu o arquivo");
    const mime = mimeBase(textoDe(obj(r.corpo).mimetype)) ?? mimeBase(m.midia?.mimetype);
    const caminho = mime ? caminhoDaMidia(numero.empresa_id, conversaId, mensagemId, mime) : null;
    if (bytes.length > TETO_DA_MIDIA) {
      status = "grande_demais";
    } else if (!caminho) {
      status = "nao_baixa";
    } else {
      const { error } = await svc.storage.from("whatsapp-midia")
        .upload(caminho, bytes, { contentType: mime!, upsert: true });
      if (error) throw new Error(`arquivo não guardado: ${paraOLog(error)}`);
      midia = { ...midia, caminho, tamanho: midia.tamanho ?? bytes.length, mimetype: midia.mimetype ?? mime };
      status = "baixada";
    }
  } catch (e) {
    console.error("whatsapp-entrada: arquivo não baixado:", paraOLog(e));
  }
  const { error } = await svc.from("whatsapp_mensagem").update({ midia, midia_status: status }).eq("id", mensagemId);
  if (error) console.error("whatsapp-entrada: situação do arquivo não gravada:", paraOLog(error));
}

/**
 * MESSAGES_UPDATE: o tique da mensagem do buffet, só para a frente. O tique
 * pode chegar junto com a própria mensagem e ser processado antes dela (são
 * duas chamadas da Evolution em paralelo): sem a mensagem, o evento volta
 * para a fila (semAlvo). Depois disso, sem a mensagem, é tique de mensagem de
 * antes do espelho e fica por isso.
 *   O aviso de leitura da mensagem do CLIENTE (fromMe false, o buffet abriu a
 * conversa no celular) não mexe em status nenhum, mas também vem pelo @lid do
 * cliente: ensina o lid antes de a equipe responder (conferido no banco em
 * 01/10/2026: 5 dos 11 MESSAGES_UPDATE eram desses, com o mesmo @lid dos
 * tiques). Sem a mensagem, não volta para a fila: o lid chega de novo no
 * próximo aviso.
 */
async function processarStatus(ctx: Contexto, data: unknown) {
  let faltou = false;
  for (const item of itensDoEvento(data)) {
    noTempo(ctx);
    const u = extrairAtualizacao(item);
    if (!u) continue;
    // O tique vem pelo @lid do cliente: é onde a conversa aprende o lid.
    const jid = lerJid(obj(item).remoteJid);
    if (u.fromMe === false) {
      if (jid.tipo === "lid" && jid.digitos) await lidPelaLeitura(ctx, u.waId, jid.digitos);
      continue;
    }
    const { data: atual, error } = await ctx.svc.from("whatsapp_mensagem").select("id, status_envio, conversa_id")
      .eq("numero_id", ctx.numero.id).eq("de_mim", true).eq("wa_id", u.waId).maybeSingle();
    if (error) throw new Error(`mensagem não lida: ${paraOLog(error)}`);
    const linha = atual as { id: string; status_envio: string | null; conversa_id: string } | null;
    if (!linha) faltou = true;
    if (linha && jid.tipo === "lid" && jid.digitos) await lidPeloTique(ctx, linha.conversa_id, jid.digitos);
    if (!linha || !statusAvanca(linha.status_envio, u.status)) continue;
    const { error: erroUpdate } = await ctx.svc.from("whatsapp_mensagem")
      .update({ status_envio: u.status }).eq("id", linha.id);
    if (erroUpdate) throw new Error(`status não gravado: ${paraOLog(erroUpdate)}`);
  }
  if (faltou) semAlvo(ctx, "do tique");
}

/** A conversa da mensagem do tique, com o lid que faltava (uma leitura por
 *  conversa por rodada: o tique chega em rajadas). */
async function lidPeloTique(ctx: Contexto, conversaId: string, lid: string) {
  const marca = `tique:${conversaId}`;
  if (ctx.duplicadas.has(marca)) return;
  ctx.duplicadas.add(marca);
  const { data, error } = await ctx.svc.from("whatsapp_conversa").select("id, lid").eq("id", conversaId).maybeSingle();
  if (error) {
    console.error("whatsapp-entrada: conversa do tique não lida:", paraOLog(error));
    return;
  }
  if (data && !(data as Conversa).lid) await aprenderLid(ctx, data as Conversa, lid);
}

/** O lid pelo aviso de leitura da mensagem do cliente: a conversa é a da
 *  mensagem (o número e o lado amarram). Os avisos chegam em rajada, um por
 *  mensagem lida: um lid é procurado uma vez por rodada. Nunca derruba o
 *  evento. */
async function lidPelaLeitura(ctx: Contexto, waId: string, lid: string) {
  const marca = `leitura:${lid}`;
  if (ctx.duplicadas.has(marca)) return;
  const { data, error } = await ctx.svc.from("whatsapp_mensagem").select("conversa_id")
    .eq("numero_id", ctx.numero.id).eq("de_mim", false).eq("wa_id", waId).maybeSingle();
  if (error) {
    console.error("whatsapp-entrada: mensagem do aviso de leitura não lida:", paraOLog(error));
    return;
  }
  const conversaId = (data as { conversa_id: string } | null)?.conversa_id;
  if (!conversaId) return;
  ctx.duplicadas.add(marca);
  await lidPeloTique(ctx, conversaId, lid);
}

// ── A conexão ─────────────────────────────────────────────────────────────

/** O número como está agora (outro evento da mesma rodada pode ter mudado). */
async function numeroAtual(ctx: Contexto): Promise<Numero | null> {
  const { data, error } = await ctx.svc.from("whatsapp_numero").select(COLUNAS_DO_NUMERO)
    .eq("id", ctx.numero.id).maybeSingle();
  if (error) throw new Error(`número não lido: ${paraOLog(error)}`);
  return (data as Numero | null) ?? null;
}

/** Evento que chegou antes da última mudança de status não desfaz a mudança
 *  (a fila pode processar fora de ordem). A hora é a de chegada aqui, no
 *  relógio do Supabase: o date_time da Evolution sai no fuso da VPS. */
function eventoVelho(ctx: Contexto, numero: Numero): boolean {
  return !!numero.status_em && new Date(ctx.linha.recebido_em).getTime() < new Date(numero.status_em).getTime();
}

async function atualizarNumero(ctx: Contexto, campos: Obj) {
  const { error } = await ctx.svc.from("whatsapp_numero").update(campos).eq("id", ctx.numero.id);
  if (error) throw new Error(`número não atualizado: ${paraOLog(error)}`);
}

/** As origens do registro que abrem e fecham a janela do botão "Trocar de
 *  número" (ver trocaPeloBotao). A mesma lista está na whatsapp-instancia. */
const ORIGENS_DA_TROCA = ["trocar_numero", "troca_de_numero", "troca_desfeita"];

/**
 * A troca que passou pelo botão "Trocar de número" já tem o checklist do
 * número novo (a trocar_numero zerou o aceite e a tela só mostra o QR depois
 * de a pessoa confirmar de novo); a que aparece sem o botão (alguém
 * desconectou e leu o QR com outro celular) não. Quem diz qual foi é o
 * registro: é a do botão quando o último registro de troca é o trocar_numero.
 * A janela fecha com a troca_de_numero (o celular novo conectou) ou com a
 * troca_desfeita (o mesmo celular conectou de novo, ver fecharTrocaDesfeita).
 * Sem conseguir ler o registro, conta como sem o botão (pedir o checklist de
 * novo custa um clique). A mesma regra está na whatsapp-instancia.
 */
async function trocaPeloBotao(ctx: Contexto, numero: Numero): Promise<boolean> {
  return (await ultimaTroca(ctx, numero))?.origem === "trocar_numero";
}

/** O último registro de troca do número (ver trocaPeloBotao). Nulo sem
 *  registro ou sem conseguir ler (vai para o log). */
async function ultimaTroca(ctx: Contexto, numero: Numero): Promise<{ origem: string; criado_em: string } | null> {
  const { data, error } = await ctx.svc.from("whatsapp_registro").select("origem, criado_em")
    .eq("empresa_id", numero.empresa_id).eq("numero_id", numero.id).eq("tipo", "acao")
    .in("origem", ORIGENS_DA_TROCA)
    .order("criado_em", { ascending: false }).order("id", { ascending: false }).limit(1);
  if (error) {
    console.error("whatsapp-entrada: registro não lido:", paraOLog(error));
    return null;
  }
  return (data as Array<{ origem: string; criado_em: string }> | null)?.[0] ?? null;
}

/**
 * O mesmo número conectou com a janela do botão aberta (a pessoa clicou em
 * "Trocar de número", confirmou o checklist e leu o QR com o mesmo celular):
 * a janela fecha com o registro troca_desfeita. Sem isso, o trocar_numero
 * seguia como o último registro de troca para sempre e o outro número
 * conectado sem o botão semanas depois herdava o checklist. Só o open que
 * chegou depois do trocar_numero fecha: o open de antes do botão, repetido
 * pela fila, não é a pessoa desistindo. A whatsapp-instancia faz o mesmo no
 * status e no vigia: as duas podem gravar juntas, e a linha a mais não muda
 * nada (vale o último registro). Sem conseguir ler o registro, não grava.
 */
async function fecharTrocaDesfeita(ctx: Contexto, numero: Numero) {
  const ultima = await ultimaTroca(ctx, numero);
  if (ultima?.origem !== "trocar_numero") return;
  if (!(Date.parse(ctx.linha.recebido_em) > Date.parse(ultima.criado_em))) return;
  await registrar(ctx.svc, numero, "acao", "troca_desfeita", {
    final: finalDoTelefone(numero.telefone),
    por: "conexao",
  });
}

/**
 * O buffet conectou outro número (ou o primeiro): o gravado passa a ser o
 * conectado. O update só vale se o gravado ainda é o que foi lido: a tela
 * (status) e o vigia também gravam a troca, e ela vai para o registro uma vez
 * só. O registro guarda só os 4 últimos dígitos de cada número.
 *   A troca sem o botão zera o checklist no mesmo update: o número continua
 * conectado (nada é derrubado) e fica com o checklist pendente. O primeiro
 * número não zera nada (o checklist acabou de ser aceito para ele). A troca
 * com o checklist que já estava pendente não tem o que zerar: o registro diz
 * isso (checklist_ja_pendente), para não parecer uma troca pelo botão.
 */
async function trocarNumeroGravado(ctx: Contexto, numero: Numero, conectado: string) {
  const pendente = !numero.checklist_aceito_em;
  const zerar = !!numero.telefone && !pendente && !(await trocaPeloBotao(ctx, numero));
  const campos: Obj = {
    telefone: conectado,
    ...(zerar ? { checklist_aceito_em: null, checklist_aceito_por: null } : {}),
  };
  let q = ctx.svc.from("whatsapp_numero").update(campos).eq("id", numero.id);
  q = numero.telefone ? q.eq("telefone", numero.telefone) : q.is("telefone", null);
  const { data, error } = await q.select("id");
  if (error) throw new Error(`número não atualizado: ${paraOLog(error)}`);
  if (!data?.length || !numero.telefone) return;
  await registrar(ctx.svc, numero, "acao", "troca_de_numero", {
    final_anterior: finalDoTelefone(numero.telefone),
    final_novo: finalDoTelefone(conectado),
    por: "conexao",
    checklist_zerado: zerar,
    ...(pendente ? { checklist_ja_pendente: true } : {}),
  });
}

async function processarConexao(ctx: Contexto, data: unknown) {
  const c = extrairConexao(data);
  if (!c.status) return;
  const numero = await numeroAtual(ctx);
  if (!numero || eventoVelho(ctx, numero)) return;

  // O número pareado que caiu e está voltando sozinho manda connecting: não é
  // "aguardando o QR" (ver MOTIVO_RECONECTANDO). Continua conectado, com o
  // motivo, até vir o open; se não voltar, o vigia acha a queda e religa.
  if (c.status === "aguardando_qr" && numero.status === "conectado") {
    if (numero.status_motivo !== MOTIVO_RECONECTANDO) await atualizarNumero(ctx, { status_motivo: MOTIVO_RECONECTANDO });
    return;
  }

  const campos: Obj = {};
  if (c.status === "conectado") {
    if (c.nomePerfil) campos.nome_perfil = c.nomePerfil;
    // Sem trava desde 01/10/2026: outro número conectado vira o número do
    // buffet. Sem o número no evento, quem confere é o status da tela ou o vigia.
    const comparacao = compararNumero(numero.telefone, c.telefone);
    if (comparacao === "primeiro" || comparacao === "outro") await trocarNumeroGravado(ctx, numero, c.telefone!);
    else if (comparacao === "mesmo") await fecharTrocaDesfeita(ctx, numero);
  }
  // A queda que a troca de número pede (o logout) não apaga o motivo da troca.
  let motivo = c.motivo;
  if (c.status === "desconectado" && numero.status === "desconectado" && numero.status_motivo === MOTIVO_TROCA_DE_NUMERO) {
    motivo = MOTIVO_TROCA_DE_NUMERO;
  }

  const mudou = c.status !== numero.status;
  if (!mudou && motivo === numero.status_motivo && !Object.keys(campos).length) return;
  await atualizarNumero(ctx, {
    ...campos,
    status: c.status,
    status_motivo: motivo,
    ...(mudou ? { status_em: ctx.linha.recebido_em } : {}),
  });
}

/** QRCODE_UPDATED: o número está esperando a leitura. O QR não é guardado. */
async function processarQr(ctx: Contexto, data: unknown) {
  // Sem QR no evento é o "limite de QR atingido": quem conta é o
  // CONNECTION_UPDATE refused que vem junto.
  if (!obj(data).tem_qr) return;
  const numero = await numeroAtual(ctx);
  if (!numero || eventoVelho(ctx, numero)) return;
  if (["conectado", "aguardando_qr"].includes(numero.status)) return;
  await atualizarNumero(ctx, { status: "aguardando_qr", status_motivo: null, status_em: ctx.linha.recebido_em });
}

// ── O histórico ao conectar ───────────────────────────────────────────────

/**
 * O contato de um item da sincronização. Lê o item reduzido na porta e
 * também o inteiro (a linha que entrou na fila antes da decisão de
 * 05/10/2026): os dois dão o mesmo. No CHATS_SET, doCliente false: como
 * antes, o nome da conversa só batiza a conversa que nasce e não troca nem
 * completa o de uma que já existe.
 */
function contatoDoHistorico(evento: string, raw: unknown) {
  if (evento === "CHATS_SET") {
    const c = chatDoHistorico(raw);
    return c && { jid: c.remoteJid, jidAlt: c.remoteJidAlt, nome: c.name, doCliente: false, quando: null };
  }
  const m = itemDoHistorico(raw);
  return m && {
    jid: m.key.remoteJid, jidAlt: m.key.remoteJidAlt, nome: m.pushName, doCliente: !m.key.fromMe,
    quando: numeroDoTimestamp(m.messageTimestamp),
  };
}

/**
 * MESSAGES_SET e CHATS_SET (a sincronização ao conectar). Decisão do dono
 * (05/10/2026): nenhuma mensagem antiga entra no Regra+. Cada item só anota
 * que o contato já conversava com o buffet: a conversa nasce vazia com
 * existia_antes (a lista da tela esconde conversa sem mensagem) ou, se já
 * existe, ganha a marca e o lid e o telefone que faltavam (e o nome, só pelo
 * MESSAGES_SET: o CHATS_SET só batiza a conversa que nasce). Nada de
 * mensagem, arquivo, segredo ou foto daqui.
 *   O contato só pelo lid não cria conversa: a sincronização manda o contato
 * só pelo @lid e a mensagem ao vivo chega já trocada para o telefone (a
 * Evolution 2.3.7 troca o @lid pelo número); criar pelo lid dava duas
 * conversas da mesma pessoa, uma com 15 dígitos que não são telefone. Ele só
 * marca a conversa que já tem aquele lid; o resto vai contado no registro
 * (historico_so_lid), um por pedaço da fila. LIMITE (conexão real de
 * 05/10/2026): 135 conversas marcadas, mas 883 contatos do CHATS_SET e os
 * 2.844 itens do MESSAGES_SET vieram só pelo lid, então existia_antes falso
 * não garante cliente novo (ver docs/CENTRAL-DE-CONVERSAS.md antes do robô).
 *   A mensagem do MESSAGES_SET mandada depois da conexão não marca: a
 * sincronização leva minutos (05/10/2026: 4 minutos) e o cliente novo que
 * escreve nesse meio tempo pode cair num pedaço posterior. A conexão é a
 * última mudança de status do número (status_em: o open, ou o QR logo antes
 * dele); a mensagem mesma entra pelo MESSAGES_UPSERT. Sem a hora, marca como
 * antes. O CHATS_SET não traz hora.
 */
async function processarHistorico(ctx: Contexto, data: unknown) {
  let soComLid = 0;
  const conectouEm = ctx.numero.status_em ? Date.parse(ctx.numero.status_em) : NaN;
  for (const raw of itensDoEvento(data)) {
    noTempo(ctx);
    const item = contatoDoHistorico(ctx.linha.evento, raw);
    const contato = item ? contatoDoJid(item.jid, item.jidAlt) : null;
    if (!item || !contato) continue;
    if (item.quando && Number.isFinite(conectouEm) && item.quando.getTime() > conectouEm) continue;
    const conversa = await conversaDoContato(ctx, contato, {
      jid: item.jid, nome: item.nome, doCliente: item.doCliente, historico: true, criar: !!contato.telefone,
    });
    if (!conversa) soComLid++;
  }
  if (soComLid) {
    await registrar(ctx.svc, ctx.numero, "acao", "historico_so_lid", { evento: ctx.linha.evento, puladas: soComLid });
  }
}

// ── A porta ───────────────────────────────────────────────────────────────

Deno.serve(async (req) => {
  const inicio = Date.now();
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  // GET é o "estou vivo": não grava nada e não confirma segredo nenhum.
  if (req.method === "GET") return json({ ok: true, servico: "whatsapp-entrada", aceita: "POST" });
  if (req.method !== "POST") return json({ ok: false, erro: "Método não suportado" }, 405);

  try {
    const svc = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
      { auth: { persistSession: false, autoRefreshToken: false } },
    );

    // ── O agendador ─────────────────────────────────────────────────────
    const segredoDaFila = req.headers.get("x-fila-secret");
    if (segredoDaFila !== null) {
      const esperado = Deno.env.get("WHATSAPP_FILA_SECRET") ?? "";
      if (!esperado) return json({ ok: false, erro: "WHATSAPP_FILA_SECRET não configurado" }, 503);
      if (!segredoConfere(segredoDaFila, esperado)) return json({ ok: false, erro: "Não autorizado" }, 401);
      const conta = await processarFila(svc, evoDoAmbiente(), inicio);
      console.log(
        `whatsapp-entrada: fila, ${conta.processados} processados, ${conta.falharam} falharam, ` +
        `${conta.ocupados} ocupados, ${conta.adiados} adiados`,
      );
      return json({ ok: true, ...conta });
    }

    // ── A Evolution ─────────────────────────────────────────────────────
    const corpo = obj(await req.json().catch(() => ({})));
    const instancia = typeof corpo.instance === "string" ? corpo.instance : "";
    const numero = await numeroDoSegredo(svc, instancia, req.headers.get("x-r3-segredo") ?? "");
    if (!numero) return json({ ok: false, erro: "Não autorizado" }, 401);

    const evento = nomeDoEvento(corpo.event);
    // O protocolo interno do WhatsApp (chaves do aparelho, aviso de
    // histórico) não é conversa e não fica guardado nem na fila.
    const limpo = semRuido(evento, corpo.data ?? null);
    if (limpo.descartar) return json({ ok: true, ignorado: true });
    const podado = podarCorpo(corpo, evento, limpo.data);
    // A sincronização sem nenhum contato (só grupo, canal, status) não tem o
    // que anotar: nem entra na fila.
    if (ehHistorico(evento) && !itensDoEvento(podado.data).length) return json({ ok: true, ignorado: true });
    const novas = await Promise.all(corposDaFila(evento, podado).map(async (c) => ({
      numero_id: numero.id,
      instance_name: numero.instance_name,
      evento,
      chave: await chaveDaEntrada(evento, c),
      corpo: c,
    })));

    const { data, error } = await svc.from("whatsapp_entrada")
      .upsert(novas, { onConflict: "instance_name,evento,chave", ignoreDuplicates: true })
      .select(COLUNAS_DA_FILA);
    if (error) {
      // Falha nossa antes de gravar: 500 para a Evolution repetir.
      console.error("whatsapp-entrada: evento não gravado:", paraOLog(error));
      return json({ ok: false, erro: "não foi possível registrar" }, 500);
    }

    const gravadas = ((data ?? []) as LinhaDaFila[]).sort((a, b) => a.id - b.id);
    if (gravadas.length) {
      // Daqui em diante nada muda a resposta: o erro fica na fila.
      EdgeRuntime.waitUntil(
        processarNaHora(svc, numero, gravadas, inicio)
          .catch((e) => console.error("whatsapp-entrada: processamento:", paraOLog(e))),
      );
    }
    return json({ ok: true, duplicado: !gravadas.length });
  } catch (e) {
    console.error("whatsapp-entrada:", paraOLog(e));
    return json({ ok: false, erro: "erro interno" }, 500);
  }
});
