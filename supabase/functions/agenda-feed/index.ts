// Edge Function: agenda-feed
//
// A AGENDA DO CELULAR BUSCA AQUI. A pessoa gera o link em Comercial, Agenda,
// "Ligar no celular" (RPC crm_agenda_link_gerar) e assina na agenda do iPhone,
// do Google ou do Outlook. Esse aplicativo pede este endereço de tempos em
// tempos e recebe um arquivo .ics com os compromissos em que a pessoa é
// responsável ou participa. Só de ida: nada volta do celular para o Regra+.
//
//   GET /functions/v1/agenda-feed/<token>.ics
//
// PUBLICAR COM verify_jwt = false (está no supabase/config.toml). A agenda do
// celular não manda JWT nem cabeçalho nenhum: a porta é o TOKEN no fim do
// caminho, 32 bytes aleatórios em base64url (43 caracteres). O banco guarda só
// o sha256 dele; esta função calcula o hash e pergunta à RPC
// crm_agenda_feed_ler, que só a chave de serviço pode chamar.
//
// AS RESPOSTAS:
//   token fora do formato ou desconhecido ... 404 com corpo fixo, sem ir ao
//                                             banco quando o formato já não serve
//   link desligado ou trocado (revogado) .... 200 com calendário VAZIO: o celular
//   conta sem acesso ao CRM (sem_acesso) .... apaga o que tinha na agenda assinada
//                                             na próxima busca, em vez de guardar
//                                             para sempre a última versão
//   ok ...................................... 200 com o calendário
//   If-None-Match igual ao ETag ............. 304 sem corpo
//   método que não é GET nem HEAD ........... 405
//   erro do banco ........................... 503 com Retry-After (o celular
//                                             tenta de novo e mantém o que tinha)
//
// O ETag é o sha256 do arquivo SEM as linhas DTSTAMP (que levam a hora da
// busca e mudariam sempre). É fraco (W/) porque o corpo muda no carimbo.
//
// O QUE NUNCA VAI PARA O LOG: req.url, o caminho, o token e o hash. Quem tem o
// endereço lê a agenda da pessoa, e log é lido por mais gente do que devia.
// Só a situação e a quantidade de compromissos.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import {
  calendarioDoFeed,
  etagConfere,
  type LinhaDoFeed,
  semCarimbo,
  sha256Hex,
  tokenDoCaminho,
  tokenTemFormato,
} from "../_shared/ics.ts";

const NAO_ENCONTRADO = "Link de agenda não encontrado.\n";
const INDISPONIVEL = "Agenda indisponível agora. Tente de novo mais tarde.\n";

const BASE = {
  "X-Robots-Tag": "noindex, nofollow",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
};

// No HEAD o corpo não vai, então o tamanho segue à mão. No GET quem calcula é
// o servidor (que pode comprimir e mudar o tamanho).
const tamanhoNoHead = (req: Request, texto: string): Record<string, string> =>
  req.method === "HEAD" ? { "Content-Length": String(new TextEncoder().encode(texto).length) } : {};

function textoSimples(req: Request, corpo: string, status: number, extra: Record<string, string> = {}): Response {
  return new Response(req.method === "HEAD" ? null : corpo, {
    status,
    headers: {
      ...BASE,
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
      ...tamanhoNoHead(req, corpo),
      ...extra,
    },
  });
}

Deno.serve(async (req) => {
  try {
    return await atender(req);
  } catch (e) {
    const err = e as Error;
    console.error("agenda-feed: erro inesperado:", `${err?.name ?? "Erro"}`);
    return textoSimples(req, INDISPONIVEL, 503, { "Retry-After": "600" });
  }
});

async function atender(req: Request): Promise<Response> {
  if (req.method !== "GET" && req.method !== "HEAD") {
    return textoSimples(req, "Método não suportado.\n", 405, { Allow: "GET, HEAD" });
  }

  // 1. O token, conferido antes de qualquer ida ao banco.
  const token = tokenDoCaminho(new URL(req.url).pathname);
  if (!tokenTemFormato(token)) return textoSimples(req, NAO_ENCONTRADO, 404);

  // 2. O banco decide pela situação do link e devolve os compromissos.
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await admin.rpc("crm_agenda_feed_ler", { _token_hash: await sha256Hex(token) });
  if (error) {
    // Só o código: a mensagem do banco não cita o token, mas não custa nada.
    console.error("agenda-feed: leitura falhou:", error.code ?? "sem código");
    return textoSimples(req, INDISPONIVEL, 503, { "Retry-After": "600" });
  }

  const { situacao, eventos, texto } = calendarioDoFeed((data ?? []) as LinhaDoFeed[], new Date());
  if (situacao === "desconhecido") {
    console.log("agenda-feed: desconhecido");
    return textoSimples(req, NAO_ENCONTRADO, 404);
  }

  // 3. A resposta, com ETag para o celular não baixar o mesmo arquivo de novo.
  const etag = `W/"${(await sha256Hex(semCarimbo(texto))).slice(0, 32)}"`;
  const cabecalhos: Record<string, string> = {
    ...BASE,
    "Cache-Control": "private, max-age=300",
    ETag: etag,
  };
  if (etagConfere(req.headers.get("If-None-Match"), etag)) {
    console.log(`agenda-feed: ${situacao}, sem mudança`);
    return new Response(null, { status: 304, headers: cabecalhos });
  }

  console.log(`agenda-feed: ${situacao}, ${eventos} compromissos`);
  return new Response(req.method === "HEAD" ? null : texto, {
    status: 200,
    headers: {
      ...cabecalhos,
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'inline; filename="regra-agenda.ics"',
      ...tamanhoNoHead(req, texto),
    },
  });
}
