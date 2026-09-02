// Telefone com país — guardar, validar e mostrar.
//
// O sistema nasceu só com número brasileiro: 10/11 dígitos, o "+55" pendurado
// na hora de montar o link do WhatsApp. Isso quebra no primeiro cliente de fora
// (e buffet de fronteira, casamento com família no exterior e fornecedor
// importado não são exceção).
//
// FORMATO DE GRAVAÇÃO: E.164 com o "+" — `+5511987650001`.
//   - É o formato universal: leva o país junto, sem coluna extra e sem
//     adivinhação na leitura.
//   - COMPATIBILIDADE: o que já está gravado não tem "+" (é o número nacional
//     brasileiro). Tudo que lê aqui trata "sem +" como Brasil, então nenhum
//     cadastro antigo se perde e nenhuma migração é necessária — a linha se
//     normaliza sozinha na primeira vez que alguém editar.
//
// A validação é do libphonenumber (a mesma base que o WhatsApp e o Google
// usam): cada país tem sua regra de tamanho e de prefixo, e escrever isso à mão
// dá errado em silêncio.
import {
  AsYouType, getCountries, getCountryCallingCode, parsePhoneNumberFromString,
  type CountryCode,
} from 'libphonenumber-js';

export const PAIS_PADRAO: CountryCode = 'BR';

export interface Pais {
  code: CountryCode;
  /** Só os dígitos, sem "+". */
  ddi: string;
  nome: string;
}

// Nomes em português vêm do próprio navegador — lista de país escrita à mão
// envelhece e fica incompleta.
const nomeDoPais = (() => {
  try {
    const dn = new Intl.DisplayNames(['pt-BR'], { type: 'region' });
    return (code: string) => dn.of(code) ?? code;
  } catch {
    return (code: string) => code;
  }
})();

/** Vizinhos e destinos frequentes, logo abaixo do Brasil. O resto vem em
 *  ordem alfabética — quem precisa de um país distante usa a busca. */
const FREQUENTES: CountryCode[] = ['AR', 'UY', 'PY', 'CL', 'BO', 'PE', 'CO', 'US', 'PT', 'ES'];

export const PAISES: Pais[] = (() => {
  const todos = getCountries().map((code) => ({
    code,
    ddi: getCountryCallingCode(code) as string,
    nome: nomeDoPais(code),
  }));
  const porCode = new Map(todos.map((p) => [p.code, p]));

  const topo = [PAIS_PADRAO, ...FREQUENTES]
    .map((c) => porCode.get(c))
    .filter((p): p is Pais => !!p);
  const noTopo = new Set(topo.map((p) => p.code));

  const resto = todos
    .filter((p) => !noTopo.has(p.code))
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));

  return [...topo, ...resto];
})();

export const paisPorCode = (code: string): Pais =>
  PAISES.find((p) => p.code === code) ?? PAISES[0];

export const soDigitos = (v: string) => (v ?? '').replace(/\D/g, '');

/**
 * Quebra o valor gravado em país + número nacional, para alimentar o campo.
 * Sem "+" no começo é cadastro antigo: número nacional brasileiro.
 */
export function partesDoTelefone(valor: string | null | undefined): {
  pais: CountryCode;
  nacional: string;
} {
  const bruto = (valor ?? '').trim();
  if (!bruto) return { pais: PAIS_PADRAO, nacional: '' };

  if (bruto.startsWith('+')) {
    const tel = parsePhoneNumberFromString(bruto);
    if (tel?.country) return { pais: tel.country, nacional: tel.nationalNumber };
    // Tem "+" mas o país não foi reconhecido: devolve os dígitos como estão,
    // para o usuário ver o que está gravado em vez de um campo vazio.
    return { pais: PAIS_PADRAO, nacional: soDigitos(bruto) };
  }

  return { pais: PAIS_PADRAO, nacional: soDigitos(bruto) };
}

/** Monta o valor que vai para o banco. String vazia quando não há número. */
export function montarTelefone(pais: CountryCode, nacional: string): string {
  const d = soDigitos(nacional);
  if (!d) return '';
  return `+${getCountryCallingCode(pais)}${d}`;
}

/** Só os dígitos com DDI, sem "+" — formato de quem exige `^[0-9]{10,15}$`. */
export function telefoneEmDigitos(valor: string | null | undefined): string {
  const { pais, nacional } = partesDoTelefone(valor);
  const d = soDigitos(nacional);
  if (!d) return '';
  return `${getCountryCallingCode(pais)}${d}`;
}

/** Válido de verdade para o país escolhido (tamanho, prefixo, faixa). */
export function telefoneValido(valor: string | null | undefined): boolean {
  const { pais, nacional } = partesDoTelefone(valor);
  if (!soDigitos(nacional)) return false;
  return parsePhoneNumberFromString(soDigitos(nacional), pais)?.isValid() ?? false;
}

/** Vazio conta como válido: quase todo campo de telefone é opcional. */
export const telefoneValidoOuVazio = (valor: string | null | undefined) =>
  !soDigitos(valor ?? '') || telefoneValido(valor);

/**
 * Como o número aparece na tela: brasileiro no formato de sempre,
 * `(11) 98765-0001`; de fora, com o país na frente.
 */
export function formatarTelefone(valor: string | null | undefined): string {
  const bruto = (valor ?? '').trim();
  if (!bruto) return '';
  const { pais, nacional } = partesDoTelefone(bruto);
  const d = soDigitos(nacional);
  if (!d) return '';

  const tel = parsePhoneNumberFromString(d, pais);
  if (!tel) return d;
  return pais === PAIS_PADRAO ? tel.formatNational() : tel.formatInternational();
}

/** Máscara enquanto se digita, na regra do país escolhido. */
export const mascaraNacional = (pais: CountryCode, nacional: string) =>
  new AsYouType(pais).input(soDigitos(nacional));

/** Link direto do WhatsApp. Usa o DDI gravado — nada de "55" na unha. */
export function linkWhatsapp(valor: string | null | undefined): string | null {
  if (!telefoneValido(valor)) return null;
  return `https://wa.me/${telefoneEmDigitos(valor)}`;
}
