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
import type { Cardapio } from '@/cardapios/nucleo/modelo';
import { BIBLIOTECA_DE_PALETAS_VAZIA, type BibliotecaDePaletas } from '@/cardapios/nucleo/paletas-salvas';
import { BIBLIOTECA_DE_PASTAS_VAZIA, type BibliotecaDePastas } from '@/cardapios/nucleo/pastas';
import { catalogoGravado } from './catalogo-gravado';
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
}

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
 * Um servidor dos cardápios com dados em memória e o catálogo gravado, que começa com os cardápios, a biblioteca de
 * formatos, os itens da equipe, as pastas, os conjuntos de cores, o Meu buffet, os serviços e os adicionais pedidos.
 */
export function criarServidorEmMemoria(
  cardapiosIniciais: readonly Cardapio[] = [],
  formatosIniciais: BibliotecaDeFormatos = BIBLIOTECA_VAZIA,
  itensIniciais: BibliotecaDeItens = BIBLIOTECA_DE_ITENS_VAZIA,
  pastasIniciais: BibliotecaDePastas = BIBLIOTECA_DE_PASTAS_VAZIA,
  paletasIniciais: BibliotecaDePaletas = BIBLIOTECA_DE_PALETAS_VAZIA,
  buffetInicial: PerfilDoBuffet = PERFIL_DO_BUFFET_VAZIO,
  servicosIniciais: BibliotecaDeServicos = BIBLIOTECA_DE_SERVICOS_VAZIA,
  adicionaisIniciais: BibliotecaDeAdicionais = BIBLIOTECA_DE_ADICIONAIS_INICIAL,
): ServidorEmMemoria {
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
      return bytes ? { bytes, tipo: 'image/png' } : null;
    },
  };

  const app = criarApp({
    catalogo: catalogoGravado(),
    cardapios: repositorioDeCardapios,
    formatos: formatos.repositorio,
    itens: itens.repositorio,
    pastas: pastas.repositorio,
    paletas: paletas.repositorio,
    buffet: buffet.repositorio,
    servicos: servicos.repositorio,
    adicionais: adicionais.repositorio,
    imagens: repositorioDeImagens,
    agora: () => AGORA,
    novoId: () => `cardapio-novo-${++novos}`,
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
  };
}
