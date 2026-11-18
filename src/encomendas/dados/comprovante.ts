// Abrir o comprovante de um pedido a partir do Regra+. O endereço do comprovante exige a sessão do Regra+ (Bearer), e
// uma aba nova não leva o cabeçalho: o arquivo é buscado aqui, com o token, e aberto como um blob.
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { TIPOS_DO_COMPROVANTE } from '@/encomendas/dominio/pedidos';
import { ENDERECO_DAS_ENCOMENDAS, MENSAGEM_SESSAO_TERMINOU } from './api';

const ARQUIVO_INVALIDO = 'Arquivo de comprovante inválido.';
const SEM_POPUP = 'Permita pop-ups para ver o comprovante.';
const NAO_ABRIU = 'Não foi possível abrir o comprovante.'; // TEXTO NOVO

/** A recusa de regra do servidor traz o texto dele (400, 403, 409); a sessão terminada (401) o do Regra+; o resto é genérico. */
async function textoDaFalha(resposta: Response): Promise<string> {
  if (resposta.status === 401) return MENSAGEM_SESSAO_TERMINOU;
  if (![400, 403, 409].includes(resposta.status)) return NAO_ABRIU;
  const corpo = (await resposta.json().catch(() => null)) as { erro?: unknown } | null;
  return typeof corpo?.erro === 'string' && corpo.erro ? corpo.erro : NAO_ABRIU;
}

/**
 * Abre o comprovante do pedido numa nova aba: busca `GET /api/midia/comprovante/:pedidoId` com o token da sessão (o
 * `fetch` segue o redirecionamento para o endereço assinado do armazenamento), vira um blob e abre pelo
 * `URL.createObjectURL`. Só abre os tipos de arquivo de comprovante (imagem ou PDF): qualquer outro é recusado, porque
 * um blob de página abriria dentro do endereço do Regra+. Qualquer falha vira um aviso (toast) e nada abre.
 */
export async function abrirComprovante(pedidoId: string): Promise<void> {
  try {
    const { data } = await supabase.auth.getSession();
    const token = data?.session?.access_token;
    if (!token) return void toast.error(MENSAGEM_SESSAO_TERMINOU);
    const resposta = await fetch(`${ENDERECO_DAS_ENCOMENDAS}/api/midia/comprovante/${encodeURIComponent(pedidoId)}`, {
      credentials: 'omit',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!resposta.ok) return void toast.error(await textoDaFalha(resposta));
    const arquivo = await resposta.blob();
    const tipo = arquivo.type.split(';')[0].trim().toLowerCase();
    if (!TIPOS_DO_COMPROVANTE.includes(tipo)) return void toast.error(ARQUIVO_INVALIDO);
    const url = URL.createObjectURL(new Blob([arquivo], { type: tipo }));
    // sem 'noopener' na chamada: com ele o navegador devolve sempre null e não dá para saber se a janela abriu
    const janela = window.open(url, '_blank');
    if (janela) janela.opener = null;
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    if (!janela) toast.error(SEM_POPUP);
  } catch {
    toast.error(NAO_ABRIU);
  }
}
