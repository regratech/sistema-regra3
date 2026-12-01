// @vitest-environment node
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const RAIZ = path.resolve(__dirname, '../..');

/** Os módulos do projeto que o arquivo importa (alias `@/`, ou relativo). */
function importados(arquivo: string): { projeto: string[]; todos: string[] } {
  const fonte = readFileSync(arquivo, 'utf8');
  const todos = [...fonte.matchAll(/(?:from|import)\s+['"]([^'"]+)['"]/g)].map((m) => m[1]);
  const projeto = todos
    .filter((origem) => origem.startsWith('@/') || origem.startsWith('.'))
    .map((origem) => (origem.startsWith('@/') ? path.join(RAIZ, origem.slice(2)) : path.resolve(path.dirname(arquivo), origem)))
    .flatMap((base) => [`${base}.ts`, `${base}.tsx`].filter((c) => { try { readFileSync(c); return true; } catch { return false; } }));
  return { projeto, todos };
}

describe('repositorios-em-memoria', () => {
  it('não depende de node: nem de catalogo-gravado (o harness do navegador carrega o módulo)', () => {
    const vistos = new Set<string>();
    const fila = [path.join(RAIZ, 'cardapios/testes/repositorios-em-memoria.ts')];
    while (fila.length > 0) {
      const arquivo = fila.pop() as string;
      if (vistos.has(arquivo)) continue;
      vistos.add(arquivo);
      const { projeto, todos } = importados(arquivo);
      expect(todos.filter((origem) => origem.startsWith('node:') || origem === 'fs' || origem === 'path'), arquivo).toEqual([]);
      expect(arquivo).not.toMatch(/catalogo-gravado/);
      fila.push(...projeto);
    }
    expect(vistos.size).toBeGreaterThan(10);
  });
});
