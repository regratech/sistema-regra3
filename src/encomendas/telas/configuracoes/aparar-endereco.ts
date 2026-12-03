import type { Endereco } from '@/encomendas/dominio/contas';

/** Cada campo do endereço sem os espaços das pontas. */
export const apararEndereco = (e: Endereco) =>
  Object.fromEntries(Object.entries(e).map(([campo, texto]) => [campo, typeof texto === 'string' ? texto.trim() : texto])) as unknown as Endereco;
