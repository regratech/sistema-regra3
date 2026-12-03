/**
 * Identidade visual do buffet (etapa 2): o logo próprio e um conjunto de cores escolhido entre os que o sistema oferece.
 * Segue a lógica dos conjuntos de cores do Gerador de Cardápios (paletas com nome, prontas para escolher), mas aqui o
 * conjunto troca só as cores de DESTAQUE do app (botão principal, links, selos, foco); fundo, folhas, texto e as cores
 * de situação (verde, vermelho) continuam os mesmos, para as telas não perderem a leitura.
 *
 * Há os conjuntos prontos daqui e os CONJUNTOS PRÓPRIOS que a pessoa cria (como no Gerador: um nome e uma cor, com seletor
 * e código HEX). No conjunto próprio a pessoa escolhe só a cor principal; as outras cores saem dela (`derivarCores`), e
 * o resultado SEMPRE passa na conferência de contraste (`problemasDeContraste`, WCAG AA, 4,5:1 para texto), no tema
 * claro e no escuro. O servidor só aceita um conjunto pronto ou um conjunto próprio válido.
 */
// Regra+: no lugar do `enderecoDaApi` da origem (a loja da aba), o endereço completo da loja da entrada
import { enderecoDaMidia } from '@/encomendas/dados/midias';
import type { BannerDaVitrine, NovoBanner } from './banner-da-vitrine';
import { lerDataUrl } from './cadastro-de-produto';

/** Uma cor em HSL, como o CSS do app guarda: "36 76% 42%" (matiz, saturação, luminosidade). */
export type Hsl = string;

/** As variáveis CSS que um conjunto define (as mesmas de `index.css`, que o Tailwind lê como primary, accent e ring). */
export interface CoresDeDestaque {
  /** `--destaque`: botão principal, anel de foco, bordas ativas (primary, ring). */
  destaque: Hsl;
  /** `--destaque-forte`: botão principal com o mouse em cima, links e textos de destaque (primary-forte, accent-foreground). */
  destaqueForte: Hsl;
  /** `--destaque-suave`: fundo de selos, avisos e do item escolhido (accent). */
  destaqueSuave: Hsl;
  /** `--sobre-destaque`: o texto em cima do botão principal (e do botão vermelho, que usa a mesma variável). */
  sobreDestaque: Hsl;
}

export interface ConjuntoDeCores {
  id: string;
  nome: string;
  claro: CoresDeDestaque;
  escuro: CoresDeDestaque;
}

/**
 * Os conjuntos oferecidos. "Ocre" é o padrão: o ocre de sempre, com o botão principal um pouco mais escuro do que era
 * (36 76% 42% dava 3,5:1 com o texto branco; agora passa de 4,5:1). No tema escuro o ocre continua igual ao que era.
 * "Verde Oliva" e "Vinho" vêm das paletas do Gerador de Cardápios (#5e6f3a e #8a2f3b).
 */
export const CONJUNTOS_DE_CORES: readonly ConjuntoDeCores[] = [
  {
    id: 'ocre',
    nome: 'Ocre',
    claro: { destaque: '36 76% 35%', destaqueForte: '35 84% 31%', destaqueSuave: '40 78% 94%', sobreDestaque: '0 0% 100%' },
    escuro: { destaque: '37 74% 57%', destaqueForte: '38 85% 66%', destaqueSuave: '38 50% 15%', sobreDestaque: '36 69% 6%' },
  },
  {
    id: 'verde-oliva',
    nome: 'Verde oliva',
    claro: { destaque: '79 31% 33%', destaqueForte: '80 36% 25%', destaqueSuave: '75 38% 92%', sobreDestaque: '0 0% 100%' },
    escuro: { destaque: '78 36% 58%', destaqueForte: '77 44% 68%', destaqueSuave: '79 28% 15%', sobreDestaque: '80 40% 6%' },
  },
  {
    id: 'vinho',
    nome: 'Vinho',
    claro: { destaque: '352 49% 36%', destaqueForte: '352 55% 28%', destaqueSuave: '352 60% 95%', sobreDestaque: '0 0% 100%' },
    escuro: { destaque: '352 62% 70%', destaqueForte: '352 75% 78%', destaqueSuave: '352 35% 16%', sobreDestaque: '352 50% 7%' },
  },
  {
    id: 'azul-petroleo',
    nome: 'Azul petróleo',
    claro: { destaque: '195 62% 28%', destaqueForte: '196 68% 21%', destaqueSuave: '195 50% 93%', sobreDestaque: '0 0% 100%' },
    escuro: { destaque: '194 52% 58%', destaqueForte: '193 62% 68%', destaqueSuave: '195 40% 15%', sobreDestaque: '196 60% 6%' },
  },
  {
    // preto no tema claro (botão quase preto, selo cinza-claro); cinza-claro no escuro (botão cinza, selo grafite)
    id: 'preto-e-cinza',
    nome: 'Preto e cinza',
    claro: { destaque: '0 0% 15%', destaqueForte: '0 0% 7%', destaqueSuave: '0 0% 92%', sobreDestaque: '0 0% 100%' },
    escuro: { destaque: '0 0% 76%', destaqueForte: '0 0% 87%', destaqueSuave: '0 0% 18%', sobreDestaque: '0 0% 7%' },
  },
  {
    id: 'roxo',
    nome: 'Roxo',
    claro: { destaque: '272 42% 40%', destaqueForte: '272 50% 31%', destaqueSuave: '272 60% 95%', sobreDestaque: '0 0% 100%' },
    escuro: { destaque: '271 60% 74%', destaqueForte: '271 72% 82%', destaqueSuave: '272 32% 17%', sobreDestaque: '272 50% 7%' },
  },
];

export const CONJUNTO_PADRAO = 'ocre';

/** Ids de conjuntos que saíram da lista e o conjunto que ocupa o lugar deles ("Grafite" virou "Preto e Cinza"). */
const CONJUNTOS_SUBSTITUIDOS: Readonly<Record<string, string>> = { grafite: 'preto-e-cinza' };
const idAtual = (id: unknown): unknown => (typeof id === 'string' && Object.prototype.hasOwnProperty.call(CONJUNTOS_SUBSTITUIDOS, id) ? CONJUNTOS_SUBSTITUIDOS[id] : id);

/** O conjunto com este id; um id que saiu da lista leva ao substituto; um id desconhecido (ou nenhum) devolve o padrão. */
export function conjuntoDeCores(id: unknown): ConjuntoDeCores {
  const atual = idAtual(id);
  return CONJUNTOS_DE_CORES.find((c) => c.id === atual) ?? CONJUNTOS_DE_CORES.find((c) => c.id === CONJUNTO_PADRAO)!;
}
export const conjuntoExiste = (id: unknown): id is string => CONJUNTOS_DE_CORES.some((c) => c.id === idAtual(id));

/**
 * As cores do app que os conjuntos NÃO trocam, copiadas de `index.css` (um teste confere que continuam iguais às de lá):
 * é em cima delas, e com elas, que as cores de destaque precisam ser legíveis.
 */
export const CORES_FIXAS = {
  claro: { fundo: '40 38% 97%', folha: '0 0% 100%', suave: '40 30% 94%', tinta: '222 28% 14%', erro: '5 58% 45%' },
  escuro: { fundo: '228 8% 8%', folha: '220 10% 12%', suave: '223 9% 16%', tinta: '45 12% 91%', erro: '6 79% 72%' },
} as const;

type Rgb = [number, number, number];

/** "36 76% 42%" → vermelho, verde e azul de 0 a 1. */
export function hslParaRgb(cor: Hsl): Rgb {
  const [h, s, l] = cor.split(/\s+/).map((parte) => Number.parseFloat(parte));
  const sat = s / 100;
  const luz = l / 100;
  const a = sat * Math.min(luz, 1 - luz);
  const canal = (n: number) => {
    const k = (n + h / 30) % 12;
    return luz - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return [canal(0), canal(8), canal(4)];
}

/** "36 76% 42%" → "#bd841a" (para mostrar a cor a quem não lê HSL). */
export function hslParaHex(cor: Hsl): string {
  return `#${hslParaRgb(cor)
    .map((v) => Math.round(v * 255).toString(16).padStart(2, '0'))
    .join('')}`;
}

/** Luminância relativa da WCAG 2. */
function luminancia(cor: Hsl): number {
  const [r, g, b] = hslParaRgb(cor).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Contraste entre duas cores pela WCAG 2: de 1 (iguais) a 21 (preto no branco). */
export function contraste(a: Hsl, b: Hsl): number {
  const [clara, escura] = [luminancia(a), luminancia(b)].sort((x, y) => y - x);
  return (clara + 0.05) / (escura + 0.05);
}

/** O mínimo da WCAG AA para texto. */
export const CONTRASTE_MINIMO = 4.5;

export interface ParDeContraste {
  tema: 'claro' | 'escuro';
  /** O que é, em palavras: "Texto Do Botão Principal". */
  uso: string;
  texto: Hsl;
  fundo: Hsl;
  contraste: number;
}

/**
 * Todos os pares texto/fundo que as telas formam com as cores de um conjunto, nos dois temas, com o contraste de cada
 * um: o texto do botão principal (parado e com o mouse em cima), o do botão vermelho (usa a mesma cor de texto), os
 * links e textos de destaque sobre o fundo da página, as folhas e os fundos suaves, o selo (texto de destaque sobre o
 * fundo suave do destaque), o texto comum sobre esse fundo suave e a cor de destaque usada como texto.
 * O botão desativado fica de fora: é o mesmo par com metade da opacidade, e a WCAG não exige contraste de controle
 * desativado.
 */
export function paresDeContraste(conjunto: ConjuntoDeCores): ParDeContraste[] {
  return (['claro', 'escuro'] as const).flatMap((tema) => {
    const c = conjunto[tema];
    const fixas = CORES_FIXAS[tema];
    const par = (uso: string, texto: Hsl, fundo: Hsl): ParDeContraste => ({ tema, uso, texto, fundo, contraste: contraste(texto, fundo) });
    return [
      par('Texto do botão principal', c.sobreDestaque, c.destaque),
      par('Texto do botão principal com o mouse em cima', c.sobreDestaque, c.destaqueForte),
      par('Texto do botão vermelho', c.sobreDestaque, fixas.erro),
      par('Link sobre o fundo da página', c.destaqueForte, fixas.fundo),
      par('Link sobre a folha', c.destaqueForte, fixas.folha),
      par('Link sobre o fundo suave', c.destaqueForte, fixas.suave),
      par('Texto do selo', c.destaqueForte, c.destaqueSuave),
      par('Texto comum sobre o fundo do selo', fixas.tinta, c.destaqueSuave),
      par('Cor de destaque como texto sobre a folha', c.destaque, fixas.folha),
      par('Cor de destaque como texto sobre o fundo da página', c.destaque, fixas.fundo),
    ];
  });
}

/** Os pares de um conjunto que ficam abaixo do mínimo (vazio = o conjunto pode ser usado). */
export function problemasDeContraste(conjunto: ConjuntoDeCores): ParDeContraste[] {
  return paresDeContraste(conjunto).filter((p) => p.contraste < CONTRASTE_MINIMO);
}

const VARIAVEIS: Record<keyof CoresDeDestaque, string> = {
  destaque: '--destaque',
  destaqueForte: '--destaque-forte',
  destaqueSuave: '--destaque-suave',
  sobreDestaque: '--sobre-destaque',
};
const declaracoes = (c: CoresDeDestaque) => (Object.keys(VARIAVEIS) as (keyof CoresDeDestaque)[]).map((k) => `${VARIAVEIS[k]}:${c[k]}`).join(';');

/**
 * O CSS que aplica um conjunto dentro de `seletor`: as variáveis do tema claro e, com o Modo Escuro ligado (a classe
 * `dark` no `<html>`, que o botão do sol/lua põe), as do escuro. No app inteiro o seletor é `:root:root` (vence o
 * `:root` e o `:root.dark` de index.css); na prévia, só a caixa da prévia. Na impressão vale sempre o claro (papel).
 */
export function cssDoConjunto(conjunto: ConjuntoDeCores, seletor = ':root:root'): string {
  const noEscuro = seletor.startsWith(':root') ? `${seletor}.dark` : `.dark ${seletor}`;
  return `${seletor}{${declaracoes(conjunto.claro)}}@media screen{${noEscuro}{${declaracoes(conjunto.escuro)}}}`;
}

/** Um conjunto criado pela pessoa: o nome e a cor principal que ela escolheu ("#a87a2a"). As outras cores saem dela. */
export interface ConjuntoProprio {
  id: string;
  nome: string;
  cor: string;
}

const arredondar = (n: number) => Math.round(n * 10) / 10;
const hsl = (h: number, s: number, l: number): Hsl => `${arredondar(h)} ${arredondar(s)}% ${arredondar(l)}%`;

export const corHexValida = (cor: unknown): cor is string => typeof cor === 'string' && /^#[0-9a-f]{6}$/i.test(cor.trim());

/** "#a87a2a" → matiz (0 a 360), saturação e luminosidade (0 a 100). */
export function hexParaHsl(cor: string): { h: number; s: number; l: number } {
  const [r, g, b] = [1, 3, 5].map((i) => Number.parseInt(cor.trim().slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  if (d === 0) return { h: 0, s: 0, l: l * 100 };
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: h * 60, s: s * 100, l: l * 100 };
}

const BRANCO: Hsl = '0 0% 100%';
const passa = (texto: Hsl, fundos: readonly Hsl[]) => fundos.every((fundo) => contraste(texto, fundo) >= CONTRASTE_MINIMO);

export interface CoresDerivadas {
  claro: CoresDeDestaque;
  escuro: CoresDeDestaque;
  /** A cor escolhida precisou escurecer para as telas claras ficarem legíveis. */
  ajustada: boolean;
  /** A cor principal que as telas claras usam de verdade (igual à escolhida quando não houve ajuste). */
  corUsada: string;
}

/**
 * As cores de um conjunto próprio a partir da cor principal escolhida. O matiz (a "cor") nunca muda; só a luz:
 *
 * TEMA CLARO
 *  - destaque (botão principal): a cor escolhida. Se ela for clara demais para o texto do botão ou para ser lida como
 *    texto sobre a página, escurece de meio em meio ponto até passar (o menor ajuste possível): é o "tom ajustado".
 *  - texto do botão: branco ou a tinta escura, o que der mais contraste com o destaque (com as regras acima, o branco).
 *  - destaque forte (mouse em cima, links): 7 pontos mais escuro (ou 8 mais claro, se a cor já é quase preta), e mais
 *    escuro ainda enquanto não passar sobre a página, as folhas e os fundos suaves.
 *  - destaque suave (fundo de selos): o mesmo matiz, bem claro (94% de luz, saturação até 60%).
 * TEMA ESCURO (automático, sem aviso: é a mesma cor adaptada ao fundo escuro)
 *  - destaque: a cor escolhida, clareada de meio em meio ponto até passar sobre as folhas escuras e com o texto escuro
 *    do botão; destaque forte: 9 pontos mais claro; suave: 15% de luz; texto do botão: o matiz quase preto (6% de luz).
 * No fim, `problemasDeContraste` confere tudo de novo (há um teste que percorre matizes, saturações e luzes).
 */
export function derivarCores(cor: string): CoresDerivadas {
  const { h, s, l } = hexParaHsl(cor);
  const claras = CORES_FIXAS.claro;
  const escuras = CORES_FIXAS.escuro;

  // tema claro
  let luz = l;
  while (luz > 0 && !(passa(hsl(h, s, luz), [claras.folha, claras.fundo]) && passa(BRANCO, [hsl(h, s, luz)]))) luz = Math.max(0, luz - 0.5);
  const destaque = hsl(h, s, luz);
  const sobreDestaque = contraste(BRANCO, destaque) >= contraste(claras.tinta, destaque) ? BRANCO : claras.tinta;
  const destaqueSuave = hsl(h, Math.min(s, 60), 94);
  let luzForte = luz >= 12 ? luz - 7 : luz + 8;
  while (luzForte > 0 && !(passa(hsl(h, s, luzForte), [claras.fundo, claras.folha, claras.suave, destaqueSuave]) && passa(sobreDestaque, [hsl(h, s, luzForte)]))) luzForte = Math.max(0, luzForte - 0.5);

  // tema escuro
  const saturacao = Math.min(s, 80);
  const sobreNoEscuro = hsl(h, Math.min(s, 50), 6);
  const suaveNoEscuro = hsl(h, Math.min(s, 40), 15);
  let luzEscuro = l;
  while (luzEscuro < 100 && !(passa(hsl(h, saturacao, luzEscuro), [escuras.folha, escuras.fundo]) && passa(sobreNoEscuro, [hsl(h, saturacao, luzEscuro)]))) luzEscuro = Math.min(100, luzEscuro + 0.5);
  let luzForteEscuro = luzEscuro <= 86 ? luzEscuro + 9 : luzEscuro - 9;
  while (luzForteEscuro < 100 && !(passa(hsl(h, saturacao, luzForteEscuro), [escuras.fundo, escuras.folha, escuras.suave, suaveNoEscuro]) && passa(sobreNoEscuro, [hsl(h, saturacao, luzForteEscuro)]))) luzForteEscuro = Math.min(100, luzForteEscuro + 0.5);

  return {
    claro: { destaque, destaqueForte: hsl(h, s, luzForte), destaqueSuave, sobreDestaque },
    escuro: { destaque: hsl(h, saturacao, luzEscuro), destaqueForte: hsl(h, saturacao, luzForteEscuro), destaqueSuave: suaveNoEscuro, sobreDestaque: sobreNoEscuro },
    ajustada: luz !== l,
    corUsada: luz !== l ? hslParaHex(destaque) : cor.trim().toLowerCase(),
  };
}

/** O conjunto próprio com todas as cores, pronto para pintar as telas. */
export function conjuntoDoProprio(p: ConjuntoProprio): ConjuntoDeCores {
  const { claro, escuro } = derivarCores(p.cor);
  return { id: p.id, nome: p.nome, claro, escuro };
}

/** O conjunto com este id, entre os prontos e os próprios; um id desconhecido (ou nenhum) devolve o padrão. */
export function resolverConjunto(id: unknown, proprios: readonly ConjuntoProprio[] = []): ConjuntoDeCores {
  const proprio = proprios.find((p) => p.id === id);
  return proprio ? conjuntoDoProprio(proprio) : conjuntoDeCores(id);
}

export const MAXIMO_DO_NOME_DO_CONJUNTO = 40;
export const MENSAGEM_NOME_DO_CONJUNTO = 'Dê um nome ao conjunto de cores.';
export const MENSAGEM_NOME_LONGO_DO_CONJUNTO = 'O nome pode ter no máximo 40 letras.';
export const MENSAGEM_NOME_REPETIDO_DO_CONJUNTO = 'Já existe um conjunto de cores com esse nome.';
export const MENSAGEM_COR_INVALIDA = 'Informe uma cor como #A87A2A.';
export const MENSAGEM_CONJUNTO_NAO_ENCONTRADO = 'Conjunto de cores não encontrado.';
export const MENSAGEM_CONJUNTO_ILEGIVEL = 'Esta cor não fica legível nas telas. Escolha outra.';

const mesmoNome = (a: string, b: string) => a.trim().toLocaleLowerCase('pt-BR') === b.trim().toLocaleLowerCase('pt-BR');

/**
 * O que impede gravar um conjunto próprio (vale na tela e no servidor): nome vazio, longo ou repetido (o de um conjunto
 * pronto também não pode), cor que não é um HEX e, por garantia, cores derivadas que não passem no contraste.
 */
export function errosDoConjuntoProprio(dados: { id?: unknown; nome?: unknown; cor?: unknown }, existentes: readonly ConjuntoProprio[] = []): string[] {
  const erros: string[] = [];
  const nome = typeof dados?.nome === 'string' ? dados.nome.trim() : '';
  if (!nome) erros.push(MENSAGEM_NOME_DO_CONJUNTO);
  else if (nome.length > MAXIMO_DO_NOME_DO_CONJUNTO) erros.push(MENSAGEM_NOME_LONGO_DO_CONJUNTO);
  else if ([...CONJUNTOS_DE_CORES, ...existentes.filter((p) => p.id !== dados.id)].some((c) => mesmoNome(c.nome, nome))) erros.push(MENSAGEM_NOME_REPETIDO_DO_CONJUNTO);
  if (!corHexValida(dados?.cor)) erros.push(MENSAGEM_COR_INVALIDA);
  else if (problemasDeContraste({ id: '', nome, ...derivarCores(dados.cor) }).length > 0) erros.push(MENSAGEM_CONJUNTO_ILEGIVEL);
  return erros;
}

/** Só os conjuntos próprios bem formados (o que vier estragado do armazenamento fica de fora). */
export function conjuntosPropriosValidos(lista: unknown): ConjuntoProprio[] {
  if (!Array.isArray(lista)) return [];
  return lista
    .filter((p): p is ConjuntoProprio => !!p && typeof p.id === 'string' && !!p.id && typeof p.nome === 'string' && corHexValida(p.cor))
    .map((p) => ({ id: p.id, nome: p.nome, cor: p.cor.trim().toLowerCase() }));
}

/** O que fica guardado: o conjunto escolhido, os conjuntos próprios e, se houver, os logos (os arquivos ficam em chaves à parte). */
export interface IdentidadeVisual {
  /**
   * O conjunto de cores de todas as telas: as páginas dos clientes, o ADM, a cozinha e o entregador (uma identidade só,
   * pedido da dona de 10/11/2026). O `conjuntoDoSistema` que alguns buffets gravaram enquanto as partes estavam
   * separadas é ignorado na leitura e sai na próxima gravação.
   */
  conjunto: string;
  /** Os conjuntos criados pela pessoa (sem nenhum, o campo não vem). */
  proprios?: ConjuntoProprio[];
  /** `versao` muda a cada logo novo: entra no endereço da imagem, para o navegador não mostrar o logo antigo. */
  logo?: { tipo: string; versao: string };
  /**
   * O logo para fundo escuro (16/10/2026, opcional), usado no Modo Escuro; o arquivo fica numa chave à parte, como o do
   * `logo` (que continua sendo o logo para fundo claro, sem mudar nada do que já estava guardado).
   */
  logoEscuro?: { tipo: string; versao: string };
  /** A foto de capa da vitrine (03/11/2026, opcional): o arquivo fica numa chave à parte, como o do logo. */
  capa?: { tipo: string; versao: string };
  /** A frase curta da vitrine (03/11/2026, opcional), guardada aqui mesmo, sem espaços nas pontas. */
  fraseDaVitrine?: string;
  /** O banner da vitrine (10/11/2026, opcional): sem ele, a foto de capa é o banner estático (`bannerNaTela`). */
  banner?: BannerDaVitrine;
}
export const IDENTIDADE_PADRAO: IdentidadeVisual = { conjunto: CONJUNTO_PADRAO };

/**
 * O que a tela manda gravar: o conjunto e os logos (`undefined`: fica o que está; `null`: tira o logo; texto: o arquivo
 * novo, em dataURL). `logo` é o logo para fundo claro; `logoEscuro`, o para fundo escuro.
 */
export interface NovaIdentidadeVisual {
  conjunto: string;
  logo?: string | null;
  logoEscuro?: string | null;
  /** A foto de capa da vitrine, igual aos logos (`null` tira). */
  capa?: string | null;
  /** `undefined`: fica a frase guardada; texto vazio: tira a frase. */
  fraseDaVitrine?: string;
  /** `undefined`: fica o banner guardado. As mídias guardadas que não vierem (e a capa de antes) saem. */
  banner?: NovoBanner;
}

/** SVG fica de fora: um SVG pode trazer código dentro, e o arquivo é servido pelo próprio sistema. */
export const TIPOS_DO_LOGO: readonly string[] = ['image/jpeg', 'image/png', 'image/webp'];
export const TAMANHO_MAXIMO_DO_LOGO = 500 * 1024;
export const MENSAGEM_TIPO_DO_LOGO = 'Envie o logo em JPG, PNG ou WEBP.';
export const MENSAGEM_TAMANHO_DO_LOGO = 'O logo pode ter no máximo 500 KB.';
/** A foto de capa aceita os mesmos tipos do logo, com um limite maior (é uma foto grande). */
export const TAMANHO_MAXIMO_DA_CAPA = 1024 * 1024;
export const MENSAGEM_TIPO_DA_CAPA = 'Envie a foto de capa em JPG, PNG ou WEBP.';
export const MENSAGEM_TAMANHO_DA_CAPA = 'A foto de capa pode ter no máximo 1 MB.';
export const MAXIMO_DA_FRASE_DA_VITRINE = 140;
export const MENSAGEM_FRASE_DA_VITRINE = 'A frase da vitrine tem no máximo 140 caracteres.';
export const MENSAGEM_CONJUNTO_DESCONHECIDO = 'Escolha um dos conjuntos de cores da lista.';

/** Um arquivo escolhido (pelo tipo e pelo tamanho) serve como logo? Devolve a mensagem do que está errado. */
export function erroDoLogo(tipo: string, tamanho: number): string | undefined {
  if (!TIPOS_DO_LOGO.includes(tipo)) return MENSAGEM_TIPO_DO_LOGO;
  if (tamanho > TAMANHO_MAXIMO_DO_LOGO) return MENSAGEM_TAMANHO_DO_LOGO;
}

/** Um arquivo escolhido serve como foto de capa? Mesmo tipo do logo, limite de 1 MB. */
export function erroDaCapa(tipo: string, tamanho: number): string | undefined {
  if (!TIPOS_DO_LOGO.includes(tipo)) return MENSAGEM_TIPO_DA_CAPA;
  if (tamanho > TAMANHO_MAXIMO_DA_CAPA) return MENSAGEM_TAMANHO_DA_CAPA;
}

/** O que está errado no arquivo de um dos logos ou da capa (`undefined`/`null`: fica ou sai, sem erro). */
function erroDoArquivoDoLogo(arquivo: unknown, conferir: (tipo: string, tamanho: number) => string | undefined = erroDoLogo, mensagemDoTipo = MENSAGEM_TIPO_DO_LOGO): string | undefined {
  if (arquivo === undefined || arquivo === null) return undefined;
  if (typeof arquivo !== 'string') return mensagemDoTipo;
  const lido = lerDataUrl(arquivo);
  return lido ? conferir(lido.tipo, lido.tamanho) : mensagemDoTipo;
}

/** A frase da vitrine, sem espaços nas pontas (vazia: sem frase). */
export function fraseDaVitrineLimpa(frase: string): string {
  return frase.trim();
}

/** O que impede gravar esta identidade (vale no navegador e no servidor). Os dois logos seguem as mesmas regras. */
export function errosDaIdentidade(
  nova: { conjunto?: unknown; logo?: unknown; logoEscuro?: unknown; capa?: unknown; fraseDaVitrine?: unknown },
  proprios: readonly ConjuntoProprio[] = [],
): string[] {
  const erros: string[] = [];
  const conhecido = (id: unknown) => conjuntoExiste(id) || proprios.some((p) => p.id === id);
  // um `conjuntoDoSistema` mandado por uma tela antiga não é conferido nem gravado (uma identidade só, 10/11/2026)
  if (!conhecido(nova?.conjunto)) erros.push(MENSAGEM_CONJUNTO_DESCONHECIDO);
  for (const erro of [erroDoArquivoDoLogo(nova?.logo), erroDoArquivoDoLogo(nova?.logoEscuro), erroDoArquivoDoLogo(nova?.capa, erroDaCapa, MENSAGEM_TIPO_DA_CAPA)]) if (erro && !erros.includes(erro)) erros.push(erro);
  const frase = nova?.fraseDaVitrine;
  if (frase !== undefined && (typeof frase !== 'string' || fraseDaVitrineLimpa(frase).length > MAXIMO_DA_FRASE_DA_VITRINE)) erros.push(MENSAGEM_FRASE_DA_VITRINE);
  return erros;
}

/**
 * De onde as telas carregam um logo guardado (o servidor responde com o arquivo; a versão troca quando o logo troca):
 * o logo para fundo claro (o de sempre) ou o logo para fundo escuro.
 */
export function enderecoDoLogo(logo: NonNullable<IdentidadeVisual['logo']>, fundo: 'claro' | 'escuro' = 'claro'): string {
  return enderecoDaMidia(`/api/${fundo === 'escuro' ? 'logo-escuro-do-buffet' : 'logo-do-buffet'}?v=${encodeURIComponent(logo.versao)}`);
}

/** De onde as telas carregam a foto de capa guardada (a versão troca quando a capa troca), na API da loja da aba. */
export function enderecoDaCapa(capa: IdentidadeVisual['capa']): string | undefined {
  return capa ? enderecoDaMidia(`/api/capa-do-buffet?v=${encodeURIComponent(capa.versao)}`) : undefined;
}

/**
 * Qual logo do buffet aparece num fundo: no claro, o logo para fundo claro; no escuro, o logo para fundo escuro e, sem
 * ele, o de fundo claro sobre uma etiqueta clara (para um logo de letras escuras continuar legível). Sem nenhum que
 * sirva, `undefined` (vale o logo do sistema).
 */
export function logoParaOFundo(fundo: 'claro' | 'escuro', claro?: string, escuro?: string): { src: string; etiqueta: boolean } | undefined {
  if (fundo === 'escuro' && escuro) return { src: escuro, etiqueta: false };
  if (claro) return { src: claro, etiqueta: fundo === 'escuro' };
  return undefined;
}
