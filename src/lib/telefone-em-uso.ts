// O erro do WhatsApp repetido, lido pelas telas.
//
// salvarCliente (crm-store) transforma a recusa do índice único do banco em
// TelefoneJaCadastrado, com o cliente que já tem o número. As telas leem pelo
// NOME do erro, e não por `instanceof`: assim elas não dependem da classe (e o
// teste que troca o crm-store inteiro não precisa recriá-la).
import type { ClienteDoTelefone } from './crm-store';

/**
 * `undefined`: o erro não é de WhatsApp repetido. `null`: é, mas não se sabe
 * de quem é o número. Senão, o cliente que já tem o número.
 */
export function donoDoTelefoneNoErro(e: unknown): ClienteDoTelefone | null | undefined {
  if (!(e instanceof Error) || e.name !== 'TelefoneJaCadastrado') return undefined;
  return (e as Error & { cliente?: ClienteDoTelefone | null }).cliente ?? null;
}
