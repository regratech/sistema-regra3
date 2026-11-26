// As fotos e os vídeos dos produtos no Regra+ (o `comAbaNasMidias`/`naApiDestaLoja` das Encomendas). O navegador pede
// o arquivo sem o token (é uma <img> ou um <video>), e o servidor acha a loja pelo caminho do endereço
// (`/<caminho da loja>/api/midia/:id`): por isso o endereço completo da loja. A imagem da embalagem e o comprovante
// são protegidos: vêm pela ponte, com o token, como blob (`useImagemProtegida`).
import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import type { Midia } from '@/encomendas/dominio/produtos';
import { ENDERECO_DAS_ENCOMENDAS, enderecoDaLojaDaEntrada } from './api';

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
