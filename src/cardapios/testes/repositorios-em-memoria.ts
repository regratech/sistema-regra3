// MUDANÇA NO REGRA+: o gerador montava estes repositórios dentro de testes/telas-apoio.tsx e respondia ao `fetch` por eles.
// Aqui a api chama `app.request` (ver dados/api.ts), então eles viram um módulo à parte, sem React nem vitest: serve aos
// testes de tela (src/cardapios/telas/testes-apoio) e ao harness da Task 9. Ligar o app à api: `ligarServidor(servidor.app)`.
import { criarApp } from '@/cardapios/servidor/app';
import type { CardapioRepo, ImagemRepo } from '@/cardapios/servidor/repositorios';
import { BIBLIOTECA_VAZIA, type BibliotecaDeFormatos } from '@/cardapios/nucleo/formatos';
import { BIBLIOTECA_DE_ITENS_VAZIA, type BibliotecaDeItens } from '@/cardapios/nucleo/itens-proprios';
import { PERFIL_DO_BUFFET_VAZIO, type PerfilDoBuffet } from '@/cardapios/nucleo/meu-buffet';
import { BIBLIOTECA_DE_SERVICOS_VAZIA, type BibliotecaDeServicos } from '@/cardapios/nucleo/servicos-proprios';
import { BIBLIOTECA_DE_ADICIONAIS_INICIAL, type BibliotecaDeAdicionais } from '@/cardapios/nucleo/adicionais';
import type { Cardapio, Catalogo } from '@/cardapios/nucleo/modelo';
import { BIBLIOTECA_DE_PALETAS_VAZIA, type BibliotecaDePaletas } from '@/cardapios/nucleo/paletas-salvas';
import { BIBLIOTECA_DE_PASTAS_VAZIA, type BibliotecaDePastas } from '@/cardapios/nucleo/pastas';
import { AGORA } from './comandos-apoio';

export interface ServidorEmMemoria {
  /** O app Hono de `criarApp`, para `ligarServidor`. */
  app: ReturnType<typeof criarApp>;
  /** Cardápios gravados, por id. */
  cardapios: Map<string, Cardapio>;
  /** Cardápios apagados (a Lixeira), pelo registro de cada um. */
  lixeira: Map<string, Cardapio>;
  /** Biblioteca de formatos gravada (formatos próprios e nomes trocados). */
  formatos: () => BibliotecaDeFormatos;
  /** Itens da equipe gravados (Banco de itens). */
  itens: () => BibliotecaDeItens;
  /** Pastas de Meus cardápios gravadas. */
  pastas: () => BibliotecaDePastas;
  /** Conjuntos de cores salvos gravados. */
  paletas: () => BibliotecaDePaletas;
  /** Meu buffet gravado (o nome, os contatos e os logos, os mesmos em todos os cardápios). */
  buffet: () => PerfilDoBuffet;
  /** Serviços do dono do buffet gravados (para marcar em todos os cardápios). */
  servicos: () => BibliotecaDeServicos;
  /** Banco de adicionais da proposta gravado. */
  adicionais: () => BibliotecaDeAdicionais;
  /** As fotos guardadas, por nome de arquivo. */
  imagens: Map<string, Uint8Array>;
  /**
   * Endereços (data URLs) das fotos guardadas, para `ligarUrls` no navegador: o harness mostra as fotos enviadas.
   * Sem blob nem node:, funciona em qualquer ambiente.
   */
  urlsEmMemoria: (arquivos: string[]) => Promise<Map<string, string>>;
}

/** O que o servidor em memória começa tendo; só o catálogo é obrigatório (o módulo não lê arquivos: não depende de node:). */
export interface OpcoesDoServidorEmMemoria {
  catalogo: Catalogo;
  cardapios?: readonly Cardapio[];
  formatos?: BibliotecaDeFormatos;
  itens?: BibliotecaDeItens;
  pastas?: BibliotecaDePastas;
  paletas?: BibliotecaDePaletas;
  buffet?: PerfilDoBuffet;
  servicos?: BibliotecaDeServicos;
  adicionais?: BibliotecaDeAdicionais;
  agora?: () => string;
  novoId?: () => string;
}

const TIPOS_DE_IMAGEM: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp' };

/** O tipo da imagem pela extensão do nome (as que o servidor aceita: png, jpg e webp; sem extensão conhecida, png). */
const tipoDaImagem = (arquivo: string): string => TIPOS_DE_IMAGEM[arquivo.split('.').pop()?.toLowerCase() ?? ''] ?? 'image/png';

/** Biblioteca guardada na memória (formatos, itens, pastas): o repositório e o que foi gravado por último. */
function bibliotecaEmMemoria<T>(inicial: T) {
  let atual = structuredClone(inicial);
  return {
    repositorio: {
      obter: async () => structuredClone(atual),
      gravar: async (biblioteca: T) => {
        atual = structuredClone(biblioteca);
      },
    },
    atual: () => atual,
  };
}

/**
 * Um servidor dos cardápios com dados em memória e o catálogo de `opcoes.catalogo`, que começa com os cardápios, a biblioteca de
 * formatos, os itens da equipe, as pastas, os conjuntos de cores, o Meu buffet, os serviços e os adicionais pedidos.
 */
export function criarServidorEmMemoria(opcoes: OpcoesDoServidorEmMemoria): ServidorEmMemoria {
  const {
    cardapios: cardapiosIniciais = [],
    formatos: formatosIniciais = BIBLIOTECA_VAZIA,
    itens: itensIniciais = BIBLIOTECA_DE_ITENS_VAZIA,
    pastas: pastasIniciais = BIBLIOTECA_DE_PASTAS_VAZIA,
    paletas: paletasIniciais = BIBLIOTECA_DE_PALETAS_VAZIA,
    buffet: buffetInicial = PERFIL_DO_BUFFET_VAZIO,
    servicos: servicosIniciais = BIBLIOTECA_DE_SERVICOS_VAZIA,
    adicionais: adicionaisIniciais = BIBLIOTECA_DE_ADICIONAIS_INICIAL,
  } = opcoes;
  const cardapios = new Map(cardapiosIniciais.map((cardapio) => [cardapio.id, structuredClone(cardapio)]));
  const formatos = bibliotecaEmMemoria(formatosIniciais);
  const itens = bibliotecaEmMemoria(itensIniciais);
  const pastas = bibliotecaEmMemoria(pastasIniciais);
  const paletas = bibliotecaEmMemoria(paletasIniciais);
  const buffet = bibliotecaEmMemoria(buffetInicial);
  const servicos = bibliotecaEmMemoria(servicosIniciais);
  const adicionais = bibliotecaEmMemoria(adicionaisIniciais);
  const imagens = new Map<string, Uint8Array>();
  const lixeira = new Map<string, Cardapio>();
  let novos = 0;

  const repositorioDeCardapios: CardapioRepo = {
    listar: async () => ({ cardapios: [...cardapios.values()].map((cardapio) => structuredClone(cardapio)), problemas: [] }),
    obter: async (id) => structuredClone(cardapios.get(id) ?? null),
    gravar: async (cardapio) => {
      cardapios.set(cardapio.id, structuredClone(cardapio));
    },
    arquivar: async (id) => {
      const cardapio = cardapios.get(id);
      if (cardapio) lixeira.set(`${id}-apagado`, cardapio);
      return cardapios.delete(id);
    },
    listarLixeira: async () => [...lixeira].map(([chave, cardapio]) => ({ chave, apagadoEm: AGORA, cardapio: structuredClone(cardapio) })),
    restaurar: async (chave) => {
      const cardapio = lixeira.get(chave);
      if (!cardapio) return 'naoExiste';
      if (cardapios.has(cardapio.id)) return 'jaExiste';
      cardapios.set(cardapio.id, cardapio);
      lixeira.delete(chave);
      return 'ok';
    },
    apagarDeVez: async (chave) => lixeira.delete(chave),
  };
  const repositorioDeImagens: ImagemRepo = {
    salvar: async (bytes, extensao) => {
      const nome = `00000000-0000-4000-8000-${String(imagens.size + 1).padStart(12, '0')}.${extensao}`;
      imagens.set(nome, bytes);
      return nome;
    },
    obter: async (nome) => {
      const bytes = imagens.get(nome);
      return bytes ? { bytes, tipo: tipoDaImagem(nome) } : null;
    },
  };

  const app = criarApp({
    catalogo: opcoes.catalogo,
    cardapios: repositorioDeCardapios,
    formatos: formatos.repositorio,
    itens: itens.repositorio,
    pastas: pastas.repositorio,
    paletas: paletas.repositorio,
    buffet: buffet.repositorio,
    servicos: servicos.repositorio,
    adicionais: adicionais.repositorio,
    imagens: repositorioDeImagens,
    agora: opcoes.agora ?? (() => AGORA),
    novoId: opcoes.novoId ?? (() => `cardapio-novo-${++novos}`),
  });
  return {
    app,
    cardapios,
    lixeira,
    formatos: formatos.atual,
    itens: itens.atual,
    pastas: pastas.atual,
    paletas: paletas.atual,
    buffet: buffet.atual,
    servicos: servicos.atual,
    adicionais: adicionais.atual,
    imagens,
    urlsEmMemoria: async (arquivos) => {
      const urls = new Map<string, string>();
      for (const arquivo of arquivos) {
        const bytes = imagens.get(arquivo);
        if (!bytes) continue;
        let binario = '';
        for (const byte of bytes) binario += String.fromCharCode(byte);
        urls.set(arquivo, `data:${tipoDaImagem(arquivo)};base64,${btoa(binario)}`);
      }
      return urls;
    },
  };
}
