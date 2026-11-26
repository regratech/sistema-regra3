/**
 * O nome da loja no caminho (pedido da dona de 03/11/2026): cada buffet abre em `<endereço principal>/<nome-do-buffet>`,
 * além do subdomínio. Aqui fica a regra única, sem rede nem tela: quando o primeiro pedaço do caminho é nome de loja.
 */

/** O servidor responde assim (404) a um endereço sem buffet; a tela mostra o mesmo texto. */
export const MENSAGEM_ENDERECO_NAO_ENCONTRADO = 'Endereço não encontrado';

/** A regra do nome de um buffet (a mesma do subdomínio): de 3 a 40 letras minúsculas, números ou hífen, sem hífen nas pontas. */
export const NOME_DA_LOJA = /^[a-z0-9]([a-z0-9-]{1,38})[a-z0-9]$/;

/** Páginas, pastas e arquivos do sistema: nenhum deles pode ser nome de loja. */
export const NOMES_DO_SISTEMA: readonly string[] = [
  'api',
  'assets',
  'adm',
  'entregador',
  'cozinha',
  'entrar',
  'criar-conta',
  'recuperar-senha',
  'criar-senha',
  'completar-cadastro',
  'acompanhar',
  'finalizar',
  'pedido',
  'meus-pedidos',
  'sacola',
  'avaliacoes',
  'perfil',
  'privacidade',
  'termos',
  'logo-regra3-claro.png',
  'logo-regra3-escuro.png',
];

/** O nome da loja no começo do caminho (em minúsculas); `undefined`: o caminho não é de nenhuma loja. */
export function nomeDaLojaNoCaminho(caminho: string): string | undefined {
  const primeiro = caminho.split('/')[1]?.toLowerCase() ?? '';
  if (!NOME_DA_LOJA.test(primeiro) || NOMES_DO_SISTEMA.includes(primeiro)) return undefined;
  return primeiro;
}

/** `''` ou `'/<nome>'`, como o caminho foi escrito pela pessoa (só o tamanho das letras muda). */
export function prefixoDaLoja(caminho: string): string {
  const nome = nomeDaLojaNoCaminho(caminho);
  return nome ? `/${nome}` : '';
}

/** O caminho sem o prefixo da loja (`'/fulano'` vira `'/'`). */
export function semPrefixoDaLoja(caminho: string): string {
  if (!nomeDaLojaNoCaminho(caminho)) return caminho;
  const resto = caminho.slice(caminho.indexOf('/', 1) === -1 ? caminho.length : caminho.indexOf('/', 1));
  return resto === '' ? '/' : resto;
}

/** O caminho com o nome da loja em minúsculas (`/Fulano/x` vira `/fulano/x`); fora de uma loja, o mesmo caminho. */
export function comNomeDaLojaEmMinusculas(caminho: string): string {
  const prefixo = prefixoDaLoja(caminho);
  return prefixo ? `${prefixo}${caminho.slice(prefixo.length)}` : caminho;
}

/**
 * A tela é do Regra 3? (05/11/2026: fora dele, o logo do Regra 3 nunca aparece.) Em `/regra3` e no endereço principal
 * fora da raiz; nunca em outra loja com barra, na raiz (`raiz: true`) nem com a administradora da plataforma dentro de
 * outro buffet.
 */
export function ehORegra3NaTela(t: { caminho: string; raiz: boolean | undefined; dentroDoBuffet: boolean }): boolean {
  const loja = nomeDaLojaNoCaminho(t.caminho);
  return !t.dentroDoBuffet && (loja === 'regra3' || (!loja && t.raiz !== true));
}

/**
 * O nome do buffet que a loja mostra (capa e rodapé): o cadastrado em Configurações, que chega à vitrine pela leitura
 * pública da configuração; sem ele, o nome do endereço da loja com barra (hífens viram espaços, iniciais em maiúsculas)
 * ou, no endereço principal e em `/regra3` (04/11/2026), "Regra 3" (como o servidor faz nos e-mails). Fora do Regra 3
 * (`ehRegra3` falso, 05/11/2026), sem nome e sem loja no caminho, nada (`''`).
 */
export function nomeDoBuffetParaMostrar(cadastrado: string | undefined, caminho: string, ehRegra3 = true): string {
  const nome = cadastrado?.trim();
  if (nome) return nome;
  const doEndereco = nomeDaLojaNoCaminho(caminho);
  if (ehRegra3 && (!doEndereco || doEndereco === 'regra3')) return 'Regra 3';
  if (!doEndereco) return '';
  return doEndereco
    .split('-')
    .filter(Boolean)
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join(' ');
}

/**
 * O nome depois da barra tirado do nome do buffet (pedido da dona de 04/11/2026: o endereço aparece sozinho ao digitar o
 * nome, sem campo de subdomínio): sem acentos, minúsculas, hífen no lugar de espaços e símbolos, no máximo 40 letras.
 * "Buffet da Maria & Cia" vira "buffet-da-maria-cia". Quem confere se pode (formato, reservado, livre) é o servidor.
 */
export function nomeDaLojaDoNome(nome: string): string {
  return nome
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/, '');
}
