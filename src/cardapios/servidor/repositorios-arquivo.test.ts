// @vitest-environment node
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ArquivoInvalido, extensaoDaImagem } from './repositorios';
import { carregarCatalogo, gravarJson, lerJson } from './repositorios-arquivo';

let pasta: string;

beforeEach(async () => {
  pasta = await mkdtemp(path.join(os.tmpdir(), 'repositorios-'));
});

afterEach(async () => {
  await rm(pasta, { recursive: true, force: true });
});

describe('arquivos JSON', () => {
  it('grava de forma atômica (sem sobrar arquivo temporário) e lê de volta', async () => {
    const caminho = path.join(pasta, 'sub', 'dados.json');
    await gravarJson(caminho, { nome: 'Teste', valores: [1, 2] });
    await gravarJson(caminho, { nome: 'Teste 2' });
    expect(await readdir(path.join(pasta, 'sub'))).toEqual(['dados.json']);
    expect(await readFile(caminho, 'utf8')).toBe('{\n  "nome": "Teste 2"\n}\n');
    expect(await lerJson(caminho)).toEqual({ nome: 'Teste 2' });
  });

  it('devolve null para arquivo que não existe e avisa quando o JSON está quebrado', async () => {
    expect(await lerJson(path.join(pasta, 'nao-existe.json'))).toBeNull();
    await writeFile(path.join(pasta, 'quebrado.json'), '{"a":', 'utf8');
    await expect(lerJson(path.join(pasta, 'quebrado.json'))).rejects.toThrow(
      new ArquivoInvalido('O arquivo quebrado.json não é um JSON válido'),
    );
  });
});

describe('tipo da imagem pelo conteúdo', () => {
  it('reconhece PNG, JPG e WEBP e recusa o resto', () => {
    expect(extensaoDaImagem(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe('png');
    expect(extensaoDaImagem(new Uint8Array([0xff, 0xd8, 0xff, 0xdb]))).toBe('jpg');
    expect(extensaoDaImagem(new Uint8Array([0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x45, 0x42, 0x50]))).toBe('webp');
    expect(extensaoDaImagem(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>'))).toBeNull();
    expect(extensaoDaImagem(new Uint8Array([0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x41, 0x56, 0x49, 0x20]))).toBeNull();
    expect(extensaoDaImagem(new Uint8Array([]))).toBeNull();
  });
});

describe('catálogo gravado', () => {
  it('carrega e valida dados/catalogo do projeto', async () => {
    const catalogo = await carregarCatalogo(fileURLToPath(new URL('../catalogo', import.meta.url)));
    expect(catalogo.produtos).toHaveLength(296);
    expect(catalogo.ideias).toHaveLength(1456);
  });

  it('pede para rodar o importador quando falta uma parte', async () => {
    await expect(carregarCatalogo(pasta)).rejects.toThrow(`Catálogo incompleto: falta servicos.json em ${pasta} (rode npm run importar)`);
  });
});
