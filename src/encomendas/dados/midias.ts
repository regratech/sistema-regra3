// As fotos e os vídeos dos produtos no Regra+ (o `comAbaNasMidias`/`naApiDestaLoja` das Encomendas). O navegador pede
// o arquivo sem o token (é uma <img> ou um <video>), e o servidor acha a loja pelo caminho do endereço
// (`/<caminho da loja>/api/midia/:id`): por isso o endereço completo da loja. A imagem da embalagem e o comprovante
// são protegidos: vêm pela ponte, com o token, como blob (`useImagemProtegida`).
import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import type { Midia } from '@/encomendas/dominio/produtos';
import { chamarEncomendas, ENDERECO_DAS_ENCOMENDAS, enderecoDaLojaDaEntrada, ErroDasEncomendas, MENSAGEM_SESSAO_TERMINOU } from './api';

/**
 * O caminho da loja no `loja.endereco` da entrada: o que vem depois da primeira barra, sem as barras das pontas
 * ('menu.festasalva.com.br/festa-salva' e 'https://menu.festasalva.com.br/festa-salva' → 'festa-salva'). Sem barra: ''.
 */
export function caminhoDaLojaDe(endereco: string): string {
  const semProtocolo = endereco.trim().replace(/^[a-z][a-z0-9+.-]*:\/\//i, '');
  const barra = semProtocolo.indexOf('/');
  return barra < 0 ? '' : semProtocolo.slice(barra + 1).replace(/^\/+|\/+$/g, '');
}

/**
 * Um caminho `/api/midia/...` que o servidor mandou, no endereço completo da loja da entrada:
 * `/api/midia/abc` → `https://menu.festasalva.com.br/festa-salva/api/midia/abc`. Antes de a entrada chegar (ou depois
 * de uma recusa) o caminho fica como veio: a <img> não acha nada, mas nunca pede o arquivo a outra loja. As telas
 * ficam dentro do LayoutDasEncomendas, que só abre com a entrada lida, e o `chamarRepositorio` lê a entrada antes de
 * reescrever uma resposta com mídia.
 */
export function enderecoDaMidia(caminho: string): string {
  return enderecoDaMidiaNaLoja(caminho, enderecoDaLojaDaEntrada());
}

/**
 * De onde a tela carrega a foto ou o vídeo do produto (o `enderecoDaMidia` de lib/midia.ts das Encomendas): o arquivo
 * recém-escolhido (ainda no rascunho) vem do próprio conteúdo; o guardado (o servidor devolve só `{ id, tipo,
 * miniatura? }`) vem de `/api/midia/:id` no endereço completo da loja da entrada.
 */
export function enderecoDaMidiaDoProduto(m: Midia): string {
  return m.conteudo ?? enderecoDaMidia(`/api/midia/${encodeURIComponent(m.id)}`);
}

/** O mesmo, com o `loja.endereco` dado (o `chamarRepositorio` passa o da entrada do usuário da sessão). */
export function enderecoDaMidiaNaLoja(caminho: string, endereco: string | undefined): string {
  if (endereco === undefined) return caminho;
  const loja = caminhoDaLojaDe(endereco);
  return `${ENDERECO_DAS_ENCOMENDAS}${loja ? `/${loja}` : ''}${caminho}`;
}

/**
 * Uma imagem protegida (a da embalagem: só ADM e leitura da loja) para a <img>: buscada pela ponte com o token (como o
 * comprovante, `comprovante.ts`), vira um `blob:`, liberado ao desmontar ou ao trocar de caminho. A imagem recém-escolhida
 * (data URL, ainda não gravada) aparece como está. Sem caminho, recusada ou com falha: `undefined` (nada aparece).
 */
export function useImagemProtegida(caminho: string | undefined): string | undefined {
  const protegida = !!caminho && caminho.startsWith('/api/');
  const [carregada, setCarregada] = useState<{ caminho: string; url: string }>();
  useEffect(() => {
    if (!protegida || !caminho) return;
    let viva = true;
    let url: string | undefined;
    void (async () => {
      try {
        const { data } = await supabase.auth.getSession();
        const token = data?.session?.access_token;
        if (!token || !viva) return;
        const resposta = await fetch(ENDERECO_DAS_ENCOMENDAS + caminho, { credentials: 'omit', headers: { Authorization: `Bearer ${token}` } });
        if (!resposta.ok || !viva) return;
        const arquivo = await resposta.blob();
        if (!viva) return;
        url = URL.createObjectURL(arquivo);
        setCarregada({ caminho, url });
      } catch {
        // sem imagem: a tela mostra o lugar vazio
      }
    })();
    return () => {
      viva = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [caminho, protegida]);
  if (!caminho) return undefined;
  if (!protegida) return caminho;
  return carregada?.caminho === caminho ? carregada.url : undefined;
}

export const MENSAGEM_ARQUIVO_NAO_BAIXOU = 'Não foi possível baixar o arquivo.'; // TEXTO NOVO

/** O arquivo de uma rota protegida, buscado com o token (o `fetch` segue o redirecionamento para o endereço assinado). */
async function buscarArquivoProtegido(caminho: string): Promise<Blob> {
  const { data } = await supabase.auth.getSession();
  const token = data?.session?.access_token;
  if (!token) throw new ErroDasEncomendas(MENSAGEM_SESSAO_TERMINOU, 401);
  let resposta: Response;
  try {
    resposta = await fetch(ENDERECO_DAS_ENCOMENDAS + caminho, { credentials: 'omit', headers: { Authorization: `Bearer ${token}` } });
    if (resposta.ok) return await resposta.blob();
  } catch {
    throw new ErroDasEncomendas(MENSAGEM_ARQUIVO_NAO_BAIXOU, 0);
  }
  if (resposta.status === 401) throw new ErroDasEncomendas(MENSAGEM_SESSAO_TERMINOU, 401);
  // a recusa de regra traz o texto do servidor; o erro interno, o da tela
  const corpo = resposta.status < 500 ? ((await resposta.json().catch(() => null)) as { erro?: unknown } | null) : null;
  throw new ErroDasEncomendas(typeof corpo?.erro === 'string' && corpo.erro ? corpo.erro : MENSAGEM_ARQUIVO_NAO_BAIXOU, resposta.status);
}

/**
 * Uma foto ou um vídeo protegido (os modelos do Festa salva, os anexos dos avisos) para a <img> ou o <video>: pede
 * `<caminho>?endereco=1`; com o endereço assinado, usa ele (o vídeo toca aos pedaços, sem o token); sem ele (o servidor
 * local), busca o arquivo com o token e vira um `blob:`, liberado ao desmontar ou ao trocar de caminho. Recusado, apagado
 * ou sem conexão: `falhou`. Enquanto carrega e sem caminho: nem endereço nem falha. O endereço assinado vale 1 hora:
 * outra `tentativa` (o número mudou) pede um endereço novo para o mesmo arquivo.
 */
export function useArquivoProtegido(caminho: string | undefined, tentativa = 0): { url?: string; falhou: boolean } {
  const [lido, setLido] = useState<{ caminho: string; tentativa: number; url?: string; falhou: boolean }>();
  useEffect(() => {
    if (!caminho) return;
    let vivo = true;
    let blob: string | undefined;
    void (async () => {
      try {
        let { url } = await chamarEncomendas<{ url: string | null }>(`${caminho}?endereco=1`);
        if (!vivo) return;
        if (!url) {
          const arquivo = await buscarArquivoProtegido(caminho);
          if (!vivo) return;
          url = blob = URL.createObjectURL(arquivo);
        }
        setLido({ caminho, tentativa, url, falhou: false });
      } catch {
        if (vivo) setLido({ caminho, tentativa, falhou: true });
      }
    })();
    return () => {
      vivo = false;
      if (blob) URL.revokeObjectURL(blob);
      setLido(undefined); // voltar a este caminho não mostra o endereço já liberado
    };
  }, [caminho, tentativa]);
  if (!caminho || lido?.caminho !== caminho || lido.tentativa !== tentativa) return { falhou: false };
  return { ...(lido.url && { url: lido.url }), falhou: lido.falhou };
}

/**
 * Baixa um arquivo protegido (o PDF de um aviso) com o nome dado. Um link para outro endereço não leva o token nem
 * respeita o nome: o arquivo é buscado aqui e entregue como `blob:`. Falhou: `ErroDasEncomendas`, com o texto para a tela.
 */
export async function baixarArquivoProtegido(caminho: string, nome: string): Promise<void> {
  const url = URL.createObjectURL(await buscarArquivoProtegido(caminho));
  const link = document.createElement('a');
  link.href = url;
  link.download = nome;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
