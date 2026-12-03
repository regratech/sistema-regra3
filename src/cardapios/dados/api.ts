import { atualizarFluxo } from '@/cardapios/nucleo/fluxo';
import type { BibliotecaDeFormatos } from '@/cardapios/nucleo/formatos';
import type { BibliotecaDeItens } from '@/cardapios/nucleo/itens-proprios';
import type { Cardapio, Catalogo } from '@/cardapios/nucleo/modelo';
import type { PerfilDoBuffet } from '@/cardapios/nucleo/meu-buffet';
import type { BibliotecaDeServicos } from '@/cardapios/nucleo/servicos-proprios';
import type { BibliotecaDeAdicionais } from '@/cardapios/nucleo/adicionais';
import type { BibliotecaDePaletas } from '@/cardapios/nucleo/paletas-salvas';
import type { BibliotecaDePastas } from '@/cardapios/nucleo/pastas';
import type { ResumoCardapio } from '@/cardapios/nucleo/resumo-cardapio';
import type { Hono } from 'hono';

/** Erro da API local, com a mensagem em português que o servidor mandou. */
export class ErroApi extends Error {
  constructor(
    mensagem: string,
    readonly status: number,
  ) {
    super(mensagem);
    this.name = 'ErroApi';
  }
}

/** Versão desta compilação da tela (a do `npm run build`; ver vite.config.ts). */
declare const __VERSAO_DO_APP__: string | undefined;

/**
 * Versão da tela, mandada em todo pedido (`X-Versao-Do-App`): o servidor só grava pedidos da tela que ele serve, e uma
 * aba aberta antes de uma atualização recebe "recarregue a página" em vez de gravar. Fora da compilação
 * (desenvolvimento e testes), é fixa.
 */
export const VERSAO_DO_APP = typeof __VERSAO_DO_APP__ === 'string' ? __VERSAO_DO_APP__ : 'desenvolvimento';

// MUDANÇA NO REGRA+: o servidor do gerador (o app Hono de criarApp) roda aqui no navegador. `pedir()` fala com o app
// ligado em vez de usar fetch.
type ServidorLigado = { request: Hono['request'] };
let servidorLigado: ServidorLigado | null = null;

/** Liga o app que atende os pedidos da api (o `criarApp` com os repositórios do dono). */
export function ligarServidor(app: ServidorLigado): void {
  servidorLigado = app;
}

/**
 * SÓ PARA OS TESTES (o `preparar-telas` chama depois de cada um; o app nunca chama): esquece o servidor, as urls e a
 * função que as acha, para um teste que não prepara a api falhar em vez de usar a do anterior.
 */
export function reiniciarApiParaTestes(): void {
  servidorLigado = null;
  emAndamento = 0;
  resolverUrls = null;
  urlsDasImagens.clear();
}

/** O app ligado; sem ele, o pedido falha como "sem conexão". */
function servidorAtual(): ServidorLigado {
  if (!servidorLigado) throw new Error('Nenhum servidor ligado');
  return servidorLigado;
}

/** O texto que o onError do servidor (servidor/app.ts) manda para um erro que não esperava. */
const ERRO_GENERICO_DO_SERVIDOR = 'Erro inesperado no servidor (veja o terminal)';

// MUDANÇA NO REGRA+: conta os pedidos em andamento. Ao trocar de dono o servidor só é religado depois que eles acabam,
// senão um envio que ainda sai (o do desmonte da tela, que encadeia outro) cairia nos repositórios do dono novo.
let emAndamento = 0;

/** Quanto a troca de dono espera os pedidos em andamento (o fetch do supabase-js não tem prazo próprio). */
const LIMITE_DA_ESPERA_MS = 10_000;

/**
 * Resolve quando não há mais pedido em andamento nem um novo começando logo em seguida, ou quando passa o limite
 * (aí avisa no console e deixa religar): um pedido pendurado já segura o app de antes, porque o servidor é lido quando o
 * pedido começa; só não pode prender a tela no Spinner para sempre.
 */
export async function aguardarPedidos(limiteMs: number = LIMITE_DA_ESPERA_MS): Promise<void> {
  let desistiu = false;
  const esperar = (async () => {
    do {
      while (emAndamento > 0 && !desistiu) await new Promise<void>((ok) => setTimeout(ok, 0));
      // Um envio encadeado começa na volta do anterior: dá uma volta antes de dar por terminado.
      await new Promise<void>((ok) => setTimeout(ok, 0));
    } while (emAndamento > 0 && !desistiu);
  })();
  let relogio: ReturnType<typeof setTimeout> | undefined;
  const passouDoLimite = new Promise<boolean>((ok) => {
    relogio = setTimeout(() => ok(true), limiteMs);
  });
  const estourou = await Promise.race([esperar.then(() => false), passouDoLimite]);
  clearTimeout(relogio);
  if (estourou) {
    desistiu = true;
    console.warn(`Troca de dono: ${emAndamento} pedido(s) ainda em andamento depois de ${limiteMs / 1000} s; seguindo mesmo assim.`); // TEXTO NOVO
  }
}

async function pedir<T>(caminho: string, opcoes: RequestInit = {}): Promise<T> {
  emAndamento++;
  try {
    return await pedirSemContar<T>(caminho, opcoes);
  } finally {
    emAndamento--;
  }
}

async function pedirSemContar<T>(caminho: string, opcoes: RequestInit): Promise<T> {
  const cabecalhos = { ...(typeof opcoes.body === 'string' ? { 'Content-Type': 'application/json' } : {}), 'X-Versao-Do-App': VERSAO_DO_APP };
  let resposta: Response;
  try {
    resposta = await servidorAtual().request(caminho, { ...opcoes, headers: { ...cabecalhos, ...opcoes.headers } });
  } catch {
    throw new ErroApi('Não foi possível falar com o servidor.', 0); // TEXTO NOVO
  }
  if (resposta.status === 204) return undefined as T;
  const corpo: unknown = await resposta.json().catch(() => null);
  if (!resposta.ok) {
    const mensagem = (corpo as { erro?: unknown } | null)?.erro;
    // MUDANÇA NO REGRA+: o texto genérico do servidor manda olhar o terminal, que não existe no navegador. A pessoa vê
    // uma mensagem que faz sentido aqui, e o erro original vai para o console.
    if (resposta.status === 500 && mensagem === ERRO_GENERICO_DO_SERVIDOR) {
      console.error(`Erro ${resposta.status} em ${caminho}: ${mensagem}`);
      throw new ErroApi('Não foi possível concluir agora. Confira a sua conexão e tente de novo.', resposta.status); // TEXTO NOVO
    }
    throw new ErroApi(typeof mensagem === 'string' ? mensagem : `Erro ${resposta.status} no servidor`, resposta.status);
  }
  return corpo as T;
}

export interface ListaDeCardapios {
  cardapios: ResumoCardapio[];
  problemas: string[];
}

/** Cardápio apagado, na Lixeira: `chave` é o registro dele lá. */
export interface CardapioNaLixeira {
  chave: string;
  apagadoEm: string | null;
  resumo: ResumoCardapio;
  /** O cardápio apagado inteiro (desde 06/10/2026): a capa do cartão na Lixeira; sem o campo numa resposta antiga. */
  cardapio?: Cardapio;
}

/** Último envio de cada cardápio: abrir um cardápio espera o envio feito ao sair da tela terminar. */
const envios = new Map<string, Promise<unknown>>();

/** Guarda o envio como o último do cardápio (abrir o cardápio espera ele terminar). */
function registrarEnvio<T>(id: string, envio: Promise<T>): Promise<T> {
  const concluido = envio.catch(() => undefined);
  envios.set(id, concluido);
  void concluido.then(() => {
    if (envios.get(id) === concluido) envios.delete(id);
  });
  return envio;
}

const enderecoDoCardapio = (id: string) => `/api/cardapios/${encodeURIComponent(id)}`;

/** `versaoBase` = hora da versão do servidor em que a tela está: o servidor não grava por cima de uma mais nova. */
const enviarCardapio = (cardapio: Cardapio, versaoBase?: string) =>
  pedir<Cardapio>(enderecoDoCardapio(cardapio.id), {
    method: 'PUT',
    body: JSON.stringify(cardapio),
    headers: versaoBase === undefined ? undefined : { 'X-Versao-Base': versaoBase },
  });

function salvarCardapio(cardapio: Cardapio, versaoBase?: string): Promise<Cardapio> {
  return registrarEnvio(cardapio.id, enviarCardapio(cardapio, versaoBase));
}

/**
 * Renomeia pela lista: lê o cardápio guardado e grava com o nome novo, com a conferência de versão. A leitura e o
 * envio contam como um envio só: abrir o cardápio logo depois espera os dois (e não abre a versão de antes).
 */
function renomearCardapio(id: string, nome: string): Promise<Cardapio> {
  const anterior = envios.get(id);
  return registrarEnvio(
    id,
    (async () => {
      if (anterior) await anterior;
      const cardapio = await pedir<Cardapio>(enderecoDoCardapio(id));
      return enviarCardapio({ ...cardapio, nome }, cardapio.atualizadoEm);
    })(),
  );
}

// MUDANÇA NO REGRA+ (parte 3, revisão final): o descarte do cardápio novo são três pedidos (arquivar, achar na Lixeira, apagar de
// vez). Contam como um envio só: abrir o cardápio no meio deles espera o fim e diz que ele não existe, em vez de abrir um
// cardápio que vai sumir. Dentro da tarefa, `api.cardapio` esperaria por ela mesma: a leitura é `api.cardapioGuardado`.
/** Roda a tarefa como um envio do cardápio, depois do que estiver em andamento (sem nenhum, começa na hora). */
function emSeguida<T>(id: string, tarefa: () => Promise<T>): Promise<T> {
  const anterior = envios.get(id);
  return registrarEnvio(
    id,
    (async () => {
      if (anterior) await anterior;
      return tarefa();
    })(),
  );
}

export const api = {
  catalogo: () => pedir<Catalogo>('/api/catalogo'),
  cardapios: () => pedir<ListaDeCardapios>('/api/cardapios'),
  cardapio: async (id: string) => {
    while (envios.has(id)) await envios.get(id);
    return atualizarFluxo(await prepararAsImagensDo(await pedir<Cardapio>(enderecoDoCardapio(id))));
  },
  /** MUDANÇA NO REGRA+: o cardápio como está no servidor agora, sem esperar os envios (para dentro de `emSeguida`). */
  cardapioGuardado: (id: string) => pedir<Cardapio>(enderecoDoCardapio(id)),
  emSeguida, // MUDANÇA NO REGRA+
  criarCardapio: (dados: { nome: string; convidados: number | null }) =>
    pedir<Cardapio>('/api/cardapios', { method: 'POST', body: JSON.stringify(dados) }),
  /** "Usar para um cliente": cria a proposta do cliente, cópia do cardápio pronto. */
  usarParaCliente: (id: string) => pedir<Cardapio>(`${enderecoDoCardapio(id)}/copia`, { method: 'POST' }),
  salvarCardapio,
  renomearCardapio,
  arquivarCardapio: (id: string) => pedir<void>(enderecoDoCardapio(id), { method: 'DELETE' }),
  lixeira: async () => {
    const { itens } = await pedir<{ itens: CardapioNaLixeira[] }>('/api/lixeira');
    // Uma chamada só para as fotos de todos os cardápios apagados (e não uma por cardápio)
    const nomes = [...new Set(itens.flatMap((item) => (item.cardapio ? nomesDasImagens(item.cardapio) : [])))];
    if (nomes.length > 0) await prepararImagens(nomes).catch(() => undefined);
    return { itens };
  },
  restaurarCardapio: (chave: string) => pedir<void>(`/api/lixeira/${encodeURIComponent(chave)}/restaurar`, { method: 'POST' }),
  apagarDeVez: (chave: string) => pedir<void>(`/api/lixeira/${encodeURIComponent(chave)}`, { method: 'DELETE' }),
  formatos: () => pedir<BibliotecaDeFormatos>('/api/formatos'),
  salvarFormatos: (biblioteca: BibliotecaDeFormatos) =>
    pedir<BibliotecaDeFormatos>('/api/formatos', { method: 'PUT', body: JSON.stringify(biblioteca) }),
  itens: () => pedir<BibliotecaDeItens>('/api/itens'),
  salvarItens: (biblioteca: BibliotecaDeItens) => pedir<BibliotecaDeItens>('/api/itens', { method: 'PUT', body: JSON.stringify(biblioteca) }),
  pastas: () => pedir<BibliotecaDePastas>('/api/pastas'),
  salvarPastas: (biblioteca: BibliotecaDePastas) => pedir<BibliotecaDePastas>('/api/pastas', { method: 'PUT', body: JSON.stringify(biblioteca) }),
  buffet: () => pedir<PerfilDoBuffet>('/api/buffet'),
  salvarBuffet: (perfil: PerfilDoBuffet) => pedir<PerfilDoBuffet>('/api/buffet', { method: 'PUT', body: JSON.stringify(perfil) }),
  servicos: () => pedir<BibliotecaDeServicos>('/api/servicos'),
  salvarServicos: (biblioteca: BibliotecaDeServicos) => pedir<BibliotecaDeServicos>('/api/servicos', { method: 'PUT', body: JSON.stringify(biblioteca) }),
  adicionais: () => pedir<BibliotecaDeAdicionais>('/api/adicionais'),
  salvarAdicionais: (biblioteca: BibliotecaDeAdicionais) => pedir<BibliotecaDeAdicionais>('/api/adicionais', { method: 'PUT', body: JSON.stringify(biblioteca) }),
  paletas: () => pedir<BibliotecaDePaletas>('/api/paletas'),
  salvarPaletas: (biblioteca: BibliotecaDePaletas) => pedir<BibliotecaDePaletas>('/api/paletas', { method: 'PUT', body: JSON.stringify(biblioteca) }),
  enviarImagem: (arquivo: File) => {
    const dados = new FormData();
    dados.append('arquivo', arquivo);
    return pedir<{ arquivo: string; url: string }>('/api/uploads', { method: 'POST', body: dados });
  },
};

// MUDANÇA NO REGRA+: a url de cada imagem vem de um mapa em memória, preenchido por `prepararImagens` com a função
// ligada em `ligarUrls` (as fotos não são servidas por /api/uploads aqui).
const urlsDasImagens = new Map<string, string>();
let resolverUrls: ((arquivos: string[]) => Promise<Map<string, string>>) | null = null;

/** Liga a função que acha a url de cada imagem. */
export function ligarUrls(resolver: (arquivos: string[]) => Promise<Map<string, string>>): void {
  resolverUrls = resolver;
}

/** Preenche o mapa de urls com as das imagens pedidas (sem função ligada, não faz nada). */
export async function prepararImagens(arquivos: string[]): Promise<void> {
  if (!resolverUrls) return;
  // MUDANÇA NO REGRA+: conta como pedido em andamento (a assinatura das urls sai fora de `pedir`): a troca de dono espera
  // também por ela, e o contador não zera no meio de uma sequência (ler o cardápio, depois preparar as fotos).
  emAndamento++;
  try {
    for (const [arquivo, url] of await resolverUrls(arquivos)) urlsDasImagens.set(arquivo, url);
  } finally {
    emAndamento--;
  }
}

export const urlDaImagem = (arquivo: string) => urlsDasImagens.get(arquivo) ?? '';

// MUDANÇA NO REGRA+: toda imagem guardada num cardápio (logo e fotos da proposta, fotos dos momentos, foto dos adicionais) só
// tem url depois de `prepararImagens` (o bucket é privado). O cardápio lido (tela, capa do cartão, impressão) e os da Lixeira
// passam por aqui antes de chegar às telas. Se o resolvedor falhar, o cardápio abre do mesmo jeito, sem as imagens.
/** Os nomes dos arquivos das imagens guardadas no cardápio, sem repetir e sem os vazios. */
function nomesDasImagens(cardapio: Cardapio): string[] {
  const { fotos, momentos, adicionais } = cardapio.proposta;
  return [
    ...new Set(
      [
        ...Object.values(fotos),
        ...momentos.flatMap((momento) => momento.fotos),
        ...Object.values(adicionais).flatMap((adicional) => (adicional.foto ? [adicional.foto] : [])),
      ].filter((nome) => nome !== ''),
    ),
  ];
}

async function prepararAsImagensDo(cardapio: Cardapio): Promise<Cardapio> {
  const nomes = nomesDasImagens(cardapio);
  if (nomes.length > 0) await prepararImagens(nomes).catch(() => undefined);
  return cardapio;
}
