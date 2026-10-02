// Abrir um arquivo do bucket fechado numa aba nova, também no iPhone.
//
// O Safari do iPhone só deixa abrir aba nova dentro do próprio toque: depois
// de esperar a URL assinada, o window.open vira "pop-up" e é bloqueado (pedido
// do dono, 29/09/2026: "corrige o do iPhone nos dois lugares"). Então a aba
// abre já, em branco, no toque, e só recebe o endereço quando a URL chega. O
// opener é cortado antes de navegar: a página aberta não alcança a do sistema.
//
// Serve a ficha de documentos (Documentos.tsx) e os anexos do histórico
// (HistoricoDoNegocio.tsx).

/** O navegador não abriu a aba nem no toque. Quem chama oferece um botão, que é outro toque. */
export class AbaBloqueada extends Error {
  constructor(public readonly url: string) {
    super('O navegador bloqueou a aba nova');
    this.name = 'AbaBloqueada';
  }
}

/**
 * Abre a aba no toque e aponta para o arquivo quando `obterUrl` responder.
 * Chame direto no clique, sem `await` antes. Se a URL falhar, a aba em branco
 * fecha e o erro sobe; se a aba não abriu, sobe `AbaBloqueada` com a URL.
 */
export async function abrirEmNovaAba(obterUrl: () => Promise<string>): Promise<void> {
  const aba = window.open('', '_blank');
  if (aba) {
    try {
      aba.opener = null;
      aba.document.title = 'Abrindo o arquivo…';
      aba.document.body.textContent = 'Abrindo o arquivo…';
    } catch {
      // Navegador que não deixa mexer na aba em branco: ela só fica vazia até carregar.
    }
  }

  let url: string;
  try {
    url = await obterUrl();
  } catch (e) {
    aba?.close();
    throw e;
  }

  if (aba && !aba.closed) {
    aba.location.href = url;
    return;
  }
  throw new AbaBloqueada(url);
}
