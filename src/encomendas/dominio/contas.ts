export interface DadosPessoais {
  nomeCompleto: string;
  email: string;
  whatsapp: string;
}

export interface Endereco {
  cep: string;
  logradouro: string;
  numero: string;
  complemento: string;
  bairro: string;
  cidade: string;
  uf: string;
  /** Ponto de referência (opcional); endereços antigos não têm. */
  referencia?: string;
}

export const ENDERECO_VAZIO: Endereco = { cep: '', logradouro: '', numero: '', complemento: '', bairro: '', cidade: '', uf: '' };

/** Nenhum campo preenchido (espaços não contam). */
export const enderecoVazio = (e: Endereco) => (Object.keys(ENDERECO_VAZIO) as (keyof Endereco)[]).every((k) => !(e[k] ?? '').trim());

/**
 * O endereço num texto de até duas linhas: "Rua A, 10, Sala 2" e "Centro · São Paulo/SP · CEP 01234-567". Campo vazio
 * não aparece; endereço vazio vira ''.
 */
export function formatarEndereco(e: Endereco): string {
  const t = (k: keyof Endereco) => (e[k] ?? '').trim();
  const rua = [t('logradouro'), t('numero'), t('complemento')].filter(Boolean).join(', ');
  const cidade = [t('cidade'), t('uf')].filter(Boolean).join('/');
  const resto = [t('bairro'), cidade, t('cep') && `CEP ${t('cep')}`].filter(Boolean).join(' · ');
  return [rua, resto].filter(Boolean).join('\n');
}

/** Um endereço guardado como texto único (Configurações até 13/10/2026): o texto inteiro vai para o campo Endereço. */
export function enderecoDoTextoAntigo(texto: string): Endereco {
  const linhas = texto
    .split(/\r?\n/)
    .map((l) => l.trim().replace(/[,;]+$/, '').trim())
    .filter(Boolean);
  return { ...ENDERECO_VAZIO, logradouro: linhas.join(', ') };
}

export const UFS: readonly string[] = [
  'AC', 'AL', 'AM', 'AP', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MG', 'MS', 'MT', 'PA', 'PB',
  'PE', 'PI', 'PR', 'RJ', 'RN', 'RO', 'RR', 'RS', 'SC', 'SE', 'SP', 'TO',
];

const soDigitos = (v: string) => v.replace(/\D/g, '');

export function emailValido(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());
}

// Funciona enquanto a pessoa digita: formata só o que já existe.
export function mascararTelefone(v: string): string {
  const d = soDigitos(v).slice(0, 11);
  if (d.length === 0) return '';
  if (d.length <= 2) return `(${d}`;
  const ddd = d.slice(0, 2);
  const resto = d.slice(2);
  if (d.length <= 6) return `(${ddd}) ${resto}`;
  const corte = d.length === 11 ? 5 : 4;
  return `(${ddd}) ${resto.slice(0, corte)}-${resto.slice(corte)}`;
}

export function mascararCep(v: string): string {
  const d = soDigitos(v).slice(0, 8);
  return d.length <= 5 ? d : `${d.slice(0, 5)}-${d.slice(5)}`;
}

export function errosDosDados(d: DadosPessoais): Partial<Record<keyof DadosPessoais, string>> {
  const erros: Partial<Record<keyof DadosPessoais, string>> = {};
  if (d.nomeCompleto.trim().split(/\s+/).filter(Boolean).length < 2) erros.nomeCompleto = 'Informe seu nome completo.';
  if (!emailValido(d.email)) erros.email = 'E-mail inválido.';
  const tel = soDigitos(d.whatsapp).length;
  if (tel !== 10 && tel !== 11) erros.whatsapp = 'WhatsApp com DDD.';
  return erros;
}

export function errosDoEndereco(e: Endereco): Partial<Record<keyof Endereco, string>> {
  const erros: Partial<Record<keyof Endereco, string>> = {};
  if (soDigitos(e.cep).length !== 8) erros.cep = 'CEP com 8 números.';
  if (!e.logradouro.trim()) erros.logradouro = 'Informe o endereço.';
  if (!e.numero.trim()) erros.numero = 'Informe o número.';
  if (!e.bairro.trim()) erros.bairro = 'Informe o bairro.';
  if (!e.cidade.trim()) erros.cidade = 'Informe a cidade.';
  if (!UFS.includes(e.uf)) erros.uf = 'Escolha o estado.';
  return erros;
}
