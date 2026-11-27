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
