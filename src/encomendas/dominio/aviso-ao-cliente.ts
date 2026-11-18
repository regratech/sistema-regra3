import { linkDoWhatsApp } from './pagamentos';

/**
 * Link do wa.me que abre a conversa com o WhatsApp do cliente, sem mensagem pronta; `null` se o número não servir.
 */
export function linkDeContatoComCliente(whatsapp: string): string | null {
  return linkDoWhatsApp(whatsapp, '')?.replace(/\?text=$/, '') ?? null;
}
