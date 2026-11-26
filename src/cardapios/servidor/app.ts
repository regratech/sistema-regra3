import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';
import { calcularCardapio } from '@/cardapios/nucleo/calculo/cardapio';
import { indexarCatalogo } from '@/cardapios/nucleo/catalogo';
import { criarCardapio } from '@/cardapios/nucleo/criar-cardapio';
import { bibliotecaDeFormatosSchema, conferirBiblioteca } from '@/cardapios/nucleo/formatos';
import { bibliotecaDeItensSchema, conferirBibliotecaDeItens } from '@/cardapios/nucleo/itens-proprios';
import { cardapioSchema, type Cardapio, type Catalogo } from '@/cardapios/nucleo/modelo';
import { copiarParaCliente, MOTIVO_NAO_E_PRONTO } from '@/cardapios/nucleo/copia-para-cliente';
import { PERFIL_DO_BUFFET_VAZIO, perfilDoBuffetSchema, type PerfilDoBuffet } from '@/cardapios/nucleo/meu-buffet';
import { BIBLIOTECA_DE_SERVICOS_VAZIA, bibliotecaDeServicosSchema, type BibliotecaDeServicos } from '@/cardapios/nucleo/servicos-proprios';
import { BIBLIOTECA_DE_ADICIONAIS_INICIAL, bibliotecaDeAdicionaisSchema, type BibliotecaDeAdicionais } from '@/cardapios/nucleo/adicionais';
import { bibliotecaDePaletasSchema, conferirPaletas } from '@/cardapios/nucleo/paletas-salvas';
import { bibliotecaDePastasSchema, conferirPastas } from '@/cardapios/nucleo/pastas';
import { PALETAS } from '@/cardapios/modelos/comum/paletas';
import { ordenarPorAtualizacao, resumirCardapio } from '@/cardapios/nucleo/resumo-cardapio';
import { validar, type Validacao } from '@/cardapios/nucleo/validacao';
import { ArquivoInvalido } from './repositorios';
import {
  extensaoDaImagem,
  TAMANHO_MAXIMO_IMAGEM,
  type CardapioRepo,
  type FormatosRepo,
  type ImagemRepo,
  type ItensRepo,
  type PaletasRepo,
  type BuffetRepo,
  type PastasRepo,
  type ServicosRepo,
  type AdicionaisRepo,
} from './repositorios';

export interface DependenciasApi {
  catalogo: Catalogo;
  cardapios: CardapioRepo;
  formatos: FormatosRepo;
  itens: ItensRepo;
  pastas: PastasRepo;
  paletas: PaletasRepo;
  /** Meu buffet (pedido de 01/10/2026); sem o repositório, fica só na memória (os testes de antes). */
  buffet?: BuffetRepo;
  /** Serviços do dono do buffet (pedido de 02/10/2026); sem o repositório, ficam só na memória. */
  servicos?: ServicosRepo;
  /** Banco de adicionais da proposta (pedido de 02/10/2026); sem o repositório, fica só na memória. */
  adicionais?: AdicionaisRepo;
  imagens: ImagemRepo;
  /** Relógio e gerador de ids (fixos nos testes). */
  agora?: () => string;
  novoId?: () => string;
  /**
   * Versão da tela servida (dist/versao-do-app.txt): só grava pedidos dessa tela, e a aba aberta antes de uma
   * atualização recebe "recarregue a página". Sem ela (desenvolvimento e testes), não confere.
   */
  // MUDANÇA NO REGRA+: o campo fica (mesma assinatura do gerador), mas é ignorado: o bloco que conferia a versão,
  // a origem e o endereço saiu (no navegador não há outro site nem outro computador).
  versaoDoApp?: string;
}

const novoCardapioSchema = z.object({
  nome: z.string().trim().min(1),
  convidados: z.number().int().min(1).nullable(),
});

async function corpoJson(c: Context): Promise<unknown> {
  try {
    return await c.req.json();
  } catch {
    throw new HTTPException(400, { message: 'Envie os dados em JSON' });
  }
}

/** Meu buffet guardado só na memória (quando o app é criado sem o repositório). */
function buffetNaMemoria(): BuffetRepo {
  let atual: PerfilDoBuffet = PERFIL_DO_BUFFET_VAZIO;
  return {
    obter: async () => atual,
    gravar: async (perfil) => {
      atual = perfil;
    },
  };
}

/** Serviços do dono guardados só na memória (quando o app é criado sem o repositório). */
function servicosNaMemoria(): ServicosRepo {
  let atual: BibliotecaDeServicos = BIBLIOTECA_DE_SERVICOS_VAZIA;
  return {
    obter: async () => atual,
    gravar: async (biblioteca) => {
      atual = biblioteca;
    },
  };
}

/** Banco de adicionais guardado só na memória (quando o app é criado sem o repositório): começa com os das planilhas. */
function adicionaisNaMemoria(): AdicionaisRepo {
  let atual: BibliotecaDeAdicionais = structuredClone(BIBLIOTECA_DE_ADICIONAIS_INICIAL);
  return {
    obter: async () => atual,
    gravar: async (biblioteca) => {
      atual = biblioteca;
    },
  };
}

function exigir<T>(resultado: Validacao<T>, assunto: string): T {
  if (!resultado.ok) throw new HTTPException(400, { message: `${assunto}: ${resultado.erro}` });
  return resultado.dados;
}

/**
 * API local (seção 10): catálogo, cardápios, formatos próprios, itens da equipe, pastas e imagens. Erros em português,
 * no campo `erro`.
 */
export function criarApp(dependencias: DependenciasApi) {
  const { catalogo, cardapios, formatos, itens, pastas, paletas, imagens } = dependencias;
  const buffet: BuffetRepo = dependencias.buffet ?? buffetNaMemoria();
  const servicos: ServicosRepo = dependencias.servicos ?? servicosNaMemoria();
  const adicionais: AdicionaisRepo = dependencias.adicionais ?? adicionaisNaMemoria();
  const indice = indexarCatalogo(catalogo);
  const agora = dependencias.agora ?? (() => new Date().toISOString());
  const novoId = dependencias.novoId ?? (() => crypto.randomUUID());
  const app = new Hono().basePath('/api');

  app.onError((erro, c) => {
    if (erro instanceof HTTPException) return c.json({ erro: erro.message }, erro.status);
    if (erro instanceof ArquivoInvalido) return c.json({ erro: erro.message }, 500);
    console.error(erro);
    return c.json({ erro: 'Erro inesperado no servidor (veja o terminal)' }, 500);
  });
  app.notFound((c) => c.json({ erro: 'Endereço não encontrado' }, 404));
  // MUDANÇA NO REGRA+: aqui ficava o app.use('*', …) "só este computador" (ENDERECOS_LOCAIS, Origin, X-Versao-Do-App).

  app.get('/catalogo', (c) => c.json(catalogo));

  app.get('/cardapios', async (c) => {
    const lista = await cardapios.listar();
    return c.json({ cardapios: ordenarPorAtualizacao(lista.cardapios.map(resumirCardapio)), problemas: lista.problemas });
  });

  app.post('/cardapios', async (c) => {
    const dados = exigir(validar(novoCardapioSchema, await corpoJson(c)), 'Novo cardápio inválido');
    const cardapio = criarCardapio({ id: novoId(), agora: agora(), ...dados }, catalogo.regras);
    await cardapios.gravar(cardapio);
    return c.json(cardapio, 201);
  });

  /**
   * "Usar para um cliente" (design de 28/09/2026): a proposta do cliente é uma cópia do cardápio pronto, já com o
   * preço calculado para a lista. O pronto não muda.
   */
  app.post('/cardapios/:id/copia', async (c) => {
    const pronto = await cardapios.obter(c.req.param('id'));
    if (!pronto) return c.json({ erro: 'Cardápio não encontrado' }, 404);
    if (pronto.uso !== 'base') throw new HTTPException(400, { message: MOTIVO_NAO_E_PRONTO });
    const criadaEm = agora();
    const copia = copiarParaCliente(pronto, { id: novoId(), agora: criadaEm });
    const { resumo, convidados } = calcularCardapio(copia, indice);
    const proposta: Cardapio = {
      ...copia,
      ultimoCalculo: { convidados, subtotal: resumo.subtotal, total: resumo.preco, porConvidado: resumo.porConvidado, calculadoEm: criadaEm },
    };
    await cardapios.gravar(proposta);
    return c.json(proposta, 201);
  });

  app.get('/cardapios/:id', async (c) => {
    const cardapio = await cardapios.obter(c.req.param('id'));
    return cardapio ? c.json(cardapio) : c.json({ erro: 'Cardápio não encontrado' }, 404);
  });

  // Uma gravação (ou arquivamento) por cardápio de cada vez: duas abas gravando no mesmo instante não passam juntas
  // pela conferência da versão; a segunda espera a primeira e vê a versão nova.
  const filas = new Map<string, Promise<unknown>>();
  const umaPorVez = <T>(id: string, tarefa: () => Promise<T>): Promise<T> => {
    const vez = (filas.get(id) ?? Promise.resolve()).then(tarefa);
    const fim = vez.catch(() => undefined);
    filas.set(id, fim);
    void fim.then(() => {
      if (filas.get(id) === fim) filas.delete(id);
    });
    return vez;
  };

  /**
   * Salva o cardápio e grava o resultado do cálculo feito aqui no servidor (seção 10). O servidor marca a hora
   * da gravação ("atualizado em"). Com o cabeçalho `X-Versao-Base` (a hora da versão em que a tela está), não
   * grava por cima de uma versão mais nova, feita em outra aba ou janela.
   */
  app.put('/cardapios/:id', async (c) => {
    const id = c.req.param('id');
    const recebido = exigir(validar(cardapioSchema, await corpoJson(c)), 'Cardápio inválido');
    if (recebido.id !== id) throw new HTTPException(400, { message: 'O id do cardápio não confere com o endereço' });
    const versaoBase = c.req.header('X-Versao-Base');
    return umaPorVez(id, async () => {
      const gravado = await cardapios.obter(id);
      if (!gravado) return c.json({ erro: 'Cardápio não encontrado' }, 404);
      if (versaoBase !== undefined && versaoBase !== gravado.atualizadoEm) {
        return c.json({ erro: 'Este cardápio foi mudado em outra aba ou janela. Recarregue a página para continuar.' }, 409);
      }
      const { resumo, convidados } = calcularCardapio(recebido, indice);
      const gravadoEm = agora();
      const cardapio: Cardapio = {
        ...recebido,
        atualizadoEm: gravadoEm,
        ultimoCalculo: {
          convidados,
          subtotal: resumo.subtotal,
          total: resumo.preco,
          porConvidado: resumo.porConvidado,
          calculadoEm: gravadoEm,
        },
      };
      await cardapios.gravar(cardapio);
      return c.json(cardapio);
    });
  });

  app.delete('/cardapios/:id', async (c) => {
    const id = c.req.param('id');
    if (await umaPorVez(id, () => cardapios.arquivar(id))) return c.body(null, 204);
    return c.json({ erro: 'Cardápio não encontrado' }, 404);
  });

  /** Lixeira (pedido de 29/09/2026): os cardápios apagados, do apagado por último para o primeiro. */
  app.get('/lixeira', async (c) => {
    const guardados = await cardapios.listarLixeira();
    const itens = guardados
      // O cardápio inteiro vai junto (06/10/2026): a tela desenha a capa dele no cartão da Lixeira
      .map(({ chave, apagadoEm, cardapio }) => ({ chave, apagadoEm, resumo: resumirCardapio(cardapio), cardapio }))
      .sort((a, b) => (b.apagadoEm ?? '').localeCompare(a.apagadoEm ?? ''));
    return c.json({ itens });
  });

  app.post('/lixeira/:chave/restaurar', async (c) => {
    const resultado = await cardapios.restaurar(c.req.param('chave'));
    if (resultado === 'ok') return c.body(null, 204);
    if (resultado === 'jaExiste') return c.json({ erro: 'Já existe um cardápio com este registro na lista; ele não foi restaurado' }, 409);
    return c.json({ erro: 'Cardápio não encontrado na Lixeira' }, 404);
  });

  /** Apagar de vez: o arquivo sai da Lixeira e não volta. */
  app.delete('/lixeira/:chave', async (c) => {
    if (await cardapios.apagarDeVez(c.req.param('chave'))) return c.body(null, 204);
    return c.json({ erro: 'Cardápio não encontrado na Lixeira' }, 404);
  });

  app.get('/formatos', async (c) => c.json(await formatos.obter()));

  /** Grava a biblioteca inteira (formatos próprios e nomes trocados), conferida contra a base. */
  app.put('/formatos', async (c) => {
    const dados = exigir(validar(bibliotecaDeFormatosSchema, await corpoJson(c)), 'Formatos inválidos');
    const problema = conferirBiblioteca(dados, indice)[0];
    if (problema) throw new HTTPException(400, { message: problema });
    await formatos.gravar(dados);
    return c.json(dados);
  });

  app.get('/itens', async (c) => c.json(await itens.obter()));

  /**
   * Grava a biblioteca inteira de itens da equipe (Banco de itens), conferida contra a base: a categoria de um item novo
   * (ou que mudou de categoria) precisa existir.
   */
  app.put('/itens', async (c) => {
    const dados = exigir(validar(bibliotecaDeItensSchema, await corpoJson(c)), 'Itens inválidos');
    const problema = conferirBibliotecaDeItens(dados, indice, await itens.obter())[0];
    if (problema) throw new HTTPException(400, { message: problema });
    await itens.gravar(dados);
    return c.json(dados);
  });

  /** Um pastas.json vindo de fora com o cardápio em duas pastas é arquivo inválido (o app nunca grava assim). */
  app.get('/pastas', async (c) => {
    const dados = await pastas.obter();
    const problema = conferirPastas(dados)[0];
    if (problema) throw new ArquivoInvalido(`O arquivo pastas.json está inválido: ${problema}`);
    return c.json(dados);
  });

  /** Grava as pastas de Meus cardápios (cada cardápio numa pasta só). Os arquivos dos cardápios não mudam. */
  app.put('/pastas', async (c) => {
    const dados = exigir(validar(bibliotecaDePastasSchema, await corpoJson(c)), 'Pastas inválidas');
    const problema = conferirPastas(dados)[0];
    if (problema) throw new HTTPException(400, { message: problema });
    await pastas.gravar(dados);
    return c.json(dados);
  });

  /** Meu buffet: o nome, os contatos e os dois logos, os mesmos em todos os cardápios (pedido de 01/10/2026). */
  app.get('/buffet', async (c) => c.json(await buffet.obter()));

  app.put('/buffet', async (c) => {
    const dados = exigir(validar(perfilDoBuffetSchema, await corpoJson(c)), 'Dados do buffet inválidos');
    await buffet.gravar(dados);
    return c.json(dados);
  });

  /** Os serviços criados pelo dono do buffet, para marcar em qualquer cardápio (pedido de 02/10/2026). */
  app.get('/servicos', async (c) => c.json(await servicos.obter()));

  app.put('/servicos', async (c) => {
    const dados = exigir(validar(bibliotecaDeServicosSchema, await corpoJson(c)), 'Serviços inválidos');
    const ids = dados.servicos.map((servico) => servico.id);
    if (new Set(ids).size !== ids.length) throw new HTTPException(400, { message: 'Serviços inválidos: há ids repetidos' });
    await servicos.gravar(dados);
    return c.json(dados);
  });

  /** O banco de adicionais da proposta do cliente (pedido de 02/10/2026). */
  app.get('/adicionais', async (c) => c.json(await adicionais.obter()));

  app.put('/adicionais', async (c) => {
    const dados = exigir(validar(bibliotecaDeAdicionaisSchema, await corpoJson(c)), 'Adicionais inválidos');
    const ids = dados.adicionais.map((adicional) => adicional.id);
    if (new Set(ids).size !== ids.length) throw new HTTPException(400, { message: 'Adicionais inválidos: há ids repetidos' });
    await adicionais.gravar(dados);
    return c.json(dados);
  });

  /** Os conjuntos de cores salvos pela equipe (valem para todos os cardápios e modelos). */
  app.get('/paletas', async (c) => c.json(await paletas.obter()));

  /** Grava os conjuntos de cores: nomes sem repetição, nem entre eles nem com as paletas do app. */
  app.put('/paletas', async (c) => {
    const dados = exigir(validar(bibliotecaDePaletasSchema, await corpoJson(c)), 'Conjuntos de cores inválidos');
    const problema = conferirPaletas(
      dados,
      PALETAS.map((paleta) => paleta.nome),
    )[0];
    if (problema) throw new HTTPException(400, { message: problema });
    await paletas.gravar(dados);
    return c.json(dados);
  });

  app.post(
    '/uploads',
    bodyLimit({ maxSize: TAMANHO_MAXIMO_IMAGEM + 64 * 1024, onError: (c) => c.json({ erro: 'A imagem passa de 5 MB' }, 413) }),
    async (c) => {
      const corpo = await c.req.parseBody().catch(() => ({}) as Record<string, unknown>);
      const arquivo = corpo.arquivo;
      if (!(arquivo instanceof File)) throw new HTTPException(400, { message: 'Envie a imagem no campo "arquivo"' });
      if (arquivo.size > TAMANHO_MAXIMO_IMAGEM) return c.json({ erro: 'A imagem passa de 5 MB' }, 413);
      const bytes = new Uint8Array(await arquivo.arrayBuffer());
      const extensao = extensaoDaImagem(bytes);
      if (!extensao) throw new HTTPException(400, { message: 'Envie uma imagem PNG, JPG ou WEBP' });
      const nome = await imagens.salvar(bytes, extensao);
      return c.json({ arquivo: nome, url: `/api/uploads/${nome}` }, 201);
    },
  );

  app.get('/uploads/:arquivo', async (c) => {
    const imagem = await imagens.obter(c.req.param('arquivo'));
    if (!imagem) return c.json({ erro: 'Imagem não encontrada' }, 404);
    return c.body(imagem.bytes, 200, { 'Content-Type': imagem.tipo, 'Cache-Control': 'no-cache' });
  });

  return app;
}
