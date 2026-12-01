// @vitest-environment node
/**
 * O núcleo (src/core) roda no navegador, no servidor e, no futuro, em Edge Functions (seção 4.1):
 * nenhum arquivo dele importa APIs do Node, React ou bibliotecas de tela e de servidor.
 */
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const PASTA_NUCLEO = fileURLToPath(new URL('../nucleo', import.meta.url));
const PROIBIDOS = /^(node:|fs$|path$|os$|react|exceljs|hono|@hono\/|zustand|@tanstack\/|@radix-ui\/)/;
const IMPORTS = /(?:from\s+|import\s*\(\s*|require\s*\(\s*)['"]([^'"]+)['"]/g;

describe('núcleo puro', () => {
  it('src/core não importa Node, React nem bibliotecas de tela ou de servidor', async () => {
    const nomes = (await readdir(PASTA_NUCLEO, { recursive: true })).filter((nome) => /\.tsx?$/.test(nome));
    expect(nomes.length).toBeGreaterThan(20);
    const problemas: string[] = [];
    for (const nome of nomes) {
      const texto = await readFile(path.join(PASTA_NUCLEO, nome), 'utf8');
      for (const [, modulo] of texto.matchAll(IMPORTS)) {
        if (PROIBIDOS.test(modulo)) problemas.push(`${nome.replace(/\\/g, '/')}: ${modulo}`);
      }
    }
    expect(problemas).toEqual([]);
  }, 20_000); // MUDANÇA NO REGRA+: lê o núcleo inteiro do disco; sob carga estourava os 5 s do padrão
});
