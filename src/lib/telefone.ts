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
//
// CHAVE ÚNICA: o WhatsApp não se repete entre os clientes de um mesmo buffet.
// A comparação é pela `chaveDoTelefone`, a mesma conta de
// public.telefone_chave no banco (o índice uq_dim_cliente_telefone): as duas
// têm de dar o mesmo resultado para qualquer entrada.
import {
  AsYouType, Metadata, getCountries, getCountryCallingCode, isSupportedCountry,
  parsePhoneNumberFromString, type CountryCode,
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
 * A chave que identifica o telefone: só os dígitos, com o DDI. É a MESMA conta
 * de public.telefone_chave no banco, passo a passo, porque é o banco que
 * recusa o número repetido e a tela precisa avisar antes com a mesma regra:
 *   - sem dígito nenhum não há chave (null);
 *   - sem "+" e com 10 ou 11 dígitos é o cadastro antigo, número nacional
 *     brasileiro: ganha o 55 na frente;
 *   - "5555" no começo com mais de 13 dígitos é o DDI do Brasil repetido
 *     (o campo antigo colava o +55 num número já digitado com 55): sai um 55
 *     de cada vez. Com 13 dígitos ou menos o segundo 55 é o DDD do Rio Grande
 *     do Sul e fica.
 */
export function chaveDoTelefone(valor: string | null | undefined): string | null {
  const bruto = (valor ?? '').trim();
  let d = soDigitos(bruto);
  if (!d) return null;
  if (!bruto.startsWith('+') && (d.length === 10 || d.length === 11)) d = `55${d}`;
  while (d.startsWith('5555') && d.length > 13) d = d.slice(2);
  return d;
}

/**
 * O número vale para o país exatamente como está. `nationalNumber` igual ao
 * digitado é o que separa "válido" de "válido depois que a biblioteca tirou o
 * DDI sozinha": para ela "5511984491012" com Brasil já é o (11) 98449-1012.
 */
function validoComoNacional(d: string, pais: CountryCode): boolean {
  const tel = parsePhoneNumberFromString(d, pais);
  return !!tel && tel.isValid() && tel.nationalNumber === d;
}

/**
 * Tira o DDI que veio repetido dentro do número nacional: "5511984491012" com
 * Brasil é o (11) 98449-1012, e não o +55 55 11... Só tira quando o número
 * como está NÃO vale e o que sobra vale; assim o DDD 55 do Rio Grande do Sul,
 * que começa igual ao DDI, nunca é cortado.
 */
function semDdiRepetido(pais: CountryCode, nacional: string): string {
  const d = soDigitos(nacional);
  if (validoComoNacional(d, pais)) return d;
  const ddi = getCountryCallingCode(pais) as string;
  let resto = d;
  while (resto.startsWith(ddi) && resto.length > ddi.length) {
    resto = resto.slice(ddi.length);
    if (validoComoNacional(resto, pais)) return resto;
  }
  return d;
}

/**
 * O país de um DDI. Quando o DDI é de mais de um país (o 1 dos Estados Unidos
 * e do Canadá, o 44 do Reino Unido e das ilhas), vale o preferido se ele usa
 * esse DDI, senão o principal que a própria biblioteca aponta.
 */
function paisDoDdi(ddi: string, preferido?: CountryCode): CountryCode | undefined {
  if (preferido && getCountryCallingCode(preferido) === ddi) return preferido;
  // O método existe no metadado, só não está nos tipos da biblioteca.
  const meta = new Metadata() as unknown as {
    getCountryCodesForCallingCode?: (ddi: string) => string[] | undefined;
  };
  const principal = (meta.getCountryCodesForCallingCode?.(ddi) ?? []).find((c) => isSupportedCountry(c));
  return (principal as CountryCode | undefined) ?? PAISES.find((p) => p.ddi === ddi)?.code;
}

/**
 * Quebra o valor gravado em país + número nacional, para alimentar o campo.
 * Sem "+" no começo é cadastro antigo: número nacional brasileiro.
 *
 * `paisPreferido`: o país que o campo está mostrando. Decide o empate quando o
 * número ainda está pela metade e o DDI é de mais de um país.
 */
export function partesDoTelefone(valor: string | null | undefined, paisPreferido?: CountryCode): {
  pais: CountryCode;
  nacional: string;
} {
  const bruto = (valor ?? '').trim();
  if (!bruto) return { pais: PAIS_PADRAO, nacional: '' };

  if (bruto.startsWith('+')) {
    const tel = parsePhoneNumberFromString(bruto);
    const pais = tel ? tel.country ?? paisDoDdi(tel.countryCallingCode, paisPreferido) : undefined;
    if (tel && pais) return { pais, nacional: semDdiRepetido(pais, tel.nationalNumber) };

    // Número pela metade ("+551", enquanto se digita o primeiro dígito): a
    // leitura completa não reconhece, mas o formatador de digitação separa o
    // DDI. Sem isto o DDI voltava para dentro do número e cada tecla colava
    // mais um 55 na frente.
    const parcial = new AsYouType();
    parcial.input(bruto);
    const ddi = parcial.getCallingCode();
    const paisParcial = ddi ? parcial.getCountry() ?? paisDoDdi(ddi, paisPreferido) : undefined;
    if (ddi && paisParcial) return { pais: paisParcial, nacional: soDigitos(bruto).slice(ddi.length) };

    // Tem "+" mas o país não foi reconhecido: devolve os dígitos como estão,
    // para o usuário ver o que está gravado em vez de um campo vazio.
    return { pais: PAIS_PADRAO, nacional: soDigitos(bruto) };
  }

  return { pais: PAIS_PADRAO, nacional: semDdiRepetido(PAIS_PADRAO, bruto) };
}

/**
 * Monta o valor que vai para o banco. String vazia quando não há número.
 *
 * Quem digita ou cola o número com o DDI na frente ("5511984491012", ou
 * "+55 11 98449-1012" com Brasil escolhido) não pode sair com o DDI dobrado
 * (+55 55 11...): o que já veio com "+" vale como está, e o DDI repetido sai.
 */
export function montarTelefone(pais: CountryCode, nacional: string): string {
  const bruto = (nacional ?? '').trim();
  if (bruto.startsWith('+')) {
    const tel = parsePhoneNumberFromString(bruto);
    const paisDoNumero = tel ? tel.country ?? paisDoDdi(tel.countryCallingCode, pais) : undefined;
    if (tel && paisDoNumero) {
      return `+${tel.countryCallingCode}${semDdiRepetido(paisDoNumero, tel.nationalNumber)}`;
    }
  }
  const d = soDigitos(bruto);
  if (!d) return '';
  return `+${getCountryCallingCode(pais)}${semDdiRepetido(pais, d)}`;
}

/**
 * O valor gravado reescrito em E.164, do jeito que o campo gravaria hoje: o
 * cadastro antigo ganha o "+55" e o DDI dobrado sai. Vazio continua vazio.
 */
export function telefoneE164(valor: string | null | undefined): string {
  const { pais, nacional } = partesDoTelefone(valor);
  return montarTelefone(pais, nacional);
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
