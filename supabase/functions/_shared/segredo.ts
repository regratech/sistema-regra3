// Segredos das Edge Functions da central de conversas: comparar, guardar em
// hash e gerar.
//
// CÓDIGO PURO: só Web Crypto e TextEncoder, que existem no Deno, no navegador
// e no Node. Roda na função e no vitest sem cópia.
//
// Por que o segredo do webhook vai para o banco só como hash: quem lê a tabela
// (um backup, um SQL Editor aberto) não consegue se passar pela Evolution. O
// valor de verdade existe só na memória da whatsapp-instancia, no instante em
// que ela configura o webhook e na configuração da própria Evolution.

/** Comparação em tempo constante: o tempo de resposta não pode dizer em qual
 *  caractere o segredo divergiu. Comprimento diferente retorna cedo; o tamanho
 *  do segredo não é informação útil para quem chuta. (Trazida da
 *  agente-whatsapp, a mesma do guru-webhook e da email-fila.) */
export function segredoConfere(recebido: string, esperado: string): boolean {
  const enc = new TextEncoder();
  const a = enc.encode(String(recebido ?? ""));
  const b = enc.encode(String(esperado ?? ""));
  if (a.length !== b.length) return false;
  let diferenca = 0;
  for (let i = 0; i < a.length; i++) diferenca |= a[i] ^ b[i];
  return diferenca === 0;
}

const hex = (bytes: Uint8Array) => [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");

/** SHA-256 do texto, em hexadecimal minúsculo (64 caracteres). */
export async function sha256Hex(valor: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(valor));
  return hex(new Uint8Array(buf));
}

/** Segredo novo: 32 bytes aleatórios em hexadecimal (64 caracteres). */
export function segredoNovo(): string {
  return hex(crypto.getRandomValues(new Uint8Array(32)));
}
