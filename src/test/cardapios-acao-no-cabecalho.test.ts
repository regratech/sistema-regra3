// Telas dentro do LayoutDosCardapios põem a ação do topo só por `Cabecalho` / `useAcaoNaMoldura`: a moldura junta essa ação
// com o seletor de buffet do admin. Um `useSetHeaderActions` direto numa tela brigaria com ela (cada um apagaria o do outro).
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

function arquivos(pasta: string): string[] {
  return readdirSync(pasta, { withFileTypes: true }).flatMap((entrada) => {
    const caminho = join(pasta, entrada.name);
    return entrada.isDirectory() ? arquivos(caminho) : /\.(ts|tsx)$/.test(entrada.name) ? [caminho] : [];
  });
}

describe('ação no topo das telas dos Cardápios', () => {
  it('nenhuma tela em src/cardapios/telas usa useSetHeaderActions (só a moldura)', () => {
    const telas = join(process.cwd(), 'src/cardapios/telas');
    const achados = arquivos(telas)
      .filter((arquivo) => !arquivo.endsWith('LayoutDosCardapios.tsx')) // a moldura é quem fala com o cabeçalho do app
      .filter((arquivo) => readFileSync(arquivo, 'utf8').includes('useSetHeaderActions'));
    expect(achados).toEqual([]);
  });
});
