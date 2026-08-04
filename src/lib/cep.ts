// Consulta de CEP (ViaCEP). Serviço público e gratuito, sem chave.
import { soDigitos } from './crm';

export interface EnderecoCep {
  logradouro: string;
  bairro: string;
  cidade: string;
  uf: string;
}

/**
 * Devolve o endereço do CEP, ou null quando o CEP não existe.
 * Lança só em falha de rede — quem chama decide o que dizer ao usuário.
 */
export async function buscarCep(cep: string): Promise<EnderecoCep | null> {
  const d = soDigitos(cep);
  if (d.length !== 8) return null;

  const resp = await fetch(`https://viacep.com.br/ws/${d}/json/`);
  if (!resp.ok) throw new Error('Serviço de CEP indisponível');

  const j = await resp.json();
  if (j.erro) return null;

  return {
    logradouro: j.logradouro ?? '',
    bairro: j.bairro ?? '',
    cidade: j.localidade ?? '',
    uf: j.uf ?? '',
  };
}
