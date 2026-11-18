import { describe, expect, it } from 'vitest';
import { linkDeContatoComCliente } from '@/encomendas/dominio/aviso-ao-cliente';

describe('contato com o cliente', () => {
  it('"Entrar em contato" abre a conversa com o WhatsApp do cliente, sem mensagem pronta', () => {
    expect(linkDeContatoComCliente('(11) 98765-4321')).toBe('https://wa.me/5511987654321');
    expect(linkDeContatoComCliente('5511987654321')).toBe('https://wa.me/5511987654321');
  });
  it('sem número que sirva, não há link', () => {
    expect(linkDeContatoComCliente('123')).toBeNull();
    expect(linkDeContatoComCliente('')).toBeNull();
  });
});
