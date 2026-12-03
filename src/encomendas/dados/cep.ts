import { UFS, type Endereco } from '@/encomendas/dominio/contas';

export type EnderecoDoCep = Pick<Endereco, 'logradouro' | 'bairro' | 'cidade' | 'uf'>;

export const CEP_NAO_ENCONTRADO = 'CEP não encontrado.';

/**
 * Busca o CEP no ViaCEP. Qualquer falha (CEP inexistente, rede, resposta ruim) devolve `null`: a tela mostra
 * "CEP não encontrado" e os campos continuam livres para digitar; a encomenda nunca para por causa disso.
 */
export async function buscarCep(cep: string, fetchFn: typeof fetch = (url) => globalThis.fetch(url)): Promise<EnderecoDoCep | null> {
  const numeros = cep.replace(/\D/g, '');
  if (numeros.length !== 8) return null;
  try {
    const resposta = await fetchFn(`https://viacep.com.br/ws/${numeros}/json/`);
    if (!resposta.ok) return null;
    const corpo = (await resposta.json()) as Record<string, unknown> | null;
    if (!corpo || typeof corpo !== 'object' || corpo.erro) return null;
    const texto = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
    const uf = texto(corpo.uf).toUpperCase();
    return { logradouro: texto(corpo.logradouro), bairro: texto(corpo.bairro), cidade: texto(corpo.localidade), uf: UFS.includes(uf) ? uf : '' };
  } catch {
    return null;
  }
}
