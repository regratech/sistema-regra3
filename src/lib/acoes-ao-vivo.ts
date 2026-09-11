// Quando é seguro deixar um aviso do servidor mexer na tela.
//
// O aviso em si (Realtime do Supabase) chega quando quiser: outra aba do mesmo
// usuário mudou um status, o colega arrastou um cartão, o administrador
// propagou uma trava para cem ações de uma vez. Este arquivo não escuta nada —
// ele só responde à pergunta "posso atualizar agora?", que é a parte que tem
// regra de negócio e dá para testar sem servidor nem navegador.
//
// O PERIGO: as duas telas de detalhe copiam o resultado da consulta para
// estado local. Buscar de novo no meio de uma digitação faz o texto do servidor
// (ainda sem as últimas teclas) sobrescrever o que a pessoa está escrevendo —
// é o mesmo "a nota some enquanto digito" que já custou uma correção. Um campo
// só chega ao banco 600ms depois da última tecla; nessa janela o texto existe
// SÓ na tela, e quem atualizar a tela apaga.
//
// A REGRA, então: aviso não interrompe quem está escrevendo. Ele espera a
// pessoa parar. Nada se perde — o aviso fica pendente e sai logo depois.
//
// Repare no que NÃO está aqui: não filtramos o eco da própria tela. Dava para
// guardar os ids que este navegador acabou de gravar e ignorá-los por alguns
// segundos, economizando uma busca por edição. Mas se o colega mexesse na MESMA
// ação dentro dessa janela, o aviso dele seria descartado junto e a tela ficaria
// velha sem ninguém perceber — justamente o defeito que o realtime veio curar.
// A rajada abaixo já junta as edições em lote; a busca extra é barata, o aviso
// perdido não é.

/**
 * Folga depois da última tecla para considerar que a pessoa parou de escrever.
 *
 * Tem de ser MAIOR que os 600ms de folga da gravação: quando estes 2,5s
 * vencem, o que foi digitado já está no banco há quase dois segundos, então
 * buscar de novo traz o texto certo em vez de apagá-lo.
 */
export const FOLGA_DIGITACAO_MS = 2500;

/** Espera para juntar uma rajada de avisos numa atualização só. */
export const ESPERA_RAJADA_MS = 500;

/**
 * Teto da espera. Sem ele, um fluxo contínuo de avisos (uma propagação do
 * administrador mexendo em centenas de linhas) empurraria a atualização para
 * sempre, um aviso de cada vez, e a tela nunca se corrigiria.
 */
export const TETO_RAJADA_MS = 3000;

let ultimaTecla = 0;

/**
 * "Alguém está escrevendo agora."
 *
 * Chamada pelos campos de texto que gravam com folga. É de propósito uma marca
 * global e não um estado de componente: quem precisa saber é o ouvinte do
 * Realtime, que vive fora da árvore da tela e não faz ideia de quais campos
 * existem nela.
 */
export function marcarDigitacao(agora: number = Date.now()): void {
  ultimaTecla = agora;
}

/** Ainda dentro da janela em que o texto pode existir só na tela. */
export function digitandoAgora(agora: number = Date.now()): boolean {
  return ultimaTecla > 0 && agora - ultimaTecla < FOLGA_DIGITACAO_MS;
}

/** Limpa a marca. Serve aos testes e ao desmontar do ouvinte. */
export function esquecerDigitacao(): void {
  ultimaTecla = 0;
}

/**
 * Quanto esperar antes de atualizar, contando desde o começo da rajada.
 *
 * Cada aviso novo reinicia a espera curta (para juntar o lote), mas nunca
 * empurra além do teto.
 */
export function esperaDaRajada(desdeMs: number): number {
  return Math.max(0, Math.min(ESPERA_RAJADA_MS, TETO_RAJADA_MS - desdeMs));
}
