// @vitest-environment node
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CATALOGO_MINI } from '@/cardapios/testes/catalogo-mini';
import { criarApp } from '@/cardapios/servidor/app';
import {
  cardapiosEmArquivos,
  formatosEmArquivo,
  imagensEmArquivos,
  itensEmArquivo,
  paletasEmArquivo,
  pastasEmArquivo,
} from '@/cardapios/servidor/repositorios-arquivo';
import { api, ErroApi, ligarServidor, ligarUrls, prepararImagens, urlDaImagem } from './api';

let pasta: string;

beforeEach(async () => {
  pasta = await mkdtemp(path.join(os.tmpdir(), 'api-regramais-'));
});

afterEach(async () => {
  await rm(pasta, { recursive: true, force: true });
});

describe('api ligada ao servidor no navegador', () => {
  it('sem servidor ligado, rejeita com ErroApi de status 0', async () => {
    const erro = await api.cardapios().catch((e: unknown) => e);
    expect(erro).toBeInstanceOf(ErroApi);
    expect(erro).toMatchObject({ status: 0, message: 'Não foi possível falar com o servidor.' });
  });

  it('cria e lista o cardápio pelo app ligado', async () => {
    ligarServidor(
      criarApp({
        catalogo: CATALOGO_MINI,
        cardapios: cardapiosEmArquivos(path.join(pasta, 'cardapios')),
        formatos: formatosEmArquivo(path.join(pasta, 'formatos.json')),
        itens: itensEmArquivo(path.join(pasta, 'itens.json')),
        pastas: pastasEmArquivo(path.join(pasta, 'pastas.json')),
        paletas: paletasEmArquivo(path.join(pasta, 'paletas.json')),
        imagens: imagensEmArquivos(path.join(pasta, 'uploads')),
      }),
    );
    const criado = await api.criarCardapio({ nome: 'Almoço', convidados: 100 });
    expect(criado).toMatchObject({ nome: 'Almoço' });
    const lista = await api.cardapios();
    expect(lista.cardapios.map((resumo) => resumo.id)).toEqual([criado.id]);
    expect(lista.problemas).toEqual([]);
  });

  it('a url da imagem vem do mapa preenchido por prepararImagens', async () => {
    expect(urlDaImagem('x.png')).toBe('');
    ligarUrls(async (arquivos) => new Map(arquivos.map((arquivo) => [arquivo, `https://fotos.exemplo/${arquivo}`])));
    await prepararImagens(['x.png']);
    expect(urlDaImagem('x.png')).toBe('https://fotos.exemplo/x.png');
  });
});

describe('mensagens de erro da api', () => {
  const servidorQueResponde = (status: number, corpo: unknown) =>
    ligarServidor({ request: async () => new Response(JSON.stringify(corpo), { status, headers: { 'Content-Type': 'application/json' } }) });

  it('500 genérico do servidor vira uma mensagem que faz sentido no navegador, com o mesmo status', async () => {
    const registro = vi.spyOn(console, 'error').mockImplementation(() => {});
    servidorQueResponde(500, { erro: 'Erro inesperado no servidor (veja o terminal)' });
    const erro = await api.cardapios().catch((e: unknown) => e);
    expect(erro).toBeInstanceOf(ErroApi);
    expect(erro).toMatchObject({ status: 500, message: 'Não foi possível concluir agora. Confira a sua conexão e tente de novo.' });
    expect(registro).toHaveBeenCalled();
    registro.mockRestore();
  });

  it('um 409 do servidor chega com a mensagem do gerador e o status 409', async () => {
    servidorQueResponde(409, { erro: 'Este cardápio mudou em outra aba. Recarregue a página.' });
    const erro = await api.cardapios().catch((e: unknown) => e);
    expect(erro).toBeInstanceOf(ErroApi);
    expect(erro).toMatchObject({ status: 409, message: 'Este cardápio mudou em outra aba. Recarregue a página.' });
  });

  it('um 500 com outra mensagem do servidor não é trocado', async () => {
    servidorQueResponde(500, { erro: 'Arquivo corrompido' });
    const erro = await api.cardapios().catch((e: unknown) => e);
    expect(erro).toMatchObject({ status: 500, message: 'Arquivo corrompido' });
  });
});

describe('imagens guardadas nos cardápios que chegam do servidor', () => {
  // TEXTO NOVO: o resolvedor só responde os nomes que a api pediu para preparar (como o bucket privado: sem link, sem imagem)
  it('o cardápio lido e os da lixeira têm as urls das suas imagens preparadas', async () => {
    const { cardapioDeTeste } = await import('@/cardapios/testes/catalogo-gravado');
    const base = cardapioDeTeste([{ tipo: 'definirFotoProposta', espaco: 'logo', arquivo: 'guardada-logo.png' }], { id: 'c1' });
    const completo = {
      ...base,
      proposta: {
        ...base.proposta,
        momentos: [{ id: 'm', nome: 'M', horario: '', chamada: '', descricao: '', observacao: '', secoesIds: [], fotos: ['guardada-momento.png'], legendas: [], paginaPropria: false }],
        adicionais: { a: { descricao: 'x', foto: 'guardada-adicional.png' } },
      },
    };
    const naLixeira = { ...completo, id: 'c2', proposta: { ...completo.proposta, fotos: { logo: 'guardada-lixeira.png' }, momentos: [], adicionais: {} } };
    ligarServidor({
      request: async (caminho) =>
        Response.json(
          String(caminho).startsWith('/api/lixeira')
            ? { itens: [{ chave: 'k', apagadoEm: null, resumo: {}, cardapio: naLixeira }] }
            : completo,
        ),
    });
    ligarUrls(async (arquivos) => {
      return new Map(arquivos.map((arquivo) => [arquivo, `https://fotos.exemplo/${arquivo}`]));
    });

    await api.cardapio('c1');
    for (const nome of ['guardada-logo.png', 'guardada-momento.png', 'guardada-adicional.png']) {
      expect(urlDaImagem(nome)).toBe(`https://fotos.exemplo/${nome}`);
    }
    await api.lixeira();
    expect(urlDaImagem('guardada-lixeira.png')).toBe('https://fotos.exemplo/guardada-lixeira.png');
  });

  // TEXTO NOVO
  it('a lixeira pede as urls das fotos de todos os cardápios apagados numa chamada só, sem repetir nome', async () => {
    const { cardapioDeTeste } = await import('@/cardapios/testes/catalogo-gravado');
    const apagado = (id: string, logo: string) => cardapioDeTeste([{ tipo: 'definirFotoProposta', espaco: 'logo', arquivo: logo }], { id });
    ligarServidor({
      request: async () =>
        Response.json({
          itens: [
            { chave: 'k1', apagadoEm: null, resumo: {}, cardapio: apagado('a', 'lixeira-1.png') },
            { chave: 'k2', apagadoEm: null, resumo: {}, cardapio: apagado('b', 'lixeira-1.png') },
            { chave: 'k3', apagadoEm: null, resumo: {}, cardapio: apagado('c', 'lixeira-3.png') },
          ],
        }),
    });
    const pedidos: string[][] = [];
    ligarUrls(async (arquivos) => {
      pedidos.push(arquivos);
      return new Map(arquivos.map((arquivo) => [arquivo, `https://fotos.exemplo/${arquivo}`]));
    });

    await api.lixeira();
    expect(pedidos).toEqual([['lixeira-1.png', 'lixeira-3.png']]);
    expect(urlDaImagem('lixeira-3.png')).toBe('https://fotos.exemplo/lixeira-3.png');
  });

  it('se o resolvedor falhar, o cardápio abre do mesmo jeito (sem as imagens)', async () => {
    const { cardapioDeTeste } = await import('@/cardapios/testes/catalogo-gravado');
    const cardapio = cardapioDeTeste([{ tipo: 'definirFotoProposta', espaco: 'logo', arquivo: 'sem-link.png' }], { id: 'c3' });
    ligarServidor({ request: async () => Response.json(cardapio) });
    ligarUrls(async () => {
      throw new Error('sem rede');
    });
    await expect(api.cardapio('c3')).resolves.toMatchObject({ id: 'c3' });
    expect(urlDaImagem('sem-link.png')).toBe('');
  });
});
