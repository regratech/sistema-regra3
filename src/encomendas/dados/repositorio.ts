// O repositório das Encomendas, chamado do Regra+: o mesmo protocolo da tela das
// Encomendas (POST /api/repositorio com { grupo, metodo, args }), mas autenticado
// pelo token do Regra+ (chamarEncomendas).
import { supabase } from '@/integrations/supabase/client';
import {
  buscarEntrada,
  chamarEncomendas,
  ENDERECO_DAS_ENCOMENDAS,
  enderecoDaLojaDaSessao,
  ErroDasEncomendas,
  MENSAGEM_PADRAO,
  MENSAGEM_SESSAO_TERMINOU,
  useEntradaNasEncomendas,
} from './api';
import { enderecoDaMidiaNaLoja } from './midias';

interface RespostaDoRepositorio<T> {
  resultado?: T;
  vazio?: boolean;
  versao?: number;
}

export const MENSAGEM_ENVIO_FALHOU = 'Não foi possível enviar o arquivo. Tente novamente.';

/** O PUT do arquivo no servidor local (sem o armazenamento): pela ponte, com o token, como a tela de origem com o cookie. */
async function mandarPelaPonte(caminho: string, cabecalhos: Record<string, string>, bytes: Uint8Array): Promise<void> {
  const { data } = await supabase.auth.getSession();
  const token = data?.session?.access_token;
  if (!token) throw new ErroDasEncomendas(MENSAGEM_SESSAO_TERMINOU, 401);
  let resposta: Response;
  try {
    resposta = await fetch(ENDERECO_DAS_ENCOMENDAS + caminho, {
      method: 'PUT',
      credentials: 'omit',
      headers: { ...cabecalhos, Authorization: `Bearer ${token}` },
      body: bytes,
    });
  } catch {
    throw new ErroDasEncomendas(MENSAGEM_ENVIO_FALHOU, 0);
  }
  if (resposta.ok) return;
  if (resposta.status === 401) throw new ErroDasEncomendas(MENSAGEM_SESSAO_TERMINOU, 401);
  const corpo = (await resposta.json().catch(() => null)) as { erro?: unknown } | null;
  throw new ErroDasEncomendas(typeof corpo?.erro === 'string' && corpo.erro ? corpo.erro : MENSAGEM_ENVIO_FALHOU, resposta.status);
}

/**
 * O `enviarArquivos` das Encomendas: cada arquivo (data URL) que a tela pôs nos argumentos vai DIRETO para o
 * armazenamento antes da chamada. O servidor dá um endereço curto e assinado (`POST /api/envios`, pela ponte, com o
 * token), o arquivo vai para lá (sem o token: o endereço assinado já basta) e no lugar dele segue só a referência
 * `envio:<id>`. Qualquer falha para tudo antes da chamada do repositório: nada é gravado pela metade.
 */
async function enviarArquivos(valor: unknown, daConta?: string): Promise<unknown> {
  if (typeof valor === 'string') {
    const achado = /^data:([^;,]+);base64,/.exec(valor.slice(0, 200));
    if (!achado) return valor;
    const binario = atob(valor.slice(achado[0].length));
    const bytes = Uint8Array.from(binario, (c) => c.charCodeAt(0));
    let destino: { referencia?: string; url?: string; cabecalhos?: Record<string, string> } | undefined;
    try {
      destino = await chamarEncomendas('/api/envios', {
        method: 'POST',
        body: JSON.stringify({ tipo: achado[1], tamanho: bytes.length }),
      }, { daConta });
    } catch (erro) {
      // a recusa do servidor (tipo ou tamanho) e a sessão terminada seguem com o texto delas; rede fora, 5xx e a
      // resposta sem texto viram a mensagem do envio
      const generico = erro instanceof ErroDasEncomendas && (erro.status === 0 || erro.status >= 500 || erro.message === MENSAGEM_PADRAO);
      if (generico) throw new ErroDasEncomendas(MENSAGEM_ENVIO_FALHOU, erro.status);
      throw erro;
    }
    if (!destino?.referencia || !destino.url) throw new ErroDasEncomendas(MENSAGEM_ENVIO_FALHOU, 0);
    if (destino.url.startsWith('/')) {
      // sem o armazenamento (o servidor no computador): o endereço é da própria API
      await mandarPelaPonte(destino.url, destino.cabecalhos ?? {}, bytes);
      return destino.referencia;
    }
    let resposta: Response;
    try {
      resposta = await fetch(destino.url, { method: 'PUT', credentials: 'omit', headers: { ...destino.cabecalhos }, body: bytes });
    } catch {
      throw new ErroDasEncomendas(MENSAGEM_ENVIO_FALHOU, 0);
    }
    if (!resposta.ok) throw new ErroDasEncomendas(MENSAGEM_ENVIO_FALHOU, resposta.status);
    return destino.referencia;
  }
  if (Array.isArray(valor)) return Promise.all(valor.map((v) => enviarArquivos(v, daConta)));
  if (valor && typeof valor === 'object') {
    const pares = await Promise.all(Object.entries(valor).map(async ([k, v]) => [k, await enviarArquivos(v, daConta)] as const));
    return Object.fromEntries(pares);
  }
  return valor;
}

/** Os endereços de mídia que a <img> pede sem o token; a imagem da embalagem e o comprovante vêm pela ponte. */
const ehMidiaDaLoja = (texto: string) =>
  texto.startsWith('/api/midia/') && !texto.startsWith('/api/midia/embalagem/') && !texto.startsWith('/api/midia/comprovante/');

function temMidiaDaLoja(valor: unknown): boolean {
  if (typeof valor === 'string') return ehMidiaDaLoja(valor);
  if (Array.isArray(valor)) return valor.some(temMidiaDaLoja);
  if (valor && typeof valor === 'object') return Object.values(valor).some(temMidiaDaLoja);
  return false;
}

/** O `comAbaNasMidias` das Encomendas: os endereços `/api/midia/...` da resposta passam a ser os da loja da entrada. */
function comEnderecoDasMidias(valor: unknown, loja: string | undefined): unknown {
  if (typeof valor === 'string') return ehMidiaDaLoja(valor) ? enderecoDaMidiaNaLoja(valor, loja) : valor;
  if (Array.isArray(valor)) return valor.map((v) => comEnderecoDasMidias(v, loja));
  if (valor && typeof valor === 'object') return Object.fromEntries(Object.entries(valor).map(([k, v]) => [k, comEnderecoDasMidias(v, loja)]));
  return valor;
}

export const chamarRepositorio = <T>(grupo: string, metodo: string, ...args: unknown[]): Promise<T> => chamarRepositorioDaConta<T>(undefined, grupo, metodo, ...args);

/** O mesmo, só se a sessão ainda for da conta `daConta`; senão recusa sem pedir nada ao servidor (`undefined`: qualquer uma). */
export async function chamarRepositorioDaConta<T>(daConta: string | undefined, grupo: string, metodo: string, ...args: unknown[]): Promise<T> {
  // JSON troca `undefined` por `null` dentro de listas: argumentos opcionais vazios do fim não vão
  const enviados = [...args];
  while (enviados.length && enviados[enviados.length - 1] === undefined) enviados.pop();
  const comEnvios = (await enviarArquivos(enviados, daConta)) as unknown[];
  const corpo = await chamarEncomendas<RespostaDoRepositorio<T>>('/api/repositorio', {
    method: 'POST',
    body: JSON.stringify({ grupo, metodo, args: comEnvios }),
  }, { daConta });
  const resultado = corpo.vazio ? undefined : corpo.resultado;
  if (!temMidiaDaLoja(resultado)) return resultado as T;
  // a loja ainda não é conhecida para o usuário da sessão (ou o vínculo mudou): lê a entrada antes (sem ela, os
  // endereços ficam como vieram, nunca os de outra loja)
  const loja = (await enderecoDaLojaDaSessao()) ?? (await buscarEntrada().then((e) => e?.loja?.endereco, () => undefined));
  return comEnderecoDasMidias(resultado, loja) as T;
}

/** As chaves de consulta das telas de pedidos. Todas começam por 'encomendas' (o vigia da versão invalida por aí). */
export const chavesDasEncomendas = {
  pedidos: ['encomendas', 'pedidos'] as const,
  pedido: (id: string) => ['encomendas', 'pedido', id] as const,
  configuracao: ['encomendas', 'configuracao'] as const,
  veiculos: ['encomendas', 'veiculos'] as const,
  entregadores: ['encomendas', 'entregadores'] as const,
  avaliacoes: ['encomendas', 'avaliacoes'] as const,
  notificacoes: (id: string) => ['encomendas', 'notificacoes', id] as const,
  // Produção, Compras e Cozinha
  produtos: ['encomendas', 'produtos'] as const,
  receitas: ['encomendas', 'receitas'] as const,
  precos: ['encomendas', 'precos'] as const,
  insumos: ['encomendas', 'insumos'] as const,
  preparos: ['encomendas', 'preparos'] as const,
  movimentacoes: ['encomendas', 'movimentacoes'] as const,
  listaDeCompras: ['encomendas', 'lista-de-compras'] as const,
  faltas: ['encomendas', 'producao-faltas'] as const,
  tarefas: ['encomendas', 'tarefas'] as const,
  comandas: ['encomendas', 'comandas'] as const,
  equipe: ['encomendas', 'equipe-da-cozinha'] as const,
  planos: ['encomendas', 'planos-de-evento'] as const,
  // Produtos e Embalagens (os ícones começam pela chave das categorias: invalidarCategorias refaz os dois)
  embalagens: ['encomendas', 'embalagens'] as const,
  fornecedores: ['encomendas', 'fornecedores'] as const,
  categorias: ['encomendas', 'categorias'] as const,
  iconesDasCategorias: ['encomendas', 'categorias', 'icones'] as const,
  // Configurações da loja (a configuração e os entregadores estão no começo)
  frete: ['encomendas', 'frete'] as const,
  cupons: ['encomendas', 'cupons'] as const,
  contatoDoBuffet: ['encomendas', 'contato-do-buffet'] as const,
  usuarios: ['encomendas', 'usuarios'] as const,
  identidade: ['encomendas', 'identidade'] as const,
};

/** O papel da conta na loja: 'adm' mexe, 'leitura' só vê. Indefinido enquanto a entrada não chegou. */
export const usePapelNasEncomendas = (): 'adm' | 'leitura' | undefined => useEntradaNasEncomendas().data?.papel;
