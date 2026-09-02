// CPF e CNPJ: validação pelo dígito verificador e consulta de CNPJ.
//
// Validar de verdade importa porque documento errado só aparece no pior
// momento — na emissão da nota do evento, com o cliente na porta. O dígito
// verificador pega 99% dos erros de digitação (número trocado, dígito a mais)
// sem precisar consultar nada.
//
// Atenção: dígito válido NÃO quer dizer "existe na Receita". Quer dizer que o
// número é bem formado. Para CNPJ dá para ir além — ver `buscarCnpj`.

export const soDigitos = (v: string) => (v ?? '').replace(/\D/g, '');

/** Todos os dígitos iguais (111.111.111-11) passam na conta e não são válidos. */
const todosIguais = (d: string) => /^(\d)\1+$/.test(d);

export function cpfValido(valor: string): boolean {
  const d = soDigitos(valor);
  if (d.length !== 11 || todosIguais(d)) return false;

  // Cada dígito verificador é o resto da soma ponderada por 11.
  const digito = (ate: number) => {
    let soma = 0;
    for (let i = 0; i < ate; i++) soma += Number(d[i]) * (ate + 1 - i);
    const r = (soma * 10) % 11;
    return r === 10 ? 0 : r;
  };

  return digito(9) === Number(d[9]) && digito(10) === Number(d[10]);
}

export function cnpjValido(valor: string): boolean {
  const d = soDigitos(valor);
  if (d.length !== 14 || todosIguais(d)) return false;

  // Pesos de 2 a 9, da direita para a esquerda.
  const digito = (ate: number) => {
    let soma = 0;
    let peso = 2;
    for (let i = ate - 1; i >= 0; i--) {
      soma += Number(d[i]) * peso;
      peso = peso === 9 ? 2 : peso + 1;
    }
    const r = soma % 11;
    return r < 2 ? 0 : 11 - r;
  };

  return digito(12) === Number(d[12]) && digito(13) === Number(d[13]);
}

/** Aceita CPF ou CNPJ conforme o tamanho — para o campo único do cliente. */
export function documentoValido(valor: string): boolean {
  const d = soDigitos(valor);
  if (d.length === 11) return cpfValido(d);
  if (d.length === 14) return cnpjValido(d);
  return false;
}

/** Vazio conta como válido: o documento é opcional em quase todo cadastro. */
export const documentoValidoOuVazio = (valor: string | null | undefined) =>
  !soDigitos(valor ?? '') || documentoValido(valor ?? '');

export const cpfValidoOuVazio = (valor: string | null | undefined) =>
  !soDigitos(valor ?? '') || cpfValido(valor ?? '');

export const cnpjValidoOuVazio = (valor: string | null | undefined) =>
  !soDigitos(valor ?? '') || cnpjValido(valor ?? '');

// ── Consulta de CNPJ ────────────────────────────────────────────────────────

export interface DadosCnpj {
  razaoSocial: string;
  nomeFantasia: string;
  situacao: string;
  telefone: string;
  email: string;
  cep: string;
  logradouro: string;
  numero: string;
  complemento: string;
  bairro: string;
  cidade: string;
  uf: string;
}

/**
 * Puxa os dados públicos do CNPJ na BrasilAPI (dados da Receita Federal,
 * gratuita e sem chave). Devolve null quando o CNPJ não existe no cadastro.
 *
 * Só lança em falha de rede — quem chama decide o que dizer ao usuário. É um
 * ATALHO, nunca um bloqueio: o cadastro tem que continuar possível com o
 * serviço fora do ar.
 */
export async function buscarCnpj(cnpj: string): Promise<DadosCnpj | null> {
  const d = soDigitos(cnpj);
  if (!cnpjValido(d)) return null;

  const resp = await fetch(`https://brasilapi.com.br/api/cnpj/v1/${d}`);
  if (resp.status === 404) return null;
  if (!resp.ok) throw new Error('Consulta de CNPJ indisponível');

  const j = await resp.json();
  const ddd = j.ddd_telefone_1 ? soDigitos(String(j.ddd_telefone_1)) : '';

  return {
    razaoSocial: j.razao_social ?? '',
    nomeFantasia: j.nome_fantasia ?? '',
    situacao: j.descricao_situacao_cadastral ?? '',
    telefone: ddd,
    email: j.email ?? '',
    cep: j.cep ? soDigitos(String(j.cep)) : '',
    logradouro: [j.descricao_tipo_de_logradouro, j.logradouro].filter(Boolean).join(' ').trim(),
    numero: j.numero ?? '',
    complemento: j.complemento ?? '',
    bairro: j.bairro ?? '',
    cidade: j.municipio ?? '',
    uf: j.uf ?? '',
  };
}
